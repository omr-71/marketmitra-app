/**
 * Hands-off daily All-India market price sync orchestrator.
 *
 * Uses the centralized AGMARKNET provider helpers in `market-providers.server.ts`
 * (never duplicating API calls or credentials):
 * 1. Full paginated sweep of AGMARKNET Daily across all Indian states & commodities (`limit=1000`).
 * 2. Targeted backfill for any of the 18 catalog crops with sparse coverage (< 5 active rows)
 *    using the rolling 14-day All-India commodity fetcher.
 * 3. Deduplicates keeping newest `arrival_date` per canonical `(state, district, market, crop, variety)`
 *    and batch-upserts into `public.market_prices` (never overwriting newer prices with older dates).
 * 4. Optionally logs run telemetry into `public.market_sync_runs` (silently skipped if table not yet migrated).
 */

import { crops } from "./crops";
import { cropForCommodity } from "./market-commodity";
import {
  fetchAgmarknetAllIndiaCommodity,
  fetchAgmarknetAllIndiaSnapshot,
  persistMarketRecords,
  type PriceRecord,
} from "./market-providers.server";
import {
  canonicalDistrictToken,
  canonicalStateToken,
  normalizeCommodityName,
  normalizeMarketName,
  normalizeVarietyName,
} from "./market-adapters/normalize.server";

export type MarketSyncResult = {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  fetchedRows: number;
  persistedRows: number;
  distinctMarkets: number;
  statesCovered: number;
  cropsCovered: number;
  latestArrivalDate: string | null;
  durationMs: number;
  errors: string[];
};

let activeSyncPromise: Promise<MarketSyncResult> | null = null;
let lastSyncCompletedAtMs = 0;
const MIN_SYNC_COOLDOWN_MS = 5 * 60_000;

export async function syncAllIndiaMarketPrices(options?: {
  timeBudgetMs?: number;
  force?: boolean;
}): Promise<MarketSyncResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  if (!options?.force && Date.now() - lastSyncCompletedAtMs < MIN_SYNC_COOLDOWN_MS) {
    return {
      ok: true,
      skipped: true,
      reason: "cooldown",
      fetchedRows: 0,
      persistedRows: 0,
      distinctMarkets: 0,
      statesCovered: 0,
      cropsCovered: 0,
      latestArrivalDate: null,
      durationMs: 0,
      errors: [],
    };
  }

  activeSyncPromise = runSync(options?.timeBudgetMs ?? 25_000).finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

async function recordSyncRunStart(): Promise<string | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin.from("market_sync_runs" as never) as unknown as {
      insert: (v: Record<string, unknown>) => {
        select: (cols: string) => {
          single: () => Promise<{ data: { id?: string } | null; error: unknown }>;
        };
      };
    })
      .insert({ started_at: new Date().toISOString(), status: "running" })
      .select("id")
      .single();
    if (error || !data?.id) return null;
    return data.id;
  } catch {
    return null;
  }
}

async function recordSyncRunFinish(runId: string | null, result: MarketSyncResult): Promise<void> {
  if (!runId) return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin.from("market_sync_runs" as never) as unknown as {
      update: (v: Record<string, unknown>) => {
        eq: (col: string, val: string) => Promise<unknown>;
      };
    })
      .update({
        completed_at: new Date().toISOString(),
        status: result.ok ? "completed" : "failed",
        fetched_rows: result.fetchedRows,
        persisted_rows: result.persistedRows,
        distinct_markets: result.distinctMarkets,
        states_covered: result.statesCovered,
        crops_covered: result.cropsCovered,
        latest_arrival_date: result.latestArrivalDate,
        duration_ms: result.durationMs,
        errors: result.errors,
      })
      .eq("id", runId);
  } catch {
    // Non-fatal: telemetry table is optional
  }
}

async function runSync(timeBudgetMs: number): Promise<MarketSyncResult> {
  const startedAt = Date.now();
  const deadlineAtMs = startedAt + Math.max(8_000, timeBudgetMs);
  const errors: string[] = [];
  const collected: PriceRecord[] = [];
  let fetchedRows = 0;

  const runId = await recordSyncRunStart();

  // 1. Full paginated All-India AGMARKNET Daily snapshot (`limit=1000`, all pages)
  try {
    const snapshotDeadline = Math.min(deadlineAtMs - 3_000, startedAt + Math.floor(timeBudgetMs * 0.65));
    const snapshot = await fetchAgmarknetAllIndiaSnapshot({
      deadlineAtMs: snapshotDeadline,
      maxRecords: 25_000,
    });
    fetchedRows += snapshot.rawRows;
    collected.push(...snapshot.records);
  } catch (error) {
    errors.push(`daily_snapshot: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 2. Count how many records each of the 18 catalog crops got; backfill sparse crops (< 5 rows)
  const countsByCropId = new Map<string, number>();
  for (const r of collected) {
    const match = cropForCommodity(r.commodity);
    if (match) {
      countsByCropId.set(match.id, (countsByCropId.get(match.id) ?? 0) + 1);
    }
  }

  const sparseCrops = crops.filter((crop) => (countsByCropId.get(crop.id) ?? 0) < 5);
  const BACKFILL_CONCURRENCY = 2;
  for (let i = 0; i < sparseCrops.length; i += BACKFILL_CONCURRENCY) {
    if (deadlineAtMs - Date.now() < 2_500) break;
    const batch = sparseCrops.slice(i, i + BACKFILL_CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map((crop) =>
        fetchAgmarknetAllIndiaCommodity(crop.commodity, {
          deadlineAtMs: Math.min(deadlineAtMs - 1_500, Date.now() + 4_500),
          lookbackDays: 14,
          maxRecords: 1_000,
        }),
      ),
    );
    for (let idx = 0; idx < settled.length; idx += 1) {
      const outcome = settled[idx]!;
      const crop = batch[idx]!;
      if (outcome.status === "fulfilled") {
        fetchedRows += outcome.value.records.length;
        collected.push(...outcome.value.records);
      } else {
        errors.push(
          `backfill_${crop.id}: ${outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)}`,
        );
      }
    }
  }

  // 3. Keep only the freshest verified record per `(state, district, market, crop, variety)`
  const latestByKey = new Map<string, PriceRecord>();
  for (const r of collected) {
    const key = [
      canonicalStateToken(r.state),
      canonicalDistrictToken(r.district),
      normalizeMarketName(r.market),
      normalizeCommodityName(r.commodity),
      normalizeVarietyName(r.variety),
    ].join("|");
    const prev = latestByKey.get(key);
    if (!prev || r.date > prev.date || (r.date === prev.date && (r.arrival ?? -1) > (prev.arrival ?? -1))) {
      latestByKey.set(key, r);
    }
  }

  const toPersist = [...latestByKey.values()];
  const persistedRows = toPersist.length > 0 ? await persistMarketRecords(toPersist) : 0;

  const statesSet = new Set<string>();
  const marketsSet = new Set<string>();
  const cropsSet = new Set<string>();
  let latestArrivalDate: string | null = null;

  for (const r of toPersist) {
    statesSet.add(canonicalStateToken(r.state));
    marketsSet.add(`${canonicalStateToken(r.state)}|${canonicalDistrictToken(r.district)}|${normalizeMarketName(r.market)}`);
    const c = cropForCommodity(r.commodity);
    if (c) cropsSet.add(c.id);
    if (!latestArrivalDate || r.date > latestArrivalDate) {
      latestArrivalDate = r.date;
    }
  }

  const result: MarketSyncResult = {
    ok: persistedRows > 0 || errors.length === 0,
    fetchedRows,
    persistedRows,
    distinctMarkets: marketsSet.size,
    statesCovered: statesSet.size,
    cropsCovered: cropsSet.size,
    latestArrivalDate,
    durationMs: Date.now() - startedAt,
    errors,
  };

  if (result.ok) {
    lastSyncCompletedAtMs = Date.now();
  }

  await recordSyncRunFinish(runId, result);
  return result;
}
