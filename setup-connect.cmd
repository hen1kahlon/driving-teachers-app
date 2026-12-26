@echo off
rem Double-click to connect the site: Facebook and Instagram, YouTube, TikTok, receipts reading. See docs\setup-guide-he.md.
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm ci
call npm run --silent setup:connect -- %*
pause
