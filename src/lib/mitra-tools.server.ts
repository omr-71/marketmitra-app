/**
 * Live data readers for Mitra AI. These hit the same official sources the app
 * screens use — AGMARKNET (data.gov.in) for APMC market prices and Open-Meteo
 * for weather — so the assistant never invents numbers.
 */

import { locateMarket, locateMarketSync, lookupDistrictCoords } from "./market-geo";
import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  calculateMarketNet,
  normalizeRouteDistanceKm,
} from "./market-math";
import { normalizeIndianPlaceName } from "./place-normalize";
import { roadDistanceKm } from "./transport";

export type MitraMarketRow = {
  market: string;
  district: string;
  variety: string | null;
  modal: number;
  min: number;
  max: number;
  perKg: number;
  km: number | null;
  gross20q: number;
  fee20q: number;
  feePercent: number;
  fuel20q: number | null;
  net20q: number | null;
  date: string;
  /** "modal" = official modal/common rate; "top_fallback" = modal missing, using max/top rate. */
  rateBasis?: "modal" | "top_fallback";
  outlierWarning?: string | null;
  longHaulWarning?: string | null;
};

export type MitraTrend7d = {
  market: string;
  points: Array<{ date: string; modal: number }>;
  avg7d: number;
  deltaFromAvg: number;
  direction: "up" | "down" | "steady";
};

export type MitraMarketResult =
  | {
      ok: true;
      priceUnit: "INR per quintal (100 kg)";
      distanceOrigin: string | null;
      staleDays: number;
      needsWebFallback: boolean;
      summary: {
        commodity: string;
        state: string;
        district: string | null;
        totalMarkets: number;
        shownMarkets: number;
        avgModal: number;
        medianModal: number;
        minModal: number;
        maxModal: number;
        topMarket: string;
        topModal: number;
        bestNet20qMarket: string | null;
        bestNet20qInr: number | null;
        hasOutlier: boolean;
        hasModalFallback?: boolean;
      };
      rows: MitraMarketRow[];
      statewideRows?: MitraMarketRow[];
      excludedOutliers?: MitraMarketRow[];
      radiusKm?: number;
      scopeUsed?: "local" | "statewide";
      trend7d: MitraTrend7d | null;
      latestDate: string | null;
      source: string;
    }
  | {
      ok: false;
      error: string;
      needsWebFallback: true;
      code?: "timeout" | "no_data" | "provider_error";
    };

export type MitraSpraySlot = {
  label: string;
  hour: number;
  temp: number;
  rainChance: number;
  windKmh: number;
  status: "safe" | "caution" | "avoid";
};

export type MitraWeatherResult =
  | {
      ok: true;
      location: string;
      fallbackNote: string | null;
      current: {
        tempC: number | null;
        humidity: number | null;
        rainMm: number | null;
        rainChance: number | null;
        windKmh: number | null;
        gustKmh: number | null;
        weatherCode: number | null;
      };
      rainRisk24h: "low" | "moderate" | "high";
      rainSummary?: string;
      total24hRainMm?: number;
      bestSprayWindow: string | null;
      sprayTimeline: MitraSpraySlot[];
      days: Array<{
        date: string;
        maxTemp: number;
        minTemp: number;
        rainChance: number;
        rainMm: number;
        windMax: number;
      }>;
      source: string;
    }
  | {
      ok: false;
      error: string;
      code?: "timeout" | "missing_location" | "provider_error";
    };

const MARKET_TIMEOUT_MS = 4500;
const WEATHER_TIMEOUT_MS = 3500;
const TREND_TIMEOUT_MS = 650;
const MAX_MARKET_ROWS = 8;
const LOCAL_RADIUS_KM = 120;
const OUTLIER_HIGH_MULT = 1.75;
const OUTLIER_LOW_MULT = 0.45;

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`${label} timed out after ${ms}ms`);
          err.name = "TimeoutError";
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Normalizes APMC market names for clean display & deduplication:
 * strips redundant leading/trailing "APMC", collapses whitespace, normalizes spelling.
 */
export function canonicalMarketName(raw: string): string {
  const cleaned = normalizeIndianPlaceName(raw)
    .replace(/^apmc\s+/i, "")
    .replace(/\s+apmc$/i, "")
    .replace(/\s*\((?:apmc|mkt|market)\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || normalizeIndianPlaceName(raw) || raw.trim();
}

/**
 * Strips parenthetical variety suffix from a market name when computing its identity key
 * (e.g., "Nashik (Pol)" -> "nashik", "APMC Nashik" -> "nashik").
 */
function marketIdentityKey(marketName: string): string {
  return canonicalMarketName(marketName)
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/[^a-z0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Normalizes variety aliases & strips empty/dash placeholders so UI never shows blank chips.
 */
export function canonicalVarietyName(
  raw: string | null | undefined,
  marketRaw?: string,
): string | null {
  let candidate = (raw ?? "").trim();
  // Extract variety tucked inside market name like "Nashik (Pol)" if variety column is empty
  if ((!candidate || /^[-–—_./]+$/.test(candidate)) && marketRaw) {
    const paren = /\(([^)]{1,24})\)/.exec(marketRaw);
    if (paren?.[1] && !/^(apmc|mkt|market)$/i.test(paren[1].trim())) {
      candidate = paren[1].trim();
    }
  }
  const cleaned = candidate.replace(/\s+/g, " ").trim();
  if (
    !cleaned ||
    /^[-–—_./]+$/.test(cleaned) ||
    /^(other|others|none|n\/?a|null|unknown|general|faq|all)$/i.test(cleaned)
  ) {
    return null;
  }
  const lower = cleaned.toLowerCase();
  if (lower === "pol" || lower === "pole" || lower === "pune pol") return "Pole";
  if (lower === "red" || lower === "lal" || lower === "laal") return "Red";
  if (lower === "unhal" || lower === "unhali" || lower === "summer") return "Unhal";
  if (lower === "local" || lower === "deshi" || lower === "desi") return "Local";
  if (lower === "hybrid" || lower === "hyb") return "Hybrid";
  return cleaned;
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 10) / 10;
}

function daysSinceIsoDate(dateStr: string | null): number {
  if (!dateStr) return 99;
  const parsed = Date.parse(`${dateStr.slice(0, 10)}T00:00:00+05:30`);
  if (!Number.isFinite(parsed)) return 0;
  const diffMs = Date.now() - parsed;
  return Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));
}

function buildTrendFromRecords(
  marketName: string,
  records: Array<{ market: string; date: string; modalPrice: number }>,
): MitraTrend7d | null {
  const targetKey = marketIdentityKey(marketName);
  const byDate = new Map<string, number[]>();
  for (const r of records) {
    if (marketIdentityKey(r.market) !== targetKey) continue;
    const d = r.date.slice(0, 10);
    if (!d || !Number.isFinite(r.modalPrice) || r.modalPrice <= 0) continue;
    const arr = byDate.get(d) ?? [];
    arr.push(r.modalPrice);
    byDate.set(d, arr);
  }
  const points = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-7)
    .map(([date, vals]) => ({
      date,
      modal: Math.round(vals.reduce((s, n) => s + n, 0) / vals.length),
    }));

  if (points.length < 3) return null;

  const avg7d = Math.round(points.reduce((s, p) => s + p.modal, 0) / points.length);
  const latest = points[points.length - 1]!.modal;
  const deltaFromAvg = latest - avg7d;
  const threshold = Math.max(30, Math.round(avg7d * 0.025));
  const direction: "up" | "down" | "steady" =
    deltaFromAvg >= threshold ? "up" : deltaFromAvg <= -threshold ? "down" : "steady";

  return {
    market: canonicalMarketName(marketName),
    points,
    avg7d,
    deltaFromAvg,
    direction,
  };
}

async function fetchTrend7dFromArchive(
  commodity: string,
  state: string,
  marketName: string,
): Promise<MitraTrend7d | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const baseMarket = canonicalMarketName(marketName)
      .replace(/\s*\([^)]*\)\s*/g, "")
      .trim();
    if (!baseMarket) return null;

    const queryPromise = supabaseAdmin
      .from("market_prices")
      .select("market,arrival_date,modal_price")
      .ilike("commodity", `%${commodity}%`)
      .ilike("state", `%${state}%`)
      .ilike("market", `%${baseMarket}%`)
      .gte("arrival_date", cutoff)
      .order("arrival_date", { ascending: true })
      .limit(35);

    const { data, error } = await withTimeout(queryPromise, TREND_TIMEOUT_MS, "7d history lookup");
    if (error || !data || data.length < 3) return null;

    const mapped = data
      .map((row) => ({
        market: String(row.market ?? baseMarket),
        date: String(row.arrival_date ?? ""),
        modalPrice: Number(row.modal_price ?? 0),
      }))
      .filter((r) => r.date && r.modalPrice > 0);

    return buildTrendFromRecords(baseMarket, mapped);
  } catch {
    return null;
  }
}

export function resolveMarketDistanceOrigin(input: {
  farmOriginLabel?: string | null;
  deviceOriginLabel?: string | null;
  requestedDistrict?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): { origin: { latitude: number; longitude: number } | null; label: string | null } {
  const farmLabel = normalizeIndianPlaceName(input.farmOriginLabel ?? "");
  const deviceLabel = normalizeIndianPlaceName(input.deviceOriginLabel ?? "");
  const reqDistrict = normalizeIndianPlaceName(input.requestedDistrict ?? "");

  const hasDeviceCoords =
    typeof input.latitude === "number" &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === "number" &&
    Number.isFinite(input.longitude);
  const deviceCoords = hasDeviceCoords
    ? { latitude: input.latitude as number, longitude: input.longitude as number }
    : null;

  const farmCoords = farmLabel ? lookupDistrictCoords(farmLabel, farmLabel) : null;
  const devicePlaceCoords = deviceLabel ? lookupDistrictCoords(deviceLabel, deviceLabel) : null;

  // 1. Farmer explicitly set My Farm (e.g. "Yeola"): prefer farm town coordinates whenever
  //    device GPS is missing or >25 km away (prevents Nashik GPS showing 91 km to Yeola APMC!).
  if (farmCoords) {
    if (deviceCoords && roadDistanceKm(deviceCoords, farmCoords) <= 25) {
      return { origin: deviceCoords, label: farmLabel };
    }
    return { origin: farmCoords, label: farmLabel };
  }

  // 2. Device GPS coordinates exist: verify they aren't stale/mismatched vs named place.
  if (deviceCoords) {
    if (devicePlaceCoords && roadDistanceKm(deviceCoords, devicePlaceCoords) > 35) {
      return { origin: devicePlaceCoords, label: deviceLabel };
    }
    const gpsDiffersFromRequested =
      Boolean(reqDistrict) &&
      Boolean(deviceLabel) &&
      marketIdentityKey(reqDistrict) !== marketIdentityKey(deviceLabel);
    const label = deviceLabel
      ? gpsDiffersFromRequested
        ? `${deviceLabel} (GPS)`
        : deviceLabel
      : reqDistrict || null;
    return { origin: deviceCoords, label };
  }

  // 3. Fallback to requested district/town centroid if known.
  if (reqDistrict) {
    const reqCoords = lookupDistrictCoords(reqDistrict, reqDistrict);
    if (reqCoords) return { origin: reqCoords, label: reqDistrict };
  }

  return { origin: null, label: null };
}

export async function readMandiPrices(input: {
  commodity: string;
  state: string;
  district?: string | null;
  scope?: "local" | "statewide";
  latitude?: number | null;
  longitude?: number | null;
  originLabel?: string | null;
  farmOriginLabel?: string | null;
  deviceOriginLabel?: string | null;
}): Promise<MitraMarketResult> {
  const normalizedDistrict = input.district ? normalizeIndianPlaceName(input.district) : null;
  const resolvedOrigin = resolveMarketDistanceOrigin({
    farmOriginLabel: input.farmOriginLabel ?? null,
    deviceOriginLabel: input.deviceOriginLabel ?? input.originLabel ?? null,
    requestedDistrict: normalizedDistrict,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
  });
  const origin = resolvedOrigin.origin;
  const distanceOrigin = resolvedOrigin.label;

  try {
    const { aggregateMarketPrices } = await import("./market-providers.server");
    const result = await withTimeout(
      aggregateMarketPrices({
        commodity: input.commodity,
        state: input.state,
        ...(normalizedDistrict ? { district: normalizedDistrict } : {}),
      }),
      MARKET_TIMEOUT_MS,
      "Market price lookup",
    );

    // Strictly reject synthetic benchmark/fallback records — only real validated APMC rows allowed.
    const realRecords = result.records.filter(
      (record) =>
        record.providerId !== "market_fallback" && record.providerId !== "market_benchmark",
    );

    if (realRecords.length === 0) {
      return {
        ok: false,
        needsWebFallback: true,
        code: "no_data",
        error: "No verified official APMC market records are available for this crop and region.",
      };
    }

    // Deduplicate aggressively by canonical market identity + canonical variety so
    // "APMC Nashik" (Pole) and "Nashik (Pol)" merge cleanly into ONE row.
    const byMarketVariety = new Map<
      string,
      {
        record: (typeof realRecords)[number];
        marketClean: string;
        varietyClean: string | null;
      }
    >();

    for (const record of realRecords) {
      const marketClean =
        canonicalMarketName(record.market)
          .replace(/\s*\([^)]*\)\s*/g, "")
          .trim() || canonicalMarketName(record.market);
      const varietyClean = canonicalVarietyName(record.variety, record.market);
      const mKey = marketIdentityKey(record.market);
      const vKey = (varietyClean ?? "").toLowerCase();
      const key = `${mKey}|${vKey}`;

      const existing = byMarketVariety.get(key);
      if (
        !existing ||
        record.date > existing.record.date ||
        (record.date === existing.record.date && record.modalPrice > existing.record.modalPrice)
      ) {
        byMarketVariety.set(key, { record, marketClean, varietyClean });
      }
    }

    // Second pass: if the same market has both a named variety (e.g., "Pole") and a blank variety
    // on the same date, keep only the named-variety row so we never emit duplicate Nashik cards.
    const byMarketOnly = new Map<
      string,
      {
        record: (typeof result.records)[number];
        marketClean: string;
        varietyClean: string | null;
      }
    >();
    for (const entry of byMarketVariety.values()) {
      const mKey = marketIdentityKey(entry.marketClean);
      const existing = byMarketOnly.get(mKey);
      if (!existing) {
        byMarketOnly.set(mKey, entry);
        continue;
      }
      const newerDate = entry.record.date > existing.record.date;
      const sameDate = entry.record.date === existing.record.date;
      const richerVariety = Boolean(entry.varietyClean) && !existing.varietyClean;
      const higherModal = entry.record.modalPrice > existing.record.modalPrice;
      if (
        newerDate ||
        (sameDate &&
          (richerVariety || (entry.varietyClean === existing.varietyClean && higherModal)))
      ) {
        byMarketOnly.set(mKey, entry);
      }
    }

    const enriched: MitraMarketRow[] = Array.from(byMarketOnly.values()).map(
      ({ record, marketClean, varietyClean }) => {
        const districtName = normalizeIndianPlaceName(record.district) || record.district;
        let km: number | null = null;
        let fuel20q: number | null = null;
        let net20q: number | null = null;

        const rawModal = Number(record.modalPrice);
        const rawMin = Number(record.minPrice);
        const rawMax = Number(record.maxPrice);
        const isTopFallback =
          (!Number.isFinite(rawModal) || rawModal <= 0) && Number.isFinite(rawMax) && rawMax > 0
            ? true
            : rawMin === 0 && rawMax > 0 && rawModal === rawMax;
        const effectiveRate = Number.isFinite(rawModal) && rawModal > 0 ? rawModal : rawMax;
        const gross20q = Math.round(effectiveRate * 20);
        const feePercent = DEFAULT_MARKET_FEE_PERCENT;
        const fee20q = Math.round((gross20q * feePercent) / 100);

        if (origin) {
          try {
            const coords = locateMarketSync(marketClean, districtName, record.state);
            if (coords) {
              const sameTown =
                distanceOrigin !== null &&
                distanceOrigin.length > 0 &&
                marketIdentityKey(marketClean) === marketIdentityKey(distanceOrigin);
              const rawKm = sameTown
                ? Math.max(1, Math.min(8, Math.round(roadDistanceKm(origin, coords))))
                : roadDistanceKm(origin, coords);
              km = normalizeRouteDistanceKm(rawKm);
              const calc = calculateMarketNet({
                modalPrice: effectiveRate,
                quintals: 20,
                distanceKm: km,
                fuelPricePerLitre: DEFAULT_DIESEL_PRICE_PER_LITRE,
                feePercent,
              });
              fuel20q = calc.transportCost;
              net20q = calc.netInHand;
            }
          } catch {
            km = null;
            fuel20q = null;
            net20q = null;
          }
        }

        const modalRounded = Math.round(effectiveRate);
        const perKg = Math.round((modalRounded / 100) * 10) / 10;

        return {
          market: marketClean,
          district: districtName,
          variety: varietyClean,
          modal: modalRounded,
          min: Math.round(rawMin),
          max: Math.round(rawMax),
          perKg,
          km,
          gross20q,
          fee20q,
          feePercent,
          fuel20q,
          net20q,
          date: record.date,
          rateBasis: isTopFallback ? "top_fallback" : "modal",
          outlierWarning: null,
          longHaulWarning:
            km !== null && km > 250
              ? `Long haul (${km} km) — shrinkage, waiting queue & halt/fuel risk often erase profit on small lots.`
              : null,
        };
      },
    );

    if (enriched.length === 0) {
      return {
        ok: false,
        needsWebFallback: true,
        code: "no_data",
        error: "No recent official APMC market records are available for this crop and region.",
      };
    }

    // Quarantine statistical outlier rows (> 1.75x or < 0.45x peer median when >= 3 markets exist)
    // so misreported crate/seed rates (e.g. ₹3,500/q vs ₹1,650/q belt) NEVER win #1.
    const excludedOutliers: MitraMarketRow[] = [];
    const cleanRows: MitraMarketRow[] = [];
    let hasOutlier = false;
    if (enriched.length >= 3) {
      for (let i = 0; i < enriched.length; i += 1) {
        const row = enriched[i]!;
        const peerModals = enriched.filter((_, idx) => idx !== i).map((r) => r.modal);
        const peerMedian = medianOf(peerModals);
        if (peerMedian >= 100 && row.modal > peerMedian * OUTLIER_HIGH_MULT) {
          row.outlierWarning = `Excluded — ${(row.modal / peerMedian).toFixed(1)}× above median ₹${Math.round(peerMedian)}/q (likely misreported unit/grade)`;
          excludedOutliers.push(row);
          hasOutlier = true;
        } else if (peerMedian >= 100 && row.modal < peerMedian * OUTLIER_LOW_MULT) {
          row.outlierWarning = `Excluded — ${(row.modal / peerMedian).toFixed(2)}× below median ₹${Math.round(peerMedian)}/q (likely low-grade/stale quote)`;
          excludedOutliers.push(row);
          hasOutlier = true;
        } else {
          cleanRows.push(row);
        }
      }
    } else {
      cleanRows.push(...enriched);
    }

    const rankingPool = cleanRows.length > 0 ? cleanRows : enriched;
    rankingPool.sort((a, b) => {
      if (a.net20q !== null && b.net20q !== null && b.net20q !== a.net20q) {
        return b.net20q - a.net20q;
      }
      return b.modal - a.modal;
    });

    // Strict local-radius default (<= 120 km) so "near Nashik" NEVER silently recommends Hingna (757 km)!
    const wantsStatewide = input.scope === "statewide";
    const localPool = rankingPool.filter((r) => {
      if (r.km !== null) return r.km <= LOCAL_RADIUS_KM;
      if (normalizedDistrict) {
        return marketIdentityKey(r.district) === marketIdentityKey(normalizedDistrict);
      }
      return true;
    });
    const usedPool = !wantsStatewide && localPool.length > 0 ? localPool : rankingPool;
    const scopeUsed: "local" | "statewide" =
      !wantsStatewide && localPool.length > 0 ? "local" : "statewide";

    const modals = usedPool.map((r) => r.modal);
    const avgModal = Math.round(modals.reduce((sum, n) => sum + n, 0) / modals.length);
    const medianModal = Math.round(medianOf(modals));
    const minModal = Math.min(...usedPool.map((r) => r.modal));
    const maxModal = Math.max(...usedPool.map((r) => r.modal));
    const topByModal = usedPool.reduce((best, r) => (r.modal > best.modal ? r : best));
    const withNet = usedPool.filter((r) => r.net20q !== null);
    const topByNet =
      withNet.length > 0
        ? withNet.reduce((best, r) => ((r.net20q ?? 0) > (best.net20q ?? 0) ? r : best))
        : null;

    const topRows = usedPool.slice(0, MAX_MARKET_ROWS);
    const statewideRows = rankingPool.slice(0, MAX_MARKET_ROWS);
    const hasModalFallback = topRows.some((r) => r.rateBasis === "top_fallback");
    const latestDate = topRows[0]?.date ?? result.latestDate ?? null;
    const staleDays = daysSinceIsoDate(latestDate);
    const needsWebFallback = staleDays > 3;

    // Real 7-day trend sparkline for the leading market (strictly from real DB/provider records)
    const trendTargetMarket = topByNet?.market ?? topByModal.market;
    let trend7d = buildTrendFromRecords(trendTargetMarket, realRecords);
    if (!trend7d) {
      trend7d = await fetchTrend7dFromArchive(input.commodity, input.state, trendTargetMarket);
    }

    return {
      ok: true,
      priceUnit: "INR per quintal (100 kg)",
      distanceOrigin: origin ? distanceOrigin : null,
      staleDays,
      needsWebFallback,
      summary: {
        commodity: input.commodity,
        state: input.state,
        district: normalizedDistrict,
        totalMarkets: usedPool.length,
        shownMarkets: topRows.length,
        avgModal,
        medianModal,
        minModal,
        maxModal,
        topMarket: topByModal.market,
        topModal: topByModal.modal,
        bestNet20qMarket: topByNet?.market ?? null,
        bestNet20qInr: topByNet?.net20q ?? null,
        hasOutlier,
        hasModalFallback,
      },
      rows: topRows,
      statewideRows,
      excludedOutliers,
      radiusKm: LOCAL_RADIUS_KM,
      scopeUsed,
      trend7d,
      latestDate,
      source: result.source ?? "AGMARKNET · Government of India",
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    console.error("mitra market price read failed", {
      code: isTimeout ? "timeout" : "provider_error",
      commodity: input.commodity,
      state: input.state,
      district: normalizedDistrict,
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      ok: false,
      needsWebFallback: true,
      code: isTimeout ? "timeout" : "provider_error",
      error: isTimeout
        ? "Official market price servers took too long to respond."
        : "The government market price service is temporarily unavailable.",
    };
  }
}

function formatHourLabel(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function classifySpraySlot(
  rainChance: number,
  rainMm: number,
  windKmh: number,
  tempC: number,
  isDay: number,
): "safe" | "caution" | "avoid" {
  if (rainChance >= 45 || rainMm >= 0.4 || windKmh >= 18) return "avoid";
  if (rainChance >= 20 || windKmh >= 12 || tempC >= 35 || isDay === 0) return "caution";
  return "safe";
}

function computeBestSprayWindow(slots: MitraSpraySlot[]): string | null {
  const safeSlots = slots.filter((s) => s.status === "safe");
  if (safeSlots.length === 0) {
    const cautionSlots = slots.filter((s) => s.status === "caution");
    if (cautionSlots.length === 0) return null;
    const first = cautionSlots[0]!;
    return `${first.label}–${formatHourLabel(first.hour + 3)} (caution)`;
  }
  const first = safeSlots[0]!;
  let endHour = first.hour + 3;
  for (let i = 1; i < safeSlots.length; i++) {
    const next = safeSlots[i]!;
    if (next.hour === endHour % 24) {
      endHour = (endHour + 3) % 24;
    } else {
      break;
    }
  }
  return `${first.label}–${formatHourLabel(endHour)}`;
}

export async function readWeather(input: {
  place?: string | null;
  district?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  fallbackLabel?: string | null;
}): Promise<MitraWeatherResult> {
  const requestedPlace = normalizeIndianPlaceName(input.place ?? input.district ?? "");
  const state = normalizeIndianPlaceName(input.state ?? "") || "Maharashtra";
  const fallbackLabel = normalizeIndianPlaceName(input.fallbackLabel ?? "") || "your location";

  let lat =
    typeof input.latitude === "number" && Number.isFinite(input.latitude) ? input.latitude : null;
  let lon =
    typeof input.longitude === "number" && Number.isFinite(input.longitude)
      ? input.longitude
      : null;
  let resolvedLocation = requestedPlace || fallbackLabel;
  let fallbackNote: string | null = null;

  if (requestedPlace) {
    const lookupDistrict = normalizeIndianPlaceName(input.district ?? "") || requestedPlace;
    try {
      const resolved = await locateMarket(requestedPlace, lookupDistrict, state);
      if (resolved) {
        lat = resolved.latitude;
        lon = resolved.longitude;
        resolvedLocation = requestedPlace;
      } else if (lat !== null && lon !== null) {
        resolvedLocation = fallbackLabel;
        fallbackNote = `Exact coordinates for ${requestedPlace} weren't available; showing nearby ${fallbackLabel}.`;
      }
    } catch {
      if (lat !== null && lon !== null) {
        resolvedLocation = fallbackLabel;
        fallbackNote = `Could not resolve ${requestedPlace}; showing nearby ${fallbackLabel}.`;
      }
    }
  }

  if (lat === null || lon === null) {
    return {
      ok: false,
      code: "missing_location",
      error: "Please share your location or mention a district/city name for the forecast.",
    };
  }

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m",
  );
  url.searchParams.set(
    "hourly",
    "temperature_2m,precipitation_probability,precipitation,wind_speed_10m,is_day",
  );
  url.searchParams.set("forecast_hours", "24");
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
  );
  url.searchParams.set("forecast_days", "5");
  url.searchParams.set("timezone", "Asia/Kolkata");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
    const payload = (await response.json()) as {
      current?: Record<string, number | string>;
      hourly?: Record<string, (number | string)[]>;
      daily?: Record<string, (number | string)[]>;
    };

    const currentRaw = payload.current ?? {};
    const numOrNull = (val: unknown) =>
      typeof val === "number" && Number.isFinite(val) ? Math.round(val * 10) / 10 : null;

    const hourly = payload.hourly ?? {};
    const times = (hourly["time"] ?? []).map(String);
    const temps = (hourly["temperature_2m"] ?? []).map(Number);
    const rainProbs = (hourly["precipitation_probability"] ?? []).map(Number);
    const rainMms = (hourly["precipitation"] ?? []).map(Number);
    const winds = (hourly["wind_speed_10m"] ?? []).map(Number);
    const isDays = (hourly["is_day"] ?? []).map(Number);

    const sprayTimeline: MitraSpraySlot[] = [];
    for (let i = 0; i < Math.min(24, times.length); i += 3) {
      const sliceEnd = Math.min(i + 3, times.length);
      const timeStr = times[i] ?? "";
      const hourMatch = /T(\d{2}):/.exec(timeStr);
      const hour = hourMatch ? Number(hourMatch[1]) : i % 24;
      const chunkTemps = temps.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkRainProb = rainProbs.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkRainMm = rainMms.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkWind = winds.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkDay = isDays.slice(i, sliceEnd).filter(Number.isFinite);

      const maxRainChance = chunkRainProb.length > 0 ? Math.round(Math.max(...chunkRainProb)) : 0;
      const maxRainMm = chunkRainMm.length > 0 ? Math.max(...chunkRainMm) : 0;
      const maxWind = chunkWind.length > 0 ? Math.round(Math.max(...chunkWind)) : 0;
      const avgTemp =
        chunkTemps.length > 0
          ? Math.round(chunkTemps.reduce((s, n) => s + n, 0) / chunkTemps.length)
          : 0;
      const dayFlag = chunkDay.some((d) => d === 1) ? 1 : 0;

      sprayTimeline.push({
        label: formatHourLabel(hour),
        hour,
        temp: avgTemp,
        rainChance: maxRainChance,
        windKmh: maxWind,
        status: classifySpraySlot(maxRainChance, maxRainMm, maxWind, avgTemp, dayFlag),
      });
    }

    const max24hRainChance =
      sprayTimeline.length > 0 ? Math.max(...sprayTimeline.map((s) => s.rainChance)) : 0;
    const rainSlice24h = rainMms.slice(0, Math.min(24, times.length)).filter(Number.isFinite);
    const total24hRainMm =
      Math.round(rainSlice24h.reduce((sum, mm) => sum + Math.max(0, mm), 0) * 10) / 10;
    const maxHourlyRainMm = rainSlice24h.length > 0 ? Math.max(...rainSlice24h) : 0;
    const currentWmoCode = numOrNull(currentRaw["weather_code"]);
    const isSevereStormCode =
      currentWmoCode !== null && [65, 67, 82, 95, 96, 99].includes(Math.round(currentWmoCode));

    // Strictly calibrate 24h rain risk so light/scattered rain is "moderate" (Caution),
    // reserving "high" (Severe) strictly for heavy rain (>= 10mm), heavy bursts, or storms/hail.
    const rainRisk24h: "low" | "moderate" | "high" =
      isSevereStormCode ||
      total24hRainMm >= 10 ||
      maxHourlyRainMm >= 4 ||
      (max24hRainChance >= 75 && total24hRainMm >= 4)
        ? "high"
        : max24hRainChance >= 25 || total24hRainMm >= 0.3
          ? "moderate"
          : "low";

    const rainSummary =
      rainRisk24h === "high"
        ? "Heavy rain / storm risk"
        : rainRisk24h === "moderate"
          ? total24hRainMm < 2.5
            ? "Light rain (caution)"
            : "Moderate rain (caution)"
          : "Dry / low rain risk";

    const daily = payload.daily ?? {};
    const days = (daily["time"] ?? []).slice(0, 5).map((date, i) => ({
      date: String(date),
      maxTemp: Math.round(Number(daily["temperature_2m_max"]?.[i]) * 10) / 10,
      minTemp: Math.round(Number(daily["temperature_2m_min"]?.[i]) * 10) / 10,
      rainChance: Math.round(Number(daily["precipitation_probability_max"]?.[i]) || 0),
      rainMm: Math.round((Number(daily["precipitation_sum"]?.[i]) || 0) * 10) / 10,
      windMax: Math.round(Number(daily["wind_speed_10m_max"]?.[i]) || 0),
    }));

    return {
      ok: true,
      location: resolvedLocation,
      fallbackNote,
      current: {
        tempC: numOrNull(currentRaw["temperature_2m"]),
        humidity: numOrNull(currentRaw["relative_humidity_2m"]),
        rainMm: numOrNull(currentRaw["precipitation"]),
        rainChance: numOrNull(currentRaw["precipitation_probability"]),
        windKmh: numOrNull(currentRaw["wind_speed_10m"]),
        gustKmh: numOrNull(currentRaw["wind_gusts_10m"]),
        weatherCode: currentWmoCode,
      },
      rainRisk24h,
      rainSummary,
      total24hRainMm,
      bestSprayWindow: computeBestSprayWindow(sprayTimeline),
      sprayTimeline,
      days,
      source: "Open-Meteo Forecast (IST)",
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    console.error("mitra weather read failed", {
      code: isTimeout ? "timeout" : "provider_error",
      location: resolvedLocation,
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      ok: false,
      code: isTimeout ? "timeout" : "provider_error",
      error: isTimeout
        ? "Weather service took too long to respond."
        : "The weather service is temporarily unavailable.",
    };
  } finally {
    clearTimeout(timer);
  }
}
