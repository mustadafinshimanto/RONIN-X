// =====================================================================
// RONIN-TUI — Web Tools (Search + Fetch)
// Ported from RONIN-X's web.js
// =====================================================================

import { CONFIG } from "./config.js";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 15_000;

function htmlToText(html: string): string {
  let text = html;
  text = text.replace(/<(script|style|nav|footer|header|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, "");
  text = text.replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, "\n");
  text = text.replace(/<(br|hr)\s*\/?>/gi, "\n");
  text = text.replace(/<li[^>]*>/gi, "• ");
  text = text.replace(/<h([1-6])[^>]*>/gi, "\n### ");
  text = text.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url, linkText) => {
    const clean = linkText.replace(/<[^>]+>/g, "").trim();
    if (!clean) return "";
    return url.startsWith("http") ? `[${clean}](${url})` : clean;
  });
  text = text.replace(/<[^>]+>/g, "");
  text = text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&hellip;/g, "...").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num)));
  text = text.replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n/g, "\n\n");
  return text.split("\n").map((l) => l.trim()).join("\n").trim();
}

function parseDDGResults(html: string) {
  const results: { title: string; url: string; snippet: string }[] = [];
  const blocks = html.split(/class="result results_links/);
  for (let i = 1; i < blocks.length; i++) {
    const block = blocks[i]!;
    const titleMatch = block.match(/<a[^>]+class="result__a"[^>]*>([\s\S]*?)<\/a>/i);
    const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "").trim() : "";
    const snippetMatch = block.match(/<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i);
    const snippet = snippetMatch ? snippetMatch[1].replace(/<[^>]+>/g, "").trim() : "";
    const urlMatch = block.match(/href="([^"]+uddg=([^"&]+)[^"]*)"/i);
    let url = "";
    if (urlMatch) {
      try { url = decodeURIComponent(urlMatch[2]!); } catch { url = urlMatch[1]!; }
    }
    if (title && url) results.push({ title, url, snippet });
    if (results.length >= 8) break;
  }
  return results;
}

export async function webSearch(query: string) {
  try {
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "follow",
    });
    if (!res.ok) return { results: null, error: `Search failed: HTTP ${res.status}` };
    const results = parseDDGResults(await res.text());
    if (results.length === 0) return { results: [], error: null, note: "No results found." };
    return { results, error: null };
  } catch (err) {
    return { results: null, error: `Search error: ${err instanceof Error ? err.message : String(err)}` };
  }
}

export async function fetchUrl(url: string) {
  try {
    let parsed: URL;
    try { parsed = new URL(url); } catch { return { content: null, error: `Invalid URL: ${url}` }; }
    if (!["http:", "https:"].includes(parsed.protocol))
      return { content: null, error: `Unsupported protocol: ${parsed.protocol}` };

    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json,text/plain,*/*" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "follow",
    });
    if (!res.ok) return { content: null, error: `HTTP ${res.status}: ${res.statusText}` };

    const contentType = res.headers.get("content-type") ?? "";
    const rawBody = await res.text();
    let content = contentType.includes("application/json")
      ? JSON.stringify(JSON.parse(rawBody), null, 2)
      : contentType.includes("text/html")
      ? htmlToText(rawBody)
      : rawBody;

    if (content.length > CONFIG.maxOutputChars)
      content = content.slice(0, CONFIG.maxOutputChars) + "\n\n...[truncated]";

    return { content, url: res.url, contentType, error: null };
  } catch (err) {
    return { content: null, error: `Fetch error: ${err instanceof Error ? err.message : String(err)}` };
  }
}
