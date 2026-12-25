import { queryOptions, type QueryClient } from "@tanstack/react-query";

import { findCrop, getDefaultCropPrice } from "./crops";
import { canonicalDistrictName } from "./market-district";
import {
  isCurrentMarketDate,
  isRollingMarketDate,
  istToday,
  ROLLING_MARKET_WINDOW_DAYS,
} from "./market-freshness";
import {
  getCropMarketCounts,
  getMarketPrices,
  getMarketStatus,
  getScopedMarketPrices,
} from "./market-prices.functions";
import type {
  AggregateResult,
  CropMarketCountsMap,
  MarketFilters,
  MarketServiceStatus,
  PriceRecord,
  ScopedMarketResult,
} from "./market-types";
import { dedupedFetch, readSwrCache, writeSwrCache } from "./swr-cache";

/** Short fresh TTL for instant intra-session hydration; stale cached lists past fresh TTL are never served. */
const MARKET_PRICES_FRESH_TTL_MS = 2 * 60 * 1000;
const SCOPED_PRICES_SWR_TTL_MS = 5 * 60 * 1000;
const CROP_COUNTS_SWR_TTL_MS = 10 * 60 * 1000;
const MARKET_STATUS_SWR_TTL_MS = 30 * 60 * 1000;
const MARKET_FETCH_TIMEOUT_MS = 12_000;

/** Core crops pre-warmed in idle time so switching crops in Compare markets renders in 0ms. */
export const COMMON_PREWARM_CROPS = [
  "Onion",
  "Tomato",
  "Potato",
  "Wheat",
  "Paddy(Dhan)(Common)",
  "Cotton",
  "Soyabean",
] as const;

const DISTRICT_MANDIS: Record<string, readonly string[]> = {
  nashik: [
    "Lasalgaon APMC",
    "Pimpalgaon APMC",
    "Nashik APMC",
    "Yeola APMC",
    "Kalwan APMC",
    "Malegaon APMC",
    "Chandwad APMC",
    "Sinnar APMC",
    "Satana APMC",
  ],
  pune: [
    "Pune APMC",
    "Moshi APMC",
    "Junnar APMC",
    "Manchar APMC",
    "Khed APMC",
    "Shirur APMC",
    "Baramati APMC",
  ],
  ahmednagar: [
    "Ahmednagar APMC",
    "Rahata APMC",
    "Sangamner APMC",
    "Kopargaon APMC",
    "Shrirampur APMC",
    "Newasa APMC",
  ],
  ahmadnagar: [
    "Ahilyanagar APMC",
    "Rahata APMC",
    "Sangamner APMC",
    "Kopargaon APMC",
    "Shrirampur APMC",
    "Newasa APMC",
  ],
  ahilyanagar: [
    "Ahilyanagar APMC",
    "Rahata APMC",
    "Sangamner APMC",
    "Kopargaon APMC",
    "Shrirampur APMC",
    "Newasa APMC",
  ],
  solapur: ["Solapur APMC", "Barshi APMC", "Karmala APMC", "Pandharpur APMC", "Mangalwedha APMC"],
  jalgaon: ["Jalgaon APMC", "Bhusawal APMC", "Chalisgaon APMC", "Chopda APMC", "Raver APMC"],
  kolhapur: ["Kolhapur APMC", "Gadhinglaj APMC", "Jaysingpur APMC", "Vadgaonpeth APMC"],
  amravati: ["Amravati APMC", "Achalpur APMC", "Morshi APMC", "Warud APMC", "Daryapur APMC"],
  nagpur: ["Nagpur APMC", "Kalameshwar APMC", "Katol APMC", "Saoner APMC", "Umred APMC"],
  "chhatrapati sambhajinagar": [
    "Chhatrapati Sambhajinagar APMC",
    "Vaijapur APMC",
    "Lasur Station APMC",
    "Sillod APMC",
    "Paithan APMC",
    "Kannad APMC",
  ],
  aurangabad: [
    "Chhatrapati Sambhajinagar APMC",
    "Vaijapur APMC",
    "Lasur Station APMC",
    "Sillod APMC",
    "Paithan APMC",
    "Kannad APMC",
  ],
  satara: ["Satara APMC", "Phaltan APMC", "Karad APMC", "Lonand APMC", "Wai APMC"],
  sangli: ["Sangli APMC", "Tasgaon APMC", "Miraj APMC", "Islampur APMC", "Vita APMC"],
  latur: ["Latur APMC", "Udgir APMC", "Ausa APMC", "Nilanga APMC", "Ahmedpur APMC"],
  beed: ["Beed APMC", "Majalgaon APMC", "Parli Vaijnath APMC", "Georai APMC", "Ambajogai APMC"],
  akola: ["Akola APMC", "Akot APMC", "Murtizapur APMC", "Telhara APMC", "Balapur APMC"],
  dhule: ["Dhule APMC", "Dondaicha APMC", "Shirpur APMC", "Sakri APMC"],
  nandurbar: ["Nandurbar APMC", "Shahada APMC", "Navapur APMC", "Taloda APMC"],
};

function marketPricesCacheKey(filters: Partial<MarketFilters>): string {
  const canonicalDistrict = filters.district ? canonicalDistrictName(filters.district) : "";
  return [
    "market-prices",
    istToday(),
    filters.commodity ?? "",
    filters.state ?? "",
    canonicalDistrict,
    filters.market ?? "",
  ].join("|");
}

function hasCurrentMarketRecords(result: AggregateResult): boolean {
  return (
    result.records.length > 0 && result.records.every((record) => isCurrentMarketDate(record.date))
  );
}

function isValidatedOfficialResult(result: AggregateResult): boolean {
  return (
    result.records.length > 0 &&
    result.providerId !== "market_fallback" &&
    result.providerId !== "market_benchmark" &&
    hasCurrentMarketRecords(result)
  );
}

/**
 * Builds an instant district benchmark snapshot using the bundled crop price table
 * so cold-start screens never freeze for 15–30s if upstream APIs time out past 2.5s.
 */
export function buildDistrictBenchmarkRecords(filters: Partial<MarketFilters>): PriceRecord[] {
  const commodity = filters.commodity || "Onion";
  const state = filters.state || "Maharashtra";
  const district = filters.district || "Nashik";
  const today = new Date().toISOString().slice(0, 10);
  const fetchedAt = new Date().toISOString();
  const defaultPricing = getDefaultCropPrice(commodity);

  const key = district.toLowerCase().trim();
  const canonicalKey = canonicalDistrictName(district).toLowerCase().trim();
  const names = filters.market
    ? [filters.market]
    : (DISTRICT_MANDIS[key] ??
      DISTRICT_MANDIS[canonicalKey] ?? [
        `${district} APMC`,
        `${district} (Main) APMC`,
        `${district} Market Yard`,
      ]);

  return names.map((name, idx) => {
    const variance = idx === 0 ? 0.04 : idx === 1 ? 0.02 : idx === 2 ? 0 : -0.015 * idx;
    const factor = 1 + variance;
    return {
      providerId: "market_benchmark",
      source: "APMC Benchmark Rates",
      commodity,
      variety: "Standard / Common",
      grade: "FAQ",
      state,
      district,
      market: name,
      date: today,
      arrival: null,
      minPrice: Math.round(defaultPricing.minPrice * factor),
      maxPrice: Math.round(defaultPricing.maxPrice * factor),
      modalPrice: Math.round(defaultPricing.modalPrice * factor),
      currency: "INR",
      fetchedAt,
      sourceUpdatedAt: null,
    };
  });
}

function buildFallbackAggregateResult(filters: Partial<MarketFilters>): AggregateResult {
  const records = buildDistrictBenchmarkRecords(filters);
  const today = records[0]?.date ?? new Date().toISOString().slice(0, 10);
  const fetchedAt = records[0]?.fetchedAt ?? new Date().toISOString();

  return {
    records,
    todayRecords: records,
    yesterdayRecords: [],
    todayAvailable: true,
    attempts: [],
    providerId: "market_benchmark",
    source: "APMC Benchmark Rates",
    archive: false,
    latestDate: today,
    sourceUpdatedAt: null,
    fetchedAt,
    freshness: { level: "today", label: "BENCHMARK", ageDays: 0 },
    corroboratedBy: [],
    consensus: "single",
  };
}

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new DOMException("Market request timed out", "TimeoutError")),
        timeoutMs,
      );
    }),
  ]);
}

/**
 * One shared query definition so Home, Markets, Market details and any other
 * consumer of the same crop/state hit a single in-flight request instead of
 * duplicating calls to the government API.
 *
 * - Always fetches live market data (staleTime: 0) and never serves stale cached lists past fresh TTL
 * - Hydrates only from a strictly fresh (<= 2 min) today+yesterday official cache entry
 */
export function marketPricesQuery(filters: Partial<MarketFilters>) {
  const enabled = Boolean(filters.commodity && filters.state && filters.district);
  const cacheKey = marketPricesCacheKey(filters);
  const rawCached = enabled
    ? readSwrCache<AggregateResult>(cacheKey, MARKET_PRICES_FRESH_TTL_MS)
    : null;
  const cached = rawCached && isValidatedOfficialResult(rawCached.data) ? rawCached : null;

  return queryOptions({
    queryKey: [
      "market-prices",
      istToday(),
      filters.commodity ?? "",
      filters.state ?? "",
      filters.district ?? "",
      filters.market ?? "",
    ],
    enabled,
    // Always fetch live rates on mount/visit so newly published today rates replace yesterday immediately.
    staleTime: 0,
    gcTime: 10 * 60 * 1000,
    refetchOnMount: "always",
    retry: 0,
    ...(cached
      ? {
          initialData: cached.data,
          initialDataUpdatedAt: cached.updatedAt,
        }
      : {}),
    queryFn: ({ signal }): Promise<AggregateResult> =>
      dedupedFetch(
        cacheKey,
        async () => {
          const requestPromise = getMarketPrices({
            data: {
              commodity: filters.commodity ?? "",
              state: filters.state ?? "",
              ...(filters.district ? { district: filters.district } : {}),
              ...(filters.market ? { market: filters.market } : {}),
            },
          });

          // Allow a late valid response to populate the short fresh cache for immediate reuse.
          void requestPromise
            .then((lateResult) => {
              if (isValidatedOfficialResult(lateResult)) {
                writeSwrCache(cacheKey, lateResult);
              }
            })
            .catch(() => undefined);

          try {
            const result = await raceWithTimeout(requestPromise, MARKET_FETCH_TIMEOUT_MS);
            if (isValidatedOfficialResult(result)) {
              writeSwrCache(cacheKey, result);
            }
            return result;
          } catch {
            const freshCached = readSwrCache<AggregateResult>(cacheKey, MARKET_PRICES_FRESH_TTL_MS);
            if (freshCached && isValidatedOfficialResult(freshCached.data)) {
              return freshCached.data;
            }
            return buildFallbackAggregateResult(filters);
          }
        },
        signal,
      ),
  });
}

const warmedDistrictKeys = new Set<string>();

function scopedPricesCacheKey(params: {
  commodity?: string;
  state?: string;
  district?: string;
}): string {
  const canonicalDistrict = params.district ? canonicalDistrictName(params.district) : "";
  return [
    "scoped-market-prices",
    istToday(),
    params.commodity ?? "",
    params.state ?? "",
    canonicalDistrict,
  ].join("|");
}

function emptyScopedResult(): ScopedMarketResult {
  return {
    records: [],
    counts: { district: 0, nearby: 0, state: 0, india: 0 },
    latestDate: "",
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: null,
    sources: [],
  };
}

/**
 * Rolling 14-day All-India scoped market prices query for `Compare markets` & `Select crop`.
 * Cached smoothly (2 min staleTime + 5 min SWR) so switching crops and scopes is instant.
 * Never fabricates benchmark prices.
 */
export function scopedMarketPricesQuery(params: {
  commodity?: string;
  state?: string;
  district?: string;
  userLat?: number | null;
  userLon?: number | null;
}) {
  const enabled = Boolean(params.commodity && params.state);
  const cacheKey = scopedPricesCacheKey(params);
  const cached = enabled
    ? readSwrCache<ScopedMarketResult>(cacheKey, SCOPED_PRICES_SWR_TTL_MS)
    : null;

  return queryOptions({
    queryKey: [
      "scoped-market-prices",
      istToday(),
      params.commodity ?? "",
      params.state ?? "",
      params.district ? canonicalDistrictName(params.district) : "",
    ],
    enabled,
    staleTime: 2 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    retry: 1,
    ...(cached?.data
      ? {
          initialData: cached.data,
          initialDataUpdatedAt: cached.updatedAt,
        }
      : {}),
    queryFn: ({ signal }): Promise<ScopedMarketResult> =>
      dedupedFetch(
        cacheKey,
        async () => {
          try {
            const result = await raceWithTimeout(
              getScopedMarketPrices({
                data: {
                  commodity: params.commodity ?? "",
                  state: params.state ?? "",
                  ...(params.district ? { district: params.district } : {}),
                  ...(params.userLat != null && Number.isFinite(params.userLat)
                    ? { userLat: params.userLat }
                    : {}),
                  ...(params.userLon != null && Number.isFinite(params.userLon)
                    ? { userLon: params.userLon }
                    : {}),
                },
              }),
              MARKET_FETCH_TIMEOUT_MS,
            );
            if (result.records.length > 0) {
              writeSwrCache(cacheKey, result);
            }
            return result;
          } catch (err) {
            const swr = readSwrCache<ScopedMarketResult>(cacheKey, 24 * 60 * 60 * 1000);
            if (swr?.data?.records?.length) return swr.data;
            // Re-throw on uncached transient error so React Query preserves any existing
            // initialData / previousData instead of overwriting valid rates with `[]`.
            throw err instanceof Error ? err : new Error("Failed to fetch market prices");
          }
        },
        signal,
      ),
  });
}

/**
 * Lightweight per-crop verified market count query for quiet count badges on `Select crop`.
 */
export function cropMarketCountsQuery(params: {
  state?: string | null | undefined;
  district?: string | null | undefined;
}) {
  const state = params.state?.trim() ?? "";
  const district = params.district?.trim() ?? "";
  const enabled = Boolean(state);
  const cacheKey = `crop-market-counts|${istToday()}|${state.toLowerCase()}|${district ? canonicalDistrictName(district).toLowerCase() : ""}`;
  const cached = enabled
    ? readSwrCache<CropMarketCountsMap>(cacheKey, CROP_COUNTS_SWR_TTL_MS)
    : null;

  return queryOptions({
    queryKey: [
      "crop-market-counts",
      istToday(),
      state,
      district ? canonicalDistrictName(district) : "",
    ],
    enabled,
    staleTime: 3 * 60 * 1000,
    gcTime: 20 * 60 * 1000,
    retry: false,
    ...(cached?.data
      ? {
          initialData: cached.data,
          initialDataUpdatedAt: cached.updatedAt,
        }
      : {}),
    queryFn: ({ signal }): Promise<CropMarketCountsMap> =>
      dedupedFetch(
        cacheKey,
        async () => {
          const result = await raceWithTimeout(
            getCropMarketCounts({
              data: {
                state,
                ...(district ? { district } : {}),
              },
            }),
            8_000,
          );
          writeSwrCache(cacheKey, result);
          return result;
        },
        signal,
      ),
  });
}

/**
 * Pre-warms common crops (Onion, Tomato, Potato, Wheat, Paddy, Cotton, Soybean)
 * for the active district in small idle batches so switching crops in Compare markets
 * renders in 0ms from memory + localStorage with zero skeleton flash.
 */
export function prefetchCommonCrops(
  queryClient: QueryClient,
  params: {
    state?: string | null | undefined;
    district?: string | null | undefined;
    extraCommodities?: readonly string[];
  },
): () => void {
  const state = params.state?.trim();
  const district = params.district?.trim();
  if (!state || !district || typeof window === "undefined") {
    return () => {};
  }

  const commodities = Array.from(
    new Set([...(params.extraCommodities ?? []), ...COMMON_PREWARM_CROPS]),
  );
  const districtKey = `${istToday()}|${state.toLowerCase()}|${district.toLowerCase()}`;
  if (warmedDistrictKeys.has(districtKey)) {
    return () => {};
  }
  warmedDistrictKeys.add(districtKey);

  let cancelled = false;

  const run = async () => {
    const CONCURRENCY = 2;
    for (let i = 0; i < commodities.length; i += CONCURRENCY) {
      if (cancelled) return;
      const batch = commodities.slice(i, i + CONCURRENCY);
      await Promise.allSettled(
        batch.map((commodity) =>
          queryClient.prefetchQuery(scopedMarketPricesQuery({ commodity, state, district })),
        ),
      );
    }
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  if (typeof win.requestIdleCallback === "function") {
    const idleId = win.requestIdleCallback(() => void run(), { timeout: 1800 });
    return () => {
      cancelled = true;
      win.cancelIdleCallback?.(idleId);
    };
  }

  const timerId = window.setTimeout(() => void run(), 450);
  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
  };
}

const cachedMarketStatus = readSwrCache<MarketServiceStatus>(
  "market-status",
  MARKET_STATUS_SWR_TTL_MS,
);

export const marketStatusQuery = queryOptions({
  queryKey: ["market-status"],
  staleTime: 5 * 60 * 1000,
  gcTime: 30 * 60 * 1000,
  retry: false,
  ...(cachedMarketStatus
    ? {
        initialData: cachedMarketStatus.data,
        initialDataUpdatedAt: cachedMarketStatus.updatedAt,
      }
    : {}),
  queryFn: ({ signal }) =>
    dedupedFetch(
      "market-status",
      async () => {
        const status = await raceWithTimeout(getMarketStatus(), MARKET_FETCH_TIMEOUT_MS);
        writeSwrCache("market-status", status);
        return status;
      },
      signal,
    ),
});

const CLIENT_DISTRICT_TAG_TOKENS: ReadonlySet<string> = new Set([
  "ahilyanagar",
  "ahmednagar",
  "ahmadnagar",
  "anagar",
  "nagar",
  "nager",
  "akola",
  "amravati",
  "amraoti",
  "chhatrapatisambhajinagar",
  "chattrapatisambhajinagar",
  "sambhajinagar",
  "aurangabad",
  "csnagar",
  "beed",
  "bid",
  "bhandara",
  "buldhana",
  "buldana",
  "chandrapur",
  "chanda",
  "dharashiv",
  "osmanabad",
  "dhule",
  "dhulia",
  "gadchiroli",
  "gondia",
  "gondiya",
  "hingoli",
  "jalgaon",
  "jalna",
  "kolhapur",
  "latur",
  "mumbai",
  "mumbaicity",
  "mumbaisuburban",
  "nagpur",
  "nanded",
  "nandurbar",
  "nashik",
  "nasik",
  "palghar",
  "paghar",
  "parbhani",
  "pune",
  "poona",
  "raigad",
  "raigarh",
  "ratnagiri",
  "ratnagari",
  "ratanagari",
  "sangli",
  "sangali",
  "satara",
  "sindhudurg",
  "solapur",
  "sholapur",
  "thane",
  "thana",
  "wardha",
  "washim",
  "yavatmal",
  "yeotmal",
  "yewatmal",
]);

function stripClientParentheticalDistrictTags(market: string): string {
  return market.replace(/\(([^)]+)\)/g, (full, inside: string) => {
    const trimmed = inside.trim();
    if (!trimmed) return full;
    if (/^(?:dist\.?|district)\b/i.test(trimmed)) return " ";
    if (/^(?:main|main\s+yard|apmc|market|mandi)$/i.test(trimmed)) return " ";
    if (/^[a-z]\s*[-.]\s*(?:[a-z]\s*[-.]\s*)?nagar$/i.test(trimmed)) return " ";
    const token = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
    return CLIENT_DISTRICT_TAG_TOKENS.has(token) ? " " : full;
  });
}

export function clientMarketKey(market: string): string {
  const expanded = stripClientParentheticalDistrictTags(market)
    .trim()
    // Expand Marathi/Hindi/English abbreviations & spelling variants before stripping punctuation
    .replace(
      /पिंपळगाव\s*(?:\(\s*ब\.?\s*\)|[-/]\s*ब\.?|\s+ब\.?(?=\s|$|[-/(]))/gu,
      "pimpalgaon baswant",
    )
    .replace(
      /पिंपलगांव\s*(?:\(\s*ब\.?\s*\)|[-/]\s*ब\.?|\s+ब\.?(?=\s|$|[-/(]))/gu,
      "pimpalgaon baswant",
    )
    .replace(/पिंपळगाव\s+बसवंत/gu, "pimpalgaon baswant")
    .replace(/पिंपलगांव\s+बसवंत/gu, "pimpalgaon baswant")
    .replace(/सायखेडा|सायखेड़ा/gu, "saykheda")
    .replace(/चांदवड/gu, "chandwad")
    .replace(/लासलगाव|लासलगांव/gu, "lasalgaon")
    .replace(/विंचूर/gu, "vinchur")
    .replace(/निफाड/gu, "niphad")
    .replace(/येवला/gu, "yeola")
    .replace(/अंदरसूल/gu, "andarsul")
    .replace(/\s*(?:कृषी\s+उत्पन्न\s+)?बाजार\s+समिती\s*/gu, " ")
    .replace(/\s*(?:कृषि\s+उपज\s+)?मंडी\s*(?:समिति)?\s*/gu, " ")
    .toLowerCase()
    .replace(
      /\bpimpalgaon\s*(?:\(\s*b\.?\s*\)|[-/]\s*b\.?(?=\s|$|[-/(])|\s+b\.?(?=\s|$|[-/(]))/gi,
      "pimpalgaon baswant",
    )
    .replace(/\bbasawant\b/gi, "baswant")
    .replace(/\bchandvad\b/gi, "chandwad")
    .replace(/\byevla\b/gi, "yeola")
    .replace(/\baandarsul\b/gi, "andarsul")
    .replace(/\bsinner\b/gi, "sinnar")
    .replace(/\bkalvan\b/gi, "kalwan")
    .replace(/\bdeola\b/gi, "devala")
    .replace(/\bnewasa\b/gi, "nevasa")
    .replace(/\bagricultur(?:e|al)\s+produce\s+market\s+comm?itt?ee\b/gi, " ")
    .replace(/\bkrishi\s+upaj\s+mandi(?:\s+samiti)?\b/gi, " ")
    .replace(/\bregulated\s+market(?:\s+comm?itt?ee)?\b/gi, " ")
    .replace(/\bmarket\s+comm?itt?ee\b/gi, " ")
    .replace(/\b(?:apmc|mandi|market|mkt|yard|main\s+yard|samiti|kums|rmc|rbz)\b/gi, " ")
    .replace(/[^a-z0-9\u0900-\u097f]/gu, "");

  // Collapse Pimpalgaon(Saykheda) variants while keeping distinct sub-yards separate
  if (
    expanded === "pimpalgaonsaykheda" ||
    expanded === "pimpalgaonbsaykheda" ||
    expanded === "pimpalgaonbasawantsaykheda"
  ) {
    return "pimpalgaonbaswantsaykheda";
  }
  if (
    expanded === "pimpalgaon" ||
    expanded === "pimpalgaonb" ||
    expanded === "pimpalgaonbasawant"
  ) {
    return "pimpalgaonbaswant";
  }
  return expanded || market.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/gu, "");
}

const CANONICAL_VARIETY_ALIASES: Record<string, string> = {
  pol: "pole",
  pole: "pole",
  पोळ: "pole",
  पोल: "pole",
  lal: "red",
  red: "red",
  redonion: "red",
  लाल: "red",
  unhal: "unhali",
  unhali: "unhali",
  summer: "unhali",
  उन्हाळी: "unhali",
  उनालू: "unhali",
  rangda: "rangda",
  rangada: "rangda",
  रांगडा: "rangda",
  white: "white",
  safed: "white",
  pandhara: "white",
  पांढरा: "white",
  सफद: "white",
  local: "local",
  desi: "local",
  deshi: "local",
  gavran: "local",
  gavras: "local",
  गावरान: "local",
  lok1: "lokwan",
  lokvan: "lokwan",
  lokwan: "lokwan",
  sharbati: "sharbati",
  sarbati: "sharbati",
  hd2189: "2189",
  maharashtra2189: "2189",
  maha2189: "2189",
  mh2189: "2189",
  "147average": "147",
  maharashtra147: "147",
  maha147: "147",
};

const EMPTY_VARIETY_TOKENS = new Set([
  "",
  "na",
  "nil",
  "none",
  "other",
  "standard",
  "common",
  "faq",
  "faqstandard",
]);

/**
 * Canonical variety token used for client deduplication and Market Detail row matching.
 * Collapses state-prefixed cultivar aliases (e.g. "Maharashtra 2189" == "2189", "HD-2189" == "2189",
 * "Lok-1" == "Lokwan") while keeping distinct varieties ("Deshi Red" vs "Red" vs "Yellow",
 * "Pole" vs "Red") completely separate.
 */
export function canonicalVarietyKey(variety: string | null | undefined): string {
  if (!variety) return "";
  const trimmed = variety.trim().replace(/\s+/g, " ");
  if (!trimmed || /^[-–—_.]+$/.test(trimmed)) return "";
  const stripped = trimmed.replace(
    /^(?:maharashtra|maha\.?|mh|madhya\s*pradesh|mp|gujarat|gj|rajasthan|rj|karnataka|ka|punjab|pb|haryana|hr|uttar\s*pradesh|up)\s+(?=(?:hd[\s-]*)?\d{2,5}\b)/i,
    "",
  );
  const token = stripped.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/gu, "");
  if (EMPTY_VARIETY_TOKENS.has(token)) return "";
  return CANONICAL_VARIETY_ALIASES[token] ?? token;
}

/** Canonical crop token used alongside market & variety for deduplication. */
export function canonicalCropKey(commodity: string | null | undefined): string {
  if (!commodity) return "";
  const match = findCrop(commodity);
  if (match) return match.id.toLowerCase().replace(/[^a-z0-9]/g, "");
  return commodity.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/gu, "");
}

/** Human-readable compact source label for UI badges (`MSAMB`, `AGMARKNET`, `Archive`, etc.). */
export function sourceBadgeLabel(providerId: string): string {
  switch (providerId) {
    case "msamb_apmc":
      return "MSAMB";
    case "agmarknet_variety":
    case "agmarknet_daily":
      return "AGMARKNET";
    case "marketmitra_archive":
      return "Archive";
    case "enam_trade":
      return "e-NAM";
    case "ceda_agmarknet":
      return "CEDA";
    default:
      return "Benchmark";
  }
}

/** Counts discovered markets grouped by official data source (`MSAMB`, `AGMARKNET`, `Archive`, etc.). */
export function summarizeMarketSources(
  records: PriceRecord[],
): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const record of records) {
    if (record.providerId === "market_benchmark" || record.providerId === "market_fallback") {
      continue;
    }
    const label = sourceBadgeLabel(record.providerId);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const order = ["MSAMB", "AGMARKNET", "Archive", "e-NAM", "CEDA"];
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      const ia = order.indexOf(a.label);
      const ib = order.indexOf(b.label);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
}

function recordCompletenessScore(record: PriceRecord): number {
  let score = 0;
  if (record.arrival != null && record.arrival > 0) score += 3;
  if (
    record.variety &&
    record.variety.trim().length > 0 &&
    !/^(other|standard|common)$/i.test(record.variety.trim())
  ) {
    score += 2;
  }
  if (record.minPrice > 0 && record.maxPrice > record.minPrice) score += 1;
  if (record.sourceUpdatedAt) score += 1;
  return score;
}

function isBetterMarketRecord(candidate: PriceRecord, existing: PriceRecord): boolean {
  if (candidate.date !== existing.date) return candidate.date > existing.date;
  const candArrival = candidate.arrival ?? -1;
  const existArrival = existing.arrival ?? -1;
  if (candArrival !== existArrival) return candArrival > existArrival;
  const candScore = recordCompletenessScore(candidate);
  const existScore = recordCompletenessScore(existing);
  if (candScore !== existScore) return candScore > existScore;
  return candidate.modalPrice > existing.modalPrice;
}

/**
 * Latest official record per canonical (district + mandi + variety + crop) strictly within
 * today + yesterday (IST), newest date first.
 * Keeps genuinely distinct sub-yards (e.g. Lasalgaon Vinchur vs Niphad, Pimpalgaon Saykheda)
 * and distinct varieties (e.g. Pimpalgaon Baswant Pole vs Red) separate, while collapsing
 * spelling/suffix/abbreviation duplicates into ONE freshest/most-complete verified row.
 */
export function latestPerMarket(records: PriceRecord[]): PriceRecord[] {
  const byKey = new Map<string, { record: PriceRecord; baseKey: string; varietyKey: string }>();
  for (const record of records) {
    if (record.providerId === "market_benchmark" || record.providerId === "market_fallback") {
      continue;
    }
    if (!isCurrentMarketDate(record.date)) continue;
    const districtKey = record.district
      ? canonicalDistrictName(record.district)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
      : "";
    const marketKey = clientMarketKey(record.market);
    const cropKey = canonicalCropKey(record.commodity);
    const varietyKey = canonicalVarietyKey(record.variety);
    const baseKey = `${districtKey}|${marketKey}|${cropKey}`;
    const key = `${baseKey}|${varietyKey}`;
    const existing = byKey.get(key);
    if (!existing || isBetterMarketRecord(record, existing.record)) {
      byKey.set(key, { record, baseKey, varietyKey });
    }
  }

  // Track latest named-variety date per mandi+crop so a redundant blank-variety row
  // (e.g. from daily feed without variety) does not duplicate a named-variety row.
  const latestNamedDateByBase = new Map<string, string>();
  for (const entry of byKey.values()) {
    if (!entry.varietyKey) continue;
    const prev = latestNamedDateByBase.get(entry.baseKey);
    if (!prev || entry.record.date > prev) {
      latestNamedDateByBase.set(entry.baseKey, entry.record.date);
    }
  }

  const deduped: PriceRecord[] = [];
  for (const entry of byKey.values()) {
    if (!entry.varietyKey) {
      const namedDate = latestNamedDateByBase.get(entry.baseKey);
      if (namedDate && entry.record.date <= namedDate) {
        continue;
      }
    }
    deduped.push(entry.record);
  }

  return deduped.sort((a, b) =>
    a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
  );
}

/**
 * Latest verified official record per canonical (state + district + mandi + variety + crop)
 * within the rolling 14-day lookback window (newest date first).
 */
export function latestRollingPerMarket(
  records: PriceRecord[],
  maxAgeDays = ROLLING_MARKET_WINDOW_DAYS,
): PriceRecord[] {
  const byKey = new Map<string, { record: PriceRecord; baseKey: string; varietyKey: string }>();
  for (const record of records) {
    if (record.providerId === "market_benchmark" || record.providerId === "market_fallback") {
      continue;
    }
    if (!isRollingMarketDate(record.date, new Date(), maxAgeDays)) continue;
    const stateKey = record.state ? record.state.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
    const districtKey = record.district
      ? canonicalDistrictName(record.district)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
      : "";
    const marketKey = clientMarketKey(record.market);
    const cropKey = canonicalCropKey(record.commodity);
    const varietyKey = canonicalVarietyKey(record.variety);
    const baseKey = `${stateKey}|${districtKey}|${marketKey}|${cropKey}`;
    const key = `${baseKey}|${varietyKey}`;
    const existing = byKey.get(key);
    if (!existing || isBetterMarketRecord(record, existing.record)) {
      byKey.set(key, { record, baseKey, varietyKey });
    }
  }

  const latestNamedDateByBase = new Map<string, string>();
  for (const entry of byKey.values()) {
    if (!entry.varietyKey) continue;
    const prev = latestNamedDateByBase.get(entry.baseKey);
    if (!prev || entry.record.date > prev) {
      latestNamedDateByBase.set(entry.baseKey, entry.record.date);
    }
  }

  const deduped: PriceRecord[] = [];
  for (const entry of byKey.values()) {
    if (!entry.varietyKey) {
      const namedDate = latestNamedDateByBase.get(entry.baseKey);
      if (namedDate && entry.record.date <= namedDate) continue;
    }
    deduped.push(entry.record);
  }

  return deduped.sort((a, b) =>
    a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
  );
}

export type RecentHistoryPoint = { date: string; min: number; max: number; modal: number };

/**
 * Shared recent price history window helper used by BOTH Market Detail (`अलीकडील भाव`)
 * and Forecast (`भाव अंदाज`) so both charts always show the exact same dates, points,
 * span, average, and high price.
 */
export function buildRecentPriceHistoryWindow(
  points: readonly RecentHistoryPoint[] | null | undefined,
  latestRecord: PriceRecord | null | undefined,
  windowDays = 21,
): {
  points: RecentHistoryPoint[];
  avgModal: number | null;
  highModal: number | null;
  spanDays: number;
} {
  const todayIso = istToday();
  const cutoff = new Date(`${todayIso}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - Math.max(1, windowDays - 1));
  const cutoffIso = cutoff.toISOString().slice(0, 10);

  const byDate = new Map<string, RecentHistoryPoint>();
  for (const p of points ?? []) {
    if (p.date >= cutoffIso && p.date <= todayIso && Number.isFinite(p.modal) && p.modal > 0) {
      byDate.set(p.date, {
        date: p.date,
        min: Number.isFinite(p.min) && p.min > 0 ? p.min : p.modal,
        max: Number.isFinite(p.max) && p.max > 0 ? p.max : p.modal,
        modal: p.modal,
      });
    }
  }

  if (
    latestRecord &&
    latestRecord.providerId !== "market_benchmark" &&
    latestRecord.providerId !== "market_fallback" &&
    latestRecord.date >= cutoffIso &&
    latestRecord.date <= todayIso &&
    Number.isFinite(latestRecord.modalPrice) &&
    latestRecord.modalPrice > 0
  ) {
    byDate.set(latestRecord.date, {
      date: latestRecord.date,
      min: latestRecord.minPrice,
      max: latestRecord.maxPrice,
      modal: latestRecord.modalPrice,
    });
  }

  const sorted = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  const avgModal = sorted.length
    ? Math.round(sorted.reduce((sum, p) => sum + p.modal, 0) / sorted.length)
    : null;
  const highModal = sorted.length ? Math.max(...sorted.map((p) => p.modal)) : null;

  let spanDays = 0;
  if (sorted.length >= 2) {
    const firstMs = Date.parse(`${sorted[0]!.date}T00:00:00Z`);
    const lastMs = Date.parse(`${sorted[sorted.length - 1]!.date}T00:00:00Z`);
    if (Number.isFinite(firstMs) && Number.isFinite(lastMs)) {
      spanDays = Math.max(1, Math.round((lastMs - firstMs) / 86_400_000) + 1);
    }
  } else if (sorted.length === 1) {
    spanDays = 1;
  }

  return { points: sorted, avgModal, highModal, spanDays };
}

/**
 * Picks the exact validated official price record for one mandi using the exact same
 * selection rule as `latestPerMarket` (preferring an explicit `variety` if provided).
 */
export function pickMarketDetailRecord(
  records: readonly PriceRecord[] | null | undefined,
  market: string,
  variety?: string | null,
): PriceRecord | null {
  if (!records || records.length === 0) return null;
  const targetMarketKey = clientMarketKey(market);
  const official = records.filter(
    (r) =>
      r.providerId !== "market_benchmark" &&
      r.providerId !== "market_fallback" &&
      isRollingMarketDate(r.date) &&
      clientMarketKey(r.market) === targetMarketKey,
  );
  if (official.length === 0) return null;

  const targetVarietyKey = canonicalVarietyKey(variety);
  if (targetVarietyKey) {
    const varietyMatches = official.filter(
      (r) => canonicalVarietyKey(r.variety) === targetVarietyKey,
    );
    if (varietyMatches.length > 0) {
      let best = varietyMatches[0]!;
      for (let i = 1; i < varietyMatches.length; i++) {
        if (isBetterMarketRecord(varietyMatches[i]!, best)) {
          best = varietyMatches[i]!;
        }
      }
      return best;
    }
  }

  let best = official[0]!;
  for (let i = 1; i < official.length; i++) {
    if (isBetterMarketRecord(official[i]!, best)) {
      best = official[i]!;
    }
  }
  return best;
}

/**
 * Synchronously finds a validated market row already loaded in the district/scoped query
 * (React Query cache or fresh SWR cache) so navigating from Markets -> Market Detail
 * opens immediately on the exact same mandi/variety row with zero price flash — including
 * expanded Nearby / State / All-India rows and rolling 14-day verified records.
 */
export function findCachedDistrictMarketRecord(
  queryClient: QueryClient,
  params: {
    commodity: string;
    state: string;
    district: string;
    market: string;
    variety?: string | null | undefined;
  },
): PriceRecord | null {
  const { commodity, state, district, market, variety } = params;
  if (!commodity || !state || !district || !market) return null;

  // 1. Check any cached scoped-market-prices query for this commodity (covers District/Nearby/State/All India)
  const scopedQueries = queryClient.getQueriesData<ScopedMarketResult>({
    queryKey: ["scoped-market-prices", istToday(), commodity],
  });
  for (const [, scopedData] of scopedQueries) {
    if (scopedData?.records?.length) {
      const hit = pickMarketDetailRecord(scopedData.records, market, variety);
      if (hit) return hit;
    }
  }

  // 2. Check district market-prices query cache
  const districtQueryKey = ["market-prices", istToday(), commodity, state, district, ""];
  const fromQueryCache = queryClient.getQueryData<AggregateResult>(districtQueryKey);
  if (fromQueryCache?.records?.length) {
    const hit = pickMarketDetailRecord(fromQueryCache.records, market, variety);
    if (hit) return hit;
  }

  // 3. Check scoped SWR cache
  const scopedSwr = readSwrCache<ScopedMarketResult>(
    scopedPricesCacheKey({ commodity, state, district }),
    SCOPED_PRICES_SWR_TTL_MS,
  );
  if (scopedSwr?.data?.records?.length) {
    const hit = pickMarketDetailRecord(scopedSwr.data.records, market, variety);
    if (hit) return hit;
  }

  // 4. Check legacy district & single-market SWR cache
  const districtSwr = readSwrCache<AggregateResult>(
    marketPricesCacheKey({ commodity, state, district }),
    MARKET_PRICES_FRESH_TTL_MS,
  );
  if (districtSwr?.data?.records?.length) {
    const hit = pickMarketDetailRecord(districtSwr.data.records, market, variety);
    if (hit) return hit;
  }

  const singleSwr = readSwrCache<AggregateResult>(
    marketPricesCacheKey({ commodity, state, district, market }),
    MARKET_PRICES_FRESH_TTL_MS,
  );
  if (singleSwr?.data?.records?.length) {
    const hit = pickMarketDetailRecord(singleSwr.data.records, market, variety);
    if (hit) return hit;
  }

  return null;
}

const TRANSPORT_SWR_TTL_MS = 6 * 60 * 60 * 1000;

export type CachedFuelRates = {
  petrol: number;
  diesel: number;
  state: string;
  matchedDistrict: string | null;
  isLive: boolean;
  source: string;
  updatedDate: string;
};

export type CachedRoadRoute = {
  id: string;
  distanceKm: number;
  durationMin: number | null;
  exact: boolean;
};

function fuelRatesCacheKey(state: string, district: string): string {
  return `fuel-rates|${state.trim().toLowerCase()}|${canonicalDistrictName(district).trim().toLowerCase()}`;
}

export function readCachedFuelRates(state: string, district: string): CachedFuelRates | null {
  if (!state || !district) return null;
  return (
    readSwrCache<CachedFuelRates>(fuelRatesCacheKey(state, district), TRANSPORT_SWR_TTL_MS)?.data ??
    null
  );
}

export function writeCachedFuelRates(
  state: string,
  district: string,
  rates: CachedFuelRates,
): void {
  if (!state || !district) return;
  writeSwrCache(fuelRatesCacheKey(state, district), rates);
}

function roadRouteCacheKey(
  origin: { latitude: number; longitude: number },
  market: string,
): string {
  return `road-route|${origin.latitude.toFixed(3)},${origin.longitude.toFixed(3)}|${clientMarketKey(market)}`;
}

export function readCachedRoadRoute(
  origin: { latitude: number; longitude: number } | null,
  market: string,
): CachedRoadRoute | null {
  if (!origin || !market) return null;
  return (
    readSwrCache<CachedRoadRoute>(roadRouteCacheKey(origin, market), TRANSPORT_SWR_TTL_MS)?.data ??
    null
  );
}

export function writeCachedRoadRoutes(
  origin: { latitude: number; longitude: number } | null,
  routes: readonly CachedRoadRoute[] | null | undefined,
): void {
  if (!origin || !routes?.length) return;
  for (const route of routes) {
    if (!route?.id || !Number.isFinite(route.distanceKm)) continue;
    writeSwrCache(roadRouteCacheKey(origin, route.id), route);
  }
}
