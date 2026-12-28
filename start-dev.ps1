#requires -Version 5.1
<#
.SYNOPSIS
    Start the whole HRMS AI project (backend + frontend) with one command.

.DESCRIPTION
    Run from the repository root (or double-click start-dev.cmd). Steps:
      1. Ensure Docker Desktop is running and start Postgres, Azurite, Mailpit
      2. Apply database migrations + seed (idempotent)
      3. Start backend  - Azure Functions host (Python from apps\backend\.venv, else Python 3.11) -> http://localhost:7071
      4. Start frontend - Next.js dev server in .\apps\frontend -> http://localhost:3000

    Press Ctrl+C to stop the backend and frontend.

.PARAMETER NoBrowser
    Do not open http://localhost:3000 in the default browser.

.PARAMETER TimeoutSec
    Auto-stop after N seconds (0 = run until Ctrl+C). Useful for scripted checks.

.PARAMETER StopContainers
    Also stop the Docker services (Postgres, Azurite, Mailpit) when exiting.
#>
[CmdletBinding()]
param(
    [switch]$NoBrowser,
    [int]$TimeoutSec = 0,
    [switch]$StopContainers
)

$ErrorActionPreference = 'Stop'

$Root     = $PSScriptRoot
$Backend  = Join-Path $Root 'apps\backend'
$Frontend = Join-Path $Root 'apps\frontend'

function Test-PortListening([int]$port) {
    return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-Tcp([string]$address, [int]$port, [int]$timeoutSec) {
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    while ((Get-Date) -lt $deadline) {
        $tcp = New-Object System.Net.Sockets.TcpClient
        try { $tcp.Connect($address, $port); $tcp.Close(); return $true } catch { } finally { $tcp.Dispose() }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Wait-Http([string]$url, [int]$timeoutSec) {
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    while ((Get-Date) -lt $deadline) {
        try {
            $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
            if ($r.StatusCode -eq 200) { return $true }
        } catch { }
        Start-Sleep -Milliseconds 800
    }
    return $false
}

function Stop-ListeningPort([int]$port) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}

# ---------------------------------------------------------------- preflight
if (-not (Test-Path $Backend))  { throw "Missing backend folder:  $Backend" }
if (-not (Test-Path $Frontend)) { throw "Missing frontend folder: $Frontend" }
foreach ($exe in 'docker', 'func.cmd', 'npm.cmd', 'node.exe') {
    if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) {
        throw "$exe not found on PATH. Install Docker Desktop, Node 20+, and: npm i -g azure-functions-core-tools@4"
    }
}
# Python: prefer apps\backend\.venv, otherwise fall back to Python 3.11 via the py launcher
$VenvPython = Join-Path $Backend '.venv\Scripts\python.exe'
if (Test-Path $VenvPython) {
    $UseVenv    = $true
    $PythonExe  = $VenvPython
    $PythonArgs = @()
    Write-Host "Using Python from .venv: $VenvPython" -ForegroundColor DarkGray
} elseif (Get-Command 'py' -ErrorAction SilentlyContinue) {
    $UseVenv    = $false
    $PythonExe  = 'py'
    $PythonArgs = @('-3.11')
    Write-Host 'Using Python 3.11 via py launcher (no apps\backend\.venv found)' -ForegroundColor DarkGray
} else {
    throw 'No Python interpreter found. Install Python 3.11, or create apps\backend\.venv and run: pip install -r requirements.txt'
}

$busy = @(7071, 3000) | Where-Object { Test-PortListening $_ }
if ($busy) {
    Write-Host "Port(s) already in use: $($busy -join ', '). Stop the existing process first (Ctrl+C in its window)." -ForegroundColor Red
    exit 1
}

# local-only config files (gitignored)
$envFile = Join-Path $Backend '.env'
if (-not (Test-Path $envFile)) {
    Copy-Item (Join-Path $Backend '.env.example') $envFile
    Write-Host 'Created apps\backend\.env from .env.example' -ForegroundColor DarkGray
}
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
    }
    if ($UseVenv) {
        $desiredValues['languageWorkers__python__defaultExecutablePath'] = $PythonExe
    }
    foreach ($key in $desiredValues.Keys) {
        $prop = $settingsObj.Values.PSObject.Properties[$key]
        if ($null -eq $prop -or [string]::IsNullOrEmpty([string]$prop.Value)) {
            $settingsObj.Values | Add-Member -NotePropertyName $key -NotePropertyValue $desiredValues[$key] -Force
            $settingsChanged = $true
        }
    }
    if ($UseVenv) {
        $prop = $settingsObj.Values.PSObject.Properties['languageWorkers__python__defaultExecutablePath']
        if ($null -eq $prop -or $prop.Value -ne $PythonExe) {
            $settingsObj.Values | Add-Member -NotePropertyName 'languageWorkers__python__defaultExecutablePath' -NotePropertyValue $PythonExe -Force
            $settingsChanged = $true
        }
    }
    if ($settingsChanged) {
        $settingsObj | ConvertTo-Json -Depth 6 | Set-Content -Path $localSettings -Encoding UTF8
        if ($settingsCreated) {
            Write-Host 'Created apps\backend\local.settings.json' -ForegroundColor DarkGray
        } else {
            Write-Host 'Updated apps\backend\local.settings.json (Python runtime settings)' -ForegroundColor DarkGray
        }
    }
}

# ---------------------------------------------------------------- docker
$dockerUp = $false
try {
    docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    $dockerUp = ($LASTEXITCODE -eq 0)
} catch { $dockerUp = $false }

if (-not $dockerUp) {
    $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (Test-Path $desktop) {
        Write-Host 'Starting Docker Desktop (waiting up to 2 minutes)...' -ForegroundColor Cyan
        Start-Process -FilePath $desktop | Out-Null
        $deadline = (Get-Date).AddSeconds(120)
        while ((Get-Date) -lt $deadline) {
            Start-Sleep -Seconds 4
            docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
            if ($LASTEXITCODE -eq 0) { $dockerUp = $true; break }
        }
    }
}
if (-not $dockerUp) { throw 'Docker is not running. Start Docker Desktop and try again.' }

Write-Host 'Starting Docker services (Postgres :5433, Azurite :10000, Mailpit :8025)...' -ForegroundColor Cyan
Push-Location $Backend
try {
    docker compose up -d
    if ($LASTEXITCODE -ne 0) { throw 'docker compose up -d failed' }
} finally { Pop-Location }

if (-not (Wait-Tcp '127.0.0.1' 5433 60))  { throw 'Postgres did not start on port 5433' }
if (-not (Wait-Tcp '127.0.0.1' 10000 60)) { throw 'Azurite did not start on port 10000' }

# ---------------------------------------------------------------- database
Write-Host 'Applying database migrations + seed...' -ForegroundColor Cyan
Push-Location $Backend
try {
    & $PythonExe @PythonArgs scripts\db_init.py
    if ($LASTEXITCODE -ne 0) { throw 'Database init failed (apps\backend\scripts\db_init.py)' }
} finally { Pop-Location }

# ---------------------------------------------------------------- frontend deps
if (-not (Test-Path (Join-Path $Frontend 'node_modules'))) {
    Write-Host 'Installing frontend dependencies (first run only, a few minutes)...' -ForegroundColor Cyan
    Push-Location $Frontend
    try {
        & npm.cmd ci --no-audit --no-fund | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed in apps\frontend' }
    } finally { Pop-Location }
}

# ---------------------------------------------------------------- start both
$backendProc = $null
$frontendProc = $null
$failed = $false

try {
    Write-Host 'Starting backend (Azure Functions on :7071)...' -ForegroundColor Cyan
    if ($UseVenv) {
        Remove-Item Env:PY_PYTHON -ErrorAction SilentlyContinue
    } else {
        $env:PY_PYTHON = '3.11'
    }
    $backendProc = Start-Process -FilePath (Get-Command func.cmd).Source `
        -ArgumentList 'start', '--port', '7071' `
        -WorkingDirectory $Backend -NoNewWindow -PassThru

    Write-Host 'Starting frontend (Next.js dev server on :3000)...' -ForegroundColor Cyan
    $frontendProc = Start-Process -FilePath 'cmd.exe' `
        -ArgumentList '/c', 'npm run dev' `
        -WorkingDirectory $Frontend -NoNewWindow -PassThru

    Write-Host 'Waiting for backend  http://localhost:7071/api/health ...' -ForegroundColor DarkGray
    if (-not (Wait-Http 'http://localhost:7071/api/health' 150)) { throw 'Backend did not become healthy within 150s' }

    Write-Host 'Waiting for frontend http://localhost:3000 ...' -ForegroundColor DarkGray
    if (-not (Wait-Http 'http://localhost:3000/' 180)) { throw 'Frontend did not respond within 180s' }

    Write-Host ''
    Write-Host '==============================================================' -ForegroundColor Green
    Write-Host '  HRMS AI - backend + frontend are running' -ForegroundColor Green
    Write-Host ''
    Write-Host '  Frontend :  http://localhost:3000' -ForegroundColor Green
    Write-Host '  Backend  :  http://localhost:7071/api/health' -ForegroundColor Green
    Write-Host '  Mailpit  :  http://localhost:8025' -ForegroundColor Green
    Write-Host ''
    Write-Host '  Press Ctrl+C to stop backend and frontend.' -ForegroundColor Green
    Write-Host '==============================================================' -ForegroundColor Green
    Write-Host ''

    if (-not $NoBrowser) { try { Start-Process 'http://localhost:3000' } catch { } }

    $started = Get-Date
    while ($true) {
        Start-Sleep -Milliseconds 500
        if ($backendProc.HasExited)  { throw "Backend process exited unexpectedly (code $($backendProc.ExitCode))" }
        if ($frontendProc.HasExited) { throw "Frontend process exited unexpectedly (code $($frontendProc.ExitCode))" }
        if ($TimeoutSec -gt 0 -and ((Get-Date) - $started).TotalSeconds -ge $TimeoutSec) {
            Write-Host "TimeoutSec=$TimeoutSec reached - stopping." -ForegroundColor DarkGray
            break
        }
    }
}
catch {
    if ($_.Exception.Message -notmatch 'The pipeline has been stopped') {
        Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red
        $failed = $true
    }
}
finally {
    Write-Host ''
    Write-Host 'Stopping...' -ForegroundColor Yellow
    foreach ($proc in @($frontendProc, $backendProc)) {
        if ($proc -and -not $proc.HasExited) { taskkill /PID $proc.Id /T /F 2>$null | Out-Null }
    }
    foreach ($port in 3000, 7071) { Stop-ListeningPort $port }
    if ($StopContainers) {
        Push-Location $Backend
        try { docker compose stop 2>$null | Out-Null } finally { Pop-Location }
        Write-Host 'Docker services stopped.' -ForegroundColor DarkGray
    } else {
        Write-Host 'Docker services (Postgres, Azurite, Mailpit) are still running. Stop with: cd apps\backend; docker compose down' -ForegroundColor DarkGray
    }
    Write-Host 'Stopped.' -ForegroundColor Yellow
}

if ($failed) { exit 1 }
exit 0
