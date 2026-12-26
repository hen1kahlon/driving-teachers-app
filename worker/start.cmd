@echo off
rem Double-click to edit videos on this computer. Closing the window stops the work; a video in the middle can be retried in the app.
chcp 65001 >nul
cd /d "%~dp0.."
if not exist .env.worker (
  copy .env.worker.example .env.worker >nul
  echo Fill in the settings file that opens now, save it, and double-click start.cmd again.
  start notepad .env.worker
  pause
  exit /b 1
)
call npm run --silent worker:check
if errorlevel 1 (
  pause
  exit /b 1
)
call npm run --silent worker
pause
