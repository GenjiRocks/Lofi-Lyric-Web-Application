#!/usr/bin/env python3
"""
Lofi Lyric Studio Server
Serves static files with HTTP Range support and transcribes uploaded songs
into timed lyric cues via ffmpeg + faster-whisper.
"""

import json
import mimetypes
import os
import subprocess
import tempfile
import wave
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

import numpy as np
from faster_whisper import WhisperModel

ROOT_DIR = Path(__file__).resolve().parent
MODEL_SIZE = os.environ.get("WHISPER_MODEL", "base")
_whisper_model = None


def get_model() -> WhisperModel:
    """Lazy-load and cache the Whisper model."""
    global _whisper_model
    if _whisper_model is None:
        _whisper_model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")
    return _whisper_model


def probe_duration(media_path: str) -> float:
    """Return media duration in seconds using ffprobe."""
    cmd = [
        "ffprobe",
        "-v",
        "quiet",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        media_path,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    try:
        return max(1.0, float(res.stdout.strip()))
    except ValueError:
        return 0.0


def load_wav_float32(wav_path: str) -> np.ndarray:
    """Load a 16kHz mono PCM16 WAV file into a float32 numpy array."""
    with wave.open(wav_path, "rb") as wf:
        frames = wf.readframes(wf.getnframes())
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


def build_lyric_cues(segments) -> list[dict]:
    """
    Convert Whisper segments (with word timestamps when available) into
    punchy lofi lyric cues with alternating animation styles.
    """
    styles = ["typewriter", "drip", "scatter"]
    cues: list[dict] = []

    for seg in segments:
        words = getattr(seg, "words", None) or []
        if words:
            chunk: list = []
            for w in words:
                text = (w.word or "").strip()
                if not text:
                    continue
                chunk.append(w)
                ends_phrase = text.endswith((",", ".", "!", "?", ";"))
                if len(chunk) >= 5 or (len(chunk) >= 3 and ends_phrase):
                    phrase = " ".join(c.word.strip() for c in chunk).upper()
                    idx = len(cues)
                    cues.append(
                        {
                            "start": round(float(chunk[0].start), 2),
                            "end": round(float(chunk[-1].end) + 0.15, 2),
                            "text": phrase,
                            "style": styles[idx % len(styles)],
                            "dissolve": idx % 3 == 2,
                        }
                    )
                    chunk = []
            if chunk:
                phrase = " ".join(c.word.strip() for c in chunk).upper()
                idx = len(cues)
                cues.append(
                    {
                        "start": round(float(chunk[0].start), 2),
                        "end": round(float(chunk[-1].end) + 0.25, 2),
                        "text": phrase,
                        "style": styles[idx % len(styles)],
                        "dissolve": True,
                    }
                )
        else:
            phrase = (seg.text or "").strip().upper()
            if phrase:
                idx = len(cues)
                cues.append(
                    {
                        "start": round(float(seg.start), 2),
                        "end": round(float(seg.end) + 0.2, 2),
                        "text": phrase,
                        "style": styles[idx % len(styles)],
                        "dissolve": idx % 3 == 2,
                    }
                )

    return cues


class LofiHandler(SimpleHTTPRequestHandler):
    """Serves static assets with Range support and handles /api/transcribe."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Filename")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def send_json(self, payload: dict, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        range_header = self.headers.get("Range")
        if not range_header:
            super().do_GET()
            return

        path = self.translate_path(self.path)
        if not os.path.isfile(path):
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return

        file_size = os.path.getsize(path)
        try:
            unit, rng = range_header.strip().split("=", 1)
            if unit != "bytes":
                raise ValueError
            start_s, end_s = rng.split("-", 1)
            start = int(start_s) if start_s else 0
            end = int(end_s) if end_s else file_size - 1
            end = min(end, file_size - 1)
            if start > end or start < 0:
                self.send_error(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                return
        except ValueError:
            super().do_GET()
            return

        length = end - start + 1
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        self.send_response(HTTPStatus.PARTIAL_CONTENT)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.send_header("Content-Length", str(length))
        self.end_headers()

        with open(path, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(65536, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)

    def send_ndjson_event(self, payload: dict) -> None:
        line = (json.dumps(payload) + "\n").encode("utf-8")
        self.wfile.write(line)
        self.wfile.flush()

    def do_POST(self) -> None:
        base_path, _, query = self.path.partition("?")
        if base_path != "/api/transcribe":
            self.send_json({"error": "Not found"}, HTTPStatus.NOT_FOUND)
            return

        stream_mode = "stream=1" in query

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json({"error": "Invalid Content-Length"}, HTTPStatus.BAD_REQUEST)
            return

        if content_length <= 0 or content_length > 150 * 1024 * 1024:
            self.send_json(
                {"error": "File must be between 1 byte and 150 MB."},
                HTTPStatus.BAD_REQUEST,
            )
            return

        raw_name = unquote(self.headers.get("X-Filename", "uploaded_song.mp3"))
        safe_name = Path(raw_name).name or "uploaded_song.mp3"
        suffix = Path(safe_name).suffix or ".mp3"
        title = Path(safe_name).stem.replace("_", " ").replace("-", " ").strip() or "Uploaded Track"

        body = self.rfile.read(content_length)

        with tempfile.TemporaryDirectory() as tmpdir:
            src_path = os.path.join(tmpdir, f"input{suffix}")
            wav_path = os.path.join(tmpdir, "audio.wav")
            with open(src_path, "wb") as f:
                f.write(body)

            duration = probe_duration(src_path)

            ffmpeg_cmd = [
                "ffmpeg",
                "-y",
                "-i",
                src_path,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                wav_path,
            ]
            ff = subprocess.run(ffmpeg_cmd, capture_output=True, text=True, check=False)
            if ff.returncode != 0 or not os.path.exists(wav_path):
                self.send_json(
                    {"error": "Could not decode audio from this file."},
                    HTTPStatus.UNPROCESSABLE_ENTITY,
                )
                return

            if stream_mode:
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()

                try:
                    self.send_ndjson_event({
                        "type": "code",
                        "line": f"const meta = ffprobe('{safe_name}'); // duration: {duration:.2f}s",
                    })
                    self.send_ndjson_event({
                        "type": "code",
                        "line": "const wav = ffmpeg.decodeToMono16kHz(inputFile);",
                    })
                    audio_array = load_wav_float32(wav_path)
                    self.send_ndjson_event({
                        "type": "code",
                        "line": f"const model = WhisperModel('{MODEL_SIZE}', compute='int8');",
                    })
                    model = get_model()
                    self.send_ndjson_event({
                        "type": "code",
                        "line": "for (const seg of model.transcribe(wav, { word_timestamps: true })) {",
                    })
                    segments_gen, info = model.transcribe(
                        audio_array,
                        word_timestamps=True,
                        vad_filter=False,
                        condition_on_previous_text=False,
                    )
                    collected_segments = []
                    for seg in segments_gen:
                        collected_segments.append(seg)
                        txt = (seg.text or "").strip()
                        if txt:
                            self.send_ndjson_event({
                                "type": "code",
                                "line": f"  emitCue({seg.start:.2f}, {seg.end:.2f}, {json.dumps(txt.upper())});",
                            })
                    self.send_ndjson_event({"type": "code", "line": "}"})

                    cues = build_lyric_cues(collected_segments)
                    self.send_ndjson_event({
                        "type": "done",
                        "title": title,
                        "duration": round(duration or getattr(info, "duration", 0.0), 2),
                        "language": getattr(info, "language", "en"),
                        "cues": cues,
                    })
                except Exception as exc:
                    self.send_ndjson_event({"type": "error", "error": f"Transcription failed: {exc}"})
                return

            try:
                audio_array = load_wav_float32(wav_path)
                model = get_model()
                segments, info = model.transcribe(
                    audio_array,
                    word_timestamps=True,
                    vad_filter=False,
                    condition_on_previous_text=False,
                )
                cues = build_lyric_cues(list(segments))

                self.send_json(
                    {
                        "title": title,
                        "duration": round(duration or getattr(info, "duration", 0.0), 2),
                        "language": getattr(info, "language", "en"),
                        "cues": cues,
                    }
                )
            except Exception as exc:
                self.send_json(
                    {"error": f"Transcription failed: {exc}"},
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                )


def main() -> None:
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("0.0.0.0", port), LofiHandler)
    print(f"Lofi Lyric Studio serving on http://localhost:{port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
