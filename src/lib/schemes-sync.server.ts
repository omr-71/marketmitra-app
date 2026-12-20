import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { dispatchNotificationUnchecked } from "@/lib/notification.server";
import { normalizeNotificationLang } from "@/lib/notification-intelligence-policy";
import {
  ALL_SEED_SCHEMES,
  INDIA_STATES_UTS,
  getStateEnglishNameByCode,
  type FarmerScheme,
  type SchemeCategoryId,
} from "@/lib/schemes";

type SchemeLang = "en" | "mr" | "hi";

// Newly-migrated schemes tables are not yet in generated `Database` types until `supabase gen types` is re-run.
const schemesAdminDb = supabaseAdmin as unknown as SupabaseClient;

export const MAX_AUTO_PUSHES_PER_DAY = 3;
const RUN_TIME_BUDGET_MS = 24_000;

const PIB_RSS_FEEDS = [
  {
    name: "PIB Agriculture (English)",
    url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=6",
  },
  {
    name: "PIB National (English)",
    url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1",
  },
  {
    name: "PIB Agriculture (Hindi)",
    url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=2&Regid=3",
  },
] as const;

const PORTAL_WATCHLIST = [
  { slug: "pm-kisan", name: "PM-KISAN", url: "https://pmkisan.gov.in/" },
  { slug: "pmfby", name: "PMFBY", url: "https://pmfby.gov.in/" },
  { slug: "agristack-farmer-id", name: "AgriStack", url: "https://agristack.gov.in/" },
  { slug: "namo-shetkari-mahasanman", name: "MahaDBT", url: "https://mahadbt.maharashtra.gov.in/" },
  { slug: "kusum", name: "PM-KUSUM", url: "https://pmkusum.mnre.gov.in/" },
  { slug: "enam", name: "e-NAM", url: "https://enam.gov.in/web/" },
] as const;

const FLAGSHIP_SCHEME_PATTERNS: ReadonlyArray<RegExp> = [
  /\bpm[-\s]?kisan\b/i,
  /\bpmfby\b|\bfasal\s+bima\b|\bcrop\s+insurance\b/i,
  /\bkisan\s+credit\s+card\b|\bkcc\b/i,
  /\bmsp\b|\bminimum\s+support\s+price\b/i,
  /\bpm[-\s]?kusum\b|\bsolar\s+(?:agri\w*\s+)?pump/i,
  /\bpmksy\b|\bper\s+drop\s+more\s+crop\b|\bdrip\s+irrigation\b|\bmicro[-\s]?irrigation\b/i,
  /\bagristack\b|\bfarmer\s+id\b/i,
  /\bnamo\s+shetkari\b|\bmahadbt\b|\bpocra\b/i,
  /\bdhan[-\s]?dhaanya\b|\bsmam\b|\bdrone\s+didi\b|\bkisan\s+maandhan\b|\be[-\s]?nam\b/i,
  /\bnational\s+mission\s+on\s+natural\s+farming\b|\bparamparagat\s+krishi\b/i,
  /पीएम[-\s]?किसान|फसल\s+बीमा|किसान\s+क्रेडिट\s+कार्ड|न्यूनतम\s+समर्थन\s+मूल्य|सोलर\s+पंप|सौर\s+पंप|नमो\s+शेतकरी|महाडीबीटी|ड्रिप\s+सिंचाई/,
];

const FARMER_SCHEME_TERMS: ReadonlyArray<RegExp> = [
  /\b(?:farmer|farmers|kisan|krishi|agri|agriculture|crop|khet|shetkari)\b/i,
  /किसान|कृषि|फसल|खेती|शेतकरी/,
];

const ACTIONABLE_EVENT_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:launch(?:es|ed)?|approv(?:es|ed)|releas(?:es|ed)|disburs(?:es|ed)|transfer(?:s|red)|credit(?:s|ed))\b/i,
  /\b(?:subsidy|subsidies|instalment|installment|grant|rebate|compensation|relief\s+package|financial\s+assistance|cash\s+transfer|direct\s+benefit|dbt)\b/i,
  /\b(?:hike[sd]?|increas(?:es|ed)|enhanc(?:es|ed)|extend(?:s|ed)|open(?:s|ed)\s+registration|enrollment|enrolment|application(?:s)?\s+open|deadline|last\s+date)\b/i,
  /\b(?:new\s+scheme|mission\s+approved|cabinet\s+approves|farm\s+machinery\s+subsidy|drought\s+relief|crop\s+loss\s+relief)\b/i,
  /किस्त|हप्ता|सब्सिडी|अनुदान|योजना\s+शुरू|मंजूरी|जारी|राहत\s+पैकेज|मुआवजा|पंजीकरण|आवेदन/,
];

const CONCRETE_BENEFIT_PATTERN =
  /(?:₹|rs\.?|inr)\s*[\d,]+|\b\d+(?:\.\d+)?\s*(?:%|percent|crore|lakh|quintal|hectare|acre)\b|\b\d+(?:st|nd|rd|th)\s+(?:instalment|installment)\b|₹\s*[\d,]+|\d+\s*(?:करोड़|लाख|प्रतिशत|किस्त|क्विंटल)/i;

const HARD_REJECT_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:inaugurat(?:es|ed)\s+(?:a\s+)?(?:workshop|conference|seminar|webinar|exhibition|symposium|conclave|mela|summit|pavilion|building|stall))\b/i,
  /\b(?:address(?:es|ed)\s+(?:the\s+)?(?:workshop|conference|seminar|webinar|conclave|summit|gathering|delegates|session))\b/i,
  /\b(?:chairs?\s+(?:a\s+)?review\s+meeting|holds?\s+review\s+meeting|bilateral\s+meeting|courtesy\s+call|calls?\s+on)\b/i,
  /\b(?:congratulat(?:es|ed)|condol(?:es|ed)|greets?\s+(?:the\s+)?nation|warm\s+greetings|birthday\s+wishes|mann\s+ki\s+baat)\b/i,
  /\b(?:cultural\s+festival|book\s+release|curtain\s+raiser|felicitat(?:es|ed)|awards?\s+ceremony|presents?\s+awards?|visits?\s+(?:the\s+)?(?:exhibition|stall|centre|center|campus))\b/i,
  /\b(?:weather\s+(?:bulletin|outlook|summary|forecast\s+update)|monsoon\s+watch|rainfall\s+summary|daily\s+press\s+summary|week\s+in\s+review)\b/i,
  /\b(?:speech\s+(?:by|of)|text\s+of\s+pm'?s\s+address|pm'?s\s+remarks\s+at)\b/i,
  /संबोधित\s+किया|कार्यशाला\s+का\s+उद्घाटन|सम्मेलन\s+का\s+उद्घाटन|बधाई\s+दी|शोक\s+व्यक्त|शुभकामनाएं|मन\s+की\s+बात|पुस्तक\s+विमोचन|समीक्षा\s+बैठक/,
];

const MOU_PATTERN = /\b(?:mou|memorandum\s+of\s+understanding|signs?\s+(?:an\s+)?agreement\s+with)\b/i;
const DIRECT_PAYOUT_PATTERN =
  /\b(?:subsidy|instalment|installment|dbt|direct\s+benefit|cash\s+transfer|relief\s+payout|compensation|msp|crop\s+insurance\s+claim|interest\s+subvention)\b|सब्सिडी|अनुदान|किस्त|मुआवजा/i;

const BANNED_FLUFF_REPLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/\bfacilitates?\b/gi, "helps with"],
  [/\bempowers?\b/gi, "supports"],
  [/\bcomprehensive\b/gi, "complete"],
  [/\bholistic\b/gi, "full"],
  [/\bleveraging\b/gi, "using"],
  [/\baims to provide financial assistance\b/gi, "gives direct money support"],
];

export function stripAiFluff(text: string): string {
  let out = text;
  for (const [pattern, replacement] of BANNED_FLUFF_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, " ").trim();
}

export function isOfficialGovernmentUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "pib.gov.in" ||
      host.endsWith(".pib.gov.in") ||
      host.endsWith(".gov.in") ||
      host.endsWith(".nic.in")
    );
  } catch {
    return false;
  }
}

export type CandidateEvaluation = {
  verdict: "high" | "borderline" | "reject";
  score: number;
  reasons: string[];
};

/**
 * Strict anti-junk classifier + confidence scorer:
 * - Official `.gov.in` / `.nic.in` / `pib.gov.in` domain is mandatory
 * - Noise (speeches, seminars, workshops, visits, awards, greetings, non-payout MoUs) is hard-rejected
 * - High confidence (>= 75) requires an official URL + farmer-scheme context + actionable payout/launch signal
 * - Borderline (50..74) stays quietly in `pending` for admin review without spamming farmers
 */
export function evaluateSchemeCandidate(params: {
  title: string;
  summary: string;
  url: string;
}): CandidateEvaluation {
  const reasons: string[] = [];
  const title = params.title.trim();
  const summary = params.summary.trim();
  const haystack = `${title} ${summary}`;

  if (!isOfficialGovernmentUrl(params.url)) {
    return { verdict: "reject", score: 0, reasons: ["non_official_domain"] };
  }
  if (title.length < 12) {
    return { verdict: "reject", score: 0, reasons: ["title_too_short"] };
  }

  for (const noise of HARD_REJECT_PATTERNS) {
    if (noise.test(haystack)) {
      return { verdict: "reject", score: 0, reasons: ["hard_reject_noise"] };
    }
  }

  if (MOU_PATTERN.test(haystack) && !DIRECT_PAYOUT_PATTERN.test(haystack)) {
    return { verdict: "reject", score: 0, reasons: ["mou_without_farmer_payout"] };
  }

  const hasFlagship = FLAGSHIP_SCHEME_PATTERNS.some((rx) => rx.test(haystack));
  const hasFarmerTerm = FARMER_SCHEME_TERMS.some((rx) => rx.test(haystack));
  const hasActionable = ACTIONABLE_EVENT_PATTERNS.some((rx) => rx.test(haystack));
  const hasConcreteBenefit = CONCRETE_BENEFIT_PATTERN.test(haystack);

  if (!hasFlagship && !hasFarmerTerm) {
    return { verdict: "reject", score: 10, reasons: ["not_farmer_scheme"] };
  }

  let score = 30; // Official .gov.in / .nic.in domain verified
  reasons.push("official_domain");

  if (hasFlagship) {
    score += 30;
    reasons.push("flagship_scheme_signal");
  } else if (hasFarmerTerm) {
    score += 15;
    reasons.push("farmer_term");
  }

  if (hasActionable) {
    score += 25;
    reasons.push("actionable_event");
  }

  if (hasConcreteBenefit) {
    score += 15;
    reasons.push("concrete_benefit_signal");
  } else if (summary.length >= 45) {
    score += 8;
    reasons.push("informative_summary");
  }

  if (score >= 75 && hasActionable) {
    return { verdict: "high", score: Math.min(100, score), reasons };
  }
  if (score >= 50) {
    return { verdict: "borderline", score, reasons };
  }
  return { verdict: "reject", score, reasons };
}

export function computeSchemeContentHash(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 32);
}

export function normalizeCanonicalCandidateKey(title: string, url: string): string {
  const cleanTitle = title
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-z0-9\u0900-\u097f]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 88);
  const urlSlug = url
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[?#].*$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleanTitle || urlSlug || createHash("sha256").update(title + url).digest("hex").slice(0, 24);
}

function buildSafeSlug(title: string, url: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  if (ascii.length >= 6) return ascii;
  const hash = createHash("sha256").update(`${title}|${url}`).digest("hex").slice(0, 12);
  return `scheme-${hash}`;
}

export function detectStateCodeFromText(text: string): string {
  const lower = text.toLowerCase();
  for (const st of INDIA_STATES_UTS) {
    if (
      lower.includes(st.name.en.toLowerCase()) ||
      lower.includes(st.name.mr) ||
      lower.includes(st.name.hi) ||
      st.aliases?.some((a) => lower.includes(a.toLowerCase()))
    ) {
      return st.code;
    }
  }
  return "IN";
}

export function detectCategoryFromText(text: string): SchemeCategoryId {
  const lower = text.toLowerCase();
  if (/solar|kusum|सोलर|सौर/.test(lower)) return "solar";
  if (/insurance|bima|विमा|बीमा|hail|drought|damage/.test(lower)) return "insurance";
  if (/kcc|credit|loan|interest|कर्ज|ऋण/.test(lower)) return "loans";
  if (/drip|sprinkler|irrigation|pmksy|सिंचन|सिंचाई|horticulture|polyhouse/.test(lower)) return "irrigation";
  if (/tractor|machinery|smam|drone|यंत्र|अवजारे/.test(lower)) return "machinery";
  if (/organic|natural farming|soil health|seed|जैविक|प्राकृतिक|सेंद्रिय/.test(lower)) return "organic";
  if (/dairy|livestock|fish|matsya|poultry|goat|bee|honey|पशु|मत्स्य/.test(lower)) return "livestock";
  if (/storage|godown|cold chain|aif|pmfme|food processing|भंडारण|गोदाम/.test(lower)) return "storage";
  if (/enam|msp|farmer id|agristack|mandi|procurement|बाजार|मंडी/.test(lower)) return "market";
  return "cash";
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type ParsedRssItem = {
  title: string;
  link: string;
  description: string;
  pubDate: string;
};

function parseRssItems(xml: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const match of itemMatches) {
    const block = match[1] ?? "";
    const grab = (tag: string) => {
      const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block);
      return decodeXmlEntities(m?.[1] ?? "");
    };
    const title = grab("title");
    const link = grab("link");
    const description = grab("description");
    const pubDate = grab("pubDate");
    if (title && link) {
      items.push({ title, link, description, pubDate });
    }
  }
  return items;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "user-agent": "MarketMitraSchemeSync/1.0 (+https://www.marketmitra.app)",
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

type DraftCandidatePayload = {
  slug: string;
  level: "central" | "state";
  stateCode: string;
  category: SchemeCategoryId;
  title: { en: string; mr: string; hi: string };
  shortTitle: { en: string; mr: string; hi: string };
  benefitHeadline: { en: string; mr: string; hi: string };
  summary: { en: string; mr: string; hi: string };
  portalUrl: string;
  sourceName: string;
  sourceUrl: string;
  confidenceScore: number;
  confidenceReasons: string[];
  autoPublished?: boolean;
};

async function buildCandidateDraft(params: {
  rawTitle: string;
  rawSummary: string;
  rawUrl: string;
  sourceName: string;
  detectedState: string;
  confidenceScore: number;
  confidenceReasons: string[];
  allowAiDraft: boolean;
}): Promise<DraftCandidatePayload> {
  const cleanTitle = stripAiFluff(params.rawTitle).slice(0, 140);
  const cleanSummary = stripAiFluff(params.rawSummary || params.rawTitle).slice(0, 420);
  const category = detectCategoryFromText(`${cleanTitle} ${cleanSummary}`);
  const level: "central" | "state" = params.detectedState === "IN" ? "central" : "state";
  const slug = buildSafeSlug(cleanTitle, params.rawUrl);

  const fallback: DraftCandidatePayload = {
    slug,
    level,
    stateCode: params.detectedState,
    category,
    title: {
      en: cleanTitle,
      mr: cleanTitle,
      hi: cleanTitle,
    },
    shortTitle: {
      en: cleanTitle.slice(0, 64),
      mr: cleanTitle.slice(0, 64),
      hi: cleanTitle.slice(0, 64),
    },
    benefitHeadline: {
      en: params.rawSummary
        ? stripAiFluff(params.rawSummary).slice(0, 140)
        : "Official update — check portal for exact terms",
      mr: "अधिकृत घोषणा — अचूक तपशिलासाठी पोर्टल तपासा",
      hi: "आधिकारिक घोषणा — सटीक विवरण के लिए पोर्टल जाँचें",
    },
    summary: {
      en: cleanSummary,
      mr: cleanSummary,
      hi: cleanSummary,
    },
    portalUrl: params.rawUrl,
    sourceName: params.sourceName,
    sourceUrl: params.rawUrl,
    confidenceScore: params.confidenceScore,
    confidenceReasons: params.confidenceReasons,
  };

  const groqKey = process.env["GROQ_API_KEY"]?.trim();
  if (!groqKey || !params.allowAiDraft) return fallback;

  try {
    const res = await fetchWithTimeout(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${groqKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: "llama-3.1-8b-instant",
          temperature: 0.1,
          max_tokens: 650,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "Rewrite this official Indian agriculture announcement for farmers in simple everyday English, Marathi (mr), and Hindi (hi). STRICT RULES: NEVER invent rupee amounts, subsidy percentages, dates, or eligibility rules not stated in the source. Keep numbers in Western digits (0-9). Ban robotic words: facilitates, empowers, comprehensive, holistic, leveraging. Return JSON with keys: title_en, title_mr, title_hi, shortTitle_en, shortTitle_mr, shortTitle_hi, benefit_en, benefit_mr, benefit_hi, summary_en, summary_mr, summary_hi.",
            },
            {
              role: "user",
              content: `Title: ${cleanTitle}\nExcerpt: ${cleanSummary.slice(0, 650)}`,
            },
          ],
        }),
      },
      5500,
    );
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content;
    if (!text) return fallback;
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const pick = (k: string, fb: string, maxLen = 360) => {
      const val = parsed[k];
      if (typeof val !== "string" || !val.trim()) return fb;
      return stripAiFluff(val).slice(0, maxLen) || fb;
    };

    return {
      ...fallback,
      title: {
        en: pick("title_en", fallback.title.en, 140),
        mr: pick("title_mr", fallback.title.mr, 140),
        hi: pick("title_hi", fallback.title.hi, 140),
      },
      shortTitle: {
        en: pick("shortTitle_en", fallback.shortTitle.en, 68),
        mr: pick("shortTitle_mr", fallback.shortTitle.mr, 68),
        hi: pick("shortTitle_hi", fallback.shortTitle.hi, 68),
      },
      benefitHeadline: {
        en: pick("benefit_en", fallback.benefitHeadline.en, 160),
        mr: pick("benefit_mr", fallback.benefitHeadline.mr, 160),
        hi: pick("benefit_hi", fallback.benefitHeadline.hi, 160),
      },
      summary: {
        en: pick("summary_en", fallback.summary.en, 420),
        mr: pick("summary_mr", fallback.summary.mr, 420),
        hi: pick("summary_hi", fallback.summary.hi, 420),
      },
    };
  } catch {
    return fallback;
  }
}

export function schemeToDbInsertRow(scheme: FarmerScheme) {
  const hash = computeSchemeContentHash({
    slug: scheme.slug,
    benefit: scheme.benefitHeadline.en,
    summary: scheme.summary.en,
    portal: scheme.portalUrl,
    deadline: scheme.deadlineText.en,
  });

  return {
    slug: scheme.slug,
    level: scheme.level,
    state_code: scheme.stateCode,
    category: scheme.category,
    status: scheme.status,
    title_en: scheme.title.en,
    title_mr: scheme.title.mr,
    title_hi: scheme.title.hi,
    short_title_en: scheme.shortTitle.en,
    short_title_mr: scheme.shortTitle.mr,
    short_title_hi: scheme.shortTitle.hi,
    benefit_headline_en: scheme.benefitHeadline.en,
    benefit_headline_mr: scheme.benefitHeadline.mr,
    benefit_headline_hi: scheme.benefitHeadline.hi,
    summary_en: scheme.summary.en,
    summary_mr: scheme.summary.mr,
    summary_hi: scheme.summary.hi,
    who_eligible_en: scheme.whoEligible.en,
    who_eligible_mr: scheme.whoEligible.mr,
    who_eligible_hi: scheme.whoEligible.hi,
    who_excluded_en: scheme.whoExcluded.en,
    who_excluded_mr: scheme.whoExcluded.mr,
    who_excluded_hi: scheme.whoExcluded.hi,
    documents_json: scheme.documents,
    apply_steps_en: scheme.applySteps.en,
    apply_steps_mr: scheme.applySteps.mr,
    apply_steps_hi: scheme.applySteps.hi,
    faqs_json: scheme.faqs,
    deadline_text_en: scheme.deadlineText.en,
    deadline_text_mr: scheme.deadlineText.mr,
    deadline_text_hi: scheme.deadlineText.hi,
    apply_mode_en: scheme.applyMode.en,
    apply_mode_mr: scheme.applyMode.mr,
    apply_mode_hi: scheme.applyMode.hi,
    portal_url: scheme.portalUrl,
    app_name: scheme.appName ?? null,
    helpline: scheme.helpline ?? null,
    source_name: scheme.sourceName,
    source_url: scheme.sourceUrl,
    related_slugs: scheme.relatedSlugs ? [...scheme.relatedSlugs] : [],
    content_hash: hash,
    verified_at: new Date(scheme.verifiedAt).toISOString(),
    published_at: new Date(scheme.publishedAt).toISOString(),
  };
}

/**
 * Marks newly seeded scheme rows in `scheme_notifications_log` with `sent_count = 0`
 * so initial seed catalog entries NEVER trigger FCM push notifications.
 */
async function preRecordSeedNotifications(schemeIds: string[]): Promise<void> {
  if (!schemeIds.length) return;
  const rows = schemeIds.map((schemeId) => ({
    scheme_id: schemeId,
    event_type: "new_scheme",
    sent_count: 0,
  }));
  await schemesAdminDb
    .from("scheme_notifications_log")
    .upsert(rows, { onConflict: "scheme_id,event_type", ignoreDuplicates: true });
}

/**
 * Idempotently inserts ONLY missing bundled All-India seed schemes into `public.farmer_schemes`
 * (`onConflict: "slug", ignoreDuplicates: true`), preserving any live updated rows and
 * guaranteeing zero push notifications for seed schemes.
 */
export async function ensureSeedSchemesInDatabase(): Promise<{
  ok: boolean;
  inserted: number;
  existingCount: number;
  error?: string;
}> {
  const { data: existingRows, error: selectError } = await schemesAdminDb
    .from("farmer_schemes")
    .select("slug");

  if (selectError) {
    return { ok: false, inserted: 0, existingCount: 0, error: selectError.message };
  }

  const existingSlugs = new Set(
    ((existingRows ?? []) as Array<{ slug: unknown }>).map((row) => String(row.slug)),
  );
  const missingSeeds = ALL_SEED_SCHEMES.filter((scheme) => !existingSlugs.has(scheme.slug));

  if (missingSeeds.length === 0) {
    return { ok: true, inserted: 0, existingCount: existingSlugs.size };
  }

  const rowsToInsert = missingSeeds.map(schemeToDbInsertRow);
  const { data: insertedRows, error: insertError } = await schemesAdminDb
    .from("farmer_schemes")
    .upsert(rowsToInsert, { onConflict: "slug", ignoreDuplicates: true })
    .select("id");

  if (insertError) {
    return {
      ok: false,
      inserted: 0,
      existingCount: existingSlugs.size,
      error: insertError.message,
    };
  }

  const insertedIds = ((insertedRows ?? []) as Array<{ id: unknown }>).map((r) => String(r.id));
  await preRecordSeedNotifications(insertedIds);

  return {
    ok: true,
    inserted: insertedIds.length,
    existingCount: existingSlugs.size,
  };
}

/**
 * Seeds or refreshes the verified All-India scheme catalog in `public.farmer_schemes`.
 * Defaults to idempotent insert-missing (`ignoreDuplicates: true`) unless `overwriteExisting: true`.
 * Never sends FCM push notifications.
 */
export async function seedSchemesCatalogToDatabase(options?: {
  overwriteExisting?: boolean;
}): Promise<{
  ok: boolean;
  upserted: number;
  error?: string;
}> {
  if (!options?.overwriteExisting) {
    const res = await ensureSeedSchemesInDatabase();
    return {
      ok: res.ok,
      upserted: res.inserted,
      ...(res.error ? { error: res.error } : {}),
    };
  }

  const rows = ALL_SEED_SCHEMES.map(schemeToDbInsertRow);
  const { data: upsertedRows, error } = await schemesAdminDb
    .from("farmer_schemes")
    .upsert(rows, { onConflict: "slug" })
    .select("id");
  if (error) {
    return { ok: false, upserted: 0, error: error.message };
  }
  const ids = ((upsertedRows ?? []) as Array<{ id: unknown }>).map((r) => String(r.id));
  await preRecordSeedNotifications(ids);
  return { ok: true, upserted: rows.length };
}

export type SchemeSyncRunSummary = {
  ok: boolean;
  runId: string | null;
  seededCount: number;
  sourcesChecked: number;
  fetchedCount: number;
  candidatesFound: number;
  autoPublishedCount: number;
  pendingQueuedCount: number;
  pushesSentCount: number;
  portalsChecked: number;
  errors: string[];
  finishedAt: string;
};

async function countAutoPushesSentToday(): Promise<number> {
  try {
    const sinceIso = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
    const { count, error } = await schemesAdminDb
      .from("scheme_notifications_log")
      .select("id", { count: "exact", head: true })
      .gt("sent_count", 0)
      .gte("sent_at", sinceIso);
    if (error || typeof count !== "number") return 0;
    return count;
  } catch {
    return 0;
  }
}

async function autoPublishHighConfidenceCandidate(params: {
  draft: DraftCandidatePayload;
  rawUrl: string;
  sourceType: "pib_rss" | "data_gov" | "portal_watch";
}): Promise<
  | {
      ok: true;
      schemeId: string;
      slug: string;
      eventType: "new_scheme" | "major_update" | "unchanged";
    }
  | { ok: false; error: string }
> {
  const nowIso = new Date().toISOString();
  const contentHash = computeSchemeContentHash({
    slug: params.draft.slug,
    benefit: params.draft.benefitHeadline.en,
    summary: params.draft.summary.en,
    portal: params.draft.portalUrl,
  });

  const { data: existing } = await schemesAdminDb
    .from("farmer_schemes")
    .select("id,slug,content_hash")
    .eq("slug", params.draft.slug)
    .maybeSingle();

  const existingRow = existing as { id?: string; slug?: string; content_hash?: string | null } | null;

  if (existingRow?.id && existingRow.content_hash === contentHash) {
    await schemesAdminDb
      .from("farmer_schemes")
      .update({ verified_at: nowIso })
      .eq("id", existingRow.id);
    return {
      ok: true,
      schemeId: String(existingRow.id),
      slug: String(existingRow.slug ?? params.draft.slug),
      eventType: "unchanged",
    };
  }

  const isUpdate = Boolean(existingRow?.id);
  const { data: published, error: pubError } = await schemesAdminDb
    .from("farmer_schemes")
    .upsert(
      {
        slug: params.draft.slug,
        level: params.draft.level,
        state_code: params.draft.level === "central" ? "IN" : params.draft.stateCode.toUpperCase(),
        category: params.draft.category,
        status: isUpdate ? "open" : "new",
        title_en: params.draft.title.en,
        title_mr: params.draft.title.mr,
        title_hi: params.draft.title.hi,
        short_title_en: params.draft.shortTitle.en,
        short_title_mr: params.draft.shortTitle.mr,
        short_title_hi: params.draft.shortTitle.hi,
        benefit_headline_en: params.draft.benefitHeadline.en,
        benefit_headline_mr: params.draft.benefitHeadline.mr,
        benefit_headline_hi: params.draft.benefitHeadline.hi,
        summary_en: params.draft.summary.en,
        summary_mr: params.draft.summary.mr,
        summary_hi: params.draft.summary.hi,
        who_eligible_en: ["Check official announcement/portal for exact eligibility criteria"],
        who_eligible_mr: ["अचूक पात्रता निकषांसाठी अधिकृत घोषणा/पोर्टल तपासा"],
        who_eligible_hi: ["सटीक पात्रता शर्तों के लिए आधिकारिक घोषणा/पोर्टल जाँचें"],
        who_excluded_en: [],
        who_excluded_mr: [],
        who_excluded_hi: [],
        documents_json: [
          { id: "aadhaar", label: { en: "Aadhaar card", mr: "आधार कार्ड", hi: "आधार कार्ड" } },
          {
            id: "land",
            label: {
              en: "Land record (7/12 / Khatauni)",
              mr: "7/12 उतारा",
              hi: "ज़मीन का कागज़ (खतौनी)",
            },
          },
          {
            id: "bank",
            label: {
              en: "Aadhaar-linked bank passbook",
              mr: "आधार-लिंक बँक पासबुक",
              hi: "आधार-लिंक बैंक पासबुक",
            },
          },
        ],
        apply_steps_en: [
          `Read the official announcement or portal: ${params.draft.portalUrl}`,
          "Check availability in your district and submit through the official portal or nearest CSC with Aadhaar and bank details.",
        ],
        apply_steps_mr: [
          `अधिकृत घोषणा किंवा पोर्टल उघडा: ${params.draft.portalUrl}`,
          "तुमच्या जिल्ह्यात अर्ज सुरू असल्याची खात्री करून अधिकृत पोर्टल किंवा जवळच्या CSC केंद्रात आधार व बँक तपशिलासह अर्ज करा.",
        ],
        apply_steps_hi: [
          `आधिकारिक घोषणा या पोर्टल खोलें: ${params.draft.portalUrl}`,
          "अपने ज़िले में उपलब्धता जाँचकर आधिकारिक पोर्टल या नज़दीकी CSC केंद्र पर आधार व बैंक विवरण के साथ आवेदन करें।",
        ],
        faqs_json: [],
        deadline_text_en: "Check official portal",
        deadline_text_mr: "अधिकृत पोर्टलवर तपासा",
        deadline_text_hi: "आधिकारिक पोर्टल पर जाँचें",
        apply_mode_en: "Official Portal / CSC",
        apply_mode_mr: "अधिकृत पोर्टल / CSC",
        apply_mode_hi: "आधिकारिक पोर्टल / CSC",
        portal_url: params.draft.portalUrl,
        source_name:
          params.sourceType === "pib_rss"
            ? "PIB (GoI)"
            : params.sourceType === "data_gov"
              ? "data.gov.in"
              : params.draft.sourceName,
        source_url: params.rawUrl,
        content_hash: contentHash,
        verified_at: nowIso,
        published_at: nowIso,
      },
      { onConflict: "slug" },
    )
    .select("id,slug")
    .single();

  if (pubError || !published) {
    return { ok: false, error: pubError?.message || "upsert_failed" };
  }

  return {
    ok: true,
    schemeId: String((published as { id: unknown }).id),
    slug: String((published as { slug: unknown }).slug),
    eventType: isUpdate ? "major_update" : "new_scheme",
  };
}

/**
 * Hands-off daily live discovery, auto-seeding, high-confidence auto-publishing,
 * and deduplicated FCM push pipeline (capped at 3 automatic pushes/day):
 * 1. Idempotently ensures all bundled verified All-India seed schemes exist in `farmer_schemes` (zero push spam)
 * 2. Fetches official PIB Agriculture/National RSS feeds (EN & HI) + optional `data.gov.in` in parallel
 * 3. Runs lightweight official portal watchlist HEAD checks in parallel (`verified_at` refresh)
 * 4. Applies strict official-domain + anti-junk confidence scoring:
 *    - High-confidence items auto-publish into `farmer_schemes`, record as `approved` in `scheme_sync_candidates`,
 *      and trigger localized deduplicated FCM push alerts (up to 3/day)
 *    - Borderline items stage quietly as `pending` in `scheme_sync_candidates`
 * 5. Logs full telemetry to `scheme_sync_runs`
 */
export async function runFarmerSchemesSync(): Promise<SchemeSyncRunSummary> {
  const runStartMs = Date.now();
  const startedAt = new Date(runStartMs).toISOString();
  const errors: string[] = [];
  let seededCount = 0;
  let sourcesChecked = 0;
  let fetchedCount = 0;
  let candidatesFound = 0;
  let autoPublishedCount = 0;
  let pendingQueuedCount = 0;
  let pushesSentCount = 0;
  let portalsChecked = 0;

  // Step 0: Create sync run row
  let runId: string | null = null;
  try {
    const { data: runRow } = await schemesAdminDb
      .from("scheme_sync_runs")
      .insert({ started_at: startedAt })
      .select("id")
      .single();
    runId = runRow?.id ? String(runRow.id) : null;
  } catch (err) {
    errors.push(`run_start: ${err instanceof Error ? err.message : "unknown"}`);
  }

  // Step 1: Automatic idempotent seeding (missing rows only, NEVER sends push)
  try {
    const seedRes = await ensureSeedSchemesInDatabase();
    seededCount = seedRes.inserted;
    if (!seedRes.ok && seedRes.error) {
      errors.push(`auto_seed: ${seedRes.error}`);
    }
  } catch (err) {
    errors.push(`auto_seed: ${err instanceof Error ? err.message : "unknown"}`);
  }

  const seenKeys = new Set<string>();
  const evaluatedCandidates: Array<{
    source_type: "pib_rss" | "data_gov" | "portal_watch";
    canonical_key: string;
    raw_title: string;
    raw_url: string;
    raw_summary: string;
    detected_state: string;
    source_name: string;
    verdict: "high" | "borderline";
    confidenceScore: number;
    confidenceReasons: string[];
  }> = [];

  // Step 2: Fetch PIB RSS feeds + optional data.gov.in + portal watchlist in parallel for speed
  const rssPromises = PIB_RSS_FEEDS.map(async (feed) => {
    sourcesChecked += 1;
    try {
      const res = await fetchWithTimeout(feed.url, { method: "GET" }, 5500);
      if (!res.ok) {
        errors.push(`${feed.name}: HTTP ${res.status}`);
        return [] as Array<{
          source_type: "pib_rss";
          raw_title: string;
          raw_url: string;
          raw_summary: string;
          source_name: string;
        }>;
      }
      const xml = await res.text();
      const items = parseRssItems(xml).slice(0, 35);
      fetchedCount += items.length;
      return items.map((item) => ({
        source_type: "pib_rss" as const,
        raw_title: item.title,
        raw_url: item.link,
        raw_summary: item.description.slice(0, 900),
        source_name: feed.name,
      }));
    } catch (err) {
      errors.push(`${feed.name}: ${err instanceof Error ? err.message : "fetch_failed"}`);
      return [];
    }
  });

  const dataGovPromise = (async () => {
    const dataGovKey = process.env["DATA_GOV_API_KEY"]?.trim();
    const dataGovResource = process.env["DATA_GOV_SCHEMES_RESOURCE_ID"]?.trim();
    if (!dataGovKey || !dataGovResource) return [];
    sourcesChecked += 1;
    try {
      const url = new URL(`https://api.data.gov.in/resource/${encodeURIComponent(dataGovResource)}`);
      url.searchParams.set("api-key", dataGovKey);
      url.searchParams.set("format", "json");
      url.searchParams.set("limit", "25");
      const res = await fetchWithTimeout(url.toString(), { method: "GET" }, 5500);
      if (!res.ok) {
        errors.push(`data.gov.in: HTTP ${res.status}`);
        return [];
      }
      const json = (await res.json()) as { records?: Array<Record<string, unknown>> };
      const records = json.records ?? [];
      fetchedCount += records.length;
      return records
        .map((rec) => ({
          source_type: "data_gov" as const,
          raw_title: String(rec["scheme_name"] ?? rec["title"] ?? rec["name"] ?? "").trim(),
          raw_summary: String(rec["description"] ?? rec["benefit"] ?? rec["details"] ?? "")
            .trim()
            .slice(0, 900),
          raw_url: String(rec["url"] ?? rec["portal_url"] ?? "https://data.gov.in/").trim(),
          source_name: "data.gov.in",
        }))
        .filter((r) => Boolean(r.raw_title));
    } catch (err) {
      errors.push(`data.gov.in: ${err instanceof Error ? err.message : "fetch_failed"}`);
      return [];
    }
  })();

  const verifiedNow = new Date().toISOString();
  const portalWatchPromise = Promise.allSettled(
    PORTAL_WATCHLIST.map(async (portal) => {
      portalsChecked += 1;
      try {
        const res = await fetchWithTimeout(portal.url, { method: "HEAD" }, 4000);
        if (res.ok || res.status === 405 || res.status === 403) {
          await schemesAdminDb
            .from("farmer_schemes")
            .update({ verified_at: verifiedNow })
            .eq("slug", portal.slug);
        }
      } catch {
        // Non-fatal: government portals occasionally block HEAD or briefly time out
      }
    }),
  );

  const [rssBatches, dataGovItems] = await Promise.all([
    Promise.all(rssPromises),
    dataGovPromise,
    portalWatchPromise,
  ]);

  const rawItems = [...rssBatches.flat(), ...dataGovItems];
  for (const item of rawItems) {
    const evaluation = evaluateSchemeCandidate({
      title: item.raw_title,
      summary: item.raw_summary,
      url: item.raw_url,
    });
    if (evaluation.verdict === "reject") continue;

    const prefix = item.source_type === "pib_rss" ? "pib" : "datagov";
    const canonicalKey = `${prefix}:${normalizeCanonicalCandidateKey(item.raw_title, item.raw_url)}`;
    if (seenKeys.has(canonicalKey)) continue;
    seenKeys.add(canonicalKey);

    evaluatedCandidates.push({
      source_type: item.source_type,
      canonical_key: canonicalKey,
      raw_title: item.raw_title,
      raw_url: item.raw_url,
      raw_summary: item.raw_summary,
      detected_state: detectStateCodeFromText(`${item.raw_title} ${item.raw_summary}`),
      source_name: item.source_name,
      verdict: evaluation.verdict,
      confidenceScore: evaluation.score,
      confidenceReasons: evaluation.reasons,
    });
  }

  // Prioritize high-confidence items first so they always run within time & push budgets
  evaluatedCandidates.sort((a, b) => {
    if (a.verdict !== b.verdict) return a.verdict === "high" ? -1 : 1;
    return b.confidenceScore - a.confidenceScore;
  });

  // Step 3: Deduplicate against existing candidates, draft, auto-publish high-confidence, notify up to 3/day
  if (evaluatedCandidates.length > 0) {
    const keys = evaluatedCandidates.map((c) => c.canonical_key);
    const { data: existingRows } = await schemesAdminDb
      .from("scheme_sync_candidates")
      .select("canonical_key")
      .in("canonical_key", keys);
    const existingSet = new Set(
      ((existingRows ?? []) as Array<{ canonical_key: unknown }>).map((r) =>
        String(r.canonical_key),
      ),
    );

    const fresh = evaluatedCandidates.filter((c) => !existingSet.has(c.canonical_key)).slice(0, 12);
    const pushesAlreadySentToday = await countAutoPushesSentToday();
    let remainingDailyPushBudget = Math.max(0, MAX_AUTO_PUSHES_PER_DAY - pushesAlreadySentToday);

    for (const item of fresh) {
      if (Date.now() - runStartMs > RUN_TIME_BUDGET_MS) {
        errors.push("time_budget_reached");
        break;
      }

      const allowAiDraft = Date.now() - runStartMs < RUN_TIME_BUDGET_MS - 6000;
      const draft = await buildCandidateDraft({
        rawTitle: item.raw_title,
        rawSummary: item.raw_summary,
        rawUrl: item.raw_url,
        sourceName: item.source_name,
        detectedState: item.detected_state,
        confidenceScore: item.confidenceScore,
        confidenceReasons: item.confidenceReasons,
        allowAiDraft,
      });

      if (item.verdict === "high") {
        const published = await autoPublishHighConfidenceCandidate({
          draft,
          rawUrl: item.raw_url,
          sourceType: item.source_type,
        });

        if (published.ok) {
          draft.autoPublished = true;
          autoPublishedCount += 1;

          const { error: candError } = await schemesAdminDb.from("scheme_sync_candidates").upsert(
            {
              source_type: item.source_type,
              canonical_key: item.canonical_key,
              raw_title: item.raw_title,
              raw_url: item.raw_url,
              raw_summary: item.raw_summary,
              detected_state: item.detected_state,
              draft_json: draft,
              review_status: "approved",
              reviewed_at: new Date().toISOString(),
              published_scheme_id: published.schemeId,
            },
            { onConflict: "canonical_key", ignoreDuplicates: true },
          );
          if (candError) {
            errors.push(`log_approved(${item.canonical_key}): ${candError.message}`);
          } else {
            candidatesFound += 1;
          }

          if (published.eventType !== "unchanged" && remainingDailyPushBudget > 0) {
            const isUpdate = published.eventType === "major_update";
            const pushRes = await sendDedupedSchemePushNotification({
              schemeId: published.schemeId,
              slug: published.slug,
              title: isUpdate
                ? `Scheme Update: ${draft.shortTitle.en}`
                : `New Scheme: ${draft.shortTitle.en}`,
              body: draft.benefitHeadline.en,
              localizedTitle: {
                en: isUpdate
                  ? `Scheme Update: ${draft.shortTitle.en}`
                  : `New Scheme: ${draft.shortTitle.en}`,
                mr: isUpdate
                  ? `योजना अपडेट: ${draft.shortTitle.mr}`
                  : `नवीन योजना: ${draft.shortTitle.mr}`,
                hi: isUpdate
                  ? `योजना अपडेट: ${draft.shortTitle.hi}`
                  : `नई योजना: ${draft.shortTitle.hi}`,
              },
              localizedBody: draft.benefitHeadline,
              level: draft.level,
              stateCode: draft.stateCode,
              eventType: published.eventType,
            });
            if (pushRes.sent) {
              pushesSentCount += 1;
              remainingDailyPushBudget = Math.max(0, remainingDailyPushBudget - 1);
            } else if (pushRes.error) {
              errors.push(`fcm(${published.slug}): ${pushRes.error}`);
            }
          }
          continue;
        } else {
          errors.push(`auto_publish(${item.canonical_key}): ${published.error}`);
        }
      }

      // Borderline items (or failed auto-publish fallback) stay quietly in `pending` for admin review
      const { error: insertError } = await schemesAdminDb.from("scheme_sync_candidates").upsert(
        {
          source_type: item.source_type,
          canonical_key: item.canonical_key,
          raw_title: item.raw_title,
          raw_url: item.raw_url,
          raw_summary: item.raw_summary,
          detected_state: item.detected_state,
          draft_json: draft,
          review_status: "pending",
        },
        { onConflict: "canonical_key", ignoreDuplicates: true },
      );

      if (insertError) {
        errors.push(`insert_candidate(${item.canonical_key}): ${insertError.message}`);
      } else {
        candidatesFound += 1;
        pendingQueuedCount += 1;
      }
    }
  }

  const finishedAt = new Date().toISOString();
  if (runId) {
    const extendedUpdate = await schemesAdminDb
      .from("scheme_sync_runs")
      .update({
        finished_at: finishedAt,
        sources_checked: sourcesChecked,
        candidates_found: candidatesFound,
        portals_checked: portalsChecked,
        seeded_count: seededCount,
        auto_published_count: autoPublishedCount,
        pushes_sent_count: pushesSentCount,
        summary_json: {
          fetchedCount,
          pendingQueuedCount,
          autoPublishedCount,
          seededCount,
          pushesSentCount,
        },
        errors_json: errors,
      })
      .eq("id", runId);

    // Fallback gracefully if an older migration schema without the extra columns is still active
    if (extendedUpdate.error) {
      await schemesAdminDb
        .from("scheme_sync_runs")
        .update({
          finished_at: finishedAt,
          sources_checked: sourcesChecked,
          candidates_found: candidatesFound,
          portals_checked: portalsChecked,
          errors_json: errors,
        })
        .eq("id", runId);
    }
  }

  return {
    ok: errors.length === 0 || sourcesChecked > 0,
    runId,
    seededCount,
    sourcesChecked,
    fetchedCount,
    candidatesFound,
    autoPublishedCount,
    pendingQueuedCount,
    pushesSentCount,
    portalsChecked,
    errors,
    finishedAt,
  };
}

/**
 * Sends a zero-duplicate, localized (`en`/`mr`/`hi`) FCM push notification for a newly
 * published or updated scheme.
 * Atomically claims `(scheme_id, event_type)` in `scheme_notifications_log` first —
 * if already sent, immediately skips with `{ skippedDuplicate: true }`.
 */
export async function sendDedupedSchemePushNotification(params: {
  schemeId: string;
  slug: string;
  title: string;
  body: string;
  localizedTitle?: Record<SchemeLang, string>;
  localizedBody?: Record<SchemeLang, string>;
  level: "central" | "state";
  stateCode: string;
  eventType: "new_scheme" | "major_update" | "deadline_alert";
}): Promise<{
  sent: boolean;
  skippedDuplicate: boolean;
  accepted: number;
  eligibleDevices: number;
  error?: string;
}> {
  // Atomic deduplication lock on UNIQUE(scheme_id, event_type)
  const { data: claimed, error: claimError } = await schemesAdminDb
    .from("scheme_notifications_log")
    .upsert(
      {
        scheme_id: params.schemeId,
        event_type: params.eventType,
        sent_count: 0,
      },
      { onConflict: "scheme_id,event_type", ignoreDuplicates: true },
    )
    .select("id")
    .maybeSingle();

  if (claimError) {
    return {
      sent: false,
      skippedDuplicate: false,
      accepted: 0,
      eligibleDevices: 0,
      error: claimError.message,
    };
  }

  if (!claimed) {
    return {
      sent: false,
      skippedDuplicate: true,
      accepted: 0,
      eligibleDevices: 0,
    };
  }

  const stateTarget =
    params.level === "state" ? getStateEnglishNameByCode(params.stateCode) : undefined;
  const dedupeKey = `scheme:${params.schemeId}:${params.eventType}`;
  const url = `/schemes/${params.slug}`;

  try {
    let totalAccepted = 0;
    let totalEligibleDevices = 0;

    if (params.localizedTitle && params.localizedBody) {
      let devQuery = supabaseAdmin
        .from("notification_devices")
        .select("user_id")
        .eq("provider", "fcm")
        .eq("disabled", false)
        .not("fcm_token", "is", null);
      if (stateTarget) devQuery = devQuery.eq("state", stateTarget);
      const { data: devRows } = await devQuery;
      const userIds = [
        ...new Set(
          (devRows ?? [])
            .map((d) => d.user_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0),
        ),
      ];

      if (userIds.length > 0) {
        const { data: profiles } = await supabaseAdmin
          .from("profiles")
          .select("id,language")
          .in("id", userIds);
        const langByUser = new Map<string, SchemeLang>();
        for (const p of profiles ?? []) {
          const normalized = normalizeNotificationLang(p.language) as SchemeLang;
          langByUser.set(p.id, normalized);
        }

        for (const userId of userIds) {
          const lang = langByUser.get(userId) ?? "en";
          const res = await dispatchNotificationUnchecked({
            category: "scheme",
            userId,
            title: (params.localizedTitle[lang] || params.title).slice(0, 118),
            body: (params.localizedBody[lang] || params.body).slice(0, 480),
            url,
            ...(stateTarget ? { state: stateTarget } : {}),
            dedupeKey,
          });
          totalAccepted += res.accepted;
          totalEligibleDevices += res.eligibleDevices;
        }
      }
    } else {
      const result = await dispatchNotificationUnchecked({
        category: "scheme",
        title: params.title.slice(0, 118),
        body: params.body.slice(0, 480),
        url,
        ...(stateTarget ? { state: stateTarget } : {}),
        dedupeKey,
      });
      totalAccepted = result.accepted;
      totalEligibleDevices = result.eligibleDevices;
    }

    await schemesAdminDb
      .from("scheme_notifications_log")
      .update({ sent_count: totalAccepted, sent_at: new Date().toISOString() })
      .eq("id", claimed.id);

    return {
      sent: totalAccepted > 0,
      skippedDuplicate: false,
      accepted: totalAccepted,
      eligibleDevices: totalEligibleDevices,
    };
  } catch (err) {
    // Release claim if Firebase failed before sending anything so a later run can retry cleanly
    await schemesAdminDb.from("scheme_notifications_log").delete().eq("id", claimed.id);
    return {
      sent: false,
      skippedDuplicate: false,
      accepted: 0,
      eligibleDevices: 0,
      error: err instanceof Error ? err.message : "fcm_send_failed",
    };
  }
}
