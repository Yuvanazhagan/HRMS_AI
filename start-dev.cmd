@echo off
rem One-click wrapper for start-dev.ps1 (works from cmd or double-click)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dev.ps1" %*
