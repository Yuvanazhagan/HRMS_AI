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

    $localSettings = Join-Path $Backend 'local.settings.json'
    $settingsObj = $null
    $settingsCreated = $false
    $settingsChanged = $false
    if (Test-Path $localSettings) {
        try {
            $settingsObj = Get-Content -Path $localSettings -Raw -Encoding UTF8 | ConvertFrom-Json -ErrorAction Stop
        } catch {
            Write-Host 'Warning: existing apps\backend\local.settings.json is not valid JSON - leaving it unchanged.' -ForegroundColor Yellow
        }
    } else {
        $settingsObj = [pscustomobject]@{ IsEncrypted = $false; Values = [pscustomobject]@{} }
        $settingsCreated = $true
        $settingsChanged = $true
    }
    if ($null -ne $settingsObj) {
        if (-not ($settingsObj.PSObject.Properties.Name -contains 'IsEncrypted')) {
            $settingsObj | Add-Member -NotePropertyName IsEncrypted -NotePropertyValue $false
            $settingsChanged = $true
        }
        if (-not ($settingsObj.PSObject.Properties.Name -contains 'Values') -or $null -eq $settingsObj.Values) {
            $settingsObj | Add-Member -NotePropertyName Values -NotePropertyValue ([pscustomobject]@{}) -Force
            $settingsChanged = $true
        }
        $desiredValues = [ordered]@{
            AzureWebJobsStorage             = 'UseDevelopmentStorage=true'
            FUNCTIONS_WORKER_RUNTIME        = 'python'
            PYTHON_ENABLE_WORKER_EXTENSIONS = '0'
            languageWorkers__python__defaultExecutablePath = $VenvPython
        }
        foreach ($key in $desiredValues.Keys) {
            $prop = $settingsObj.Values.PSObject.Properties[$key]
            if ($null -eq $prop -or [string]::IsNullOrEmpty([string]$prop.Value)) {
                $settingsObj.Values | Add-Member -NotePropertyName $key -NotePropertyValue $desiredValues[$key] -Force
                $settingsChanged = $true
            }
        }
        $prop = $settingsObj.Values.PSObject.Properties['languageWorkers__python__defaultExecutablePath']
        if ($null -eq $prop -or $prop.Value -ne $VenvPython) {
            $settingsObj.Values | Add-Member -NotePropertyName 'languageWorkers__python__defaultExecutablePath' -NotePropertyValue $VenvPython -Force
            $settingsChanged = $true
        }
        if ($settingsChanged) {
            $settingsObj | ConvertTo-Json -Depth 6 | Set-Content -Path $localSettings -Encoding UTF8
            if ($settingsCreated) {
                Write-Host 'Created apps\backend\local.settings.json' -ForegroundColor DarkGray
            } else {
                Write-Host 'Updated apps\backend\local.settings.json (Python interpreter path)' -ForegroundColor DarkGray
            }
        }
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
