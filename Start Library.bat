@echo off
title Library Fee Desk
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please install Node.js v24 or newer from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "dist\server\server\src\index.js" (
  echo Building Library Fee Desk for first run...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
  )
)

echo ========================================================
echo   Library Fee Desk is starting...
echo   PC Browser:  http://localhost:3001
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
  for /f "tokens=1" %%b in ("%%a") do echo   Phone Wi-Fi: http://%%b:3001
)
echo.
echo   Keep this window open while using the app.
echo   Close this window to stop the server.
echo ========================================================
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3001"
node "dist\server\server\src\index.js"

echo.
echo Server stopped.
pause
