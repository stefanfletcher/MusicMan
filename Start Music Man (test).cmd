@echo off
rem Double-click to start in test mode (no keys needed).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" -Dev
if errorlevel 1 pause
