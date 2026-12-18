/**
 * Official e-NAM (National Agriculture Market, https://enam.gov.in) adapter.
 *
 * Queries e-NAM's public trade-data AJAX endpoint with a strict short timeout.
 * Because e-NAM occasionally returns HTTP 5xx or HTML maintenance pages, this
 * adapter fails cleanly and is isolated by Promise.allSettled in the aggregator.
 */

import { cropForCommodity, marketCommodityMatches } from "../market-commodity";
import { isCurrentMarketDate, istToday } from "../market-freshness";
import type { MarketFilters, PriceRecord } from "../market-types";
import {
  canonicalizeMaharashtraDistrict,
  cleanVarietyLabel,
  districtsMatch,
  isMaharashtraState,
  matchesOptionalDistrict,
  normalizeMarketName,
  normalizePriceToQuintal,
  normalizeToken,
  resolveMaharashtraDistrict,
  toTitleCase,
} from "./normalize.server";

export const ENAM_PROVIDER_ID = "enam_trade";
export const ENAM_SOURCE_LABEL = "e-NAM · National Agriculture Market";

const ENAM_TRADE_DATA_URL = "https://enam.gov.in/Ajax_ctrl/trade_data_list";
const ENAM_DEFAULT_TIMEOUT_MS = 2_500;
const ENAM_STATE_CACHE_TTL_MS = 5 * 60_000;
const ENAM_STATE_CACHE_MAX = 30;
const ENAM_BACKOFF_INITIAL_MS = 5 * 60_000;
const ENAM_BACKOFF_MAX_MS = 15 * 60_000;

const ENAM_STATE_MAP: Record<string, string> = {
  chattisgarh: "CHHATTISGARH",
  chhattisgarh: "CHHATTISGARH",
  uttrakhand: "UTTARAKHAND",
  uttarakhand: "UTTARAKHAND",
  pondicherry: "PUDUCHERRY",
  puducherry: "PUDUCHERRY",
  nctofdelhi: "DELHI",
  jammuandkashmir: "JAMMU AND KASHMIR",
};

type EnamCacheEntry = {
  expiresAt: number;
  rows: Record<string, unknown>[];
  statusCode: number;
};

const enamStateCache = new Map<string, EnamCacheEntry>();
let enamBackoffUntilMs = 0;
let enamConsecutiveFailures = 0;

export function isEnamInBackoff(nowMs: number = Date.now()): boolean {
  return nowMs < enamBackoffUntilMs;
}

function recordEnamFailure() {
  enamConsecutiveFailures += 1;
  const delayMs = Math.min(
    ENAM_BACKOFF_MAX_MS,
    ENAM_BACKOFF_INITIAL_MS * enamConsecutiveFailures,
  );
  enamBackoffUntilMs = Date.now() + delayMs;
}

function resetEnamBackoff() {
  enamConsecutiveFailures = 0;
  enamBackoffUntilMs = 0;
}

export function clearEnamCache() {
  enamStateCache.clear();
  resetEnamBackoff();
}

function formatEnamStateName(state: string): string {
  const norm = normalizeToken(state);
  return ENAM_STATE_MAP[norm] ?? state.trim().toUpperCase();
}

function pickField(row: Record<string, unknown>, ...keys: string[]): string {
  const byNorm = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    byNorm.set(k.toLowerCase().replace(/[^a-z0-9]/g, ""), v);
  }
  for (const key of keys) {
    const val = byNorm.get(key.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

function parseNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseEnamDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const dmy = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day) {
      return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    }
    return "";
  }

  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day) {
      return `${iso[1]}-${iso[2]}-${iso[3]}`;
    }
    return "";
  }

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(parsed));
}

function statesMatch(recordState: string, filterState: string): boolean {
  const left = normalizeToken(recordState);
  const right = normalizeToken(filterState);
  if (!left || !right) return false;
  if (left === right) return true;
  return (
    normalizeToken(formatEnamStateName(recordState)) ===
    normalizeToken(formatEnamStateName(filterState))
  );
}

/**
 * Normalizes raw e-NAM `trade_data_list` JSON rows into MarketMitra `PriceRecord[]`
 * with ₹/quintal unit conversion and strict filter validation.
 * Exported for unit testing.
 */
export function normalizeEnamRows(
  rows: Record<string, unknown>[],
  options: {
    filters: MarketFilters;
    fetchedAt: string;
    now?: Date;
  },
): PriceRecord[] {
  const now = options.now ?? new Date();
  const canonicalCommodity =
    cropForCommodity(options.filters.commodity)?.commodity ?? options.filters.commodity;
  const records: PriceRecord[] = [];

  for (const row of rows) {
    const rawState = pickField(row, "state", "state_name");
    const rawApmc = pickField(row, "apmc", "apmc_name", "market");
    const rawCommodity = pickField(row, "commodity", "commodity_name");
    if (!rawState || !rawApmc || !rawCommodity) continue;

    if (!statesMatch(rawState, options.filters.state)) continue;
    if (!marketCommodityMatches(rawCommodity, options.filters.commodity)) continue;

    const minNum = parseNumber(pickField(row, "min_price", "minprice"));
    const maxNum = parseNumber(pickField(row, "max_price", "maxprice"));
    const modalNum = parseNumber(pickField(row, "modal_price", "modalprice"));
    if (minNum === null || maxNum === null || modalNum === null) continue;

    const unitRaw = pickField(row, "Commodity_Uom", "commodity_uom", "uom", "unit");
    const normalizedPrices = normalizePriceToQuintal(minNum, maxNum, modalNum, unitRaw);
    if (!normalizedPrices) continue;
    if (normalizedPrices.modalPrice > normalizedPrices.maxPrice * 1.5) continue;

    const date = parseEnamDate(pickField(row, "created_at", "arrival_date", "date", "trade_date"));
    if (!date || !isCurrentMarketDate(date, now)) continue;

    let district = pickField(row, "district", "district_name");
    if (!district && isMaharashtraState(rawState)) {
      district = resolveMaharashtraDistrict(rawApmc) ?? "";
    }
    if (!district && options.filters.district) {
      // Match when the APMC itself is the district HQ market (including official aliases like
      // Belgaum/Belagavi, Baroda/Vadodara, Indore, Pune); otherwise never invent a district.
      const apmcBase = rawApmc.split(/\s*[-(/]\s*/)[0]?.trim() ?? rawApmc;
      if (
        districtsMatch(rawApmc, options.filters.district) ||
        districtsMatch(apmcBase, options.filters.district) ||
        normalizeMarketName(rawApmc) === normalizeToken(options.filters.district)
      ) {
        district = options.filters.district;
      } else {
        continue;
      }
    }
    if (!district) {
      district = toTitleCase(rawApmc);
    }

    const normalizedDistrict = isMaharashtraState(rawState)
      ? canonicalizeMaharashtraDistrict(district)
      : toTitleCase(district);

    if (!matchesOptionalDistrict(normalizedDistrict, options.filters.district)) continue;
    if (
      options.filters.market &&
      normalizeMarketName(rawApmc) !== normalizeMarketName(options.filters.market)
    ) {
      continue;
    }

    const arrivalNum = parseNumber(pickField(row, "commodity_arrivals", "arrivals", "arrival"));
    const unitToken = normalizeToken(unitRaw);
    const arrival =
      arrivalNum !== null &&
      arrivalNum > 0 &&
      (!unitToken || unitToken === "quintal" || unitToken === "qtl" || unitToken === "qui")
        ? arrivalNum
        : null;

    records.push({
      providerId: ENAM_PROVIDER_ID,
      source: ENAM_SOURCE_LABEL,
      commodity: canonicalCommodity,
      variety: cleanVarietyLabel(pickField(row, "variety")),
      grade: cleanVarietyLabel(pickField(row, "grade")),
      state: toTitleCase(rawState),
      district: normalizedDistrict,
      market: toTitleCase(rawApmc),
      date,
      arrival,
      minPrice: normalizedPrices.minPrice,
      maxPrice: normalizedPrices.maxPrice,
      modalPrice: normalizedPrices.modalPrice,
      currency: "INR",
      fetchedAt: options.fetchedAt,
      sourceUpdatedAt: null,
    });
  }

  return records;
}

/**
 * Fetches live trade prices from e-NAM for the requested state and recent 2-day window.
 */
export async function fetchEnamPrices(
  filters: MarketFilters,
  deadlineAtMs?: number,
): Promise<{
  records: PriceRecord[];
  sourceUpdatedAt: string | null;
  statusCode: number | null;
  skippedLog?: boolean;
}> {
  if (isEnamInBackoff()) {
    return {
      records: [],
      sourceUpdatedAt: null,
      statusCode: null,
      skippedLog: true,
    };
  }

  const stateName = formatEnamStateName(filters.state);
  const today = istToday();
  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);

  const cacheKey = `${stateName}|${yesterday}|${today}`;
  const cached = enamStateCache.get(cacheKey);
  const fetchedAt = new Date().toISOString();

  if (cached && cached.expiresAt > Date.now()) {
    return {
      records: normalizeEnamRows(cached.rows, { filters, fetchedAt }),
      sourceUpdatedAt: null,
      statusCode: cached.statusCode,
    };
  }
  if (cached) enamStateCache.delete(cacheKey);

  const remainingMs = deadlineAtMs
    ? Math.max(200, Math.min(ENAM_DEFAULT_TIMEOUT_MS, deadlineAtMs - Date.now()))
    : ENAM_DEFAULT_TIMEOUT_MS;

  const body = new URLSearchParams({
    language: "en",
    stateName,
    apmcName: "-- Select APMCs --",
    commodityName: "-- Select Commodity --",
    fromDate: yesterday,
    toDate: today,
  }).toString();

  let response: Response;
  try {
    response = await fetch(ENAM_TRADE_DATA_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
        "x-requested-with": "XMLHttpRequest",
        referer: "https://enam.gov.in/dashboard/trade-data",
        origin: "https://enam.gov.in",
        accept: "application/json, text/javascript, */*; q=0.01",
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
      body,
      signal: AbortSignal.timeout(remainingMs),
    });
  } catch (error) {
    recordEnamFailure();
    throw error;
  }

  if (!response.ok) {
    if (response.status >= 500 || response.status === 429) {
      recordEnamFailure();
    }
    const error = new Error(`e-NAM responded with HTTP ${response.status}`) as Error & {
      statusCode: number;
    };
    error.statusCode = response.status;
    throw error;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    recordEnamFailure();
    const error = new Error("e-NAM returned non-JSON response") as Error & { statusCode: number };
    error.statusCode = response.status;
    throw error;
  }

  resetEnamBackoff();

  const rawRows =
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    Array.isArray((payload as { data?: unknown }).data)
      ? ((payload as { data: unknown[] }).data.filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object" && !Array.isArray(item),
        ) as Record<string, unknown>[])
      : [];

  if (enamStateCache.size >= ENAM_STATE_CACHE_MAX) {
    const oldestKey = enamStateCache.keys().next().value;
    if (oldestKey) enamStateCache.delete(oldestKey);
  }
  enamStateCache.set(cacheKey, {
    rows: rawRows,
    statusCode: response.status,
    expiresAt: Date.now() + ENAM_STATE_CACHE_TTL_MS,
  });

  return {
    records: normalizeEnamRows(rawRows, { filters, fetchedAt }),
    sourceUpdatedAt: null,
    statusCode: response.status,
  };
}
