@echo off
rem ==========================================================================
rem Installs the Portal Extension updater for the current Windows user.
rem Run it once (double-click). No admin rights needed: it only adds
rem registry entries under HKEY_CURRENT_USER that tell the browsers where
rem the updater is. Run uninstall.bat to remove them.
rem
rem If you move this folder, run install.bat again from the new place.
rem ==========================================================================
setlocal
set "HOST=com.apj.portal_extension_updater"
set "MANIFEST=%~dp0%HOST%.json"

if not exist "%MANIFEST%" (
  echo Could not find %MANIFEST%
  goto :done
)

for %%K in ("Google\Chrome" "Microsoft\Edge" "Chromium" "BraveSoftware\Brave-Browser") do (
  reg add "HKCU\Software\%%~K\NativeMessagingHosts\%HOST%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
)
echo Updater installed for Chrome, Edge, Opera and Brave.

where git >nul 2>&1
if errorlevel 1 (
  echo.
  echo WARNING: git was not found. Install Git for Windows, or the update
  echo button will not work.
)

if not exist "%~dp0..\.git" (
  echo.
  echo WARNING: this folder is not a git clone. Clone the repository with
  echo git instead of downloading a ZIP, or the update button will not work.
)

:done
echo.
pause
