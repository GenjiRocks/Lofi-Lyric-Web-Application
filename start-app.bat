@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "PORT=8765"
set "URL=http://localhost:%PORT%"

echo ==========================================
echo   Lofi Live-Code Lyric Studio - Launcher
echo ==========================================
echo.

REM 1. Check Python
where python >nul 2>&1
if errorlevel 1 (
    echo [1/4] Python not found. Attempting install via winget...
    where winget >nul 2>&1
    if errorlevel 1 (
        echo ERROR: Python 3.10+ is required. Please install from https://www.python.org/downloads/
        pause
        exit /b 1
    )
    winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    echo Please close and re-run start-app.bat after Python finishes installing.
    pause
    exit /b 0
) else (
    echo [1/4] Python OK.
)

REM 2. Check FFmpeg
where ffmpeg >nul 2>&1
if errorlevel 1 (
    echo [2/4] FFmpeg not found. Attempting install via winget...
    where winget >nul 2>&1
    if errorlevel 1 (
        echo ERROR: FFmpeg is required. Please install FFmpeg and add it to PATH.
        pause
        exit /b 1
    )
    winget install -e --id Gyan.FFmpeg --accept-package-agreements --accept-source-agreements
    for /f "tokens=*" %%i in ('powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"') do set "PATH=%%i"
) else (
    echo [2/4] FFmpeg OK.
)

REM 3. Create virtual environment if missing
if not exist ".venv\Scripts\python.exe" (
    echo [3/4] Creating Python virtual environment (.venv)...
    python -m venv .venv
    if errorlevel 1 (
        echo ERROR: Failed to create .venv.
        pause
        exit /b 1
    )
) else (
    echo [3/4] Virtual environment (.venv) OK.
)

REM 4. Install faster-whisper if missing
".venv\Scripts\python.exe" -c "import faster_whisper, numpy" >nul 2>&1
if errorlevel 1 (
    echo [4/4] Installing faster-whisper (first-time setup)...
    ".venv\Scripts\python.exe" -m pip install --upgrade pip
    ".venv\Scripts\pip.exe" install faster-whisper
    if errorlevel 1 (
        echo ERROR: Failed to install faster-whisper.
        pause
        exit /b 1
    )
) else (
    echo [4/4] Python packages (faster-whisper, numpy) OK.
)

echo.
echo Starting Lofi Lyric Studio at %URL% ...
echo Press Ctrl+C in this window to stop the server.
echo.

REM Open browser after short delay, then run server in foreground
start "" cmd /c "timeout /t 2 /nobreak >nul & start "" %URL%"
".venv\Scripts\python.exe" server.py
pause
