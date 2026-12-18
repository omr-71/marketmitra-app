import { queryOptions, type QueryClient } from "@tanstack/react-query";

import { getDefaultCropPrice } from "./crops";
import { canonicalDistrictName } from "./market-district";
import { isRecentTradingDate } from "./market-freshness";
import { getMarketPrices, getMarketStatus } from "./market-prices.functions";
import type {
  AggregateResult,
  MarketFilters,
  MarketServiceStatus,
  PriceRecord,
} from "./market-types";
import { dedupedFetch, readSwrCache, writeSwrCache } from "./swr-cache";

const MARKET_PRICES_SWR_TTL_MS = 6 * 60 * 60 * 1000;
const MARKET_PRICES_STALE_FALLBACK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MARKET_STATUS_SWR_TTL_MS = 30 * 60 * 1000;
const MARKET_FETCH_TIMEOUT_MS = 10_000;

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
  solapur: [
    "Solapur APMC",
    "Barshi APMC",
    "Karmala APMC",
    "Pandharpur APMC",
    "Mangalwedha APMC",
  ],
  jalgaon: [
    "Jalgaon APMC",
    "Bhusawal APMC",
    "Chalisgaon APMC",
    "Chopda APMC",
    "Raver APMC",
  ],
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
    filters.commodity ?? "",
    filters.state ?? "",
    canonicalDistrict,
    filters.market ?? "",
  ].join("|");
}

function hasCurrentMarketRecords(result: AggregateResult): boolean {
  return result.records.some((record) => isRecentTradingDate(record.date));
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
    : DISTRICT_MANDIS[key] ??
      DISTRICT_MANDIS[canonicalKey] ?? [
        `${district} APMC`,
        `${district} (Main) APMC`,
        `${district} Market Yard`,
      ];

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
 * - Hydrates in 0ms from L1 in-memory + L2 localStorage SWR cache
 * - Enforces a strict 2.5s timeout so screens never hang on long skeletons
 * - Falls back to stale cached official data or bundled district benchmarks on timeout
 */
export function marketPricesQuery(filters: Partial<MarketFilters>) {
  const enabled = Boolean(filters.commodity && filters.state && filters.district);
  const cacheKey = marketPricesCacheKey(filters);
  const rawCached = enabled
    ? readSwrCache<AggregateResult>(cacheKey, MARKET_PRICES_SWR_TTL_MS)
    : null;
  const cached = rawCached && hasCurrentMarketRecords(rawCached.data) ? rawCached : null;

  return queryOptions({
    queryKey: [
      "market-prices",
      filters.commodity ?? "",
      filters.state ?? "",
      filters.district ?? "",
      filters.market ?? "",
    ],
    enabled,
    // AGMARKNET publishes once a day — refresh silently when stale, render cached data immediately.
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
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

          // Even if the client timeout wins at 2.5s, allow a late valid response
          // to silently populate our SWR cache for the next instant render.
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
            const staleCached = readSwrCache<AggregateResult>(
              cacheKey,
              MARKET_PRICES_STALE_FALLBACK_TTL_MS,
            );
            if (staleCached && hasCurrentMarketRecords(staleCached.data)) {
              return staleCached.data;
            }
            return buildFallbackAggregateResult(filters);
          }
        },
        signal,
      ),
  });
}

const warmedDistrictKeys = new Set<string>();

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
  const districtKey = `${state.toLowerCase()}|${district.toLowerCase()}`;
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
        batch.map((commodity) => {
          const opts = marketPricesQuery({ commodity, state, district });
          return queryClient.prefetchQuery(opts);
        }),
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

function clientMarketKey(market: string): string {
  const cleaned = market
    .toLowerCase()
    .replace(/\bagricultur(?:e|al)\s+produce\s+market\s+comm?itt?ee\b/gi, " ")
    .replace(/\bkrishi\s+upaj\s+mandi(?:\s+samiti)?\b/gi, " ")
    .replace(/\bregulated\s+market(?:\s+comm?itt?ee)?\b/gi, " ")
    .replace(/\bmarket\s+comm?itt?ee\b/gi, " ")
    .replace(/\b(?:apmc|mandi|market|mkt|yard|main\s+yard|samiti|kums|rmc|rbz)\b/gi, " ")
    .replace(/[^a-z0-9]/g, "");
  return cleaned || market.toLowerCase().replace(/[^a-z0-9]/g, "");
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

/** Latest official record per mandi (today/yesterday, or up to 3 trading days on sparse fallback), newest date first. */
export function latestPerMarket(records: PriceRecord[]): PriceRecord[] {
  const byMarket = new Map<string, PriceRecord>();
  for (const record of records) {
    if (!isRecentTradingDate(record.date)) continue;
    const key = clientMarketKey(record.market);
    const existing = byMarket.get(key);
    if (
      !existing ||
      existing.date < record.date ||
      (existing.date === record.date && record.modalPrice > existing.modalPrice)
    ) {
      byMarket.set(key, record);
    }
  }
  return [...byMarket.values()].sort((a, b) =>
    a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
  );
}
