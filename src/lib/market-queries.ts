import { queryOptions } from "@tanstack/react-query";

import { getMarketPrices, getMarketStatus } from "./market-prices.functions";
import type {
  AggregateResult,
  MarketFilters,
  MarketServiceStatus,
  PriceRecord,
} from "./market-types";
import { dedupedFetch, readSwrCache, writeSwrCache } from "./swr-cache";

const MARKET_PRICES_SWR_TTL_MS = 6 * 60 * 60 * 1000;
const MARKET_STATUS_SWR_TTL_MS = 30 * 60 * 1000;

function marketPricesCacheKey(filters: Partial<MarketFilters>): string {
  return [
    "market-prices",
    filters.commodity ?? "",
    filters.state ?? "",
    filters.district ?? "",
    filters.market ?? "",
  ].join("|");
}

/**
 * One shared query definition so Home, Markets, Market details and any other
 * consumer of the same crop/state hit a single in-flight request instead of
 * duplicating calls to the government API. Backed by two-tier SWR local cache
 * for instant 0ms screen renders with silent background revalidation.
 */
export function marketPricesQuery(filters: Partial<MarketFilters>) {
  const enabled = Boolean(filters.commodity && filters.state && filters.district);
  const cacheKey = marketPricesCacheKey(filters);
  const cached = enabled
    ? readSwrCache<AggregateResult>(cacheKey, MARKET_PRICES_SWR_TTL_MS)
    : null;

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
    retry: 1,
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
          const result = await getMarketPrices({
            data: {
              commodity: filters.commodity ?? "",
              state: filters.state ?? "",
              ...(filters.district ? { district: filters.district } : {}),
              ...(filters.market ? { market: filters.market } : {}),
            },
          });
          if (result.records.length > 0) {
            writeSwrCache(cacheKey, result);
          }
          return result;
        },
        signal,
      ),
  });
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
        const status = await getMarketStatus();
        writeSwrCache("market-status", status);
        return status;
      },
      signal,
    ),
});

/** Latest official record per mandi, newest reporting date first. */
export function latestPerMarket(records: PriceRecord[]): PriceRecord[] {
  const byMarket = new Map<string, PriceRecord>();
  for (const record of records) {
    const existing = byMarket.get(record.market);
    if (!existing || existing.date < record.date) byMarket.set(record.market, record);
  }
  return [...byMarket.values()].sort((a, b) =>
    a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
  );
}
