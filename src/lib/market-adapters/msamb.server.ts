/**
 * Official MSAMB (Maharashtra State Agricultural Marketing Board) adapter.
 *
 * Fetches live daily APMC arrivals and wholesale prices published directly by
 * Maharashtra APMCs on https://www.msamb.com/ApmcDetail/APMCPriceInformation.
 *
 * Only runs for Maharashtra queries; non-Maharashtra queries return empty
 * immediately with zero network traffic. Never invents prices or districts.
 */

import { cropForCommodity, marketCommodityVariants } from "../market-commodity";
import {
  isRecentTradingDate,
  istToday,
  MAX_FRESHNESS_DAYS,
  RECENT_TRADING_WINDOW_DAYS,
} from "../market-freshness";
import type { MarketFilters, PriceRecord } from "../market-types";
import {
  canonicalizeMaharashtraDistrict,
  cleanVarietyLabel,
  isMaharashtraState,
  matchesOptionalDistrict,
  normalizeMarketName,
  normalizePriceToQuintal,
  normalizeToken,
  resolveMaharashtraDistrict,
  toTitleCase,
} from "./normalize.server";

export const MSAMB_PROVIDER_ID = "msamb_apmc";
export const MSAMB_SOURCE_LABEL = "MSAMB · Maharashtra APMC";

const MSAMB_ORIGIN = "https://www.msamb.com";
const MSAMB_LOOKUPS_TTL_MS = 6 * 3600_000;
const MSAMB_GRID_CACHE_TTL_MS = 5 * 60_000;
const MSAMB_GRID_CACHE_MAX = 50;
const MSAMB_DEFAULT_TIMEOUT_MS = 6_000;

const MSAMB_HEADERS: Record<string, string> = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  cookie: "kcsremuser=Language=E",
  "x-requested-with": "XMLHttpRequest",
  referer: `${MSAMB_ORIGIN}/ApmcDetail/APMCPriceInformation`,
  accept: "application/json, text/html, */*; q=0.01",
};

/**
 * Verified official MSAMB CommodityCode mappings for MarketMitra's 18 catalog crops.
 * Lets MSAMB fetch the price grid in a single HTTP round-trip on cold start instead
 * of blocking on an extra directory call first; unlisted crops fall back to live lookup.
 */
const MSAMB_KNOWN_COMMODITY_CODES: Record<string, MsambCommodity[]> = {
  onion: [{ code: "08035", name: "ONION" }],
  tomato: [{ code: "08071", name: "TOMATO" }],
  potato: [{ code: "08007", name: "POTATO" }],
  wheat: [
    { code: "02009", name: "WHEAT(HUSKED)" },
    { code: "02012", name: "WHEAT(UNHUSKED)" },
  ],
  paddy: [
    { code: "02007", name: "PADDY-UNHUSKED" },
    { code: "02023", name: "RICE(PADDY-HUS)" },
  ],
  cotton: [{ code: "01001", name: "COTTON" }],
  soyabean: [{ code: "04017", name: "SOYABEAN" }],
  maize: [
    { code: "02015", name: "MAIZE" },
    { code: "08046", name: "MAIZE(CORN.)" },
  ],
  bajra: [{ code: "02002", name: "BAJRI" }],
  jowar: [{ code: "02011", name: "SORGUM(JAWAR)" }],
  tur: [{ code: "03020", name: "PIGEON PEA (Tur)" }],
  gram: [{ code: "03006", name: "GRAM" }],
  groundnut: [
    { code: "04003", name: "GROUND NUT PODS (DRY)" },
    { code: "08085", name: "GROUNDNUT PODS (WET)" },
  ],
  sugarcane: [{ code: "06003", name: "SUGAR-CANE" }],
  grapes: [{ code: "07008", name: "GRAPES" }],
  banana: [
    { code: "07014", name: "BANANA" },
    { code: "08040", name: "BANANA(RAW)" },
  ],
  chilli: [{ code: "10013", name: "GREEN CHILI" }],
  turmeric: [{ code: "10006", name: "TURMERIC" }],
};

/**
 * Verified MSAMB English commodity names per MarketMitra catalog crop id,
 * ordered by primary match preference so generic crops never collide with
 * specialty variants (e.g. Tomato vs Cherry Tomato, Potato vs Sweet Potato).
 */
const MSAMB_CATALOG_ALIASES: Record<string, string[]> = {
  onion: ["ONION"],
  tomato: ["TOMATO"],
  potato: ["POTATO"],
  wheat: ["WHEAT(HUSKED)", "WHEAT(UNHUSKED)"],
  paddy: ["PADDY-UNHUSKED", "RICE(PADDY-HUS)"],
  cotton: ["COTTON"],
  soyabean: ["SOYABEAN", "SOYBEAN"],
  maize: ["MAIZE", "MAIZE(CORN.)"],
  bajra: ["BAJRI", "BAJRA"],
  jowar: ["SORGUM(JAWAR)", "SORGHUM(JAWAR)", "JAWAR", "JOWAR"],
  tur: ["PIGEON PEA (Tur)", "TUR", "ARHAR"],
  gram: ["GRAM", "BENGAL GRAM"],
  groundnut: ["GROUND NUT PODS (DRY)", "GROUNDNUT PODS (WET)", "GROUNDNUT"],
  sugarcane: ["SUGAR-CANE", "SUGARCANE"],
  grapes: ["GRAPES"],
  banana: ["BANANA", "BANANA(RAW)"],
  chilli: ["GREEN CHILI", "GREEN CHILLI"],
  turmeric: ["TURMERIC"],
};

type MsambCommodity = {
  code: string;
  name: string;
};

type MsambLookupCache = {
  at: number;
  commodities: MsambCommodity[];
  apmcToDistrict: Map<string, string>;
};

let lookupCache: MsambLookupCache | null = null;
let profileDirectoryCache: { at: number; map: Map<string, string> } | null = null;

type GridCacheEntry = {
  expiresAt: number;
  html: string;
  statusCode: number;
};

const gridCache = new Map<string, GridCacheEntry>();

export function clearMsambCache() {
  lookupCache = null;
  profileDirectoryCache = null;
  gridCache.clear();
}

function isTransientMsambReset(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") return false;
  if (error instanceof TypeError) return true;
  const code =
    error.cause && typeof error.cause === "object"
      ? (error.cause as { code?: unknown }).code
      : undefined;
  return (
    code === "ECONNRESET" ||
    code === "UND_ERR_SOCKET" ||
    code === "ECONNABORTED" ||
    code === "EPIPE"
  );
}

async function msambFetch(
  url: string,
  headers: Record<string, string>,
  deadlineAtMs?: number,
  fallbackTimeoutMs = MSAMB_DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const effectiveDeadline = deadlineAtMs ?? Date.now() + fallbackTimeoutMs;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const remaining = effectiveDeadline - Date.now();
    if (remaining <= 150 && attempt > 0) {
      throw new Error("MSAMB request budget exhausted");
    }
    const timeoutMs = Math.max(200, Math.min(fallbackTimeoutMs, remaining));
    try {
      return await fetch(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (attempt === 0 && isTransientMsambReset(error) && effectiveDeadline - Date.now() > 600) {
        await new Promise<void>((resolve) => setTimeout(resolve, 120));
        continue;
      }
      throw error;
    }
  }
  throw new Error("MSAMB request failed");
}

function decodeHtmlText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function parseDmyToIso(raw: string): string {
  const match = raw.trim().match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (!match) return "";
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return "";
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function parseNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Resolves a requested commodity to matching MSAMB commodity codes.
 * Exported for unit testing.
 */
export function resolveMsambCommodityCodes(
  requestedCommodity: string,
  catalog: MsambCommodity[],
): MsambCommodity[] {
  const crop = cropForCommodity(requestedCommodity);
  const preferredNames = [
    ...(crop ? (MSAMB_CATALOG_ALIASES[crop.id] ?? []) : []),
    ...marketCommodityVariants(requestedCommodity),
  ];

  const byNorm = new Map<string, MsambCommodity>();
  for (const item of catalog) {
    const token = normalizeToken(item.name);
    if (token && !byNorm.has(token)) {
      byNorm.set(token, item);
    }
  }

  const matched: MsambCommodity[] = [];
  const seenCodes = new Set<string>();

  for (const name of preferredNames) {
    const hit = byNorm.get(normalizeToken(name));
    if (hit && !seenCodes.has(hit.code)) {
      seenCodes.add(hit.code);
      matched.push(hit);
    }
  }

  return matched;
}

/**
 * Parses MSAMB `DataGridBind` HTML table rows into normalized MarketMitra
 * `PriceRecord[]` with prices converted to ₹/quintal and official ISO dates.
 * Exported for unit testing.
 */
export function parseMsambGridHtml(
  html: string,
  options: {
    commodity: string;
    fetchedAt: string;
    apmcToDistrict?: ReadonlyMap<string, string>;
    now?: Date;
    maxAgeDays?: number;
  },
): PriceRecord[] {
  if (!html || html.includes("No record found")) return [];

  const now = options.now ?? new Date();
  const maxAgeDays = options.maxAgeDays ?? MAX_FRESHNESS_DAYS;
  const today = istToday(now);
  const cutoffDate = new Date(`${today}T00:00:00Z`);
  cutoffDate.setUTCDate(cutoffDate.getUTCDate() - (maxAgeDays + 1));
  const cutoffIso = cutoffDate.toISOString().slice(0, 10);

  const canonicalCommodity = cropForCommodity(options.commodity)?.commodity ?? options.commodity;
  const records: PriceRecord[] = [];
  let currentDate = "";

  const rowPattern = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowPattern.exec(html)) !== null) {
    const inner = rowMatch[1] ?? "";
    const cells: string[] = [];
    const cellPattern = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellPattern.exec(inner)) !== null) {
      cells.push(decodeHtmlText(cellMatch[1] ?? ""));
    }

    if (cells.length === 1) {
      const iso = parseDmyToIso(cells[0] ?? "");
      if (iso) {
        currentDate = iso;
        // MSAMB grids are strictly newest-date first; stop once past freshness cutoff.
        if (iso < cutoffIso) break;
      }
      continue;
    }

    if (cells.length < 7 || !currentDate) continue;
    if (!isRecentTradingDate(currentDate, now, maxAgeDays)) continue;

    const [apmcRaw, varietyRaw, unitRaw, arrivalRaw, minRaw, maxRaw, modalRaw] = cells;
    if (!apmcRaw) continue;

    const minNum = parseNumber(minRaw ?? "");
    const maxNum = parseNumber(maxRaw ?? "");
    const modalNum = parseNumber(modalRaw ?? "");
    if (minNum === null || maxNum === null || modalNum === null) continue;

    const normalizedPrices = normalizePriceToQuintal(minNum, maxNum, modalNum, unitRaw);
    if (!normalizedPrices) continue;
    if (normalizedPrices.modalPrice > normalizedPrices.maxPrice * 1.5) continue;

    const resolvedDistrict = resolveMaharashtraDistrict(apmcRaw, options.apmcToDistrict);
    if (!resolvedDistrict) continue;

    const arrivalNum = parseNumber(arrivalRaw ?? "");
    const unitToken = normalizeToken(unitRaw ?? "");
    // Keep arrival quantity when reported in quintals (the standard MSAMB wholesale unit).
    const arrival =
      arrivalNum !== null &&
      arrivalNum > 0 &&
      (!unitToken || unitToken === "quintal" || unitToken === "qtl" || unitToken === "qui")
        ? arrivalNum
        : null;

    records.push({
      providerId: MSAMB_PROVIDER_ID,
      source: MSAMB_SOURCE_LABEL,
      commodity: canonicalCommodity,
      variety: cleanVarietyLabel(varietyRaw),
      grade: null,
      state: "Maharashtra",
      district: canonicalizeMaharashtraDistrict(resolvedDistrict),
      market: toTitleCase(apmcRaw),
      date: currentDate,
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

async function loadMsambProfileDirectory(deadlineAtMs?: number): Promise<Map<string, string>> {
  if (profileDirectoryCache && Date.now() - profileDirectoryCache.at < MSAMB_LOOKUPS_TTL_MS) {
    return profileDirectoryCache.map;
  }

  const apmcToDistrict = new Map<string, string>();
  try {
    const res = await msambFetch(
      `${MSAMB_ORIGIN}/ApmcDetail/GetDistrictForAPMCProfile`,
      {
        ...MSAMB_HEADERS,
        referer: `${MSAMB_ORIGIN}/ApmcDetail/Profile`,
      },
      deadlineAtMs,
      2_500,
    );
    if (!res.ok) return apmcToDistrict;

    const rawProfiles = (await res.json()) as unknown;
    if (Array.isArray(rawProfiles)) {
      for (const distEntry of rawProfiles) {
        if (!distEntry || typeof distEntry !== "object") continue;
        const distObj = distEntry as Record<string, unknown>;
        const rawDistrictName = String(distObj["DistrictNameE"] ?? "").trim();
        if (!rawDistrictName) continue;
        const districtName = canonicalizeMaharashtraDistrict(rawDistrictName);

        apmcToDistrict.set(normalizeToken(rawDistrictName), districtName);
        apmcToDistrict.set(normalizeToken(districtName), districtName);
        const apmcList = Array.isArray(distObj["ApmcList"]) ? distObj["ApmcList"] : [];
        for (const apmcEntry of apmcList) {
          if (!apmcEntry || typeof apmcEntry !== "object") continue;
          const apmcName = String((apmcEntry as Record<string, unknown>)["ApmcNameE"] ?? "").trim();
          if (!apmcName) continue;

          // Store exact full names (preserves district-qualified entries like
          // "Malegaon(Washim)", "Karjat(Raigad)", "Ashti (Wardha)", "Kalamb(yeotmal)").
          apmcToDistrict.set(normalizeToken(apmcName), districtName);
          apmcToDistrict.set(normalizeMarketName(apmcName), districtName);
        }
      }
    }

    if (apmcToDistrict.size > 0) {
      profileDirectoryCache = { at: Date.now(), map: apmcToDistrict };
    }
  } catch {
    // Fall back gracefully to complete built-in 35-district Maharashtra APMC map.
  }

  return apmcToDistrict;
}

async function loadMsambLookups(deadlineAtMs?: number): Promise<MsambLookupCache> {
  if (lookupCache && Date.now() - lookupCache.at < MSAMB_LOOKUPS_TTL_MS) {
    return lookupCache;
  }

  const [commoditiesResult, apmcToDistrictResult] = await Promise.allSettled([
    msambFetch(
      `${MSAMB_ORIGIN}/ApmcDetail/GetCommoditiesDistrictWisePriceInfo`,
      MSAMB_HEADERS,
      deadlineAtMs,
      2_500,
    ),
    loadMsambProfileDirectory(deadlineAtMs),
  ]);

  if (commoditiesResult.status !== "fulfilled") {
    throw new Error("MSAMB commodity directory request failed");
  }
  const commoditiesRes = commoditiesResult.value;
  if (!commoditiesRes.ok) {
    const error = new Error(
      `MSAMB commodity lookup failed (HTTP ${commoditiesRes.status})`,
    ) as Error & { statusCode: number };
    error.statusCode = commoditiesRes.status;
    throw error;
  }

  const rawCommodities = (await commoditiesRes.json()) as unknown;
  if (!Array.isArray(rawCommodities)) {
    throw new Error("MSAMB commodity lookup returned unexpected response");
  }

  const commodities: MsambCommodity[] = rawCommodities
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const obj = entry as Record<string, unknown>;
      const code = String(obj["CommodityCode"] ?? "").trim();
      const name = String(obj["CommodityNameE"] ?? obj["CommodityNameM"] ?? "").trim();
      return code && name ? { code, name } : null;
    })
    .filter((item): item is MsambCommodity => item !== null);

  if (commodities.length === 0) {
    throw new Error("MSAMB commodity directory was empty");
  }

  const apmcToDistrict =
    apmcToDistrictResult.status === "fulfilled"
      ? apmcToDistrictResult.value
      : new Map<string, string>();

  lookupCache = {
    at: Date.now(),
    commodities,
    apmcToDistrict,
  };
  return lookupCache;
}

async function fetchMsambGridHtml(
  commodityCode: string,
  deadlineAtMs?: number,
): Promise<{ html: string; statusCode: number }> {
  const cached = gridCache.get(commodityCode);
  if (cached && cached.expiresAt > Date.now()) {
    return { html: cached.html, statusCode: cached.statusCode };
  }
  if (cached) gridCache.delete(commodityCode);

  const url = `${MSAMB_ORIGIN}/ApmcDetail/DataGridBind?commodityCode=${encodeURIComponent(commodityCode)}&apmcCode=null`;
  const response = await msambFetch(url, MSAMB_HEADERS, deadlineAtMs, MSAMB_DEFAULT_TIMEOUT_MS);

  if (!response.ok) {
    const error = new Error(`MSAMB price grid responded with HTTP ${response.status}`) as Error & {
      statusCode: number;
    };
    error.statusCode = response.status;
    throw error;
  }

  const html = await response.text();
  if (gridCache.size >= MSAMB_GRID_CACHE_MAX) {
    const oldestKey = gridCache.keys().next().value;
    if (oldestKey) gridCache.delete(oldestKey);
  }
  gridCache.set(commodityCode, {
    html,
    statusCode: response.status,
    expiresAt: Date.now() + MSAMB_GRID_CACHE_TTL_MS,
  });

  return { html, statusCode: response.status };
}

const MSAMB_SPARSE_DISTRICT_MIN_MARKETS = 4;

function parseAndFilterMsambGrids(
  htmlGrids: string[],
  filters: MarketFilters,
  fetchedAt: string,
  apmcToDistrict: ReadonlyMap<string, string>,
): PriceRecord[] {
  const filterRecords = (parsed: PriceRecord[]) =>
    parsed.filter(
      (record) =>
        matchesOptionalDistrict(record.district, filters.district) &&
        (!filters.market ||
          normalizeMarketName(record.market) === normalizeMarketName(filters.market)),
    );

  const currentRecords: PriceRecord[] = [];
  for (const html of htmlGrids) {
    currentRecords.push(
      ...filterRecords(
        parseMsambGridHtml(html, {
          commodity: filters.commodity,
          fetchedAt,
          apmcToDistrict,
          maxAgeDays: MAX_FRESHNESS_DAYS,
        }),
      ),
    );
  }

  if (!filters.district) return currentRecords;

  const currentMarkets = new Set(currentRecords.map((r) => normalizeMarketName(r.market)));
  if (currentMarkets.size >= MSAMB_SPARSE_DISTRICT_MIN_MARKETS) {
    return currentRecords;
  }

  // Sparse district fallback: re-parse the already-fetched MSAMB HTML across the last 3 trading
  // days (zero extra HTTP requests) and include markets without today/yesterday rows.
  const supplemented = [...currentRecords];
  for (const html of htmlGrids) {
    const recent = filterRecords(
      parseMsambGridHtml(html, {
        commodity: filters.commodity,
        fetchedAt,
        apmcToDistrict,
        maxAgeDays: RECENT_TRADING_WINDOW_DAYS,
      }),
    );
    for (const record of recent) {
      if (!currentMarkets.has(normalizeMarketName(record.market))) {
        supplemented.push(record);
      }
    }
  }
  return supplemented;
}

/**
 * Fetches normalized Maharashtra APMC daily prices from MSAMB matching `filters`.
 */
export async function fetchMsambPrices(
  filters: MarketFilters,
  deadlineAtMs?: number,
): Promise<{ records: PriceRecord[]; sourceUpdatedAt: string | null; statusCode: number | null }> {
  if (!isMaharashtraState(filters.state)) {
    return { records: [], sourceUpdatedAt: null, statusCode: null };
  }

  const crop = cropForCommodity(filters.commodity);
  const knownMatches = crop ? MSAMB_KNOWN_COMMODITY_CODES[crop.id] : undefined;

  let matches: MsambCommodity[];
  let apmcToDistrict: Map<string, string>;

  if (knownMatches && knownMatches.length > 0) {
    // Fast path: fetch primary grid and optional APMC profile directory in parallel
    // so catalog crops complete in a single round-trip even on cold start.
    matches = knownMatches;
    const primary = matches[0]!;
    const [gridSettled, dirSettled] = await Promise.allSettled([
      fetchMsambGridHtml(primary.code, deadlineAtMs),
      loadMsambProfileDirectory(deadlineAtMs),
    ]);

    if (gridSettled.status !== "fulfilled") {
      throw gridSettled.reason;
    }

    apmcToDistrict =
      dirSettled.status === "fulfilled" ? dirSettled.value : new Map<string, string>();
    const fetchedAt = new Date().toISOString();
    const htmlGrids: string[] = [gridSettled.value.html];
    let lastStatusCode: number | null = gridSettled.value.statusCode;

    // Fetch all remaining matched commodity codes (e.g. Wheat Unhusked, Rice Paddy-Hus,
    // Groundnut wet/dry) in bounded parallel batches without slicing away any code.
    const extraMatches = matches.slice(1);
    const MAX_MSAMB_CONCURRENCY = 3;
    for (let idx = 0; idx < extraMatches.length; idx += MAX_MSAMB_CONCURRENCY) {
      if (deadlineAtMs && deadlineAtMs - Date.now() < 400) break;
      const chunk = extraMatches.slice(idx, idx + MAX_MSAMB_CONCURRENCY);
      const settledChunk = await Promise.allSettled(
        chunk.map((extra) => fetchMsambGridHtml(extra.code, deadlineAtMs)),
      );
      for (const item of settledChunk) {
        if (item.status === "fulfilled") {
          lastStatusCode = item.value.statusCode;
          htmlGrids.push(item.value.html);
        }
      }
    }

    return {
      records: parseAndFilterMsambGrids(htmlGrids, filters, fetchedAt, apmcToDistrict),
      sourceUpdatedAt: null,
      statusCode: lastStatusCode,
    };
  }

  const lookups = await loadMsambLookups(deadlineAtMs);
  matches = resolveMsambCommodityCodes(filters.commodity, lookups.commodities);
  if (matches.length === 0) {
    return { records: [], sourceUpdatedAt: null, statusCode: 200 };
  }
  apmcToDistrict = lookups.apmcToDistrict;

  const fetchedAt = new Date().toISOString();
  const htmlGrids: string[] = [];
  let lastStatusCode: number | null = 200;
  let firstError: unknown = null;

  const MAX_MSAMB_CONCURRENCY = 3;
  for (let idx = 0; idx < matches.length; idx += MAX_MSAMB_CONCURRENCY) {
    if (deadlineAtMs && deadlineAtMs - Date.now() < 350 && htmlGrids.length > 0) {
      break;
    }
    const chunk = matches.slice(idx, idx + MAX_MSAMB_CONCURRENCY);
    const settledChunk = await Promise.allSettled(
      chunk.map((match) => fetchMsambGridHtml(match.code, deadlineAtMs)),
    );
    for (const item of settledChunk) {
      if (item.status === "fulfilled") {
        lastStatusCode = item.value.statusCode;
        htmlGrids.push(item.value.html);
      } else if (!firstError) {
        firstError = item.reason;
      }
    }
  }

  if (htmlGrids.length === 0 && firstError) {
    throw firstError;
  }

  return {
    records: parseAndFilterMsambGrids(htmlGrids, filters, fetchedAt, apmcToDistrict),
    sourceUpdatedAt: null,
    statusCode: lastStatusCode,
  };
}
