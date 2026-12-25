/**
 * Strictly server-side live web research adapter for Mitra AI.
 *
 * Priority:
 *   1. Tavily Search API (if TAVILY_API_KEY is configured)
 *   2. Gemini Google Search Grounding (if GEMINI_API_KEY is configured)
 *   3. Built-in live DuckDuckGo HTML + Google News RSS (zero extra keys, zero LLM tokens)
 *   4. Groq built-in `browser_search` (Exa-powered on openai/gpt-oss-120b / openai/gpt-oss-20b)
 *      used automatically when built-in web results are empty/weak OR on explicit challenge/verification turns.
 *
 * Zero hardcoded facts, names, dates, or special-case answers.
 * Every returned result comes strictly from live search executed for this turn.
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
      provider: "tavily" | "gemini_search" | "groq_browser_search" | "live_web";
      query: string;
      results: WebResearchResultItem[];
      summary?: string;
      elapsedMs?: number;
      note: string;
    }
  | {
      ok: false;
      provider: string;
      query: string;
      elapsedMs?: number;
      rateLimited?: boolean;
      error: string;
    };

const SEARCH_TIMEOUT_MS = 5500;
const GROQ_SEARCH_TIMEOUT_MS = 10000;
const MAX_RESULTS = 5;
const MAX_SNIPPET_CHARS = 420;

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
    .replace(/&#x2F;/gi, "/")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    })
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

function stripGroqBracketCitations(text: string): string {
  return text
    .replace(/【[^】]*】/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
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

/**
 * Deduplicates results by normalized URL and domain+title prefix while keeping
 * authoritative reference pages and dated news mixed together.
 */
function mergeAndDedupeResults(
  lists: WebResearchResultItem[][],
  maxCount = MAX_RESULTS,
): WebResearchResultItem[] {
  const out: WebResearchResultItem[] = [];
  const seenUrls = new Set<string>();
  const seenKeys = new Set<string>();

  // Interleave primary web results (DDG / encyclopedia / official) and news results
  // so both canonical status and recent breaking news survive the top-N cap.
  const maxLen = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < maxLen && out.length < maxCount; i += 1) {
    for (const list of lists) {
      if (out.length >= maxCount) break;
      const item = list[i];
      if (!item || !item.url || !item.url.startsWith("http")) continue;
      const normUrl = item.url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
      const titleKey = `${item.domain.toLowerCase()}|${item.title.slice(0, 42).toLowerCase()}`;
      if (seenUrls.has(normUrl) || seenKeys.has(titleKey)) continue;
      seenUrls.add(normUrl);
      seenKeys.add(titleKey);
      out.push(item);
    }
  }
  return out;
}

/**
 * Generic detector for follow-ups that challenge, verify, or question a prior claim.
 * Never hardcodes any real-world person, fact, or entity.
 */
export function isChallengeOrVerificationFollowUp(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 160) return false;
  return /\b(are\s+you\s+sure|r\s+u\s+sure|you\s+sure|sure\?|really\??|is\s+(?:he|she|it|that|this|they)\s+(?:dead|alive|still|true|real|fake|right|correct|current)|did\s+(?:he|she|they)\s+(?:die|pass\s+away|resign|step\s+down|retire)|passed\s+away|check\s+again|search\s+again|double\s+check|verify|fact\s*check|that'?s\s+wrong|you'?re\s+wrong|wrong|outdated|incorrect|fake\s+news|no\s+way|update\?|latest\?|source\?|proof\?|sach\s*me|pakka|nakki|khara|galat|chuki)\b|खरं|नक्की|पक्का|गलत|चुकी|पुन्हा\s*तपास|फिर\s*से\s*जाँच/i.test(
    clean,
  );
}

/**
 * Generic detector for queries that REQUIRE fresh live web grounding instead of
 * relying on model training weights. Never hardcodes any real-world answers.
 */
export function shouldForceLiveWebSearch(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length < 3) return false;

  // Never force web search for pure short greetings / thanks / bye
  if (
    clean.length <= 42 &&
    /^(?:hi+|hey+|hello+|hlo+|helo+|yo+|sup|what'?s\s*up|wassup|namaste|namaskar|ram\s*ram|good\s*(?:morning|afternoon|evening|night)|how\s*(?:are\s*you|r\s*u)|kaise\s*ho|kasa\s*ahes|kase\s*ahat|thank(?:s|\s*you)|dhanyawad|shukriya|bye+|ok(?:ay)?|cool|nice|haha+|lol|नमस्कार|नमस्ते|धन्यवाद|बाय)[!.,?\s😊🙏👋]*$/iu.test(
      clean,
    )
  ) {
    return false;
  }

  // Always re-search on any challenge / verification follow-up
  if (isChallengeOrVerificationFollowUp(clean)) return true;

  // Skip forced web search when the query is clearly ONLY local MarketMitra APMC / weather / brand attribution
  const asksWebOrFact =
    /\b(ceo|cfo|cto|coo|president|prime\s*minister|chief\s*minister|minister|governor|chairman|chairperson|director|leader|head\s+of|owner\s+of|who\s+(?:is|was|are|runs|leads|owns|invented|created|founded|won|died)|is\s+[a-z][a-z\s.'-]{1,40}\s+(?:alive|dead|still\s+alive|deceased|retired|married|related|divorced|ceo|in\s+office|open|real|true)|alive|dead|died|death|deceased|obituary|passed\s+away|related\s+to|net\s*worth|age\s+of|how\s+old|latest|current|newest|recent|breaking|news|announcement|launch|launched|released|lineup|series|specs|review|winner|won|score|match|election|export\s+ban|import\s+ban|msp|budget|subsidy\s+news|installment\s+date|pm[\s-]?kisan\s+(?:date|status|installment|next)|2025|2026|2027|iphone|pixel|samsung|oneplus|android|ios|openai|google|youtube|apple|microsoft|tesla|meta|tata|ambani|adani)\b/i.test(
      clean,
    );

  if (asksWebOrFact) return true;

  // Explicit web/search requests in EN / HI / MR
  if (
    /\b(search|look\s*up|google|web|internet|online|verify|confirm|fact\s*check|source)\b|ताज़ा|ताजी\s*बातमी|शोधून\s*सांगा|वेब/i.test(
      clean,
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Builds a contextual search query from the current user turn (plus the immediately
 * preceding user turn when the current turn is a short pronoun follow-up like
 * "is he dead" or "are you sure?"). Purely structural — zero hardcoded entities.
 */
export function buildContextualSearchQuery(
  latestUserText: string,
  previousUserTexts: string[],
  previousAssistantText: string,
  istDateLabel: string,
): string {
  const clean = latestUserText.replace(/\s+/g, " ").trim();
  const isShortOrPronounFollowUp =
    isChallengeOrVerificationFollowUp(clean) ||
    /\b(he|she|they|him|her|it|that|this|his|their|same|more|update)\b/i.test(clean) ||
    clean.split(/\s+/).length <= 5;

  const yearMatch = /\b(20\d{2})\b/.exec(istDateLabel);
  const currentYear = yearMatch?.[1] ?? String(new Date().getFullYear());

  if (isShortOrPronounFollowUp && previousUserTexts.length > 0) {
    // Walk backwards to find the most recent substantive non-challenge user turn
    let anchor = "";
    for (let i = previousUserTexts.length - 1; i >= 0; i -= 1) {
      const candidate = (previousUserTexts[i] ?? "").replace(/\s+/g, " ").trim();
      if (!candidate) continue;
      if (isChallengeOrVerificationFollowUp(candidate)) continue;
      if (candidate.split(/\s+/).length < 2) continue;
      anchor = candidate.slice(0, 120);
      break;
    }

    // Also inspect bolded entity phrase from previous assistant turn if user wrote pure pronoun
    let assistantEntity = "";
    if (!anchor && previousAssistantText) {
      const bold = /\*\*([^*]{3,48})\*\*/.exec(previousAssistantText);
      if (bold?.[1]) assistantEntity = bold[1].trim();
    }

    const baseSubject = anchor || assistantEntity;
    if (baseSubject) {
      const cleanedSubject = baseSubject
        .replace(/^(who\s+is|tell\s+me\s+about|what\s+is|is)\s+/i, "")
        .replace(/[?.!,]+$/g, "")
        .trim();
      const suffix = /\b(dead|alive|die|died|deceased|passed\s+away)\b/i.test(clean)
        ? "alive or dead death status"
        : /\b(price|cost|launch|series|model|lineup)\b/i.test(clean)
          ? `latest price ${currentYear}`
          : /\b(ceo|president|minister|head|owner|leader)\b/i.test(clean)
            ? `current ${currentYear}`
            : clean.replace(/[?.!,]+$/g, "");
      const combined = `${cleanedSubject} ${suffix}`.trim();
      return combined.slice(0, 180);
    }
  }

  // Add current year hint for "current/latest/new" style queries without an explicit year
  const hasYear = /\b20\d{2}\b/.test(clean);
  if (
    !hasYear &&
    /\b(current|latest|new|newest|today|now|ceo|president|minister|lineup|series|next\s+installment)\b/i.test(
      clean,
    )
  ) {
    return `${clean.replace(/[?.!]+$/g, "")} ${currentYear}`.slice(0, 180);
  }

  return clean.slice(0, 180);
}

async function searchWithTavily(
  query: string,
  apiKey: string,
): Promise<WebResearchResponse | null> {
  const startedAt = Date.now();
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
        title: truncateText(r.title ?? "", 140),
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
      elapsedMs: Date.now() - startedAt,
      note: "Live web search results (not official APMC database rows). Ground every claim strictly in these snippets.",
    };
  } catch {
    return null;
  }
}

async function searchWithGeminiGrounding(
  query: string,
  apiKey: string,
): Promise<WebResearchResponse | null> {
  const startedAt = Date.now();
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
                  text: `Summarize the latest verified factual information for: ${query}. Keep it under 150 words with exact dates/figures only if confirmed.`,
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
        title: truncateText(title, 140),
        domain,
        url: uri,
        snippet:
          items.length === 0 && summaryText
            ? truncateText(summaryText, MAX_SNIPPET_CHARS)
            : truncateText(title, 180),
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
      ...(summaryText ? { summary: truncateText(summaryText, 500) } : {}),
      elapsedMs: Date.now() - startedAt,
      note: "Live web search results via Google Search grounding. Ground every claim strictly in these results.",
    };
  } catch {
    return null;
  }
}

/**
 * Extracts real HTTP URLs and titles from Groq's `executed_tools` output (Exa-powered
 * `browser_search`). Never fabricates or hardcodes any URL or domain.
 */
function parseGroqBrowserSearchSources(
  executedTools: Array<{ name?: string; type?: string; output?: string }> | undefined,
): WebResearchResultItem[] {
  if (!Array.isArray(executedTools) || executedTools.length === 0) return [];

  const items: WebResearchResultItem[] = [];
  const seenUrls = new Set<string>();

  for (const tool of executedTools) {
    const rawOut = typeof tool.output === "string" ? tool.output : "";
    if (!rawOut) continue;

    // Parse full URLs emitted inside browser_search output (excluding exa.ai wrapper URL itself)
    const urlLineRegex = /https?:\/\/[^\s)>"'\]】†]+/g;
    let urlMatch: RegExpExecArray | null;
    const foundUrls: string[] = [];
    while ((urlMatch = urlLineRegex.exec(rawOut)) !== null) {
      const candidate = urlMatch[0].replace(/[.,;:'")]+$/, "");
      if (/^https?:\/\/(?:www\.)?exa\.ai\//i.test(candidate)) continue;
      if (seenUrls.has(candidate.toLowerCase())) continue;
      seenUrls.add(candidate.toLowerCase());
      foundUrls.push(candidate);
      if (foundUrls.length >= MAX_RESULTS) break;
    }

    // Also parse 【idx†Title†domain.com】 entries for clean titles + domains
    const bracketRegex = /【\d+†([^†】]+)†([^†】]+)】/g;
    const metaByDomain = new Map<string, string>();
    let bm: RegExpExecArray | null;
    while ((bm = bracketRegex.exec(rawOut)) !== null) {
      const title = (bm[1] ?? "").replace(/\\\|/g, "|").trim();
      const dom = (bm[2] ?? "")
        .replace(/^www\./i, "")
        .trim()
        .toLowerCase();
      if (title && dom && !metaByDomain.has(dom)) {
        metaByDomain.set(dom, truncateText(title, 140));
      }
    }

    for (const url of foundUrls) {
      const domain = extractDomain(url);
      const title = metaByDomain.get(domain.toLowerCase()) ?? domain;
      items.push({
        title,
        domain,
        url,
        snippet: title,
        publishedAt: null,
      });
      if (items.length >= MAX_RESULTS) break;
    }
  }

  return items;
}

/**
 * Calls Groq's built-in Exa-powered `browser_search` tool directly on models verified
 * to support it (`openai/gpt-oss-120b` -> falls back to `openai/gpt-oss-20b` on 429).
 */
export async function searchWithGroqBrowserSearch(
  query: string,
  apiKey: string,
): Promise<WebResearchResponse> {
  const startedAt = Date.now();
  const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  let hitRateLimit = false;

  for (const model of models) {
    try {
      const res = await fetchWithTimeout(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "system",
                content:
                  "Search the live web and return ONLY factual, concise verified findings with exact dates, current status, and numbers. Do not guess. Do not add bracketed citation tokens.",
              },
              { role: "user", content: query },
            ],
            tools: [{ type: "browser_search" }],
            temperature: 0.1,
            max_tokens: 550,
          }),
        },
        GROQ_SEARCH_TIMEOUT_MS,
      );

      if (res.status === 429) {
        hitRateLimit = true;
        continue;
      }
      if (!res.ok) continue;

      const json = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string;
            executed_tools?: Array<{ name?: string; type?: string; output?: string }>;
          };
        }>;
      };
      const msg = json.choices?.[0]?.message;
      const cleanSummary = stripGroqBracketCitations(msg?.content ?? "");
      const parsedSources = parseGroqBrowserSearchSources(msg?.executed_tools);

      if (parsedSources.length === 0 && !cleanSummary) continue;

      const results: WebResearchResultItem[] = parsedSources.map((s, idx) => ({
        ...s,
        snippet:
          idx === 0 && cleanSummary ? truncateText(cleanSummary, MAX_SNIPPET_CHARS) : s.snippet,
      }));

      return {
        ok: true,
        provider: "groq_browser_search",
        query,
        results,
        ...(cleanSummary ? { summary: truncateText(cleanSummary, 900) } : {}),
        elapsedMs: Date.now() - startedAt,
        note: `Live web search results via Groq browser_search (${model}). Ground every claim strictly in these verified findings.`,
      };
    } catch {
      continue;
    }
  }

  return {
    ok: false,
    provider: "groq_browser_search",
    query,
    elapsedMs: Date.now() - startedAt,
    rateLimited: hitRateLimit,
    error: hitRateLimit
      ? "Live search hit a temporary rate limit right now."
      : "Live Groq browser search could not retrieve results right now.",
  };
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
        title: truncateText(title, 140),
        domain: domain === "news.google.com" && sourceName ? sourceName : domain,
        url: link && link.startsWith("http") ? link : sourceUrl,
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
    if (/captcha|anomaly-modal/i.test(html) && !html.includes("result__a")) return [];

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
        title: truncateText(title, 140),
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

export async function researchWeb(
  rawQuery: string,
  options?: { preferGroqBrowserSearch?: boolean },
): Promise<WebResearchResponse> {
  const startedAt = Date.now();
  const query = rawQuery.trim().slice(0, 220);
  if (!query) {
    return {
      ok: false,
      provider: "none",
      query: "",
      elapsedMs: 0,
      error: "Empty search query.",
    };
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

  // Built-in live web + Google News RSS (0 LLM tokens, fast ~1.0–1.5s parallel)
  const [ddgItems, newsItems] = await Promise.all([
    searchDuckDuckGoHtml(query),
    searchGoogleNewsRss(query),
  ]);

  const merged = mergeAndDedupeResults([ddgItems, newsItems], MAX_RESULTS);

  // Use Groq's built-in Exa-powered `browser_search` when built-in results are empty/sparse
  // OR explicitly requested for challenge/verification turns.
  const groqKey = process.env["GROQ_API_KEY"]?.trim();
  const shouldEscalateToGroq =
    Boolean(groqKey) &&
    (merged.length === 0 || (Boolean(options?.preferGroqBrowserSearch) && merged.length < 2));

  if (shouldEscalateToGroq && groqKey) {
    const groqRes = await searchWithGroqBrowserSearch(query, groqKey);
    if (groqRes.ok) {
      if (merged.length > 0) {
        return {
          ...groqRes,
          results: mergeAndDedupeResults([groqRes.results, merged], MAX_RESULTS),
          elapsedMs: Date.now() - startedAt,
        };
      }
      return { ...groqRes, elapsedMs: Date.now() - startedAt };
    }
    if (merged.length === 0) {
      return {
        ok: false,
        provider: "live_web+groq_browser_search",
        query,
        elapsedMs: Date.now() - startedAt,
        rateLimited: Boolean(groqRes.rateLimited),
        error: groqRes.error,
      };
    }
  }

  if (merged.length === 0) {
    return {
      ok: false,
      provider: "live_web",
      query,
      elapsedMs: Date.now() - startedAt,
      error: "Live web search did not return usable results right now.",
    };
  }

  return {
    ok: true,
    provider: "live_web",
    query,
    results: merged,
    elapsedMs: Date.now() - startedAt,
    note: "Live web search results (NOT official APMC database rows). Ground every claim strictly in these snippets; never invent inline citations or contradict them with stale training memory.",
  };
}
