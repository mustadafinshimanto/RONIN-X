<#
.SYNOPSIS
    RONIN-X CLI Engine - PowerShell Launcher
.DESCRIPTION
    Handles all pre-flight checks and launches the Node.js CLI agent.
    Called by run.bat for one-click startup.
#>

param(
    [switch]$SkipModelCheck
)

$ErrorActionPreference = "Continue"

function Write-Banner {
    Write-Host ""
    Write-Host "  RONIN-X" -ForegroundColor Magenta -NoNewline
    Write-Host " Autonomous CLI Agent" -ForegroundColor Cyan
    Write-Host "  =====================================================" -ForegroundColor DarkGray
    Write-Host ""
}

# Resolve script directory
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition

Clear-Host
Write-Banner

# -- Step 1: Check Node.js --
Write-Host "[1/4] Checking Node.js..." -ForegroundColor Cyan
$nodeCmd = Get-Command "node" -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Host "  [X] Node.js is not installed or not in PATH." -ForegroundColor Red
    Write-Host "  [!] Install Node.js >= 20 from https://nodejs.org" -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}
$nodeVersion = & node --version 2>&1
Write-Host "  [+] Node.js $nodeVersion" -ForegroundColor Green

# -- Step 2: Check Ollama --
Write-Host "[2/4] Checking Ollama..." -ForegroundColor Cyan
$ollamaCmd = Get-Command "ollama" -ErrorAction SilentlyContinue
if (-not $ollamaCmd) {
    Write-Host "  [X] Ollama is not installed or not in PATH." -ForegroundColor Red
    Write-Host "  [!] Install Ollama from https://ollama.com" -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}
Write-Host "  [+] Ollama is installed." -ForegroundColor Green

# Check if Ollama is actually serving
$ollamaRunning = $false
try {
    $response = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 3 -ErrorAction Stop
    $ollamaRunning = $true
    Write-Host "  [+] Ollama is running and responding." -ForegroundColor Green
} catch {
    Write-Host "  [*] Ollama is not running. Starting it now..." -ForegroundColor Yellow
    $localAppPath = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama app.exe"
    if (Test-Path $localAppPath) {
        Start-Process $localAppPath
    } else {
        Start-Process "ollama" -ArgumentList "serve" -WindowStyle Hidden
    }

    # Wait for it to come up
    $connected = $false
    for ($i = 1; $i -le 8; $i++) {
        Start-Sleep -Seconds 2
        try {
            $null = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 -ErrorAction Stop
            $connected = $true
            break
        } catch {
            Write-Host "    [*] Waiting for Ollama startup (attempt $i/8)..." -ForegroundColor DarkGray
        }
    }
    if ($connected) {
        Write-Host "  [+] Ollama started successfully." -ForegroundColor Green
        $ollamaRunning = $true
    } else {
        Write-Host "  [X] Failed to start Ollama after 16 seconds." -ForegroundColor Red
        Write-Host "  [!] Please start Ollama manually and try again." -ForegroundColor Yellow
        Write-Host ""
        Read-Host "Press Enter to exit"
        exit 1
    }
}

# -- Step 3: Install dependencies if needed --
Write-Host "[3/4] Checking dependencies..." -ForegroundColor Cyan
$nodeModulesPath = Join-Path $ScriptDir "node_modules"
if (-not (Test-Path $nodeModulesPath)) {
    Write-Host "  [*] Installing npm dependencies (first run)..." -ForegroundColor Yellow
    Push-Location $ScriptDir
    & npm install --silent 2>&1 | Out-Null
    Pop-Location
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  [X] npm install failed." -ForegroundColor Red
        Read-Host "Press Enter to exit"
        exit 1
    }
    Write-Host "  [+] Dependencies installed." -ForegroundColor Green
} else {
    Write-Host "  [+] Dependencies already installed." -ForegroundColor Green
}

# -- Step 4: Launch --
Write-Host "[4/4] Launching RONIN-X CLI Agent..." -ForegroundColor Cyan
Write-Host ""
Write-Host "  =====================================================" -ForegroundColor DarkGray
Write-Host ""

# Use node directly. & is needed in PS for commands in variables, but for direct calls it's optional.
# We want to ensure stdin is correctly passed through.
Push-Location $ScriptDir
# Launching using tsx/esm to handle TypeScript/React-Ink
node --import tsx/esm src/index.tsx
$exitCode = $LASTEXITCODE
Pop-Location

if ($exitCode -ne 0 -and $exitCode -ne 130) { # 130 is usually SIGINT
    Write-Host ""
    Write-Host "  [!] CLI exited with code $exitCode" -ForegroundColor Yellow
    Read-Host "Press Enter to close"
}


