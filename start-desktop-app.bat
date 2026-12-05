@echo off
title MoneyDesk 360 Desktop
cd /d "%~dp0"
if not exist node_modules\electron (
  echo Installing desktop components, please wait...
  call npm install
)
call npm run desktop
