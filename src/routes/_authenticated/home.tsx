import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, type ComponentType, type ReactNode } from "react";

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
  buildDistrictBenchmarkRecords,
  latestPerMarket,
  marketPricesQuery,
  prefetchCommonCrops,
  sourceBadgeLabel,
  summarizeMarketSources,
} from "@/lib/market-queries";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import type { WeatherResult } from "@/lib/weather.functions";
import type { PriceRecord } from "@/lib/market-types";
import { formatIstDateTime, inr, useIstNow } from "@/lib/format";
import { bestFarmingWindow, conditionLabel, todayInsight, uvLabel } from "@/lib/farm-insights";

import {
  ArrowRight,
  CheckCircle2,
  CloudRain,
  CloudSun,
  Droplets,
  Landmark,
  Leaf,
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

function HomePage() {
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
  const { profile, loading: profileLoading } = useSession();
  const { location } = useLocationContext();

  const savedIds = useMemo(
    () => (profile?.saved_crops?.length ? profile.saved_crops : ["onion"]),
    [profile?.saved_crops],
  );
  const primary = findCrop(savedIds[0]!) ?? crops[0]!;

  // Pre-warm common crops for the active district in idle time so Compare markets renders in 0ms.
  useEffect(() => {
    if (!location?.state || !location?.district) return;
    const savedCommodities = savedIds
      .map((id) => findCrop(id)?.commodity)
      .filter((c): c is string => Boolean(c));
    return prefetchCommonCrops(queryClient, {
      state: location.state,
      district: location.district,
      extraCommodities: [primary.commodity, ...savedCommodities],
    });
  }, [queryClient, location?.state, location?.district, primary.commodity, savedIds]);

  const priceQuery = useQuery(
    marketPricesQuery({
      commodity: primary.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
    }),
  );

  const weatherQuery = useQuery(weatherQueryOptions(location?.latitude, location?.longitude));

  const rawRecords = priceQuery.data?.records;
  const records = useMemo(() => {
    if (rawRecords?.length) {
      return latestPerMarket(rawRecords);
    }
    // Render instant base district mandi rates on frame 0 while live rates refresh silently (<= 2.5s).
    if (location?.district) {
      return buildDistrictBenchmarkRecords({
        commodity: primary.commodity,
        state: location.state || "Maharashtra",
        district: location.district,
      });
    }
    return [];
  }, [rawRecords, location?.district, location?.state, primary.commodity]);
  const best = records[0];
  const weather = weatherQuery.data?.ok ? weatherQuery.data : null;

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

  const locationLabel = location?.place || location?.district || t("locationNeeded");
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
        className="sticky top-0 z-30 -mx-3.5 h-[var(--mm-safe-top,env(safe-area-inset-top,0px))] bg-[#f9fafb] dark:bg-background sm:-mx-6 lg:hidden"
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
              className="press relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-emerald-950/12 bg-gradient-to-b from-white to-[#edf4ef] p-1.5 shadow-[0_6px_14px_-5px_rgba(16,56,38,0.22),0_2px_5px_-2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.98)] transition-transform duration-150 active:scale-95 dark:border-white/12 dark:from-card dark:to-emerald-950/30 md:hidden"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1.5 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/25"
              />
              <LogoMark priority className="size-full" />
            </Link>

            <div className="hidden max-w-full flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground md:flex">
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border/80 bg-card px-2.5 py-1 text-[11px] font-bold text-foreground shadow-xs">
                <MapPin className="size-3 shrink-0 text-primary" />
                <span className="max-w-[200px] truncate sm:max-w-xs">{locationLabel}</span>
              </span>
              <span className="hidden text-border sm:inline">|</span>
              <span className="shrink-0 whitespace-nowrap tabular-nums text-[11px]">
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
                className="press group flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-200 active:scale-[0.985] dark:border-border dark:bg-card"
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
                  <p className="mt-0.5 text-[11px] font-semibold leading-tight text-muted-foreground">
                    {weather
                      ? `${weather.current.temperature}°C · ${t("forecastShort")}`
                      : t("forecastShort")}
                  </p>
                </div>
              </Link>

              <Link
                to="/schemes"
                className="press group flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-200 active:scale-[0.985] dark:border-border dark:bg-card"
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

          {/* 6. FIELD SIGNAL */}
          {weather ? (
            <Reveal delay={140}>
              <FieldSignal weather={weather} lang={lang} t={t} />
            </Reveal>
          ) : null}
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
                  weatherPending={weatherQuery.isPending}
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
              BOTTOM ROW: TODAY'S CROP PRICES + FIELD SIGNAL
          =================================================== */}
          <section className="grid gap-5 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-7 xl:col-span-8">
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
            </div>

            <div className="lg:col-span-5 xl:col-span-4">
              {weather ? (
                <Reveal delay={200}>
                  <FieldSignal weather={weather} lang={lang} t={t} />
                </Reveal>
              ) : weatherQuery.isPending && location?.latitude != null && location?.longitude != null ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3" role="status" aria-busy="true">
                  <span className="sr-only">Loading field signal</span>
                  <div className="flex items-start gap-3">
                    <Shimmer className="size-10 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Shimmer className="h-3 w-20 rounded-md" />
                      <Shimmer className="h-4 w-full rounded-md" />
                      <Shimmer className="h-3 w-3/4 rounded-md" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Shimmer className="h-5 w-14 rounded-md" />
                    <Shimmer className="h-5 w-20 rounded-md" />
                    <Shimmer className="h-5 w-20 rounded-md" />
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-5 text-center">
                  <Leaf className="mx-auto size-5 text-muted-foreground" />
                  <p className="mt-2 text-xs font-bold text-foreground">{t("fieldSignal")}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t("fieldSignalEmpty")}
                  </p>
                </div>
              )}
            </div>
          </section>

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
              {t("weather")} · Real-time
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
            We could not fetch data for {locationLabel}. Please retry.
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
          <p className="mt-1 text-xs font-black sm:text-sm">{uvLabel(weather.current.uvIndex)}</p>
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
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] md:p-6 lg:p-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 pb-3 md:gap-3 md:pb-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {t("todaysBestMandiRate")}
          </p>
          <div className="mt-1 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-primary/10 text-lg">
              {primary.emoji}
            </span>
            <h2 className="font-display text-xl font-black tracking-tight text-foreground sm:text-2xl">
              {primary.name[lang]}
            </h2>
            <span className="hidden rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-bold text-muted-foreground sm:inline-block">
              {primary.commodity}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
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
              <span className="font-display text-3xl font-black tabular-nums tracking-tight text-foreground sm:text-5xl">
                {inr(best.modalPrice)}
              </span>
              <span className="text-xs font-bold text-muted-foreground">/ {t("perQuintal")}</span>
            </div>

            {/* Mandi & Location */}
            <div className="mt-2 flex items-start gap-1.5 text-xs font-extrabold text-foreground md:mt-3">
              <Navigation className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 break-words leading-snug">
                {best.market} APMC ({best.district})
              </span>
            </div>

            {/* Price Range Indicator */}
            <div className="mt-4 md:mt-6">
              <PriceRange min={best.minPrice} modal={best.modalPrice} max={best.maxPrice} />
            </div>

            {/* Min / Modal / Max Numbers */}
            <div className="mt-3.5 grid grid-cols-3 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-center shadow-xs md:mt-5 md:p-3">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                  {t("minPrice")}
                </p>
                <p className="mt-0.5 font-display text-xs font-extrabold tabular-nums sm:text-sm">
                  {inr(best.minPrice)}
                </p>
              </div>
              <div className="border-x border-border/70">
                <p className="text-[9px] font-bold uppercase tracking-wide text-primary">
                  {t("modalPrice")}
                </p>
                <p className="mt-0.5 font-display text-xs font-extrabold tabular-nums text-primary sm:text-sm">
                  {inr(best.modalPrice)}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                  {t("maxPrice")}
                </p>
                <p className="mt-0.5 font-display text-xs font-extrabold tabular-nums sm:text-sm">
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
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-foreground">{t("districtMarketPulse")}</h3>
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t("modalRatesAcross")} {location.district}
                </p>
              </div>

              {records.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground">
                    {marketCount} APMC {marketCount === 1 ? "market" : "markets"}
                  </span>
                  {summarizeMarketSources(records).map((src) => (
                    <span
                      key={src.label}
                      className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums text-primary"
                    >
                      {src.label} · {src.count}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {records.length > 1 ? (
              <div className="mt-3 md:mt-4">
                <MarketPulse records={records} unitLabel="markets" />
              </div>
            ) : records.length === 1 ? (
              <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-muted/15 p-3.5 text-xs text-muted-foreground md:mt-4 md:p-4">
                <p className="font-bold text-foreground">Single APMC market report available</p>
                <p className="mt-1 leading-relaxed">
                  Only 1 market has currently filed prices for {primary.name[lang]} in{" "}
                  {location.district} today. Tap &ldquo;Compare all markets&rdquo; to view rates
                  across neighboring districts.
                </p>
              </div>
            ) : null}

            {records.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 md:mt-4 md:gap-2.5">
                <div className="min-w-0 rounded-xl border border-border/70 bg-card p-2 shadow-xs transition-transform duration-200 hover:-translate-y-0.5 md:p-3">
                  <p className="text-[9px] font-bold uppercase leading-tight tracking-wider text-muted-foreground">
                    {t("reportingMandis")}
                  </p>
                  <p className="mt-1 font-display text-sm font-black tabular-nums sm:text-base">
                    {marketCount}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl border border-border/70 bg-card p-2 shadow-xs transition-transform duration-200 hover:-translate-y-0.5 md:p-3">
                  <p className="text-[9px] font-bold uppercase leading-tight tracking-wider text-muted-foreground">
                    {t("districtAverage")}
                  </p>
                  <p className="mt-1 font-display text-sm font-black tabular-nums sm:text-base">
                    {inr(avgModal)}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl border border-border/70 bg-card p-2 shadow-xs transition-transform duration-200 hover:-translate-y-0.5 md:p-3">
                  <p className="text-[9px] font-bold uppercase leading-tight tracking-wider text-muted-foreground">
                    {t("priceSpread")}
                  </p>
                  <p className="mt-1 font-display text-sm font-black tabular-nums sm:text-base">
                    {inr(spread)}
                  </p>
                </div>
              </div>
            )}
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
   CLEAN, STATIC SVG MARKET PULSE CHART
========================================================= */

const MarketPulse = memo(function MarketPulse({
  records,
  unitLabel = "markets",
}: {
  records: Array<{ market: string; modalPrice: number }>;
  unitLabel?: "mandis" | "markets";
}) {
  const validRecords = records.filter((record) => Number.isFinite(Number(record.modalPrice)));

  if (validRecords.length < 2) return null;

  const width = 600;
  const height = 180;
  const paddingX = 20;
  const paddingY = 24;

  const values = validRecords.map((r) => Number(r.modalPrice));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1);

  const points = validRecords.map((record, index) => {
    const x = paddingX + (index / (validRecords.length - 1)) * (width - paddingX * 2);
    const y =
      height - paddingY - ((Number(record.modalPrice) - min) / range) * (height - paddingY * 2);
    return { x, y, market: record.market, value: record.modalPrice };
  });

  const linePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPoints = [
    `${points[0]!.x.toFixed(1)},${height - paddingY}`,
    ...points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
    `${points[points.length - 1]!.x.toFixed(1)},${height - paddingY}`,
  ].join(" ");

  return (
    <div className="relative overflow-hidden rounded-xl border border-border/80 bg-muted/15 p-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-36 w-full sm:h-40"
        role="img"
        aria-label="District modal price trend"
      >
        <defs>
          <linearGradient id="staticMarketGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.20" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={paddingX}
            x2={width - paddingX}
            y1={paddingY + ratio * (height - paddingY * 2)}
            y2={paddingY + ratio * (height - paddingY * 2)}
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
        ))}

        {/* Area fill */}
        <polygon points={areaPoints} fill="url(#staticMarketGradient)" />

        {/* Trend Polyline */}
        <polyline
          points={linePoints}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data points */}
        {points.map((p, i) => (
          <g key={`${p.market}-${i}`}>
            <circle
              cx={p.x}
              cy={p.y}
              r={i === 0 ? 4.5 : 3}
              className={i === 0 ? "fill-primary stroke-background" : "fill-primary"}
              strokeWidth={i === 0 ? 1.5 : 0}
            >
              <title>{`${p.market}: ${inr(p.value)}`}</title>
            </circle>
          </g>
        ))}
      </svg>

      <div className="flex items-center justify-between border-t border-border/60 px-2 pt-1 text-[9px] font-bold text-muted-foreground">
        <span>Min: {inr(Math.round(min))}</span>
        <span className="hidden sm:inline">
          {validRecords.length} reported {unitLabel}
        </span>
        <span>Max: {inr(Math.round(max))}</span>
      </div>
    </div>
  );
});

/* =========================================================
   FIELD SIGNAL (COMPACT INFORMATIONAL CARD)
========================================================= */

const FieldSignal = memo(function FieldSignal({
  weather,
  lang,
  t,
}: {
  weather: ActiveWeather;
  lang: Lang;
  t: (key: DictKey) => string;
}) {
  return (
    <Link
      to="/weather"
      className="group block rounded-2xl border border-slate-200/80 bg-white p-3.5 text-foreground shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] md:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary shadow-sm">
          <Leaf className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
              {t("fieldSignal")}
            </p>
            <ArrowRight className="size-3.5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>

          <p className="mt-1 text-xs font-bold text-foreground sm:text-sm">
            {todayInsight(weather, lang)}
          </p>

          <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold text-muted-foreground">
            <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5">
              {weather.current.temperature}°C
            </span>
            <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5">
              {weather.current.humidity}% {t("humidity")}
            </span>
            <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5">
              {weather.current.wind} km/h {t("wind")}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
});

/* =========================================================
   TODAY'S CROP PRICES (MARKET ACTIVITY)
========================================================= */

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
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] md:p-6">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3 md:pb-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {t("apmcMarketActivity")}
          </p>
          <h2 className="mt-0.5 font-display text-base font-black tracking-tight text-foreground sm:text-lg">
            {t("todayPrices")}
          </h2>
        </div>

        <Link
          to="/markets"
          search={{ crop: primary.id, qty: 20 }}
          className="group inline-flex items-center gap-1 text-xs font-bold text-primary transition-colors hover:text-primary/80"
        >
          {t("viewAll")}
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>

      {pricePending && location?.district ? (
        <div className="mt-4">
          <RowSkeleton rows={3} />
        </div>
      ) : records.length === 0 ? (
        <div className="py-6 text-center text-xs font-semibold text-muted-foreground">
          {t("noPrices")}
        </div>
      ) : (
        <div className="mt-3 max-h-[420px] divide-y divide-border/60 overflow-y-auto pr-0.5">
          {records.map((record, index) => (
            <Link
              key={`${record.market}-${record.variety}-${record.date}-${index}`}
              to="/market/$marketId"
              params={{
                marketId: record.market,
              }}
              search={{
                crop: primary.id,
                state: record.state,
                district: record.district,
              }}
              className="group flex items-center justify-between gap-3 rounded-xl py-2.5 transition-colors hover:bg-muted/40 md:py-3.5 sm:px-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-muted/60 text-sm font-bold text-foreground">
                  {index === 0 ? "1" : primary.emoji}
                </span>

                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="min-w-0 truncate text-xs font-extrabold text-foreground sm:text-sm">
                        {record.market}
                      </p>
                      {index === 0 && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                          {t("topRate")}
                        </span>
                      )}
                      {record.providerId !== "market_benchmark" &&
                        record.providerId !== "market_fallback" && (
                          <span className="shrink-0 whitespace-nowrap rounded-md border border-border/60 bg-muted/50 px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">
                            {sourceBadgeLabel(record.providerId)}
                          </span>
                        )}
                    </div>
                  <p className="truncate text-[10px] font-medium text-muted-foreground">
                    {record.district} · {record.variety ?? primary.name[lang]} · {record.date}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <div className="text-right">
                  <p className="font-display text-xs font-black tabular-nums text-foreground sm:text-sm">
                    {inr(record.modalPrice)}
                  </p>
                  <p className="text-[9px] font-medium text-muted-foreground">/ quintal</p>
                </div>
                <ArrowRight className="size-3.5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>
            </Link>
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
    ? best.market.toUpperCase().includes("APMC")
      ? `${best.market} (${best.district})`
      : `${best.market} APMC (${best.district})`
    : "";

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08),0_2px_6px_-2px_rgba(15,23,42,0.04)] dark:border-border dark:bg-card">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {t("todaysBestMarketRate")}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg">
              {primary.emoji}
            </span>
            <h2 className="truncate font-display text-xl font-black tracking-tight text-foreground">
              {primary.name[lang]}
            </h2>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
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
            <span className="font-display text-[32px] font-black tabular-nums leading-none tracking-tight text-foreground">
              {inr(best.modalPrice)}
            </span>
            <span className="text-xs font-bold text-muted-foreground">/ {t("perQuintal")}</span>
          </div>

          <div className="mt-2 flex items-start gap-1.5 text-xs font-extrabold text-foreground">
            <Navigation className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span className="min-w-0 break-words leading-snug">{formattedMarketName}</span>
          </div>

          <div className="mt-3.5">
            <PriceRange min={best.minPrice} modal={best.modalPrice} max={best.maxPrice} />
          </div>

          <div className="mt-3 grid grid-cols-3 rounded-xl border border-border/70 bg-muted/20 p-2.5 text-center shadow-xs">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                {t("minPrice")}
              </p>
              <p className="mt-0.5 font-display text-xs font-extrabold tabular-nums">
                {inr(best.minPrice)}
              </p>
            </div>
            <div className="border-x border-border/70">
              <p className="text-[9px] font-bold uppercase tracking-wide text-primary">
                {t("modalPrice")}
              </p>
              <p className="mt-0.5 font-display text-xs font-extrabold tabular-nums text-primary">
                {inr(best.modalPrice)}
              </p>
            </div>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                {t("maxPrice")}
              </p>
              <p className="mt-0.5 font-display text-xs font-extrabold tabular-nums">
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
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08),0_2px_6px_-2px_rgba(15,23,42,0.04)] dark:border-border dark:bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-foreground">{t("districtMarketPulse")}</h3>
          <p className="text-[11px] font-medium text-muted-foreground">
            {t("modalRatesAcross")} {district}
          </p>
        </div>

        {records.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground">
              {marketCount} APMC {marketCount === 1 ? "market" : "markets"}
            </span>
            {summarizeMarketSources(records).map((src) => (
              <span
                key={src.label}
                className="shrink-0 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums text-primary"
              >
                {src.label} · {src.count}
              </span>
            ))}
          </div>
        )}
      </div>

      {pricePending ? (
        <div className="mt-3 space-y-3" role="status" aria-busy="true">
          <Shimmer className="h-32 w-full rounded-xl" />
          <div className="grid grid-cols-3 gap-2">
            <Shimmer className="h-14 rounded-xl" />
            <Shimmer className="h-14 rounded-xl" />
            <Shimmer className="h-14 rounded-xl" />
          </div>
        </div>
      ) : (
        <>
          {records.length > 1 ? (
            <div className="mt-3">
              <MarketPulse records={records} unitLabel="markets" />
            </div>
          ) : records.length === 1 ? (
            <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-muted/15 p-3 text-xs text-muted-foreground">
              <p className="font-bold text-foreground">{t("singleMarketReportTitle")}</p>
              <p className="mt-1 leading-relaxed">{t("singleMarketReportBody")}</p>
            </div>
          ) : null}

          {records.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="min-w-0 rounded-xl border border-border/70 bg-card p-2 shadow-xs">
                <p className="text-[9px] font-bold uppercase leading-tight tracking-wider text-muted-foreground">
                  {t("reportingMarkets")}
                </p>
                <p className="mt-1 font-display text-sm font-black tabular-nums">{marketCount}</p>
              </div>
              <div className="min-w-0 rounded-xl border border-border/70 bg-card p-2 shadow-xs">
                <p className="text-[9px] font-bold uppercase leading-tight tracking-wider text-muted-foreground">
                  {t("districtAverage")}
                </p>
                <p className="mt-1 font-display text-sm font-black tabular-nums">{inr(avgModal)}</p>
              </div>
              <div className="min-w-0 rounded-xl border border-border/70 bg-card p-2 shadow-xs">
                <p className="text-[9px] font-bold uppercase leading-tight tracking-wider text-muted-foreground">
                  {t("priceSpread")}
                </p>
                <p className="mt-1 font-display text-sm font-black tabular-nums">{inr(spread)}</p>
              </div>
            </div>
          )}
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
      className="group relative block w-full overflow-hidden rounded-2xl border border-emerald-950/12 bg-gradient-to-b from-white via-[#f7faf8] to-[#edf4ef] p-3.5 text-left shadow-[0_12px_28px_-10px_rgba(16,56,38,0.16),0_4px_10px_-4px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.96)] transition-[transform,box-shadow,border-color] duration-150 ease-out active:translate-y-[1px] active:scale-[0.985] active:shadow-[0_4px_12px_-6px_rgba(16,56,38,0.22),inset_0_1px_2px_rgba(16,56,38,0.06)] dark:border-white/10 dark:from-card dark:via-card dark:to-emerald-950/25"
    >
      {/* Subtle top specular rim highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/20"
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
            <h3 className="font-display text-[15px] font-black leading-tight tracking-tight text-[#0f2e1f] dark:text-foreground">
              {t("askMitraTitle")}
            </h3>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#103826] px-3 py-1 text-[11px] font-bold text-white shadow-[0_6px_14px_-4px_rgba(16,56,38,0.45),inset_0_1px_0_rgba(255,255,255,0.18)] transition-transform duration-150 group-hover:translate-x-0.5">
              <span>{t("openMitraCta")}</span>
              <ArrowRight className="size-3" strokeWidth={2.5} />
            </span>
          </div>

          <p className="mt-1 text-[11.5px] font-medium leading-snug text-slate-600 dark:text-muted-foreground">
            {t("askMitraSubtitle")}
          </p>
        </div>
      </div>
    </button>
  );
});
