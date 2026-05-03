// =====================================================================
// RONIN-X CLI — Ollama API Client (streaming with abort support)
// =====================================================================

import { CONFIG } from './config.js';

/**
 * Send a chat completion request to Ollama and stream the response.
 *
 * @param {Array<{role: string, content: string}>} messages  Conversation history
 * @param {(chunk: string) => void} onToken  Called for each streamed token
 * @param {AbortSignal} [abortSignal]  Optional abort signal to cancel generation
 * @returns {Promise<string>}  The full completed response text
 */
export async function chatStream(messages, onToken, abortSignal) {
  const url = `${CONFIG.ollamaBase}/api/chat`;

  const body = {
    model: CONFIG.model,
    messages,
    stream: true,
    options: {
      temperature: 0.7,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: abortSignal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Ollama API error ${res.status}: ${errText}`);
  }

  let fullText = '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let streamClosed = false;

  try {
    while (true) {
      if (abortSignal?.aborted) break;

      const { done, value } = await reader.read();
      if (done) {
        streamClosed = true;
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const json = JSON.parse(line);
          if (json.message?.content) {
            fullText += json.message.content;
            if (onToken) onToken(json.message.content);
          }
          if (json.done === true) {
            streamClosed = true;
            // We got the 'done' flag from Ollama, but we should continue 
            // reading until the stream actually ends to be safe, 
            // or we can break here if we are sure. 
            // For now, let's break to be responsive.
            break; 
          }
        } catch { /* ignore */ }
      }
      if (streamClosed) break;
    }

    if (buffer.trim()) {
      try {
        const json = JSON.parse(buffer);
        if (json.message?.content) {
          fullText += json.message.content;
          if (onToken) onToken(json.message.content);
        }
      } catch { /* ignore */ }
    }
  } catch (err) {
    const msg = err?.message || '';
    const isAbort = abortSignal?.aborted ||
      err.name === 'AbortError' ||
      msg.includes('aborted') ||
      msg.includes('terminated') ||
      msg.includes('other side closed') ||
      msg.includes('network') ||
      err.cause?.code === 'UND_ERR_SOCKET';

    if (isAbort && fullText.trim()) return fullText;
    if (isAbort) {
      const abortErr = new Error('Generation cancelled');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    throw err;
  } finally {
    // Only cancel if the stream didn't finish naturally
    if (!streamClosed) {
      try {
        // Use a non-awaited cancel to avoid blocking, but catch errors to avoid unhandled rejections
        reader.cancel().catch(() => {});
      } catch { /* ignore */ }
    }
    try {
      reader.releaseLock();
    } catch { /* ignore */ }
  }

  return fullText;
}

/**
 * Check if Ollama is reachable and the model is available.
 */
export async function checkConnection() {
  try {
    const res = await fetch(`${CONFIG.ollamaBase}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    const models = data.models?.map(m => m.name) || [];
    const hasModel = models.some(m => m.includes(CONFIG.model.split(':')[0]));
    return { ok: true, models, hasModel };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
