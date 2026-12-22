# Starts Azurite (if not already running) + the Functions host on :7071.
# PY_PYTHON=3.11 is required: Core Tools otherwise uses the 3.13 launcher default.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

foreach ($cmd in 'azurite', 'func') {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        throw "$cmd not installed. Run: npm i -g azurite azure-functions-core-tools@4"
    }
}

$env:PY_PYTHON = '3.11'

$az = $null
$azuriteUp = [bool](Get-NetTCPConnection -LocalPort 10000 -State Listen -ErrorAction SilentlyContinue)
if (-not $azuriteUp) {
    Write-Host 'starting azurite on 10000-10002...' -ForegroundColor Cyan
    $az = Start-Process -FilePath (Get-Command azurite.cmd).Source `
        -ArgumentList '--silent', '--location', '.azurite', '--skipApiVersionCheck' `
        -WorkingDirectory $PWD -PassThru -WindowStyle Hidden
    Start-Sleep -Seconds 4
} else {
    Write-Host 'azurite already listening on 10000 - reusing it' -ForegroundColor DarkGray
}

try {
    Write-Host 'starting functions host on http://localhost:7071' -ForegroundColor Cyan
    func start --port 7071
}
finally {
    if ($az) { Stop-Process -Id $az.Id -Force -ErrorAction SilentlyContinue }
    Write-Host 'azurite stopped' -ForegroundColor DarkGray
}
