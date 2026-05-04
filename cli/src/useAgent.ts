/**
 * useAgent — Ollama/Qwen3 streaming hook for Ink.
 *
 * This is the central bridge between Decepticon's Ink TUI and
 * RONIN-X's Ollama agent loop. It replicates useAgent's public
 * interface so the REPL screen needs zero changes.
 *
 * Instead of streaming from LangGraph Platform, it:
 *  1. Calls Ollama's /api/chat with the full conversation
 *  2. Parses tool_call JSON blocks from the response
 *  3. Executes tools via the RONIN-X tool engine
 *  4. Feeds results back and loops until no more tool calls
 *
 * Key design decisions:
 *  - RunState: "idle" | "connecting" | "streaming"  (no "paused")
 *  - Events are added to a React state array as they happen
 *  - Token streaming feeds into ai_message events in real-time
 */

import { useState, useCallback, useRef } from "react";
import { streamChat } from "./ollama.js";
import { executeTool } from "./tools.js";
import { CONFIG } from "./config.js";
import type { AgentEvent, AgentEventType, ChatMessage, RunState } from "./types.js";

// ── Tool call extraction (identical to RONIN-X agent.js) ─────────────

function extractToolCalls(text: string): Array<{ tool: string; params: Record<string, unknown> }> {
  const calls: Array<{ tool: string; params: Record<string, unknown> }> = [];
  if (!text) return calls;

  // Primary: bare JSON objects with "tool" + "params"
  const jsonRegex = /\{\s*"tool"\s*:\s*"([^"]+)"\s*,\s*"params"\s*:\s*(\{[\s\S]*?\})\s*\}/gi;
  let m: RegExpExecArray | null;
  while ((m = jsonRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(m[0]);
      if (parsed.tool && parsed.params) calls.push(parsed);
    } catch { /* continue */ }
  }

  const reverseRegex = /\{\s*"params"\s*:\s*(\{[\s\S]*?\})\s*,\s*"tool"\s*:\s*"([^"]+)"\s*\}/gi;
  while ((m = reverseRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(m[0]);
      if (parsed.tool && parsed.params) calls.push(parsed);
    } catch { /* continue */ }
  }

  if (calls.length > 0) return calls;

  // Fallback: ```tool_call ... ``` blocks
  const blockRegex = /```(?:tool_call|json)?\s*\n?([\s\S]*?)```/gi;
  while ((m = blockRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(m[1]!.trim());
      if (parsed.tool && parsed.params) calls.push(parsed);
    } catch { /* ignore */ }
  }

  return calls;
}

function hasToolCallKeyword(text: string): boolean {
  const keywords = [
    "```tool_call", "```tool", "```json",
    '{"tool":', '{\n  "tool":', '{\r\n  "tool":',
    '{"params":', '{\n  "params":', '{\r\n  "params":',
  ];
  return keywords.some((kw) => text.includes(kw));
}

// ── Public interface matching Decepticon's useAgent ───────────────────

export interface StreamStats {
  startTime: number;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
}

interface UseAgentReturn {
  submit: (message: string) => void;
  interrupt: () => void;
  cancel: () => void;
  resume: (value?: string) => void;
  enqueue: (message: string) => void;
  clearQueuedMessage: () => void;
  events: AgentEvent[];
  runState: RunState;
  isStreaming: boolean;
  pendingTool: { name: string; args: Record<string, unknown> } | null;
  streamStats: StreamStats | null;
  activeAgent: string | null;
  assistantId: string;
  queuedMessage: string | null;
  activeQuestion: null;
  answerQuestion: (value: string | string[]) => void;
  error: string | null;
  clearEvents: () => void;
  addSystemEvent: (content: string) => void;
}

// ── Hook ─────────────────────────────────────────────────────────────

export function useAgent(_opts?: { resumeThread?: boolean }): UseAgentReturn {
  // Conversation history (includes system prompt)
  const historyRef = useRef<ChatMessage[]>([
    { role: "system", content: CONFIG.systemPrompt },
  ]);

  // Stable refs
  const abortRef = useRef<AbortController | null>(null);
  const eventsRef = useRef<AgentEvent[]>([]);
  const queuedRef = useRef<string | null>(null);
  const executedSigsRef = useRef<Set<string>>(new Set());

  // React state
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [runState, setRunState] = useState<RunState>("idle");
  const [pendingTool, setPendingTool] = useState<{ name: string; args: Record<string, unknown> } | null>(null);
  const [streamStats, setStreamStats] = useState<StreamStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queuedMessage, setQueuedMessage] = useState<string | null>(null);

  // ── Helpers ────────────────────────────────────────────────────────

  const addEvent = useCallback((partial: Omit<AgentEvent, "id" | "timestamp">) => {
    const ev: AgentEvent = {
      ...partial,
      id: `${Date.now()}-${Math.random()}`,
      timestamp: Date.now(),
    };
    eventsRef.current = [...eventsRef.current, ev];
    setEvents(eventsRef.current);
  }, []);

  const addSystemEvent = useCallback(
    (content: string) => addEvent({ type: "system", content }),
    [addEvent],
  );

  const updateLastAiMessage = useCallback((appendText: string) => {
    const evs = eventsRef.current;
    const last = evs[evs.length - 1];
    if (last && last.type === "ai_message") {
      const updated = { ...last, content: last.content + appendText };
      eventsRef.current = [...evs.slice(0, -1), updated];
      setEvents(eventsRef.current);
    } else {
      const ev: AgentEvent = {
        type: "ai_message",
        content: appendText,
        id: `${Date.now()}-${Math.random()}`,
        timestamp: Date.now(),
      };
      eventsRef.current = [...evs, ev];
      setEvents(eventsRef.current);
    }
  }, []);

  // ── Agent Loop ─────────────────────────────────────────────────────

  const runAgentLoop = useCallback(
    async (userMessage: string, abort: AbortController) => {
      const history = historyRef.current;

      // Push user message to history
      history.push({ role: "user", content: userMessage });

      let round = 0;
      const maxRounds = CONFIG.maxToolRounds;
      let tokenCount = 0;
      const startTime = Date.now();

      setStreamStats({ startTime, totalTokens: 0, promptTokens: 0, completionTokens: 0 });

      while (round < maxRounds) {
        round++;
        if (abort.signal.aborted) break;

        // ── Stream response from Qwen3 ─────────────────────────────
        let fullResponse = "";

        try {
          for await (const token of streamChat(history, abort.signal)) {
            if (abort.signal.aborted) break;
            fullResponse += token;
            tokenCount += 1; // approximate token count by chunks
            setStreamStats({
              startTime,
              totalTokens: tokenCount,
              promptTokens: 0,
              completionTokens: tokenCount,
            });

            // Stream non-tool text to the TUI in real-time
            if (!hasToolCallKeyword(fullResponse)) {
              updateLastAiMessage(token);
            }
          }
        } catch (err) {
          if (abort.signal.aborted) break;
          setError((err as Error).message);
          break;
        }

        if (abort.signal.aborted) break;

        // Save to history
        if (fullResponse.trim()) {
          history.push({ role: "assistant", content: fullResponse });
        } else {
          break;
        }

        // ── Parse tool calls ────────────────────────────────────────
        const toolCalls = extractToolCalls(fullResponse);

        if (toolCalls.length === 0) {
          // No tool calls — if we streamed non-tool text, we're done
          if (!hasToolCallKeyword(fullResponse)) break;

          // The whole response was a tool block but we couldn't parse it
          addSystemEvent("⚠ Could not parse tool call — presenting raw response.");
          break;
        }

        // If we were streaming tool-call text, update the existing ai_message or add one now
        if (hasToolCallKeyword(fullResponse)) {
          // Strip the tool block from display text
          const displayText = fullResponse
            .replace(/```(?:tool_call|json)?[\s\S]*?```/gi, "")
            .replace(/\{[\s\S]*?"tool"[\s\S]*?\}/gi, "")
            .trim();

          const evs = eventsRef.current;
          const last = evs[evs.length - 1];
          if (last && last.type === "ai_message") {
            if (displayText) {
              last.content = displayText;
              setEvents([...evs]);
            } else {
              eventsRef.current = evs.slice(0, -1);
              setEvents(eventsRef.current);
            }
          } else if (displayText) {
            addEvent({ type: "ai_message", content: displayText });
          }
        }

        // ── Execute tools ───────────────────────────────────────────
        const toolResults: Array<{ tool: string; result: string }> = [];
        let allDuplicates = true;

        for (const call of toolCalls) {
          if (abort.signal.aborted) break;

          const sig = JSON.stringify({ tool: call.tool, params: call.params });
          if (executedSigsRef.current.has(sig)) {
            addSystemEvent(`⚠ Skipping duplicate: ${call.tool}`);
            continue;
          }
          executedSigsRef.current.add(sig);
          allDuplicates = false;

          // Show pending tool in status bar
          setPendingTool({ name: call.tool, args: call.params });

          let result: string;
          let isError = false;
          try {
            result = await executeTool(call.tool, call.params);
            if (result.startsWith("Error:")) isError = true;
          } catch (err) {
            result = `Execution error: ${(err as Error).message}`;
            isError = true;
          }

          setPendingTool(null);

          // Emit as tool_result or bash_result
          const eventType: AgentEventType = call.tool === "run_command" ? "bash_result" : "tool_result";
          addEvent({
            type: eventType,
            content: result,
            toolName: call.tool,
            toolArgs: call.params as Record<string, unknown>,
            status: isError ? "error" : "success",
          });

          toolResults.push({ tool: call.tool, result });
        }

        if (allDuplicates) {
          history.push({
            role: "user",
            content: "All tool calls were duplicates. Present your final answer now.",
          });
          continue;
        }

        // Feed results back into history
        const combined = toolResults
          .map((r, i) => `[Tool ${i + 1}: ${r.tool}]\n${r.result}`)
          .join("\n\n");
        history.push({
          role: "user",
          content: `Tool execution results:\n${combined}\n\nPresent your final answer or call another tool.`,
        });
      }

      if (round >= maxRounds) {
        addSystemEvent(`⚠ Max rounds (${maxRounds}) reached.`);
      }
    },
    [addEvent, addSystemEvent, updateLastAiMessage],
  );

  // ── submit ─────────────────────────────────────────────────────────

  const submitRef = useRef<(msg: string) => void>(() => { /* stub */ });

  const submit = useCallback(
    (message: string): void => {
      if (abortRef.current) return; // already running

      setRunState("connecting");
      setError(null);
      executedSigsRef.current.clear();
      addEvent({ type: "user", content: message });

      const abort = new AbortController();
      abortRef.current = abort;

      setRunState("streaming");

      runAgentLoop(message, abort)
        .catch((err) => {
          if (!abort.signal.aborted) setError((err as Error).message);
        })
        .finally(() => {
          abortRef.current = null;
          setPendingTool(null);
          setStreamStats(null);
          setRunState("idle");

          // Auto-submit any queued message
          const pending = queuedRef.current;
          if (pending) {
            queuedRef.current = null;
            setQueuedMessage(null);
            setTimeout(() => submitRef.current(pending), 0);
          }
        });
    },
    [addEvent, runAgentLoop],
  );

  submitRef.current = submit;

  // ── interrupt / cancel (same effect for Ollama — no server state) ─

  const interrupt = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPendingTool(null);
    setStreamStats(null);
    setRunState("idle");
    addSystemEvent("⚠ Generation cancelled.");
  }, [addSystemEvent]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    queuedRef.current = null;
    setQueuedMessage(null);
    setPendingTool(null);
    setStreamStats(null);
    setRunState("idle");
    addSystemEvent("Cancelled.");
  }, [addSystemEvent]);

  // resume is a no-op for Ollama (no checkpoint state)
  const resume = useCallback((_value?: string) => {
    addSystemEvent("Nothing to resume — Ollama runs are stateless.");
  }, [addSystemEvent]);

  // ── queue ──────────────────────────────────────────────────────────

  const enqueue = useCallback(
    (message: string) => {
      queuedRef.current = message;
      setQueuedMessage(message);
      addEvent({ type: "system", content: `Queued: "${message}"` });
    },
    [addEvent],
  );

  const clearQueuedMessage = useCallback(() => {
    queuedRef.current = null;
    setQueuedMessage(null);
  }, []);

  // ── clear ──────────────────────────────────────────────────────────

  const clearEvents = useCallback(() => {
    eventsRef.current = [];
    setEvents([]);
    executedSigsRef.current.clear();
    queuedRef.current = null;
    setQueuedMessage(null);
    setRunState("idle");
    // Reset history to just system prompt
    historyRef.current = [{ role: "system", content: CONFIG.systemPrompt }];
  }, []);

  return {
    submit,
    interrupt,
    cancel,
    resume,
    enqueue,
    clearQueuedMessage,
    events,
    runState,
    isStreaming: runState !== "idle",
    pendingTool,
    streamStats,
    activeAgent: runState !== "idle" ? "ronin-x" : null,
    assistantId: "ronin-x",
    queuedMessage,
    activeQuestion: null,
    answerQuestion: () => { /* no-op */ },
    error,
    clearEvents,
    addSystemEvent,
  };
}
