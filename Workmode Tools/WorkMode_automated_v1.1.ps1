# Clear Hosts File and Launch Applications
# Run this script as Administrator

$hostsPath = "$env:SystemRoot\System32\drivers\etc\hosts"

# Take ownership and set permissions
takeown /f $hostsPath | Out-Null
icacls $hostsPath /grant Administrators:F | Out-Null

# Default hosts file content
$defaultHosts = @"
# Copyright (c) Microsoft Corporation
# This is a sample HOSTS file used by Microsoft TCP/IP for Windows
#
# This file contains the mappings of IP addresses to host names.
# Each entry should be kept on an individual line.
# The IP address should be placed in the first column followed by the corresponding host name.
# The IP address and the host name should be separated by at least one space.
#
# Additionally, comments (such as these) may be inserted on individual
# lines or following the machine name denoted by a '#' symbol.
#
# For example:
#      102.54.94.97     rhino.acme.com          # source server
#       38.25.63.10     x.acme.com              # x client host
#
# localhost name resolution is handled within DNS itself.
#   127.0.0.1       localhost
#   ::1             localhost

"@

#Reset System Proxy

Write-Host "Resetting Proxy Settings to Default..." -ForegroundColor Cyan

# Disable manual proxy server
Set-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings" ProxyEnable -Value 0

# Clear proxy server value
Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings" -Name ProxyServer -ErrorAction SilentlyContinue

# Enable auto-detect settings
Set-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings" AutoDetect -Value 1

# Reset WinHTTP proxy (system-wide proxy used by services)
netsh winhttp reset proxy

Write-Host "Proxy settings have been reset to default." -ForegroundColor Green

# Overwrite hosts file
Set-Content -Path $hostsPath -Value $defaultHosts -Force

Write-Host "Hosts file reset to default." -ForegroundColor Green

# Overwrite hosts file
Set-Content -Path $hostsPath -Value $defaultHosts -Force

Write-Host "Hosts file reset to default." -ForegroundColor Green

# ===== Launch Applications =====
# Replace these paths with your apps

Start-Process notepad.exe $hostsPath
Start-Process "C:\Program Files\Fortify\Fortify WebInspect\WebInspect.exe"
Start-Process "C:\BurpSuiteCommunity\BurpSuiteCommunity.exe"
Start-Process "C:\Program Files\Common Files\Fortify\Fortify Security Toolkit\ToolkitHost.exe" /Product:RegularExpressionEditor

Write-Host "Applications launched." -ForegroundColor Cyan