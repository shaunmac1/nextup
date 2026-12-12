@echo off
REM Windows: double-click to start Next Up beside Virtual DJ.
cd /d "%~dp0"
where node >nul 2>nul || (echo Next Up needs Node.js: download it free from https://nodejs.org & pause & exit /b)
start "Next Up" /min node server.mjs
timeout /t 2 >nul
start msedge --app=http://localhost:8787 --window-size=400,900 || start http://localhost:8787
