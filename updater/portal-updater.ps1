# ============================================================================
# Portal Extension updater (native messaging host)
#
# The browser starts this when the popup's "Update now" button is clicked.
# Native messaging is the standard, documented way for an extension to talk
# to a small local program (password managers and antivirus extensions use
# it the same way). This host:
#   - reads one message, {command:"check"} or {command:"update"},
#   - runs git in THIS clone only (the folder above updater\),
#   - replies with the result,
# then exits. There is no scheduled task, no hidden launcher and no custom
# link: it only runs when the button is clicked, and only this extension is
# allowed to start it (see allowed_origins in the host manifest).
#
# Messages use Chrome's native-messaging framing: a 4-byte little-endian
# length, then that many bytes of UTF-8 JSON, on stdin and stdout. Only
# those bytes may go to stdout, so git output is captured, not printed.
#
# Written for Windows PowerShell 5.1 (built into Windows 10/11).
# ============================================================================

$ErrorActionPreference = 'Stop'

# An error the extension can explain to the user (Code is shown as a hint).
class UpdaterError : Exception {
    [string]$Code
    UpdaterError([string]$code, [string]$message) : base($message) { $this.Code = $code }
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ManifestPath = 'Portal Extension 26.1/manifest.json'
$env:GIT_TERMINAL_PROMPT = '0'

function Read-Message {
    $stdin = [Console]::OpenStandardInput()
    $header = New-Object byte[] 4
    $read = 0
    while ($read -lt 4) {
        $n = $stdin.Read($header, $read, 4 - $read)
        if ($n -le 0) { return $null }
        $read += $n
    }
    $length = [BitConverter]::ToInt32($header, 0)
    if ($length -le 0 -or $length -gt 65536) { return $null }
    $body = New-Object byte[] $length
    $read = 0
    while ($read -lt $length) {
        $n = $stdin.Read($body, $read, $length - $read)
        if ($n -le 0) { return $null }
        $read += $n
    }
    return [Text.Encoding]::UTF8.GetString($body) | ConvertFrom-Json
}

function Send-Message($message) {
    $json = $message | ConvertTo-Json -Compress -Depth 5
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    $stdout = [Console]::OpenStandardOutput()
    $stdout.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
    $stdout.Write($bytes, 0, $bytes.Length)
    $stdout.Flush()
}

# Finds git.exe. The browser starts this script with its own PATH, which may
# not include Git (Git for Windows set to "Git Bash only", Git installed after
# the browser was opened, or only GitHub Desktop's built-in Git), so the usual
# install folders are checked too.
$script:GitExe = $null
function Find-Git {
    if ($script:GitExe) { return $script:GitExe }
    $candidates = New-Object System.Collections.Generic.List[string]

    # PATH as it is now in the registry (newer than the browser's copy).
    $paths = @(
        [Environment]::GetEnvironmentVariable('Path', 'Machine'),
        [Environment]::GetEnvironmentVariable('Path', 'User'),
        $env:Path
    ) -join ';'
    foreach ($dir in ($paths -split ';')) {
        if (-not $dir) { continue }
        $dir = [Environment]::ExpandEnvironmentVariables($dir.Trim('"'))
        $candidates.Add((Join-Path $dir 'git.exe'))
    }

    # Git for Windows: install folder from the registry, then default folders.
    foreach ($key in @('HKLM:\SOFTWARE\GitForWindows', 'HKCU:\SOFTWARE\GitForWindows',
                       'HKLM:\SOFTWARE\WOW6432Node\GitForWindows')) {
        try {
            $dir = (Get-ItemProperty -LiteralPath $key -Name InstallPath -ErrorAction Stop).InstallPath
            if ($dir) { $candidates.Add((Join-Path $dir 'cmd\git.exe')) }
        } catch { }
    }
    $userPrograms = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Programs' } else { $null }
    foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramW6432, $userPrograms)) {
        if ($base) { $candidates.Add((Join-Path $base 'Git\cmd\git.exe')) }
    }

    # GitHub Desktop's built-in Git (newest app-* folder first).
    $desktop = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'GitHubDesktop' } else { $null }
    if ($desktop -and (Test-Path -LiteralPath $desktop)) {
        Get-ChildItem -LiteralPath $desktop -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object { $candidates.Add((Join-Path $_.FullName 'resources\app\git\cmd\git.exe')) }
    }

    foreach ($c in $candidates) {
        try { if (Test-Path -LiteralPath $c -PathType Leaf) { $script:GitExe = $c; return $c } } catch { }
    }
    throw [UpdaterError]::new('noGit', 'Git is not installed, or could not be found.')
}

function Invoke-Git([string[]]$GitArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = Find-Git
    $psi.Arguments = ($GitArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
    $psi.WorkingDirectory = $RepoRoot
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
    try { $p = [Diagnostics.Process]::Start($psi) }
    catch { throw [UpdaterError]::new('noGit', 'Git is not installed, or not on PATH.') }
    $p.StandardInput.Close()
    $errTask = $p.StandardError.ReadToEndAsync()
    $out = $p.StandardOutput.ReadToEnd()
    $p.WaitForExit()
    return [pscustomobject]@{ Code = $p.ExitCode; Out = $out.Trim(); Err = $errTask.Result.Trim() }
}

function Get-LocalVersion {
    $raw = Get-Content -LiteralPath (Join-Path $RepoRoot $ManifestPath) -Raw -Encoding UTF8
    return ($raw | ConvertFrom-Json).version
}

function Get-Status {
    if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git'))) {
        throw [UpdaterError]::new('notClone', "This copy was not cloned with git, so it cannot update itself.")
    }
    $fetch = Invoke-Git @('fetch', '--quiet')
    if ($fetch.Code -ne 0) { throw [UpdaterError]::new('fetchFailed', "Couldn't reach GitHub: $($fetch.Err)") }
    $upstream = Invoke-Git @('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')
    if ($upstream.Code -ne 0) { throw [UpdaterError]::new('noUpstream', 'This copy is not on a branch that tracks GitHub.') }
    return [pscustomobject]@{
        branch  = $upstream.Out
        current = Get-LocalVersion
        behind  = [int](Invoke-Git @('rev-list', '--count', 'HEAD..@{u}')).Out
        ahead   = [int](Invoke-Git @('rev-list', '--count', '@{u}..HEAD')).Out
        dirty   = [bool](Invoke-Git @('status', '--porcelain', '--untracked-files=no')).Out
    }
}

function Invoke-Update {
    $s = Get-Status
    if ($s.behind -eq 0) { return @{ ok = $true; updated = $false; current = $s.current } }
    if ($s.dirty) { throw [UpdaterError]::new('localChanges', 'Files in this copy were changed by hand, so the update was stopped to keep them.') }
    if ($s.ahead -gt 0) { throw [UpdaterError]::new('diverged', 'This copy has its own commits that are not on GitHub, so it cannot update automatically.') }
    $pull = Invoke-Git @('pull', '--ff-only', '--quiet')
    if ($pull.Code -ne 0) { throw [UpdaterError]::new('pullFailed', "git pull failed: $($pull.Err)") }
    return @{ ok = $true; updated = $true; previous = $s.current; current = Get-LocalVersion }
}

try {
    $request = Read-Message
    if ($null -eq $request) { exit 0 }
    switch ($request.command) {
        'check'  { $s = Get-Status; Send-Message @{ ok = $true; current = $s.current; behind = $s.behind; ahead = $s.ahead; dirty = $s.dirty } }
        'update' { Send-Message (Invoke-Update) }
        default  { Send-Message @{ ok = $false; code = 'badCommand'; error = "Unknown command: $($request.command)" } }
    }
} catch {
    $err = $_.Exception
    $code = if ($err -is [UpdaterError]) { $err.Code } else { 'error' }
    Send-Message @{ ok = $false; code = $code; error = $err.Message }
}
