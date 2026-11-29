@echo off
cd /d "%~dp0"
if not exist node_modules call npm ci || goto :fail
call npm run build || goto :fail
echo Open http://localhost:4000 in your browser
call npm start
:fail
pause
