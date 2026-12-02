# Windows adapter checks. Runs in CI on windows-latest; every assertion is
# about this platform, not a substitute for the POSIX shell suite.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$hook = Join-Path $root 'plugins/pes/hooks/session-start.ps1'
$contextPath = Join-Path $root 'plugins/pes/hooks/session-start-context.md'
$context = [System.IO.File]::ReadAllText($contextPath, [System.Text.Encoding]::UTF8)
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("pes-ci-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
$script:pwsh = (Get-Command pwsh).Source

function Assert($condition, $message) {
    if (-not $condition) { Write-Error $message; exit 1 }
}

# The hook writes through [Console]::Write, which bypasses PowerShell's
# pipeline. Run it in a child process and read the redirected stdout.
function Run-Hook([string[]]$arguments) {
    $out = Join-Path $tmp ("out-" + [guid]::NewGuid() + ".txt")
    $process = Start-Process -FilePath $script:pwsh `
        -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $hook) + $arguments) `
        -RedirectStandardOutput $out -NoNewWindow -Wait -PassThru
    Assert ($process.ExitCode -eq 0) "hook exited $($process.ExitCode)"
    return [System.IO.File]::ReadAllText($out)
}

# A T3 Codex session gets the routing text exactly.
$env:T3CODE_THREAD_ID = 'ci'
$env:CODEX_INTERNAL_ORIGINATOR_OVERRIDE = 'T3 Code'
$out = Run-Hook @()
Assert ($out.TrimEnd() -eq $context.TrimEnd()) 'Codex hook did not emit the context file'

# Antigravity gets the same text inside its JSON envelope and nothing else.
$out = Run-Hook @('antigravity')
$json = $out | ConvertFrom-Json
Assert ($null -ne $json.injectSteps[0]) 'Antigravity JSON shape changed'
Assert ($json.injectSteps[0].systemMessage.systemMessage.TrimEnd() -eq $context.TrimEnd()) 'Antigravity JSON lost the context'

# session hook: off suppresses both adapters.
New-Item -ItemType Directory -Path (Join-Path $tmp 'pes') -Force | Out-Null
Set-Content -LiteralPath (Join-Path $tmp 'pes/models.md') -Value 'session hook: off'
$env:XDG_CONFIG_HOME = $tmp
$out = Run-Hook @()
Assert ([string]::IsNullOrWhiteSpace($out)) 'Codex hook ignored session hook: off'
$out = Run-Hook @('antigravity')
Assert ($out.Trim() -eq '{}') 'Antigravity hook ignored session hook: off'

# Manifests parse and name the same distribution.
foreach ($rel in @('.claude-plugin/marketplace.json', 'plugins/pes/.claude-plugin/plugin.json', 'plugins/pes/.codex-plugin/plugin.json', 'plugins/pes/.antigravity-plugin/plugin.json')) {
    $data = Get-Content -Raw -LiteralPath (Join-Path $root $rel) | ConvertFrom-Json
    Assert ($data.name -ne $null -or $data.plugins -ne $null) "$rel is not valid plugin metadata"
}
Remove-Item -Recurse -Force $tmp
Write-Host 'Windows adapter checks passed.'
