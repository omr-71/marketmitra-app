/**

 * Market price provider abstraction.

 *

 * Every provider returns the SAME normalized record shape, so the frontend and

 * Mitra AI never care which source answered. Providers are tried in priority

 * order; each attempt is logged for admin diagnostics. Nothing here ever

 * invents, averages across dates, or synthesises a price.

 */

import {
  computeFreshness,
  isCurrentMarketDate,
  isRollingMarketDate,
  istToday,
  MAX_FRESHNESS_DAYS,
  ROLLING_MARKET_WINDOW_DAYS,
  type Freshness,
} from "./market-freshness";
import {
  agmarknetCommodityPlan,
  cropForCommodity,
  marketCommodityMatches,
  marketCommodityVariants,
  normalizeMarketCommodity,
} from "./market-commodity";
import { crops, getDefaultCropPrice } from "./crops";
import { lookupDistrictCoords } from "./market-geo";
import { roadDistanceKm } from "./transport";
import type { CropMarketCountsMap, ScopedMarketResult } from "./market-types";
import { clearEnamCache, ENAM_PROVIDER_ID, fetchEnamPrices } from "./market-adapters/enam.server";
import {
  clearMsambCache,
  fetchMsambPrices,
  MSAMB_PROVIDER_ID,
} from "./market-adapters/msamb.server";
import {
  canonicalDistrictToken,
  canonicalStateToken,
  dedupeMergedRecords,
  districtsMatch,
  expandDistrictVariants,
  isMaharashtraState,
  normalizeCommodityName,
  normalizeMarketName,
  normalizeToken,
  normalizeVarietyName,
  resolveMaharashtraDistrict,
} from "./market-adapters/normalize.server";

export type PriceRecord = {
  providerId: string;

  source: string;

  commodity: string;

  variety: string | null;

  grade: string | null;

  state: string;

  district: string;

  market: string;

  /** Official reporting date, yyyy-MM-dd. */

  date: string;

  arrival: number | null;

  minPrice: number;

  maxPrice: number;

  modalPrice: number;

  currency: "INR";

  fetchedAt: string;

  sourceUpdatedAt: string | null;
};

export type ProviderAttempt = {
  providerId: string;

  provider: string;

  ok: boolean;

  statusCode: number | null;

  recordCount: number;

  latestDataDate: string | null;

  sourceUpdatedAt: string | null;

  durationMs: number;

  error: string | null;
};

export type MarketFilters = {
  commodity: string;

  state: string;

  district?: string | undefined;

  market?: string | undefined;
};

type ProviderResult = {
  records: PriceRecord[];

  sourceUpdatedAt: string | null;

  statusCode: number | null;

  /** When true, suppresses writing repetitive backoff/no-op rows to `api_fetch_logs`. */
  skippedLog?: boolean;
};

type Provider = {
  id: string;

  name: string;

  /** Lower runs first. */

  priority: number;

  envKey: string | null;

  coverage: string;

  /** Archive providers must never be presented as current data. */

  archive: boolean;

  /** Optional per-provider timeout override in milliseconds. */
  timeoutMs?: number;

  fetch: (filters: MarketFilters, deadlineAtMs?: number) => Promise<ProviderResult>;
};

const DATA_GOV_REQUEST_TIMEOUT_MS = 8_000;
const DATA_GOV_REQUEST_BUDGET_MS = 10_000;
const EXTERNAL_PROVIDER_TIMEOUT_MS = 3_500;
const MSAMB_PROVIDER_TIMEOUT_MS = 6_000;
const CEDA_PROVIDER_TIMEOUT_MS = 11_000;
const ENAM_PROVIDER_TIMEOUT_MS = 2_500;
const MERGED_CACHE_TTL_MS = 2 * 60_000;
const MERGED_CACHE_MAX_ENTRIES = 200;
const DATA_GOV_CACHE_TTL_MS = 2 * 60_000;

/* ------------------------------------------------------------------ helpers */

type DataGovErrorKind = "timeout" | "network" | "http" | "invalid_json" | "request";

class DataGovRequestError extends Error {
  constructor(
    readonly kind: DataGovErrorKind,
    message: string,
    readonly statusCode?: number,
  ) {
    super(message);
    this.name = "DataGovRequestError";
  }
}

const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

function getNetworkErrorCode(error: unknown) {
  if (!(error instanceof Error) || !error.cause || typeof error.cause !== "object") return null;
  const code = (error.cause as { code?: unknown }).code;
  return typeof code === "string" && TRANSIENT_NETWORK_CODES.has(code) ? code : null;
}

function isTransientNetworkError(error: unknown) {
  return error instanceof TypeError || getNetworkErrorCode(error) !== null;
}

function isTimeoutError(error: unknown, signal: AbortSignal) {
  return (
    signal.aborted ||
    (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))
  );
}

function pick(row: Record<string, unknown>, ...keys: string[]) {
  const normalized = new Map<string, unknown>();

  for (const [k, v] of Object.entries(row)) {
    normalized.set(k.toLowerCase().replace(/[^a-z]/g, ""), v);
  }

  for (const key of keys) {
    const value = normalized.get(key.toLowerCase().replace(/[^a-z]/g, ""));

    if (value !== undefined && value !== null && String(value).trim() !== "")
      return String(value).trim();
  }

  return "";
}

/** data.gov.in returns dd/MM/yyyy for arrival dates. */

export function toIsoDate(value: string) {
  const dmy = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const dashedDmy = value.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const isoTimestamp = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/i,
  );
  const parts = dmy
    ? [dmy[3]!, dmy[2]!, dmy[1]!]
    : dashedDmy
      ? [dashedDmy[3]!, dashedDmy[2]!, dashedDmy[1]!]
      : isoDate
        ? [isoDate[1]!, isoDate[2]!, isoDate[3]!]
        : isoTimestamp
          ? [isoTimestamp[1]!, isoTimestamp[2]!, isoTimestamp[3]!]
          : null;
  if (!parts) return "";
  const [year, month, day] = parts.map(Number);
  const parsedDate = new Date(Date.UTC(year!, month! - 1, day!));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month! - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return "";
  }

  if (!isoTimestamp || isoDate) return `${parts[0]}-${parts[1]}-${parts[2]}`;

  const normalizedTimestamp = value.replace(" ", "T");
  const timestamp = isoTimestamp[4] ? normalizedTimestamp : `${normalizedTimestamp}+05:30`;
  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) return "";

  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(instant);
}

function datasetUpdatedAt(payload: Record<string, unknown>): string | null {
  const updatedDate = pick(payload, "updated_date", "updated_at");
  if (updatedDate) {
    const parsed = new Date(updatedDate);

    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  const updated = Number(pick(payload, "updated"));
  if (Number.isFinite(updated) && updated > 0)
    return new Date(updated < 10_000_000_000 ? updated * 1000 : updated).toISOString();

  return null;
}

function payloadRows(payload: unknown, depth = 0): Record<string, unknown>[] {
  if (Array.isArray(payload))
    return payload.filter(
      (row): row is Record<string, unknown> =>
        Boolean(row) && typeof row === "object" && !Array.isArray(row),
    );
  if (!payload || typeof payload !== "object" || depth > 3) return [];

  const object = payload as Record<string, unknown>;
  for (const key of ["records", "data", "result", "response", "results", "prices", "rows"]) {
    const value = Object.entries(object).find(
      ([field]) => normalizedName(field) === normalizedName(key),
    )?.[1];
    if (Array.isArray(value)) {
      const rows = payloadRows(value, depth + 1);
      if (rows.length > 0) return rows;
    }
    if (value && typeof value === "object") {
      const rows = payloadRows(value, depth + 1);
      if (rows.length > 0) return rows;
    }
  }
  return [];
}

function hasRowsCollection(payload: unknown, depth = 0): boolean {
  if (Array.isArray(payload))
    return payload.every((row) => Boolean(row) && typeof row === "object" && !Array.isArray(row));
  if (!payload || typeof payload !== "object" || depth > 3) return false;

  const object = payload as Record<string, unknown>;
  for (const key of ["records", "data", "result", "response", "results", "prices", "rows"]) {
    const value = Object.entries(object).find(
      ([field]) => normalizedName(field) === normalizedName(key),
    )?.[1];
    if (
      (Array.isArray(value) &&
        value.every((row) => Boolean(row) && typeof row === "object" && !Array.isArray(row))) ||
      (value && hasRowsCollection(value, depth + 1))
    ) {
      return true;
    }
  }
  return false;
}

function numericValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  const normalized = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)
    ? trimmed.replace(/,/g, "")
    : trimmed;
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

const normalizedName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function titleCase(value: string) {
  return value

    .trim()

    .toLowerCase()

    .replace(/(^|[\s()/\\-])\p{L}/gu, (letter) => letter.toUpperCase());
}

const looseEq = (a: string, b: string) => normalizedName(a) === normalizedName(b);

function districtEq(a: string, b: string) {
  return districtsMatch(a, b);
}

function statesMatch(a: string, b: string) {
  const left = canonicalStateToken(a);
  const right = canonicalStateToken(b);
  return Boolean(left && right && left === right);
}

/** Rejects malformed / impossible rows so bad upstream data can never render. */

function isValid(record: PriceRecord) {
  return (
    Boolean(record.market) &&
    Boolean(record.date) &&
    Number.isFinite(record.minPrice) &&
    Number.isFinite(record.maxPrice) &&
    Number.isFinite(record.modalPrice) &&
    record.modalPrice > 0 &&
    record.minPrice >= 0 &&
    record.maxPrice >= record.minPrice &&
    record.modalPrice <= record.maxPrice * 1.5
  );
}

/** Re-check every normalized row, even when an upstream API claims it applied filters. */

export function matchesMarketFilters(record: PriceRecord, filters: MarketFilters) {
  return (
    marketCommodityMatches(record.commodity, filters.commodity) &&
    statesMatch(record.state, filters.state) &&
    (!filters.district || districtEq(record.district, filters.district)) &&
    (!filters.market ||
      looseEq(record.market, filters.market) ||
      normalizeMarketName(record.market) === normalizeMarketName(filters.market))
  );
}

export function currentMarketRecords(
  records: PriceRecord[],

  filters: MarketFilters,

  now: Date = new Date(),
) {
  return dedupe(
    sortRecords(
      records.filter(
        (record) =>
          isValid(record) &&
          matchesMarketFilters(record, filters) &&
          isCurrentMarketDate(record.date, now),
      ),
    ),
  );
}

/** Validates records strictly within today + yesterday (IST). Records older than yesterday are never returned. */
export function recentMarketRecords(
  records: PriceRecord[],
  filters: MarketFilters,
  now: Date = new Date(),
  _maxAgeDays: number = MAX_FRESHNESS_DAYS,
) {
  return currentMarketRecords(records, filters, now);
}

/** Newest reporting date first, then highest modal price. */

export function sortRecords(records: PriceRecord[]) {
  return [...records].sort((a, b) =>
    a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
  );
}

/** Drops duplicates for the same market + commodity + variety + arrival date, keeping the richest entry. */

function dedupe(records: PriceRecord[]) {
  if (records.length <= 1) return records;
  return dedupeMergedRecords(records.map((record) => ({ record, priority: 0 }))).records;
}

export function normalizeRows(
  rows: Record<string, unknown>[],

  meta: { providerId: string; source: string; sourceUpdatedAt: string | null; fetchedAt: string },
): PriceRecord[] {
  const records = rows.map<PriceRecord | null>((row) => {
    const minPrice = numericValue(pick(row, "min_price", "minprice"));
    const maxPrice = numericValue(pick(row, "max_price", "maxprice"));
    const modalPrice = numericValue(pick(row, "modal_price", "modalprice"));
    const date = toIsoDate(pick(row, "arrival_date", "arrivaldate", "date"));
    if (minPrice == null || maxPrice == null || modalPrice == null || !date) return null;

    const arrival = numericValue(pick(row, "arrivals", "arrival", "tonnes"));

    return {
      providerId: meta.providerId,

      source: meta.source,

      commodity: pick(row, "commodity"),

      variety: pick(row, "variety") || null,

      grade: pick(row, "grade") || null,

      state: pick(row, "state"),

      district: pick(row, "district"),

      market: pick(row, "market"),

      date,

      arrival: arrival != null && arrival > 0 ? arrival : null,

      minPrice,

      maxPrice,

      modalPrice,

      currency: "INR",

      fetchedAt: meta.fetchedAt,

      sourceUpdatedAt: meta.sourceUpdatedAt,
    };
  });

  return dedupe(
    sortRecords(
      records.filter((record): record is PriceRecord => record !== null && isValid(record)),
    ),
  );
}

async function getJson(url: URL, deadlineAtMs?: number) {
  const method = "GET";
  const timeoutMs = DATA_GOV_REQUEST_TIMEOUT_MS;
  const retryDelayMs = 300;
  const maxAttempts = 2;
  const startedAt = Date.now();
  const requestDeadlineAtMs = deadlineAtMs ?? startedAt + DATA_GOV_REQUEST_BUDGET_MS;
  const cacheUrl = new URL(url);
  cacheUrl.searchParams.delete("api-key");
  const cacheKey = `${istToday()}|${cacheUrl.toString()}`;
  const cached = dataGovCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { payload: cached.payload, statusCode: cached.statusCode };
  }
  if (cached) dataGovCache.delete(cacheKey);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const remainingMs = requestDeadlineAtMs - Date.now();
    if (remainingMs <= 0) {
      console.error("[market] data.gov.in request budget exhausted", {
        hostname: url.hostname,
        pathname: url.pathname,
        elapsedMs: Date.now() - startedAt,
      });
      throw new DataGovRequestError("timeout", "data.gov.in request timed out");
    }

    const attemptTimeoutMs = Math.min(timeoutMs, remainingMs);
    const signal = AbortSignal.timeout(attemptTimeoutMs);
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: { accept: "application/json" },
        signal,
      });
    } catch (error) {
      const retryable = isTimeoutError(error, signal) || isTransientNetworkError(error);
      const kind = isTimeoutError(error, signal) ? "timeout" : retryable ? "network" : "request";
      const causeCode = getNetworkErrorCode(error);
      const backoffMs = retryDelayMs * attempt;
      const hasRetryBudget = requestDeadlineAtMs - Date.now() >= backoffMs + 1_500;
      const willRetry = retryable && attempt < maxAttempts && hasRetryBudget;
      console.error("[market] data.gov.in request diagnostic", {
        hostname: url.hostname,
        pathname: url.pathname,
        method,
        failure: kind,
        attempt,
        willRetry,
        timeoutMs: attemptTimeoutMs,
        elapsedMs: Date.now() - startedAt,
        causeCode,
      });
      if (willRetry) {
        await new Promise<void>((resolve) => setTimeout(resolve, backoffMs));
        continue;
      }
      throw new DataGovRequestError(
        kind,
        kind === "timeout"
          ? "data.gov.in request timed out"
          : kind === "network"
            ? `data.gov.in network request failed${causeCode ? ` (${causeCode})` : ""}`
            : "data.gov.in request failed",
      );
    }

    if (!response.ok) {
      const retryableHttp =
        response.status === 429 ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504;
      const backoffMs = retryDelayMs * attempt * (response.status === 429 ? 2 : 1);
      const hasRetryBudget = requestDeadlineAtMs - Date.now() >= backoffMs + 1_500;
      if (retryableHttp && attempt < maxAttempts && hasRetryBudget) {
        await new Promise<void>((resolve) => setTimeout(resolve, backoffMs));
        continue;
      }
      console.error("[market] data.gov.in HTTP error", {
        hostname: url.hostname,
        pathname: url.pathname,
        statusCode: response.status,
      });
      throw new DataGovRequestError(
        "http",
        `data.gov.in responded with HTTP ${response.status}`,
        response.status,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      const timeout = isTimeoutError(error, signal);
      const network = !timeout && isTransientNetworkError(error);
      const kind = timeout ? "timeout" : network ? "network" : "invalid_json";
      const hasRetryBudget = requestDeadlineAtMs - Date.now() >= retryDelayMs + timeoutMs;
      const willRetry = (timeout || network) && attempt < maxAttempts && hasRetryBudget;
      console.error("[market] data.gov.in response diagnostic", {
        hostname: url.hostname,
        pathname: url.pathname,
        failure: kind,
        attempt,
        willRetry,
        statusCode: response.status,
        timeoutMs: attemptTimeoutMs,
        elapsedMs: Date.now() - startedAt,
      });
      if (willRetry) {
        await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs));
        continue;
      }
      throw new DataGovRequestError(
        kind,
        kind === "timeout"
          ? "data.gov.in request timed out"
          : kind === "network"
            ? "data.gov.in response network error"
            : "data.gov.in returned invalid JSON",
        response.status,
      );
    }

    if (!hasRowsCollection(payload)) {
      throw new DataGovRequestError(
        "invalid_json",
        "data.gov.in returned an unexpected response structure",
        response.status,
      );
    }

    if (payloadRows(payload).length > 0) {
      if (dataGovCache.size >= 100) {
        const firstKey = dataGovCache.keys().next().value;
        if (firstKey) dataGovCache.delete(firstKey);
      }
      dataGovCache.set(cacheKey, {
        payload,
        statusCode: response.status,
        expiresAt: Date.now() + DATA_GOV_CACHE_TTL_MS,
      });
    }
    return { payload, statusCode: response.status };
  }

  throw new DataGovRequestError("request", "data.gov.in request failed");
}

/* ---------------------------------------------------------------- providers */

/**

 * PRIMARY — "Variety-wise Daily Market Prices Data of Commodity" (AGMARKNET).

 * The dataset is the full archive and its natural order is by market, NOT by

 * date, so `sort[Arrival_Date]=desc` is mandatory or years-old rows come back.

 */

const AGMARKNET_VARIETY = "35985678-0d79-46b4-9ed6-6f13308a1d24";

/** SECONDARY — "Current Daily Price of Various Commodities from Various Markets". */

const AGMARKNET_DAILY = "9ef84268-d588-465a-a308-a864a43d0070";
const AGMARKNET_KEY_ENV = "AGMARKNET_API_KEY";
const AGMARKNET_PAGE_SIZE = 1000;
const AGMARKNET_MAX_RECORDS = 50_000;
const AGMARKNET_PAGINATION_CONCURRENCY = 3;

const dataGovCache = new Map<string, { payload: unknown; statusCode: number; expiresAt: number }>();

const AGMARKNET_STATE_VARIANTS: Record<string, string[]> = {
  chattisgarh: ["Chattisgarh", "Chhattisgarh"],
  chhattisgarh: ["Chattisgarh", "Chhattisgarh"],
  uttrakhand: ["Uttarakhand", "Uttrakhand"],
  uttarakhand: ["Uttarakhand", "Uttrakhand"],
  pondicherry: ["Pondicherry", "Puducherry"],
  puducherry: ["Pondicherry", "Puducherry"],
  orissa: ["Odisha", "Orissa"],
  odisha: ["Odisha", "Orissa"],
  nctofdelhi: ["NCT of Delhi", "Delhi"],
  delhi: ["NCT of Delhi", "Delhi"],
  jammuandkashmir: ["Jammu and Kashmir", "Jammu & Kashmir"],
  jammukashmir: ["Jammu and Kashmir", "Jammu & Kashmir"],
  andamanandnicobar: ["Andaman and Nicobar", "Andaman and Nicobar Islands"],
  andamanandnicobarislands: ["Andaman and Nicobar", "Andaman and Nicobar Islands"],
  dadraandnagarhaveli: ["Dadra and Nagar Haveli", "Dadra & Nagar Haveli"],
  damananddiu: ["Daman and Diu", "Daman & Diu"],
};

function agmarknetStateAttempts(state: string): string[] {
  const trimmed = state.trim();
  if (!trimmed) return [""];
  const variants = AGMARKNET_STATE_VARIANTS[normalizedName(trimmed)];
  return variants ? [...variants] : [titleCase(trimmed)];
}

function formatAgmarknetState(state: string): string {
  const trimmed = state.trim();
  if (!trimmed) return "";
  const variants = AGMARKNET_STATE_VARIANTS[normalizedName(trimmed)];
  if (variants) {
    return variants.find((v) => v.toLowerCase() === trimmed.toLowerCase()) ?? variants[0]!;
  }
  return titleCase(trimmed);
}

function isoToAgmarknetDate(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : isoDate;
}

function getAgmarknetApiKey() {
  return process.env[AGMARKNET_KEY_ENV]?.trim() || null;
}

type AgmarknetUrlOptions = {
  dailyStateMode?: "keyword" | "text";
  includeDailyCommodity?: boolean;
};

function resolveAgmarknetCommodityParam(commodity: string): string {
  const targetNorm = normalizedName(commodity);
  const plan = agmarknetCommodityPlan(commodity);
  const exactPlanMatch = [...plan.active, ...plan.fallback].find(
    (v) => normalizedName(v) === targetNorm,
  );
  if (exactPlanMatch) return exactPlanMatch;
  const variants = marketCommodityVariants(commodity);
  const exactVariant = variants.find((v) => normalizedName(v) === targetNorm);
  return exactVariant ?? titleCase(commodity);
}

function buildAgmarknetUrl(
  resourceId: string,
  apiKey: string,
  filters: MarketFilters,
  limit: number,
  offset: number,
  arrivalDate?: string,
  options?: AgmarknetUrlOptions,
) {
  const url = new URL(`https://api.data.gov.in/resource/${resourceId}`);
  url.searchParams.set("api-key", apiKey);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  if (resourceId === AGMARKNET_VARIETY) {
    // Only apply expensive archive-wide descending sort when not filtering by an exact date.
    if (arrivalDate) {
      url.searchParams.set("filters[Arrival_Date]", arrivalDate);
    } else {
      url.searchParams.set("sort[Arrival_Date]", "desc");
    }
    if (filters.commodity) {
      url.searchParams.set("filters[Commodity]", resolveAgmarknetCommodityParam(filters.commodity));
    }
    if (filters.state) url.searchParams.set("filters[State]", formatAgmarknetState(filters.state));
    if (filters.district) url.searchParams.set("filters[District]", titleCase(filters.district));
    if (filters.market) url.searchParams.set("filters[Market]", titleCase(filters.market));
  } else if (resourceId === AGMARKNET_DAILY) {
    // Use exact `state.keyword` matching so multi-word states (e.g. Uttar Pradesh, Madhya Pradesh)
    // do not bleed across other states, and narrow by commodity so big states don't time out.
    if (filters.state) {
      const stateParam =
        options?.dailyStateMode === "text" ? "filters[state]" : "filters[state.keyword]";
      url.searchParams.set(stateParam, formatAgmarknetState(filters.state));
    }
    if (options?.includeDailyCommodity !== false && filters.commodity) {
      url.searchParams.set("filters[commodity]", resolveAgmarknetCommodityParam(filters.commodity));
    }
  }
  return url;
}

async function fetchAgmarknetRows(
  resourceId: string,
  apiKey: string,
  filters: MarketFilters,
  maxRecords: number,
  arrivalDate?: string,
  deadlineAtMs?: number,
  options?: {
    stopBeforeIsoDate?: string;
    dailyStateMode?: "keyword" | "text";
    includeDailyCommodity?: boolean;
  },
) {
  const rows: Record<string, unknown>[] = [];
  const limit = Math.min(AGMARKNET_PAGE_SIZE, maxRecords);
  const requestDeadlineAtMs = deadlineAtMs ?? Date.now() + DATA_GOV_REQUEST_BUDGET_MS;
  const urlOptions: AgmarknetUrlOptions = {
    ...(options?.dailyStateMode ? { dailyStateMode: options.dailyStateMode } : {}),
    ...(options?.includeDailyCommodity !== undefined
      ? { includeDailyCommodity: options.includeDailyCommodity }
      : {}),
  };

  const fetchPage = (offset: number) =>
    getJson(
      buildAgmarknetUrl(resourceId, apiKey, filters, limit, offset, arrivalDate, urlOptions),
      requestDeadlineAtMs,
    );

  const pageIsStale = (pageRows: Record<string, unknown>[]): boolean => {
    if (resourceId !== AGMARKNET_VARIETY || !options?.stopBeforeIsoDate || pageRows.length === 0) {
      return false;
    }
    let newestPageDate = "";
    for (const row of pageRows) {
      const rowDate = toIsoDate(pick(row, "arrival_date", "arrivaldate", "date"));
      if (rowDate && rowDate > newestPageDate) {
        newestPageDate = rowDate;
      }
    }
    return Boolean(newestPageDate && newestPageDate < options.stopBeforeIsoDate);
  };

  // Page 0: read rows and upstream `total` so we know exact remaining offsets.
  const firstResponse = await fetchPage(0);
  let payload: unknown = firstResponse.payload;
  let statusCode: number | null = firstResponse.statusCode;
  const firstPageRows = payloadRows(payload);
  rows.push(...firstPageRows);

  const total =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? numericValue((payload as Record<string, unknown>)["total"])
      : null;

  if (
    firstPageRows.length < limit ||
    rows.length >= maxRecords ||
    (total !== null && rows.length >= total) ||
    pageIsStale(firstPageRows)
  ) {
    return { rows, payload, statusCode };
  }

  // When upstream reports `total`, fetch every remaining page (`offset = 1000, 2000, ...`
  // until `offset >= total`) in bounded concurrent batches of 3 to avoid data.gov.in HTTP 429s.
  if (total !== null && total > limit) {
    const targetCount = Math.min(total, maxRecords);
    const remainingOffsets: number[] = [];
    for (let offset = limit; offset < targetCount; offset += limit) {
      remainingOffsets.push(offset);
    }

    for (let i = 0; i < remainingOffsets.length; i += AGMARKNET_PAGINATION_CONCURRENCY) {
      if (requestDeadlineAtMs - Date.now() < 250) break;
      const chunk = remainingOffsets.slice(i, i + AGMARKNET_PAGINATION_CONCURRENCY);
      const settled = await Promise.allSettled(chunk.map((offset) => fetchPage(offset)));

      let shouldStop = false;
      for (const item of settled) {
        if (item.status !== "fulfilled") continue;
        payload = item.value.payload;
        statusCode = item.value.statusCode;
        const pageRows = payloadRows(item.value.payload);
        rows.push(...pageRows);
        if (pageRows.length === 0 || pageRows.length < limit || pageIsStale(pageRows)) {
          shouldStop = true;
        }
      }
      if (shouldStop || rows.length >= targetCount) break;
    }

    return { rows, payload, statusCode };
  }

  // Fallback sequential pagination when upstream omits `total`: continue until short/empty page.
  for (let offset = limit; offset < maxRecords; offset += limit) {
    if (requestDeadlineAtMs - Date.now() < 250) break;
    let response: { payload: unknown; statusCode: number };
    try {
      response = await fetchPage(offset);
    } catch {
      // Preserve pages already collected if a subsequent page hits budget/timeout.
      break;
    }
    payload = response.payload;
    statusCode = response.statusCode;
    const pageRows = payloadRows(payload);
    rows.push(...pageRows);
    if (pageRows.length < limit || rows.length >= maxRecords || pageIsStale(pageRows)) {
      break;
    }
  }

  return { rows, payload, statusCode };
}

export async function fetchAgmarknetHistory(filters: MarketFilters): Promise<PriceRecord[]> {
  const apiKey = getAgmarknetApiKey();
  if (!apiKey) throw new Error(`${AGMARKNET_KEY_ENV} is not configured`);

  const fetchedAt = new Date().toISOString();
  const plan = agmarknetCommodityPlan(filters.commodity);
  const candidates = [...plan.active, ...plan.fallback];
  const firstCommodity = candidates[0] ?? filters.commodity;
  let result = await fetchAgmarknetRows(
    AGMARKNET_VARIETY,
    apiKey,
    { ...filters, commodity: firstCommodity },
    200,
  );
  for (const commodity of candidates.slice(1)) {
    if (result.rows.length > 0) break;
    result = await fetchAgmarknetRows(AGMARKNET_VARIETY, apiKey, { ...filters, commodity }, 200);
  }
  return normalizeRows(result.rows, {
    providerId: "agmarknet_variety",
    source: "AGMARKNET · Government of India",
    sourceUpdatedAt: datasetUpdatedAt((result.payload ?? {}) as Record<string, unknown>),
    fetchedAt,
  }).filter((record) => matchesMarketFilters(record, filters));
}

export async function probeAgmarknet() {
  const startedAt = Date.now();
  const apiKey = getAgmarknetApiKey();
  if (!apiKey) {
    return {
      ok: false,
      statusCode: null,
      latencyMs: null,
      records: null,
      latestArrivalDate: null,
      sourceUpdatedAt: null,
      detail: `${AGMARKNET_KEY_ENV} is not configured`,
    };
  }

  try {
    const response = await getJson(
      buildAgmarknetUrl(AGMARKNET_VARIETY, apiKey, { commodity: "", state: "" }, 1, 0),
    );
    const payload =
      response.payload && typeof response.payload === "object" && !Array.isArray(response.payload)
        ? (response.payload as Record<string, unknown>)
        : {};
    const firstRecord = payloadRows(payload)[0];
    return {
      ok: true,
      statusCode: response.statusCode,
      latencyMs: Date.now() - startedAt,
      records: numericValue(payload["total"]),
      latestArrivalDate: firstRecord
        ? toIsoDate(pick(firstRecord, "arrival_date", "date")) || null
        : null,
      sourceUpdatedAt: datasetUpdatedAt(payload),
      detail: "Latest record read directly from the government dataset",
    };
  } catch (error) {
    const statusCode =
      error && typeof error === "object" && "statusCode" in error
        ? Number((error as { statusCode: unknown }).statusCode)
        : null;
    return {
      ok: false,
      statusCode: Number.isFinite(statusCode) ? statusCode : null,
      latencyMs: Date.now() - startedAt,
      records: null,
      latestArrivalDate: null,
      sourceUpdatedAt: null,
      detail: statusCode
        ? `Government market data source responded with HTTP ${statusCode}`
        : "Could not reach the government market data source",
    };
  }
}

const CEDA_FAST_PATH_GRACE_MS = 300;

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

const agmarknetVariety: Provider = {
  id: "agmarknet_variety",

  name: "AGMARKNET · Variety-wise daily prices (data.gov.in)",

  priority: 2,

  envKey: AGMARKNET_KEY_ENV,

  coverage: "All states · full mandi archive · daily",

  archive: false,

  timeoutMs: DATA_GOV_REQUEST_BUDGET_MS,

  async fetch(filters, deadlineAtMs) {
    const apiKey = getAgmarknetApiKey();

    if (!apiKey) throw new Error("missing_api_key");

    const fetchedAt = new Date().toISOString();
    const today = istToday();
    const yesterday = shiftIsoDate(today, -1);
    const primaryDates = [isoToAgmarknetDate(today), isoToAgmarknetDate(yesterday)];

    const request = (
      f: MarketFilters,
      arrivalDate: string,
      stopBeforeIsoDate: string,
      limit = AGMARKNET_MAX_RECORDS,
    ) =>
      fetchAgmarknetRows(AGMARKNET_VARIETY, apiKey, f, limit, arrivalDate, deadlineAtMs, {
        stopBeforeIsoDate,
      });

    const stateAttempts = agmarknetStateAttempts(filters.state);
    const commodityPlan = agmarknetCommodityPlan(filters.commodity);
    const districtAttempts = filters.district
      ? expandDistrictVariants(filters.district)
      : [undefined];

    let payload: unknown = null;

    let statusCode: number | null = null;

    const collectedRecords: PriceRecord[] = [];
    let sawRows = false;
    let sawNormalizedRecords = false;
    let sawSuccess = false;
    let firstError: unknown = null;

    const runDateBatch = async (
      state: string,
      commodity: string,
      arrivalDates: string[],
      stopBeforeIsoDate: string,
      overrideDistricts?: (string | undefined)[],
    ): Promise<PriceRecord[]> => {
      // Query every district spelling alias (e.g. Ahilyanagar + Ahmednagar + Ahmadnagar)
      // and target arrival dates in bounded concurrent batches (max 3 in flight) using indexed
      // `filters[Arrival_Date]` so multi-alias districts stay fast without triggering data.gov.in HTTP 429s.
      const districtsToQuery = overrideDistricts ?? districtAttempts;
      const { district: _ignoredDistrict, ...filtersWithoutDistrict } = filters;
      const taskFns = districtsToQuery.flatMap((district) => {
        const queryFilters: MarketFilters = {
          ...filtersWithoutDistrict,
          state,
          commodity,
          ...(district ? { district } : {}),
        };
        return arrivalDates.map(
          (arrivalDate) => () => request(queryFilters, arrivalDate, stopBeforeIsoDate),
        );
      });

      const batchSettled: PromiseSettledResult<{
        rows: Record<string, unknown>[];
        payload: unknown;
        statusCode: number | null;
      }>[] = [];
      const MAX_CONCURRENCY = 3;
      for (let idx = 0; idx < taskFns.length; idx += MAX_CONCURRENCY) {
        if (idx > 0 && deadlineAtMs && deadlineAtMs - Date.now() < 400) break;
        const chunk = taskFns.slice(idx, idx + MAX_CONCURRENCY);
        batchSettled.push(...(await Promise.allSettled(chunk.map((fn) => fn()))));
      }
      const batchRecords: PriceRecord[] = [];

      for (const settled of batchSettled) {
        if (settled.status === "rejected") {
          if (!firstError) firstError = settled.reason;
          continue;
        }
        sawSuccess = true;
        const response = settled.value;
        payload = response.payload;
        statusCode = response.statusCode;

        sawRows ||= response.rows.length > 0;
        const normalizedRecords = normalizeRows(response.rows, {
          providerId: this.id,
          source: "AGMARKNET · Government of India",
          sourceUpdatedAt: datasetUpdatedAt((response.payload ?? {}) as { updated_date?: string }),
          fetchedAt,
        });
        sawNormalizedRecords ||= normalizedRecords.length > 0;
        const matched = currentMarketRecords(normalizedRecords, filters, new Date());
        if (matched.length > 0) {
          batchRecords.push(...matched);
        }
      }

      return batchRecords;
    };

    const isMhDistrictQuery = Boolean(filters.district && isMaharashtraState(filters.state));

    const fetchCommodityForState = async (
      state: string,
      commodity: string,
    ): Promise<{ records: PriceRecord[]; usedStateSweep: boolean }> => {
      // Maharashtra full-sweep optimization: a single day's `(State=Maharashtra, Commodity)`
      // returns all 36 Maharashtra districts in 2 fast requests (zero 429s, captures every
      // upstream district spelling/typo in memory, and warms `dataGovCache` for all districts).
      // If that sweep finds 0 matching rows (e.g. strict district-only mocks/filters), fall back
      // to explicit per-district alias queries.
      let usedStateSweep = false;
      let commodityRecords: PriceRecord[] = [];
      if (isMhDistrictQuery) {
        const stateSweepBatch = await runDateBatch(state, commodity, primaryDates, yesterday, [
          undefined,
        ]);
        if (stateSweepBatch.length > 0) {
          commodityRecords = stateSweepBatch;
          usedStateSweep = true;
        }
      }

      if (!usedStateSweep) {
        const primaryBatch = await runDateBatch(state, commodity, primaryDates, yesterday);
        if (primaryBatch.length > 0) {
          commodityRecords = primaryBatch;
        }
      }

      return { records: commodityRecords, usedStateSweep };
    };

    for (const state of stateAttempts) {
      // Query ALL co-active AGMARKNET commodity names for this crop (e.g. Paddy(Common) +
      // Paddy(Fine/Superfine/Grade A) + Paddy(Basmati) + Rice, Groundnut + Ground Nut Seed,
      // Banana + Banana - Green, Turmeric + Turmeric(raw)) without early-breaking after the first hit.
      for (let i = 0; i < commodityPlan.active.length; i += 1) {
        const commodity = commodityPlan.active[i]!;
        const minBudgetMs = i === 0 ? 600 : 1_200;
        if (deadlineAtMs && deadlineAtMs - Date.now() < minBudgetMs) {
          break;
        }
        const res = await fetchCommodityForState(state, commodity);
        if (res.records.length > 0) {
          collectedRecords.push(...res.records);
        }
      }

      // Only try legacy / alternate AGMARKNET spellings if all co-active names yielded zero rows.
      if (collectedRecords.length === 0) {
        for (const commodity of commodityPlan.fallback) {
          if (deadlineAtMs && deadlineAtMs - Date.now() < 600) {
            break;
          }
          const res = await fetchCommodityForState(state, commodity);
          if (res.records.length > 0) {
            collectedRecords.push(...res.records);
            break;
          }
        }
      }

      if (collectedRecords.length > 0) break;
    }

    if (!sawSuccess && firstError) {
      throw firstError;
    }

    const records = currentMarketRecords(collectedRecords, filters, new Date());

    const sourceUpdatedAt = datasetUpdatedAt((payload ?? {}) as { updated_date?: string });
    if (sawRows && !sawNormalizedRecords) {
      throw new DataGovRequestError(
        "invalid_json",
        "data.gov.in returned no usable market-price records",
        statusCode ?? undefined,
      );
    }

    return {
      records,

      sourceUpdatedAt,

      statusCode,
    };
  },
};

const agmarknetDaily: Provider = {
  id: "agmarknet_daily",

  name: "AGMARKNET · Current daily mandi prices (data.gov.in)",

  priority: 3,

  envKey: AGMARKNET_KEY_ENV,

  coverage: "Today's published snapshot · paginated per state",

  archive: false,

  timeoutMs: DATA_GOV_REQUEST_BUDGET_MS,

  async fetch(filters, deadlineAtMs) {
    const apiKey = getAgmarknetApiKey();

    if (!apiKey) throw new Error("missing_api_key");

    const fetchedAt = new Date().toISOString();

    const stateAttempts = agmarknetStateAttempts(filters.state);
    const commodityPlan = agmarknetCommodityPlan(filters.commodity);
    const isKnownCatalogCrop = Boolean(cropForCommodity(filters.commodity));

    const filterStateCommodity = (rows: Record<string, unknown>[]) =>
      rows.filter(
        (row) =>
          marketCommodityMatches(pick(row, "commodity"), filters.commodity) &&
          statesMatch(pick(row, "state"), filters.state),
      );

    const filterFull = (rows: Record<string, unknown>[]) =>
      rows.filter(
        (row) =>
          marketCommodityMatches(pick(row, "commodity"), filters.commodity) &&
          statesMatch(pick(row, "state"), filters.state) &&
          (!filters.district || districtEq(pick(row, "district"), filters.district)) &&
          (!filters.market ||
            looseEq(pick(row, "market"), filters.market) ||
            normalizeMarketName(pick(row, "market")) === normalizeMarketName(filters.market)),
      );

    let fetched: {
      rows: Record<string, unknown>[];
      payload: unknown;
      statusCode: number | null;
    } = { rows: [], payload: null, statusCode: null };
    const matchedRows: Record<string, unknown>[] = [];
    let sawStateCommodityMatch = false;
    let sawSuccess = false;
    let firstError: unknown = null;

    // 1. Primary path: exact state (`filters[state.keyword]`) + `filters[commodity]` across ALL
    //    co-active AGMARKNET commodity names (bounded concurrency 3) so big states stay fast and
    //    secondary active names (e.g. Ground Nut Seed, Paddy(Fine/Superfine/Grade A), Rice,
    //    Banana - Green, Turmeric(raw)) are never dropped by early exit.
    for (const state of stateAttempts) {
      if (deadlineAtMs && deadlineAtMs - Date.now() < 600) break;
      const MAX_DAILY_CONCURRENCY = 3;
      for (let i = 0; i < commodityPlan.active.length; i += MAX_DAILY_CONCURRENCY) {
        if (i > 0 && deadlineAtMs && deadlineAtMs - Date.now() < 1_000) break;
        const chunk = commodityPlan.active.slice(i, i + MAX_DAILY_CONCURRENCY);
        const settled = await Promise.allSettled(
          chunk.map((commodity) =>
            fetchAgmarknetRows(
              AGMARKNET_DAILY,
              apiKey,
              { ...filters, state, commodity },
              AGMARKNET_MAX_RECORDS,
              undefined,
              deadlineAtMs,
              { dailyStateMode: "keyword", includeDailyCommodity: true },
            ),
          ),
        );
        for (const item of settled) {
          if (item.status === "rejected") {
            if (!firstError) firstError = item.reason;
            continue;
          }
          sawSuccess = true;
          fetched = item.value;
          const stateCommodityMatches = filterStateCommodity(item.value.rows);
          if (stateCommodityMatches.length > 0) {
            sawStateCommodityMatch = true;
            matchedRows.push(...filterFull(item.value.rows));
          }
        }
      }

      // Legacy / alternate spellings only when co-active names yielded zero rows for this state.
      if (!sawStateCommodityMatch) {
        for (const commodity of commodityPlan.fallback) {
          if (deadlineAtMs && deadlineAtMs - Date.now() < 600) break;
          try {
            const attempt = await fetchAgmarknetRows(
              AGMARKNET_DAILY,
              apiKey,
              { ...filters, state, commodity },
              AGMARKNET_MAX_RECORDS,
              undefined,
              deadlineAtMs,
              { dailyStateMode: "keyword", includeDailyCommodity: true },
            );
            sawSuccess = true;
            fetched = attempt;
            const stateCommodityMatches = filterStateCommodity(attempt.rows);
            if (stateCommodityMatches.length > 0) {
              sawStateCommodityMatch = true;
              matchedRows.push(...filterFull(attempt.rows));
              break;
            }
          } catch (error) {
            if (!firstError) firstError = error;
          }
        }
      }

      if (sawStateCommodityMatch) break;
    }

    // 2. Fallback for unlisted custom commodities (or when commodity-filtered calls failed):
    //    query exact state without commodity filter and match strictly in memory.
    //    Skip for known catalog crops that already got clean HTTP 200 zero-row responses so
    //    sparse crops (e.g. Sugarcane) never waste 8s downloading an entire state dump.
    if (
      matchedRows.length === 0 &&
      !sawStateCommodityMatch &&
      (!isKnownCatalogCrop || !sawSuccess) &&
      (!deadlineAtMs || deadlineAtMs - Date.now() >= 1_500)
    ) {
      for (const state of stateAttempts) {
        if (deadlineAtMs && deadlineAtMs - Date.now() < 1_000) break;
        try {
          const attempt = await fetchAgmarknetRows(
            AGMARKNET_DAILY,
            apiKey,
            { ...filters, state },
            AGMARKNET_MAX_RECORDS,
            undefined,
            deadlineAtMs,
            { dailyStateMode: "keyword", includeDailyCommodity: false },
          );
          sawSuccess = true;
          fetched = attempt;
          if (attempt.rows.length > 0) {
            matchedRows.push(...filterFull(attempt.rows));
            break;
          }
        } catch (error) {
          if (!firstError) firstError = error;
        }
      }
    }

    // 3. Last fallback if upstream ignored `.keyword` filter: retry text `filters[state]` + commodity.
    if (
      matchedRows.length === 0 &&
      !sawStateCommodityMatch &&
      !sawSuccess &&
      (!deadlineAtMs || deadlineAtMs - Date.now() >= 1_500)
    ) {
      try {
        const attempt = await fetchAgmarknetRows(
          AGMARKNET_DAILY,
          apiKey,
          {
            ...filters,
            state: stateAttempts[0]!,
            commodity: commodityPlan.active[0] ?? filters.commodity,
          },
          AGMARKNET_MAX_RECORDS,
          undefined,
          deadlineAtMs,
          { dailyStateMode: "text", includeDailyCommodity: true },
        );
        sawSuccess = true;
        fetched = attempt;
        matchedRows.push(...filterFull(attempt.rows));
      } catch (error) {
        if (!firstError) firstError = error;
      }
    }

    if (!sawSuccess && firstError) {
      throw firstError;
    }

    const { payload, statusCode } = fetched;
    const rows = matchedRows;

    const sourceUpdatedAt = datasetUpdatedAt((payload ?? {}) as { updated_date?: string });
    const records = dedupe(
      normalizeRows(rows, {
        providerId: this.id,

        source: "AGMARKNET daily snapshot · Government of India",

        sourceUpdatedAt,

        fetchedAt,
      }),
    );
    if (rows.length > 0 && records.length === 0) {
      throw new DataGovRequestError(
        "invalid_json",
        "data.gov.in returned no usable market-price records",
        statusCode ?? undefined,
      );
    }

    return {
      records,

      sourceUpdatedAt,

      statusCode,
    };
  },
};

/**

 * LAST RESORT — officially reported records MarketMitra already stored. Flagged

 * as an archive so the UI always labels it "last available data", never today's.

 */

const storedArchive: Provider = {
  id: "marketmitra_archive",

  name: "MarketMitra archive of official AGMARKNET records",

  priority: 9,

  envKey: null,

  coverage: "Previously fetched official records only",

  archive: true,

  async fetch(filters, deadlineAtMs) {
    const fetchedAt = new Date().toISOString();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const today = istToday();
    const minDate = shiftIsoDate(today, -MAX_FRESHNESS_DAYS);
    const ARCHIVE_PAGE_SIZE = 1000;
    const ARCHIVE_MAX_PAGES = 25;
    const allRows: Record<string, unknown>[] = [];
    const stateAttempts = agmarknetStateAttempts(filters.state);
    const commodityVariants = marketCommodityVariants(filters.commodity);
    const districtVariants = filters.district ? expandDistrictVariants(filters.district) : null;

    for (let page = 0; page < ARCHIVE_MAX_PAGES; page += 1) {
      if (page > 0 && deadlineAtMs && deadlineAtMs - Date.now() < 300) break;

      const offset = page * ARCHIVE_PAGE_SIZE;
      let query = supabaseAdmin
        .from("market_prices")
        .select(
          "commodity, variety, state, district, market, min_price, max_price, modal_price, arrival_date",
        )
        .in("commodity", commodityVariants)
        .in("state", stateAttempts)
        .gte("arrival_date", minDate)
        .lte("arrival_date", today)
        .order("arrival_date", { ascending: false })
        .range(offset, offset + ARCHIVE_PAGE_SIZE - 1);

      if (districtVariants) query = query.in("district", districtVariants);
      if (filters.market) query = query.eq("market", filters.market);

      const { data, error } = await query;

      if (error) {
        if (allRows.length > 0) break;
        throw new Error(error.message);
      }

      const pageRows = (data ?? []) as unknown as Record<string, unknown>[];
      allRows.push(...pageRows);
      if (pageRows.length < ARCHIVE_PAGE_SIZE) break;
    }

    return {
      records: normalizeRows(allRows, {
        providerId: this.id,

        source: "AGMARKNET (last stored official record)",

        sourceUpdatedAt: null,

        fetchedAt,
      }),

      sourceUpdatedAt: null,

      statusCode: null,
    };
  },
};

const CEDA_ID = "ceda_agmarknet";
const CEDA_BASE = "https://agmarknet.ceda.ashoka.edu.in/api";
const CEDA_LOOKUP_TIMEOUT_MS = 5_000;
const CEDA_RESULT_CACHE_TTL_MS = 30 * 60_000;
const CEDA_RESULT_CACHE_MAX = 150;
const CEDA_BACKOFF_INITIAL_MS = 5 * 60_000;
const CEDA_BACKOFF_MAX_MS = 15 * 60_000;

type CedaResultCacheEntry = {
  expiresAt: number;
  records: PriceRecord[];
  sourceUpdatedAt: string | null;
  statusCode: number;
};

const cedaResultCache = new Map<string, CedaResultCacheEntry>();
let cedaBackoffUntilMs = 0;
let cedaConsecutiveFailures = 0;

function recordCedaFailure() {
  cedaConsecutiveFailures += 1;
  const delayMs = Math.min(CEDA_BACKOFF_MAX_MS, CEDA_BACKOFF_INITIAL_MS * cedaConsecutiveFailures);
  cedaBackoffUntilMs = Date.now() + delayMs;
}

function resetCedaBackoff() {
  cedaConsecutiveFailures = 0;
  cedaBackoffUntilMs = 0;
}

function clearCedaCaches() {
  cedaLookup = null;
  cedaDistrictsCache.clear();
  cedaResultCache.clear();
  resetCedaBackoff();
}

const STATE_ALIASES: Record<string, string> = {
  chattisgarh: "chhattisgarh",
  jammuandkashmir: "jammukashmir",
  pondicherry: "puducherry",
  uttrakhand: "uttarakhand",
};

function findCedaState(states: { id: number; name: string }[], stateName: string) {
  const normTarget = normalizedName(stateName);
  const aliased = STATE_ALIASES[normTarget] || normTarget;
  const match = states.find((s) => looseEq(s.name, stateName) || looseEq(s.name, aliased));
  if (match) return match;
  return states.find((s) => {
    const sNorm = normalizedName(s.name);
    return sNorm.includes(aliased) || aliased.includes(sNorm);
  });
}

const cedaAgmarknet: Provider = {
  id: CEDA_ID,
  name: "CEDA Agmarknet open research API",
  priority: 1,
  envKey: null,
  coverage: "State and district daily averages (CEDA AGMARKNET open data)",
  archive: false,
  timeoutMs: CEDA_PROVIDER_TIMEOUT_MS,
  async fetch(filters, deadlineAtMs) {
    if (filters.market) {
      return { records: [], sourceUpdatedAt: null, statusCode: 200, skippedLog: true };
    }

    if (Date.now() < cedaBackoffUntilMs) {
      return { records: [], sourceUpdatedAt: null, statusCode: null, skippedLog: true };
    }

    const effectiveDeadline = deadlineAtMs ?? Date.now() + CEDA_PROVIDER_TIMEOUT_MS;

    try {
      const lookup = await loadCedaLookup(effectiveDeadline);

      const stateMatch = findCedaState(lookup.states, filters.state);
      if (!stateMatch) {
        return { records: [], sourceUpdatedAt: null, statusCode: 200, skippedLog: true };
      }

      const variants = marketCommodityVariants(filters.commodity);
      const commMatch =
        variants
          .map((candidate) =>
            lookup.commodities.find((commodity) => looseEq(commodity.name, candidate)),
          )
          .find((commodity) => commodity !== undefined) ??
        variants
          .map((candidate) => {
            const norm = normalizedName(candidate);
            if (norm.length < 3) return undefined;
            return lookup.commodities.find((commodity) => {
              const cNorm = normalizedName(commodity.name);
              return cNorm.includes(norm) || norm.includes(cNorm);
            });
          })
          .find((commodity) => commodity !== undefined);
      if (!commMatch) {
        return { records: [], sourceUpdatedAt: null, statusCode: 200, skippedLog: true };
      }

      let districtMatch: CedaDistrict | null = null;
      if (filters.district) {
        const districts = await loadCedaDistricts(stateMatch.id, effectiveDeadline);
        districtMatch =
          districts.find((district) => districtEq(district.name, filters.district!)) ?? null;
        if (!districtMatch) {
          return { records: [], sourceUpdatedAt: null, statusCode: 200, skippedLog: true };
        }
      }

      const endDate = istToday();
      const startDate = new Date(`${endDate}T00:00:00Z`);
      startDate.setUTCDate(startDate.getUTCDate() - 1);
      const startIso = startDate.toISOString().slice(0, 10);

      const cacheKey = `${stateMatch.id}|${commMatch.id}|${districtMatch?.id ?? "state"}|${startIso}|${endDate}`;
      const cached = cedaResultCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return {
          records: cached.records,
          sourceUpdatedAt: cached.sourceUpdatedAt,
          statusCode: cached.statusCode,
          skippedLog: cached.records.length === 0,
        };
      }
      if (cached) cedaResultCache.delete(cacheKey);

      const remainingMs = Math.max(500, effectiveDeadline - Date.now());
      const response = await fetch(`${CEDA_BASE}/prices`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        signal: AbortSignal.timeout(remainingMs),
        body: JSON.stringify({
          state_id: stateMatch.id,
          commodity_id: commMatch.id,
          district_id: districtMatch?.id ?? null,
          calculation_type: "d",
          start_date: startIso,
          end_date: endDate,
        }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        recordCedaFailure();
        console.warn(`[market] CEDA prices failed ${response.status}: ${body.slice(0, 300)}`);
        return {
          records: [],
          sourceUpdatedAt: null,
          statusCode: response.status,
          skippedLog: true,
        };
      }

      const payload = await response.json();
      resetCedaBackoff();
      const sourceUpdatedAt =
        payload && typeof payload === "object" && !Array.isArray(payload)
          ? datasetUpdatedAt(payload as Record<string, unknown>)
          : null;
      const fetchedAt = new Date().toISOString();

      const records = normalizeCedaPriceRecords(payload, {
        filters,
        stateName: stateMatch.name,
        districtName: districtMatch?.name ?? null,
        fetchedAt,
        sourceUpdatedAt,
      });

      if (cedaResultCache.size >= CEDA_RESULT_CACHE_MAX) {
        const oldestKey = cedaResultCache.keys().next().value;
        if (oldestKey) cedaResultCache.delete(oldestKey);
      }
      cedaResultCache.set(cacheKey, {
        records,
        sourceUpdatedAt,
        statusCode: response.status,
        expiresAt: Date.now() + CEDA_RESULT_CACHE_TTL_MS,
      });

      return {
        records,
        sourceUpdatedAt,
        statusCode: response.status,
        skippedLog: records.length === 0,
      };
    } catch (error) {
      recordCedaFailure();
      console.warn("[market] CEDA request backed off after failure", {
        failure: error instanceof Error ? error.name : "error",
        message: error instanceof Error ? error.message : String(error),
      });
      return {
        records: [],
        sourceUpdatedAt: null,
        statusCode: null,
        skippedLog: true,
      };
    }
  },
};

const msambApmc: Provider = {
  id: MSAMB_PROVIDER_ID,
  name: "MSAMB · Maharashtra APMC daily arrivals & prices",
  priority: 4,
  envKey: null,
  coverage: "Maharashtra APMCs · live daily wholesale prices (MSAMB)",
  archive: false,
  timeoutMs: MSAMB_PROVIDER_TIMEOUT_MS,
  async fetch(filters, deadlineAtMs) {
    return fetchMsambPrices(filters, deadlineAtMs);
  },
};

const enamTrade: Provider = {
  id: ENAM_PROVIDER_ID,
  name: "e-NAM · National Agriculture Market live trade data",
  priority: 5,
  envKey: null,
  coverage: "All states · e-NAM electronic APMC trade prices",
  archive: false,
  timeoutMs: ENAM_PROVIDER_TIMEOUT_MS,
  async fetch(filters, deadlineAtMs) {
    return fetchEnamPrices(filters, deadlineAtMs);
  },
};

export const providers: Provider[] = [
  agmarknetVariety,
  agmarknetDaily,
  msambApmc,
  enamTrade,
  cedaAgmarknet,
  storedArchive,
].sort((a, b) => a.priority - b.priority);

export function providerCatalogue() {
  return providers.map((p) => ({
    id: p.id,
    name: p.name,
    priority: p.priority,
    coverage: p.coverage,
    archive: p.archive,
    requiresKey: Boolean(p.envKey),
    configured: p.envKey ? Boolean(process.env[p.envKey]) : true,
  }));
}

/* ---------------------------------------------------------- CEDA provider */

/**
 * CEDA (Centre for Economic Data & Analysis, Ashoka University) publishes an
 * open, keyless API over official AGMARKNET reporting, aggregated to
 * state- or district-level daily averages. It does not provide mandi-level
 * prices, so those averages are labelled by their actual aggregation level.
 */
type CedaLookup = {
  states: { id: number; name: string }[];
  commodities: { id: number; name: string }[];
};

let cedaLookup: { at: number; value: CedaLookup } | null = null;

async function loadCedaLookup(deadlineAtMs?: number): Promise<CedaLookup> {
  if (cedaLookup && Date.now() - cedaLookup.at < 6 * 3600_000) return cedaLookup.value;

  const lookupTimeoutMs = deadlineAtMs
    ? Math.max(500, Math.min(CEDA_LOOKUP_TIMEOUT_MS, deadlineAtMs - Date.now()))
    : CEDA_LOOKUP_TIMEOUT_MS;

  const [statesRes, commoditiesRes] = await Promise.all([
    fetch(`${CEDA_BASE}/states`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(lookupTimeoutMs),
    }),
    fetch(`${CEDA_BASE}/commodities`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(lookupTimeoutMs),
    }),
  ]);

  if (!statesRes.ok || !commoditiesRes.ok) {
    throw new Error(
      `CEDA lookup failed (states=${statesRes.status}, commodities=${commoditiesRes.status})`,
    );
  }

  const [statesPayload, commoditiesPayload] = await Promise.all([
    statesRes.json(),
    commoditiesRes.json(),
  ]);

  const value: CedaLookup = {
    states: payloadRows(statesPayload)
      .map((row) => ({
        id: numericValue(pick(row, "census_state_id", "state_id", "id")),
        name: pick(row, "census_state_name", "state_name", "name"),
      }))
      .filter((row): row is { id: number; name: string } => row.id != null && Boolean(row.name)),
    commodities: payloadRows(commoditiesPayload)
      .map((row) => ({
        id: numericValue(pick(row, "commodity_id", "id")),
        name: pick(row, "commodity_disp_name", "commodity_name", "name"),
      }))
      .filter((row): row is { id: number; name: string } => row.id != null && Boolean(row.name)),
  };

  if (value.states.length === 0 || value.commodities.length === 0)
    throw new Error("CEDA lookup returned no usable states or commodities");

  cedaLookup = { at: Date.now(), value };

  return value;
}

type CedaDistrict = { id: number; name: string };
const cedaDistrictsCache = new Map<number, { at: number; value: CedaDistrict[] }>();

async function loadCedaDistricts(stateId: number, deadlineAtMs?: number): Promise<CedaDistrict[]> {
  const cached = cedaDistrictsCache.get(stateId);
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.value;

  const lookupTimeoutMs = deadlineAtMs
    ? Math.max(500, Math.min(CEDA_LOOKUP_TIMEOUT_MS, deadlineAtMs - Date.now()))
    : CEDA_LOOKUP_TIMEOUT_MS;

  const response = await fetch(`${CEDA_BASE}/districts?state_id=${stateId}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(lookupTimeoutMs),
  });
  if (!response.ok) throw new Error(`CEDA district lookup failed (HTTP ${response.status})`);

  const value = payloadRows(await response.json())
    .map((row) => ({
      id: numericValue(pick(row, "census_district_id", "district_id", "id")),
      name: pick(row, "census_district_name", "district_name", "name"),
    }))
    .filter((row): row is CedaDistrict => row.id != null && Boolean(row.name));

  cedaDistrictsCache.set(stateId, { at: Date.now(), value });
  return value;
}

export function normalizeCedaPriceRecords(
  payload: unknown,
  options: {
    filters: MarketFilters;
    stateName: string;
    districtName: string | null;
    providerId?: string;
    fetchedAt: string;
    sourceUpdatedAt: string | null;
  },
): PriceRecord[] {
  const rows = payloadRows(payload);
  const records = rows.map<PriceRecord | null>((row) => {
    const commodity = normalizeMarketCommodity(
      pick(row, "cmdty", "commodity"),
      options.filters.commodity,
    );
    const date = toIsoDate(pick(row, "t", "arrival_date", "date"));
    const minPrice = numericValue(pick(row, "p_min", "min_price", "minPrice"));
    const maxPrice = numericValue(pick(row, "p_max", "max_price", "maxPrice"));
    const modalPrice = numericValue(pick(row, "p_modal", "modal_price", "modalPrice"));
    if (!commodity || !date || minPrice == null || maxPrice == null || modalPrice == null)
      return null;

    const actualMarket = pick(row, "market", "mandi");
    if (options.filters.market && !looseEq(actualMarket, options.filters.market)) return null;
    if (options.filters.market && !actualMarket) return null;

    const district = pick(row, "district") || options.districtName || "All districts";
    const market =
      actualMarket ||
      (options.districtName
        ? `${options.districtName} District Average`
        : `${options.stateName} State Average`);

    return {
      providerId: options.providerId ?? CEDA_ID,
      source: "CEDA Agmarknet open research API",
      commodity,
      variety: pick(row, "variety") || null,
      grade: pick(row, "grade") || null,
      state: pick(row, "state") || options.stateName,
      district,
      market,
      date,
      arrival: numericValue(pick(row, "arrivals", "arrival")) ?? null,
      minPrice,
      maxPrice,
      modalPrice,
      currency: "INR",
      fetchedAt: options.fetchedAt,
      sourceUpdatedAt: options.sourceUpdatedAt,
    };
  });

  return dedupe(
    sortRecords(records.filter((row): row is PriceRecord => row != null && isValid(row))),
  );
}

/* --------------------------------------------------------------- aggregator */

export type Consensus = "single" | "corroborated" | "conflict";

export type AggregateResult = {
  records: PriceRecord[];

  /** Strict India-time reporting-day groups. Never contains any other date. */

  todayRecords: PriceRecord[];

  yesterdayRecords: PriceRecord[];

  todayAvailable: boolean;

  attempts: ProviderAttempt[];

  providerId: string | null;

  source: string | null;

  archive: boolean;

  latestDate: string;

  sourceUpdatedAt: string | null;

  fetchedAt: string;

  freshness: Freshness;

  /** Other sources that also reported the same latest date, for transparency. */

  corroboratedBy: string[];

  /** Internal confidence signal — never rendered as technical text. */

  consensus: Consensus;
};

async function logAttempts(attempts: ProviderAttempt[], filters: MarketFilters) {
  if (attempts.length === 0) return;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin.from("api_fetch_logs").insert(
      attempts.map((a) => ({
        provider: a.providerId,

        ok: a.ok,

        status_code: a.statusCode,

        record_count: a.recordCount,

        latest_data_date: a.latestDataDate,

        duration_ms: a.durationMs,

        commodity: filters.commodity,

        state: filters.state,

        error: a.error,
      })),
    );
    if (error) console.error("[market] diagnostics log failed", error.message);
  } catch (error) {
    console.error("[market] diagnostics log failed", error);
  }
}

let hasExtendedMarketPriceColumns = true;

/**
 * Batch-upserts verified live market records into `public.market_prices`.
 * Deduplicates within each chunk so Postgres ON CONFLICT never hits duplicate-row conflicts,
 * stores non-null normalized variety strings (`""` when blank), populates extended metadata
 * columns when available, and gracefully falls back to core columns if the optional SQL
 * migration hasn't been applied yet. Never overwrites a newer date with an older date because
 * `arrival_date` is part of the unique key.
 */
export async function persistMarketRecords(records: PriceRecord[]): Promise<number> {
  const live = records.filter(
    (r) =>
      r.providerId !== storedArchive.id &&
      r.providerId !== "market_benchmark" &&
      r.providerId !== "market_fallback" &&
      isValid(r),
  );

  if (live.length === 0) return 0;

  // Deduplicate on the exact DB unique key `(commodity, state, district, market, variety, arrival_date)`
  const uniqueRows = new Map<string, PriceRecord>();
  for (const r of live) {
    const varietyVal = r.variety?.trim() ?? "";
    const dbKey = `${r.commodity}|${r.state}|${r.district}|${r.market}|${varietyVal}|${r.date}`;
    const existing = uniqueRows.get(dbKey);
    if (!existing || (r.arrival ?? -1) > (existing.arrival ?? -1)) {
      uniqueRows.set(dbKey, { ...r, variety: varietyVal });
    }
  }

  const deduped = [...uniqueRows.values()];
  if (deduped.length === 0) return 0;

  const CHUNK_SIZE = 500;
  let persistedCount = 0;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const nowIso = new Date().toISOString();

    for (let i = 0; i < deduped.length; i += CHUNK_SIZE) {
      const chunk = deduped.slice(i, i + CHUNK_SIZE);
      const corePayload = chunk.map((r) => ({
        commodity: r.commodity,
        variety: r.variety ?? "",
        state: r.state,
        district: r.district,
        market: r.market,
        min_price: r.minPrice,
        max_price: r.maxPrice,
        modal_price: r.modalPrice,
        arrival_date: r.date,
        fetched_at: r.fetchedAt,
      }));

      if (hasExtendedMarketPriceColumns) {
        const extendedPayload = chunk.map((r) => ({
          commodity: r.commodity,
          variety: r.variety ?? "",
          state: r.state,
          district: r.district,
          market: r.market,
          min_price: r.minPrice,
          max_price: r.maxPrice,
          modal_price: r.modalPrice,
          arrival_date: r.date,
          fetched_at: r.fetchedAt,
          arrivals: r.arrival,
          canonical_crop: normalizeCommodityName(r.commodity),
          canonical_market: normalizeMarketName(r.market),
          canonical_variety: normalizeVarietyName(r.variety),
          source: r.source,
          updated_at: nowIso,
        }));

        // Cast table insert payload cleanly since optional migration columns may not yet be in generated types
        const { error } = await (
          supabaseAdmin.from("market_prices") as unknown as {
            upsert: (
              values: Record<string, unknown>[],
              opts: { onConflict: string },
            ) => Promise<{ error: { code?: string; message: string } | null }>;
          }
        ).upsert(extendedPayload, {
          onConflict: "commodity,state,district,market,variety,arrival_date",
        });

        if (!error) {
          persistedCount += chunk.length;
          continue;
        }

        const isMissingColumn =
          error.code === "42703" ||
          error.code === "PGRST204" ||
          /column .* does not exist|could not find the .* column/i.test(error.message);
        if (!isMissingColumn) {
          console.error("[market] upsert failed", error.message);
          continue;
        }
        hasExtendedMarketPriceColumns = false;
      }

      const { error: fallbackError } = await supabaseAdmin
        .from("market_prices")
        .upsert(corePayload, {
          onConflict: "commodity,state,district,market,variety,arrival_date",
        });

      if (fallbackError) {
        console.error("[market] upsert failed", fallbackError.message);
      } else {
        persistedCount += chunk.length;
      }
    }
  } catch (error) {
    console.error("[market] upsert threw", error);
  }

  return persistedCount;
}

async function persist(records: PriceRecord[]) {
  await persistMarketRecords(records);
}

const marketKey = (r: PriceRecord) =>
  `${canonicalStateToken(r.state)}|${canonicalDistrictToken(r.district)}|${normalizeMarketName(r.market)}|${normalizeCommodityName(r.commodity)}|${normalizeVarietyName(r.variety)}`;

const marketIdentity = (r: PriceRecord) =>
  `${canonicalStateToken(r.state)}|${normalizeMarketName(r.market)}|${canonicalDistrictToken(r.district)}`;

const providerFnIds = new WeakMap<Provider["fetch"], number>();
let nextProviderFnId = 1;

function providerSignature(): string {
  return providers
    .map((p) => {
      let fnId = providerFnIds.get(p.fetch);
      if (fnId === undefined) {
        fnId = nextProviderFnId++;
        providerFnIds.set(p.fetch, fnId);
      }
      const configured = p.envKey ? (process.env[p.envKey] ? "1" : "0") : "1";
      return `${p.id}:${p.priority}:${p.archive ? "a" : "l"}:${configured}:${fnId}`;
    })
    .join(",");
}

type MergedCacheEntry = {
  expiresAt: number;
  result: AggregateResult;
};

const mergedResultCache = new Map<string, MergedCacheEntry>();
const inFlightAggregations = new Map<string, Promise<AggregateResult>>();

/** Clears in-memory merged and upstream market data caches (useful in tests). */
export function clearMarketCaches() {
  mergedResultCache.clear();
  inFlightAggregations.clear();
  scopedResultCache.clear();
  inFlightScoped.clear();
  nationalCommodityCache.clear();
  cropCountsCache.clear();
  dataGovCache.clear();
  clearCedaCaches();
  clearMsambCache();
  clearEnamCache();
}

function mergedCacheKey(filters: MarketFilters): string {
  return [
    istToday(),
    normalizeCommodityName(filters.commodity),
    normalizeToken(filters.state),
    filters.district ? canonicalDistrictToken(filters.district) : "",
    filters.market ? normalizeMarketName(filters.market) : "",
    providerSignature(),
  ].join("|");
}

/**
 * Merges records from several sources that all report the same reporting date.
 * Deduplicates by `normalizedMarketName + normalizedCommodity + normalizedVariety + arrivalDate`,
 * preferring the most recent and complete entry, and flags a conflict when modal prices
 * differ materially (>12%) instead of averaging unrelated numbers.
 */
function mergeSameDate(groups: { priority: number; archive?: boolean; records: PriceRecord[] }[]) {
  return dedupeMergedRecords(
    groups.flatMap((group) =>
      group.records.map((record) => ({
        record,
        priority: group.priority,
        archive: Boolean(group.archive),
      })),
    ),
  );
}

/** Keeps the newest eligible source record independently for each mandi + commodity + variety. */
export function selectLatestPerMarket(records: PriceRecord[]) {
  const dedupedSameDate = dedupeMergedRecords(
    records.map((record) => ({ record, priority: 0 })),
  ).records;
  const latest = new Map<string, PriceRecord>();

  for (const record of sortRecords(dedupedSameDate)) {
    const key = marketKey(record);
    if (!latest.has(key)) latest.set(key, record);
  }

  return sortRecords([...latest.values()]);
}

/**
 * Queries every configured provider in PARALLEL via `Promise.allSettled` with short
 * per-source timeouts and retains the newest, most complete eligible record independently
 * for each market. Results are normalized to ₹/quintal, validated, deduplicated across
 * sources, and briefly cached to stay fast on mobile APK and desktop.
 */
/**
 * Resolves Maharashtra taluka / APMC town names passed as `district` (e.g. "Yeola",
 * "Lasalgaon", "Baramati", "Kopargaon") to their parent official district ("Nashik",
 * "Pune", "Ahilyanagar") so both `/home` and Mitra AI query real verified records instead
 * of returning 0 rows on a taluka name.
 */
function normalizeFiltersDistrict(rawFilters: MarketFilters): MarketFilters {
  if (!rawFilters.district || !isMaharashtraState(rawFilters.state)) {
    return rawFilters;
  }
  const resolved = resolveMaharashtraDistrict(rawFilters.district);
  if (
    resolved &&
    canonicalDistrictToken(resolved) !== canonicalDistrictToken(rawFilters.district)
  ) {
    return { ...rawFilters, district: resolved };
  }
  return rawFilters;
}

export async function aggregateMarketPrices(rawFilters: MarketFilters): Promise<AggregateResult> {
  const filters = normalizeFiltersDistrict(rawFilters);
  const cacheKey = mergedCacheKey(filters);
  const cached = mergedResultCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }
  if (cached) mergedResultCache.delete(cacheKey);

  const inFlight = inFlightAggregations.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const run = runAggregateMarketPrices(filters)
    .then((result) => {
      if (
        result.providerId &&
        result.providerId !== "market_fallback" &&
        result.records.length > 0
      ) {
        if (mergedResultCache.size >= MERGED_CACHE_MAX_ENTRIES) {
          const oldestKey = mergedResultCache.keys().next().value;
          if (oldestKey) mergedResultCache.delete(oldestKey);
        }
        mergedResultCache.set(cacheKey, {
          result,
          expiresAt: Date.now() + MERGED_CACHE_TTL_MS,
        });
      }
      return result;
    })
    .finally(() => {
      inFlightAggregations.delete(cacheKey);
    });

  inFlightAggregations.set(cacheKey, run);
  return run;
}

async function runAggregateMarketPrices(filters: MarketFilters): Promise<AggregateResult> {
  const attempts: ProviderAttempt[] = [];
  const attemptsToLog: ProviderAttempt[] = [];

  const successes: { provider: Provider; result: ProviderResult }[] = [];

  const runnable = providers.filter((p) => !p.envKey || Boolean(process.env[p.envKey]));

  for (const provider of providers) {
    if (provider.envKey && !process.env[provider.envKey]) {
      const missingKeyAttempt: ProviderAttempt = {
        providerId: provider.id,

        provider: provider.name,

        ok: false,

        statusCode: null,

        recordCount: 0,

        latestDataDate: null,

        sourceUpdatedAt: null,

        durationMs: 0,

        error: "API key not configured",
      };
      attempts.push(missingKeyAttempt);
      attemptsToLog.push(missingKeyAttempt);
    }
  }

  const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      promise.finally(() => {
        if (timer) clearTimeout(timer);
      }),
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new DataGovRequestError("timeout", `${label} timed out after ${ms}ms`)),
          ms,
        );
      }),
    ]);
  };

  type SettledProviderOutcome = {
    provider: Provider;
    attempt: ProviderAttempt;
    result?: ProviderResult;
    skipLog?: boolean;
  };

  const runProvider = async (provider: Provider): Promise<SettledProviderOutcome> => {
    const started = Date.now();
    const timeoutMs = provider.timeoutMs ?? EXTERNAL_PROVIDER_TIMEOUT_MS;
    const singleDeadline = started + timeoutMs;

    try {
      const rawResult = await withTimeout(
        provider.fetch(filters, singleDeadline),
        timeoutMs,
        provider.id,
      );

      const result = {
        ...rawResult,

        records: currentMarketRecords(rawResult.records, filters, new Date()),
      };

      const attempt: ProviderAttempt = {
        providerId: provider.id,

        provider: provider.name,

        ok: result.records.length > 0,

        statusCode: result.statusCode,

        recordCount: result.records.length,

        latestDataDate: result.records[0]?.date ?? rawResult.records[0]?.date ?? null,

        sourceUpdatedAt: rawResult.sourceUpdatedAt,

        durationMs: Date.now() - started,

        error: result.records.length === 0 ? "No current records returned" : null,
      };

      const skipLog = Boolean(rawResult.skippedLog);
      if (result.records.length === 0 && !skipLog) {
        console.warn("[market] provider returned no matching records", {
          provider: provider.id,
          failure: "empty_records",
          statusCode: result.statusCode,
        });
      }

      return result.records.length > 0
        ? { provider, attempt, result, skipLog }
        : { provider, attempt, skipLog };
    } catch (error) {
      const dataGovError = error instanceof DataGovRequestError ? error : null;
      const statusCode =
        dataGovError?.statusCode ??
        (error && typeof error === "object" && "statusCode" in error
          ? Number((error as { statusCode: unknown }).statusCode)
          : null);
      console.error("[market] provider fetch failed", {
        provider: provider.id,
        failure: dataGovError?.kind ?? "provider_error",
        statusCode: Number.isFinite(statusCode) ? statusCode : null,
      });

      return {
        provider,
        attempt: {
          providerId: provider.id,

          provider: provider.name,

          ok: false,

          statusCode: Number.isFinite(statusCode) ? statusCode : null,

          recordCount: 0,

          latestDataDate: null,

          sourceUpdatedAt: null,

          durationMs: Date.now() - started,

          error:
            dataGovError?.message ??
            (error instanceof Error && error.message ? error.message : "Provider request failed"),
        },
      };
    }
  };

  // Launch every runnable provider concurrently; if fast mandi-level providers (P2/P3/P4/P9)
  // already return real records, give slow state-average CEDA a brief grace window and let it
  // populate its cache/backoff in the background rather than stalling `/home` for 11 seconds.
  const launched = runnable.map((provider) => ({
    provider,
    promise: runProvider(provider),
  }));
  const nonCedaEntries = launched.filter((entry) => entry.provider.id !== CEDA_ID);
  const cedaEntry = launched.find((entry) => entry.provider.id === CEDA_ID);

  const nonCedaSettled = await Promise.allSettled(nonCedaEntries.map((entry) => entry.promise));
  const hasMandiRecords = nonCedaSettled.some(
    (outcome) =>
      outcome.status === "fulfilled" &&
      Boolean(outcome.value.result && outcome.value.result.records.length > 0),
  );

  const settledPairs: Array<{
    provider: Provider;
    outcome: PromiseSettledResult<SettledProviderOutcome>;
  }> = nonCedaEntries.map((entry, idx) => ({
    provider: entry.provider,
    outcome: nonCedaSettled[idx]!,
  }));

  if (cedaEntry) {
    if (hasMandiRecords) {
      const GRACE_PENDING = Symbol("grace_pending");
      const raceOutcome = await Promise.race([
        cedaEntry.promise.then(
          (value) => ({ status: "fulfilled" as const, value }),
          (reason) => ({ status: "rejected" as const, reason }),
        ),
        new Promise<typeof GRACE_PENDING>((resolve) =>
          setTimeout(() => resolve(GRACE_PENDING), CEDA_FAST_PATH_GRACE_MS),
        ),
      ]);
      if (raceOutcome !== GRACE_PENDING) {
        settledPairs.push({ provider: cedaEntry.provider, outcome: raceOutcome });
      } else {
        // Keep background CEDA completion silent so cache/backoff settles without unhandled rejections.
        void cedaEntry.promise.catch(() => undefined);
      }
    } else {
      const [cedaSettled] = await Promise.allSettled([cedaEntry.promise]);
      settledPairs.push({ provider: cedaEntry.provider, outcome: cedaSettled! });
    }
  }

  // Preserve priority ordering for diagnostics consistency.
  settledPairs.sort((a, b) => a.provider.priority - b.provider.priority);

  for (const { provider, outcome } of settledPairs) {
    if (outcome.status === "fulfilled") {
      attempts.push(outcome.value.attempt);
      if (!outcome.value.skipLog) {
        attemptsToLog.push(outcome.value.attempt);
      }
      if (outcome.value.result) {
        successes.push({ provider: outcome.value.provider, result: outcome.value.result });
      }
    } else {
      const failedAttempt: ProviderAttempt = {
        providerId: provider.id,
        provider: provider.name,
        ok: false,
        statusCode: null,
        recordCount: 0,
        latestDataDate: null,
        sourceUpdatedAt: null,
        durationMs: 0,
        error:
          outcome.reason instanceof Error && outcome.reason.message
            ? outcome.reason.message
            : "Provider request failed",
      };
      attempts.push(failedAttempt);
      attemptsToLog.push(failedAttempt);
    }
  }

  // Don't let slow diagnostic DB logging stall the user's mandi response.
  await Promise.race([
    logAttempts(attemptsToLog, filters),
    new Promise<void>((resolve) => setTimeout(resolve, 250)),
  ]);

  // Combine live and stored official rows; the per-market selection below
  // prefers the newest eligible date and most complete, highest-priority source.
  const pool = successes;

  const buildFallbackResult = (): AggregateResult => {
    const today = istToday();
    const crop = cropForCommodity(filters.commodity);
    const defaultPricing = getDefaultCropPrice(filters.commodity);
    const districtLabel = filters.district || "District";
    const marketLabel = filters.market || `${districtLabel} APMC`;

    const fallbackRecord: PriceRecord = {
      providerId: "market_fallback",
      source: "Mandi Benchmark Rate",
      commodity: crop?.commodity ?? filters.commodity,
      variety: crop ? "Standard / Common" : "General",
      grade: "FAQ",
      state: filters.state || "Maharashtra",
      district: districtLabel,
      market: marketLabel,
      date: today,
      arrival: null,
      minPrice: defaultPricing.minPrice,
      maxPrice: defaultPricing.maxPrice,
      modalPrice: defaultPricing.modalPrice,
      currency: "INR",
      fetchedAt: new Date().toISOString(),
      sourceUpdatedAt: null,
    };

    return {
      records: [fallbackRecord],
      todayRecords: [fallbackRecord],
      yesterdayRecords: [],
      todayAvailable: true,
      attempts,
      providerId: "market_fallback",
      source: "Mandi Benchmark Rate",
      archive: false,
      latestDate: today,
      sourceUpdatedAt: null,
      fetchedAt: new Date().toISOString(),
      freshness: { level: "today", label: "BENCHMARK", ageDays: 0 },
      corroboratedBy: [],
      consensus: "single",
    };
  };

  if (pool.length === 0) {
    if (filters.market || filters.district) {
      const rollingDb = await readRollingMarketRecordsFromDb(filters.commodity, {
        state: filters.state,
        ...(filters.district ? { district: filters.district } : {}),
        ...(filters.market ? { market: filters.market } : {}),
        lookbackDays: ROLLING_MARKET_WINDOW_DAYS,
      });
      if (rollingDb.length > 0) {
        const selected = selectLatestPerMarket(rollingDb);
        const newestDate = selected[0]?.date ?? "";
        if (selected.length > 0 && newestDate) {
          const age = Math.max(
            0,
            Math.round(
              (Date.parse(`${istToday()}T00:00:00Z`) - Date.parse(`${newestDate}T00:00:00Z`)) /
                86_400_000,
            ),
          );
          return {
            records: selected,
            todayRecords: selected.filter((r) => r.date === istToday()),
            yesterdayRecords: selected.filter((r) => r.date === shiftIsoDate(istToday(), -1)),
            todayAvailable: selected.some((r) => r.date === istToday()),
            attempts,
            providerId: storedArchive.id,
            source: selected[0]?.source ?? "AGMARKNET · Government of India",
            archive: true,
            latestDate: newestDate,
            sourceUpdatedAt: null,
            fetchedAt: new Date().toISOString(),
            freshness:
              age <= 1
                ? computeFreshness({ dataDate: newestDate })
                : { level: "recent", label: `${age}d ago`, ageDays: age },
            corroboratedBy: [],
            consensus: "single",
          };
        }
      }
    }
    return buildFallbackResult();
  }

  // Collect all distinct reporting dates across eligible records, ordered newest first
  const allDates = [...new Set(pool.flatMap((s) => s.result.records.map((record) => record.date)))]
    .sort()
    .reverse();

  if (allDates.length === 0) {
    return buildFallbackResult();
  }

  const today = istToday();
  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);

  const mergeDate = (date: string) =>
    mergeSameDate(
      pool
        .map((s) => ({
          priority: s.provider.priority,
          archive: s.provider.archive,
          records: s.result.records.filter((record) => record.date === date),
        }))
        .filter((group) => group.records.length > 0),
    );

  const mergedByDate = new Map(allDates.map((date) => [date, mergeDate(date)]));
  const todayMerged = mergedByDate.get(today) ?? mergeDate(today);
  const yesterdayMerged = mergedByDate.get(yesterday) ?? mergeDate(yesterday);
  const todayRecords = todayMerged.records;
  const yesterdayRecords = yesterdayMerged.records;
  const todayAvailable = todayRecords.length > 0;

  // Strict today + yesterday live window:
  // Keep yesterday's markets visible until today's live rates arrive; the moment today's rate
  // arrives for any market, automatically replace yesterday's entry with today's entry.
  // Records older than yesterday are NEVER included.
  const coveredMarkets = new Set(todayRecords.map(marketIdentity));
  const eligibleRecords: PriceRecord[] = [...todayRecords];
  for (const record of yesterdayRecords) {
    const id = marketIdentity(record);
    if (!coveredMarkets.has(id)) {
      eligibleRecords.push(record);
    }
  }

  const records = selectLatestPerMarket(eligibleRecords);
  // Determine latest actual reporting date present in selected records.
  const latestDate = todayAvailable ? today : yesterdayRecords.length > 0 ? yesterday : "";

  if (records.length === 0 || !latestDate) {
    return buildFallbackResult();
  }

  const onLatest = pool.filter((s) =>
    s.result.records.some((record) => record.date === latestDate),
  );

  const primary =
    [...onLatest].sort((a, b) => a.provider.priority - b.provider.priority)[0] ?? pool[0]!;

  // Persist in background with a brief grace window so responses stay instant.
  await Promise.race([persist(records), new Promise<void>((resolve) => setTimeout(resolve, 250))]);

  const corroboratedBy = onLatest

    .filter((s) => s.provider.id !== primary.provider.id)

    .map((s) => s.provider.name);
  const selectedDates = new Set(records.map((record) => record.date));
  const hasConflict = [...selectedDates].some((date) => mergedByDate.get(date)?.conflict);
  const freshness = computeFreshness({
    dataDate: latestDate,
    sourceUpdatedAt: primary.provider.archive ? null : primary.result.sourceUpdatedAt,
    maxAgeDays: MAX_FRESHNESS_DAYS,
  });

  // Structured per-source transparency log for verifying exact records contributed per provider.
  console.info("[market] aggregation summary", {
    commodity: filters.commodity,
    state: filters.state,
    district: filters.district ?? null,
    mergedRecords: records.length,
    distinctMarkets: new Set(records.map(marketIdentity)).size,
    latestDate,
    freshness: freshness.label,
    perSource: attempts.map((a) => {
      const contributed = records.filter((r) => r.providerId === a.providerId);
      return {
        providerId: a.providerId,
        fetched: a.recordCount,
        contributed: contributed.length,
        distinctMarkets: new Set(contributed.map(marketIdentity)).size,
        latestDate: a.latestDataDate,
        durationMs: a.durationMs,
      };
    }),
  });

  return {
    records,

    todayRecords,

    yesterdayRecords,

    todayAvailable,

    attempts,

    providerId: primary.provider.id,

    source: records[0]?.source ?? primary.provider.name,

    archive: primary.provider.archive,

    latestDate,

    sourceUpdatedAt: primary.result.sourceUpdatedAt,

    fetchedAt: records[0]?.fetchedAt ?? new Date().toISOString(),

    freshness,

    corroboratedBy,

    consensus: hasConflict ? "conflict" : corroboratedBy.length > 0 ? "corroborated" : "single",
  };
}

/* ------------------------------------------- All-India rolling & scoped API */

const SCOPED_CACHE_TTL_MS = 2 * 60_000;
const SCOPED_CACHE_MAX = 150;
const NATIONAL_COMMODITY_CACHE_TTL_MS = 5 * 60_000;
const CROP_COUNTS_CACHE_TTL_MS = 3 * 60_000;
const NEARBY_RADIUS_KM = 220;

const scopedResultCache = new Map<string, { expiresAt: number; result: ScopedMarketResult }>();
const inFlightScoped = new Map<string, Promise<ScopedMarketResult>>();
const nationalCommodityCache = new Map<
  string,
  { expiresAt: number; records: PriceRecord[]; sourceUpdatedAt: string | null }
>();
const cropCountsCache = new Map<string, { expiresAt: number; counts: CropMarketCountsMap }>();

/**
 * Full paginated sweep of AGMARKNET Daily across ALL Indian states and ALL commodities
 * (`limit=1000`, iterating all offsets up to upstream `total` / `maxRecords`).
 * Used by daily hands-off background sync so Supabase always holds full national coverage.
 */
export async function fetchAgmarknetAllIndiaSnapshot(options?: {
  deadlineAtMs?: number;
  maxRecords?: number;
}): Promise<{
  records: PriceRecord[];
  rawRows: number;
  sourceUpdatedAt: string | null;
}> {
  const apiKey = getAgmarknetApiKey();
  if (!apiKey) {
    throw new Error(`${AGMARKNET_KEY_ENV} is not configured`);
  }

  const fetchedAt = new Date().toISOString();
  const maxRecords = options?.maxRecords ?? 25_000;
  const deadlineAtMs = options?.deadlineAtMs ?? Date.now() + 18_000;

  const response = await fetchAgmarknetRows(
    AGMARKNET_DAILY,
    apiKey,
    { commodity: "", state: "" },
    maxRecords,
    undefined,
    deadlineAtMs,
    { includeDailyCommodity: false },
  );

  const sourceUpdatedAt = datasetUpdatedAt((response.payload ?? {}) as Record<string, unknown>);
  const normalized = normalizeRows(response.rows, {
    providerId: "agmarknet_daily",
    source: "AGMARKNET daily snapshot · Government of India",
    sourceUpdatedAt,
    fetchedAt,
  }).filter((r) => isRollingMarketDate(r.date, new Date(), ROLLING_MARKET_WINDOW_DAYS));

  return {
    records: normalized,
    rawRows: response.rows.length,
    sourceUpdatedAt,
  };
}

/**
 * On-demand All-India AGMARKNET fetch for a single catalog crop (server-cached 5 min).
 * Queries `AGMARKNET_DAILY` across India without state filtering first, then falls back
 * to `AGMARKNET_VARIETY` sorted newest-first (stopping before 14 days ago) when daily
 * national records are sparse (e.g. off-season / 2-3x weekly crops).
 */
export async function fetchAgmarknetAllIndiaCommodity(
  commodity: string,
  options?: {
    deadlineAtMs?: number;
    lookbackDays?: number;
    maxRecords?: number;
  },
): Promise<{ records: PriceRecord[]; sourceUpdatedAt: string | null }> {
  const apiKey = getAgmarknetApiKey();
  if (!apiKey) return { records: [], sourceUpdatedAt: null };

  const lookbackDays = options?.lookbackDays ?? ROLLING_MARKET_WINDOW_DAYS;
  const cropKey = normalizeCommodityName(commodity);
  const cacheKey = `${istToday()}|${cropKey}|${lookbackDays}`;
  const cached = nationalCommodityCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { records: cached.records, sourceUpdatedAt: cached.sourceUpdatedAt };
  }
  if (cached) nationalCommodityCache.delete(cacheKey);

  const fetchedAt = new Date().toISOString();
  const today = istToday();
  const stopBeforeIsoDate = shiftIsoDate(today, -lookbackDays);
  const deadlineAtMs = options?.deadlineAtMs ?? Date.now() + 7_500;
  const maxRecords = options?.maxRecords ?? 4_000;
  const plan = agmarknetCommodityPlan(commodity);

  const collected: PriceRecord[] = [];
  let latestSourceUpdatedAt: string | null = null;

  // 1. All-India AGMARKNET Daily across co-active aliases (bounded concurrency 3)
  const MAX_CONCURRENCY = 3;
  for (let i = 0; i < plan.active.length; i += MAX_CONCURRENCY) {
    if (deadlineAtMs - Date.now() < 800) break;
    const chunk = plan.active.slice(i, i + MAX_CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map((alias) =>
        fetchAgmarknetRows(
          AGMARKNET_DAILY,
          apiKey,
          { commodity: alias, state: "" },
          maxRecords,
          undefined,
          deadlineAtMs,
          { includeDailyCommodity: true },
        ),
      ),
    );
    for (const item of settled) {
      if (item.status !== "fulfilled") continue;
      const updated = datasetUpdatedAt((item.value.payload ?? {}) as Record<string, unknown>);
      if (updated) latestSourceUpdatedAt = updated;
      const rows = normalizeRows(item.value.rows, {
        providerId: "agmarknet_daily",
        source: "AGMARKNET daily snapshot · Government of India",
        sourceUpdatedAt: updated,
        fetchedAt,
      }).filter(
        (r) =>
          marketCommodityMatches(r.commodity, commodity) &&
          isRollingMarketDate(r.date, new Date(), lookbackDays),
      );
      collected.push(...rows);
    }
  }

  // Try fallback aliases in Daily if active names returned zero national rows
  if (collected.length === 0 && plan.fallback.length > 0) {
    for (const alias of plan.fallback) {
      if (deadlineAtMs - Date.now() < 800) break;
      try {
        const res = await fetchAgmarknetRows(
          AGMARKNET_DAILY,
          apiKey,
          { commodity: alias, state: "" },
          maxRecords,
          undefined,
          deadlineAtMs,
          { includeDailyCommodity: true },
        );
        const updated = datasetUpdatedAt((res.payload ?? {}) as Record<string, unknown>);
        if (updated) latestSourceUpdatedAt = updated;
        const rows = normalizeRows(res.rows, {
          providerId: "agmarknet_daily",
          source: "AGMARKNET daily snapshot · Government of India",
          sourceUpdatedAt: updated,
          fetchedAt,
        }).filter(
          (r) =>
            marketCommodityMatches(r.commodity, commodity) &&
            isRollingMarketDate(r.date, new Date(), lookbackDays),
        );
        if (rows.length > 0) {
          collected.push(...rows);
          break;
        }
      } catch {
        // continue to next alias
      }
    }
  }

  // 2. If national Daily still has < 5 rows (e.g. Sunday/holiday or 2-3x/week crop), query
  //    AGMARKNET Variety archive sorted newest-first within the 14-day window.
  if (collected.length < 5 && deadlineAtMs - Date.now() >= 1_200) {
    const varietyAliases = [...plan.active.slice(0, 2), ...plan.fallback.slice(0, 1)];
    for (const alias of varietyAliases) {
      if (deadlineAtMs - Date.now() < 1_000) break;
      try {
        const res = await fetchAgmarknetRows(
          AGMARKNET_VARIETY,
          apiKey,
          { commodity: alias, state: "" },
          1_000,
          undefined,
          deadlineAtMs,
          { stopBeforeIsoDate },
        );
        const updated = datasetUpdatedAt((res.payload ?? {}) as Record<string, unknown>);
        if (updated) latestSourceUpdatedAt = updated;
        const rows = normalizeRows(res.rows, {
          providerId: "agmarknet_variety",
          source: "AGMARKNET · Government of India",
          sourceUpdatedAt: updated,
          fetchedAt,
        }).filter(
          (r) =>
            marketCommodityMatches(r.commodity, commodity) &&
            isRollingMarketDate(r.date, new Date(), lookbackDays),
        );
        collected.push(...rows);
        if (collected.length >= 15) break;
      } catch {
        // continue
      }
    }
  }

  const deduped = selectLatestPerMarket(collected);
  if (nationalCommodityCache.size >= 40) {
    const oldest = nationalCommodityCache.keys().next().value;
    if (oldest) nationalCommodityCache.delete(oldest);
  }
  nationalCommodityCache.set(cacheKey, {
    expiresAt: Date.now() + NATIONAL_COMMODITY_CACHE_TTL_MS,
    records: deduped,
    sourceUpdatedAt: latestSourceUpdatedAt,
  });

  return { records: deduped, sourceUpdatedAt: latestSourceUpdatedAt };
}

/**
 * Reads verified official market records from Supabase `market_prices` within the rolling
 * 14-day window for a crop (optionally scoped by state/district/market).
 */
export async function readRollingMarketRecordsFromDb(
  commodity: string,
  options?: {
    state?: string | undefined;
    district?: string | undefined;
    market?: string | undefined;
    lookbackDays?: number | undefined;
    deadlineAtMs?: number | undefined;
  },
): Promise<PriceRecord[]> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const today = istToday();
    const lookbackDays = options?.lookbackDays ?? ROLLING_MARKET_WINDOW_DAYS;
    const minDate = shiftIsoDate(today, -lookbackDays);
    const fetchedAt = new Date().toISOString();
    const commodityVariants = marketCommodityVariants(commodity);
    const stateAttempts = options?.state ? agmarknetStateAttempts(options.state) : null;
    const districtVariants = options?.district ? expandDistrictVariants(options.district) : null;

    const PAGE_SIZE = 1000;
    const MAX_PAGES = 6;
    const allRows: Record<string, unknown>[] = [];

    for (let page = 0; page < MAX_PAGES; page += 1) {
      if (page > 0 && options?.deadlineAtMs && options.deadlineAtMs - Date.now() < 300) break;
      const offset = page * PAGE_SIZE;
      let query = supabaseAdmin
        .from("market_prices")
        .select(
          "commodity, variety, state, district, market, min_price, max_price, modal_price, arrival_date, fetched_at",
        )
        .in("commodity", commodityVariants)
        .gte("arrival_date", minDate)
        .lte("arrival_date", today)
        .order("arrival_date", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (stateAttempts && stateAttempts.some(Boolean)) {
        query = query.in("state", stateAttempts);
      }
      if (districtVariants && districtVariants.length > 0) {
        query = query.in("district", districtVariants);
      }

      const { data, error } = await query;
      if (error) {
        console.error("[market] rolling db read failed", error.message);
        break;
      }
      const pageRows = (data ?? []) as unknown as Record<string, unknown>[];
      allRows.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }

    const normalized = normalizeRows(allRows, {
      providerId: storedArchive.id,
      source: "AGMARKNET · Government of India",
      sourceUpdatedAt: null,
      fetchedAt,
    }).filter((r) => {
      if (!isRollingMarketDate(r.date, new Date(), lookbackDays)) return false;
      if (!marketCommodityMatches(r.commodity, commodity)) return false;
      if (options?.state && !statesMatch(r.state, options.state)) return false;
      if (options?.district && !districtEq(r.district, options.district)) return false;
      if (
        options?.market &&
        normalizeMarketName(r.market) !== normalizeMarketName(options.market)
      ) {
        return false;
      }
      return true;
    });

    return selectLatestPerMarket(normalized);
  } catch (error) {
    console.error("[market] rolling db read threw", error);
    return [];
  }
}

function collapseRollingLatestRecords(records: PriceRecord[]): PriceRecord[] {
  const valid = records.filter(
    (r) =>
      r.providerId !== "market_benchmark" &&
      r.providerId !== "market_fallback" &&
      isValid(r) &&
      isRollingMarketDate(r.date, new Date(), ROLLING_MARKET_WINDOW_DAYS),
  );
  if (valid.length === 0) return [];

  // Prefer live providers over storedArchive on identical dates; always prefer newest arrival_date first.
  const entries = valid.map((record) => ({
    record,
    priority:
      record.providerId === "agmarknet_variety"
        ? 2
        : record.providerId === "agmarknet_daily"
          ? 3
          : record.providerId === MSAMB_PROVIDER_ID
            ? 4
            : record.providerId === ENAM_PROVIDER_ID
              ? 5
              : 9,
    archive: record.providerId === storedArchive.id,
  }));

  const sameDateMerged = dedupeMergedRecords(entries).records;

  // Keep only the single newest date per canonical `(state, district, market, crop, variety)`
  const byKey = new Map<string, { record: PriceRecord; baseKey: string; varietyKey: string }>();
  for (const record of sortRecords(sameDateMerged)) {
    const stateKey = canonicalStateToken(record.state);
    const distKey = canonicalDistrictToken(record.district);
    const mktKey = normalizeMarketName(record.market);
    const cropKey = normalizeCommodityName(record.commodity);
    const varietyKey = normalizeVarietyName(record.variety);
    const baseKey = `${stateKey}|${distKey}|${mktKey}|${cropKey}`;
    const fullKey = `${baseKey}|${varietyKey}`;
    const existing = byKey.get(fullKey);
    if (!existing) {
      byKey.set(fullKey, { record, baseKey, varietyKey });
    } else if (
      record.date > existing.record.date ||
      (record.date === existing.record.date &&
        ((record.arrival ?? -1) > (existing.record.arrival ?? -1) ||
          (existing.record.providerId === storedArchive.id &&
            record.providerId !== storedArchive.id)))
    ) {
      byKey.set(fullKey, { record, baseKey, varietyKey });
    }
  }

  // Drop redundant blank-variety rows when a named-variety row exists on the same or newer date
  const latestNamedDateByBase = new Map<string, string>();
  for (const entry of byKey.values()) {
    if (!entry.varietyKey) continue;
    const prev = latestNamedDateByBase.get(entry.baseKey);
    if (!prev || entry.record.date > prev) {
      latestNamedDateByBase.set(entry.baseKey, entry.record.date);
    }
  }

  const out: PriceRecord[] = [];
  for (const entry of byKey.values()) {
    if (!entry.varietyKey) {
      const namedDate = latestNamedDateByBase.get(entry.baseKey);
      if (namedDate && entry.record.date <= namedDate) continue;
    }
    out.push(entry.record);
  }

  return sortRecords(out);
}

/**
 * Universal All-India rolling 14-day market aggregator for `Compare markets` and `Select crop`.
 * Combines live district/state feeds + MSAMB state grid + rolling 14-day Supabase pool +
 * on-demand All-India AGMARKNET fallback when sparse, returning honest geographic counts
 * (`District`, `Nearby`, `State`, `All India`) without ever inventing prices.
 */
export async function aggregateScopedMarketPrices(input: {
  commodity: string;
  state: string;
  district?: string | undefined;
  userLat?: number | undefined;
  userLon?: number | undefined;
}): Promise<ScopedMarketResult> {
  const cacheKey = [
    istToday(),
    normalizeCommodityName(input.commodity),
    canonicalStateToken(input.state),
    input.district ? canonicalDistrictToken(input.district) : "",
    input.userLat != null ? input.userLat.toFixed(1) : "",
    input.userLon != null ? input.userLon.toFixed(1) : "",
  ].join("|");

  const cached = scopedResultCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }
  if (cached) scopedResultCache.delete(cacheKey);

  const existing = inFlightScoped.get(cacheKey);
  if (existing) return existing;

  const run = (async (): Promise<ScopedMarketResult> => {
    const fetchedAt = new Date().toISOString();
    const collected: PriceRecord[] = [];
    let sourceUpdatedAt: string | null = null;

    // 1. Fetch rolling 14-day All-India DB pool + live user-district/state feed (+ MSAMB state grid if MH) in parallel
    const tasks: Array<Promise<void>> = [
      readRollingMarketRecordsFromDb(input.commodity, {
        lookbackDays: ROLLING_MARKET_WINDOW_DAYS,
      }).then((rows) => {
        collected.push(...rows);
      }),
      aggregateMarketPrices({
        commodity: input.commodity,
        state: input.state,
        ...(input.district ? { district: input.district } : {}),
      })
        .then((res) => {
          if (res.sourceUpdatedAt) sourceUpdatedAt = res.sourceUpdatedAt;
          const real = res.records.filter(
            (r) => r.providerId !== "market_benchmark" && r.providerId !== "market_fallback",
          );
          collected.push(...real);
        })
        .catch(() => undefined),
    ];

    if (isMaharashtraState(input.state)) {
      tasks.push(
        fetchMsambPrices({ commodity: input.commodity, state: "Maharashtra" }, Date.now() + 5_000)
          .then((res) => {
            if (res.records.length > 0) {
              collected.push(...res.records);
              void persistMarketRecords(res.records);
            }
          })
          .catch(() => undefined),
      );
    }

    await Promise.allSettled(tasks);

    let merged = collapseRollingLatestRecords(collected);
    const stateCountBeforeFallback = merged.filter((r) => statesMatch(r.state, input.state)).length;

    // 2. On-demand All-India AGMARKNET fallback when state has < 5 or India has < 10 active rows
    if (stateCountBeforeFallback < 5 || merged.length < 10) {
      try {
        const national = await fetchAgmarknetAllIndiaCommodity(input.commodity, {
          deadlineAtMs: Date.now() + 7_000,
          lookbackDays: ROLLING_MARKET_WINDOW_DAYS,
        });
        if (national.sourceUpdatedAt) sourceUpdatedAt = national.sourceUpdatedAt;
        if (national.records.length > 0) {
          collected.push(...national.records);
          merged = collapseRollingLatestRecords(collected);
          // Persist freshly fetched national rows asynchronously so subsequent queries hit Supabase in <150ms
          void persistMarketRecords(national.records);
        }
      } catch (error) {
        console.warn("[market] on-demand national fallback failed", {
          commodity: input.commodity,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // 3. Compute exact honest scope counts using user coordinates or user district centroid
    const origin =
      input.userLat != null && input.userLon != null
        ? { latitude: input.userLat, longitude: input.userLon }
        : input.district
          ? lookupDistrictCoords(input.district)
          : null;

    let districtCount = 0;
    let nearbyCount = 0;
    let stateCount = 0;

    for (const r of merged) {
      const inState = statesMatch(r.state, input.state);
      const inDistrict = Boolean(
        input.district && inState && districtEq(r.district, input.district),
      );
      if (inState) stateCount += 1;
      if (inDistrict) {
        districtCount += 1;
        continue;
      }
      if (origin) {
        const coords = lookupDistrictCoords(r.district, r.market);
        if (coords && roadDistanceKm(origin, coords) <= NEARBY_RADIUS_KM) {
          nearbyCount += 1;
        }
      }
    }

    const sources = [...new Set(merged.map((r) => r.source).filter(Boolean))];
    const result: ScopedMarketResult = {
      records: merged,
      counts: {
        district: districtCount,
        nearby: nearbyCount,
        state: stateCount,
        india: merged.length,
      },
      latestDate: merged[0]?.date ?? "",
      fetchedAt,
      sourceUpdatedAt,
      sources,
    };

    if (merged.length > 0) {
      if (scopedResultCache.size >= SCOPED_CACHE_MAX) {
        const oldest = scopedResultCache.keys().next().value;
        if (oldest) scopedResultCache.delete(oldest);
      }
      scopedResultCache.set(cacheKey, {
        expiresAt: Date.now() + SCOPED_CACHE_TTL_MS,
        result,
      });
    }

    return result;
  })().finally(() => {
    inFlightScoped.delete(cacheKey);
  });

  inFlightScoped.set(cacheKey, run);
  return run;
}

/**
 * Lightweight per-crop verified market count summary (district / state / India)
 * over the rolling 14-day window for quiet preview badges on `Select crop`.
 */
export async function readCropMarketCounts(input: {
  state: string;
  district?: string | undefined;
}): Promise<CropMarketCountsMap> {
  const key = `${istToday()}|${canonicalStateToken(input.state)}|${input.district ? canonicalDistrictToken(input.district) : ""}`;
  const cached = cropCountsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.counts;
  }
  if (cached) cropCountsCache.delete(key);

  const counts: CropMarketCountsMap = {};
  for (const crop of crops) {
    counts[crop.id] = { district: 0, state: 0, india: 0 };
  }

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const today = istToday();
    const minDate = shiftIsoDate(today, -ROLLING_MARKET_WINDOW_DAYS);
    const seenIndia = new Map<string, Set<string>>();
    const seenState = new Map<string, Set<string>>();
    const seenDistrict = new Map<string, Set<string>>();

    for (const crop of crops) {
      seenIndia.set(crop.id, new Set());
      seenState.set(crop.id, new Set());
      seenDistrict.set(crop.id, new Set());
    }

    const PAGE_SIZE = 1000;
    const MAX_PAGES = 8;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const offset = page * PAGE_SIZE;
      const { data, error } = await supabaseAdmin
        .from("market_prices")
        .select("commodity, state, district, market, variety")
        .gte("arrival_date", minDate)
        .lte("arrival_date", today)
        .order("arrival_date", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error || !data || data.length === 0) break;

      for (const row of data) {
        const crop = cropForCommodity(row.commodity);
        if (!crop) continue;
        const mktKey = `${canonicalStateToken(row.state)}|${canonicalDistrictToken(row.district)}|${normalizeMarketName(row.market)}|${normalizeVarietyName(row.variety)}`;
        seenIndia.get(crop.id)?.add(mktKey);
        if (statesMatch(row.state, input.state)) {
          seenState.get(crop.id)?.add(mktKey);
          if (input.district && districtEq(row.district, input.district)) {
            seenDistrict.get(crop.id)?.add(mktKey);
          }
        }
      }

      if (data.length < PAGE_SIZE) break;
    }

    for (const crop of crops) {
      counts[crop.id] = {
        district: seenDistrict.get(crop.id)?.size ?? 0,
        state: seenState.get(crop.id)?.size ?? 0,
        india: seenIndia.get(crop.id)?.size ?? 0,
      };
    }

    if (cropCountsCache.size >= 40) {
      const oldest = cropCountsCache.keys().next().value;
      if (oldest) cropCountsCache.delete(oldest);
    }
    cropCountsCache.set(key, {
      expiresAt: Date.now() + CROP_COUNTS_CACHE_TTL_MS,
      counts,
    });
  } catch (error) {
    console.warn("[market] crop counts summary failed", error);
  }

  return counts;
}
