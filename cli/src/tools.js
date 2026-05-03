// =====================================================================
// RONIN-X CLI — Tool Execution Engine
// =====================================================================

import { exec } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { CONFIG } from './config.js';
import { webSearch, fetchUrl } from './web.js';

// ── Shell Command Executor ───────────────────────────────────────────
export async function runCommand(command) {
  return new Promise((resolve) => {
    const shell = CONFIG.shell;
    const opts = {
      cwd: CONFIG.cwd,
      shell,
      timeout: CONFIG.shellTimeoutMs,
      maxBuffer: 1024 * 1024 * 10, // 10 MB
      env: { ...process.env, PAGER: 'cat' },
      windowsHide: true,
    };

    const child = exec(command, opts, (error, stdout, stderr) => {
      let output = '';
      if (stdout) output += stdout;
      if (stderr) {
        // On PowerShell, stderr often has progress/verbose noise — trim it
        const cleanStderr = stderr.replace(/\r/g, '').trim();
        if (cleanStderr && cleanStderr !== output.trim()) {
          output += (output ? '\n' : '') + cleanStderr;
        }
      }

      const exitCode = error?.code ?? 0;

      // Truncate if too large
      if (output.length > CONFIG.maxOutputChars) {
        output = output.slice(0, CONFIG.maxOutputChars) +
          `\n...[truncated — ${output.length} total chars]`;
      }

      resolve({
        output: output || '(no output)',
        exitCode,
        error: error ? error.message : null,
      });
    });

    // If the child process hangs and gets killed by timeout, handle gracefully
    child.on('error', (err) => {
      resolve({
        output: `Process error: ${err.message}`,
        exitCode: 1,
        error: err.message,
      });
    });
  });
}

// ── File Reader ──────────────────────────────────────────────────────
export async function readFile(filePath) {
  try {
    const resolved = path.resolve(CONFIG.cwd, filePath);
    const stat = await fs.stat(resolved);

    // Guard against reading huge files
    if (stat.size > 1024 * 1024) { // 1 MB
      return {
        content: `[File too large: ${(stat.size / 1024 / 1024).toFixed(1)} MB. Use run_command to read specific sections with head/tail/Select-String.]`,
        error: null,
      };
    }

    const content = await fs.readFile(resolved, 'utf-8');
    if (content.length > CONFIG.maxOutputChars) {
      return {
        content: content.slice(0, CONFIG.maxOutputChars) +
          `\n...[truncated — ${content.length} total chars]`,
        error: null,
      };
    }
    return { content, error: null };
  } catch (err) {
    return { content: null, error: err.message };
  }
}

// ── File Writer ──────────────────────────────────────────────────────
export async function writeFile(filePath, content) {
  try {
    const resolved = path.resolve(CONFIG.cwd, filePath);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, content, 'utf-8');
    return { success: true, path: resolved, error: null };
  } catch (err) {
    return { success: false, path: null, error: err.message };
  }
}

// ── Directory Lister ─────────────────────────────────────────────────
export async function listDirectory(dirPath) {
  try {
    const resolved = path.resolve(CONFIG.cwd, dirPath || '.');
    const entries = await fs.readdir(resolved, { withFileTypes: true });

    const items = [];
    for (const e of entries) {
      const item = {
        name: e.name,
        type: e.isDirectory() ? 'directory' : 'file',
      };

      // Try to get file size for files (non-blocking)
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
    return { items: null, path: null, error: err.message };
  }
}

// ── Format file size ─────────────────────────────────────────────────
function formatSize(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ── Tool Dispatcher ──────────────────────────────────────────────────
export async function executeTool(toolName, params) {
  // Normalize tool name (model might use variations)
  const normalized = toolName.toLowerCase().replace(/[^a-z_]/g, '');

  switch (normalized) {
    case 'run_command':
    case 'runcommand':
    case 'shell':
    case 'execute': {
      const cmd = params.command || params.cmd || params.script;
      if (!cmd) return 'Error: No command provided. Use {"command": "your command here"}.';
      const result = await runCommand(cmd);
      return `Exit Code: ${result.exitCode}\nOutput:\n${result.output}`;
    }

    case 'read_file':
    case 'readfile':
    case 'cat': {
      const p = params.path || params.file || params.filepath;
      if (!p) return 'Error: No path provided. Use {"path": "your/file/path"}.';
      const result = await readFile(p);
      if (result.error) return `Error: ${result.error}`;
      return result.content;
    }

    case 'write_file':
    case 'writefile':
    case 'save': {
      const p = params.path || params.file || params.filepath;
      const content = params.content || params.data || params.text;
      if (!p) return 'Error: No path provided. Use {"path": "file/path", "content": "..."}.';
      if (content == null) return 'Error: No content provided.';
      const result = await writeFile(p, content);
      if (result.error) return `Error: ${result.error}`;
      return `File written successfully: ${result.path}`;
    }

    case 'list_directory':
    case 'listdirectory':
    case 'ls':
    case 'dir': {
      const p = params.path || params.dir || params.directory || '.';
      const result = await listDirectory(p);
      if (result.error) return `Error: ${result.error}`;
      const lines = result.items.map(i => {
        const icon = i.type === 'directory' ? '📁' : '📄';
        const size = i.size != null ? ` (${formatSize(i.size)})` : '';
        return `${icon} ${i.name}${size}`;
      });
      return `Directory: ${result.path}\n${lines.join('\n')}`;
    }

    case 'web_search':
    case 'websearch':
    case 'search':
    case 'google': {
      const q = params.query || params.q || params.search;
      if (!q) return 'Error: No query provided. Use {"query": "your search query"}';
      const result = await webSearch(q);
      if (result.error) return `Error: ${result.error}`;
      if (!result.results || result.results.length === 0) {
        return result.note || 'No results found. Try a different or broader query.';
      }
      const lines = result.results.map((r, i) =>
        `${i + 1}. **${r.title}**\n   ${r.url}\n   ${r.snippet || '(no snippet)'}\n`
      );
      return `Search results for: "${q}"\n\n${lines.join('\n')}`;
    }

    case 'fetch_url':
    case 'fetchurl':
    case 'fetch':
    case 'curl':
    case 'wget':
    case 'read_url':
    case 'readurl': {
      const u = params.url || params.uri || params.link;
      if (!u) return 'Error: No URL provided. Use {"url": "https://example.com"}';
      const result = await fetchUrl(u);
      if (result.error) return `Error: ${result.error}`;
      return `URL: ${result.url}\nContent-Type: ${result.contentType}\n\n${result.content}`;
    }

    default:
      return `Unknown tool: "${toolName}". Available tools: run_command, read_file, write_file, list_directory, web_search, fetch_url.`;
  }
}
