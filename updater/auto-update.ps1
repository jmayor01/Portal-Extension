# ============================================================================
# Portal Extension auto-update
#
# Run every 30 minutes, hidden, by the "Portal Extension Auto Update"
# scheduled task (created by setup-auto-update.bat). It pulls the newest
# version of this clone from GitHub and writes the result to
# "Portal Extension 26.1\update-status.json". The extension reads that file
# and its own manifest.json, notices the new files and reloads itself.
#
# It never overwrites anything: if files in this copy were edited by hand, or
# the copy has its own commits, it skips the update and says so in the
# status file.
#
# Written for Windows PowerShell 5.1 (built into Windows 10/11).
# ============================================================================

$ErrorActionPreference = 'Stop'

class UpdaterError : Exception {
    [string]$Code
    UpdaterError([string]$code, [string]$message) : base($message) { $this.Code = $code }
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ExtensionDir = Join-Path $RepoRoot 'Portal Extension 26.1'
$StatusFile = Join-Path $ExtensionDir 'update-status.json'

# Nobody is watching: never wait for a password prompt or pop up a login.
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'

function Invoke-Git([string[]]$GitArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    $psi.Arguments = ($GitArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
    $psi.WorkingDirectory = $RepoRoot
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8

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

function Write-Status([string]$result, [string]$message) {
    $commit = $null
    $version = $null
    try { $commit = (Invoke-Git @('rev-parse', 'HEAD')).Out } catch { }
    try {
        $manifest = Get-Content -LiteralPath (Join-Path $ExtensionDir 'manifest.json') -Raw -Encoding UTF8
        $version = ($manifest | ConvertFrom-Json).version
    } catch { }

    $status = [ordered]@{
        lastRun = (Get-Date).ToUniversalTime().ToString('o')
        result  = $result
        message = $message
        commit  = $commit
        version = $version
    }
    if (Test-Path -LiteralPath $ExtensionDir) {
        $json = $status | ConvertTo-Json -Compress
        [IO.File]::WriteAllText($StatusFile, $json, (New-Object Text.UTF8Encoding $false))
    }
}

try {
    if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git'))) {
        throw [UpdaterError]::new('notClone', 'This copy was not cloned with git, so it cannot update itself.')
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
    if ($behind -eq 0) {
        Write-Status 'upToDate' "Up to date ($($upstream.Out))."
        exit 0
    }

    if ((Invoke-Git @('status', '--porcelain', '--untracked-files=no')).Out) {
        throw [UpdaterError]::new('localChanges', 'Files in this copy were changed by hand, so the update was skipped to keep them.')
    }
    if ([int](Invoke-Git @('rev-list', '--count', '@{u}..HEAD')).Out -gt 0) {
        throw [UpdaterError]::new('diverged', 'This copy has its own commits that are not on GitHub, so it cannot update automatically.')
    }

    $pull = Invoke-Git @('pull', '--ff-only', '--quiet')
    if ($pull.Code -ne 0) {
        throw [UpdaterError]::new('pullFailed', "git pull failed: $($pull.Err)")
    }
    Write-Status 'updated' "Downloaded $behind new change(s)."
} catch {
    $err = $_.Exception
    $code = 'error'
    if ($err -is [UpdaterError]) { $code = $err.Code }
    Write-Status $code $err.Message
    exit 1
}
