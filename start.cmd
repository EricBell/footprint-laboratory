@echo off
rem Start Footprint Lab on Windows: installs dependencies on first run,
rem then serves the app at http://localhost:5173.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or later is required: https://nodejs.org/
  exit /b 1
)

if not exist node_modules (
  call npm install
  if errorlevel 1 exit /b 1
)

call npm start
