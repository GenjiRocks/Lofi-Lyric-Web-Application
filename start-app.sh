#!/usr/bin/env bash
set -e

APP_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
cd "$APP_DIR"

PORT="${PORT:-8765}"
URL="http://localhost:${PORT}"
LOG_FILE="/tmp/lofi-lyric-studio.log"

is_running() {
  curl -s -o /dev/null "$URL/index.html" 2>/dev/null
}

if ! is_running; then
  if [ -x "$APP_DIR/.venv/bin/python" ]; then
    nohup "$APP_DIR/.venv/bin/python" "$APP_DIR/server.py" >"$LOG_FILE" 2>&1 &
  else
    nohup python3 "$APP_DIR/server.py" >"$LOG_FILE" 2>&1 &
  fi

  for _ in $(seq 1 30); do
    if is_running; then
      break
    fi
    sleep 0.2
  done
fi

if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 &
elif command -v google-chrome >/dev/null 2>&1; then
  google-chrome "$URL" >/dev/null 2>&1 &
elif command -v firefox >/dev/null 2>&1; then
  firefox "$URL" >/dev/null 2>&1 &
fi

echo "Lofi Lyric Studio is running at $URL"
