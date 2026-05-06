# RONIN-X: Autonomous AI Agent for Terminal Warfare

<p align="center">
  <img src="ronin_x_logo.png" alt="RONIN-X Logo" width="300" />
</p>

[![GitHub](https://img.shields.io/badge/GitHub-RONIN--X-blue?logo=github)](https://github.com/mustadafinshimanto/RONIN-X)

**RONIN-X** is an autonomous AI agent built for terminal warfare. Moving away from manual scripts and basic interfaces, this project utilizes a **Multi-Agent Model Context Protocol (MCP)** architecture to bridge deep GPU computing on a Windows Host directly with specialized penetration testing toolkits on a Kali Linux virtual machine.

---

## 🏗️ Architecture

The system is broken down into three specialized tiers:

| Layer | Component | Description |
| :--- | :--- | :--- |
| **The Brain** (Host) | **Qwen 3.5 9B Uncensored** | Hosted on Windows via Ollama, utilizing an RTX 3070 Ti. Brings native reasoning loops without the "policing" constraints of traditional models. |
| **The Bridge** (Network) | **Ollama Remote API** | Securely exposes the GPU backend locally on `http://0.0.0.0:11434` over VirtualBox Host-Only/Bridged networks. |
| **The Hands** (VM) | **RONIN-X CLI Agent** | An autonomous Node.js/TypeScript agent that executes commands, manages files, and performs web research directly on the terminal. Can be bridged from Kali to Windows for unified operations. |

---

## 🚀 Deployment Guide

### Phase 1: Host Configuration (Windows)
The Windows environment must be configured to unbind the local Ollama daemon from localhost and expose it to the subnetwork.

1. Install [Ollama](https://ollama.com) on your Windows machine if you haven't already.
2. Open PowerShell as Administrator and run the provided initialization script:
   ```powershell
   .\setup_host.ps1
   ```
3. **What the script does automatically for you:**
   - Detects if you are running as Administrator and elevates if needed to apply firewall rules.
   - Sets required system environment variables (`OLLAMA_HOST` & `OLLAMA_ORIGINS`).
   - Registers a new Windows firewall rule for Port `11434` to accept traffic from the Kali VM.
   - Gracefully restarts active Ollama instances to immediately apply new variables.
   - Pulls the 5.6GB `tripolskypetr/qwen3.5-uncensored-aggressive:9b` model directly.
   - Lists available local IP addresses to make configuring the Linux Bridge incredibly easy.

---

### Phase 2: Virtual Machine Configuration (Kali)
Switch to your Kali Linux virtual machine (or any guest VM). Since RONIN-X runs its execution layer on the host for maximum performance, you simply connect to the host's bridge.

1. **On Windows Host:** Start the remote listener (see Remote Access section below).
2. **On Kali VM:** Ensure `netcat` is installed and connect to the host gateway:
   ```bash
   nc 10.0.2.2 2222
   ```
3. The autonomous agent will now launch directly in your Kali terminal, executing tasks on the host while you maintain control from the VM.

---

Once the agent is active (either locally or via the Remote Bridge), you can deploy it autonomously to run sequences. RONIN-X will securely format inputs, parse outputs directly back into context, and maintain log visibility on the terminal without locking the shell.

**Current State & Known Limitations:**
- **The Brain (Host):** Qwen 3.5 is active and responding on the Windows side.
- **The Hands:** Custom autonomous CLI agent is ready for local and remote operations.
- **The Bridge:** `remote_listener.ts` handles the VM-to-Host tunnel.
- **Host CLI Agent:** The `ronin-x-cli` is fully functional with file, command, and web tools.

---

## 🖥️ RONIN-X CLI Agent

An autonomous CLI agent (inspired by Gemini CLI) that runs directly on the Windows host. It connects to the local Ollama instance and can execute shell commands, read/write files, and navigate the filesystem — all autonomously.

### Quick Start
To launch the agent instantly with full pre-flight checks, dependency automation, and crash protection, simply use the root-level batch file:
```cmd
.\run_ronin_cli.bat
```

Alternatively, you can manually run via PowerShell from the `cli` folder:
```powershell
cd cli
npm install
npm start
```

### Features
- **Autonomous Agent Loop** — The model reasons, calls tools, processes results, and loops until the task is done.
- **Streaming Responses** — Tokens stream to the terminal in real-time as the model generates.
- **Hacking Animation** — Gradient-cycling spinner (like Gemini CLI) while the model is processing.
- **Local Tool Calling** — `run_command`, `read_file`, `write_file`, `list_directory`.
- **Online Tool Calling** — `web_search` and `fetch_url` to search the web and read pages without API keys.
- **Robustness & Stability** — Complete error trapping via global handlers, automatic duplicate tool call detection, and Resilient REPL loops that prevent crashing.
- **Conversation History** — Multi-turn context maintained across the session.
- **Slash Commands** — `/clear`, `/exit`, `/model`, `/history`, `/compact`, `/help`.

### Environment Variables
| Variable | Default | Description |
| :--- | :--- | :--- |
| `RONIN_MODEL` | `tripolskypetr/qwen3.5-uncensored-aggressive:9b` | Override the Ollama model |
| `RONIN_OLLAMA_URL` | `http://127.0.0.1:11434` | Override the Ollama API endpoint |

### Remote Access (VM-to-Host Bridge)

You can use the RONIN-X CLI from a guest VM (like Kali) while the main processing and Ollama model run on the Windows host. This is useful for controlling your host-side AI agent directly from your pentesting environment.

#### 1. Start the Remote Listener on Windows
From the `cli/src` directory on your Windows host, start the proxy listener:
```bash
# Using Node.js directly
node remote_listener.js
```
*Note: This starts a TCP server on port 2222 that proxies the RONIN-X CLI.*

#### 2. Connect from Kali VM
In your Kali terminal, connect to the host using Netcat:
```bash
# Standard VirtualBox NAT Gateway
nc 10.0.2.2 2222

# If using Host-Only Networking
nc 192.168.56.1 2222
```

The CLI will launch interactively within your Kali terminal, maintaining full color support and autonomous tool execution on the Windows host.

---

## ⚠️ Disclaimer
**RONIN-X** is engineered exclusively for authorized, ethical security assessments, red teaming, and educational environments. This deployment utilizes uncensored inference parameters. Unauthorized deployment of this architecture against infrastructure without explicit, documented consent is illegal and unethical. Use responsibly.
