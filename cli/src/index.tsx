#!/usr/bin/env node
/**
 * RONIN-X — Entry Point
 * Mounts the Ink REPL and starts the agent.
 */

import React from "react";
import { render } from "ink";
import { REPL } from "./REPL.js";
import { checkOllamaConnection } from "./ollama.js";
import { CONFIG } from "./config.js";

async function main() {
  const check = await checkOllamaConnection();
  if (!check.ok) {
    console.error(`\n✗ Error: Cannot connect to Ollama at ${CONFIG.ollamaBase}`);
    console.error(`  Make sure Ollama is running.\n`);
    process.exit(1);
  }

  if (!check.hasModel) {
    console.warn(`\n⚠ Warning: Model "${CONFIG.model}" is not pulled or not detected.`);
    console.warn(`  You can try to pull it with: ollama pull ${CONFIG.model}\n`);
  }

  const initialMessage = process.env.RONIN_INITIAL_MESSAGE || undefined;

  const instance = render(<REPL initialMessage={initialMessage} />, {
    patchConsole: true,
    exitOnCtrlC: false,
  });

  try {
    await instance.waitUntilExit();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`\nRONIN-X Error: ${msg}\n`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
