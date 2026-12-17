@echo off
rem ==========================================================================
rem Turns on automatic updates for Portal Extension on this computer.
rem Run it once (double-click). No admin rights needed.
rem
rem It creates a Windows scheduled task, "Portal Extension Auto Update", that
rem runs auto-update.ps1 hidden every 30 minutes while you are logged in. That
rem script pulls the newest version from GitHub, and the extension reloads
rem itself to use it. It also lets the popup's "Update now" button start an
rem update straight away. Run remove-auto-update.bat to turn it all off.
rem
rem If you move this folder, run this file again from the new place.
rem ==========================================================================
setlocal
set "TASK=Portal Extension Auto Update"
set "RUNNER=%~dp0run-hidden.vbs"

where git >nul 2>&1
if errorlevel 1 (
  echo Git was not found. Install Git for Windows first, then run this again.
  goto :done
)
if not exist "%~dp0..\.git" (
  echo This folder is not a git clone. Clone the repository with git
  echo instead of downloading a ZIP, then run this again from the clone.
  goto :done
)

schtasks /Create /TN "%TASK%" /SC MINUTE /MO 30 /TR "wscript.exe //B //Nologo \"%RUNNER%\"" /F >nul
if errorlevel 1 (
  echo Could not create the scheduled task.
  goto :done
)
schtasks /Run /TN "%TASK%" >nul

rem The popup's "Update now" button opens a portal-extension-update:// link,
rem which runs the same hidden updater straight away. The link's text is
rem ignored: it can only start this one fixed script.
set "PROTO=HKCU\Software\Classes\portal-extension-update"
reg add "%PROTO%" /ve /d "URL:Portal Extension Updater" /f >nul
reg add "%PROTO%" /v "URL Protocol" /d "" /f >nul
reg add "%PROTO%\shell\open\command" /ve /d "wscript.exe //B //Nologo \"%RUNNER%\"" /f >nul

echo Automatic updates are on. The first check is running now; after that
echo it checks every 30 minutes. The extension reloads itself when a new
echo version arrives. The popup's "Update now" button now works too.

:done
echo.
pause
