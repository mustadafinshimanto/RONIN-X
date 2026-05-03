// =====================================================================
// RONIN-X CLI — Autonomous Agent Loop
// =====================================================================
//
// This is the core agent: it sends user messages to the model, parses
// tool_call blocks from the response, executes them, feeds results back,
// and loops until the model produces a final answer with no more tool calls.
// =====================================================================

import { chatStream } from './ollama.js';
import { executeTool } from './tools.js';
import { createThinkingSpinner, printToolCall, printToolResult, printMarkdown, C, divider } from './ui.js';

// ── Tool Call Parser ─────────────────────────────────────────────────
// Extracts tool calls from model output with ultra-robust loose matching.
function extractToolCalls(text) {
  const calls = [];
  if (!text) return calls;

  // Extract all valid JSON objects containing "tool" and "params"
  const jsonRegex = /\{\s*"tool"\s*:\s*"([^"]+)"\s*,\s*"params"\s*:\s*(\{[\s\S]*?\})\s*\}/gi;
  let match;
  while ((match = jsonRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed.tool && parsed.params && typeof parsed.tool === 'string') {
        calls.push(parsed);
      }
    } catch {
      // continue matching
    }
  }

  // Also match reversed key order
  const reverseRegex = /\{\s*"params"\s*:\s*(\{[\s\S]*?\})\s*,\s*"tool"\s*:\s*"([^"]+)"\s*\}/gi;
  while ((match = reverseRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed.tool && parsed.params && typeof parsed.tool === 'string') {
        calls.push(parsed);
      }
    } catch {
      // continue matching
    }
  }

  if (calls.length > 0) return calls;

  // Pattern 2: ```tool_call ... ``` or any backticks fallback
  const fallbackRegex = /```(?:tool_call|json)?\s*\n?([\s\S]*?)```/gi;
  while ((match = fallbackRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed.tool && parsed.params) {
        calls.push(parsed);
      }
    } catch {
      const innerMatch = match[1].match(/\{[\s\S]*"tool"\s*:\s*"[^"]+"\s*[\s\S]*"params"\s*:\s*\{[\s\S]*\}[\s\S]*\}/i);
      if (innerMatch) {
        try {
          const parsed = JSON.parse(innerMatch[0]);
          if (parsed.tool && parsed.params) {
            calls.push(parsed);
          }
        } catch { /* ignore */ }
      }
    }
  }

  return calls;
}


// ── Agent Loop ───────────────────────────────────────────────────────
export async function agentLoop(userMessage, conversationHistory, maxRounds, abortSignal) {
  // Add user message
  conversationHistory.push({ role: 'user', content: userMessage });

  let round = 0;
  const executedCallSignatures = new Set(); // track to prevent duplicate calls

  while (round < maxRounds) {
    round++;

    // Check abort before starting
    if (abortSignal?.aborted) {
      return;
    }

    // ── Phase 1: Think ───────────────────────────────────────────
    const spinner = createThinkingSpinner(
      round === 1 ? 'PROCESSING' : `ROUND ${round}`
    );
    spinner.start();

    let fullResponse = '';

    try {
      fullResponse = await chatStream(conversationHistory, (token) => {
        if (abortSignal?.aborted) return;
        fullResponse += token;
      }, abortSignal);
    } catch (err) {
      spinner.stop();

      const msg = err?.message || '';
      const isAbort = abortSignal?.aborted ||
        err.name === 'AbortError' ||
        msg.includes('aborted') ||
        msg.includes('terminated') ||
        msg.includes('cancelled');

      if (isAbort) {
        return; 
      }

      console.log();
      console.log(C.error(`  ✗ Fatal Error: ${err.message}`));
      console.log();
      return;
    }

    if (abortSignal?.aborted) {
      spinner.stop();
      return;
    }

    spinner.stop();

    const toolCallKeywords = ['```tool_call', '```tool', '```json', '{"tool":', '{\n  "tool":', '{\r\n  "tool":'];
    let hasToolCall = false;
    for (const kw of toolCallKeywords) {
      if (fullResponse.includes(kw)) {
        hasToolCall = true;
        break;
      }
    }

    if (!hasToolCall) {
      const reverseKeywords = ['{"params":', '{\n  "params":', '{\r\n  "params":'];
      for (const kw of reverseKeywords) {
        if (fullResponse.includes(kw)) {
          hasToolCall = true;
          break;
        }
      }
    }

    if (!hasToolCall && fullResponse.trim()) {
      console.log();
      divider(round === 1 ? 'RESPONSE' : `ROUND ${round}`, C.purple);
      printMarkdown(fullResponse);
      console.log();
    }

    // Save assistant reply
    if (fullResponse.trim()) {
      conversationHistory.push({ role: 'assistant', content: fullResponse });
    } else if (round === 1) {
      console.log(C.warn('  ⚠ Model returned an empty response.'));
      return;
    }

    // ── Phase 2: Parse tool calls ────────────────────────────────
    const toolCalls = extractToolCalls(fullResponse);

    if (toolCalls.length === 0) {
      return;
    }

    // ── Phase 3: Execute tools ──────────────────────────────────
    divider('TOOL EXECUTION', C.cyan);

    const toolResults = [];
    let allDuplicates = true;

    for (const call of toolCalls) {
      if (abortSignal?.aborted) return;

      const signature = JSON.stringify({ tool: call.tool, params: call.params });
      if (executedCallSignatures.has(signature)) {
        console.log(C.warn(`  ⚠ Skipping duplicate: ${call.tool}`));
        continue;
      }
      executedCallSignatures.add(signature);
      allDuplicates = false;

      printToolCall(call.tool, call.params);

      const execSpinner = createThinkingSpinner('RUNNING');
      execSpinner.start();

      let result;
      let isError = false;
      try {
        result = await executeTool(call.tool, call.params);
        if (typeof result === 'string' && result.startsWith('Error:')) isError = true;
      } catch (err) {
        result = `Execution error: ${err.message}`;
        isError = true;
      }

      execSpinner.stop();
      printToolResult(result, isError);

      toolResults.push({ tool: call.tool, result });
    }

    if (allDuplicates) {
      conversationHistory.push({
        role: 'user',
        content: 'All tool calls were duplicates. Present your final answer now.',
      });
      continue;
    }

    const combinedResults = toolResults
      .map((r, i) => `[Tool ${i + 1}: ${r.tool}]\n${r.result}`)
      .join('\n\n');

    conversationHistory.push({
      role: 'user',
      content: `Tool execution results:\n${combinedResults}\n\nPresent your final answer or call another tool.`,
    });
  }

  console.log(C.warn(`\n  ⚠ Max rounds (${maxRounds}) reached.\n`));
}

