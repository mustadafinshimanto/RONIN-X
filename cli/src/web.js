// =====================================================================
// RONIN-X CLI — Web Access Tools (Search + Fetch)
// =====================================================================
// No API keys required. Uses DuckDuckGo for search and native fetch
// for URL reading with HTML-to-text conversion.
// =====================================================================

import { CONFIG } from './config.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 15_000;

// ── HTML to readable text ────────────────────────────────────────────
function htmlToText(html) {
  let text = html;

  // Remove script, style, nav, footer, header tags and their content
  text = text.replace(/<(script|style|nav|footer|header|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, '');

  // Convert common block elements to newlines
  text = text.replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, '\n');
  text = text.replace(/<(br|hr)\s*\/?>/gi, '\n');
  text = text.replace(/<li[^>]*>/gi, '• ');
  text = text.replace(/<h([1-6])[^>]*>/gi, '\n### ');

  // Convert links to [text](url) format
  text = text.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url, linkText) => {
    const clean = linkText.replace(/<[^>]+>/g, '').trim();
    if (!clean) return '';
    if (url.startsWith('http')) return `[${clean}](${url})`;
    return clean;
  });

  // Remove all remaining HTML tags
  text = text.replace(/<[^>]+>/g, '');

  // Decode common HTML entities
  text = text.replace(/&amp;/g, '&');
  text = text.replace(/&lt;/g, '<');
  text = text.replace(/&gt;/g, '>');
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");
  text = text.replace(/&nbsp;/g, ' ');
  text = text.replace(/&#x27;/g, "'");
  text = text.replace(/&#x2F;/g, '/');
  text = text.replace(/&hellip;/g, '...');
  text = text.replace(/&mdash;/g, '—');
  text = text.replace(/&ndash;/g, '–');
  text = text.replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num)));

  // Collapse whitespace
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/\n\s*\n\s*\n/g, '\n\n');
  text = text.split('\n').map(l => l.trim()).join('\n');
  text = text.trim();

  return text;
}

// ── Extract search results from DuckDuckGo HTML ─────────────────────
function parseDDGResults(html) {
  const results = [];

  // DuckDuckGo lite format: results are in <a> tags within specific table structure
  // Pattern: result links with class "result-link" or within result snippets
  const resultPattern = /<a[^>]+rel="nofollow"[^>]+href="([^"]+)"[^>]*class="result-link"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = resultPattern.exec(html)) !== null && results.length < 8) {
    const url = match[1];
    const title = match[2].replace(/<[^>]+>/g, '').trim();
    if (url.startsWith('http') && title) {
      results.push({ title, url, snippet: '' });
    }
  }

  // Also try to grab snippets from the result body
  const snippetPattern = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi;
  let snippetIdx = 0;
  while ((match = snippetPattern.exec(html)) !== null && snippetIdx < results.length) {
    results[snippetIdx].snippet = match[1].replace(/<[^>]+>/g, '').trim();
    snippetIdx++;
  }

  // Fallback: try generic link extraction if structured parsing found nothing
  if (results.length === 0) {
    const linkPattern = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const seen = new Set();
    while ((match = linkPattern.exec(html)) !== null && results.length < 8) {
      const url = match[1];
      const title = match[2].replace(/<[^>]+>/g, '').trim();
      if (title && title.length > 5 && !seen.has(url) &&
          !url.includes('duckduckgo.com') &&
          !url.includes('javascript:')) {
        seen.add(url);
        results.push({ title, url, snippet: '' });
      }
    }
  }

  return results;
}

// ── Web Search (DuckDuckGo — no API key) ─────────────────────────────
export async function webSearch(query) {
  try {
    // Try DuckDuckGo HTML lite first (most reliable, no JS needed)
    const searchUrl = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;

    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
    });

    if (!res.ok) {
      return { results: null, error: `Search failed: HTTP ${res.status}` };
    }

    const html = await res.text();
    const results = parseDDGResults(html);

    if (results.length === 0) {
      // Fallback: try DuckDuckGo instant answer API
      const apiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
      const apiRes = await fetch(apiUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (apiRes.ok) {
        const data = await apiRes.json();
        const items = [];

        if (data.AbstractText) {
          items.push({
            title: data.Heading || query,
            url: data.AbstractURL || '',
            snippet: data.AbstractText,
          });
        }

        if (data.RelatedTopics) {
          for (const topic of data.RelatedTopics.slice(0, 6)) {
            if (topic.Text && topic.FirstURL) {
              items.push({
                title: topic.Text.split(' - ')[0] || topic.Text.slice(0, 80),
                url: topic.FirstURL,
                snippet: topic.Text,
              });
            }
          }
        }

        if (items.length > 0) {
          return { results: items, error: null };
        }
      }

      return { results: [], error: null, note: 'No results found. Try a different query.' };
    }

    return { results, error: null };
  } catch (err) {
    return { results: null, error: `Search error: ${err.message}` };
  }
}

// ── Fetch URL Content ────────────────────────────────────────────────
export async function fetchUrl(url) {
  try {
    // Validate URL
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { content: null, error: `Invalid URL: ${url}` };
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { content: null, error: `Unsupported protocol: ${parsed.protocol}` };
    }

    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/json,text/plain,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
    });

    if (!res.ok) {
      return { content: null, error: `HTTP ${res.status}: ${res.statusText}` };
    }

    const contentType = res.headers.get('content-type') || '';
    const rawBody = await res.text();

    let content;

    if (contentType.includes('application/json')) {
      // JSON — pretty-print it
      try {
        content = JSON.stringify(JSON.parse(rawBody), null, 2);
      } catch {
        content = rawBody;
      }
    } else if (contentType.includes('text/html')) {
      // HTML — convert to readable text
      content = htmlToText(rawBody);
    } else {
      // Plain text or other
      content = rawBody;
    }

    // Truncate if too large
    if (content.length > CONFIG.maxOutputChars) {
      content = content.slice(0, CONFIG.maxOutputChars) +
        `\n\n...[truncated — ${content.length} total chars. Use a more specific query or fetch a subsection.]`;
    }

    return {
      content,
      url: res.url, // final URL after redirects
      contentType,
      error: null,
    };
  } catch (err) {
    return { content: null, error: `Fetch error: ${err.message}` };
  }
}
