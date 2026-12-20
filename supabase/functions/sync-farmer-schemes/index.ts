// Supabase Edge Function: sync-farmer-schemes
// Triggered daily by Supabase pg_cron + pg_net (06:00 IST / 00:30 UTC)
// Protected by Authorization: Bearer <CRON_SECRET>

// @ts-ignore Deno runtime import
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

const PIB_FEEDS = [
  { name: "PIB Agriculture (English)", url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=6" },
  { name: "PIB National (English)", url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1" },
  { name: "PIB Agriculture (Hindi)", url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=2&Regid=3" },
];

const INCLUDE_KEYWORDS = [
  "pm-kisan", "pm kisan", "pmfby", "fasal bima", "crop insurance", "kisan credit card", "kcc",
  "msp", "subsidy", "instalment", "solar pump", "pm-kusum", "drip irrigation", "pmksy",
  "agristack", "farmer id", "drought relief", "crop loss", "natural farming", "dhan-dhaanya",
  "pulses mission", "namo shetkari", "mahadbt", "farm machinery", "drone didi", "kisan maandhan",
  "किसान", "योजना", "सब्सिडी", "फसल बीमा", "किस्त", "सोलर पंप",
];

const NOISE_KEYWORDS = [
  "inaugurates workshop", "addresses seminar", "congratulates", "condoles", "greets",
  "mann ki baat", "bilateral meeting", "cultural festival", "calls on", "book release",
];

function decodeXml(raw: string): string {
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

function canonicalKey(title: string, url: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 88);
  return `pib:${clean || url.slice(-32)}`;
}

Deno.serve(async (req: Request) => {
  const cronSecret = (Deno.env.get("CRON_SECRET") ?? "").trim();
  const authHeader = (req.headers.get("authorization") ?? "").trim();
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }

  // Optional forwarding mode: if MARKETMITRA_SYNC_URL is set, delegate to full Next/TanStack server sync
  const appSyncUrl = (Deno.env.get("MARKETMITRA_SYNC_URL") ?? "").trim();
  if (appSyncUrl) {
    const forwarded = await fetch(appSyncUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${cronSecret}` },
    });
    const text = await forwarded.text();
    return new Response(text, {
      status: forwarded.status,
      headers: { "content-type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const startedAt = new Date().toISOString();
  const { data: runRow } = await supabase
    .from("scheme_sync_runs")
    .insert({ started_at: startedAt })
    .select("id")
    .single();

  let sourcesChecked = 0;
  let candidatesFound = 0;
  const errors: string[] = [];

  for (const feed of PIB_FEEDS) {
    sourcesChecked += 1;
    try {
      const res = await fetch(feed.url, {
        headers: { "user-agent": "MarketMitraSchemeSync/1.0 (+https://www.marketmitra.app)" },
      });
      if (!res.ok) {
        errors.push(`${feed.name}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
        const block = match[1] ?? "";
        const grab = (tag: string) => {
          const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block);
          return decodeXml(m?.[1] ?? "");
        };
        const title = grab("title");
        const link = grab("link");
        const description = grab("description");
        if (!title || !link) continue;
        const hay = `${title} ${description}`.toLowerCase();
        if (NOISE_KEYWORDS.some((n) => hay.includes(n))) continue;
        if (!INCLUDE_KEYWORDS.some((k) => hay.includes(k))) continue;

        const key = canonicalKey(title, link);
        const { error: upsertErr } = await supabase.from("scheme_sync_candidates").upsert(
          {
            source_type: "pib_rss",
            canonical_key: key,
            raw_title: title,
            raw_url: link,
            raw_summary: description.slice(0, 900),
            detected_state: "IN",
            draft_json: {
              slug: key.replace(/^pib:/, "").slice(0, 64),
              level: "central",
              stateCode: "IN",
              category: "cash",
              title: { en: title, mr: title, hi: title },
              benefitHeadline: {
                en: description.slice(0, 140) || "Check official release for details",
                mr: "अधिकृत घोषणा — तपशिलासाठी पोर्टल तपासा",
                hi: "आधिकारिक घोषणा — विवरण के लिए पोर्टल जाँचें",
              },
              summary: { en: description.slice(0, 420) || title, mr: description.slice(0, 420) || title, hi: description.slice(0, 420) || title },
              portalUrl: link,
            },
            review_status: "pending",
          },
          { onConflict: "canonical_key", ignoreDuplicates: true },
        );
        if (!upsertErr) candidatesFound += 1;
      }
    } catch (err) {
      errors.push(`${feed.name}: ${err instanceof Error ? err.message : "fetch_failed"}`);
    }
  }

  const finishedAt = new Date().toISOString();
  if (runRow?.id) {
    await supabase
      .from("scheme_sync_runs")
      .update({
        finished_at: finishedAt,
        sources_checked: sourcesChecked,
        candidates_found: candidatesFound,
        errors_json: errors,
      })
      .eq("id", runRow.id);
  }

  return new Response(
    JSON.stringify({ ok: true, sourcesChecked, candidatesFound, errors, finishedAt }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
});
