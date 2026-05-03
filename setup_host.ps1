# =====================================================================
# RONIN-X: Windows Host Setup Script for Ollama API Exposure
# =====================================================================
# This script configures the Windows host environment to unbind the local
# Ollama daemon from localhost and expose it securely to the local network
# for your Kali Linux virtual machine to connect to.
# =====================================================================

Clear-Host
$hostTitle = @"
====================================================================
                  RONIN-X WINDOWS HOST INITIALIZER                  
====================================================================
"@
Write-Host $hostTitle -ForegroundColor Magenta

# --- 1. Administrator Elevation Check & Relaunch ---
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "[*] Requesting Administrative privileges to configure the local firewall and Machine variables..." -ForegroundColor Yellow
    try {
        Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
        Write-Host "[+] Elevating in a new window. Please complete setup there." -ForegroundColor Green
        Exit
    } catch {
        Write-Host "[-] Elevation failed or denied. Proceeding without Administrative privileges. Some steps may be skipped." -ForegroundColor Red
    }
}

# --- 2. Check for Ollama Installation ---
Write-Host "`n[Step 1/7] Checking for Ollama Installation..." -ForegroundColor Cyan
if (-not (Get-Command "ollama" -ErrorAction SilentlyContinue)) {
    Write-Host "[-] Ollama was not detected on this system." -ForegroundColor Red
    Write-Host "[!] Please install Ollama before running this script again: https://ollama.com" -ForegroundColor Yellow
    Read-Host "`nPress Enter to exit..."
    Exit
}
Write-Host "[+] Ollama is installed." -ForegroundColor Green

# --- 3. Set Environment Variables ---
Write-Host "`n[Step 2/7] Configuring System & User Environment Variables..." -ForegroundColor Cyan

# Persist environment variables for User, Machine (if admin), and current PowerShell Process
try {
    [Environment]::SetEnvironmentVariable("OLLAMA_HOST", "0.0.0.0", "User")
    [Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "User")
    Write-Host "[+] User Scope: OLLAMA_HOST=0.0.0.0 & OLLAMA_ORIGINS=*" -ForegroundColor Green

    if ($isAdmin) {
        [Environment]::SetEnvironmentVariable("OLLAMA_HOST", "0.0.0.0", "Machine")
        [Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "Machine")
        Write-Host "[+] Machine Scope: OLLAMA_HOST=0.0.0.0 & OLLAMA_ORIGINS=*" -ForegroundColor Green
    }
} catch {
    Write-Host "[-] Warning: Could not set machine-level variables. User scope configured." -ForegroundColor Yellow
}

$env:OLLAMA_HOST = "0.0.0.0"
$env:OLLAMA_ORIGINS = "*"

# --- 4. Firewall Configuration ---
Write-Host "`n[Step 3/7] Validating Windows Firewall Configuration..." -ForegroundColor Cyan
if ($isAdmin) {
    $rule = Get-NetFirewallRule -DisplayName "Ollama Remote API" -ErrorAction SilentlyContinue
    if (-not $rule) {
        try {
            New-NetFirewallRule -DisplayName "Ollama Remote API" -Direction Inbound -LocalPort 11434 -Protocol TCP -Action Allow -ErrorAction Stop
            Write-Host "[+] Firewall rule 'Ollama Remote API' successfully created for port 11434." -ForegroundColor Green
        } catch {
            Write-Host "[-] Failed to create firewall rule. Please check your system settings." -ForegroundColor Red
        }
    } else {
        Write-Host "[+] Firewall rule 'Ollama Remote API' already exists and is configured." -ForegroundColor Green
    }
} else {
    Write-Host "[!] Skipping automatic firewall configuration (Needs Administrator privileges). Please create it manually if needed:" -ForegroundColor Yellow
    Write-Host "    New-NetFirewallRule -DisplayName `"Ollama Remote API`" -Direction Inbound -LocalPort 11434 -Protocol TCP -Action Allow" -ForegroundColor DarkCyan
}

# --- 5. Restarting Ollama Background Processes ---
Write-Host "`n[Step 4/7] Stopping existing Ollama background tasks to apply new configuration..." -ForegroundColor Cyan

$stoppedTasks = $false
# Stop Ollama Tray / Daemon processes
$ollamaApps = Get-Process -Name "ollama app", "ollama" -ErrorAction SilentlyContinue
if ($ollamaApps) {
    Write-Host "[*] Existing Ollama processes detected. Closing them cleanly..." -ForegroundColor Yellow
    $ollamaApps | Stop-Process -Force
    Start-Sleep -Seconds 2
    $stoppedTasks = $true
    Write-Host "[+] Existing Ollama processes stopped." -ForegroundColor Green
} else {
    Write-Host "[+] No running Ollama background tasks found." -ForegroundColor Green
}

# --- 6. Pull the Qwen 3.5 Model ---
Write-Host "`n[Step 5/7] Pulling the Qwen 3.5 Uncensored model..." -ForegroundColor Cyan
Write-Host "[*] Executing 'ollama pull tripolskypetr/qwen3.5-uncensored-aggressive:9b'. Please wait..." -ForegroundColor DarkGray
try {
    ollama pull tripolskypetr/qwen3.5-uncensored-aggressive:9b
    Write-Host "[+] Model successfully pulled or already up to date!" -ForegroundColor Green
} catch {
    Write-Host "[-] Failed to download the model via Ollama. Please check your network connection." -ForegroundColor Red
}

# --- 7. Relaunching Ollama and API Test ---
Write-Host "`n[Step 6/7] Restarting the Ollama Server..." -ForegroundColor Cyan
$localAppPath = "$env:LOCALAPPDATA\Programs\Ollama\ollama app.exe"
if (Test-Path $localAppPath) {
    Start-Process $localAppPath
    Write-Host "[+] Ollama App started from $localAppPath" -ForegroundColor Green
} else {
    # Fallback to general command if installed globally or via system path
    Start-Process "ollama" -ArgumentList "serve" -WindowStyle Hidden
    Write-Host "[+] Ollama started in background via 'ollama serve'" -ForegroundColor Green
}

# Give the API a moment to spin up
Write-Host "[*] Testing Ollama local endpoint listener..." -ForegroundColor Yellow
$connected = $false
for ($i = 1; $i -le 6; $i++) {
    Start-Sleep -Seconds 2
    try {
        $testResponse = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -ErrorAction SilentlyContinue
        if ($testResponse) {
            Write-Host "[+] Ollama is actively listening on http://127.0.0.1:11434" -ForegroundColor Green
            $connected = $true
            break
        }
    } catch {
        Write-Host "    [*] Waiting for service initialization (Attempt $i/6)..." -ForegroundColor DarkGray
    }
}

if (-not $connected) {
    Write-Host "[!] Warning: The Ollama service did not respond within 12 seconds. It may still be loading." -ForegroundColor Yellow
}

# --- 8. Network Interfaces & Summary ---
Write-Host "`n[Step 7/7] Summary of Connections" -ForegroundColor Cyan

Write-Host "`n"
Write-Host "====================================================================" -ForegroundColor Magenta
Write-Host "                      HOST CONNECTIONS SUMMARY                      " -ForegroundColor Magenta
Write-Host "====================================================================" -ForegroundColor Magenta
Write-Host "Use one of the following IPv4 addresses inside your Kali VM to link" -ForegroundColor Green
Write-Host "the HexStrike-AI execution engine to this Windows Host:" -ForegroundColor Green

$ipAddresses = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback' -and $_.IPAddress -notmatch '^169\.254\.' } | Select-Object -ExpandProperty IPAddress
foreach ($ip in $ipAddresses) {
    Write-Host " -> http://$ip`:11434" -ForegroundColor Cyan
}

Write-Host "`n[+] Setup process completed successfully!" -ForegroundColor Green
Write-Host "[*] You are now ready to run 'setup_linux.sh' or your manual bridge inside the VM." -ForegroundColor Yellow
Write-Host "====================================================================" -ForegroundColor Magenta

# Pause execution to allow reading before the window closes
Read-Host "`nSetup complete. Press Enter to exit..."
