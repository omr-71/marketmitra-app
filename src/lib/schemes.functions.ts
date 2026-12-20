import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ALL_SEED_SCHEMES,
  mapDbRowToFarmerScheme,
  type FarmerScheme,
  type FarmerSchemeDbRow,
  type SchemeCategoryId,
} from "@/lib/schemes";

// Helper for newly-migrated scheme tables before `supabase gen types` is re-run
function asUntypedDb(client: unknown): SupabaseClient {
  return client as SupabaseClient;
}

export type PublishedSchemesPayload = {
  schemes: FarmerScheme[];
  source: "supabase" | "seed_fallback";
  lastSyncedAt: string | null;
};

/**
 * Loads all published farmer schemes from Supabase `farmer_schemes` (falling back
 * cleanly to the bundled verified All-India seed catalog if the table is empty or
 * not migrated yet) plus the latest daily sync timestamp.
 */
export const listPublishedSchemes = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedSchemesPayload> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = asUntypedDb(supabaseAdmin);
      const [schemesRes, runRes] = await Promise.all([
        db
          .from("farmer_schemes")
          .select("*")
          .neq("status", "archived")
          .order("published_at", { ascending: false }),
        db
          .from("scheme_sync_runs")
          .select("finished_at,started_at")
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const runData = runRes.data as { finished_at?: string | null; started_at?: string | null } | null;
      const lastSyncedAt = runData?.finished_at ?? runData?.started_at ?? null;

      if (!schemesRes.error && schemesRes.data && schemesRes.data.length > 0) {
        const mapped = (schemesRes.data as FarmerSchemeDbRow[]).map(mapDbRowToFarmerScheme);
        return {
          schemes: mapped,
          source: "supabase",
          lastSyncedAt,
        };
      }

      return {
        schemes: [...ALL_SEED_SCHEMES],
        source: "seed_fallback",
        lastSyncedAt,
      };
    } catch {
      return {
        schemes: [...ALL_SEED_SCHEMES],
        source: "seed_fallback",
        lastSyncedAt: null,
      };
    }
  },
);

/** Reads saved/bookmarked scheme slugs for the signed-in farmer. */
export const getUserSavedSchemes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ savedIds: string[] }> => {
    try {
      const db = asUntypedDb(context.supabase);
      const { data, error } = await db
        .from("user_saved_schemes")
        .select("scheme_id")
        .eq("user_id", context.userId);
      if (error || !data) return { savedIds: [] };
      return {
        savedIds: (data as Array<{ scheme_id: unknown }>).map((row) => String(row.scheme_id)),
      };
    } catch {
      return { savedIds: [] };
    }
  });

/** Toggles a scheme bookmark for the signed-in farmer in `user_saved_schemes`. */
export const toggleUserSavedScheme = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      schemeSlug: z.string().min(1).max(120),
      saved: z.boolean(),
    }),
  )
  .handler(async ({ context, data }): Promise<{ ok: boolean; saved: boolean }> => {
    try {
      const db = asUntypedDb(context.supabase);
      if (data.saved) {
        const { error } = await db
          .from("user_saved_schemes")
          .upsert(
            { user_id: context.userId, scheme_id: data.schemeSlug },
            { onConflict: "user_id,scheme_id", ignoreDuplicates: true },
          );
        return { ok: !error, saved: true };
      }
      const { error } = await db
        .from("user_saved_schemes")
        .delete()
        .eq("user_id", context.userId)
        .eq("scheme_id", data.schemeSlug);
      return { ok: !error, saved: false };
    } catch {
      return { ok: false, saved: data.saved };
    }
  });

/* ============================================================================
   ADMIN-ONLY SCHEME SYNC QUEUE & PUBLISHING SERVER FUNCTIONS
   ============================================================================ */

async function assertSchemeAdmin(supabase: unknown, userId: string) {
  const { data: isAdmin, error } = await asUntypedDb(supabase).rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || isAdmin !== true) {
    throw new Error("Admin privileges required.");
  }
}

export type AdminSchemeDraftJson = {
  slug?: string;
  level?: string;
  category?: string;
  portalUrl?: string;
  title?: { en?: string; mr?: string; hi?: string };
  benefitHeadline?: { en?: string; mr?: string; hi?: string };
  summary?: { en?: string; mr?: string; hi?: string };
  autoPublished?: boolean;
  confidenceScore?: number;
};

export type AdminSchemeCandidate = {
  id: string;
  sourceType: "pib_rss" | "data_gov" | "portal_watch";
  canonicalKey: string;
  rawTitle: string;
  rawUrl: string;
  rawSummary: string;
  detectedState: string;
  draftJson: AdminSchemeDraftJson;
  reviewStatus: "pending" | "approved" | "rejected";
  reviewedAt: string | null;
  createdAt: string;
};

type SyncCandidateDbRow = {
  id: string;
  source_type: string;
  canonical_key: string;
  raw_title: string;
  raw_url: string;
  raw_summary: string | null;
  detected_state: string | null;
  draft_json: AdminSchemeDraftJson | null;
  review_status: string;
  reviewed_at: string | null;
  created_at: string;
};

type SyncRunDbRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  sources_checked: number | null;
  candidates_found: number | null;
  portals_checked: number | null;
  seeded_count?: number | null;
  auto_published_count?: number | null;
  pushes_sent_count?: number | null;
  errors_json: unknown;
};

export type AdminSchemeSyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  sourcesChecked: number;
  candidatesFound: number;
  portalsChecked: number;
  seededCount: number;
  autoPublishedCount: number;
  pushesSentCount: number;
  errors: string[];
};

export type AdminSchemeQueuePayload = {
  publishedCount: number;
  seedCount: number;
  pendingCount: number;
  candidates: AdminSchemeCandidate[];
  recentRuns: AdminSchemeSyncRun[];
  tableReady: boolean;
};

export const getAdminSchemeQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminSchemeQueuePayload> => {
    await assertSchemeAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asUntypedDb(supabaseAdmin);

    const [schemesCountRes, candidatesRes, runsRes] = await Promise.all([
      db
        .from("farmer_schemes")
        .select("id", { count: "exact", head: true })
        .neq("status", "archived"),
      db
        .from("scheme_sync_candidates")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40),
      db
        .from("scheme_sync_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(8),
    ]);

    if (candidatesRes.error?.code === "42P01" || schemesCountRes.error?.code === "42P01") {
      return {
        publishedCount: 0,
        seedCount: ALL_SEED_SCHEMES.length,
        pendingCount: 0,
        candidates: [],
        recentRuns: [],
        tableReady: false,
      };
    }

    const candidates: AdminSchemeCandidate[] = (
      (candidatesRes.data ?? []) as SyncCandidateDbRow[]
    ).map((row) => ({
      id: String(row.id),
      sourceType: row.source_type as AdminSchemeCandidate["sourceType"],
      canonicalKey: String(row.canonical_key),
      rawTitle: String(row.raw_title),
      rawUrl: String(row.raw_url),
      rawSummary: String(row.raw_summary ?? ""),
      detectedState: String(row.detected_state ?? "IN"),
      draftJson: row.draft_json && typeof row.draft_json === "object" ? row.draft_json : {},
      reviewStatus: row.review_status as AdminSchemeCandidate["reviewStatus"],
      reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
      createdAt: String(row.created_at),
    }));

    const recentRuns: AdminSchemeSyncRun[] = ((runsRes.data ?? []) as SyncRunDbRow[]).map(
      (row) => ({
        id: String(row.id),
        startedAt: String(row.started_at),
        finishedAt: row.finished_at ? String(row.finished_at) : null,
        sourcesChecked: Number(row.sources_checked ?? 0),
        candidatesFound: Number(row.candidates_found ?? 0),
        portalsChecked: Number(row.portals_checked ?? 0),
        seededCount: Number(row.seeded_count ?? 0),
        autoPublishedCount: Number(row.auto_published_count ?? 0),
        pushesSentCount: Number(row.pushes_sent_count ?? 0),
        errors: Array.isArray(row.errors_json) ? row.errors_json.map(String) : [],
      }),
    );

    return {
      publishedCount: schemesCountRes.count ?? 0,
      seedCount: ALL_SEED_SCHEMES.length,
      pendingCount: candidates.filter((c) => c.reviewStatus === "pending").length,
      candidates,
      recentRuns,
      tableReady: true,
    };
  });

export const triggerAdminSchemeSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSchemeAdmin(context.supabase, context.userId);
    const { runFarmerSchemesSync } = await import("@/lib/schemes-sync.server");
    return runFarmerSchemesSync();
  });

export const seedFarmerSchemesToDb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSchemeAdmin(context.supabase, context.userId);
    const { seedSchemesCatalogToDatabase } = await import("@/lib/schemes-sync.server");
    return seedSchemesCatalogToDatabase();
  });

const approveCandidateSchema = z.object({
  candidateId: z.string().uuid(),
  slug: z.string().min(2).max(96),
  level: z.enum(["central", "state"]),
  stateCode: z.string().min(2).max(4).default("IN"),
  category: z.enum([
    "cash",
    "insurance",
    "loans",
    "irrigation",
    "machinery",
    "solar",
    "organic",
    "livestock",
    "storage",
    "market",
  ]),
  titleEn: z.string().min(3).max(160),
  titleMr: z.string().min(1).max(160).optional(),
  titleHi: z.string().min(1).max(160).optional(),
  benefitEn: z.string().min(3).max(200),
  benefitMr: z.string().min(1).max(200).optional(),
  benefitHi: z.string().min(1).max(200).optional(),
  summaryEn: z.string().min(3).max(800),
  summaryMr: z.string().min(1).max(800).optional(),
  summaryHi: z.string().min(1).max(800).optional(),
  portalUrl: z.string().url(),
  sendPush: z.boolean().default(true),
});

export const approveSchemeCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(approveCandidateSchema)
  .handler(async ({ context, data }) => {
    await assertSchemeAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asUntypedDb(supabaseAdmin);
    const { computeSchemeContentHash, sendDedupedSchemePushNotification } = await import(
      "@/lib/schemes-sync.server"
    );

    const { data: candidate, error: candError } = await db
      .from("scheme_sync_candidates")
      .select("*")
      .eq("id", data.candidateId)
      .single();

    if (candError || !candidate) {
      throw new Error("Scheme candidate not found.");
    }

    const cleanSlug = data.slug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const nowIso = new Date().toISOString();
    const titleMr = data.titleMr?.trim() || data.titleEn;
    const titleHi = data.titleHi?.trim() || data.titleEn;
    const benefitMr = data.benefitMr?.trim() || data.benefitEn;
    const benefitHi = data.benefitHi?.trim() || data.benefitEn;
    const summaryMr = data.summaryMr?.trim() || data.summaryEn;
    const summaryHi = data.summaryHi?.trim() || data.summaryEn;

    const { data: published, error: pubError } = await db
      .from("farmer_schemes")
      .upsert(
        {
          slug: cleanSlug,
          level: data.level,
          state_code: data.level === "central" ? "IN" : data.stateCode.toUpperCase(),
          category: data.category as SchemeCategoryId,
          status: "new",
          title_en: data.titleEn,
          title_mr: titleMr,
          title_hi: titleHi,
          short_title_en: data.titleEn.slice(0, 64),
          short_title_mr: titleMr.slice(0, 64),
          short_title_hi: titleHi.slice(0, 64),
          benefit_headline_en: data.benefitEn,
          benefit_headline_mr: benefitMr,
          benefit_headline_hi: benefitHi,
          summary_en: data.summaryEn,
          summary_mr: summaryMr,
          summary_hi: summaryHi,
          who_eligible_en: ["Check official portal guidelines for full eligibility"],
          who_eligible_mr: ["पूर्ण पात्रतेसाठी अधिकृत पोर्टल तपासा"],
          who_eligible_hi: ["पूरी पात्रता के लिए आधिकारिक पोर्टल जाँचें"],
          who_excluded_en: [],
          who_excluded_mr: [],
          who_excluded_hi: [],
          documents_json: [
            { id: "aadhaar", label: { en: "Aadhaar card", mr: "आधार कार्ड", hi: "आधार कार्ड" } },
            { id: "land", label: { en: "Land record (7/12 / Khatauni)", mr: "7/12 उतारा", hi: "ज़मीन का कागज़ (खतौनी)" } },
            { id: "bank", label: { en: "Aadhaar-linked bank passbook", mr: "आधार-लिंक बँक पासबुक", hi: "आधार-लिंक बैंक पासबुक" } },
          ],
          apply_steps_en: [
            `Open the official announcement/portal: ${data.portalUrl}`,
            "Check district availability and submit with Aadhaar and bank details.",
          ],
          apply_steps_mr: [
            `अधिकृत पोर्टल उघडा: ${data.portalUrl}`,
            "तुमच्या जिल्ह्यासाठी अर्ज सुरू असल्याची खात्री करून आधार व बँक तपशिलासह अर्ज करा.",
          ],
          apply_steps_hi: [
            `आधिकारिक पोर्टल खोलें: ${data.portalUrl}`,
            "अपने ज़िले में उपलब्धता जाँचकर आधार व बैंक विवरण के साथ आवेदन करें।",
          ],
          faqs_json: [],
          deadline_text_en: "Check official portal",
          deadline_text_mr: "अधिकृत पोर्टलवर तपासा",
          deadline_text_hi: "आधिकारिक पोर्टल पर जाँचें",
          apply_mode_en: "Official Portal / CSC",
          apply_mode_mr: "अधिकृत पोर्टल / CSC",
          apply_mode_hi: "आधिकारिक पोर्टल / CSC",
          portal_url: data.portalUrl,
          source_name: String(candidate.source_type === "pib_rss" ? "PIB (GoI)" : candidate.source_type),
          source_url: String(candidate.raw_url),
          content_hash: computeSchemeContentHash({
            slug: cleanSlug,
            benefit: data.benefitEn,
            summary: data.summaryEn,
            portal: data.portalUrl,
          }),
          verified_at: nowIso,
          published_at: nowIso,
        },
        { onConflict: "slug" },
      )
      .select("id,slug")
      .single();

    if (pubError || !published) {
      throw new Error(pubError?.message || "Failed to publish scheme.");
    }

    await db
      .from("scheme_sync_candidates")
      .update({
        review_status: "approved",
        reviewed_by: context.userId,
        reviewed_at: nowIso,
        published_scheme_id: published.id,
      })
      .eq("id", data.candidateId);

    let pushResult: {
      sent: boolean;
      skippedDuplicate: boolean;
      accepted: number;
      eligibleDevices: number;
      error?: string;
    } | null = null;

    if (data.sendPush) {
      pushResult = await sendDedupedSchemePushNotification({
        schemeId: String(published.id),
        slug: String(published.slug),
        title: `New Scheme: ${data.titleEn.slice(0, 75)}`,
        body: data.benefitEn,
        localizedTitle: {
          en: `New Scheme: ${data.titleEn.slice(0, 75)}`,
          mr: `नवीन योजना: ${titleMr.slice(0, 75)}`,
          hi: `नई योजना: ${titleHi.slice(0, 75)}`,
        },
        localizedBody: {
          en: data.benefitEn,
          mr: benefitMr,
          hi: benefitHi,
        },
        level: data.level,
        stateCode: data.level === "central" ? "IN" : data.stateCode.toUpperCase(),
        eventType: "new_scheme",
      });
    }

    return {
      ok: true,
      schemeId: String(published.id),
      slug: String(published.slug),
      pushResult,
    };
  });

export const dismissSchemeCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ candidateId: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    await assertSchemeAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asUntypedDb(supabaseAdmin);
    const { error } = await db
      .from("scheme_sync_candidates")
      .update({
        review_status: "rejected",
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", data.candidateId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
