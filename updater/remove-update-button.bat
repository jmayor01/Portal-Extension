@echo off
rem Removes the Portal Extension "Update now" button registration for your account.
setlocal
set "HOST=com.apj.portal_extension_updater"
for %%K in ("Google\Chrome" "Microsoft\Edge" "Chromium" "BraveSoftware\Brave-Browser") do (
  reg delete "HKCU\Software\%%~K\NativeMessagingHosts\%HOST%" /f >nul 2>&1
)
echo The "Update now" button registration was removed.
echo.
pause
