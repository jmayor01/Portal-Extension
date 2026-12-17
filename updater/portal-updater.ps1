# ============================================================================
# Portal Extension updater (native messaging host)
#
# The browser starts this script (through portal-updater.bat) when the
# extension's "Check for updates" / "Update now" buttons are clicked. It
# receives one message, answers it and exits.
#
# It only accepts two commands, "check" and "update", and only runs git in
# the clone this file lives in (the folder above updater\). The browser
# only lets the Portal Extension talk to it: see allowed_origins in
# com.apj.portal_extension_updater.json.
#
# Message format (Chrome native messaging): a 4-byte length in native byte
# order, then that many bytes of UTF-8 JSON, on stdin and stdout. Nothing
# else may be written to stdout.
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
$ExtensionFolder = 'Portal Extension 26.1'
$ManifestPath = "$ExtensionFolder/manifest.json"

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

function Invoke-Git([string[]]$GitArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    $psi.Arguments = ($GitArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
    $psi.WorkingDirectory = $RepoRoot
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    # git must not read the browser's message pipe, and must never wait for
    # a password typed into a console nobody can see.
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
    $psi.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'

    try {
        $process = [Diagnostics.Process]::Start($psi)
    } catch {
        throw [UpdaterError]::new('noGit', 'Git is not installed, or not on PATH.')
    }
    $process.StandardInput.Close()
    $errTask = $process.StandardError.ReadToEndAsync()
    $out = $process.StandardOutput.ReadToEnd()
    $process.WaitForExit()

    return [pscustomobject]@{
        Code = $process.ExitCode
        Out  = $out.Trim()
        Err  = $errTask.Result.Trim()
    }
}

function Get-VersionFromJson([string]$json) {
    return ($json | ConvertFrom-Json).version
}

function Get-LocalVersion {
    $path = Join-Path $RepoRoot $ManifestPath
    return Get-VersionFromJson (Get-Content -LiteralPath $path -Raw -Encoding UTF8)
}

function Get-Status {
    if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git'))) {
        throw [UpdaterError]::new('notClone', "$RepoRoot is not a git clone. Clone the repository instead of downloading a ZIP.")
    }

    $fetch = Invoke-Git @('fetch', '--quiet')
    if ($fetch.Code -ne 0) {
        throw [UpdaterError]::new('fetchFailed', "Couldn't reach GitHub: $($fetch.Err)")
    }

    $upstream = Invoke-Git @('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')
    if ($upstream.Code -ne 0) {
        throw [UpdaterError]::new('noUpstream', 'This copy is not on a branch that tracks GitHub (for example main).')
    }

    $behind = [int](Invoke-Git @('rev-list', '--count', 'HEAD..@{u}')).Out
    $ahead = [int](Invoke-Git @('rev-list', '--count', '@{u}..HEAD')).Out
    $changes = (Invoke-Git @('status', '--porcelain', '--untracked-files=no')).Out

    $latest = $null
    $remoteManifest = Invoke-Git @('show', "@{u}:$ManifestPath")
    if ($remoteManifest.Code -eq 0) {
        $latest = Get-VersionFromJson $remoteManifest.Out
    }

    return [pscustomobject]@{
        branch  = $upstream.Out
        current = Get-LocalVersion
        latest  = $latest
        behind  = $behind
        ahead   = $ahead
        dirty   = [bool]$changes
    }
}

function Invoke-Check {
    $status = Get-Status
    return @{
        ok      = $true
        branch  = $status.branch
        current = $status.current
        latest  = $status.latest
        behind  = $status.behind
        ahead   = $status.ahead
        dirty   = $status.dirty
    }
}

function Invoke-Update {
    $status = Get-Status
    if ($status.behind -eq 0) {
        return @{ ok = $true; updated = $false; current = $status.current }
    }
    if ($status.dirty) {
        throw [UpdaterError]::new('localChanges', 'Files in this copy were changed by hand, so the update was stopped to avoid overwriting them.')
    }
    if ($status.ahead -gt 0) {
        throw [UpdaterError]::new('diverged', 'This copy has commits that are not on GitHub, so it cannot be updated automatically.')
    }

    $pull = Invoke-Git @('pull', '--ff-only', '--quiet')
    if ($pull.Code -ne 0) {
        throw [UpdaterError]::new('pullFailed', "git pull failed: $($pull.Err)")
    }
    return @{ ok = $true; updated = $true; previous = $status.current; current = Get-LocalVersion }
}

try {
    $request = Read-Message
    if ($null -eq $request) { exit 0 }

    switch ($request.command) {
        'check'  { Send-Message (Invoke-Check) }
        'update' { Send-Message (Invoke-Update) }
        default  { Send-Message @{ ok = $false; code = 'badCommand'; error = "Unknown command: $($request.command)" } }
    }
} catch {
    $err = $_.Exception
    $code = 'error'
    if ($err -is [UpdaterError]) { $code = $err.Code }
    Send-Message @{ ok = $false; code = $code; error = $err.Message }
}
