@echo off
rem Turns off automatic updates for Portal Extension on this computer.
schtasks /Delete /TN "Portal Extension Auto Update" /F >nul 2>&1
reg delete "HKCU\Software\Classes\portal-extension-update" /f >nul 2>&1
echo Automatic updates are off.
echo.
pause
