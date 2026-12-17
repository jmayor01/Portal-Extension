@echo off
rem Started by the browser. Must print nothing itself: stdout carries the messages.
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0portal-updater.ps1" %*
