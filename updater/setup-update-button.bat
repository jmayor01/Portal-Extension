@echo off
rem ==========================================================================
rem One-time setup for the Portal Extension "Update now" button.
rem Run it once (double-click). No admin rights needed.
rem
rem It does ONE thing: it writes a registry value (under your own account,
rem HKEY_CURRENT_USER) that tells the browser where to find the updater, so
rem the extension's "Update now" button can start it. This is the standard
rem way browser extensions talk to a helper (password managers do the same).
rem
rem It does NOT create any scheduled task, nothing runs in the background,
rem and nothing starts on its own. The updater only runs when you click
rem "Update now", and a window is shown when it does. Run
rem remove-update-button.bat to undo this.
rem ==========================================================================
setlocal
set "HOST=com.apj.portal_extension_updater"
set "MANIFEST=%~dp0%HOST%.json"

echo.
echo This registers the Portal Extension updater for your account so the
echo "Update now" button works. It creates no scheduled task and runs
echo nothing in the background.
echo.

if not exist "%MANIFEST%" (
  echo ERROR: could not find "%MANIFEST%".
  goto :done
)

where git >nul 2>&1
if errorlevel 1 echo WARNING: git was not found. Install Git for Windows, or the button won't work.
if not exist "%~dp0..\.git" echo WARNING: this folder is not a git clone; clone the repository with git.

for %%K in ("Google\Chrome" "Microsoft\Edge" "Chromium" "BraveSoftware\Brave-Browser") do (
  reg add "HKCU\Software\%%~K\NativeMessagingHosts\%HOST%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
)

echo Done. The "Update now" button is ready for Chrome, Edge and Brave.
echo Close the browser completely and reopen it, then try Update now.

:done
echo.
pause
