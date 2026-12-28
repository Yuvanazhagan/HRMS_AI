# Starts Azurite (if not already running) + the Functions host on :7071.
# Python is auto-detected: apps\backend\.venv if present, otherwise Python 3.11 via
# the py launcher (PY_PYTHON=3.11 avoids Core Tools picking the 3.13 launcher default).
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$Backend = (Get-Location).Path

foreach ($cmd in 'azurite', 'func') {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        throw "$cmd not installed. Run: npm i -g azurite azure-functions-core-tools@4"
    }
}

$VenvPython = Join-Path $Backend '.venv\Scripts\python.exe'
if (Test-Path $VenvPython) {
    Write-Host "Using Python from .venv: $VenvPython" -ForegroundColor DarkGray
    if (-not (Test-Path (Join-Path $Backend 'local.settings.json'))) {
        [ordered]@{
            IsEncrypted = $false
            Values      = [ordered]@{
                AzureWebJobsStorage                                 = 'UseDevelopmentStorage=true'
                FUNCTIONS_WORKER_RUNTIME                            = 'python'
                PYTHON_ENABLE_WORKER_EXTENSIONS                     = '0'
                languageWorkers__python__defaultExecutablePath      = $VenvPython
            }
        } | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $Backend 'local.settings.json') -Encoding UTF8
        Write-Host 'Created apps\backend\local.settings.json' -ForegroundColor DarkGray
    }
    Remove-Item Env:PY_PYTHON -ErrorAction SilentlyContinue
} else {
    $env:PY_PYTHON = '3.11'
}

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
