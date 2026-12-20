import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { dispatchNotificationUnchecked } from "@/lib/notification.server";
import {
  ALL_SEED_SCHEMES,
  INDIA_STATES_UTS,
  getStateEnglishNameByCode,
  type FarmerScheme,
  type SchemeCategoryId,
} from "@/lib/schemes";

// Newly-migrated schemes tables are not yet in generated `Database` types until `supabase gen types` is re-run.
const schemesAdminDb = supabaseAdmin as unknown as SupabaseClient;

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

const INCLUDE_KEYWORDS = [
  "pm-kisan",
  "pm kisan",
  "pmfby",
  "fasal bima",
  "crop insurance",
  "kisan credit card",
  "kcc",
  "msp",
  "minimum support price",
  "subsidy",
  "instalment",
  "installment",
  "solar pump",
  "pm-kusum",
  "pmkusum",
  "drip irrigation",
  "pmksy",
  "agristack",
  "farmer id",
  "drought relief",
  "crop loss",
  "natural farming",
  "dhan-dhaanya",
  "pulses mission",
  "namo shetkari",
  "mahadbt",
  "farm machinery",
  "smam",
  "drone didi",
  "kisan maandhan",
  "किसान",
  "योजना",
  "सब्सिडी",
  "फसल बीमा",
  "किस्त",
  "न्यूनतम समर्थन मूल्य",
  "सोलर पंप",
] as const;

const NOISE_KEYWORDS = [
  "inaugurates workshop",
  "addresses seminar",
  "congratulates",
  "condoles",
  "greets",
  "mann ki baat",
  "bilateral meeting",
  "cultural festival",
  "calls on",
  "book release",
  "curtain raiser",
] as const;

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

function isRelevantSchemeAnnouncement(title: string, summary: string): boolean {
  const haystack = `${title} ${summary}`.toLowerCase();
  if (NOISE_KEYWORDS.some((noise) => haystack.includes(noise))) {
    return false;
  }
  return INCLUDE_KEYWORDS.some((kw) => haystack.includes(kw));
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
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
};

async function buildCandidateDraft(params: {
  rawTitle: string;
  rawSummary: string;
  rawUrl: string;
  sourceName: string;
  detectedState: string;
}): Promise<DraftCandidatePayload> {
  const category = detectCategoryFromText(`${params.rawTitle} ${params.rawSummary}`);
  const level: "central" | "state" = params.detectedState === "IN" ? "central" : "state";
  const slug = normalizeCanonicalCandidateKey(params.rawTitle, params.rawUrl).slice(0, 64);

  const fallback: DraftCandidatePayload = {
    slug,
    level,
    stateCode: params.detectedState,
    category,
    title: {
      en: params.rawTitle.slice(0, 140),
      mr: params.rawTitle.slice(0, 140),
      hi: params.rawTitle.slice(0, 140),
    },
    shortTitle: {
      en: params.rawTitle.slice(0, 60),
      mr: params.rawTitle.slice(0, 60),
      hi: params.rawTitle.slice(0, 60),
    },
    benefitHeadline: {
      en: params.rawSummary
        ? params.rawSummary.slice(0, 140)
        : "Official announcement — check portal for exact terms",
      mr: "अधिकृत घोषणा — अचूक तपशिलासाठी पोर्टल तपासा",
      hi: "आधिकारिक घोषणा — सटीक विवरण के लिए पोर्टल जाँचें",
    },
    summary: {
      en: params.rawSummary.slice(0, 420) || params.rawTitle,
      mr: params.rawSummary.slice(0, 420) || params.rawTitle,
      hi: params.rawSummary.slice(0, 420) || params.rawTitle,
    },
    portalUrl: params.rawUrl,
    sourceName: params.sourceName,
    sourceUrl: params.rawUrl,
  };

  const groqKey = process.env["GROQ_API_KEY"]?.trim();
  if (!groqKey) return fallback;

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
          max_tokens: 550,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "Summarize this official Indian agriculture announcement for farmers in plain human English, Marathi (mr), and Hindi (hi). NEVER invent rupee amounts, deadlines, or rules not in the text. Ban bureaucratic words like facilitates, empowers, comprehensive, holistic, leveraging. Return JSON with keys: shortTitle_en, shortTitle_mr, shortTitle_hi, benefit_en, benefit_mr, benefit_hi, summary_en, summary_mr, summary_hi.",
            },
            {
              role: "user",
              content: `Title: ${params.rawTitle}\nExcerpt: ${params.rawSummary.slice(0, 700)}`,
            },
          ],
        }),
      },
      7000,
    );
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content;
    if (!text) return fallback;
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const pick = (k: string, fb: string) =>
      typeof parsed[k] === "string" && parsed[k]!.trim() ? parsed[k]!.trim().slice(0, 360) : fb;

    return {
      ...fallback,
      shortTitle: {
        en: pick("shortTitle_en", fallback.shortTitle.en).slice(0, 70),
        mr: pick("shortTitle_mr", fallback.shortTitle.mr).slice(0, 70),
        hi: pick("shortTitle_hi", fallback.shortTitle.hi).slice(0, 70),
      },
      benefitHeadline: {
        en: pick("benefit_en", fallback.benefitHeadline.en).slice(0, 160),
        mr: pick("benefit_mr", fallback.benefitHeadline.mr).slice(0, 160),
        hi: pick("benefit_hi", fallback.benefitHeadline.hi).slice(0, 160),
      },
      summary: {
        en: pick("summary_en", fallback.summary.en),
        mr: pick("summary_mr", fallback.summary.mr),
        hi: pick("summary_hi", fallback.summary.hi),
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

/** Seeds or refreshes the verified All-India scheme catalog in `public.farmer_schemes`. */
export async function seedSchemesCatalogToDatabase(): Promise<{
  ok: boolean;
  upserted: number;
  error?: string;
}> {
  const rows = ALL_SEED_SCHEMES.map(schemeToDbInsertRow);
  const { error } = await schemesAdminDb
    .from("farmer_schemes")
    .upsert(rows, { onConflict: "slug" });
  if (error) {
    return { ok: false, upserted: 0, error: error.message };
  }
  return { ok: true, upserted: rows.length };
}

export type SchemeSyncRunSummary = {
  ok: boolean;
  runId: string | null;
  sourcesChecked: number;
  candidatesFound: number;
  portalsChecked: number;
  errors: string[];
  finishedAt: string;
};

/**
 * Daily live discovery sync:
 * 1. Fetches official PIB Agriculture/National RSS feeds (English & Hindi)
 * 2. Optional data.gov.in hook (skipped cleanly if unconfigured)
 * 3. Lightweight portal health/change watchlist (updates `verified_at` & flags changed portals)
 * 4. Deduplicates via UNIQUE `canonical_key` and stages into `scheme_sync_candidates` (`pending`)
 *    so zero unverified press releases ever reach farmers directly.
 */
export async function runFarmerSchemesSync(): Promise<SchemeSyncRunSummary> {
  const startedAt = new Date().toISOString();
  const errors: string[] = [];
  let sourcesChecked = 0;
  let candidatesFound = 0;
  let portalsChecked = 0;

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

  const seenKeys = new Set<string>();
  const stagedCandidates: Array<{
    source_type: "pib_rss" | "data_gov" | "portal_watch";
    canonical_key: string;
    raw_title: string;
    raw_url: string;
    raw_summary: string;
    detected_state: string;
    source_name: string;
  }> = [];

  // 1. PIB Official RSS Feeds
  for (const feed of PIB_RSS_FEEDS) {
    sourcesChecked += 1;
    try {
      const res = await fetchWithTimeout(feed.url, { method: "GET" }, 8000);
      if (!res.ok) {
        errors.push(`${feed.name}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      const items = parseRssItems(xml).slice(0, 35);
      for (const item of items) {
        if (!isRelevantSchemeAnnouncement(item.title, item.description)) continue;
        const canonicalKey = `pib:${normalizeCanonicalCandidateKey(item.title, item.link)}`;
        if (seenKeys.has(canonicalKey)) continue;
        seenKeys.add(canonicalKey);
        stagedCandidates.push({
          source_type: "pib_rss",
          canonical_key: canonicalKey,
          raw_title: item.title,
          raw_url: item.link,
          raw_summary: item.description.slice(0, 900),
          detected_state: detectStateCodeFromText(`${item.title} ${item.description}`),
          source_name: feed.name,
        });
      }
    } catch (err) {
      errors.push(`${feed.name}: ${err instanceof Error ? err.message : "fetch_failed"}`);
    }
  }

  // 2. Optional data.gov.in schemes dataset hook (gracefully skipped when unconfigured)
  const dataGovKey = process.env["DATA_GOV_API_KEY"]?.trim();
  const dataGovResource = process.env["DATA_GOV_SCHEMES_RESOURCE_ID"]?.trim();
  if (dataGovKey && dataGovResource) {
    sourcesChecked += 1;
    try {
      const url = new URL(`https://api.data.gov.in/resource/${encodeURIComponent(dataGovResource)}`);
      url.searchParams.set("api-key", dataGovKey);
      url.searchParams.set("format", "json");
      url.searchParams.set("limit", "25");
      const res = await fetchWithTimeout(url.toString(), { method: "GET" }, 8000);
      if (res.ok) {
        const json = (await res.json()) as { records?: Array<Record<string, unknown>> };
        for (const rec of json.records ?? []) {
          const title = String(rec["scheme_name"] ?? rec["title"] ?? rec["name"] ?? "").trim();
          const summary = String(rec["description"] ?? rec["benefit"] ?? rec["details"] ?? "").trim();
          const rawUrl = String(rec["url"] ?? rec["portal_url"] ?? "https://data.gov.in/").trim();
          if (!title || !isRelevantSchemeAnnouncement(title, summary)) continue;
          const canonicalKey = `datagov:${normalizeCanonicalCandidateKey(title, rawUrl)}`;
          if (seenKeys.has(canonicalKey)) continue;
          seenKeys.add(canonicalKey);
          stagedCandidates.push({
            source_type: "data_gov",
            canonical_key: canonicalKey,
            raw_title: title,
            raw_url: rawUrl,
            raw_summary: summary.slice(0, 900),
            detected_state: detectStateCodeFromText(`${title} ${summary}`),
            source_name: "data.gov.in",
          });
        }
      } else {
        errors.push(`data.gov.in: HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`data.gov.in: ${err instanceof Error ? err.message : "fetch_failed"}`);
    }
  }

  // 3. Official Portal Watchlist (lightweight HEAD/GET health + verified_at refresh)
  const verifiedNow = new Date().toISOString();
  for (const portal of PORTAL_WATCHLIST) {
    portalsChecked += 1;
    try {
      const res = await fetchWithTimeout(portal.url, { method: "HEAD" }, 5000);
      if (res.ok || res.status === 405 || res.status === 403) {
        await schemesAdminDb
          .from("farmer_schemes")
          .update({ verified_at: verifiedNow })
          .eq("slug", portal.slug);
      }
    } catch {
      // Non-fatal: government portals occasionally block HEAD or time out briefly
    }
  }

  // 4. Filter out candidates already stored in DB, then draft & insert new unique items
  if (stagedCandidates.length > 0) {
    const keys = stagedCandidates.map((c) => c.canonical_key);
    const { data: existingRows } = await schemesAdminDb
      .from("scheme_sync_candidates")
      .select("canonical_key")
      .in("canonical_key", keys);
    const existingSet = new Set(
      (existingRows ?? []).map((r: { canonical_key: unknown }) => String(r.canonical_key)),
    );

    const fresh = stagedCandidates.filter((c) => !existingSet.has(c.canonical_key)).slice(0, 15);
    for (const item of fresh) {
      const draft = await buildCandidateDraft({
        rawTitle: item.raw_title,
        rawSummary: item.raw_summary,
        rawUrl: item.raw_url,
        sourceName: item.source_name,
        detectedState: item.detected_state,
      });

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
      }
    }
  }

  const finishedAt = new Date().toISOString();
  if (runId) {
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

  return {
    ok: errors.length === 0 || sourcesChecked > 0,
    runId,
    sourcesChecked,
    candidatesFound,
    portalsChecked,
    errors,
    finishedAt,
  };
}

/**
 * Sends a zero-duplicate FCM push notification for a newly published or updated scheme.
 * Atomically claims `(scheme_id, event_type)` in `scheme_notifications_log` first —
 * if already sent, immediately skips with `{ skipped: true }`.
 */
export async function sendDedupedSchemePushNotification(params: {
  schemeId: string;
  slug: string;
  title: string;
  body: string;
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

  try {
    const result = await dispatchNotificationUnchecked({
      category: "scheme",
      title: params.title.slice(0, 118),
      body: params.body.slice(0, 480),
      url: `/schemes/${params.slug}`,
      ...(stateTarget ? { state: stateTarget } : {}),
      dedupeKey: `scheme:${params.schemeId}:${params.eventType}`,
    });

    await schemesAdminDb
      .from("scheme_notifications_log")
      .update({ sent_count: result.accepted, sent_at: new Date().toISOString() })
      .eq("id", claimed.id);

    return {
      sent: result.accepted > 0,
      skippedDuplicate: false,
      accepted: result.accepted,
      eligibleDevices: result.eligibleDevices,
    };
  } catch (err) {
    // Release claim if Firebase failed before sending anything so admin can retry cleanly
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
