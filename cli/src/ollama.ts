// =====================================================================
// RONIN-TUI — Ollama API Client (streaming, Qwen3)
// =====================================================================

import { CONFIG } from "./config.js";
import type { ChatMessage } from "./types.js";

/**
 * Stream a chat completion from Ollama.
 * Yields string tokens as they arrive.
 */
export async function* streamChat(
  messages: ChatMessage[],
  abortSignal?: AbortSignal,
): AsyncGenerator<string> {
  const url = `${CONFIG.ollamaBase}/api/chat`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CONFIG.model,
      messages,
      stream: true,
      options: { temperature: 0.7 },
    }),
    signal: abortSignal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Ollama API error ${res.status}: ${errText}`);
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      if (abortSignal?.aborted) break;

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const json = JSON.parse(line);
          const token = json.message?.content;
          if (token) yield token;
          if (json.done === true) return;
        } catch {
          /* ignore malformed JSON */
        }
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch { /* ignore */ }
    try {
      reader.releaseLock();
    } catch { /* ignore */ }
  }
}

/**
 * Check if Ollama is reachable and the configured model is available.
 */
export async function checkOllamaConnection(): Promise<{
  ok: boolean;
  hasModel: boolean;
  error?: string;
  models?: string[];
}> {
  try {
    const res = await fetch(`${CONFIG.ollamaBase}/api/tags`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { ok: false, hasModel: false, error: `HTTP ${res.status}` };

    const data = (await res.json()) as { models?: { name: string }[] };
    const models = data.models?.map((m) => m.name) ?? [];
    const hasModel = models.some((m) => m.includes(CONFIG.model.split(":")[0]!));
    return { ok: true, hasModel, models };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, hasModel: false, error: msg };
  }
}
