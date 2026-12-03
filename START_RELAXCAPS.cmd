@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo RelaxCaps: http://localhost:3000
echo Откройте этот адрес в браузере. Для остановки нажмите Ctrl+C.
node server.js
pause
