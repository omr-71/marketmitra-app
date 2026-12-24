import { lazy, Suspense, useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Screen, TopBar } from "@/components/app-shell";
import { ChartSkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops, findCrop, type Lang } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import { noRecentMarketPricesMessage } from "@/lib/market-district";
import { fetchPriceHistory } from "@/lib/market.functions";
import {
  buildRecentPriceHistoryWindow,
  findCachedDistrictMarketRecord,
  marketPricesQuery,
  pickMarketDetailRecord,
} from "@/lib/market-queries";
import { predictPrice, type ForecastFactor, type ForecastVerdict } from "@/lib/predict.functions";
import { inr } from "@/lib/format";
import {
  formatShortChartDate,
  localizeDistrict,
  localizeMarketName,
  localizeUnit,
} from "@/lib/market-locale";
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

const PriceHistoryAreaChart = lazy(() => import("@/components/charts/price-history-area-chart"));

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
        "Short-term market price outlook built from recent market rates, weather, and regional demand.",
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
  todayLabel: {
    en: "Today",
    mr: "आज",
    hi: "आज",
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
    en: "Checking latest market prices, weather, and regional market updates…",
    mr: "ताजे बाजारभाव, हवामान आणि बाजारातील घडामोडी तपासत आहे…",
    hi: "ताज़ा बाजारभाव, मौसम और बाज़ार की जानकारी जाँची जा रही है…",
  },
} as const;

type FactorTone = {
  iconBg: string;
  tagBg: string;
  tagText: string;
};

function getFactorPresentation(
  factor: ForecastFactor,
  lang: Lang,
): { icon: typeof Package; tone: FactorTone; tag: string } {
  const lower = factor.summary.toLowerCase();

  if (factor.category === "weather") {
    const isRain = /rain|shower|पाऊस|पावसा|सरी|बारिश/.test(lower);
    const isHeat = /heat|hot|°c|तापमान/.test(lower) && !isRain;
    const tag = isRain
      ? lang === "mr"
        ? "पाऊस"
        : lang === "hi"
          ? "बारिश"
          : "Rain"
      : isHeat
        ? lang === "mr"
          ? "उष्ण"
          : lang === "hi"
            ? "गर्मी"
            : "Warm"
        : lang === "mr"
          ? "कोरडे"
          : lang === "hi"
            ? "साफ"
            : "Clear";

    return {
      icon: CloudSun,
      tag,
      tone: isRain
        ? {
            iconBg: "bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400",
            tagBg: "bg-sky-500/12 dark:bg-sky-500/20",
            tagText: "text-sky-700 dark:text-sky-300",
          }
        : isHeat
          ? {
              iconBg: "bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
              tagBg: "bg-amber-500/12 dark:bg-amber-500/20",
              tagText: "text-amber-700 dark:text-amber-300",
            }
          : {
              iconBg: "bg-sky-500/10 text-sky-600 dark:bg-sky-500/18 dark:text-sky-400",
              tagBg: "bg-muted/80 dark:bg-white/10",
              tagText: "text-muted-foreground",
            },
    };
  }

  if (factor.category === "demand") {
    const isStrong = /firm|strong|support|चांगला|आधार|मजबूत|सहारा/.test(lower);
    const isSoft = /ample|spike|check|मुबलक|मर्यादित|सीमित/.test(lower);
    const tag = isStrong
      ? lang === "mr"
        ? "मजबूत"
        : lang === "hi"
          ? "मजबूत"
          : "Firm"
      : isSoft
        ? lang === "mr"
          ? "संतुलित"
          : lang === "hi"
            ? "सामान्य"
            : "Balanced"
        : lang === "mr"
          ? "नियमित"
          : lang === "hi"
            ? "सामान्य"
            : "Steady";

    return {
      icon: TrendingUp,
      tag,
      tone: isStrong
        ? {
            iconBg:
              "bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400",
            tagBg: "bg-emerald-500/12 dark:bg-emerald-500/20",
            tagText: "text-emerald-700 dark:text-emerald-300",
          }
        : {
            iconBg:
              "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400",
            tagBg: "bg-muted/80 dark:bg-white/10",
            tagText: "text-muted-foreground",
          },
    };
  }

  // Arrivals
  const isRisingSupply = /pressure|higher fresh|वाढल्याने|दबाव|बढ़ने/.test(lower);
  const isFirm = /strength|firm|मजबूत|ऊपर/.test(lower);
  const tag = isRisingSupply
    ? lang === "mr"
      ? "वाढती"
      : lang === "hi"
        ? "अधिक"
        : "Higher"
    : isFirm
      ? lang === "mr"
        ? "मजबूत"
        : lang === "hi"
          ? "मजबूत"
          : "Firm"
      : lang === "mr"
        ? "स्थिर"
        : lang === "hi"
          ? "स्थिर"
          : "Steady";

  return {
    icon: Package,
    tag,
    tone: isRisingSupply
      ? {
          iconBg: "bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
          tagBg: "bg-amber-500/12 dark:bg-amber-500/20",
          tagText: "text-amber-700 dark:text-amber-300",
        }
      : {
          iconBg: "bg-primary/10 text-primary dark:bg-primary/20",
          tagBg: "bg-muted/80 dark:bg-white/10",
          tagText: "text-muted-foreground",
        },
  };
}

function PredictPage() {
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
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
  const localizedMarket = localizeMarketName(effectiveMarket, lang);
  const localizedDistrict = localizeDistrict(effectiveDistrict, lang);
  const unitLabel = localizeUnit(crop.unit, lang);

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

  const cachedMarketRecord = useMemo(
    () =>
      findCachedDistrictMarketRecord(queryClient, {
        commodity: crop.commodity,
        state: effectiveState,
        district: effectiveDistrict,
        market: effectiveMarket,
      }),
    [queryClient, crop.commodity, effectiveState, effectiveDistrict, effectiveMarket],
  );

  const liveMarketRecord = useMemo(
    () => pickMarketDetailRecord(currentPriceQuery.data?.records, effectiveMarket),
    [currentPriceQuery.data?.records, effectiveMarket],
  );

  const officialLatestRecord = liveMarketRecord ?? cachedMarketRecord;
  const points = historyQuery.data?.points ?? [];
  const districtPoints = historyQuery.data?.districtPoints ?? [];
  const latestPrice =
    officialLatestRecord?.modalPrice ??
    (predictionQuery.data?.ok ? predictionQuery.data.currentPrice : null);

  // Shared 21-day official history window (synced 1:1 with Market Detail bar chart)
  const mandiHistoryWindow = useMemo(
    () => buildRecentPriceHistoryWindow(points, officialLatestRecord, 21),
    [points, officialLatestRecord],
  );
  const districtHistoryWindow = useMemo(
    () => buildRecentPriceHistoryWindow(districtPoints, null, 21),
    [districtPoints],
  );

  // Transparently fall back to district trend when a single mandi has < 2 days recorded
  const usingDistrictFallback =
    mandiHistoryWindow.points.length < 2 && districtHistoryWindow.points.length >= 2;
  const historyWindow = usingDistrictFallback ? districtHistoryWindow : mandiHistoryWindow;
  const recent21DayPoints = historyWindow.points;

  const chart = useMemo(
    () =>
      recent21DayPoints.map((p) => ({
        label: formatShortChartDate(p.date, lang),
        ts: Date.parse(`${p.date}T00:00:00Z`),
        price: p.modal,
      })),
    [recent21DayPoints, lang],
  );

  const avg21 = historyWindow.avgModal;
  const high21 = historyWindow.highModal;
  const trendHeading = useMemo(() => {
    if (usingDistrictFallback) {
      return lang === "mr"
        ? `${localizedDistrict} जिल्हा कल (${historyWindow.spanDays} दिवस)`
        : lang === "hi"
          ? `${localizedDistrict} ज़िला रुझान (${historyWindow.spanDays} दिन)`
          : `${localizedDistrict} district trend (${historyWindow.spanDays} days)`;
    }
    if (recent21DayPoints.length < 2) return copy.trendTitle[lang];
    const span = historyWindow.spanDays;
    const count = recent21DayPoints.length;
    if (span >= 19) return copy.trendTitle[lang];
    if (lang === "mr") return `${span} दिवसांचा भाव कल (${count} नोंदी)`;
    if (lang === "hi") return `${span} दिन का भाव रुझान (${count} रिकॉर्ड)`;
    return `${span}-day price trend (${count} reports)`;
  }, [
    usingDistrictFallback,
    localizedDistrict,
    recent21DayPoints.length,
    historyWindow.spanDays,
    lang,
  ]);

  const prediction = predictionQuery.data?.ok ? predictionQuery.data : null;

  const verdictStyle =
    prediction?.verdict === "hold_3_5_days"
      ? {
          badge: "bg-emerald-600 text-white shadow-xs shadow-emerald-600/20",
          surface:
            "bg-gradient-to-b from-emerald-500/[0.08] to-transparent dark:from-emerald-500/[0.14] dark:to-transparent",
          barFill: "from-emerald-500/70 to-emerald-500",
          marker: "bg-emerald-600 ring-emerald-500/25",
          icon: Clock,
        }
      : prediction?.verdict === "sell_now"
        ? {
            badge: "bg-amber-600 text-white shadow-xs shadow-amber-600/20",
            surface:
              "bg-gradient-to-b from-amber-500/[0.08] to-transparent dark:from-amber-500/[0.14] dark:to-transparent",
            barFill: "from-amber-500/70 to-amber-500",
            marker: "bg-amber-600 ring-amber-500/25",
            icon: CheckCircle2,
          }
        : {
            badge: "bg-sky-600 text-white shadow-xs shadow-sky-600/20",
            surface:
              "bg-gradient-to-b from-sky-500/[0.08] to-transparent dark:from-sky-500/[0.14] dark:to-transparent",
            barFill: "from-sky-500/70 to-sky-500",
            marker: "bg-sky-600 ring-sky-500/25",
            icon: Scale,
          };

  const VerdictIcon = verdictStyle.icon;

  // Position of Today's price marker along the projected Min–Max range bar
  const rangeBar = useMemo(() => {
    if (!prediction) return null;
    const anchorPrice = latestPrice ?? prediction.currentPrice;
    const minVal = Math.min(prediction.rangeLow, anchorPrice);
    const maxVal = Math.max(prediction.rangeHigh, anchorPrice);
    const span = Math.max(maxVal - minVal, 1);
    const pct = Math.min(95, Math.max(5, ((anchorPrice - minVal) / span) * 100));
    return {
      low: prediction.rangeLow,
      high: prediction.rangeHigh,
      pct,
    };
  }, [prediction, latestPrice]);

  return (
    <Screen>
      <div className="relative isolate min-h-full">
        {/* Subtle ambient atmospheric glow */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute -top-24 left-1/3 size-96 rounded-full bg-emerald-500/10 blur-3xl opacity-50" />
          <div className="absolute top-12 right-1/4 size-80 rounded-full bg-primary/10 blur-3xl opacity-55" />
        </div>

        <TopBar
          title={t("pricePrediction")}
          subtitle={`${cropDisplayName} · ${localizedMarket}`}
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

        <div className="relative mx-auto max-w-4xl px-0 pt-3 lg:pt-5 pb-28 md:pb-12 space-y-5">
          {/* =====================================================
              1. ELEVATED HERO VERDICT CARD WITH VISUAL PRICE RANGE BAR
          ===================================================== */}
          {predictionQuery.isPending && !prediction ? (
            <>
              <section
                className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6 md:bg-white/85 md:backdrop-blur-xl dark:md:bg-[#141A17]"
                role="status"
                aria-busy="true"
              >
                <div className="animate-pulse space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-7 w-32 rounded-full bg-muted/70" />
                    <div className="h-6 w-28 rounded-full bg-muted/60" />
                  </div>
                  <div className="space-y-2 pt-1">
                    <div className="h-3.5 w-36 rounded-md bg-muted/60" />
                    <div className="h-10 w-60 rounded-xl bg-muted/70" />
                  </div>
                  <div className="space-y-2 pt-2">
                    <div className="h-2.5 w-full rounded-full bg-muted/60" />
                    <div className="flex justify-between">
                      <div className="h-3.5 w-20 rounded-md bg-muted/55" />
                      <div className="h-3.5 w-20 rounded-md bg-muted/55" />
                    </div>
                  </div>
                  <div className="border-t border-border/40 pt-4">
                    <div className="h-4 w-5/6 rounded-lg bg-muted/55" />
                  </div>
                </div>
                <p className="mt-3 font-sans text-xs font-medium text-muted-foreground">
                  {copy.checkingOutlook[lang]}
                </p>
              </section>

              {/* Reserved Why Moving + Action skeletons matching resolved heights to prevent layout shift */}
              <div className="space-y-3" aria-hidden="true">
                <div className="h-5 w-44 rounded-lg bg-muted/60" />
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#141A17]"
                    >
                      <div className="animate-pulse space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="h-8 w-32 rounded-xl bg-muted/65" />
                          <div className="h-5 w-16 rounded-full bg-muted/55" />
                        </div>
                        <div className="h-3.5 w-full rounded-md bg-muted/50" />
                        <div className="h-3.5 w-3/4 rounded-md bg-muted/45" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="rounded-3xl border border-emerald-500/20 bg-white p-5 dark:border-[#22C55E]/20 dark:bg-[#141A17] sm:p-6"
                aria-hidden="true"
              >
                <div className="flex items-start gap-3.5 animate-pulse">
                  <div className="size-10 shrink-0 rounded-2xl bg-muted/70" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-28 rounded-md bg-muted/60" />
                    <div className="h-4 w-5/6 rounded-md bg-muted/55" />
                  </div>
                </div>
              </div>
            </>
          ) : prediction ? (
            <>
              <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:bg-white/85 md:backdrop-blur-xl dark:md:bg-[#141A17]">
                {/* Subtle top specular reflection */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/15" />

                {/* Upper Tone: Verdict Pill, Range Headline, Visual Price Range Bar */}
                <div className={`px-5 pt-5 pb-5 sm:px-6 sm:pt-6 ${verdictStyle.surface}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 font-sans text-xs font-semibold tracking-wide ${verdictStyle.badge}`}
                    >
                      <VerdictIcon className="size-3.5" />
                      {verdictLabels[prediction.verdict][lang]}
                    </span>

                    <span className="inline-flex items-center rounded-full border border-border/60 bg-background/70 px-2.5 py-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums dark:border-white/10 dark:bg-[#1C2420]">
                      {copy.todayLabel[lang]}:{" "}
                      <strong className="ml-1 font-semibold text-foreground dark:text-[#34D399]">
                        {inr(latestPrice ?? prediction.currentPrice)}
                      </strong>
                    </span>
                  </div>

                  <p className="mt-4 font-sans text-xs font-medium text-muted-foreground">
                    {copy.expectedRange[lang]}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-display text-3xl font-black tracking-tight text-foreground dark:text-[#34D399] tabular-nums sm:text-4xl">
                      {inr(prediction.rangeLow)} – {inr(prediction.rangeHigh)}
                    </span>
                    <span className="font-sans text-sm font-medium text-muted-foreground">
                      / {unitLabel}
                    </span>
                  </div>

                  {/* Sleek Horizontal Price Range Bar with Today Marker Dot */}
                  {rangeBar && (
                    <div className="mt-5">
                      <div className="relative h-2 w-full rounded-full bg-muted/90 dark:bg-[#1C2420]">
                        <div
                          className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${verdictStyle.barFill}`}
                          style={{ width: `${rangeBar.pct}%` }}
                        />
                        <span
                          className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-4 shadow-sm dark:border-[#141A17] ${verdictStyle.marker}`}
                          style={{ left: `${rangeBar.pct}%` }}
                          role="img"
                          aria-label={`${copy.todayLabel[lang]}: ${inr(latestPrice ?? prediction.currentPrice)}`}
                        />
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                        <span>
                          {t("minPrice")}{" "}
                          <strong className="font-semibold text-foreground">
                            {inr(rangeBar.low)}
                          </strong>
                        </span>
                        <span>
                          {t("maxPrice")}{" "}
                          <strong className="font-semibold text-foreground">
                            {inr(rangeBar.high)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Lower Tone: Concise 1-Sentence Reason */}
                <div className="border-t border-border/50 bg-slate-50/60 px-5 py-4 dark:border-white/[0.08] dark:bg-[#111714] sm:px-6">
                  <p className="font-sans text-sm font-medium leading-relaxed text-foreground sm:text-[15px]">
                    {prediction.reason}
                  </p>
                </div>
              </section>

              {/* =====================================================
                  2. WHY PRICES ARE MOVING (3 Distinct Elevated Cards)
              ===================================================== */}
              <section aria-labelledby="why-moving-heading">
                <h2
                  id="why-moving-heading"
                  className="mb-3 px-0.5 font-display text-base font-bold tracking-tight text-foreground sm:text-lg"
                >
                  {copy.whyMoving[lang]}
                </h2>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                  {prediction.factors.map((factor, idx) => {
                    const { icon: Icon, tone, tag } = getFactorPresentation(factor, lang);
                    return (
                      <article
                        key={`${factor.category}-${idx}`}
                        className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_20px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:bg-white/85 md:backdrop-blur-xl dark:md:bg-[#141A17]"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone.iconBg}`}
                            >
                              <Icon className="size-4.5" />
                            </span>
                            <h3 className="truncate font-display text-sm font-bold text-foreground">
                              {factor.label}
                            </h3>
                          </div>

                          <span
                            className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-sans text-[11px] font-medium ${tone.tagBg} ${tone.tagText}`}
                          >
                            {tag}
                          </span>
                        </div>

                        <p className="mt-2.5 font-sans text-[13px] leading-relaxed text-muted-foreground">
                          {factor.summary}
                        </p>
                      </article>
                    );
                  })}
                </div>
              </section>

              {/* =====================================================
                  3. POLISHED "WHAT YOU SHOULD DO" ACTION CARD
              ===================================================== */}
              <section className="flex items-start gap-3.5 rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.09] via-white to-white p-5 shadow-[0_8px_24px_rgba(16,185,129,0.08)] dark:border-[#22C55E]/30 dark:from-[#10261B] dark:via-[#141A17] dark:to-[#141A17] dark:shadow-none sm:p-6">
                <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-xs shadow-emerald-600/25 dark:shadow-none">
                  <Compass className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-sans text-xs font-semibold tracking-wide text-emerald-800 dark:text-[#34D399]">
                    {copy.whatToDo[lang]}
                  </p>
                  <p className="mt-1 font-sans text-sm font-medium leading-relaxed text-foreground sm:text-[15px]">
                    {prediction.action}
                  </p>
                </div>
              </section>
            </>
          ) : null}

          {/* =====================================================
              4. FULL-WIDTH 21-DAY PRICE TREND CARD
          ===================================================== */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6 md:bg-white/85 md:backdrop-blur-xl dark:md:bg-[#141A17]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {trendHeading}
                </h3>
                {usingDistrictFallback && (
                  <p className="mt-0.5 font-sans text-[11.5px] font-medium text-emerald-700 dark:text-[#34D399]">
                    {lang === "mr"
                      ? `${localizedDistrict} जिल्हा कल दाखवत आहे — ${localizedMarket} साठी ${mandiHistoryWindow.points.length} दिवसाची नोंद आहे`
                      : lang === "hi"
                        ? `${localizedDistrict} ज़िला रुझान दिखाया जा रहा है — ${localizedMarket} के लिए ${mandiHistoryWindow.points.length} दिन का रिकॉर्ड है`
                        : `Showing ${localizedDistrict} district trend — ${mandiHistoryWindow.points.length} day${mandiHistoryWindow.points.length === 1 ? "" : "s"} recorded for ${localizedMarket}`}
                  </p>
                )}
              </div>
              {!historyQuery.isPending && avg21 != null && high21 != null && (
                <p className="font-sans text-xs font-medium text-muted-foreground tabular-nums">
                  {t("avgShort")} {inr(avg21)} · {t("highShort")} {inr(high21)}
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
                  <p className="mt-1">
                    {latestPrice != null
                      ? lang === "mr"
                        ? `${localizedMarket} साठी ${Math.max(1, mandiHistoryWindow.points.length)} दिवसाची नोंद आहे (${inr(latestPrice)}/क्विंटल). पुढील लिलावानंतर आलेख दिसेल.`
                        : lang === "hi"
                          ? `${localizedMarket} के लिए ${Math.max(1, mandiHistoryWindow.points.length)} दिन का रिकॉर्ड है (${inr(latestPrice)}/क्विंटल)। अगली नीलामी के बाद ग्राफ़ दिखेगा।`
                          : `${Math.max(1, mandiHistoryWindow.points.length)} day recorded for ${localizedMarket} (${inr(latestPrice)}/quintal). Multi-day trend builds as more auctions report.`
                      : noRecentMarketPricesMessage(localizedDistrict, lang)}
                  </p>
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
              className="press inline-flex items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-5 py-2.5 font-sans text-xs font-medium text-foreground shadow-2xs backdrop-blur-xl transition-colors hover:bg-muted dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:shadow-none"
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
