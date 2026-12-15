@echo off
powershell.exe -NoProfile -STA -File "%~dp0scripts\preview-access.ps1"
if errorlevel 1 pause
