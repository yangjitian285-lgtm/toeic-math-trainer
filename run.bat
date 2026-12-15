@echo off
setlocal
cd /d "%~dp0"
if not exist "web\dist\index.html" (
    echo web\dist\index.html not found. Build it first:
    echo   cd web ^&^& npm install ^&^& npm run build
    pause
    exit /b 1
)
echo Starting TOEIC Math Trainer (Web version) at http://127.0.0.1:8502/
echo Close this window to stop the server.
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process http://127.0.0.1:8502/"
python -m http.server 8502 --bind 127.0.0.1 --directory "%~dp0web\dist"
if errorlevel 1 (
    echo.
    echo Failed to start the local server. Opening the file directly instead.
    start "" "%~dp0web\dist\index.html"
    pause
)
