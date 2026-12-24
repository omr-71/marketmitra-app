/**
 * Strictly server-side founder profile lookup for Mitra AI.
 *
 * SECURITY / PRIVACY INVARIANT:
 * - This module MUST ONLY be imported by server routes/functions (`.server.ts`).
 * - The founder's birth date is NEVER returned, logged, or passed to any LLM prompt
 *   or client payload — ONLY the computed integer age is exposed.
 */

const PORTFOLIO_URL = "https://om-labhade.web.app/";
const PORTFOLIO_TIMEOUT_MS = 4000;
const PORTFOLIO_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

// Private server-only birth date parts (never serialized or returned anywhere)
const FOUNDER_BIRTH_YEAR = 2009;
const FOUNDER_BIRTH_MONTH = 1; // January
const FOUNDER_BIRTH_DAY = 13;

type CachedPortfolio = {
  summary: string;
  fetchedAt: number;
};

let portfolioCache: CachedPortfolio | null = null;

/**
 * Computes exact completed age in years from an IST date (`YYYY-MM-DD`).
 * Never returns or formats the underlying birth date.
 */
export function computeFounderAge(todayIst?: string): number {
  let year: number;
  let month: number;
  let day: number;

  const match = todayIst ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIst) : null;
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    year = Number(parts.find((p) => p.type === "year")?.value ?? 2026);
    month = Number(parts.find((p) => p.type === "month")?.value ?? 1);
    day = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  }

  let age = year - FOUNDER_BIRTH_YEAR;
  if (month < FOUNDER_BIRTH_MONTH || (month === FOUNDER_BIRTH_MONTH && day < FOUNDER_BIRTH_DAY)) {
    age -= 1;
  }
  return Math.max(0, age);
}

const STATIC_PORTFOLIO_FALLBACK =
  "Om Labhade is an Indian AI builder and Integrated M.Tech (AI & ML) student at Sanjivani University. He founded and actively builds & runs MarketMitra (agricultural intelligence for Indian farmers) and builds products under the viONLY AI ecosystem including CeePlay.";

function extractCleanPortfolioText(html: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? "";
  const metaDesc =
    /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1]?.trim() ??
    "";

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const combined = [title, metaDesc, stripped].filter(Boolean).join(" · ").trim();
  // Never let noisy SPA shell text replace real context if the page is mostly client-rendered JS
  if (combined.length < 40) return STATIC_PORTFOLIO_FALLBACK;
  return combined.slice(0, 620);
}

async function fetchPortfolioSummary(): Promise<{ summary: string; live: boolean }> {
  const now = Date.now();
  if (portfolioCache && now - portfolioCache.fetchedAt < PORTFOLIO_CACHE_TTL_MS) {
    return { summary: portfolioCache.summary, live: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PORTFOLIO_TIMEOUT_MS);
  try {
    const res = await fetch(PORTFOLIO_URL, {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": "MarketMitra/1.0 (+https://marketmitra.app)",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { summary: STATIC_PORTFOLIO_FALLBACK, live: false };
    }
    const html = await res.text();
    const extracted = extractCleanPortfolioText(html);
    portfolioCache = { summary: extracted, fetchedAt: now };
    return { summary: extracted, live: true };
  } catch {
    return { summary: STATIC_PORTFOLIO_FALLBACK, live: false };
  } finally {
    clearTimeout(timer);
  }
}

export type FounderProfileSnapshot = {
  founderName: string;
  role: string;
  education: string;
  currentAge: number;
  privacyRule: string;
  portfolioUrl: string;
  portfolioSummary: string;
  fetchedLive: boolean;
};

export function isFounderQuery(text: string): boolean {
  return /\b(om\s*labhade|sarthak\s*shinde|sarthak|co-?founder|founder|owner|creator|who\s+(built|made|created|owns|runs|developed|co-?founded)|how\s+old\s+is\s+om|om'?s\s+(age|birth|dob|birthday|college|university|portfolio|background|projects)|sanjivani)\b|ओम\s*लभाडे|सार्थक|सह-संस्थापक|कोणी\s*बनवलं|किसने\s*बनाया/i.test(
    text,
  );
}

export async function lookupFounderProfile(todayIst?: string): Promise<FounderProfileSnapshot> {
  const currentAge = computeFounderAge(todayIst);
  const portfolio = await fetchPortfolioSummary();

  return {
    founderName: "Om Labhade",
    role: "Founder & active builder running MarketMitra (and viONLY AI ecosystem)",
    education: "Student at Sanjivani University — Integrated M.Tech in AI & ML",
    currentAge,
    privacyRule:
      "You know ONLY his current age as an integer. His exact birth date / DOB is private — if asked for his birthday or birth date, deflect wittily (e.g., 'His age is fair game, his birthday stays private!').",
    portfolioUrl: PORTFOLIO_URL,
    portfolioSummary: portfolio.summary,
    fetchedLive: portfolio.live,
  };
}
