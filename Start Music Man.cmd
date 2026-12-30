@echo off
rem Double-click to start I Am the Music Man. The window closes once the game is open.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" 
if errorlevel 1 pause
