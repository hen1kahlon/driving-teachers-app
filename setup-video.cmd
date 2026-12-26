@echo off
rem Double-click to put the two keys of the video editing in their place and start editing. See docs\setup-guide-he.md.
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm ci
call npm run --silent setup:video
if errorlevel 1 (
  pause
  exit /b 1
)
call worker\start.cmd
