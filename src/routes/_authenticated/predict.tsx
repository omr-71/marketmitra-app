import { lazy, Suspense, useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Screen, TopBar } from "@/components/app-shell";
import { ChartSkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops, findCrop, getDefaultCropPrice, type Lang } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import { noRecentMarketPricesMessage } from "@/lib/market-district";
import { istToday } from "@/lib/market-freshness";
import { fetchPriceHistory } from "@/lib/market.functions";
import { marketPricesQuery } from "@/lib/market-queries";
import {
  predictPrice,
  type ForecastFactor,
  type ForecastVerdict,
} from "@/lib/predict.functions";
import { formatIstDate, inr } from "@/lib/format";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  CloudSun,
  Compass,
  Package,
  RefreshCw,
  Scale,
  TrendingUp,
} from "lucide-react";

const PriceHistoryAreaChart = lazy(
  () => import("@/components/charts/price-history-area-chart"),
);

const searchSchema = z.object({
  crop: z.string().catch("onion"),
  market: z.string().catch(""),
  state: z.string().catch(""),
  district: z.string().catch(""),
});

export const Route = createFileRoute("/_authenticated/predict")({
  validateSearch: searchSchema,
  head: () =>
    buildPageHead({
      title: "Price Forecast | MarketMitra",
      description:
        "Short-term mandi price outlook built from recent market rates, weather, and regional demand.",
      path: "/predict",
    }),
  component: PredictPage,
});

const verdictLabels: Record<ForecastVerdict, Record<Lang, string>> = {
  sell_now: {
    en: "SELL NOW",
    mr: "आताच विका",
    hi: "अभी बेचें",
  },
  hold_3_5_days: {
    en: "HOLD 3–5 DAYS",
    mr: "3–5 दिवस थांबा",
    hi: "3–5 दिन रुकें",
  },
  sell_partially: {
    en: "SELL PARTIALLY",
    mr: "अर्धा माल विका",
    hi: "आधा माल बेचें",
  },
};

const copy = {
  expectedRange: {
    en: "Expected 3–7 Day Range",
    mr: "पुढील 3–7 दिवसांचा अंदाजे भाव",
    hi: "अगले 3–7 दिनों का संभावित भाव",
  },
  currentRate: {
    en: "Current rate",
    mr: "आजचा भाव",
    hi: "आज का भाव",
  },
  whyMoving: {
    en: "Why Prices Are Moving",
    mr: "भाव का बदलत आहेत",
    hi: "भाव क्यों बदल रहे हैं",
  },
  whatToDo: {
    en: "What You Should Do",
    mr: "तुम्ही काय करावे",
    hi: "आपको क्या करना चाहिए",
  },
  trendTitle: {
    en: "21-Day Price Trend",
    mr: "21 दिवसांचा भाव कल",
    hi: "21 दिन का भाव रुझान",
  },
  checkingOutlook: {
    en: "Checking latest mandi prices, weather, and regional market updates…",
    mr: "ताजे बाजारभाव, हवामान आणि बाजारातील घडामोडी तपासत आहे…",
    hi: "ताज़ा मंडी भाव, मौसम और बाज़ार की जानकारी जाँची जा रही है…",
  },
} as const;

function FactorIcon({ category }: { category: ForecastFactor["category"] }) {
  if (category === "weather") {
    return <CloudSun className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />;
  }
  if (category === "demand") {
    return <TrendingUp className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
  return <Package className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />;
}

function PredictPage() {
  const { t, lang } = useLang();
  const {
    crop: cropId,
    market: searchMarket,
    state: searchState,
    district: searchDistrict,
  } = Route.useSearch();
  const { location } = useLocationContext();

  const effectiveDistrict = searchDistrict || location?.district || "Nashik";
  const effectiveState = searchState || location?.state || "Maharashtra";
  const effectiveMarket = searchMarket || `${effectiveDistrict} APMC`;

  const crop = findCrop(cropId) ?? crops[0]!;
  const cropDisplayName = crop.name[lang];
  const defaultPricing = getDefaultCropPrice(crop.commodity);

  useEffect(() => {
    track("prediction_viewed", {
      label: crop.commodity,
      props: {
        market: effectiveMarket,
        district: effectiveDistrict,
      },
    });
  }, [crop.commodity, effectiveMarket, effectiveDistrict]);

  const currentPriceQuery = useQuery(
    marketPricesQuery({
      commodity: crop.commodity,
      state: effectiveState,
      district: effectiveDistrict,
      market: effectiveMarket,
    }),
  );

  const historyQuery = useQuery({
    queryKey: ["history", crop.commodity, effectiveState, effectiveDistrict, effectiveMarket],
    queryFn: () =>
      fetchPriceHistory({
        data: {
          commodity: crop.commodity,
          state: effectiveState,
          district: effectiveDistrict,
          market: effectiveMarket,
        },
      }),
    staleTime: 10 * 60 * 1000,
  });

  const predictionQuery = useQuery({
    queryKey: [
      "market-outlook",
      lang,
      crop.commodity,
      effectiveState,
      effectiveDistrict,
      effectiveMarket,
    ],
    queryFn: () =>
      predictPrice({
        data: {
          commodity: crop.commodity,
          state: effectiveState,
          district: effectiveDistrict,
          market: effectiveMarket,
          lang,
          ...(location?.latitude != null && location?.longitude != null
            ? { latitude: location.latitude, longitude: location.longitude }
            : {}),
        },
      }),
    staleTime: 15 * 60 * 1000,
    retry: 1,
  });

  const points = historyQuery.data?.points ?? [];
  const latestPrice =
    currentPriceQuery.data?.records[0]?.modalPrice ??
    (predictionQuery.data?.ok ? predictionQuery.data.currentPrice : undefined) ??
    defaultPricing.modalPrice;

  // Strictly last 21 calendar days of recorded history
  const recent21DayPoints = useMemo(() => {
    const todayIso = istToday();
    const cutoff = new Date(`${todayIso}T00:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - 20);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    return points.filter((p) => p.date >= cutoffIso && p.date <= todayIso);
  }, [points]);

  const chart = useMemo(
    () =>
      recent21DayPoints.map((p) => ({
        label: formatIstDate(p.date).slice(0, 6),
        price: p.modal,
      })),
    [recent21DayPoints],
  );

  const avg21 = recent21DayPoints.length
    ? Math.round(recent21DayPoints.reduce((s, p) => s + p.modal, 0) / recent21DayPoints.length)
    : null;
  const high21 = recent21DayPoints.length
    ? Math.max(...recent21DayPoints.map((p) => p.modal))
    : null;

  const prediction = predictionQuery.data?.ok ? predictionQuery.data : null;

  const verdictStyle =
    prediction?.verdict === "hold_3_5_days"
      ? {
          badge: "bg-emerald-600 text-white",
          strip: "border-emerald-500/25 bg-emerald-500/10 dark:bg-emerald-500/15",
          icon: Clock,
        }
      : prediction?.verdict === "sell_now"
        ? {
            badge: "bg-amber-600 text-white",
            strip: "border-amber-500/25 bg-amber-500/10 dark:bg-amber-500/15",
            icon: CheckCircle2,
          }
        : {
            badge: "bg-sky-600 text-white",
            strip: "border-sky-500/25 bg-sky-500/10 dark:bg-sky-500/15",
            icon: Scale,
          };

  const VerdictIcon = verdictStyle.icon;

  return (
    <Screen>
      <div className="relative isolate min-h-full">
        {/* Ambient atmospheric glow */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute -top-24 left-1/3 size-96 rounded-full bg-emerald-500/10 blur-3xl opacity-50" />
          <div className="absolute top-12 right-1/4 size-80 rounded-full bg-primary/10 blur-3xl opacity-60" />
        </div>

        <TopBar
          title={t("pricePrediction") || "Price Forecast"}
          subtitle={`${cropDisplayName} · ${effectiveMarket}`}
          back="/markets"
          action={
            <button
              onClick={() => {
                void predictionQuery.refetch();
                void historyQuery.refetch();
                void currentPriceQuery.refetch();
              }}
              className="press grid size-9 place-items-center rounded-full bg-muted/80 backdrop-blur-md transition-all hover:bg-muted"
              aria-label={t("retry")}
            >
              <RefreshCw
                className={`size-4 ${
                  predictionQuery.isFetching || historyQuery.isFetching ? "animate-spin" : ""
                }`}
              />
            </button>
          }
        />

        <div className="relative mx-auto max-w-3xl px-0 pt-3 lg:pt-5 pb-12 space-y-4">
          {/* =====================================================
              1. CLEAR DECISION CARD
          ===================================================== */}
          {predictionQuery.isPending && !prediction ? (
            <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-card sm:p-6 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-card/80">
              <div className="animate-pulse space-y-3">
                <div className="h-7 w-36 rounded-full bg-muted/70" />
                <div className="h-10 w-64 rounded-xl bg-muted/70" />
                <div className="h-4 w-full rounded-lg bg-muted/50" />
              </div>
              <p className="mt-4 font-sans text-xs font-medium text-muted-foreground">
                {copy.checkingOutlook[lang]}
              </p>
            </section>
          ) : prediction ? (
            <>
              <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xs dark:border-white/10 dark:bg-card md:bg-white/80 md:backdrop-blur-xl dark:md:bg-card/80">
                <div className={`border-b px-5 py-4 sm:px-6 ${verdictStyle.strip}`}>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-sans text-xs font-semibold tracking-wide ${verdictStyle.badge}`}
                  >
                    <VerdictIcon className="size-3.5" />
                    {verdictLabels[prediction.verdict][lang]}
                  </span>

                  <p className="mt-3 font-sans text-xs font-medium text-muted-foreground">
                    {copy.expectedRange[lang]}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-display text-3xl font-black tracking-tight text-foreground tabular-nums sm:text-4xl">
                      {inr(prediction.rangeLow)} – {inr(prediction.rangeHigh)}
                    </span>
                    <span className="font-sans text-sm font-medium text-muted-foreground">
                      / {crop.unit}
                    </span>
                  </div>

                  <p className="mt-1.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                    {copy.currentRate[lang]}:{" "}
                    <strong className="font-semibold text-foreground">{inr(latestPrice)}</strong> /{" "}
                    {crop.unit}
                  </p>
                </div>

                <div className="px-5 py-4 sm:px-6">
                  <p className="font-sans text-sm font-medium leading-relaxed text-foreground sm:text-[15px]">
                    {prediction.reason}
                  </p>
                </div>
              </section>

              {/* =====================================================
                  2. WHY PRICES ARE MOVING (2–3 Short Bullets)
              ===================================================== */}
              <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-card sm:p-6 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-card/80">
                <h2 className="font-display text-base font-bold text-foreground sm:text-lg">
                  {copy.whyMoving[lang]}
                </h2>

                <ul className="mt-3 divide-y divide-border/50">
                  {prediction.factors.map((factor, idx) => (
                    <li
                      key={`${factor.category}-${idx}`}
                      className="flex items-start gap-3 py-3 first:pt-1 last:pb-0"
                    >
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-xl bg-muted/60">
                        <FactorIcon category={factor.category} />
                      </span>
                      <p className="min-w-0 font-sans text-sm leading-snug text-muted-foreground">
                        <strong className="font-semibold text-foreground">{factor.label}: </strong>
                        {factor.summary}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              {/* =====================================================
                  3. WHAT YOU SHOULD DO
              ===================================================== */}
              <section className="flex items-start gap-3 rounded-3xl border border-emerald-500/25 bg-emerald-500/10 p-4 dark:bg-emerald-500/15 sm:p-5">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white">
                  <Compass className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-sans text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    {copy.whatToDo[lang]}
                  </p>
                  <p className="mt-0.5 font-sans text-sm font-medium leading-snug text-foreground">
                    {prediction.action}
                  </p>
                </div>
              </section>
            </>
          ) : null}

          {/* =====================================================
              4. 21-DAY PRICE TREND (Full-Width, Zero Backend Text)
          ===================================================== */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-card sm:p-6 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-card/80">
            <div>
              <h3 className="font-display text-base font-bold text-foreground sm:text-lg">
                {copy.trendTitle[lang]}
              </h3>
              {!historyQuery.isPending && avg21 != null && high21 != null && (
                <p className="mt-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                  Avg {inr(avg21)} · High {inr(high21)}
                </p>
              )}
            </div>

            <div className="pt-1">
              {historyQuery.isPending ? (
                <ChartSkeleton variant="area" />
              ) : chart.length < 2 ? (
                <div className="mt-3 rounded-2xl border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
                  <BarChart3 className="mx-auto mb-2 size-7 text-muted-foreground/60" />
                  <p className="font-medium text-foreground">{t("historyBuildingTitle")}</p>
                  <p className="mt-1">{noRecentMarketPricesMessage(effectiveDistrict)}</p>
                </div>
              ) : (
                <Suspense fallback={<ChartSkeleton variant="area" />}>
                  <PriceHistoryAreaChart
                    data={chart}
                    tooltipLabel={t("modalPrice")}
                    formatPrice={inr}
                  />
                </Suspense>
              )}
            </div>
          </section>

          {/* Back to compare all markets */}
          <div className="pt-1 text-center">
            <Link
              to="/markets"
              search={{ crop: crop.id, qty: 20 }}
              className="press inline-flex items-center gap-2 rounded-2xl border border-border/70 bg-white/80 dark:bg-card/80 px-5 py-2.5 font-sans text-xs font-medium text-foreground shadow-2xs backdrop-blur-xl hover:bg-muted"
            >
              <ArrowLeft className="size-3.5 text-primary" />
              <span>{t("backToMarketsCompare")}</span>
            </Link>
          </div>
        </div>
      </div>
    </Screen>
  );
}
