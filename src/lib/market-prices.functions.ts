import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type {
  AggregateResult,
  CropMarketCountsMap,
  MarketServiceStatus,
  ScopedMarketResult,
} from "./market-types";

const filtersSchema = z.object({
  commodity: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(60),
  district: z.string().trim().max(60).optional(),
  market: z.string().trim().max(80).optional(),
});

const scopedFiltersSchema = z.object({
  commodity: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(60),
  district: z.string().trim().max(60).optional(),
  userLat: z.number().finite().min(-90).max(90).optional(),
  userLon: z.number().finite().min(-180).max(180).optional(),
});

const cropCountsSchema = z.object({
  state: z.string().trim().min(1).max(60),
  district: z.string().trim().max(60).optional(),
});

/** Multi-source, validated, deduped official mandi prices + freshness. */
export const getMarketPrices = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => filtersSchema.parse(data))
  .handler(async ({ data }): Promise<AggregateResult> => {
    const { aggregateMarketPrices } = await import("./market-providers.server");
    return aggregateMarketPrices(data);
  });

/**
 * Rolling 14-day All-India scoped mandi prices with exact District / Nearby / State / India
 * counts for `Compare markets` and `Select crop`. Never fabricates or interpolates prices.
 */
export const getScopedMarketPrices = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => scopedFiltersSchema.parse(data))
  .handler(async ({ data }): Promise<ScopedMarketResult> => {
    const { aggregateScopedMarketPrices } = await import("./market-providers.server");
    return aggregateScopedMarketPrices(data);
  });

/** Lightweight per-crop active market counts for quiet preview badges on `Select crop`. */
export const getCropMarketCounts = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => cropCountsSchema.parse(data))
  .handler(async ({ data }): Promise<CropMarketCountsMap> => {
    const { readCropMarketCounts } = await import("./market-providers.server");
    return readCropMarketCounts(data);
  });

/** Non-secret service health for the Settings → Data & API status section. */
export const getMarketStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<MarketServiceStatus> => {
    const { readMarketServiceStatus } = await import("./market-status.server");
    return readMarketServiceStatus();
  },
);

/** Same diagnostics, admin-gated, for the admin control centre. */
export const getProviderDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MarketServiceStatus> => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (data !== true) throw new Error("Forbidden");
    const { readMarketServiceStatus } = await import("./market-status.server");
    return readMarketServiceStatus();
  });
