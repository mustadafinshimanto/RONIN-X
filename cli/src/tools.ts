// =====================================================================
// RONIN-TUI — Tool Execution Engine
// Ported from RONIN-X's tools.js
// =====================================================================

import { exec } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "./config.js";
import { webSearch, fetchUrl } from "./web.js";

// ── Shell Command Executor ───────────────────────────────────────────
export async function runCommand(command: string): Promise<{ output: string; exitCode: number; error: string | null }> {
  return new Promise((resolve) => {
    const opts = {
      cwd: CONFIG.cwd,
      shell: CONFIG.shell,
      timeout: CONFIG.shellTimeoutMs,
      maxBuffer: 1024 * 1024 * 10,
      env: { ...process.env, PAGER: "cat" },
      windowsHide: true,
    };

    exec(command, opts, (error, stdout, stderr) => {
      let output = "";
      if (stdout) output += stdout;
      if (stderr) {
        const clean = stderr.replace(/\r/g, "").trim();
        if (clean && clean !== output.trim()) output += (output ? "\n" : "") + clean;
      }
      const exitCode = (error as any)?.code ?? 0;
      if (output.length > CONFIG.maxOutputChars)
        output = output.slice(0, CONFIG.maxOutputChars) + `\n...[truncated — ${output.length} total chars]`;
      resolve({ output: output || "(no output)", exitCode, error: error?.message ?? null });
    });
  });
}

// ── File Reader ──────────────────────────────────────────────────────
export async function readFile(filePath: string) {
  try {
    const resolved = path.resolve(CONFIG.cwd, filePath);
    const stat = await fs.stat(resolved);
    if (stat.size > 1024 * 1024)
      return { content: `[File too large: ${(stat.size / 1024 / 1024).toFixed(1)} MB]`, error: null };
    let content = await fs.readFile(resolved, "utf-8");
    if (content.length > CONFIG.maxOutputChars)
      content = content.slice(0, CONFIG.maxOutputChars) + `\n...[truncated]`;
    return { content, error: null };
  } catch (err) {
    return { content: null, error: (err as Error).message };
  }
}

// ── File Writer ──────────────────────────────────────────────────────
export async function writeFile(filePath: string, content: string) {
  try {
    const resolved = path.resolve(CONFIG.cwd, filePath);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, content, "utf-8");
    return { success: true, path: resolved, error: null };
  } catch (err) {
    return { success: false, path: null, error: (err as Error).message };
  }
}

// ── Directory Lister ─────────────────────────────────────────────────
export async function listDirectory(dirPath: string) {
  try {
    const resolved = path.resolve(CONFIG.cwd, dirPath || ".");
    const entries = await fs.readdir(resolved, { withFileTypes: true });
    const items: { name: string; type: string; size?: number }[] = [];
    for (const e of entries) {
      const item: { name: string; type: string; size?: number } = {
        name: e.name,
        type: e.isDirectory() ? "directory" : "file",
      };
      if (!e.isDirectory()) {
        try {
          const stat = await fs.stat(path.join(resolved, e.name));
          item.size = stat.size;
        } catch { /* ignore */ }
      }
      items.push(item);
    }
    return { items, path: resolved, error: null };
  } catch (err) {
    return { items: null, path: null, error: (err as Error).message };
  }
}

function formatSize(bytes?: number): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ── Tool Dispatcher ──────────────────────────────────────────────────
export async function executeTool(toolName: string, params: Record<string, unknown>): Promise<string> {
  const normalized = toolName.toLowerCase().replace(/[^a-z_]/g, "");

  switch (normalized) {
    case "run_command":
    case "runcommand":
    case "shell":
    case "execute": {
      const cmd = (params.command ?? params.cmd ?? params.script) as string | undefined;
      if (!cmd) return 'Error: No command provided.';
      const result = await runCommand(cmd);
      return `Exit Code: ${result.exitCode}\nOutput:\n${result.output}`;
    }

    case "read_file":
    case "readfile":
    case "cat": {
      const p = (params.path ?? params.file ?? params.filepath) as string | undefined;
      if (!p) return 'Error: No path provided.';
      const result = await readFile(p);
      if (result.error) return `Error: ${result.error}`;
      return result.content!;
    }

    case "write_file":
    case "writefile": {
      const p = (params.path ?? params.file) as string | undefined;
      const content = (params.content ?? params.data ?? params.text) as string | undefined;
      if (!p) return 'Error: No path provided.';
      if (content == null) return 'Error: No content provided.';
      const result = await writeFile(p, content);
      if (result.error) return `Error: ${result.error}`;
      return `File written: ${result.path}`;
    }

    case "list_directory":
    case "listdirectory":
    case "ls":
    case "dir": {
      const p = (params.path ?? params.dir ?? ".") as string;
      const result = await listDirectory(p);
      if (result.error) return `Error: ${result.error}`;
      const lines = result.items!.map((i) => {
        const icon = i.type === "directory" ? "📁" : "📄";
        const size = i.size != null ? ` (${formatSize(i.size)})` : "";
        return `${icon} ${i.name}${size}`;
      });
      return `Directory: ${result.path}\n${lines.join("\n")}`;
    }

    case "web_search":
    case "websearch":
    case "search": {
      const q = (params.query ?? params.q) as string | undefined;
      if (!q) return 'Error: No query provided.';
      const result = await webSearch(q);
      if (result.error) return `Error: ${result.error}`;
      if (!result.results?.length) return result.note ?? "No results found.";
      return `Search: "${q}"\n\n` + result.results.map((r, i) =>
        `${i + 1}. **${r.title}**\n   ${r.url}\n   ${r.snippet || "(no snippet)"}`
      ).join("\n\n");
    }

    case "fetch_url":
    case "fetchurl":
    case "fetch":
    case "curl": {
      const u = (params.url ?? params.uri) as string | undefined;
      if (!u) return 'Error: No URL provided.';
      const result = await fetchUrl(u);
      if (result.error) return `Error: ${result.error}`;
      return `URL: ${result.url}\nContent-Type: ${result.contentType}\n\n${result.content}`;
    }

    default:
      return `Unknown tool: "${toolName}". Available: run_command, read_file, write_file, list_directory, web_search, fetch_url`;
  }
}
