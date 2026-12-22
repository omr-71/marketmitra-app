/**
 * Live data readers for Mitra AI. These hit the same official sources the app
 * screens use — AGMARKNET (data.gov.in) for APMC market prices and Open-Meteo
 * for weather — so the assistant never invents numbers.
 */

import { locateMarket, locateMarketSync } from "./market-geo";
import { normalizeIndianPlaceName } from "./place-normalize";
import { estimateFuelTransport, roadDistanceKm } from "./transport";

export type MitraMarketRow = {
  market: string;
  district: string;
  variety: string | null;
  modal: number;
  min: number;
  max: number;
  perKg: number;
  km: number | null;
  fuel20q: number | null;
  net20q: number | null;
  date: string;
  outlierWarning?: string | null;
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
      };
      rows: MitraMarketRow[];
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

const MARKET_TIMEOUT_MS = 8500;
const WEATHER_TIMEOUT_MS = 6500;
const TREND_TIMEOUT_MS = 1800;
const MAX_MARKET_ROWS = 8;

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

export async function readMandiPrices(input: {
  commodity: string;
  state: string;
  district?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  originLabel?: string | null;
}): Promise<MitraMarketResult> {
  const normalizedDistrict = input.district ? normalizeIndianPlaceName(input.district) : null;
  const distanceOrigin = normalizeIndianPlaceName(input.originLabel ?? "") || normalizedDistrict;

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

    const hasOrigin =
      typeof input.latitude === "number" &&
      Number.isFinite(input.latitude) &&
      typeof input.longitude === "number" &&
      Number.isFinite(input.longitude);
    const origin = hasOrigin
      ? { latitude: input.latitude as number, longitude: input.longitude as number }
      : null;

    // Deduplicate aggressively by canonical market identity + canonical variety so
    // "APMC Nashik" (Pole) and "Nashik (Pol)" merge cleanly into ONE row.
    const byMarketVariety = new Map<
      string,
      {
        record: (typeof result.records)[number];
        marketClean: string;
        varietyClean: string | null;
      }
    >();

    for (const record of result.records) {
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

        if (origin) {
          try {
            const coords = locateMarketSync(marketClean, districtName, record.state);
            if (coords) {
              km = Math.max(1, Math.round(roadDistanceKm(origin, coords)));
              const transport = estimateFuelTransport({
                distanceKm: km,
                quintals: 20,
                vehicleId: "pickup",
                fuelPricePerLitre: 91.5,
              });
              fuel20q = Math.round(transport.totalCost);
              net20q = Math.max(0, Math.round(record.modalPrice * 20) - fuel20q);
            }
          } catch {
            km = null;
            fuel20q = null;
            net20q = null;
          }
        }

        const modalRounded = Math.round(record.modalPrice);
        const perKg = Math.round((modalRounded / 100) * 10) / 10;

        return {
          market: marketClean,
          district: districtName,
          variety: varietyClean,
          modal: modalRounded,
          min: Math.round(record.minPrice),
          max: Math.round(record.maxPrice),
          perKg,
          km,
          fuel20q,
          net20q,
          date: record.date,
          outlierWarning: null,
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

    // Price Outlier Sanity Guard:
    // If any market's modal price is >= 2.0x the median of the OTHER returned nearby markets
    // (when >= 3 markets exist), flag it so the UI & LLM warn the farmer to verify grade/unit at gate.
    let hasOutlier = false;
    if (enriched.length >= 3) {
      for (let i = 0; i < enriched.length; i += 1) {
        const row = enriched[i]!;
        const peerModals = enriched.filter((_, idx) => idx !== i).map((r) => r.modal);
        const peerMedian = medianOf(peerModals);
        if (peerMedian >= 100 && row.modal >= peerMedian * 2.0) {
          row.outlierWarning = `Verify grade/rate at gate (${(row.modal / peerMedian).toFixed(1)}× nearby median ₹${Math.round(peerMedian)}/q)`;
          hasOutlier = true;
        }
      }
    }

    // Rank reliable (non-outlier) markets by Net in Hand (or Modal) descending; keep outliers visible but don't blindly trust them as #1 if non-outliers exist
    enriched.sort((a, b) => {
      const aOut = a.outlierWarning ? 1 : 0;
      const bOut = b.outlierWarning ? 1 : 0;
      if (aOut !== bOut) return aOut - bOut;
      if (a.net20q !== null && b.net20q !== null && b.net20q !== a.net20q) {
        return b.net20q - a.net20q;
      }
      return b.modal - a.modal;
    });

    const nonOutliers = enriched.filter((r) => !r.outlierWarning);
    const statsPool = nonOutliers.length > 0 ? nonOutliers : enriched;
    const modals = statsPool.map((r) => r.modal);
    const avgModal = Math.round(modals.reduce((sum, n) => sum + n, 0) / modals.length);
    const medianModal = Math.round(medianOf(modals));
    const minModal = Math.min(...enriched.map((r) => r.modal));
    const maxModal = Math.max(...enriched.map((r) => r.modal));
    const topByModal = statsPool.reduce((best, r) => (r.modal > best.modal ? r : best));
    const withNet = statsPool.filter((r) => r.net20q !== null);
    const topByNet =
      withNet.length > 0
        ? withNet.reduce((best, r) => ((r.net20q ?? 0) > (best.net20q ?? 0) ? r : best))
        : null;

    const topRows = enriched.slice(0, MAX_MARKET_ROWS);
    const latestDate = result.latestDate ?? topRows[0]?.date ?? null;
    const staleDays = daysSinceIsoDate(latestDate);
    const needsWebFallback = staleDays > 3 || hasOutlier;

    // Real 7-day trend sparkline for the leading market (strictly from real DB/provider records)
    const trendTargetMarket = topByNet?.market ?? topByModal.market;
    let trend7d = buildTrendFromRecords(trendTargetMarket, result.records);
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
        totalMarkets: enriched.length,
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
      },
      rows: topRows,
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
    const rainRisk24h: "low" | "moderate" | "high" =
      max24hRainChance >= 55 ? "high" : max24hRainChance >= 25 ? "moderate" : "low";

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
        weatherCode: numOrNull(currentRaw["weather_code"]),
      },
      rainRisk24h,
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
