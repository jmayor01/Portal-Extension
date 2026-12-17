@echo off
rem Started by the browser as a native messaging host when you click
rem "Update now". It talks to the browser over stdin/stdout, so it must
rem not print anything itself.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0portal-updater.ps1" %*
