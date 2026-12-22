/**
 * Strictly server-side live web research adapter for Mitra AI.
 * Priority:
 *   1. Tavily Search API (if TAVILY_API_KEY is configured)
 *   2. Gemini Google Search Grounding (if GEMINI_API_KEY is configured)
 *   3. Built-in live Google News RSS + DuckDuckGo HTML search (works out of the box)
 *
 * Output is capped to top 4 concise results (~350 words) so multi-step Groq
 * tool turns remain safely inside the 8,000 TPM budget.
 */

export type WebResearchResultItem = {
  title: string;
  domain: string;
  url: string;
  snippet: string;
  publishedAt: string | null;
};

export type WebResearchResponse =
  | {
      ok: true;
      provider: "tavily" | "gemini_search" | "live_web";
      query: string;
      results: WebResearchResultItem[];
      note: string;
    }
  | {
      ok: false;
      provider: string;
      query: string;
      error: string;
    };

const SEARCH_TIMEOUT_MS = 4500;
const MAX_RESULTS = 4;
const MAX_SNIPPET_CHARS = 220;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, "");
  } catch {
    return "web";
  }
}

function truncateText(text: string, maxChars: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchWithTavily(
  query: string,
  apiKey: string,
): Promise<WebResearchResponse | null> {
  try {
    const res = await fetchWithTimeout(
      "https://api.tavily.com/search",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: "basic",
          max_results: MAX_RESULTS,
          include_answer: false,
        }),
      },
      SEARCH_TIMEOUT_MS,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        published_date?: string;
      }>;
    };
    const items: WebResearchResultItem[] = (json.results ?? [])
      .filter((r) => r.title && r.url)
      .slice(0, MAX_RESULTS)
      .map((r) => ({
        title: truncateText(r.title ?? "", 120),
        domain: extractDomain(r.url ?? ""),
        url: r.url ?? "",
        snippet: truncateText(r.content ?? "", MAX_SNIPPET_CHARS),
        publishedAt: r.published_date ? String(r.published_date).slice(0, 10) : null,
      }));
    if (items.length === 0) return null;
    return {
      ok: true,
      provider: "tavily",
      query,
      results: items,
      note: "Web research results (not official APMC database rows). Cite source domain & date clearly.",
    };
  } catch {
    return null;
  }
}

async function searchWithGeminiGrounding(
  query: string,
  apiKey: string,
): Promise<WebResearchResponse | null> {
  try {
    const res = await fetchWithTimeout(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Summarize the latest verified factual information for: ${query}. Keep it under 120 words with exact dates/figures only if confirmed.`,
                },
              ],
            },
          ],
          tools: [{ google_search: {} }],
        }),
      },
      SEARCH_TIMEOUT_MS,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    };
    const cand = json.candidates?.[0];
    const summaryText = (cand?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join(" ")
      .trim();
    const chunks = cand?.groundingMetadata?.groundingChunks ?? [];
    const items: WebResearchResultItem[] = [];
    const seen = new Set<string>();
    for (const chunk of chunks) {
      const uri = chunk.web?.uri;
      const title = chunk.web?.title;
      if (!uri || !title) continue;
      const domain = extractDomain(uri);
      if (seen.has(domain)) continue;
      seen.add(domain);
      items.push({
        title: truncateText(title, 120),
        domain,
        url: uri,
        snippet:
          items.length === 0 && summaryText
            ? truncateText(summaryText, 320)
            : truncateText(title, 140),
        publishedAt: null,
      });
      if (items.length >= MAX_RESULTS) break;
    }
    if (items.length === 0) return null;
    return {
      ok: true,
      provider: "gemini_search",
      query,
      results: items,
      note: "Web research results via Google Search grounding. Cite source domain clearly.",
    };
  } catch {
    return null;
  }
}

async function searchGoogleNewsRss(query: string): Promise<WebResearchResultItem[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          accept: "application/rss+xml, application/xml, text/xml",
          "user-agent": "MarketMitra/1.0 (+https://marketmitra.app)",
        },
      },
      SEARCH_TIMEOUT_MS,
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const items: WebResearchResultItem[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null && items.length < MAX_RESULTS) {
      const block = match[1] ?? "";
      const rawTitle = /<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "";
      const rawLink = /<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? "";
      const rawPubDate = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? "";
      const sourceMatch = /<source(?:\s+url="([^"]+)")?>([\s\S]*?)<\/source>/i.exec(block);
      const sourceUrl = sourceMatch?.[1] ?? rawLink;
      const sourceName = decodeHtmlEntities(sourceMatch?.[2] ?? "");
      const rawDesc = /<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? "";

      const title = decodeHtmlEntities(rawTitle)
        .replace(/\s+-\s+[^-]+$/, "")
        .trim();
      const link = decodeHtmlEntities(rawLink);
      if (!title || !link) continue;

      let publishedAt: string | null = null;
      if (rawPubDate) {
        const dt = new Date(rawPubDate);
        if (!Number.isNaN(dt.getTime())) {
          publishedAt = dt.toISOString().slice(0, 10);
        }
      }

      const descClean = decodeHtmlEntities(rawDesc);
      const domain = sourceUrl ? extractDomain(sourceUrl) : sourceName || "news";
      items.push({
        title: truncateText(title, 120),
        domain: domain === "news.google.com" && sourceName ? sourceName : domain,
        url: sourceUrl && sourceUrl.startsWith("http") ? sourceUrl : link,
        snippet: truncateText(
          descClean && descClean.length > title.length + 10
            ? descClean
            : `${title}${sourceName ? ` (${sourceName})` : ""}`,
          MAX_SNIPPET_CHARS,
        ),
        publishedAt,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoHtml(query: string): Promise<WebResearchResultItem[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          accept: "text/html",
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        },
      },
      SEARCH_TIMEOUT_MS,
    );
    if (!res.ok) return [];
    const html = await res.text();
    const items: WebResearchResultItem[] = [];
    const resultRegex =
      /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)/gi;

    let match: RegExpExecArray | null;
    while ((match = resultRegex.exec(html)) !== null && items.length < MAX_RESULTS) {
      let href = decodeHtmlEntities(match[1] ?? "");
      const uddg = /[?&]uddg=([^&]+)/.exec(href);
      if (uddg?.[1]) {
        try {
          href = decodeURIComponent(uddg[1]);
        } catch {
          // keep href
        }
      }
      if (!href.startsWith("http")) continue;
      const title = decodeHtmlEntities(match[2] ?? "");
      const snippet = decodeHtmlEntities(match[3] ?? match[4] ?? "");
      if (!title) continue;
      items.push({
        title: truncateText(title, 120),
        domain: extractDomain(href),
        url: href,
        snippet: truncateText(snippet || title, MAX_SNIPPET_CHARS),
        publishedAt: null,
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function researchWeb(rawQuery: string): Promise<WebResearchResponse> {
  const query = rawQuery.trim().slice(0, 220);
  if (!query) {
    return { ok: false, provider: "none", query: "", error: "Empty search query." };
  }

  const tavilyKey = process.env["TAVILY_API_KEY"]?.trim();
  if (tavilyKey) {
    const tavily = await searchWithTavily(query, tavilyKey);
    if (tavily) return tavily;
  }

  const geminiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (geminiKey) {
    const gemini = await searchWithGeminiGrounding(query, geminiKey);
    if (gemini) return gemini;
  }

  // Built-in live web + news search fallback (zero external keys needed)
  const [newsItems, ddgItems] = await Promise.all([
    searchGoogleNewsRss(query),
    searchDuckDuckGoHtml(query),
  ]);

  const merged: WebResearchResultItem[] = [];
  const seenKeys = new Set<string>();
  for (const item of [...ddgItems, ...newsItems]) {
    const key = `${item.domain}|${item.title.slice(0, 40).toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(item);
    if (merged.length >= MAX_RESULTS) break;
  }

  if (merged.length === 0) {
    return {
      ok: false,
      provider: "live_web",
      query,
      error: "Live web research did not return usable results right now.",
    };
  }

  return {
    ok: true,
    provider: "live_web",
    query,
    results: merged,
    note: "Live web research results (NOT official APMC database rows). Cite source domain & date clearly.",
  };
}
