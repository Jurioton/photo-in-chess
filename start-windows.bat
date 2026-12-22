@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js from https://nodejs.org first. & pause & exit /b 1)
if not exist node_modules call npm install --omit=dev
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
pause
