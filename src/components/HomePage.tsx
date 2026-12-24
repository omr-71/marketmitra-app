import { Link, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useId, useMemo, useState, type ComponentType } from "react";

import { Screen } from "@/components/app-shell";
import { LocationCard } from "@/components/location-card";
import { UnavailableState } from "@/components/market-meta";
import { Reveal } from "@/components/reveal";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { RowSkeleton, Shimmer } from "@/components/skeletons";
import { Button } from "@/components/ui/button";
import { AndroidAppDownload } from "@/components/android-app-download";
import { LogoMark } from "@/components/brand";
import { openMitraAI, preloadMitraAI } from "@/components/mitra-ai-launcher";
import { MitraAiLogo } from "@/components/mitra-ai-logo";

import { useLang, type DictKey } from "@/lib/i18n";
import { useFeature } from "@/lib/features";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import { useSession } from "@/lib/session";
import { useLocationContext, type FarmLocation } from "@/lib/location";
import { crops, findCrop, type Crop, type Lang } from "@/lib/crops";
import { marketDistrictMatches } from "@/lib/market-district";
import { marketRecordAgeDays } from "@/lib/market-freshness";
import {
  buildRecentPriceHistoryWindow,
  latestPerMarket,
  latestRollingPerMarket,
  marketPricesQuery,
  prefetchCommonCrops,
  scopedMarketPricesQuery,
} from "@/lib/market-queries";
import { fetchPriceHistory, type PricePoint } from "@/lib/market.functions";
import { readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import type { WeatherResult } from "@/lib/weather.functions";
import type { PriceRecord } from "@/lib/market-types";
import { computeNicePriceYAxis, formatIstDateTime, inr, useIstNow } from "@/lib/format";
import {
  bestFarmingWindow,
  conditionLabel,
  shortConditionLabel,
  todayInsight,
  uvLabel,
} from "@/lib/farm-insights";
import {
  formatShortChartDate,
  localizeDistrict,
  localizeLocationLine,
  localizeMarketName,
  localizeUnit,
  localizeVariety,
} from "@/lib/market-locale";

import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CloudRain,
  CloudSun,
  Droplets,
  Landmark,
  Lightbulb,
  MapPin,
  Navigation,
  RefreshCw,
  Sun,
  TrendingUp,
  Wind,
} from "lucide-react";

/* =========================================================
   HOME PAGE
========================================================= */

const HOME_PRICES_SWR_TTL_MS = 24 * 60 * 60 * 1000;
const HOME_WEATHER_SWR_TTL_MS = 6 * 60 * 60 * 1000;
const HOME_TREND_SWR_TTL_MS = 12 * 60 * 60 * 1000;
const HOME_DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function useIsDesktopViewport(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia(HOME_DESKTOP_MEDIA_QUERY).matches : false,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia(HOME_DESKTOP_MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    setIsDesktop(mql.matches);
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, []);

  return isDesktop;
}

function homePricesCacheKey(
  state: string | undefined,
  district: string | undefined,
  commodity: string,
): string {
  return `mm-home-prices:v1:${(state ?? "").toLowerCase()}:${(district ?? "").toLowerCase()}:${commodity.toLowerCase()}`;
}

function homeTrendCacheKey(
  state: string | undefined,
  district: string | undefined,
  commodity: string,
  market: string | undefined,
): string {
  return `mm-home-trend:v1:${(state ?? "").toLowerCase()}:${(district ?? "").toLowerCase()}:${commodity.toLowerCase()}:${(market ?? "").toLowerCase()}`;
}

function homeWeatherCacheKey(
  lat: number | null | undefined,
  lon: number | null | undefined,
): string {
  const latKey = lat != null ? lat.toFixed(2) : "none";
  const lonKey = lon != null ? lon.toFixed(2) : "none";
  return `mm-home-weather:v1:${latKey}:${lonKey}`;
}

export function HomePage() {
  const { t, lang } = useLang();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { profile, loading: profileLoading } = useSession();
  const { location } = useLocationContext();
  const { quintals: syncedQty } = useSyncedFarmMemory();
  const isDesktop = useIsDesktopViewport();

  // Lightly prefetch top tab routes after /home paints so switching bottom tabs feels instant.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      void router.preloadRoute({ to: "/markets" }).catch(() => undefined);
      void router.preloadRoute({ to: "/weather" }).catch(() => undefined);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [router]);

  const savedIds = useMemo(
    () => (profile?.saved_crops?.length ? profile.saved_crops : ["onion"]),
    [profile?.saved_crops],
  );
  const primary = findCrop(savedIds[0]!) ?? crops[0]!;

  // Defer multi-crop pre-warming until well after cold startup so Home gets 100% bandwidth first.
  useEffect(() => {
    if (!location?.state || !location?.district) return;
    let cancelPrefetch: (() => void) | undefined;
    const savedCommodities = savedIds
      .map((id) => findCrop(id)?.commodity)
      .filter((c): c is string => Boolean(c));
    const timer = window.setTimeout(() => {
      cancelPrefetch = prefetchCommonCrops(queryClient, {
        state: location.state,
        district: location.district,
        extraCommodities: [primary.commodity, ...savedCommodities],
      });
    }, 2500);
    return () => {
      window.clearTimeout(timer);
      cancelPrefetch?.();
    };
  }, [queryClient, location?.state, location?.district, primary.commodity, savedIds]);

  const priceQuery = useQuery({
    ...marketPricesQuery({
      commodity: primary.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
    }),
    staleTime: 2 * 60 * 1000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });

  // Also prefetch the exact scoped markets query used by Compare Markets so /home hero & tab switch match 1:1
  const scopedQuery = useQuery({
    ...scopedMarketPricesQuery({
      commodity: primary.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
      userLat: location?.latitude ?? null,
      userLon: location?.longitude ?? null,
    }),
    enabled: Boolean(location?.state && location?.district),
    refetchOnWindowFocus: false,
  });

  const weatherQuery = useQuery({
    ...weatherQueryOptions(location?.latitude, location?.longitude),
    refetchOnWindowFocus: false,
  });

  const pricesSwrKey = homePricesCacheKey(location?.state, location?.district, primary.commodity);
  const weatherSwrKey = homeWeatherCacheKey(location?.latitude, location?.longitude);

  // Instant SWR hydration from localStorage (<300ms on repeat open) while live queries refresh silently
  const cachedRecords = useMemo(() => {
    const entry = readSwrCache<PriceRecord[]>(pricesSwrKey, HOME_PRICES_SWR_TTL_MS);
    return entry?.data?.length ? entry.data : null;
  }, [pricesSwrKey]);

  const cachedWeather = useMemo(() => {
    const entry = readSwrCache<ActiveWeather>(weatherSwrKey, HOME_WEATHER_SWR_TTL_MS);
    return entry?.data ?? null;
  }, [weatherSwrKey]);

  const rawRecords = priceQuery.data?.records;
  const liveLatestRecords = useMemo(() => {
    // Prefer fresh (<= 3d) district rows from the shared scoped query so /home & Compare Markets
    // show the exact same verified winner (e.g. Sinnar-Nandur Shingote ₹1,800 instead of stale Satana ₹1,675).
    const scopedRaw = scopedQuery.data?.records;
    if (scopedRaw?.length && location?.district) {
      const districtScoped = latestRollingPerMarket(scopedRaw).filter((r) =>
        marketDistrictMatches(r.district, location.district),
      );
      if (districtScoped.length > 0) {
        const fresh = districtScoped.filter((r) => {
          const age = marketRecordAgeDays(r.date);
          return age !== null && age >= 0 && age <= 3;
        });
        const pool = fresh.length > 0 ? fresh : districtScoped;
        return [...pool].sort((a, b) => b.modalPrice - a.modalPrice);
      }
    }
    if (!rawRecords?.length) return null;
    const current = latestPerMarket(rawRecords);
    if (current.length > 0) return current;
    const rolling = latestRollingPerMarket(rawRecords);
    return rolling.length > 0 ? rolling : null;
  }, [scopedQuery.data?.records, location?.district, rawRecords]);

  // Persist last validated real records to localStorage for instant next launch
  useEffect(() => {
    if (liveLatestRecords?.length) {
      writeSwrCache(pricesSwrKey, liveLatestRecords);
    }
  }, [pricesSwrKey, liveLatestRecords]);

  // Persist last successful weather payload to localStorage for instant next launch
  useEffect(() => {
    if (weatherQuery.data?.ok) {
      writeSwrCache(weatherSwrKey, weatherQuery.data);
    }
  }, [weatherSwrKey, weatherQuery.data]);

  const records = useMemo(() => {
    if (liveLatestRecords?.length) return liveLatestRecords;
    if (cachedRecords?.length) {
      const current = latestPerMarket(cachedRecords);
      return current.length > 0 ? current : latestRollingPerMarket(cachedRecords);
    }
    return [];
  }, [liveLatestRecords, cachedRecords]);
  const best = records[0];
  const weather = weatherQuery.data?.ok ? weatherQuery.data : cachedWeather;

  // Cached recent historical trend for the district's lead mandi (shared query key with Market Detail & Forecast)
  const trendState = best?.state ?? location?.state ?? "";
  const trendDistrict = best?.district ?? location?.district ?? "";
  const trendMarket = best?.market ?? "";
  const trendSwrKey = homeTrendCacheKey(trendState, trendDistrict, primary.commodity, trendMarket);

  const cachedTrendPoints = useMemo(() => {
    if (!trendMarket) return null;
    const entry = readSwrCache<PricePoint[]>(trendSwrKey, HOME_TREND_SWR_TTL_MS);
    return entry?.data?.length ? entry.data : null;
  }, [trendSwrKey, trendMarket]);

  const trendHistoryQuery = useQuery({
    queryKey: ["history", primary.commodity, trendState, trendDistrict, trendMarket],
    queryFn: () =>
      fetchPriceHistory({
        data: {
          commodity: primary.commodity,
          state: trendState,
          district: trendDistrict,
          market: trendMarket,
        },
      }),
    enabled: Boolean(trendState && trendDistrict && trendMarket),
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const pts = trendHistoryQuery.data?.points;
    if (trendMarket && pts?.length) {
      writeSwrCache(trendSwrKey, pts);
    }
  }, [trendSwrKey, trendMarket, trendHistoryQuery.data?.points]);

  const trendWindow = useMemo(() => {
    const sourcePoints = trendHistoryQuery.data?.points?.length
      ? trendHistoryQuery.data.points
      : (cachedTrendPoints ?? []);
    return buildRecentPriceHistoryWindow(sourcePoints, best, 21);
  }, [trendHistoryQuery.data?.points, cachedTrendPoints, best]);

  const trendPending =
    (priceQuery.isPending && records.length === 0) ||
    (Boolean(trendMarket) && trendHistoryQuery.isPending && trendWindow.points.length === 0);

  const farmingWindow = useMemo(
    () => (isDesktop && weather ? bestFarmingWindow(weather, lang) : null),
    [isDesktop, weather, lang],
  );
  const weatherInsight = useMemo(
    () => (isDesktop && weather ? todayInsight(weather, lang) : null),
    [isDesktop, weather, lang],
  );

  const refetchWeather = weatherQuery.refetch;
  const onRetryWeather = useCallback(() => {
    void refetchWeather();
  }, [refetchWeather]);

  const refetchPrices = priceQuery.refetch;
  const onRetryPrices = useCallback(() => {
    void refetchPrices();
  }, [refetchPrices]);

  const WeatherIcon = weather
    ? weather.current.code !== null && weather.current.code <= 1
      ? Sun
      : weather.current.code !== null && weather.current.code >= 51
        ? CloudRain
        : CloudSun
    : CloudSun;

  const localizedLocation = location
    ? localizeLocationLine(
        {
          place: location.place || location.city || location.district,
          district: location.district,
          state: location.state,
        },
        lang,
      )
    : null;
  const locationLabel = localizedLocation?.primary || t("locationNeeded");
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || "";
  const mitraFeature = useFeature("mitra_ai");
  const showMitraEntry = mitraFeature?.enabled !== false;

  // Idle-preload Mitra AI chunk on mobile so tapping the 3D Mitra card opens with zero lag.
  useEffect(() => {
    if (typeof window === "undefined" || !showMitraEntry) return;
    if (window.innerWidth >= 768) return;
    const timer = window.setTimeout(() => preloadMitraAI(), 900);
    return () => window.clearTimeout(timer);
  }, [showMitraEntry]);

  return (
    <Screen>
      {/* Mobile safe-area top shield so scrolled content never bleeds behind the status bar */}
      <div
        aria-hidden="true"
        className="sticky top-0 z-30 -mx-3.5 h-[var(--mm-safe-top,env(safe-area-inset-top,0px))] bg-[#f9fafb] dark:bg-[#0B0F0D] sm:-mx-6 lg:hidden"
      />
      <main className="pb-12 pt-2 md:pt-4">
        {/* =====================================================
            HEADER / WELCOME
        ===================================================== */}
        <Reveal>
          <header className="mb-3 flex items-center justify-between gap-3 border-b border-border/60 pb-3 md:mb-5 md:flex-wrap md:items-end md:pb-4">
            <div className="min-w-0 flex-1">
              {profileLoading && !profile?.full_name ? (
                <div className="space-y-1.5">
                  <Shimmer className="h-7 w-44 max-w-full rounded-lg sm:h-8 sm:w-60" />
                  <Shimmer className="h-3.5 w-36 rounded-md md:hidden" />
                </div>
              ) : (
                <>
                  <h1 className="break-words font-display text-[22px] font-black leading-tight tracking-tight text-foreground md:text-2xl md:leading-snug">
                    <span className="md:hidden">
                      {firstName
                        ? `${t("welcomeNamePrefix")} ${firstName}`
                        : t("marketMitraOverview")}
                    </span>
                    <span className="hidden md:inline">
                      {profile?.full_name
                        ? `${t("welcomeNamePrefix")} ${profile.full_name}`
                        : t("marketMitraOverview")}
                    </span>
                  </h1>
                  <p className="mt-1 text-xs font-medium text-muted-foreground md:hidden">
                    {t("mobileHomeSubtitle")}
                  </p>
                </>
              )}
            </div>

            {/* Mobile-only (< 768px) compact tactile 3D MarketMitra (MM) brand badge */}
            <Link
              to="/about"
              aria-label={t("aboutMarketMitra")}
              className="press relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-emerald-950/12 bg-gradient-to-b from-white to-[#edf4ef] p-1.5 shadow-[0_6px_14px_-5px_rgba(16,56,38,0.22),0_2px_5px_-2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.98)] transition-transform duration-150 active:scale-95 dark:border-white/10 dark:from-[#1C2420] dark:to-[#141A17] dark:shadow-none md:hidden"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1.5 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/25"
              />
              <LogoMark priority className="size-full" />
            </Link>

            {isDesktop && (
              <div className="hidden max-w-full flex-wrap items-center gap-2 font-sans text-xs font-medium text-muted-foreground md:flex">
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-card px-2.5 py-1 font-sans text-[11px] font-medium tracking-tight text-foreground shadow-xs">
                  <MapPin className="size-3 shrink-0 text-primary" />
                  <span className="max-w-[200px] truncate sm:max-w-xs">{locationLabel}</span>
                </span>
                <span className="hidden text-border sm:inline">|</span>
                <span className="shrink-0 whitespace-nowrap font-sans text-[11px] font-medium tracking-tight tabular-nums">
                  <LiveClock />
                </span>
              </div>
            )}
          </header>
        </Reveal>

        <AndroidAppDownload className="mb-3.5" />

        {/* =====================================================
            MOBILE HOME HIERARCHY (< 768px ONLY)
            1. Best Market Rate Hero Card
            2. Ask Mitra 3D Entry Card
            3. Weather & Schemes Quick-Access Cards
            4. Smooth Price Trend Area Graph Card
            5. Today's Crop Prices List
        ===================================================== */}
        {!isDesktop && (
          <div className="space-y-3.5 md:hidden">
            {/* 1. TODAY'S BEST MARKET RATE (FIRST HERO CARD) */}
            <Reveal delay={20}>
              <MobileBestMarketRateCard
                primary={primary}
                lang={lang}
                location={location}
                pricePending={priceQuery.isPending && records.length === 0}
                priceError={priceQuery.isError && records.length === 0}
                onRetryPrice={onRetryPrices}
                best={best}
                qty={syncedQty}
                t={t}
              />
            </Reveal>

            {/* 2. TACTILE 3D ASK MITRA CARD (DIRECTLY BELOW HERO RATE CARD) */}
            {showMitraEntry && (
              <Reveal delay={50}>
                <MobileMitraEntryCard t={t} />
              </Reveal>
            )}

            {/* 3. WEATHER & SCHEMES QUICK-ACCESS CARDS (DIRECTLY BELOW ASK MITRA AI) */}
            <Reveal delay={80}>
              <MobileQuickAccessRow
                temperature={weather ? weather.current.temperature : null}
                weatherCode={weather ? weather.current.code : null}
                lang={lang}
                t={t}
              />
            </Reveal>

            {/* 4. SMOOTH PRICE TREND CARD (hides cleanly when < 2 historical dates exist) */}
            {location?.district &&
              !priceQuery.isError &&
              (trendPending || trendWindow.points.length >= 2) && (
                <Reveal delay={100}>
                  <MobilePriceTrendCard
                    primary={primary}
                    lang={lang}
                    district={trendDistrict || location.district}
                    state={trendState || location.state}
                    market={trendMarket}
                    points={trendWindow.points}
                    spanDays={trendWindow.spanDays}
                    loading={trendPending}
                  />
                </Reveal>
              )}

            {/* 5. TODAY'S CROP PRICES */}
            <Reveal delay={120}>
              <MarketActivity
                records={records}
                primary={primary}
                lang={lang}
                pricePending={priceQuery.isPending && records.length === 0}
                location={location}
                t={t}
              />
            </Reveal>
          </div>
        )}

        {/* =====================================================
            DESKTOP / LAPTOP HOME LAYOUT (md: AND UP — UNTOUCHED)
        ===================================================== */}
        {isDesktop && (
          <div className="hidden space-y-7 md:block">
            {/* ===================================================
                TOP SECTION: WEATHER SUMMARY + LOCATION SELECTOR
            =================================================== */}
            <section className="grid gap-5 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-7 xl:col-span-8">
                <Reveal delay={40}>
                  <WeatherSummaryCard
                    weather={weather}
                    weatherIcon={WeatherIcon}
                    farmingWindow={farmingWindow}
                    weatherPending={weatherQuery.isPending && !weather}
                    weatherLinkLabel={t("weather")}
                    insight={weatherInsight}
                    locationLabel={locationLabel}
                    hasLocation={Boolean(location?.latitude != null && location?.longitude != null)}
                    onRetry={onRetryWeather}
                    lang={lang}
                    t={t}
                  />
                </Reveal>
              </div>

              <div className="lg:col-span-5 xl:col-span-4">
                <Reveal delay={80}>
                  <LocationCard className="h-full" />
                </Reveal>
              </div>
            </section>

            {/* ===================================================
                MARKET INTELLIGENCE (PRIMARY METRIC CENTERPIECE)
            =================================================== */}
            <Reveal delay={120}>
              <MarketIntelligenceCard
                primary={primary}
                lang={lang}
                location={location}
                pricePending={priceQuery.isPending && records.length === 0}
                priceError={priceQuery.isError && records.length === 0}
                onRetryPrice={onRetryPrices}
                best={best}
                qty={syncedQty}
                trendPoints={trendWindow.points}
                trendSpanDays={trendWindow.spanDays}
                trendPending={trendPending}
                t={t}
              />
            </Reveal>

            {/* ===================================================
                BOTTOM ROW: TODAY'S CROP PRICES
            =================================================== */}
            <Reveal delay={160}>
              <MarketActivity
                records={records}
                primary={primary}
                lang={lang}
                pricePending={priceQuery.isPending && records.length === 0}
                location={location}
                t={t}
              />
            </Reveal>

            {/* Fallback weather error state */}
            {!weather &&
              location?.latitude != null &&
              weatherQuery.data &&
              !weatherQuery.data.ok && (
                <Reveal delay={220}>
                  <div className="flex items-center justify-between rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-xs">
                    <div className="flex items-center gap-2 text-destructive">
                      <CloudSun className="size-4 shrink-0" />
                      <span className="font-semibold">{t("weatherUnreachable")}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs font-bold"
                      onClick={onRetryWeather}
                    >
                      <RefreshCw className="mr-1 size-3" />
                      {t("retry")}
                    </Button>
                  </div>
                </Reveal>
              )}
          </div>
        )}
      </main>
    </Screen>
  );
}

const LiveClock = memo(function LiveClock() {
  const { timeLabel } = useIstNow();
  return <>{timeLabel} IST</>;
});

/* =========================================================
   RESTRAINED, STATIC FOREST-GREEN WEATHER SUMMARY CARD
========================================================= */

type ActiveWeather = Extract<WeatherResult, { ok: true }>;

const WeatherSummaryCard = memo(function WeatherSummaryCard({
  weather,
  weatherIcon: WeatherIcon,
  farmingWindow,
  weatherPending,
  weatherLinkLabel,
  insight,
  locationLabel,
  hasLocation,
  onRetry,
  lang,
  t,
}: {
  weather: ActiveWeather | null;
  weatherIcon: ComponentType<{ className?: string; strokeWidth?: number }>;
  farmingWindow: ReturnType<typeof bestFarmingWindow> | null;
  weatherPending: boolean;
  weatherLinkLabel: string;
  insight: string | null;
  locationLabel: string;
  hasLocation: boolean;
  onRetry: () => void;
  lang: Lang;
  t: (key: DictKey) => string;
}) {
  if (weatherPending) {
    return (
      <div
        className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6"
        role="status"
        aria-busy="true"
      >
        <span className="sr-only">Loading local weather</span>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2.5">
            <Shimmer className="h-3.5 w-32 rounded-md" />
            <Shimmer className="h-12 w-28 rounded-xl" />
            <Shimmer className="h-3 w-44 rounded-md" />
          </div>
          <Shimmer className="size-12 shrink-0 rounded-xl sm:size-14" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Shimmer className="h-14 rounded-xl" />
          <Shimmer className="h-14 rounded-xl" />
          <Shimmer className="h-14 rounded-xl" />
          <Shimmer className="h-14 rounded-xl" />
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-3">
          <Shimmer className="h-3.5 w-36 rounded-md" />
          <Shimmer className="h-3.5 w-16 rounded-md" />
        </div>
      </div>
    );
  }

  if (!hasLocation) {
    return (
      <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-[#103826] p-5 text-white shadow-[0_10px_28px_-6px_rgba(16,56,38,0.35)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_36px_-8px_rgba(16,56,38,0.45)] sm:p-6">
        <div>
          <div className="flex items-center gap-2 text-emerald-200">
            <CloudSun className="size-4" />
            <span className="text-[10px] font-bold uppercase tracking-wider">{t("weather")}</span>
          </div>
          <p className="mt-3 text-base font-extrabold sm:text-lg">{t("weatherUnavailableTitle")}</p>
          <p className="mt-1 text-xs text-emerald-100/80">{t("weatherUnavailableBody")}</p>
        </div>
        <div className="mt-5 border-t border-white/10 pt-3">
          <Link
            to="/weather"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200 transition-colors hover:text-white"
          >
            {weatherLinkLabel} <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (!weather) {
    return (
      <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-[#103826] p-5 text-white shadow-[0_10px_28px_-6px_rgba(16,56,38,0.35)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_36px_-8px_rgba(16,56,38,0.45)] sm:p-6">
        <div>
          <div className="flex items-center gap-2 text-emerald-200">
            <CloudSun className="size-4" />
            <span className="text-[10px] font-bold uppercase tracking-wider">{t("weather")}</span>
          </div>
          <p className="mt-3 text-sm font-extrabold sm:text-base">{t("unableLoadWeather")}</p>
          <p className="mt-1 text-xs text-emerald-100/80">
            {lang === "mr"
              ? `${locationLabel} साठी हवामान माहिती मिळाली नाही. कृपया पुन्हा प्रयत्न करा.`
              : lang === "hi"
                ? `${locationLabel} के लिए मौसम जानकारी नहीं मिल सकी। कृपया फिर कोशिश करें।`
                : `We could not fetch data for ${locationLabel}. Please retry.`}
          </p>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onRetry}
            className="h-8 gap-1.5 text-xs font-bold"
          >
            <RefreshCw className="size-3" />
            {t("retry")}
          </Button>
          <Link
            to="/weather"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200 transition-colors hover:text-white"
          >
            {weatherLinkLabel} <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#174831] bg-[#0e3322] p-4 text-white shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1),0_2px_4px_-1px_rgba(0,0,0,0.06)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.12),0_4px_6px_-2px_rgba(0,0,0,0.06)] md:p-6">
      {/* Top row: Condition, Time, Location */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
              {t("weather")}
            </span>
            <span className="text-emerald-500">·</span>
            <span className="truncate text-[10px] font-bold text-emerald-100/80">
              {locationLabel}
            </span>
          </div>

          <div className="mt-2.5 flex items-baseline gap-3">
            <div className="font-display text-4xl font-black tracking-tight sm:text-5xl">
              <AnimatedNumber value={weather.current.temperature} suffix="°C" />
            </div>
            <div>
              <p className="text-xs font-extrabold sm:text-sm">
                {conditionLabel(weather.current.code, lang)}
              </p>
              {weather.current.apparent !== null && (
                <p className="text-[10px] font-semibold text-emerald-200/75">
                  {t("feelsLike")} {weather.current.apparent}°C
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/10 text-emerald-200 sm:size-14 transition-transform duration-200 hover:scale-105">
          <WeatherIcon className="size-6 sm:size-7" strokeWidth={1.75} />
        </div>
      </div>

      {/* Insight */}
      {insight && (
        <p className="mt-3 text-xs font-medium leading-relaxed text-emerald-100/90 sm:text-[13px]">
          {insight}
        </p>
      )}

      {/* Weather Metrics Grid */}
      <div className="mt-3 grid grid-cols-2 gap-2 md:mt-4 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-white/5 p-2 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/10 md:p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
            <Droplets className="size-3.5" />
            <span>{t("humidity")}</span>
          </div>
          <p className="mt-1 text-xs font-black sm:text-sm">
            {weather.current.humidity === null ? "—" : `${weather.current.humidity}%`}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-2 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/10 md:p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
            <Wind className="size-3.5" />
            <span>{t("wind")}</span>
          </div>
          <p className="mt-1 text-xs font-black sm:text-sm">
            {weather.current.wind === null ? "—" : `${weather.current.wind} km/h`}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-2 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/10 md:p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
            <CloudRain className="size-3.5" />
            <span>{t("rainChance")}</span>
          </div>
          <p className="mt-1 text-xs font-black sm:text-sm">
            {weather.current.rainChance === null ? "—" : `${weather.current.rainChance}%`}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-2 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/10 md:p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
            <Sun className="size-3.5" />
            <span>{t("uvIndex")}</span>
          </div>
          <p className="mt-1 text-xs font-black sm:text-sm">
            {uvLabel(weather.current.uvIndex, lang)}
          </p>
        </div>
      </div>

      <p className="mt-2 text-[10px] font-medium text-emerald-100/65">
        {weather.source === "MET Norway"
          ? `MET Norway forecast for ${formatIstDateTime(weather.observedAt)} IST`
          : `${weather.source} · Updated ${formatIstDateTime(weather.updatedAt)} IST`}
      </p>

      {/* Bottom bar: Farming window & full link */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 md:mt-4 md:gap-2.5 md:pt-3">
        {farmingWindow ? (
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-200">
            <Lightbulb className="size-3.5 shrink-0 text-amber-300" />
            <span>
              {t("fieldWindow")}: {farmingWindow.window}
            </span>
          </div>
        ) : (
          <span />
        )}

        <Link
          to="/weather"
          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-200 transition-colors hover:text-white"
        >
          {weatherLinkLabel}
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
});

/* =========================================================
   MARKET INTELLIGENCE (PRIMARY METRIC CENTERPIECE)
========================================================= */

const MarketIntelligenceCard = memo(function MarketIntelligenceCard({
  primary,
  lang,
  location,
  pricePending,
  priceError,
  onRetryPrice,
  best,
  qty = 20,
  trendPoints = [],
  trendSpanDays = 0,
  trendPending = false,
  t,
}: {
  primary: Crop;
  lang: Lang;
  location: FarmLocation | null;
  pricePending: boolean;
  priceError: boolean;
  onRetryPrice: () => void;
  best: PriceRecord | undefined;
  qty?: number;
  trendPoints?: PricePoint[];
  trendSpanDays?: number;
  trendPending?: boolean;
  t: (key: DictKey) => string;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-transform duration-200 md:hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:p-6 lg:p-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 pb-3 md:gap-3 md:pb-4">
        <div className="min-w-0">
          <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t("todaysBestMandiRate")}
          </p>
          <div className="mt-1 flex items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg">
              {primary.emoji}
            </span>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              {primary.name[lang]}
            </h2>
            {best?.variety && (
              <span className="inline-flex items-center rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/12 dark:text-amber-300">
                {localizeVariety(best.variety, lang)}
              </span>
            )}
            <span className="hidden rounded-full border border-border bg-muted/60 px-2.5 py-0.5 font-sans text-[11px] font-medium tracking-tight text-muted-foreground sm:inline-block">
              {primary.commodity}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-sans text-[11px] font-medium tracking-tight text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="size-3" />
            {t("validatedApmcData")}
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      {!location?.district ? (
        <div className="py-8 text-center sm:py-10">
          <MapPin className="mx-auto size-8 text-muted-foreground/60" />
          <h3 className="mt-2 text-sm font-extrabold text-foreground">{t("selectYourDistrict")}</h3>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            {t("selectDistrictPrompt")}
          </p>
        </div>
      ) : pricePending ? (
        <div className="grid gap-6 pt-5 lg:grid-cols-12 lg:gap-8" role="status" aria-busy="true">
          <span className="sr-only">Loading official market prices</span>
          <div className="space-y-4 lg:col-span-5 lg:border-r lg:border-border/70 lg:pr-8">
            <Shimmer className="h-3 w-28 rounded-md" />
            <Shimmer className="h-12 w-44 rounded-xl" />
            <Shimmer className="h-4 w-52 rounded-md" />
            <Shimmer className="h-2.5 w-full rounded-full" />
            <div className="grid grid-cols-3 gap-2">
              <Shimmer className="h-14 rounded-xl" />
              <Shimmer className="h-14 rounded-xl" />
              <Shimmer className="h-14 rounded-xl" />
            </div>
            <Shimmer className="h-11 w-full rounded-xl" />
          </div>
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1.5">
                <Shimmer className="h-4 w-36 rounded-md" />
                <Shimmer className="h-3 w-52 rounded-md" />
              </div>
              <Shimmer className="h-5 w-20 rounded-md" />
            </div>
            <Shimmer className="h-36 w-full rounded-xl sm:h-40" />
            <div className="grid grid-cols-3 gap-2.5">
              <Shimmer className="h-16 rounded-xl" />
              <Shimmer className="h-16 rounded-xl" />
              <Shimmer className="h-16 rounded-xl" />
            </div>
          </div>
        </div>
      ) : priceError ? (
        <div className="py-6">
          <UnavailableState onRetry={onRetryPrice} />
        </div>
      ) : best ? (
        <div className="grid gap-4 pt-3.5 md:gap-6 md:pt-5 lg:grid-cols-12 lg:gap-8">
          {/* Primary Price Side (Left) */}
          <div className="lg:col-span-5 lg:border-r lg:border-border/70 lg:pr-8">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
              {t("highestModalRate")}
            </p>

            <div className="mt-1.5 flex items-baseline gap-2 md:mt-2">
              <span className="font-display text-3xl font-black tabular-nums tracking-tight text-foreground dark:text-[#34D399] sm:text-5xl">
                {inr(best.modalPrice)}
              </span>
              <span className="text-xs font-bold text-muted-foreground">{t("perQuintal")}</span>
            </div>

            {/* Mandi & Location */}
            <div className="mt-2 flex items-start gap-1.5 text-xs font-extrabold text-foreground md:mt-3">
              <Navigation className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 break-words leading-snug">
                {localizeMarketName(best.market, lang)} ({localizeDistrict(best.district, lang)})
              </span>
            </div>

            {/* Price Range Indicator */}
            <div className="mt-4 md:mt-6">
              <PriceRange min={best.minPrice} modal={best.modalPrice} max={best.maxPrice} />
            </div>

            {/* Min / Modal / Max Numbers */}
            <div className="mt-3.5 grid grid-cols-3 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-center shadow-xs md:mt-5 md:p-3">
              <div className="min-w-0 px-1">
                <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  {t("minPrice")}
                </p>
                <p className="mt-0.5 font-display text-xs font-bold tracking-tight tabular-nums text-foreground sm:text-sm">
                  {inr(best.minPrice)}
                </p>
              </div>
              <div className="min-w-0 border-x border-border/70 px-1">
                <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-primary">
                  {t("modalPrice")}
                </p>
                <p className="mt-0.5 font-display text-xs font-bold tracking-tight tabular-nums text-primary sm:text-sm">
                  {inr(best.modalPrice)}
                </p>
              </div>
              <div className="min-w-0 px-1">
                <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  {t("maxPrice")}
                </p>
                <p className="mt-0.5 font-display text-xs font-bold tracking-tight tabular-nums text-foreground sm:text-sm">
                  {inr(best.maxPrice)}
                </p>
              </div>
            </div>

            {/* Primary Action Button */}
            <Link
              to="/markets"
              search={{
                crop: primary.id,
                qty,
              }}
              className="press mt-3.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-extrabold text-primary-foreground shadow-xs transition-[transform,opacity] duration-150 ease-out hover:-translate-y-0.5 hover:opacity-95 active:scale-[0.985] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 md:mt-5 md:h-11"
            >
              <span>{t("compareAllMarkets")}</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {/* Price Trend Side (Right — smooth historical area graph, zero duplicate mandi bars) */}
          <div className="min-w-0 lg:col-span-7">
            {trendPending ? (
              <div className="space-y-3" role="status" aria-busy="true">
                <div className="flex items-center justify-between">
                  <Shimmer className="h-5 w-28 rounded-lg" />
                  <Shimmer className="h-4 w-20 rounded-md" />
                </div>
                <Shimmer className="h-[156px] w-full rounded-xl" />
                <div className="grid grid-cols-3 gap-2">
                  <Shimmer className="h-10 rounded-lg" />
                  <Shimmer className="h-10 rounded-lg" />
                  <Shimmer className="h-10 rounded-lg" />
                </div>
              </div>
            ) : trendPoints.length >= 2 ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to="/predict"
                    search={{
                      crop: primary.id,
                      ...(best?.market ? { market: best.market } : {}),
                      ...(best?.state || location.state
                        ? { state: best?.state ?? location.state }
                        : {}),
                      ...(best?.district || location.district
                        ? { district: best?.district ?? location.district }
                        : {}),
                    }}
                    className="min-w-0 flex-1"
                  >
                    <h3 className="truncate font-display text-[15px] font-bold leading-snug tracking-tight text-foreground">
                      {lang === "mr" ? "भाव कल" : lang === "hi" ? "भाव रुझान" : "Price Trend"}
                    </h3>
                    <p className="mt-0.5 truncate font-sans text-xs font-normal leading-snug text-muted-foreground">
                      {localizeDistrict(best?.district ?? location.district, lang)} ·{" "}
                      {lang === "mr"
                        ? `${trendSpanDays} दिवस`
                        : lang === "hi"
                          ? `${trendSpanDays} दिन`
                          : `${trendSpanDays} days`}
                    </p>
                  </Link>

                  <Link
                    to="/predict"
                    search={{
                      crop: primary.id,
                      ...(best?.market ? { market: best.market } : {}),
                      ...(best?.state || location.state
                        ? { state: best?.state ?? location.state }
                        : {}),
                      ...(best?.district || location.district
                        ? { district: best?.district ?? location.district }
                        : {}),
                    }}
                    className="group inline-flex shrink-0 items-center gap-1 font-sans text-xs font-semibold text-[#15803D] transition-opacity hover:opacity-80 dark:text-[#34D399]"
                  >
                    <span>{lang === "mr" ? "अंदाज" : lang === "hi" ? "रुझान" : "Forecast"}</span>
                    <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>

                <div className="mt-3 min-w-0 md:mt-4">
                  <PriceTrendGraph points={trendPoints} lang={lang} />
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="py-6">
          <UnavailableState onRetry={onRetryPrice} />
        </div>
      )}
    </section>
  );
});

/* =========================================================
   STATIC, HIGH-PRECISION PRICE RANGE BAR
========================================================= */

const PriceRange = memo(function PriceRange({
  min,
  modal,
  max,
}: {
  min: number;
  modal: number;
  max: number;
}) {
  const range = Math.max(max - min, 1);
  const position = Math.min(100, Math.max(0, ((modal - min) / range) * 100));

  return (
    <div className="relative h-2 w-full rounded-full bg-muted shadow-inner">
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-primary"
        style={{ width: `${position}%` }}
      />
      <div
        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow-xs"
        style={{ left: `${position}%` }}
      />
    </div>
  );
});

/* =========================================================
   SMOOTH EMERALD AREA TREND GRAPH (PURE SVG — ZERO LAG)
========================================================= */

/** Builds a smooth Fritsch–Carlson monotone cubic Bezier SVG path (no overshoot). */
function buildMonotoneCurvePath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  if (n === 2) {
    return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)} L ${pts[1]!.x.toFixed(1)} ${pts[1]!.y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(pts[i + 1]!.x - pts[i]!.x, 0.001);
    const dyi = pts[i + 1]!.y - pts[i]!.y;
    dx.push(dxi);
    dy.push(dyi);
    m.push(dyi / dxi);
  }

  const tangents: number[] = new Array<number>(n).fill(0);
  tangents[0] = m[0]!;
  tangents[n - 1] = m[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const mPrev = m[i - 1]!;
    const mNext = m[i]!;
    if (mPrev * mNext <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i]! + dx[i - 1]!;
      const w2 = dx[i]! + 2 * dx[i - 1]!;
      tangents[i] = (w1 + w2) / (w1 / mPrev + w2 / mNext);
    }
  }

  let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    const h = dx[i]!;
    const cp1x = p0.x + h / 3;
    const cp1y = p0.y + (tangents[i]! * h) / 3;
    const cp2x = p1.x - h / 3;
    const cp2y = p1.y - (tangents[i + 1]! * h) / 3;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

const PriceTrendGraph = memo(function PriceTrendGraph({
  points,
  lang,
}: {
  points: PricePoint[];
  lang: Lang;
}) {
  const rawGradId = useId();
  const gradientId = `mm-home-trend-${rawGradId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const model = useMemo(() => {
    const clean = points.filter((p) => Boolean(p.date) && Number.isFinite(p.modal) && p.modal > 0);
    if (clean.length < 2) return null;

    const width = 340;
    const height = 136;
    const padLeft = 48;
    const padRight = 10;
    const padTop = 12;
    const padBottom = 10;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const values = clean.map((p) => Math.round(p.modal));
    const low = Math.min(...values);
    const high = Math.max(...values);
    const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
    const { yMin, yMid, yMax } = computeNicePriceYAxis(low, high);
    const ySpan = Math.max(yMax - yMin, 100);

    const timestamps = clean.map((p) => Date.parse(`${p.date}T00:00:00Z`));
    const minTs = timestamps[0]!;
    const maxTs = timestamps[timestamps.length - 1]!;
    const tsSpan = Math.max(maxTs - minTs, 1);

    const coords = clean.map((p, i) => {
      const ratioX =
        maxTs > minTs ? (timestamps[i]! - minTs) / tsSpan : i / Math.max(clean.length - 1, 1);
      const x = padLeft + ratioX * plotW;
      const y = padTop + plotH - ((Math.round(p.modal) - yMin) / ySpan) * plotH;
      return {
        x,
        y,
        date: p.date,
        label: formatShortChartDate(p.date, lang),
        price: Math.round(p.modal),
      };
    });

    const linePath = buildMonotoneCurvePath(coords);
    const baseY = padTop + plotH;
    const first = coords[0]!;
    const last = coords[coords.length - 1]!;
    const areaPath = `${linePath} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;

    // Pick 2–3 non-overlapping X-axis date labels (first, temporal middle if >=3, latest)
    let midLabel: string | null = null;
    if (coords.length >= 3) {
      const targetTs = (minTs + maxTs) / 2;
      let bestMidIdx = 1;
      let bestDist = Infinity;
      for (let i = 1; i < coords.length - 1; i++) {
        const dist = Math.abs(timestamps[i]! - targetTs);
        if (dist < bestDist) {
          bestDist = dist;
          bestMidIdx = i;
        }
      }
      midLabel = coords[bestMidIdx]!.label;
    }

    // Zero-layout-read SVG hit bands for tap/hover inspection
    const hitBands = coords.map((pt, i) => {
      const leftBound = i === 0 ? padLeft : (coords[i - 1]!.x + pt.x) / 2;
      const rightBound = i === coords.length - 1 ? width - padRight : (pt.x + coords[i + 1]!.x) / 2;
      return {
        x: leftBound,
        w: Math.max(rightBound - leftBound, 8),
      };
    });

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      baseY,
      yTicks: [
        { value: yMax, y: padTop },
        { value: yMid, y: padTop + plotH / 2 },
        { value: yMin, y: baseY },
      ],
      coords,
      linePath,
      areaPath,
      hitBands,
      firstLabel: first.label,
      midLabel,
      lastLabel: last.label,
      low,
      avg,
      high,
    };
  }, [points, lang]);

  if (!model) return null;

  const activePoint =
    activeIdx != null && activeIdx >= 0 && activeIdx < model.coords.length
      ? model.coords[activeIdx]!
      : null;

  const lowLabel = lang === "mr" ? "कमी" : lang === "hi" ? "कम" : "Low";
  const avgLabel = lang === "mr" ? "सरासरी" : lang === "hi" ? "औसत" : "Average";
  const highLabel = lang === "mr" ? "जास्त" : lang === "hi" ? "ज्यादा" : "High";

  return (
    <div className="min-w-0 max-w-full">
      {/* Subtle fixed-height interactive readout slot (no jumping, no floating pill inside graph) */}
      <div className="mb-1 flex h-5 items-center justify-end">
        {activePoint && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-2.5 py-0.5 font-sans text-[11px] font-semibold tabular-nums text-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]">
            <span className="text-muted-foreground dark:text-[#9AA8A0]">{activePoint.label}</span>
            <span aria-hidden="true" className="text-muted-foreground/60">
              ·
            </span>
            <span className="text-[#15803D] dark:text-[#34D399]">{inr(activePoint.price)}</span>
          </span>
        )}
      </div>

      {/* Pure Vector Smooth Emerald Area Graph (explicit fixed height — zero resize/layout thrash) */}
      <div className="h-[136px] w-full">
        <svg
          viewBox={`0 0 ${model.width} ${model.height}`}
          className="block h-full w-full select-none text-[#15803D] dark:text-[#10B981]"
          role="img"
          aria-label={
            lang === "mr" ? "भाव कल आलेख" : lang === "hi" ? "भाव रुझान ग्राफ़" : "Price trend chart"
          }
          onPointerLeave={() => setActiveIdx(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity={0.22} />
              <stop offset="100%" stopColor="currentColor" stopOpacity={0.01} />
            </linearGradient>
          </defs>

          {/* Minimal 3-tick Y-axis with ultra-subtle horizontal hairlines */}
          {model.yTicks.map((tick, tickIdx) => (
            <g key={`${tick.value}-${tickIdx}`}>
              <line
                x1={model.padLeft}
                x2={model.width - model.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="var(--color-border)"
                strokeOpacity={0.55}
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <text
                x={model.padLeft - 6}
                y={tick.y + 3.5}
                textAnchor="end"
                fill="var(--color-muted-foreground)"
                fontSize={10}
                fontWeight={500}
                style={{
                  fontFamily: "var(--font-sans, sans-serif)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {inr(tick.value)}
              </text>
            </g>
          ))}

          {/* Soft emerald vertical fade fill */}
          <path d={model.areaPath} fill={`url(#${gradientId})`} />

          {/* Crisp smooth emerald stroke */}
          <path
            d={model.linePath}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Active or latest subtle indicator dot */}
          {activePoint ? (
            <g>
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={model.padTop}
                y2={model.baseY}
                stroke="currentColor"
                strokeOpacity={0.28}
                strokeDasharray="2 3"
                strokeWidth={1}
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r={4.5}
                fill="currentColor"
                stroke="var(--color-card)"
                strokeWidth={2}
              />
            </g>
          ) : (
            <circle
              cx={model.coords[model.coords.length - 1]!.x}
              cy={model.coords[model.coords.length - 1]!.y}
              r={3.5}
              fill="currentColor"
              stroke="var(--color-card)"
              strokeWidth={1.75}
            />
          )}

          {/* Zero-layout-read hit strips for instant tap/hover tooltip */}
          {model.hitBands.map((band, idx) => (
            <rect
              key={`${model.coords[idx]!.date}-${idx}`}
              x={band.x}
              y={0}
              width={band.w}
              height={model.height}
              fill="transparent"
              className="cursor-pointer"
              onPointerEnter={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx((prev) => (prev === idx ? null : idx))}
            />
          ))}
        </svg>
      </div>

      {/* Clean 2–3 Date X-Axis Labels aligned to plot area */}
      <div className="mt-1 flex h-4 items-center justify-between pl-[44px] pr-1 font-sans text-[10.5px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
        <span>{model.firstLabel}</span>
        {model.midLabel && <span>{model.midLabel}</span>}
        <span>{model.lastLabel}</span>
      </div>

      {/* Single Clean 3-Column Summary Row (Low | Average | High) */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-border/70 pt-2.5 text-center dark:border-white/[0.08]">
        <div className="min-w-0 px-0.5">
          <p className="font-sans text-[11px] font-medium leading-tight text-muted-foreground dark:text-[#9AA8A0]">
            {lowLabel}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
            {inr(model.low)}
          </p>
        </div>
        <div className="min-w-0 border-x border-border/70 px-1 dark:border-white/[0.08]">
          <p className="font-sans text-[11px] font-medium leading-tight text-muted-foreground dark:text-[#9AA8A0]">
            {avgLabel}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
            {inr(model.avg)}
          </p>
        </div>
        <div className="min-w-0 px-0.5">
          <p className="font-sans text-[11px] font-medium leading-tight text-muted-foreground dark:text-[#9AA8A0]">
            {highLabel}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#15803D] dark:text-[#34D399]">
            {inr(model.high)}
          </p>
        </div>
      </div>
    </div>
  );
});

/* =========================================================
   TODAY'S CROP PRICES (MARKET ACTIVITY — CLEAN 2-LINE LIST)
========================================================= */

const MarketActivityRow = memo(function MarketActivityRow({
  record,
  isHighest,
  showCropIcon,
  showDistrict,
  primary,
  lang,
  onPrefetch,
}: {
  record: PriceRecord;
  isHighest: boolean;
  showCropIcon: boolean;
  showDistrict: boolean;
  primary: Crop;
  lang: Lang;
  onPrefetch: (record: PriceRecord) => void;
}) {
  const marketDisplay = localizeMarketName(record.market, lang) || record.market;
  const varietyDisplay = record.variety ? localizeVariety(record.variety, lang) : "";
  const districtDisplay = showDistrict ? localizeDistrict(record.district, lang) : "";
  const highestBadge = lang === "mr" ? "सर्वाधिक" : lang === "hi" ? "अधिकतम" : "Highest";
  const singleRateText = lang === "mr" ? "समान दर" : lang === "hi" ? "एक ही दर" : "Single rate";

  const hasRange =
    Number.isFinite(record.minPrice) &&
    Number.isFinite(record.maxPrice) &&
    record.minPrice > 0 &&
    record.maxPrice > 0;
  const rangeLabel = hasRange
    ? Math.round(record.minPrice) === Math.round(record.maxPrice)
      ? singleRateText
      : `${inr(record.minPrice)}–${inr(record.maxPrice)}`
    : null;

  const subParts: string[] = [];
  if (varietyDisplay) subParts.push(varietyDisplay);
  if (districtDisplay) subParts.push(districtDisplay);

  return (
    <Link
      to="/market/$marketId"
      onPointerDown={() => onPrefetch(record)}
      onMouseEnter={() => onPrefetch(record)}
      params={{
        marketId: record.market,
      }}
      search={{
        crop: primary.id,
        state: record.state,
        district: record.district,
        ...(record.variety ? { variety: record.variety } : {}),
      }}
      className="group flex items-center justify-between gap-2 py-3 transition-transform duration-150 ease-out active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100 active:bg-muted/40 sm:px-1.5 sm:hover:bg-muted/35"
    >
      <div
        className={`flex min-w-0 flex-1 items-center gap-2.5 pr-3 ${
          isHighest ? "border-l-[3px] border-[#15803D] pl-2.5 dark:border-[#10B981]" : ""
        }`}
      >
        {showCropIcon && (
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted/60 text-sm dark:bg-[#1C2420]"
          >
            {primary.emoji}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="whitespace-normal break-words font-sans text-[15px] font-semibold leading-snug tracking-tight text-foreground dark:text-[#F2F5F3]">
            {marketDisplay}
          </p>

          {(subParts.length > 0 || isHighest) && (
            <p className="mt-0.5 truncate font-sans text-[12px] leading-snug text-muted-foreground dark:text-[#9AA8A0]">
              {subParts.join(" · ")}
              {isHighest && (
                <>
                  {subParts.length > 0 ? " · " : ""}
                  <span className="font-semibold text-[#15803D] dark:text-[#34D399]">
                    {highestBadge}
                  </span>
                </>
              )}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <div className="text-right">
          <p
            className={`font-sans text-[15px] font-bold leading-snug tracking-tight tabular-nums sm:text-[16px] ${
              isHighest
                ? "text-[#15803D] dark:text-[#34D399]"
                : "text-foreground dark:text-[#F2F5F3]"
            }`}
          >
            {inr(record.modalPrice)}
          </p>
          {rangeLabel && (
            <p className="mt-0.5 font-sans text-[11px] font-normal leading-snug text-muted-foreground tabular-nums dark:text-[#9AA8A0]">
              {rangeLabel}
            </p>
          )}
        </div>

        <ChevronRight
          className="ml-0.5 size-4 shrink-0 text-muted-foreground/55 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary dark:text-[#9AA8A0]/60"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
});

const MarketActivity = memo(function MarketActivity({
  records,
  primary,
  lang,
  pricePending,
  location,
  t,
}: {
  records: PriceRecord[];
  primary: Crop;
  lang: Lang;
  pricePending: boolean;
  location: FarmLocation | null;
  t: (key: DictKey) => string;
}) {
  const queryClient = useQueryClient();
  const prefetchHistory = useCallback(
    (record: PriceRecord) => {
      void queryClient.prefetchQuery({
        queryKey: ["history", primary.commodity, record.state, record.district, record.market],
        queryFn: () =>
          fetchPriceHistory({
            data: {
              commodity: primary.commodity,
              state: record.state,
              district: record.district,
              market: record.market,
            },
          }),
        staleTime: 10 * 60 * 1000,
      });
    },
    [queryClient, primary.commodity],
  );

  const { topRows, singleCrop, singleDistrict } = useMemo(() => {
    const valid = records.filter(
      (r) => Boolean(r.market?.trim()) && Number.isFinite(r.modalPrice) && r.modalPrice > 0,
    );
    const sliced = valid.slice(0, 6);
    const commodities = new Set(
      sliced.map((r) => (r.commodity || primary.commodity).trim().toLowerCase()),
    );
    const districts = new Set(
      sliced.map((r) => (r.district || "").trim().toLowerCase()).filter(Boolean),
    );
    return {
      topRows: sliced,
      singleCrop: commodities.size <= 1,
      singleDistrict:
        districts.size === 1 ? (sliced.find((r) => r.district?.trim())?.district ?? null) : null,
    };
  }, [records, primary.commodity]);

  const unitLabel = localizeUnit(primary.unit, lang);
  const perUnitText =
    lang === "mr" || lang === "hi" ? `₹ प्रति ${unitLabel}` : `₹ per ${unitLabel}`;

  const headerMeta = useMemo(() => {
    const parts: string[] = [];
    if (singleCrop) parts.push(primary.name[lang]);
    if (singleDistrict) parts.push(localizeDistrict(singleDistrict, lang));
    parts.push(perUnitText);
    return parts.join(" · ");
  }, [singleCrop, singleDistrict, primary.name, lang, perUnitText]);

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3 dark:border-white/[0.08] md:pb-3.5">
        <div className="min-w-0 flex-1">
          <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground dark:text-[#9AA8A0]">
            {t("apmcMarketActivity")}
          </p>
          <h2 className="mt-0.5 font-display text-base font-bold tracking-tight text-foreground dark:text-[#F2F5F3] sm:text-lg">
            {t("todayPrices")}
          </h2>
          {topRows.length > 0 && (
            <p className="mt-0.5 truncate font-sans text-xs font-normal text-muted-foreground dark:text-[#9AA8A0]">
              {headerMeta}
            </p>
          )}
        </div>

        <Link
          to="/markets"
          search={{ crop: primary.id, qty: 20 }}
          className="group mt-0.5 inline-flex shrink-0 items-center gap-1 font-sans text-xs font-semibold tracking-tight text-[#15803D] transition-colors hover:opacity-80 dark:text-[#34D399]"
        >
          {t("viewAll")}
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>

      {pricePending && location?.district && topRows.length === 0 ? (
        <div className="mt-4">
          <RowSkeleton rows={3} />
        </div>
      ) : topRows.length === 0 ? (
        <div className="py-6 text-center text-xs font-semibold text-muted-foreground">
          {t("noPrices")}
        </div>
      ) : (
        <div className="mt-1 divide-y divide-border/70 dark:divide-white/[0.08]">
          {topRows.map((record, index) => (
            <MarketActivityRow
              key={`${record.market}-${record.variety || "std"}-${record.date}-${index}`}
              record={record}
              isHighest={index === 0}
              showCropIcon={!singleCrop}
              showDistrict={!singleDistrict}
              primary={primary}
              lang={lang}
              onPrefetch={prefetchHistory}
            />
          ))}
        </div>
      )}
    </section>
  );
});

/* =========================================================
   MOBILE-ONLY (< 768px) HERO MARKET RATE, PULSE & 3D MITRA CARDS
========================================================= */

const MobileBestMarketRateCard = memo(function MobileBestMarketRateCard({
  primary,
  lang,
  location,
  pricePending,
  priceError,
  onRetryPrice,
  best,
  qty = 20,
  t,
}: {
  primary: Crop;
  lang: Lang;
  location: FarmLocation | null;
  pricePending: boolean;
  priceError: boolean;
  onRetryPrice: () => void;
  best: PriceRecord | undefined;
  qty?: number;
  t: (key: DictKey) => string;
}) {
  const formattedMarketName = best
    ? (() => {
        const marketLabel = localizeMarketName(best.market, lang).trim();
        const districtLabel = localizeDistrict(best.district, lang).trim();
        const normMarket = marketLabel.toLowerCase().replace(/\s+/g, " ");
        const normDistrict = districtLabel.toLowerCase().replace(/\s+/g, " ");
        if (!districtLabel || normMarket === normDistrict || normMarket.includes(normDistrict)) {
          return marketLabel;
        }
        return `${marketLabel} (${districtLabel})`;
      })()
    : "";

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08),0_2px_6px_-2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div className="min-w-0">
          <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t("todaysBestMarketRate")}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg">
              {primary.emoji}
            </span>
            <h2 className="truncate font-display text-xl font-extrabold tracking-tight text-foreground">
              {primary.name[lang]}
            </h2>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-sans text-[11px] font-medium tracking-tight text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="size-3" />
          {t("validatedApmcData")}
        </span>
      </div>

      {/* Main Content */}
      {!location?.district ? (
        <div className="py-6 text-center">
          <MapPin className="mx-auto size-7 text-muted-foreground/60" />
          <h3 className="mt-2 text-sm font-extrabold text-foreground">{t("selectYourDistrict")}</h3>
          <p className="mx-auto mt-1 max-w-xs text-xs text-muted-foreground">
            {t("selectDistrictPromptMobile")}
          </p>
        </div>
      ) : pricePending ? (
        <div className="space-y-3.5 pt-3.5" role="status" aria-busy="true">
          <span className="sr-only">Loading official market prices</span>
          <Shimmer className="h-3 w-28 rounded-md" />
          <Shimmer className="h-10 w-40 rounded-xl" />
          <Shimmer className="h-3.5 w-48 rounded-md" />
          <Shimmer className="h-2.5 w-full rounded-full" />
          <div className="grid grid-cols-3 gap-2">
            <Shimmer className="h-12 rounded-xl" />
            <Shimmer className="h-12 rounded-xl" />
            <Shimmer className="h-12 rounded-xl" />
          </div>
          <Shimmer className="h-10 w-full rounded-xl" />
        </div>
      ) : priceError ? (
        <div className="py-5">
          <UnavailableState onRetry={onRetryPrice} />
        </div>
      ) : best ? (
        <div className="pt-3.5">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
            {t("highestModalRate")}
          </p>

          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-[32px] font-black tabular-nums leading-none tracking-tight text-foreground dark:text-[#34D399]">
              {inr(best.modalPrice)}
            </span>
            <span className="text-xs font-bold text-muted-foreground">{t("perQuintal")}</span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-foreground">
            <Navigation className="size-3.5 shrink-0 text-primary" />
            <span className="min-w-0 break-words leading-snug">{formattedMarketName}</span>
            {best.variety && (
              <span className="inline-flex items-center rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 font-sans text-[10.5px] font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/12 dark:text-amber-300">
                {localizeVariety(best.variety, lang)}
              </span>
            )}
          </div>

          <div className="mt-3.5">
            <PriceRange min={best.minPrice} modal={best.modalPrice} max={best.maxPrice} />
          </div>

          <div className="mt-3 grid grid-cols-3 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-center shadow-xs dark:border-white/[0.08] dark:bg-[#1C2420] dark:shadow-none">
            <div className="min-w-0 px-1">
              <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                {t("minPrice")}
              </p>
              <p className="mt-0.5 font-display text-xs font-bold tracking-tight tabular-nums text-foreground">
                {inr(best.minPrice)}
              </p>
            </div>
            <div className="min-w-0 border-x border-border/70 px-1">
              <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-primary dark:text-[#34D399]">
                {t("modalPrice")}
              </p>
              <p className="mt-0.5 font-display text-xs font-bold tracking-tight tabular-nums text-primary dark:text-[#34D399]">
                {inr(best.modalPrice)}
              </p>
            </div>
            <div className="min-w-0 px-1">
              <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                {t("maxPrice")}
              </p>
              <p className="mt-0.5 font-display text-xs font-bold tracking-tight tabular-nums text-foreground">
                {inr(best.maxPrice)}
              </p>
            </div>
          </div>

          <Link
            to="/markets"
            search={{
              crop: primary.id,
              qty,
            }}
            className="press mt-3.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-extrabold text-primary-foreground shadow-xs transition-all duration-150 active:scale-[0.985]"
          >
            <span>{t("compareAllMarkets")}</span>
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      ) : (
        <div className="py-5">
          <UnavailableState onRetry={onRetryPrice} />
        </div>
      )}
    </section>
  );
});

const MobileQuickAccessRow = memo(function MobileQuickAccessRow({
  temperature,
  weatherCode,
  lang,
  t,
}: {
  temperature: number | null;
  weatherCode: number | null;
  lang: Lang;
  t: (key: DictKey) => string;
}) {
  const WeatherIcon =
    temperature !== null
      ? weatherCode !== null && weatherCode <= 1
        ? Sun
        : weatherCode !== null && weatherCode >= 51
          ? CloudRain
          : CloudSun
      : CloudSun;

  return (
    <section aria-label="Quick access" className="grid grid-cols-2 gap-2.5">
      <Link
        to="/weather"
        className="press group flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-transform duration-150 ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none"
      >
        <span className="grid size-8.5 shrink-0 place-items-center rounded-xl border border-sky/20 bg-sky/10 text-sky">
          <WeatherIcon className="size-4" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="font-display text-[13.5px] font-extrabold leading-tight text-foreground">
              {t("weather")}
            </p>
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none" />
          </div>
          <p className="mt-0.5 text-[11px] font-semibold leading-snug text-muted-foreground">
            {temperature !== null
              ? `${temperature}°C · ${shortConditionLabel(weatherCode, lang)}`
              : t("forecastShort")}
          </p>
        </div>
      </Link>

      <Link
        to="/schemes"
        className="press group flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-transform duration-150 ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none"
      >
        <span className="grid size-8.5 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
          <Landmark className="size-4" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="font-display text-[13.5px] font-extrabold leading-tight text-foreground">
              {t("schemes")}
            </p>
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none" />
          </div>
          <p className="mt-0.5 text-[11px] font-semibold leading-tight text-muted-foreground">
            {t("farmerBenefits")}
          </p>
        </div>
      </Link>
    </section>
  );
});

const MobilePriceTrendCard = memo(function MobilePriceTrendCard({
  primary,
  lang,
  district,
  state,
  market,
  points,
  spanDays,
  loading,
}: {
  primary: Crop;
  lang: Lang;
  district: string;
  state: string | undefined;
  market: string;
  points: PricePoint[];
  spanDays: number;
  loading: boolean;
}) {
  const predictSearch = useMemo(
    () => ({
      crop: primary.id,
      ...(market ? { market } : {}),
      ...(state ? { state } : {}),
      ...(district ? { district } : {}),
    }),
    [primary.id, market, state, district],
  );

  if (!loading && points.length < 2) return null;

  const title = lang === "mr" ? "भाव कल" : lang === "hi" ? "भाव रुझान" : "Price Trend";
  const forecastLabel = lang === "mr" ? "अंदाज" : lang === "hi" ? "रुझान" : "Forecast";
  const subtitle = `${localizeDistrict(district, lang)} · ${
    lang === "mr" ? `${spanDays} दिवस` : lang === "hi" ? `${spanDays} दिन` : `${spanDays} days`
  }`;

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08),0_2px_6px_-2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
      {loading ? (
        <div className="space-y-3" role="status" aria-busy="true">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1.5">
              <Shimmer className="h-4.5 w-24 rounded-md" />
              <Shimmer className="h-3.5 w-32 rounded-md" />
            </div>
            <Shimmer className="h-4 w-16 rounded-md" />
          </div>
          <Shimmer className="h-[180px] w-full rounded-xl" />
          <div className="grid grid-cols-3 gap-2 pt-1">
            <Shimmer className="h-10 rounded-lg" />
            <Shimmer className="h-10 rounded-lg" />
            <Shimmer className="h-10 rounded-lg" />
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-3 dark:border-white/[0.08]">
            <Link
              to="/predict"
              search={predictSearch}
              className="min-w-0 flex-1 transition-[transform,opacity] duration-150 ease-out active:scale-[0.985] active:opacity-85 motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              <h3 className="truncate font-display text-[15px] font-bold leading-snug tracking-tight text-foreground dark:text-[#F2F5F3]">
                {title}
              </h3>
              <p className="mt-0.5 truncate font-sans text-xs font-normal leading-snug text-muted-foreground dark:text-[#9AA8A0]">
                {subtitle}
              </p>
            </Link>

            <Link
              to="/predict"
              search={predictSearch}
              className="group mt-0.5 inline-flex shrink-0 items-center gap-1 font-sans text-xs font-semibold text-[#15803D] transition-[transform,opacity] duration-150 ease-out hover:opacity-80 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 dark:text-[#34D399]"
            >
              <span>{forecastLabel}</span>
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </div>

          <div className="mt-2 min-w-0">
            <PriceTrendGraph points={points} lang={lang} />
          </div>
        </>
      )}
    </section>
  );
});

const MobileMitraEntryCard = memo(function MobileMitraEntryCard({
  t,
}: {
  t: (key: DictKey) => string;
}) {
  return (
    <button
      type="button"
      onPointerDown={preloadMitraAI}
      onTouchStart={preloadMitraAI}
      onClick={openMitraAI}
      className="group relative block w-full overflow-hidden rounded-2xl border border-emerald-950/12 bg-gradient-to-b from-white via-[#f7faf8] to-[#edf4ef] p-3.5 text-left shadow-[0_12px_28px_-10px_rgba(16,56,38,0.16),0_4px_10px_-4px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.96)] transition-[transform,opacity] duration-150 ease-out active:scale-[0.985] active:opacity-95 motion-reduce:transition-none motion-reduce:active:scale-100 dark:border-white/[0.08] dark:from-[#141A17] dark:via-[#141A17] dark:to-[#10261B] dark:shadow-none"
    >
      {/* Subtle top specular rim highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-emerald-400/20"
      />

      <div className="flex items-center gap-3">
        {/* Original Mitra AI 4-point sparkle emblem inside crisp circular badge */}
        <MitraAiLogo
          size="md"
          pulse={false}
          withOrb={true}
          aria-hidden="true"
          className="shrink-0 transition-transform duration-200 group-active:scale-95"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-[15px] font-black leading-tight tracking-tight text-[#0f2e1f] dark:text-[#F2F5F3]">
              {t("askMitraTitle")}
            </h3>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#103826] px-3 py-1 text-[11px] font-bold text-white shadow-[0_6px_14px_-4px_rgba(16,56,38,0.45),inset_0_1px_0_rgba(255,255,255,0.18)] transition-transform duration-150 group-hover:translate-x-0.5 dark:bg-[#10B981] dark:text-[#051A11] dark:shadow-none">
              <span>{t("openMitraCta")}</span>
              <ArrowRight className="size-3" strokeWidth={2.5} />
            </span>
          </div>

          <p className="mt-1 text-[11.5px] font-medium leading-snug text-slate-600 dark:text-[#9AA8A0]">
            {t("askMitraSubtitle")}
          </p>
        </div>
      </div>
    </button>
  );
});
