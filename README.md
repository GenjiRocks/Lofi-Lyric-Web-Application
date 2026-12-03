# Lofi Live-Code Lyric Studio

A split-screen lofi lyric web application that automatically extracts timed lyrics from any uploaded song using local AI (`faster-whisper`) and renders them live alongside a real-time code visualizer, procedural twilight skyline, and an interactive DJ vinyl platter.

## Features

- **Automatic Lyric Extraction (`/api/transcribe`)**: Upload or drag-and-drop any audio or video file (`.mp3`, `.wav`, `.mp4`, `.m4a`, etc.). `ffmpeg` + `faster-whisper` extracts vocals and aligns timed lyric cues locally—supporting **100 languages** with automatic language detection.
- **Split-Screen Live-Code Renderer**: The left pane displays live, syntax-highlighted code (`prev`, `current`, and `next` lyrics, audio `bass`/`treble` energy, FPS, and active render calls) synced to playback.
- **Interactive DJ Turntable Platter**: Grab and rotate the vinyl disc directly (or drag the seek bar) to wind forward or rewind backward with synthesized vinyl-scrub audio and real-time lyric/code updates.
- **Animated Lofi Stage**: Per-character `Typewriter`, `Ink Drip`, and `Particle Drift` animations, water-mirrored lyric reflections, particle dissolves, and an audio-reactive twilight skyline with a rotating Ferris wheel and spectrum visualizer.

---

## Prerequisites

- **Python 3.10+**
- **FFmpeg & FFprobe** installed and available on your `PATH`:
  ```bash
  # Ubuntu / Debian
  sudo apt update && sudo apt install -y ffmpeg python3-venv
  ```

---

## Setup (First Time)

Clone the repository and install `faster-whisper` into a local virtual environment:

```bash
git clone <your-repo-url>
cd "Lyric editor"
python3 -m venv .venv
.venv/bin/pip install faster-whisper
```

---

## How to Start the Application

Both launchers automatically check and install required dependencies (`ffmpeg`, `.venv`, and `faster-whisper`) visibly in a terminal window before starting the server and opening your browser.

### Windows
Double-click **`start-app.bat`** (or run `start-app.bat` from Command Prompt).

### Ubuntu / Linux
- **Double-Click Launcher:** Double-click **`Start Lofi Lyric Studio.desktop`** *(if prompted the first time, right-click → **Allow Launching**)*.
- **Or from Terminal:**
  ```bash
  ./start-app.sh
  ```

### Manual Start
```bash
.venv/bin/python server.py
```
Then open **`http://localhost:8765`** in your browser.

> **Tip (Higher Accuracy):** By default, `server.py` uses the `base` Whisper model. For better accuracy on non-English or heavily stylized vocals, launch with a larger model:
> ```bash
> WHISPER_MODEL=small .venv/bin/python server.py
> ```

---

## Controls & Keyboard Shortcuts

- **`Space`** — Play / Pause
- **`←` / `→`** — Rewind / Forward 5 seconds
- **`M`** — Mute / Unmute
- **`L`** — Toggle Loop
- **`H`** — Toggle Cinema Mode (hide HUD)
- **`F`** — Toggle Fullscreen
- **Drag Vinyl Disc** — Rotate clockwise to wind forward, counter-clockwise to rewind

---

## Project Structure

- `index.html` — Split-screen UI, upload overlays, and player dock
- `styles.css` — Lofi twilight theme, glassmorphic code pane, and character animations
- `app.js` — Web Audio visualizer, DJ platter scrubbing, live-code renderer, and procedural canvas
- `server.py` — HTTP server with `Range` request support and `/api/transcribe` (`ffmpeg` + `faster-whisper`)
- `start-app.sh` — One-command launcher script
- `Start Lofi Lyric Studio.desktop` — Desktop entry for double-click launching on Linux
