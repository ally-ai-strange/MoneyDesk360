@echo off
title MoneyDesk 360
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this file again.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing MoneyDesk 360 for the first time, please wait...
  call npm install --omit=dev
)
start "" http://localhost:4360
node server\index.js
pause
