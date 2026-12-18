import { createFileRoute, Link } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { motion, AnimatePresence } from "motion/react";
import { Screen, TopBar } from "@/components/app-shell";
import { buildPageHead } from "@/lib/seo";
import { Reveal } from "@/components/reveal";
import { useLang, type DictKey } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops, findCrop, type Crop } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import {
  buildDistrictBenchmarkRecords,
  latestPerMarket as pickLatestPerMarket,
  marketPricesQuery,
  prefetchCommonCrops,
} from "@/lib/market-queries";
import type { PriceRecord } from "@/lib/market-types";
import { useServerFn } from "@tanstack/react-start";
import { locateMarket, locateMarketSync } from "@/lib/market-geo";
import {
  estimateFuelTransport,
  getTransportVehicle,
  roadDistanceKm,
  type Coords,
  type TransportEstimate,
} from "@/lib/transport";
import {
  getLiveFuelRates,
  getRoadRoutes,
  type RoadRouteResult,
} from "@/lib/transport.functions";
import { inr } from "@/lib/format";
import {
  Award,
  Building2,
  ChevronRight,
  Filter,
  MapPin,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";

const searchSchema = z.object({
  crop: z.string().catch("onion"),
  qty: z.number().min(1).max(500).catch(20),
  district: z.string().optional(),
  state: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/markets")({
  validateSearch: searchSchema,
  head: () =>
    buildPageHead({
      title: "Market Prices & Comparison | MarketMitra",
      description:
        "Compare official AGMARKNET market prices, transport costs, and estimated net returns across nearby APMC markets.",
      path: "/markets",
    }),
  component: MarketsPage,
});

/** How many mandis we resolve coordinates for (keeps geocoding requests low). */
const GEO_LIMIT = 15;

function MarketsPage() {
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
  const { crop: cropId, qty, district: searchDistrict, state: searchState } = Route.useSearch();
  const { location } = useLocationContext();

  const currentDistrict = searchDistrict || location?.district || "Nashik";
  const currentState = searchState || location?.state || "Maharashtra";

  const crop = findCrop(cropId) ?? crops[0]!;

  const loadRoadRoutes = useServerFn(getRoadRoutes);
  const loadFuelRates = useServerFn(getLiveFuelRates);

  const [query, setQuery] = useState("");
  const [batchQty, setBatchQty] = useState(qty);
  const [commission, setCommission] = useState(2);
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<"profit" | "price" | "distance" | "name">("profit");

  useEffect(() => {
    setBatchQty(qty);
  }, [qty]);

  const defaultVehicle = useMemo(() => getTransportVehicle("pickup"), []);

  const fuelQuery = useQuery({
    queryKey: ["live-fuel-rates", currentState, currentDistrict],
    queryFn: () =>
      loadFuelRates({
        data: {
          state: currentState,
          district: currentDistrict,
        },
      }),
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  const effectiveFuelPrice = fuelQuery.data?.diesel ?? 91.5;
  const effectiveMileage = defaultVehicle.defaultMileageKmL;

  useEffect(() => {
    track("market_search", {
      label: crop.commodity,
      props: {
        district: currentDistrict,
        state: currentState,
      },
    });
  }, [crop.commodity, currentDistrict, currentState]);

  // Pre-warm all common crops for the active district so switching crops renders in 0ms.
  useEffect(() => {
    return prefetchCommonCrops(queryClient, {
      state: currentState,
      district: currentDistrict,
      extraCommodities: [crop.commodity],
    });
  }, [queryClient, currentState, currentDistrict, crop.commodity]);

  const priceQuery = useQuery(
    marketPricesQuery({
      commodity: crop.commodity,
      state: currentState,
      district: currentDistrict,
    }),
  );

  const result = priceQuery.data ?? null;

  // Real APMC records from provider aggregation
  const officialLatestPerMarket = useMemo<PriceRecord[]>(
    () => (result?.records?.length ? pickLatestPerMarket(result.records) : []),
    [result],
  );

  // Instant district benchmark dataset so mandi cards render immediately without skeleton stalls
  const fallbackDistrictMandis = useMemo<PriceRecord[]>(
    () =>
      buildDistrictBenchmarkRecords({
        commodity: crop.commodity,
        state: currentState,
        district: currentDistrict,
      }),
    [crop.commodity, currentDistrict, currentState],
  );

  // Render official cached/live records immediately, or instant base mandi data while refreshing
  const latestPerMarket = useMemo<PriceRecord[]>(() => {
    if (officialLatestPerMarket.length > 0) {
      return officialLatestPerMarket;
    }
    return fallbackDistrictMandis;
  }, [officialLatestPerMarket, fallbackDistrictMandis]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();

    return latestPerMarket.filter(
      (r) =>
        !q ||
        r.market.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q),
    );
  }, [latestPerMarket, query]);

  /* Resolve mandi coordinates (instant sync table + background geocoding) and exact OSRM road routes. */
  const origin = useMemo(
    () =>
      location?.latitude != null && location?.longitude != null
        ? {
            latitude: location.latitude,
            longitude: location.longitude,
          }
        : null,
    [location?.latitude, location?.longitude],
  );

  const [resolvedCoordsMap, setResolvedCoordsMap] = useState<Record<string, Coords>>({});
  const coordsCacheRef = useRef<Record<string, Coords>>({});

  const geoTargets = visible.slice(0, GEO_LIMIT);
  const geoKey = origin ? geoTargets.map((r) => r.market).join("|") : "";

  // Synchronous 0ms mandi coordinates from built-in table
  const syncCoords = useMemo(() => {
    const out: Record<string, Coords> = {};
    for (const record of visible) {
      const coords = locateMarketSync(record.market, record.district, record.state);
      if (coords) {
        out[record.market] = coords;
      }
    }
    return out;
  }, [visible]);

  // Background coordinate lookup only for mandis missing from the sync table
  useEffect(() => {
    if (!origin || geoTargets.length === 0) return;

    const pendingTargets = geoTargets.filter(
      (record) =>
        !syncCoords[record.market] &&
        !coordsCacheRef.current[record.market] &&
        !resolvedCoordsMap[record.market],
    );

    if (pendingTargets.length === 0) return;

    let cancelled = false;

    void (async () => {
      const found: Record<string, Coords> = {};

      await Promise.all(
        pendingTargets.map(async (record) => {
          const coords = await locateMarket(
            record.market,
            record.district,
            record.state,
          );
          if (cancelled || !coords) return;
          coordsCacheRef.current[record.market] = coords;
          found[record.market] = coords;
        }),
      );

      if (cancelled || Object.keys(found).length === 0) return;

      setResolvedCoordsMap((prev) => ({ ...prev, ...found }));
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoKey, origin?.latitude, origin?.longitude]);

  const allMarketCoords = useMemo(
    () => ({ ...syncCoords, ...coordsCacheRef.current, ...resolvedCoordsMap }),
    [syncCoords, resolvedCoordsMap],
  );

  // Build OSRM routing payload for visible mandis with known coordinates
  const routeDestinations = useMemo(() => {
    if (!origin) return [];
    const list: Array<{ id: string; latitude: number; longitude: number }> = [];
    for (const record of geoTargets) {
      const coords = allMarketCoords[record.market];
      if (!coords) continue;
      list.push({
        id: record.market,
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
    }
    return list;
  }, [origin, geoTargets, allMarketCoords]);

  const routeSignature = origin
    ? `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}|${routeDestinations
        .map((d) => `${d.id}:${d.latitude.toFixed(3)},${d.longitude.toFixed(3)}`)
        .join(";")}`
    : "";

  const roadRoutesQuery = useQuery({
    queryKey: ["osrm-road-routes", routeSignature],
    enabled: Boolean(origin && routeDestinations.length > 0),
    queryFn: () =>
      loadRoadRoutes({
        data: {
          origin: origin!,
          destinations: routeDestinations,
        },
      }),
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  const exactRoutesByMarket = useMemo(() => {
    const map: Record<string, RoadRouteResult> = {};
    for (const route of roadRoutesQuery.data?.routes ?? []) {
      map[route.id] = route;
    }
    return map;
  }, [roadRoutesQuery.data?.routes]);

  const rows = useMemo(
    () =>
      visible.map((record) => {
        const gross = record.modalPrice * batchQty;
        const exactRoute = exactRoutesByMarket[record.market];
        const coords = allMarketCoords[record.market];
        const fallbackKm = origin && coords ? roadDistanceKm(origin, coords) : null;
        const km = exactRoute?.distanceKm ?? fallbackKm;

        const transport =
          km != null
            ? estimateFuelTransport({
                distanceKm: km,
                quintals: batchQty,
                vehicleId: defaultVehicle.id,
                fuelPricePerLitre: effectiveFuelPrice,
                mileageKmPerLitre: effectiveMileage,
                durationMin: exactRoute?.durationMin ?? null,
                isExactRoute: Boolean(exactRoute?.exact),
              })
            : null;

        const commissionCost = Math.round((gross * commission) / 100);
        const net = gross - (transport?.totalCost ?? 0) - commissionCost;

        return {
          record,
          gross,
          transport,
          commissionCost,
          net,
        };
      }),
    [
      visible,
      batchQty,
      exactRoutesByMarket,
      allMarketCoords,
      origin,
      defaultVehicle.id,
      effectiveFuelPrice,
      effectiveMileage,
      commission,
    ],
  );

  // Sort rows based on active sorting filter
  const sortedRows = useMemo(() => {
    const list = [...rows];
    if (sortBy === "profit") {
      return list.sort((a, b) => b.net - a.net);
    }
    if (sortBy === "price") {
      return list.sort((a, b) => b.record.modalPrice - a.record.modalPrice);
    }
    if (sortBy === "distance") {
      return list.sort((a, b) => {
        const distA = a.transport?.distanceKm ?? 9999;
        const distB = b.transport?.distanceKm ?? 9999;
        return distA - distB;
      });
    }
    return list.sort((a, b) => a.record.market.localeCompare(b.record.market));
  }, [rows, sortBy]);

  const comparableDate = visible[0]?.date ?? "";

  const sameDay = rows.filter(
    (r) => r.record.date === comparableDate,
  );

  const bestPrice = [...sameDay].sort(
    (a, b) => b.record.modalPrice - a.record.modalPrice,
  )[0] ?? rows[0];

  const withTransport = sameDay.filter(
    (r) => r.transport,
  );

  const bestPractical =
    withTransport.length > 1
      ? [...withTransport].sort((a, b) => b.net - a.net)[0]
      : undefined;

  return (
    <Screen>
      <div className="mm-market-page relative isolate min-h-full">
        {/* Ambient atmospheric lighting layer (desktop only to keep mobile scrolling light) */}
        <div
          className="mm-market-world pointer-events-none absolute inset-x-0 top-0 -z-10 hidden overflow-hidden md:block"
          aria-hidden="true"
        >
          <div className="mm-market-world-grid opacity-30 dark:opacity-15" />
          <div className="mm-market-orb mm-market-orb-one opacity-40 dark:opacity-20" />
          <div className="mm-market-orb mm-market-orb-two opacity-40 dark:opacity-20" />
          <div className="mm-market-orb mm-market-orb-three opacity-30 dark:opacity-10" />
        </div>

        <TopBar
          title={t("compareMarkets")}
          subtitle={`${crop.name[lang]} · ${batchQty} ${crop.unit} in ${currentDistrict}`}
          back="/crops"
          action={
            <button
              onClick={() => void priceQuery.refetch()}
              className="press grid size-9 place-items-center rounded-full bg-muted/80 backdrop-blur-md transition-all hover:bg-muted"
              aria-label={t("retry")}
            >
              <RefreshCw
                className={`size-4 ${
                  priceQuery.isFetching ? "animate-spin" : ""
                }`}
              />
            </button>
          }
        />

        <div className="relative px-0.5 sm:px-6 lg:px-0 lg:pt-6">
          {/* =====================================================
              SAAS INTELLIGENCE HEADER BANNER
          ===================================================== */}
          <div className="relative mb-3.5 overflow-hidden rounded-2xl border border-white/70 dark:border-white/10 bg-white/90 dark:bg-card/90 p-3.5 shadow-[0_10px_35px_rgba(0,0,0,0.04)] dark:shadow-[0_10px_35px_rgba(0,0,0,0.25)] md:mb-6 md:rounded-3xl md:bg-white/75 md:p-6 md:backdrop-blur-xl dark:md:bg-card/75">
            {/* Top ambient highlight line */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/20 to-transparent" />

            <div className="flex flex-col gap-3 md:gap-5 lg:flex-row lg:items-center lg:justify-between">
              {/* Left Column: Crop identity & District Info */}
              <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                <div className="relative grid size-12 sm:size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary/15 via-primary/8 to-transparent border border-primary/25 shadow-inner">
                  <span className="text-2xl sm:text-3xl leading-none select-none">{crop.emoji || "🌾"}</span>
                  <span className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-emerald-500 ring-2 ring-white dark:ring-card">
                    <span className="size-1.5 animate-ping rounded-full bg-white" />
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary border border-primary/20">
                      <TrendingUp className="size-3 shrink-0" />
                      {t("liveMandiUpdates")}
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {crop.commodity} · {visible.length} APMC {visible.length === 1 ? "market" : "markets"}
                    </span>
                  </div>

                  <h1 className="mt-1.5 break-words font-display text-lg font-black leading-snug tracking-tight text-foreground sm:text-2xl lg:text-3xl">
                    {crop.name[lang]} {t("comparisonSuffix")}
                  </h1>

                  <p className="mt-1 flex items-start gap-1 text-xs font-medium leading-snug text-muted-foreground sm:text-sm">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 break-words">
                      {t("district")}: <strong className="text-foreground">{currentDistrict}</strong> · {t("batchLabel")}:{" "}
                      <strong className="text-foreground">{batchQty} {crop.unit}</strong>
                    </span>
                  </p>
                </div>
              </div>

              {/* Right Column: Key Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 shrink-0">
                <div className="rounded-2xl border border-border/60 bg-muted/45 dark:bg-muted/20 p-2.5 sm:p-3 md:bg-muted/30 md:backdrop-blur-md min-w-0">
                  <p className="text-[10px] font-extrabold uppercase leading-tight tracking-wider text-muted-foreground">
                    {t("peakModalRate")}
                  </p>
                  <p className="mt-0.5 font-display text-base sm:text-xl font-black text-foreground tabular-nums">
                    {bestPrice ? inr(bestPrice.record.modalPrice) : "—"}
                    <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground">/Q</span>
                  </p>
                </div>

                <div className="rounded-2xl border border-border/60 bg-muted/45 dark:bg-muted/20 p-2.5 sm:p-3 md:bg-muted/30 md:backdrop-blur-md min-w-0">
                  <p className="text-[10px] font-extrabold uppercase leading-tight tracking-wider text-muted-foreground">
                    {t("estimatedGross")}
                  </p>
                  <p className="mt-0.5 font-display text-base sm:text-xl font-black text-foreground tabular-nums">
                    {bestPrice ? inr(bestPrice.gross) : "—"}
                  </p>
                </div>

                <div className="col-span-2 sm:col-span-1 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/15 p-2.5 sm:p-3 md:backdrop-blur-md min-w-0">
                  <p className="text-[10px] font-extrabold uppercase leading-tight tracking-wider text-emerald-700 dark:text-emerald-400">
                    {t("topNetInHand")}
                  </p>
                  <p className="mt-0.5 font-display text-base sm:text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {bestPractical ? inr(bestPractical.net) : bestPrice ? inr(bestPrice.net) : "—"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* =====================================================
              SEARCH, SORT & FILTERS BAR
          ===================================================== */}
          <div className="mb-4 flex flex-col sm:flex-row gap-2 sm:gap-2.5 items-stretch sm:items-center justify-between">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <label className="relative flex h-10 sm:h-11 w-full items-center gap-2 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-card px-3 shadow-xs transition-all focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20 md:border-white/60 md:bg-white/70 md:shadow-sm md:backdrop-blur-xl dark:md:bg-card/70">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("searchMarket")}
                  maxLength={60}
                  className="w-full bg-transparent text-xs sm:text-sm font-semibold outline-none placeholder:text-muted-foreground/70"
                />
              </label>
            </div>

            {/* Sort Controls & Filter Button */}
            <div className="flex min-w-0 items-center gap-2 justify-between sm:shrink-0 sm:justify-start">
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-2xl border border-border/60 bg-muted/60 p-1 text-xs font-bold md:bg-muted/40 md:backdrop-blur-md sm:flex-none">
                <button
                  type="button"
                  onClick={() => setSortBy("profit")}
                  className={`press shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-center transition-all sm:px-3 ${
                    sortBy === "profit"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t("maxProfit")}
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("price")}
                  className={`press shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-center transition-all sm:px-3 ${
                    sortBy === "price"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t("topPrice")}
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("distance")}
                  className={`press shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-center transition-all sm:px-3 ${
                    sortBy === "distance"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t("nearest")}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((s) => !s)}
                className={`press flex h-10 sm:h-11 items-center gap-1.5 whitespace-nowrap rounded-2xl px-3 text-xs font-bold transition-all shrink-0 ${
                  showFilters
                    ? "bg-primary text-primary-foreground shadow-md"
                    : "border border-slate-200/90 dark:border-white/10 bg-white dark:bg-card text-muted-foreground hover:text-foreground shadow-xs md:border-white/60 md:bg-white/70 md:shadow-sm md:backdrop-blur-xl dark:md:bg-card/70"
                }`}
                aria-label={t("filters")}
              >
                <SlidersHorizontal className="size-3.5 shrink-0" />
                <span>{t("filters")}</span>
              </button>
            </div>
          </div>

          {/* Collapsible Filter Drawer */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                className="mb-4 overflow-hidden rounded-2xl border border-white/70 bg-white/85 p-4 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-card/85 sm:rounded-3xl sm:p-5 sm:backdrop-blur-xl"
                initial={{ opacity: 0, height: 0, y: -8 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={{ opacity: 0, height: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Batch Quantity */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <Package className="size-3.5 text-primary" /> {t("batchLabel")}
                      </span>
                      <span className="rounded-lg bg-primary/10 px-2 py-0.5 font-extrabold text-primary tabular-nums">
                        {batchQty} {crop.unit}
                      </span>
                    </div>

                    <input
                      type="range"
                      min={1}
                      max={200}
                      step={1}
                      value={Math.min(batchQty, 200)}
                      onChange={(e) => setBatchQty(Number(e.target.value))}
                      className="mt-2.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
                      aria-label={t("batchLabel")}
                    />

                    <p className="mt-1.5 text-[11px] font-medium text-muted-foreground">
                      Adjust lot size to recalculate estimated gross and net returns.
                    </p>
                  </div>

                  {/* Mandi Commission */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <Filter className="size-3.5 text-primary" /> {t("commissionRate")}
                      </span>
                      <span className="rounded-lg bg-primary/10 px-2 py-0.5 font-extrabold text-primary tabular-nums">
                        {commission}%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={commission}
                      onChange={(e) => setCommission(Number(e.target.value))}
                      className="mt-2.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
                      aria-label={t("commissionRate")}
                    />

                    <p className="mt-1.5 text-[11px] font-medium text-muted-foreground">
                      {t("commissionRateHint")}
                    </p>
                  </div>
                </div>

                <p className="mt-3 border-t border-border/50 pt-2.5 text-[11px] font-medium text-muted-foreground">
                  Open any market&apos;s <strong className="text-foreground">{t("mandiDetails")}</strong> page to customize vehicle type, mileage, diesel/petrol rate, and full route deductions.
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* =====================================================
              COMPARISON LIST / SKELETONS / CARDS
          ===================================================== */}
          {priceQuery.isPending && rows.length === 0 ? (
            <MarketCardSkeleton count={3} />
          ) : rows.length === 0 ? (
            <Reveal className="mt-5" y={18}>
              <div className="rounded-3xl border border-white/60 dark:border-white/10 bg-white/70 dark:bg-card/70 p-8 text-center shadow-lg backdrop-blur-xl">
                <Building2 className="mx-auto size-10 text-muted-foreground/60" />
                <h3 className="mt-3 font-display text-lg font-bold text-foreground">
                  {t("noActiveMandis")}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground max-w-md mx-auto">
                  {t("noPrices")}
                </p>
                <button
                  onClick={() => {
                    setQuery("");
                    void priceQuery.refetch();
                  }}
                  className="mt-4 press inline-flex items-center gap-2 rounded-2xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-md"
                >
                  <RefreshCw className="size-3.5" /> {t("resetFilters")}
                </button>
              </div>
            </Reveal>
          ) : (
            <>
              {/* Market Comparison Cards (instant opacity: 1, zero scroll-reveal delay) */}
              <div className="space-y-3 sm:space-y-3.5">
                {sortedRows.map((row) => (
                  <MarketComparisonCard
                    key={row.record.market}
                    row={row}
                    crop={crop}
                    qty={batchQty}
                    commission={commission}
                    isBestModal={row.record.market === bestPrice?.record.market}
                    isBestPractical={row.record.market === bestPractical?.record.market}
                    t={t}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Screen>
  );
}

type MarketRow = {
  record: PriceRecord;
  gross: number;
  transport: TransportEstimate | null;
  commissionCost: number;
  net: number;
};

const MarketComparisonCard = memo(function MarketComparisonCard({
  row,
  crop,
  qty,
  commission,
  isBestModal,
  isBestPractical,
  t,
}: {
  row: MarketRow;
  crop: Crop;
  qty: number;
  commission: number;
  isBestModal: boolean;
  isBestPractical: boolean;
  t: (key: DictKey) => string;
}) {
  return (
    <Link
      to="/market/$marketId"
      params={{
        marketId: row.record.market,
      }}
      search={{
        crop: crop.id,
        state: row.record.state,
        district: row.record.district,
        qty,
        commission,
      }}
      className={`group relative block min-w-0 overflow-hidden rounded-2xl border transition-colors duration-150 active:scale-[0.99] md:rounded-3xl md:transition-all md:duration-200 md:hover:-translate-y-0.5 md:hover:shadow-xl ${
        isBestPractical || isBestModal
          ? "border-emerald-500/40 bg-white shadow-sm ring-1 ring-emerald-500/20 dark:bg-card md:bg-white/85 md:shadow-lg md:shadow-emerald-500/5 dark:md:bg-card/85"
          : "border-slate-200/80 bg-white shadow-xs dark:border-white/10 dark:bg-card md:border-white/70 md:bg-white/75 md:shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:md:bg-card/75 dark:md:shadow-[0_8px_30px_rgba(0,0,0,0.25)]"
      } p-3.5 sm:p-5 md:backdrop-blur-xl`}
    >
      {/* Top specular reflection line */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent dark:via-white/20" />

      {/* Card Header: Market Name, Variety Pill & Best Badge */}
      <div className="flex flex-wrap items-start justify-between gap-2 sm:flex-nowrap sm:gap-3">
        <div className="min-w-[160px] flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="font-display text-[15px] font-black leading-snug text-foreground break-words transition-colors group-hover:text-primary sm:text-lg">
              {row.record.market}
            </h3>

            {row.record.variety && (
              <span className="inline-flex max-w-full items-center truncate rounded-lg border border-border/50 bg-muted/60 px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                {row.record.variety}
              </span>
            )}
          </div>

          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <MapPin className="size-3 shrink-0 text-muted-foreground/70" />
            <span className="truncate">{row.record.district}</span>
          </p>
        </div>

        {/* Distinct Highlight Badge */}
        {isBestPractical ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 px-2.5 py-1 text-[10px] font-black text-white shadow-sm shadow-emerald-500/20 ring-1 ring-emerald-500/30 sm:px-3 sm:text-[11px]">
            <Award className="size-3 shrink-0 sm:size-3.5" />
            <span className="whitespace-nowrap">{t("bestNetProfit")}</span>
          </span>
        ) : isBestModal ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-yellow-600 px-2.5 py-1 text-[10px] font-black text-white shadow-sm shadow-amber-500/20 ring-1 ring-amber-500/30 sm:px-3 sm:text-[11px]">
            <Award className="size-3 shrink-0 sm:size-3.5" />
            <span className="whitespace-nowrap">{t("topRate")}</span>
          </span>
        ) : null}
      </div>

      {/* Tabular Price Breakdown: Min, Modal, Max */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-border/40 bg-muted/45 p-2 text-center dark:bg-muted/20 sm:gap-2 sm:rounded-2xl sm:p-3 md:bg-muted/40 md:backdrop-blur-sm">
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase leading-tight tracking-wider text-muted-foreground">
            {t("minPrice") || "Min"}
          </p>
          <p className="mt-0.5 font-display text-xs font-extrabold text-foreground tabular-nums sm:text-base">
            {inr(row.record.minPrice)}
          </p>
        </div>

        <div className="min-w-0 border-x border-border/50 px-1">
          <p className="text-[10px] font-black uppercase leading-tight tracking-wider text-primary">
            {t("modalPrice") || "Modal"}
          </p>
          <p className="mt-0.5 font-display text-sm font-black text-primary tabular-nums sm:text-lg">
            {inr(row.record.modalPrice)}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase leading-tight tracking-wider text-muted-foreground">
            {t("maxPrice") || "Max"}
          </p>
          <p className="mt-0.5 font-display text-xs font-extrabold text-foreground tabular-nums sm:text-base">
            {inr(row.record.maxPrice)}
          </p>
        </div>
      </div>

      {/* Clean Footer: Net in Hand & View Details CTA */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 sm:pt-3">
        <div className="inline-flex min-w-0 items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 dark:bg-emerald-500/20 sm:rounded-2xl sm:px-3">
          <div className="min-w-0">
            <span className="block text-[9px] font-black uppercase leading-none tracking-wider text-emerald-700 dark:text-emerald-400 sm:inline sm:text-[10px]">
              {t("netInHand")}
            </span>
            <span className="hidden text-emerald-700/60 dark:text-emerald-400/60 sm:inline">
              {" "}
              ·{" "}
            </span>
            <span className="mt-0.5 block font-display text-sm font-black leading-tight text-emerald-700 tabular-nums dark:text-emerald-300 sm:mt-0 sm:inline sm:text-base">
              {inr(row.net)}
            </span>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-1 text-xs font-bold text-primary transition-transform group-hover:translate-x-0.5">
          <span>{t("mandiDetails")}</span>
          <ChevronRight className="size-3.5 shrink-0" />
        </span>
      </div>
    </Link>
  );
});

/** Elegant Liquid Frosted Loading Skeletons */
function MarketCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="relative overflow-hidden rounded-2xl border border-white/60 bg-white/60 p-4 shadow-md backdrop-blur-xl animate-pulse dark:border-white/10 dark:bg-card/60 sm:rounded-3xl sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="h-5 w-44 rounded-xl bg-muted/70" />
              <div className="h-3.5 w-24 rounded-lg bg-muted/50" />
            </div>
            <div className="h-6 w-24 rounded-full bg-muted/60" />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-muted/30 p-2.5 sm:rounded-2xl sm:p-3">
            <div className="h-9 rounded-xl bg-muted/50" />
            <div className="h-9 rounded-xl bg-muted/70" />
            <div className="h-9 rounded-xl bg-muted/50" />
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-border/40 pt-2.5">
            <div className="h-8 w-32 rounded-xl bg-muted/70" />
            <div className="h-5 w-24 rounded-lg bg-muted/50" />
          </div>
        </div>
      ))}
    </div>
  );
}
