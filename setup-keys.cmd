@echo off
rem Double-click to put your keys in their places. See docs\setup-guide-he.md.
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm ci
call npm run --silent setup:keys
pause
