@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo ติดตั้ง package ครั้งแรก...
  call npm install --omit=dev
)
set PORT=3080
node --no-warnings server/server.js
pause
