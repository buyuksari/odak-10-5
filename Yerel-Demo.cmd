@echo off
cd /d "%~dp0"
node backend\launch-demo.mjs
if errorlevel 1 pause
