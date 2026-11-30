import {
  VIONLY_OFFICIAL_ORIGIN,
  crawlViOnlyWebsite,
  type CrawlOptions,
  type ViOnlyDiscoveredPage,
  type ViOnlyDiscoveredProduct,
  type ViOnlyKnowledgeSnapshot,
} from "./vionly-knowledge-crawler.server.ts";

const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FAILURE_RETRY_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

export type CompanyKnowledgeSyncResult = {
  ok: boolean;
  changed: boolean;
  sourceOrigin: string;
  syncedAt: string;
  pagesCount: number;
  productsCount: number;
  addedProducts: string[];
  removedProducts: string[];
  updatedRoutes: string[];
  persistedToDatabase: boolean;
  warnings: string[];
  error?: string | undefined;
  snapshot?: ViOnlyKnowledgeSnapshot | undefined;
};

export type CompanyKnowledgeLookupResult =
  | {
      available: true;
      verifiedLive: boolean;
      usingCachedSnapshot: boolean;
      lastSyncedAt: string;
      lastSuccessfulSyncAt: string;
      warning?: string;
      snapshot: ViOnlyKnowledgeSnapshot;
    }
  | {
      available: false;
      verifiedLive: false;
      usingCachedSnapshot: false;
      lastAttemptedAt: string;
      error: string;
    };

export type CompanyKnowledgeQueryTopic =
  | "overview"
  | "products"
  | "product_detail"
  | "technology"
  | "mission_vision"
  | "founder"
  | "contact"
  | "comparison"
  | "website";

export type CompanyKnowledgeQueryInput = {
  topic?: CompanyKnowledgeQueryTopic | undefined;
  productName?: string | null | undefined;
  query?: string | null | undefined;
  forceRefresh?: boolean | undefined;
};

type CachedKnowledgeState = {
  snapshot: ViOnlyKnowledgeSnapshot | null;
  lastSyncedAtMs: number;
  lastSuccessfulSyncAt: string | null;
  lastFailureAtMs: number;
  lastError: string | null;
};

const state: CachedKnowledgeState = {
  snapshot: null,
  lastSyncedAtMs: 0,
  lastSuccessfulSyncAt: null,
  lastFailureAtMs: 0,
  lastError: null,
};

let inFlightSync: Promise<CompanyKnowledgeSyncResult> | null = null;

export function resetCompanyKnowledgeCacheForTests(): void {
  state.snapshot = null;
  state.lastSyncedAtMs = 0;
  state.lastSuccessfulSyncAt = null;
  state.lastFailureAtMs = 0;
  state.lastError = null;
  inFlightSync = null;
}

async function getSupabaseAdminSafe(): Promise<{
  from: (table: string) => any;
} | null> {
  if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) return null;
  try {
    const mod = await import("../integrations/supabase/client.server.ts");
    return mod.supabaseAdmin as unknown as { from: (table: string) => any };
  } catch {
    return null;
  }
}

async function loadSnapshotFromSupabase(origin: string): Promise<{
  snapshot: ViOnlyKnowledgeSnapshot;
  lastSuccessfulSyncAt: string;
} | null> {
  const admin = await getSupabaseAdminSafe();
  if (!admin) return null;

  try {
    const { data, error } = await admin
      .from("company_knowledge_snapshots")
      .select("snapshot,last_successful_sync_at,last_synced_at")
      .eq("source_origin", origin)
      .maybeSingle();

    if (error || !data?.snapshot) return null;
    const snapshot = data.snapshot as ViOnlyKnowledgeSnapshot;
    if (!snapshot || typeof snapshot !== "object" || !Array.isArray(snapshot.products)) {
      return null;
    }
    const lastSuccessfulSyncAt =
      (typeof data.last_successful_sync_at === "string" && data.last_successful_sync_at) ||
      (typeof data.last_synced_at === "string" && data.last_synced_at) ||
      snapshot.syncedAt;

    return { snapshot, lastSuccessfulSyncAt };
  } catch {
    return null;
  }
}

async function persistSnapshotToSupabase(
  snapshot: ViOnlyKnowledgeSnapshot,
  pages: ViOnlyDiscoveredPage[],
): Promise<boolean> {
  const admin = await getSupabaseAdminSafe();
  if (!admin) return false;

  try {
    const now = snapshot.syncedAt;
    const { data: existingPages } = await admin
      .from("company_knowledge_pages")
      .select("source_url,content_hash,last_changed_at")
      .eq("source_origin", snapshot.sourceOrigin);

    const existingHashByUrl = new Map<string, { hash: string; lastChangedAt: string }>();
    if (Array.isArray(existingPages)) {
      for (const row of existingPages) {
        if (typeof row.source_url === "string" && typeof row.content_hash === "string") {
          existingHashByUrl.set(row.source_url, {
            hash: row.content_hash,
            lastChangedAt:
              typeof row.last_changed_at === "string" ? row.last_changed_at : now,
          });
        }
      }
    }

    const pageRows = pages.map((page) => {
      const prev = existingHashByUrl.get(page.sourceUrl);
      const changed = !prev || prev.hash !== page.contentHash;
      return {
        source_origin: snapshot.sourceOrigin,
        source_url: page.sourceUrl,
        route_path: page.routePath,
        page_type: page.pageType,
        title: page.title,
        description: page.description,
        extracted_text: page.extractedText,
        structured_data: page.structuredData,
        image_urls: page.imageUrls,
        links: page.links,
        content_hash: page.contentHash,
        http_status: page.httpStatus,
        last_fetched_at: page.lastFetchedAt,
        last_changed_at: changed ? now : prev.lastChangedAt,
        updated_at: now,
      };
    });

    if (pageRows.length > 0) {
      const { error: pagesError } = await admin
        .from("company_knowledge_pages")
        .upsert(pageRows, { onConflict: "source_url" });
      if (pagesError) return false;
    }

    const { error: snapshotError } = await admin
      .from("company_knowledge_snapshots")
      .upsert(
        {
          source_origin: snapshot.sourceOrigin,
          snapshot,
          content_hash: snapshot.contentHash,
          sync_status: "synced",
          last_synced_at: now,
          last_successful_sync_at: now,
          last_error: null,
          updated_at: now,
        },
        { onConflict: "source_origin" },
      );

    return !snapshotError;
  } catch {
    return false;
  }
}

async function recordSyncFailureInSupabase(origin: string, errorMessage: string): Promise<void> {
  const admin = await getSupabaseAdminSafe();
  if (!admin) return;

  try {
    await admin
      .from("company_knowledge_snapshots")
      .update({
        sync_status: "degraded",
        last_error: errorMessage.slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq("source_origin", origin);
  } catch {
    // Non-fatal if table is not migrated yet
  }
}

/**
 * Synchronizes knowledge from the official viONLY AI website, detecting newly
 * published products and updated pages, deduplicating unchanged content, and
 * persisting to Supabase when available.
 */
export async function syncCompanyKnowledge(
  options: CrawlOptions & { force?: boolean; skipDatabase?: boolean } = {},
): Promise<CompanyKnowledgeSyncResult> {
  if (inFlightSync && !options.fetcher) {
    return inFlightSync;
  }

  const origin = new URL(options.origin ?? VIONLY_OFFICIAL_ORIGIN).origin;

  const run = async (): Promise<CompanyKnowledgeSyncResult> => {
    const previousSnapshot =
      state.snapshot ??
      (!options.skipDatabase ? (await loadSnapshotFromSupabase(origin))?.snapshot ?? null : null);

    const crawlResult = await crawlViOnlyWebsite(options);
    if (!crawlResult.ok) {
      state.lastFailureAtMs = Date.now();
      state.lastError = crawlResult.error;
      if (!options.skipDatabase) {
        await recordSyncFailureInSupabase(origin, crawlResult.error);
      }
      return {
        ok: false,
        changed: false,
        sourceOrigin: origin,
        syncedAt: crawlResult.fetchedAt,
        pagesCount: 0,
        productsCount: previousSnapshot?.products.length ?? 0,
        addedProducts: [],
        removedProducts: [],
        updatedRoutes: [],
        persistedToDatabase: false,
        warnings: crawlResult.warnings,
        error: crawlResult.error,
        snapshot: previousSnapshot ?? undefined,
      };
    }

    const { snapshot, pages, warnings } = crawlResult;
    const prevSlugs = new Set((previousSnapshot?.products ?? []).map((p) => p.slug));
    const nextSlugs = new Set(snapshot.products.map((p) => p.slug));
    const addedProducts = snapshot.products
      .filter((p) => !prevSlugs.has(p.slug))
      .map((p) => p.name);
    const removedProducts = (previousSnapshot?.products ?? [])
      .filter((p) => !nextSlugs.has(p.slug))
      .map((p) => p.name);

    const changed = !previousSnapshot || previousSnapshot.contentHash !== snapshot.contentHash;
    const prevRouteSet = new Set((previousSnapshot?.routes ?? []).map((r) => `${r.path}:${r.title}:${r.description}`));
    const updatedRoutes = snapshot.routes
      .filter((r) => !prevRouteSet.has(`${r.path}:${r.title}:${r.description}`))
      .map((r) => r.path);

    let persistedToDatabase = false;
    if (!options.skipDatabase && (changed || options.force)) {
      persistedToDatabase = await persistSnapshotToSupabase(snapshot, pages);
    }

    state.snapshot = snapshot;
    state.lastSyncedAtMs = Date.now();
    state.lastSuccessfulSyncAt = snapshot.syncedAt;
    state.lastError = null;

    return {
      ok: true,
      changed,
      sourceOrigin: origin,
      syncedAt: snapshot.syncedAt,
      pagesCount: pages.length,
      productsCount: snapshot.products.length,
      addedProducts,
      removedProducts,
      updatedRoutes,
      persistedToDatabase,
      warnings,
      snapshot,
    };
  };

  if (options.fetcher) {
    return run();
  }

  inFlightSync = run().finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

/**
 * Returns the latest synchronized viONLY AI knowledge snapshot.
 * - Uses in-memory cache within TTL (does NOT crawl on every chat message).
 * - Loads persisted snapshot from Supabase on cold server start.
 * - Refreshes automatically when stale or when `forceRefresh` is requested.
 * - Gracefully handles website unavailability without inventing facts.
 */
export async function getCompanyKnowledge(
  options: CrawlOptions & {
    forceRefresh?: boolean;
    ttlMs?: number;
    skipDatabase?: boolean;
  } = {},
): Promise<CompanyKnowledgeLookupResult> {
  const origin = new URL(options.origin ?? VIONLY_OFFICIAL_ORIGIN).origin;
  const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  const now = Date.now();

  // 1. Hydrate from Supabase on cold start if in-memory cache is empty
  if (!state.snapshot && !options.skipDatabase) {
    const persisted = await loadSnapshotFromSupabase(origin);
    if (persisted) {
      state.snapshot = persisted.snapshot;
      state.lastSuccessfulSyncAt = persisted.lastSuccessfulSyncAt;
      const parsedMs = Date.parse(persisted.lastSuccessfulSyncAt);
      state.lastSyncedAtMs = Number.isFinite(parsedMs) ? parsedMs : 0;
    }
  }

  const isFresh =
    Boolean(state.snapshot) &&
    state.lastSyncedAtMs > 0 &&
    now - state.lastSyncedAtMs < ttlMs;

  if (isFresh && !options.forceRefresh && state.snapshot) {
    return {
      available: true,
      verifiedLive: true,
      usingCachedSnapshot: true,
      lastSyncedAt: state.snapshot.syncedAt,
      lastSuccessfulSyncAt: state.lastSuccessfulSyncAt ?? state.snapshot.syncedAt,
      snapshot: state.snapshot,
    };
  }

  // Avoid hammering a down website on every single request if a recent failure just happened
  const inFailureCooldown =
    !options.forceRefresh &&
    state.lastFailureAtMs > 0 &&
    now - state.lastFailureAtMs < FAILURE_RETRY_COOLDOWN_MS;

  if (inFailureCooldown) {
    if (state.snapshot) {
      return {
        available: true,
        verifiedLive: false,
        usingCachedSnapshot: true,
        lastSyncedAt: state.snapshot.syncedAt,
        lastSuccessfulSyncAt: state.lastSuccessfulSyncAt ?? state.snapshot.syncedAt,
        warning:
          "The official viONLY AI website could not be reached for a fresh check right now; showing the most recent previously synchronized information.",
        snapshot: state.snapshot,
      };
    }
    return {
      available: false,
      verifiedLive: false,
      usingCachedSnapshot: false,
      lastAttemptedAt: new Date(state.lastFailureAtMs).toISOString(),
      error:
        state.lastError ??
        "The official viONLY AI website could not be reached right now to verify company details.",
    };
  }

  // 2. Synchronize from the official website
  const syncResult = await syncCompanyKnowledge({
    ...options,
    force: Boolean(options.forceRefresh),
  });

  if (syncResult.ok && syncResult.snapshot) {
    return {
      available: true,
      verifiedLive: true,
      usingCachedSnapshot: false,
      lastSyncedAt: syncResult.syncedAt,
      lastSuccessfulSyncAt: syncResult.syncedAt,
      snapshot: syncResult.snapshot,
    };
  }

  // 3. Website unreachable — return cached snapshot with clear warning if we have one,
  //    or an explicit unavailable result if we do not.
  if (state.snapshot) {
    return {
      available: true,
      verifiedLive: false,
      usingCachedSnapshot: true,
      lastSyncedAt: state.snapshot.syncedAt,
      lastSuccessfulSyncAt: state.lastSuccessfulSyncAt ?? state.snapshot.syncedAt,
      warning:
        "The official viONLY AI website could not be reached for a fresh verification right now; this information comes from the last successful synchronization.",
      snapshot: state.snapshot,
    };
  }

  return {
    available: false,
    verifiedLive: false,
    usingCachedSnapshot: false,
    lastAttemptedAt: syncResult.syncedAt,
    error:
      syncResult.error ??
      "The official viONLY AI website could not be accessed right now, so this information could not be verified.",
  };
}

function findMatchingProduct(
  products: ViOnlyDiscoveredProduct[],
  productName?: string | null,
  query?: string | null,
): ViOnlyDiscoveredProduct | undefined {
  const needle = (productName || query || "").trim().toLowerCase();
  if (!needle) return undefined;
  return products.find(
    (p) =>
      needle.includes(p.slug.toLowerCase()) ||
      needle.includes(p.name.toLowerCase()) ||
      p.name.toLowerCase().includes(needle),
  );
}

/**
 * Structured retrieval helper used by Mitra AI's `get_vionly_company_knowledge` tool.
 * Returns verified, source-attributed company & product ecosystem knowledge.
 */
export async function queryCompanyKnowledge(
  input: CompanyKnowledgeQueryInput = {},
  options: CrawlOptions & { skipDatabase?: boolean; ttlMs?: number } = {},
) {
  const lookup = await getCompanyKnowledge({
    ...options,
    forceRefresh: Boolean(input.forceRefresh),
  });

  if (!lookup.available) {
    return {
      verified: false,
      status: "unavailable" as const,
      officialWebsite: VIONLY_OFFICIAL_ORIGIN,
      lastAttemptedAt: lookup.lastAttemptedAt,
      error: lookup.error,
      guidance:
        "The official viONLY AI website could not be reached right now. Clearly inform the user that live verification from https://vionly-ai.web.app is temporarily unavailable, share only verified core identity facts if directly relevant, and NEVER invent products, features, or unverified company claims.",
    };
  }

  const { snapshot } = lookup;
  const matchedProduct = findMatchingProduct(snapshot.products, input.productName, input.query);

  return {
    verified: true,
    verifiedLive: lookup.verifiedLive,
    usingCachedSnapshot: lookup.usingCachedSnapshot,
    warning: lookup.warning,
    officialWebsite: snapshot.company.officialWebsite,
    lastSyncedAt: lookup.lastSyncedAt,
    lastSuccessfulSyncAt: lookup.lastSuccessfulSyncAt,
    company: {
      name: snapshot.company.name,
      officialWebsite: snapshot.company.officialWebsite,
      tagline: snapshot.company.tagline,
      positioning: snapshot.company.positioning,
      heroSupportingText: snapshot.company.heroSupportingText,
      mission: snapshot.company.mission,
      vision: snapshot.company.vision,
      founder: snapshot.company.founder,
      contactEmail: snapshot.company.contactEmail ?? null,
      focusAreas: snapshot.company.focusAreas,
      technologySummary: snapshot.company.technologySummary,
      technologyLayers: snapshot.company.technologyLayers,
      engineeringPrinciples: snapshot.company.engineeringPrinciples.slice(0, 12),
    },
    totalPublishedProducts: snapshot.products.length,
    products: snapshot.products.map((product) => ({
      slug: product.slug,
      name: product.name,
      category: product.category,
      roleLabel: product.roleLabel ?? null,
      purpose: product.purpose,
      shortDescription: product.shortDescription,
      problemSolved: product.problemSolved ?? null,
      howItWorks: product.howItWorks ?? null,
      audience: product.audience ?? null,
      features: product.features,
      problemPoints: product.problemPoints,
      clarityPoints: product.clarityPoints,
      aiCapabilities: product.aiCapabilities,
      technologies: product.technologies,
      officialWebsite: product.officialWebsite ?? null,
      companyProductPage: product.internalUrl,
      status: product.status ?? null,
      logoUrl: product.logoUrl ?? null,
      sourceUrls: product.sourceUrls,
    })),
    focusedProduct: matchedProduct ?? null,
    discoveredRoutes: snapshot.routes.map((r) => ({
      path: r.path,
      url: r.url,
      title: r.title,
      pageType: r.pageType,
    })),
    sourceUrls: snapshot.sourceUrls,
  };
}
