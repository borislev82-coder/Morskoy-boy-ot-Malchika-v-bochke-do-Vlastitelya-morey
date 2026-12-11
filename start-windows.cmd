@echo off
setlocal
cd /d "%~dp0"
if not exist "server.js" (
  echo Extract all files from the ZIP into a folder, then run this script from that folder.
  pause
  exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or newer from https://nodejs.org/ to start the network server.
  echo To play against the bot without installing Node.js, open index.html from this folder.
  pause
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 (
  echo Node.js 22 or newer is required for network play. To practice offline, open index.html.
  pause
  exit /b 1
)
node server.js --desktop-launch
pause
