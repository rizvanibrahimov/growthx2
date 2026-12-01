@echo off
title GrowthX Terminal (rrrs)
cd /d "%~dp0"
echo ====================================================
echo        GrowthX Terminal (rrrs) Baslatiliyor...
echo ====================================================
echo.
echo Tarayiciniz aciliyor: http://localhost:3001
echo.
start http://localhost:3001
cd server
node dist/src/index.js
pause
