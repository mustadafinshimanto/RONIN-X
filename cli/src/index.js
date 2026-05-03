#!/usr/bin/env node
// =====================================================================
// RONIN-X CLI — Entry Point
// =====================================================================
//
// An autonomous CLI agent powered by Ollama.
// Supports tool calling, streaming responses, and a gradient spinner.
// =====================================================================

import readline from 'node:readline';
import { CONFIG } from './config.js';
import { checkConnection } from './ollama.js';
import { agentLoop } from './agent.js';
import { printBanner, createThinkingSpinner, C, divider } from './ui.js';

// ── Globals ──────────────────────────────────────────────────────────
const conversationHistory = [
  { role: 'system', content: CONFIG.systemPrompt },
];

let isProcessing = false;
let currentAbort = null;
let ctrlCCount = 0;
let ctrlCTimer = null;

// ── Startup ──────────────────────────────────────────────────────────
async function main() {
  printBanner();

  const connSpinner = createThinkingSpinner('Connecting to Ollama');
  connSpinner.start();

  const conn = await checkConnection();

  if (!conn.ok) {
    connSpinner.fail('Cannot reach Ollama');
    console.log();
    console.log(C.error('  ✗ Failed to connect to Ollama at: ') + C.bold(CONFIG.ollamaBase));
    console.log(C.muted(`    Error: ${conn.error}`));
    console.log();
    console.log(C.warn('  Make sure Ollama is running (ollama serve).'));
    console.log();
  } else if (!conn.hasModel) {
    connSpinner.warn('Model not found');
    console.log();
    console.log(C.warn('  ⚠ Model not detected: ') + C.bold(CONFIG.model));
    console.log(C.muted('    Pull it with: ') + C.cyan(`ollama pull ${CONFIG.model}`));
    console.log();
  } else {
    connSpinner.succeed('Connected to Ollama');
    console.log(C.dim('  Model: ') + C.accent(CONFIG.model));
  }

  console.log();
  divider();
  console.log(C.muted('  Type your request and press Enter.'));
  console.log(C.muted('  Commands: ') + C.cyan('/clear') + C.muted(' reset │ ') +
    C.cyan('/exit') + C.muted(' quit │ ') + C.cyan('/help') + C.muted(' commands'));
  divider();
  console.log();

  // Main Loop
  while (true) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    const askQuestion = (query) => new Promise((resolve) => rl.question(query, resolve));

    // Handle Ctrl+C
    rl.on('SIGINT', () => {
      if (isProcessing && currentAbort) {
        currentAbort.abort();
        currentAbort = null;
        console.log(C.warn('\n\n  ⚠ Generation cancelled.\n'));
        isProcessing = false;
        rl.close();
        return;
      }

      ctrlCCount++;
      if (ctrlCTimer) clearTimeout(ctrlCTimer);

      if (ctrlCCount >= 2) {
        console.log(C.dim('\n\n  Goodbye.\n'));
        rl.close();
        process.exit(0);
      }

      console.log(C.dim('\n  Press Ctrl+C again to exit, or type /exit.'));
      ctrlCTimer = setTimeout(() => { ctrlCCount = 0; }, 2000);
    });

    try {
      const parts = process.cwd().split(/[\\/]/).filter(Boolean);
      const minPath = parts.length > 2 ? '.../' + parts.slice(-2).join('/') : process.cwd().replace(/\\/g, '/');
      const prompt = isProcessing ? '' : `${C.cyan(minPath)} ${C.brand('❯ ')}`;
      const input = await askQuestion(prompt);
      rl.close();

      if (input === null || input === undefined) {
        // Only happens if stdin is closed
        break;
      }

      const trimmed = input.trim();
      if (!trimmed) continue;

      // Handle Slash Commands
      if (trimmed.startsWith('/')) {
        const cmd = trimmed.toLowerCase();
        if (cmd === '/exit' || cmd === '/quit' || cmd === '/q') {
          console.log(C.dim('\n  Goodbye.\n'));
          break;
        }
        if (cmd === '/clear' || cmd === '/reset') {
          conversationHistory.length = 0;
          conversationHistory.push({ role: 'system', content: CONFIG.systemPrompt });
          console.log(C.success('\n  ✓ History cleared.\n'));
          continue;
        }
        if (cmd === '/help' || cmd === '/?') {
          showHelp();
          continue;
        }
        if (cmd === '/model') {
          console.log(C.dim(`\n  Model: ${CONFIG.model}\n`));
          continue;
        }
        console.log(C.warn(`\n  Unknown command: ${trimmed}\n`));
        continue;
      }

      // Process Message
      isProcessing = true;
      currentAbort = new AbortController();

      try {
        await agentLoop(trimmed, conversationHistory, CONFIG.maxToolRounds, currentAbort.signal);
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.log(C.error(`\n  Agent error: ${err.message}\n`));
        }
      } finally {
        isProcessing = false;
        currentAbort = null;
      }

      // Compact history if needed
      checkHistoryCompaction();
    } catch (err) {
      const msg = err?.message || '';
      if (msg.includes('closed') || msg.includes('EOF')) {
        // If it's a closed error, don't break immediately, try to keep going unless it's fatal
        console.log(C.dim('\n  (Input stream interrupted...)\n'));
        continue;
      }
      console.error(C.error(`\n  Loop error: ${msg}\n`));
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
}


function showHelp() {
  console.log();
  console.log(C.bold('  Available commands:'));
  console.log(C.cyan('    /clear    ') + C.muted('Reset conversation history'));
  console.log(C.cyan('    /exit     ') + C.muted('Quit the CLI'));
  console.log(C.cyan('    /model    ') + C.muted('Show current model info'));
  console.log(C.cyan('    /help     ') + C.muted('Show this help'));
  console.log();
}

function checkHistoryCompaction() {
  const estimatedTokens = conversationHistory.reduce((sum, m) => sum + Math.ceil(m.content.length / 4), 0);
  if (estimatedTokens > 8000) {
    const systemMsg = conversationHistory[0];
    const kept = conversationHistory.slice(-10);
    const dropped = conversationHistory.length - 1 - kept.length;
    conversationHistory.length = 0;
    conversationHistory.push(systemMsg);
    conversationHistory.push({
      role: 'user',
      content: `[System note: ${dropped} old messages were compacted.]`,
    });
    conversationHistory.push(...kept);
    console.log(C.dim(`\n  (Auto-compacted history: dropped ${dropped} messages)\n`));
  }
}

// ── Global Error Handlers ───────────────────────────────────────────
process.on('uncaughtException', (err) => {
  if (err.message.includes('aborted') || err.message.includes('terminated')) return;
  console.error(C.error(`\n  Uncaught: ${err.message}`));
  isProcessing = false;
});

process.on('unhandledRejection', (reason) => {
  if (reason?.message?.includes('aborted')) return;
  console.error(C.error(`\n  Unhandled: ${reason?.message || reason}`));
  isProcessing = false;
});

main().catch((err) => {
  console.error(C.error(`\nFatal startup error: ${err.message}`));
  process.exit(1);
});
