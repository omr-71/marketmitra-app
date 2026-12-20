import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

import { Screen } from "@/components/app-shell";
import { buildPageHead } from "@/lib/seo";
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
import { useSession } from "@/lib/session";
import { useLocationContext, type FarmLocation } from "@/lib/location";
import { crops, findCrop, type Crop, type Lang } from "@/lib/crops";
import {
  latestPerMarket,
  marketPricesQuery,
  prefetchCommonCrops,
} from "@/lib/market-queries";
import { fetchPriceHistory } from "@/lib/market.functions";
import { readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import type { WeatherResult } from "@/lib/weather.functions";
import type { PriceRecord } from "@/lib/market-types";
import { formatIstDateTime, inr, useIstNow } from "@/lib/format";
import {
  bestFarmingWindow,
  conditionLabel,
  shortConditionLabel,
  todayInsight,
  uvLabel,
} from "@/lib/farm-insights";
import {
  formatSimpleMarketCount,
  localizeDistrict,
  localizeLocationLine,
  localizeMarketName,
  localizeUnit,
  localizeVariety,
  shortMandiChartLabel,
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

export const Route = createFileRoute("/_authenticated/home")({
  head: () =>
    buildPageHead({
      title: "Dashboard | MarketMitra",
      description:
        "Live APMC market prices, local farm weather, and market guidance for your district in one place.",
      path: "/home",
    }),
  component: HomePage,
});

/* =========================================================
   HOME PAGE
========================================================= */

const HOME_PRICES_SWR_TTL_MS = 24 * 60 * 60 * 1000;
const HOME_WEATHER_SWR_TTL_MS = 6 * 60 * 60 * 1000;

function homePricesCacheKey(
  state: string | undefined,
  district: string | undefined,
  commodity: string,
): string {
  return `mm-home-prices:v1:${(state ?? "").toLowerCase()}:${(district ?? "").toLowerCase()}:${commodity.toLowerCase()}`;
}

function homeWeatherCacheKey(lat: number | null | undefined, lon: number | null | undefined): string {
  const latKey = lat != null ? lat.toFixed(2) : "none";
  const lonKey = lon != null ? lon.toFixed(2) : "none";
  return `mm-home-weather:v1:${latKey}:${lonKey}`;
}

export function HomePage() {
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
  const { profile, loading: profileLoading } = useSession();
  const { location } = useLocationContext();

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

  const priceQuery = useQuery(
    marketPricesQuery({
      commodity: primary.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
    }),
  );

  const weatherQuery = useQuery(weatherQueryOptions(location?.latitude, location?.longitude));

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
  const liveLatestRecords = useMemo(
    () => (rawRecords?.length ? latestPerMarket(rawRecords) : null),
    [rawRecords],
  );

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
    if (cachedRecords?.length) return latestPerMarket(cachedRecords);
    return [];
  }, [liveLatestRecords, cachedRecords]);
  const best = records[0];
  const weather = weatherQuery.data?.ok ? weatherQuery.data : cachedWeather;

  const { marketCount, avgModal, spread } = useMemo(() => {
    const count = new Set(records.map((record) => record.market)).size;
    const avg = records.length
      ? Math.round(records.reduce((sum, record) => sum + record.modalPrice, 0) / records.length)
      : 0;
    const top = records[0];
    const priceSpread = top ? Math.max(top.maxPrice - top.minPrice, 0) : 0;
    return { marketCount: count, avgModal: avg, spread: priceSpread };
  }, [records]);

  const farmingWindow = useMemo(
    () => (weather ? bestFarmingWindow(weather, lang) : null),
    [weather, lang],
  );
  const weatherInsight = useMemo(
    () => (weather ? todayInsight(weather, lang) : null),
    [weather, lang],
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
          </header>
        </Reveal>

        <AndroidAppDownload className="mb-3.5" />

        {/* =====================================================
            MOBILE HOME HIERARCHY (< 768px ONLY)
            1. Best Market Rate Hero Card
            2. Ask Mitra 3D Entry Card
            3. District Market Pulse Graph Card
            4. Weather & Schemes Quick-Access Cards
            5. Today's Crop Prices List (& Field Signal)
        ===================================================== */}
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
              t={t}
            />
          </Reveal>

          {/* 2. TACTILE 3D ASK MITRA CARD (DIRECTLY BELOW HERO RATE CARD) */}
          {showMitraEntry && (
            <Reveal delay={50}>
              <MobileMitraEntryCard t={t} />
            </Reveal>
          )}

          {/* 3. DISTRICT MARKET PULSE GRAPH CARD */}
          {location?.district && !priceQuery.isError && (best || priceQuery.isPending) && (
            <Reveal delay={80}>
              <MobileDistrictMarketPulseCard
                primary={primary}
                lang={lang}
                district={location.district}
                pricePending={priceQuery.isPending && records.length === 0}
                records={records}
                marketCount={marketCount}
                avgModal={avgModal}
                spread={spread}
                t={t}
              />
            </Reveal>
          )}

          {/* 4. WEATHER & SCHEMES QUICK-ACCESS CARDS */}
          <Reveal delay={100}>
            <section aria-label="Quick access" className="grid grid-cols-2 gap-2.5">
              <Link
                to="/weather"
                className="press group flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-200 active:scale-[0.985] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none"
              >
                <span className="grid size-8.5 shrink-0 place-items-center rounded-xl border border-sky/20 bg-sky/10 text-sky">
                  <WeatherIcon className="size-4" strokeWidth={2} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="font-display text-[13.5px] font-extrabold leading-tight text-foreground">
                      {t("weather")}
                    </p>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold leading-snug text-muted-foreground">
                    {weather
                      ? `${weather.current.temperature}°C · ${shortConditionLabel(weather.current.code, lang)}`
                      : t("forecastShort")}
                  </p>
                </div>
              </Link>

              <Link
                to="/schemes"
                className="press group flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-200 active:scale-[0.985] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none"
              >
                <span className="grid size-8.5 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                  <Landmark className="size-4" strokeWidth={2} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="font-display text-[13.5px] font-extrabold leading-tight text-foreground">
                      {t("schemes")}
                    </p>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold leading-tight text-muted-foreground">
                    {t("farmerBenefits")}
                  </p>
                </div>
              </Link>
            </section>
          </Reveal>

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

        {/* =====================================================
            DESKTOP / LAPTOP HOME LAYOUT (md: AND UP — UNTOUCHED)
        ===================================================== */}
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
              records={records}
              best={best}
              marketCount={marketCount}
              avgModal={avgModal}
              spread={spread}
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
          {!weather && location?.latitude != null && weatherQuery.data && !weatherQuery.data.ok && (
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
                  onClick={() => void weatherQuery.refetch()}
                >
                  <RefreshCw className="mr-1 size-3" />
                  {t("retry")}
                </Button>
              </div>
            </Reveal>
          )}
        </div>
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
            <span className="text-[10px] font-bold uppercase tracking-wider">
              {t("weather")}
            </span>
          </div>
          <p className="mt-3 text-base font-extrabold sm:text-lg">{t("weatherUnavailableTitle")}</p>
          <p className="mt-1 text-xs text-emerald-100/80">
            {t("weatherUnavailableBody")}
          </p>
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
            <span>{t("fieldWindow")}: {farmingWindow.window}</span>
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
  records,
  best,
  marketCount,
  avgModal,
  spread,
  t,
}: {
  primary: Crop;
  lang: Lang;
  location: FarmLocation | null;
  pricePending: boolean;
  priceError: boolean;
  onRetryPrice: () => void;
  records: PriceRecord[];
  best: PriceRecord | undefined;
  marketCount: number;
  avgModal: number;
  spread: number;
  t: (key: DictKey) => string;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none dark:hover:shadow-none md:p-6 lg:p-7">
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
                qty: 20,
              }}
              className="press mt-3.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-extrabold text-primary-foreground shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:opacity-95 md:mt-5 md:h-11"
            >
              <span>{t("compareAllMarkets")}</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {/* District Market Pulse Side (Right) */}
          <div className="min-w-0 lg:col-span-7">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-display text-[15px] font-bold leading-snug tracking-tight text-foreground">
                  {t("districtMarketPulse")}
                </h3>
                <p className="mt-0.5 truncate font-sans text-xs font-normal leading-snug text-muted-foreground">
                  {localizeDistrict(location.district, lang)} ·{" "}
                  {lang === "mr" ? "आजचे दर" : lang === "hi" ? "आज के भाव" : "Today's rates"}
                </p>
              </div>

              {records.length > 0 && (
                <span className="inline-flex shrink-0 items-center rounded-full border border-border/70 bg-muted/70 px-2.5 py-0.5 font-sans text-[11px] font-medium tracking-tight text-muted-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                  {formatSimpleMarketCount(marketCount, lang)}
                </span>
              )}
            </div>

            {records.length > 1 ? (
              <div className="mt-3 min-w-0 md:mt-4">
                <MarketPulse records={records} lang={lang} />
              </div>
            ) : records.length === 1 ? (
              <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-muted/15 p-3.5 text-xs text-muted-foreground md:mt-4 md:p-4">
                <p className="font-bold text-foreground">{t("singleMarketReportTitle")}</p>
                <p className="mt-1 leading-relaxed">{t("singleMarketReportBody")}</p>
              </div>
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
   PURE CSS GRID COLUMN CHART — DISTRICT MARKET PULSE (ZERO LAG)
========================================================= */

const MarketPulse = memo(function MarketPulse({
  records,
  lang,
}: {
  records: PriceRecord[];
  lang: Lang;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const validRecords = useMemo(
    () =>
      records
        .filter(
          (record) =>
            Boolean(record.market?.trim()) &&
            Number.isFinite(Number(record.modalPrice)) &&
            record.modalPrice > 0,
        )
        .sort((a, b) => b.modalPrice - a.modalPrice),
    [records],
  );

  const columns = useMemo(() => {
    if (validRecords.length < 2) return [];
    const picked =
      validRecords.length <= 4
        ? validRecords
        : [...validRecords.slice(0, 3), validRecords[validRecords.length - 1]!];

    const values = picked.map((r) => Math.round(r.modalPrice));
    const minShown = Math.min(...values);
    const maxShown = Math.max(...values);
    const span = maxShown - minShown;

    return picked.map((record, idx) => {
      const price = Math.round(record.modalPrice);
      const heightPct =
        span <= 0 ? 76 : Math.round(54 + ((price - minShown) / span) * 40);
      const fullLabel = localizeMarketName(record.market, lang);
      const shortLabel = shortMandiChartLabel(record.market, lang);
      const variety = record.variety ? localizeVariety(record.variety, lang) : "";
      const key = `${record.market}-${record.variety || "std"}-${idx}`;
      return {
        key,
        fullLabel,
        shortLabel,
        variety,
        price,
        minPrice: Math.round(record.minPrice),
        maxPrice: Math.round(record.maxPrice),
        heightPct,
        isHighest: idx === 0,
      };
    });
  }, [validRecords, lang]);

  if (validRecords.length < 2 || columns.length < 2) return null;

  const allValues = validRecords.map((r) => Math.round(r.modalPrice));
  const minPrice = Math.min(...allValues);
  const maxPrice = Math.max(...allValues);
  const avgPrice = Math.round(allValues.reduce((sum, v) => sum + v, 0) / allValues.length);

  const shownPrices = columns.map((c) => c.price);
  const minShown = Math.min(...shownPrices);
  const maxShown = Math.max(...shownPrices);
  const shownSpan = maxShown - minShown;
  const avgLinePct =
    shownSpan <= 0
      ? 76
      : Math.max(44, Math.min(95, Math.round(54 + ((avgPrice - minShown) / shownSpan) * 40)));

  const selectedCol = selectedKey ? columns.find((c) => c.key === selectedKey) ?? null : null;

  const avgPillText =
    lang === "mr"
      ? `सरासरी ${inr(avgPrice)}`
      : lang === "hi"
        ? `औसत ${inr(avgPrice)}`
        : `Avg ${inr(avgPrice)}`;
  const lowestLabel = lang === "mr" ? "कमीत कमी" : lang === "hi" ? "न्यूनतम" : "Lowest";
  const avgLabel = lang === "mr" ? "सरासरी" : lang === "hi" ? "औसत" : "Average";
  const highestLabel = lang === "mr" ? "जास्त" : lang === "hi" ? "अधिकतम" : "Highest";

  const gridColsClass =
    columns.length === 2
      ? "grid-cols-2"
      : columns.length === 3
        ? "grid-cols-3"
        : "grid-cols-4";

  return (
    <div className="min-w-0 max-w-full rounded-xl bg-[#F8FAF9] px-3 pt-2.5 pb-3 dark:bg-[#1C2420]/45">
      {/* Compact Average Legend Pill above the plot (never collides with bar values) */}
      <div className="mb-1.5 flex items-center justify-end">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-white px-2 py-0.5 font-sans text-[10.5px] font-semibold tabular-nums text-muted-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0]">
          <span
            aria-hidden="true"
            className="inline-block w-3 border-t border-dashed border-slate-500/80 dark:border-[#9AA8A0]"
          />
          <span>{avgPillText}</span>
        </span>
      </div>

      {/* Pure CSS Grid Vertical Column Plot (zero SVG / zero ResizeObserver) */}
      <div className="pt-5">
        <div className="relative h-[108px] w-full">
          {/* Single subtle dashed horizontal average line at exact proportional height */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 z-0 border-t border-dashed border-slate-400/55 dark:border-[#9AA8A0]/35"
            style={{ bottom: `${avgLinePct}%` }}
          />

          <div className={`relative z-10 grid h-full ${gridColsClass} gap-2`}>
            {columns.map((col) => {
              const isSelected = selectedCol?.key === col.key;
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() =>
                    setSelectedKey((prev) => (prev === col.key ? null : col.key))
                  }
                  aria-pressed={isSelected}
                  className="group relative flex h-full min-w-0 flex-col items-center justify-end overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span
                    className={`mb-1 shrink-0 whitespace-nowrap font-sans text-[11px] font-bold leading-none tabular-nums ${
                      col.isHighest
                        ? "text-[#15803D] dark:text-[#34D399]"
                        : isSelected
                          ? "text-foreground"
                          : "text-foreground/75 dark:text-[#F2F5F3]/80"
                    }`}
                  >
                    {inr(col.price)}
                  </span>
                  <div
                    className={`w-8 shrink-0 rounded-t-lg transition-opacity sm:w-9 ${
                      col.isHighest
                        ? "bg-[#15803D] dark:bg-[#10B981]"
                        : isSelected
                          ? "bg-[#15803D]/45 dark:bg-[#10B981]/45"
                          : "bg-[#15803D]/22 dark:bg-[#10B981]/24"
                    } ${isSelected ? "ring-2 ring-[#15803D]/35 ring-offset-1 ring-offset-[#F8FAF9] dark:ring-[#34D399]/40 dark:ring-offset-[#141A17]" : ""}`}
                    style={{ height: `${Math.round((col.heightPct / 100) * 108)}px` }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Baseline + Concise 2-Line X-Axis Labels */}
        <div
          className={`grid ${gridColsClass} gap-2 border-t border-border/60 pt-2 dark:border-white/[0.08]`}
        >
          {columns.map((col) => {
            const isSelected = selectedCol?.key === col.key;
            return (
              <button
                key={`${col.key}-label`}
                type="button"
                onClick={() =>
                  setSelectedKey((prev) => (prev === col.key ? null : col.key))
                }
                className="min-w-0 text-center outline-none"
              >
                <span
                  className={`line-clamp-2 block break-words font-sans text-[11px] leading-tight ${
                    col.isHighest || isSelected
                      ? "font-semibold text-foreground"
                      : "font-medium text-muted-foreground"
                  }`}
                >
                  {col.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline tap-to-inspect micro-detail line (full mandi name + variety + min–max range) */}
      {selectedCol && (
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-lg border border-border/60 bg-white px-2.5 py-1.5 text-center font-sans text-[11px] text-muted-foreground dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#9AA8A0]">
          <span className="font-semibold text-foreground dark:text-[#F2F5F3]">
            {selectedCol.fullLabel}
          </span>
          {selectedCol.variety && (
            <>
              <span aria-hidden="true">·</span>
              <span>{selectedCol.variety}</span>
            </>
          )}
          {selectedCol.minPrice > 0 && selectedCol.maxPrice > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {inr(selectedCol.minPrice)}–{inr(selectedCol.maxPrice)}
              </span>
            </>
          )}
        </div>
      )}

      {/* Single Clean 3-Column Summary Row (Zero Jargon) */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-border/60 pt-2.5 text-center dark:border-white/[0.08]">
        <div className="min-w-0 px-0.5">
          <p className="font-sans text-[11px] font-medium leading-tight text-muted-foreground">
            {lowestLabel}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums text-foreground">
            {inr(minPrice)}
          </p>
        </div>
        <div className="min-w-0 border-x border-border/60 px-1 dark:border-white/[0.08]">
          <p className="font-sans text-[11px] font-medium leading-tight text-muted-foreground">
            {avgLabel}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums text-foreground">
            {inr(avgPrice)}
          </p>
        </div>
        <div className="min-w-0 px-0.5">
          <p className="font-sans text-[11px] font-medium leading-tight text-muted-foreground">
            {highestLabel}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums text-[#15803D] dark:text-[#34D399]">
            {inr(maxPrice)}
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
  const highestBadge =
    lang === "mr" ? "सर्वाधिक" : lang === "hi" ? "अधिकतम" : "Highest";
  const singleRateText =
    lang === "mr" ? "समान दर" : lang === "hi" ? "एक ही दर" : "Single rate";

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
      className="group flex items-center justify-between gap-2 py-3 transition-colors active:bg-muted/40 sm:px-1.5 sm:hover:bg-muted/35"
    >
      <div
        className={`flex min-w-0 flex-1 items-center gap-2.5 pr-3 ${
          isHighest
            ? "border-l-[3px] border-[#15803D] pl-2.5 dark:border-[#10B981]"
            : ""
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
      (r) =>
        Boolean(r.market?.trim()) &&
        Number.isFinite(r.modalPrice) &&
        r.modalPrice > 0,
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
        districts.size === 1
          ? (sliced.find((r) => r.district?.trim())?.district ?? null)
          : null,
    };
  }, [records, primary.commodity]);

  const unitLabel = localizeUnit(primary.unit, lang);
  const perUnitText =
    lang === "mr" || lang === "hi"
      ? `₹ प्रति ${unitLabel}`
      : `₹ per ${unitLabel}`;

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
  t,
}: {
  primary: Crop;
  lang: Lang;
  location: FarmLocation | null;
  pricePending: boolean;
  priceError: boolean;
  onRetryPrice: () => void;
  best: PriceRecord | undefined;
  t: (key: DictKey) => string;
}) {
  const formattedMarketName = best
    ? `${localizeMarketName(best.market, lang)} (${localizeDistrict(best.district, lang)})`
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
          <h3 className="mt-2 text-sm font-extrabold text-foreground">
            {t("selectYourDistrict")}
          </h3>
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

          <div className="mt-2 flex items-start gap-1.5 text-xs font-extrabold text-foreground">
            <Navigation className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span className="min-w-0 break-words leading-snug">{formattedMarketName}</span>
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
              qty: 20,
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

const MobileDistrictMarketPulseCard = memo(function MobileDistrictMarketPulseCard({
  primary,
  lang,
  district,
  pricePending,
  records,
  marketCount,
  avgModal,
  spread,
  t,
}: {
  primary: Crop;
  lang: Lang;
  district: string;
  pricePending: boolean;
  records: PriceRecord[];
  marketCount: number;
  avgModal: number;
  spread: number;
  t: (key: DictKey) => string;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08),0_2px_6px_-2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-[15px] font-bold leading-snug tracking-tight text-foreground">
            {t("districtMarketPulse")}
          </h3>
          <p className="mt-0.5 truncate font-sans text-xs font-normal leading-snug text-muted-foreground">
            {localizeDistrict(district, lang)} ·{" "}
            {lang === "mr" ? "आजचे दर" : lang === "hi" ? "आज के भाव" : "Today's rates"}
          </p>
        </div>

        {records.length > 0 && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-border/70 bg-muted/70 px-2.5 py-0.5 font-sans text-[11px] font-medium tracking-tight text-muted-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
            {formatSimpleMarketCount(marketCount, lang)}
          </span>
        )}
      </div>

      {pricePending ? (
        <div className="mt-3 space-y-3" role="status" aria-busy="true">
          <Shimmer className="h-36 w-full rounded-xl" />
          <div className="grid grid-cols-3 gap-2">
            <Shimmer className="h-12 rounded-xl" />
            <Shimmer className="h-12 rounded-xl" />
            <Shimmer className="h-12 rounded-xl" />
          </div>
        </div>
      ) : (
        <>
          {records.length > 1 ? (
            <div className="mt-3 min-w-0">
              <MarketPulse records={records} lang={lang} />
            </div>
          ) : records.length === 1 ? (
            <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-muted/15 p-3 text-xs text-muted-foreground">
              <p className="font-bold text-foreground">{t("singleMarketReportTitle")}</p>
              <p className="mt-1 leading-relaxed">{t("singleMarketReportBody")}</p>
            </div>
          ) : null}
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
      className="group relative block w-full overflow-hidden rounded-2xl border border-emerald-950/12 bg-gradient-to-b from-white via-[#f7faf8] to-[#edf4ef] p-3.5 text-left shadow-[0_12px_28px_-10px_rgba(16,56,38,0.16),0_4px_10px_-4px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.96)] transition-[transform,box-shadow,border-color] duration-150 ease-out active:translate-y-[1px] active:scale-[0.985] active:shadow-[0_4px_12px_-6px_rgba(16,56,38,0.22),inset_0_1px_2px_rgba(16,56,38,0.06)] dark:border-white/[0.08] dark:from-[#141A17] dark:via-[#141A17] dark:to-[#10261B] dark:shadow-none"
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
