# Starts Azurite + the Functions host with the interpreter Core Tools actually uses.
#
# Why this exists: on this machine Core Tools launches through the `py` launcher,
# whose default is Python 3.13 - not PATH `python`, and not the venv. Without
# PY_PYTHON=3.11 the host imports from 3.13's site-packages and every Azure SDK
# looks "missing".
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

foreach ($cmd in 'azurite', 'func') {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        throw "$cmd not installed. Run: npm i -g azurite azure-functions-core-tools@4"
    }
}

$env:PY_PYTHON = '3.11'

Write-Host "starting azurite on 10000-10002..." -ForegroundColor Cyan
$az = Start-Process -FilePath (Get-Command azurite.cmd).Source `
    -ArgumentList '--silent', '--location', '.azurite', '--skipApiVersionCheck' `
    -WorkingDirectory $PWD -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 4

try {
    Write-Host "starting functions host on http://localhost:7071" -ForegroundColor Cyan
    func start --port 7071
}
finally {
    Stop-Process -Id $az.Id -Force -ErrorAction SilentlyContinue
    Write-Host "azurite stopped" -ForegroundColor DarkGray
}
