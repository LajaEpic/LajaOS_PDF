@echo off
title PDF Ultra Splitter - Local Server
cd /d "%~dp0"

set "PORT=8000"
set "URL=http://127.0.0.1:%PORT%"

echo ========================================================
echo       PDF ULTRA SPLITTER - 100%% CLIENT-SIDE WEB APP
echo ========================================================
echo.

where python >nul 2>nul
if %errorlevel%==0 (
    echo [OK] Starting local server with python at %URL%
    echo      Press Ctrl+C in this window to stop the server.
    echo.
    start "" "%URL%"
    python -m http.server %PORT% --bind 127.0.0.1
    goto :end
)

where py >nul 2>nul
if %errorlevel%==0 (
    echo [OK] Starting local server with py launcher at %URL%
    echo      Press Ctrl+C in this window to stop the server.
    echo.
    start "" "%URL%"
    py -m http.server %PORT% --bind 127.0.0.1
    goto :end
)

echo [ERROR] Python was not found in PATH.
echo         Please install Python 3.8+ from https://www.python.org/
echo         (or serve this folder using any static HTTP server).
echo.
pause
exit /b 1

:end
if errorlevel 1 (
    echo.
    echo [INFO] Local server stopped.
    pause
)
