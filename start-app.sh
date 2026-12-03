#!/usr/bin/env bash
set -e

APP_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
cd "$APP_DIR"

PORT="${PORT:-8765}"
URL="http://localhost:${PORT}"

echo "=========================================="
echo "  Lofi Live-Code Lyric Studio - Launcher  "
echo "=========================================="
echo ""

# 1. Check & install system packages (Ubuntu/Debian)
MISSING_APT=()
if ! command -v python3 >/dev/null 2>&1; then
  MISSING_APT+=("python3")
fi
if ! python3 -m venv --help >/dev/null 2>&1; then
  MISSING_APT+=("python3-venv")
fi
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  MISSING_APT+=("ffmpeg")
fi
if ! command -v curl >/dev/null 2>&1; then
  MISSING_APT+=("curl")
fi

if [ ${#MISSING_APT[@]} -gt 0 ]; then
  echo "[1/3] Installing missing system packages: ${MISSING_APT[*]}"
  if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get update
    sudo apt-get install -y "${MISSING_APT[@]}"
  else
    echo "Please install: ${MISSING_APT[*]} using your OS package manager."
    read -rp "Press Enter to exit..."
    exit 1
  fi
else
  echo "[1/3] System packages (python3, venv, ffmpeg, curl) OK."
fi

# 2. Create virtual environment if missing
if [ ! -x "$APP_DIR/.venv/bin/python" ]; then
  echo "[2/3] Creating Python virtual environment (.venv)..."
  python3 -m venv "$APP_DIR/.venv"
else
  echo "[2/3] Virtual environment (.venv) OK."
fi

# 3. Install faster-whisper if missing
if ! "$APP_DIR/.venv/bin/python" -c "import faster_whisper, numpy" >/dev/null 2>&1; then
  echo "[3/3] Installing faster-whisper (first-time setup)..."
  "$APP_DIR/.venv/bin/pip" install --upgrade pip
  "$APP_DIR/.venv/bin/pip" install faster-whisper
else
  echo "[3/3] Python packages (faster-whisper, numpy) OK."
fi

echo ""
echo "Starting Lofi Lyric Studio at $URL ..."

# Open browser once server responds
(
  for _ in $(seq 1 40); do
    if curl -s -o /dev/null "$URL/index.html" 2>/dev/null; then
      if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL" >/dev/null 2>&1 &
      fi
      break
    fi
    sleep 0.25
  done
) &

echo "Press Ctrl+C in this window to stop the server."
echo ""
exec "$APP_DIR/.venv/bin/python" "$APP_DIR/server.py"
