import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { marketCommodityVariants } from "./market-commodity";
import { filterDistrictRecords, marketDistrictVariants } from "./market-district";

const inputSchema = z.object({
  commodity: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(60),
  district: z.string().trim().max(60).optional(),
  market: z.string().trim().max(80).optional(),
});

export type MandiRecord = {
  commodity: string;
  variety: string | null;
  state: string;
  district: string;
  market: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  /** Official reporting (arrival) date of this price, ISO yyyy-MM-dd. */
  arrivalDate: string;
};

export type MandiPricesResult =
  | {
      ok: true;
      records: MandiRecord[];
      /** Newest reporting date present in this result set (yyyy-MM-dd) or "". */
      latestDate: string;
      /** When data.gov.in last published/refreshed the dataset (ISO). */
      sourceUpdatedAt: string | null;
      /** When MarketMitra performed this fetch (ISO) — never shown as the price date. */
      fetchedAt: string;
      source: string;
    }
  | { ok: false; error: string; code: "no_key" | "upstream" | "network" };

const SOURCE = "AGMARKNET · Government of India";

export const fetchMandiPrices = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<MandiPricesResult> => {
    const { aggregateMarketPrices, providerCatalogue } = await import("./market-providers.server");
    try {
      const result = await aggregateMarketPrices(data);
      if (result.records.length === 0) {
        const configured =
          providerCatalogue().find((provider) => provider.id === "agmarknet_variety")?.configured ??
          false;
        return {
          ok: false,
          code: configured ? "upstream" : "no_key",
          error: configured
            ? "No recent official mandi records are currently available."
            : "Market price service is not configured yet.",
        };
      }

      return {
        ok: true,
        records: result.records.map((record) => ({
          commodity: record.commodity,
          variety: record.variety,
          state: record.state,
          district: record.district,
          market: record.market,
          minPrice: record.minPrice,
          maxPrice: record.maxPrice,
          modalPrice: record.modalPrice,
          arrivalDate: record.date,
        })),
        latestDate: result.latestDate,
        sourceUpdatedAt: result.sourceUpdatedAt,
        fetchedAt: result.fetchedAt,
        source: result.source ?? SOURCE,
      };
    } catch (error) {
      console.error("market price service failed", error);
      return {
        ok: false,
        code: "upstream",
        error: "The government market price service is temporarily unavailable.",
      };
    }
  });

const historySchema = z.object({
  commodity: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(60),
  district: z.string().trim().min(1).max(60),
  market: z.string().trim().min(1).max(80),
});

export type PricePoint = { date: string; min: number; max: number; modal: number };

/**
 * Real reported history for one mandi, straight from AGMARKNET (newest first,
 * returned oldest-first for charting). Falls back to previously stored official
 * records if the API is unreachable — never to generated values.
 */
export const fetchPriceHistory = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => historySchema.parse(data))
  .handler(async ({ data }): Promise<{ points: PricePoint[]; districtPoints: PricePoint[] }> => {
    const byDate = new Map<string, PricePoint>();
    const districtBuckets = new Map<string, { mins: number[]; maxs: number[]; modals: number[] }>();

    // Query stored official history & live AGMARKNET history in parallel and merge
    // (live official rows take precedence per date; stored rows backfill any missing days).
    const [dbSettled, liveSettled] = await Promise.allSettled([
      (async () => {
        const [{ supabaseAdmin }, { normalizeMarketName }] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("./market-adapters/normalize.server"),
        ]);
        const targetKey = normalizeMarketName(data.market);
        const marketSearchToken =
          data.market
            .replace(
              /\b(apmc|market committee|agricultural produce market committee|mandi)\b/gi,
              " ",
            )
            .replace(/[()[\],*%"'\\]/g, " ")
            .trim()
            .split(/\s+/)
            .filter((tok) => tok.length >= 3)[0] ?? data.market.trim();
        const escapedToken = marketSearchToken.replace(/[%_\\]/g, "\\$&");

        const commodityVariants = marketCommodityVariants(data.commodity);
        const districtVariants = marketDistrictVariants(data.district);

        // Run a dedicated market-filtered query so high-volume districts (e.g. Nashik with 20+ mandis)
        // never starve a single mandi's 30-day history down to ~7 days, while fetching district rows
        // in parallel for district-wide averages and fallback.
        const [marketRes, districtRes] = await Promise.all([
          supabaseAdmin
            .from("market_prices")
            .select("market, district, arrival_date, min_price, max_price, modal_price")
            .in("commodity", commodityVariants)
            .eq("state", data.state)
            .in("district", districtVariants)
            .ilike("market", `%${escapedToken}%`)
            .order("arrival_date", { ascending: false })
            .limit(300),
          supabaseAdmin
            .from("market_prices")
            .select("market, district, arrival_date, min_price, max_price, modal_price")
            .in("commodity", commodityVariants)
            .eq("state", data.state)
            .in("district", districtVariants)
            .order("arrival_date", { ascending: false })
            .limit(600),
        ]);
        if (marketRes.error)
          console.error("price history market read failed", marketRes.error.message);
        if (districtRes.error)
          console.error("price history district read failed", districtRes.error.message);

        const districtRows = filterDistrictRecords(districtRes.data ?? [], data.district);
        const rawMarketCandidates = [
          ...filterDistrictRecords(marketRes.data ?? [], data.district),
          ...districtRows,
        ];
        const marketRows = rawMarketCandidates.filter(
          (row) => typeof row.market === "string" && normalizeMarketName(row.market) === targetKey,
        );
        return { marketRows, districtRows };
      })(),
      (async () => {
        const { fetchAgmarknetHistory } = await import("./market-providers.server");
        return filterDistrictRecords(await fetchAgmarknetHistory(data), data.district);
      })(),
    ]);

    if (dbSettled.status === "fulfilled") {
      for (const row of dbSettled.value.districtRows) {
        const modal = Number(row.modal_price);
        if (!row.arrival_date || !Number.isFinite(modal) || modal <= 0) continue;
        const bucket = districtBuckets.get(row.arrival_date) ?? { mins: [], maxs: [], modals: [] };
        bucket.modals.push(modal);
        bucket.mins.push(Number(row.min_price) || modal);
        bucket.maxs.push(Number(row.max_price) || modal);
        districtBuckets.set(row.arrival_date, bucket);
      }
      for (const row of dbSettled.value.marketRows) {
        const modal = Number(row.modal_price);
        if (!row.arrival_date || !Number.isFinite(modal) || modal <= 0) continue;
        if (!byDate.has(row.arrival_date)) {
          byDate.set(row.arrival_date, {
            date: row.arrival_date,
            min: Number(row.min_price) || modal,
            max: Number(row.max_price) || modal,
            modal,
          });
        }
      }
    }

    if (liveSettled.status === "fulfilled") {
      for (const record of liveSettled.value) {
        if (!record.date || !Number.isFinite(record.modalPrice) || record.modalPrice <= 0) continue;
        byDate.set(record.date, {
          date: record.date,
          min: record.minPrice,
          max: record.maxPrice,
          modal: record.modalPrice,
        });
        const bucket = districtBuckets.get(record.date) ?? { mins: [], maxs: [], modals: [] };
        bucket.modals.push(record.modalPrice);
        bucket.mins.push(record.minPrice || record.modalPrice);
        bucket.maxs.push(record.maxPrice || record.modalPrice);
        districtBuckets.set(record.date, bucket);
      }
    } else {
      console.error("price history fetch failed", liveSettled.reason);
    }

    const districtPoints: PricePoint[] = [...districtBuckets.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, b]) => ({
        date,
        min: Math.round(b.mins.reduce((s, v) => s + v, 0) / b.mins.length),
        max: Math.round(b.maxs.reduce((s, v) => s + v, 0) / b.maxs.length),
        modal: Math.round(b.modals.reduce((s, v) => s + v, 0) / b.modals.length),
      }));

    return {
      points: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
      districtPoints,
    };
  });
