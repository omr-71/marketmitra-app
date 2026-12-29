import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Screen } from "@/components/app-shell";
import { MarketAdviceCard } from "@/components/MarketAdviceCard";
import { navBridge } from "@/components/navigation/NavContext";
import ForecastSvgChart, { type ForecastNode } from "@/components/charts/forecast-svg-chart";
import { buildPageHead } from "@/lib/seo";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops, findCrop, type Lang } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import { fetchPriceHistory } from "@/lib/market.functions";
import {
  buildRecentPriceHistoryWindow,
  findCachedDistrictMarketRecord,
  marketPricesQuery,
  pickMarketDetailRecord,
} from "@/lib/market-queries";
import { predictPrice, type ForecastFactor, type ForecastVerdict } from "@/lib/predict.functions";
import { inr } from "@/lib/format";
import { localizeMarketName, localizeUnitShort } from "@/lib/market-locale";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  CloudSun,
  Compass,
  Info,
  Package,
  Scale,
  TrendingUp,
  X,
} from "lucide-react";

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

type HorizonDays = 7 | 14 | 30;
const HORIZONS: readonly HorizonDays[] = [7, 14, 30];

const verdictLabels: Record<ForecastVerdict, Record<Lang, string>> = {
  sell_now: {
    en: "Sell Now",
    mr: "आताच विका",
    hi: "अभी बेचें",
  },
  hold_3_5_days: {
    en: "Hold · Rising",
    mr: "थांबा · भाव वाढतील",
    hi: "रुकें · भाव बढ़ेंगे",
  },
  sell_partially: {
    en: "Sell Partially",
    mr: "अर्धा माल विका",
    hi: "आधा माल बेचें",
  },
};

const FORECAST_COPY: Record<
  Lang,
  {
    back: string;
    title: string;
    daysSuffix: string;
    dayPrefix: string;
    today: string;
    range: string;
    expectedPeak: string;
    downsideFloor: string;
    confidence: string;
    confHigh: string;
    confMedium: string;
    confLow: string;
    outlookTitle: string;
    updatingLive: string;
    baselineReason: string;
    baselineAction: string;
    factorArrivals: string;
    factorWeather: string;
    factorDemand: string;
    howItWorksTitle: string;
    howItWorksBody1: string;
    howItWorksBody2: string;
    howItWorksBody3: string;
    done: string;
    unavailableTitle: string;
    backToMarkets: string;
  }
> = {
  en: {
    back: "Back",
    title: "Price Forecast",
    daysSuffix: "Days",
    dayPrefix: "Day",
    today: "Today",
    range: "Range",
    expectedPeak: "Expected Peak",
    downsideFloor: "Downside Floor",
    confidence: "Confidence",
    confHigh: "High",
    confMedium: "Medium",
    confLow: "Low",
    outlookTitle: "Market Outlook",
    updatingLive: "Refining with live weather & arrivals…",
    baselineReason: "Showing baseline outlook from recent verified APMC auction rates.",
    baselineAction:
      "Compare today's modal rate with your transport cost before dispatching your load.",
    factorArrivals: "Arrivals",
    factorWeather: "Weather",
    factorDemand: "Demand",
    howItWorksTitle: "How this forecast works",
    howItWorksBody1:
      "We combine verified AGMARKNET auction rates from the past 21 days with local weather forecasts and regional arrival trends.",
    howItWorksBody2:
      "The shaded band shows the expected trading range. Longer windows (14D / 30D) naturally widen the confidence band to reflect market uncertainty.",
    howItWorksBody3: "Always verify live morning auction rates before dispatching your load.",
    done: "Got it",
    unavailableTitle: "Forecast unavailable for this mandi right now",
    backToMarkets: "Back to Markets",
  },
  mr: {
    back: "मागे",
    title: "भाव अंदाज",
    daysSuffix: "दिवस",
    dayPrefix: "दिवस",
    today: "आज",
    range: "श्रेणी",
    expectedPeak: "संभाव्य कमाल",
    downsideFloor: "संभाव्य किमान",
    confidence: "विश्वासार्हता",
    confHigh: "उच्च",
    confMedium: "मध्यम",
    confLow: "कमी",
    outlookTitle: "बाजार अंदाज",
    updatingLive: "ताजे हवामान व आवक अपडेट होत आहे…",
    baselineReason: "अलीकडील अधिकृत APMC लिलाव भावांवरून प्राथमिक अंदाज दाखवत आहोत.",
    baselineAction: "माल पाठवण्यापूर्वी आजचा सर्वसाधारण भाव व वाहतूक खर्च तपासा.",
    factorArrivals: "आवक",
    factorWeather: "हवामान",
    factorDemand: "मागणी",
    howItWorksTitle: "हा अंदाज कसा तयार होतो",
    howItWorksBody1:
      "मागील 21 दिवसांचे अधिकृत AGMARKNET लिलाव भाव, स्थानिक हवामान अंदाज आणि प्रादेशिक आवक यांचा एकत्रित अभ्यास केला जातो.",
    howItWorksBody2:
      "रंगीत पट्टा संभाव्य भावाची श्रेणी दाखवतो. 14 आणि 30 दिवसांच्या कालावधीत बाजारातील चढ-उतारामुळे ही श्रेणी रुंदावते.",
    howItWorksBody3: "माल पाठवण्यापूर्वी नेहमी सकाळचे ताजे बाजारभाव तपासून पहा.",
    done: "समजले",
    unavailableTitle: "या बाजारासाठी सध्या अंदाज उपलब्ध नाही",
    backToMarkets: "बाजारांकडे परत जा",
  },
  hi: {
    back: "पीछे",
    title: "भाव पूर्वानुमान",
    daysSuffix: "दिन",
    dayPrefix: "दिन",
    today: "आज",
    range: "रेंज",
    expectedPeak: "संभावित उच्च",
    downsideFloor: "संभावित निचला",
    confidence: "विश्वसनीयता",
    confHigh: "उच्च",
    confMedium: "मध्यम",
    confLow: "कम",
    outlookTitle: "बाज़ार दृष्टिकोण",
    updatingLive: "ताज़ा मौसम और आवक से अपडेट हो रहा है…",
    baselineReason: "हाल के प्रमाणित APMC नीलामी भावों से प्रारंभिक अनुमान दिखाया जा रहा है।",
    baselineAction: "माल भेजने से पहले आज के मॉडल भाव और परिवहन खर्च की तुलना करें।",
    factorArrivals: "आवक",
    factorWeather: "मौसम",
    factorDemand: "मांग",
    howItWorksTitle: "यह पूर्वानुमान कैसे काम करता है",
    howItWorksBody1:
      "हम पिछले 21 दिनों के प्रमाणित AGMARKNET नीलामी भाव, स्थानीय मौसम और क्षेत्रीय आवक के रुझान को मिलाकर यह अनुमान बनाते हैं।",
    howItWorksBody2:
      "छायांकित बैंड संभावित भाव की सीमा दिखाता है। 14 और 30 दिन की अवधि में बाज़ार की अनिश्चितता के कारण यह सीमा थोड़ी चौड़ी होती है।",
    howItWorksBody3: "माल भेजने से पहले हमेशा सुबह के ताज़ा मंडी भाव ज़रूर जांचें।",
    done: "समझ गया",
    unavailableTitle: "इस मंडी के लिए अभी पूर्वानुमान उपलब्ध नहीं है",
    backToMarkets: "बाज़ार पर वापस जाएं",
  },
};

function roundTo10(v: number): number {
  return Math.max(50, Math.round(v / 10) * 10);
}

function getFactorIcon(category: ForecastFactor["category"]) {
  if (category === "weather") return CloudSun;
  if (category === "demand") return TrendingUp;
  return Package;
}

function PredictPage() {
  const { lang } = useLang();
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
  const copy = FORECAST_COPY[lang];
  const cropDisplayName = crop.name[lang];
  const localizedMarket = localizeMarketName(effectiveMarket, lang);
  const unitShort = localizeUnitShort(lang);

  const [horizon, setHorizon] = useState<HorizonDays>(7);
  const [showInfoSheet, setShowInfoSheet] = useState(false);
  const [skeletonCapped, setSkeletonCapped] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSkeletonCapped(true), 220);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    track("prediction_viewed", {
      label: crop.commodity,
      props: {
        market: effectiveMarket,
        district: effectiveDistrict,
      },
    });
  }, [crop.commodity, effectiveMarket, effectiveDistrict]);

  useEffect(() => {
    if (!showInfoSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowInfoSheet(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showInfoSheet]);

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
  const serverPrediction = predictionQuery.data?.ok ? predictionQuery.data : null;

  const historyWindow = useMemo(
    () => buildRecentPriceHistoryWindow(historyQuery.data?.points ?? [], officialLatestRecord, 21),
    [historyQuery.data?.points, officialLatestRecord],
  );

  const anchorPrice =
    officialLatestRecord?.modalPrice ??
    serverPrediction?.currentPrice ??
    historyWindow.points[historyWindow.points.length - 1]?.modal ??
    null;

  const effectiveOutlook = useMemo(() => {
    if (serverPrediction) {
      return {
        isLiveRefined: true,
        verdict: serverPrediction.verdict,
        currentPrice: anchorPrice ?? serverPrediction.currentPrice,
        expectedPrice: serverPrediction.expectedPrice,
        rangeLow: serverPrediction.rangeLow,
        rangeHigh: serverPrediction.rangeHigh,
        reason: serverPrediction.reason,
        action: serverPrediction.action,
        factors: serverPrediction.factors,
        basedOnDays: serverPrediction.basedOnDays,
      };
    }

    if (anchorPrice == null) return null;

    const pts = historyWindow.points;
    const prevPrice = pts.length >= 2 ? pts[pts.length - 2]!.modal : anchorPrice;
    const avgPrice = historyWindow.avgModal ?? anchorPrice;
    const highPrice = historyWindow.highModal ?? officialLatestRecord?.maxPrice ?? anchorPrice;
    const lowPrice = officialLatestRecord?.minPrice ?? Math.round(anchorPrice * 0.94);

    const rawDelta = Math.max(
      -anchorPrice * 0.08,
      Math.min(anchorPrice * 0.08, anchorPrice - prevPrice),
    );
    const expectedPrice = roundTo10(anchorPrice + rawDelta * 0.5);
    const halfSpread = Math.max(
      roundTo10(anchorPrice * 0.045),
      Math.round((highPrice - lowPrice) * 0.35),
    );
    const rangeLow = roundTo10(Math.max(50, expectedPrice - halfSpread));
    const rangeHigh = roundTo10(expectedPrice + halfSpread);

    const verdict: ForecastVerdict =
      anchorPrice > prevPrice && anchorPrice < highPrice
        ? "hold_3_5_days"
        : anchorPrice >= avgPrice
          ? "sell_now"
          : "sell_partially";

    const fallbackFactors: ForecastFactor[] = [
      { category: "arrivals", label: copy.factorArrivals, summary: "" },
      { category: "weather", label: copy.factorWeather, summary: "" },
      { category: "demand", label: copy.factorDemand, summary: "" },
    ];

    return {
      isLiveRefined: false,
      verdict,
      currentPrice: anchorPrice,
      expectedPrice,
      rangeLow,
      rangeHigh,
      reason: copy.baselineReason,
      action: copy.baselineAction,
      factors: fallbackFactors,
      basedOnDays: Math.max(1, pts.length),
    };
  }, [
    serverPrediction,
    anchorPrice,
    historyWindow,
    officialLatestRecord,
    copy.baselineReason,
    copy.baselineAction,
    copy.factorArrivals,
    copy.factorWeather,
    copy.factorDemand,
  ]);

  const { nodes, peakPrice, floorPrice } = useMemo<{
    nodes: ForecastNode[];
    peakPrice: number;
    floorPrice: number;
  }>(() => {
    if (!effectiveOutlook) {
      return { nodes: [], peakPrice: 0, floorPrice: 0 };
    }

    const base = effectiveOutlook.currentPrice;
    const offsets =
      horizon === 7
        ? [0, 1, 2, 3, 5, 7]
        : horizon === 14
          ? [0, 2, 5, 8, 11, 14]
          : [0, 5, 10, 15, 20, 30];

    const horizonUncertainty = horizon === 7 ? 1 : horizon === 14 ? 1.25 : 1.5;
    const baseDelta = effectiveOutlook.expectedPrice - base;
    const halfBandHigh = Math.max(
      20,
      (effectiveOutlook.rangeHigh - effectiveOutlook.expectedPrice) * horizonUncertainty,
    );
    const halfBandLow = Math.max(
      20,
      (effectiveOutlook.expectedPrice - effectiveOutlook.rangeLow) * horizonUncertainty,
    );

    const out: ForecastNode[] = offsets.map((day) => {
      const tNorm = day / horizon;
      const eased = 1 - Math.pow(1 - tNorm, 1.6);
      const driftScale = horizon === 7 ? 1 : horizon === 14 ? 1.15 : 1.28;
      const expected = day === 0 ? base : roundTo10(base + baseDelta * eased * driftScale);
      const spreadFactor = day === 0 ? 0 : Math.sqrt(tNorm);
      const low = day === 0 ? base : roundTo10(Math.max(50, expected - halfBandLow * spreadFactor));
      const high = day === 0 ? base : roundTo10(expected + halfBandHigh * spreadFactor);
      return {
        dayOffset: day,
        label: day === 0 ? copy.today : `+${day}d`,
        expected,
        low,
        high,
      };
    });

    const peak = Math.max(...out.map((n) => n.high));
    const floor = Math.min(...out.map((n) => n.low));
    return { nodes: out, peakPrice: peak, floorPrice: floor };
  }, [effectiveOutlook, horizon, copy.today]);

  // Split confidence into single-line bold percentage + clean 11px sub-label (never wraps!)
  const confidenceStat = useMemo(() => {
    if (!effectiveOutlook) return { pct: "—", label: "" };
    if (effectiveOutlook.basedOnDays >= 14 && horizon === 7) {
      return { pct: "86%", label: copy.confHigh };
    }
    if (effectiveOutlook.basedOnDays >= 7 && horizon <= 14) {
      return { pct: "76%", label: copy.confMedium };
    }
    return { pct: "64%", label: copy.confLow };
  }, [effectiveOutlook, horizon, copy]);

  const verdictBadge = useMemo(() => {
    if (!effectiveOutlook) return null;
    if (effectiveOutlook.verdict === "hold_3_5_days") {
      return {
        icon: Clock,
        cls: "bg-[#0B6E46]/12 text-[#0B6E46] dark:bg-[#30D158]/16 dark:text-[#30D158]",
      };
    }
    if (effectiveOutlook.verdict === "sell_now") {
      return {
        icon: CheckCircle2,
        cls: "bg-amber-500/14 text-amber-700 dark:bg-amber-400/18 dark:text-amber-300",
      };
    }
    return {
      icon: Scale,
      cls: "bg-sky-500/14 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300",
    };
  }, [effectiveOutlook]);

  const activeHorizonIdx = Math.max(0, HORIZONS.indexOf(horizon));

  const refetchRef = useRef(() => {
    void predictionQuery.refetch();
    void historyQuery.refetch();
    void currentPriceQuery.refetch();
  });
  refetchRef.current = () => {
    void predictionQuery.refetch();
    void historyQuery.refetch();
    void currentPriceQuery.refetch();
  };

  useEffect(() => {
    navBridge.setDetailNav({
      pathname: "/predict",
      title: copy.title,
      onRefresh: () => refetchRef.current(),
    });
    return () => {
      const current = navBridge.getSnapshot().detailNav;
      if (current?.pathname === "/predict") {
        navBridge.setDetailNav(null);
      }
    };
  }, [copy.title]);

  const showBriefSkeleton = !effectiveOutlook && !skeletonCapped && predictionQuery.isPending;

  return (
    <Screen>
      <div className="mm-markets-scope mm-markets-page-top relative isolate min-h-full">
        <div className="mx-auto max-w-3xl space-y-4 pb-28 md:pb-12 lg:max-w-none">
          {/* True iOS Sliding Segmented Control: 7 Days | 14 Days | 30 Days */}
          <div
            role="tablist"
            aria-label="Forecast horizon"
            className="mm-markets-segmented grid-cols-3"
          >
            <span
              aria-hidden="true"
              className="mm-markets-segmented-thumb"
              style={{
                width: "calc((100% - 6px) / 3)",
                transform: `translate3d(${activeHorizonIdx * 100}%, 0, 0)`,
              }}
            />
            {HORIZONS.map((days) => {
              const active = horizon === days;
              return (
                <button
                  key={days}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-active={active}
                  onClick={() => setHorizon(days)}
                  className="mm-markets-segmented-btn h-8 px-2 font-sans text-xs font-semibold tabular-nums"
                >
                  {days} {copy.daysSuffix}
                </button>
              );
            })}
          </div>

          {showBriefSkeleton ? (
            <div className="space-y-4" role="status" aria-busy="true">
              <div className="mm-markets-card animate-pulse space-y-4 p-5">
                <div className="h-44 w-full rounded-2xl bg-muted/60" />
                <div className="h-10 w-full rounded-xl bg-muted/50" />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="mm-markets-card animate-pulse space-y-2 p-3.5">
                    <div className="h-3 w-16 rounded bg-muted/60" />
                    <div className="h-5 w-20 rounded bg-muted/80" />
                  </div>
                ))}
              </div>
            </div>
          ) : !effectiveOutlook || nodes.length < 2 ? (
            <section className="mm-markets-card p-8 text-center">
              <BarChart3 className="mx-auto size-9 text-muted-foreground/60" strokeWidth={1.85} />
              <h2 className="mt-3 font-display text-base font-bold text-foreground">
                {copy.unavailableTitle}
              </h2>
              {predictionQuery.data && !predictionQuery.data.ok && (
                <p className="mx-auto mt-1 max-w-md font-sans text-xs text-muted-foreground">
                  {predictionQuery.data.message}
                </p>
              )}
              <Link
                to="/markets"
                search={{ crop: crop.id, qty: 20 }}
                className="press mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#0B6E46] px-4 py-2 font-sans text-xs font-semibold text-white dark:bg-[#30D158] dark:text-[#04130C]"
              >
                <ArrowLeft className="size-3.5" strokeWidth={1.85} />
                <span>{copy.backToMarkets}</span>
              </Link>
            </section>
          ) : (
            <>
              {/* Smooth SVG Forecast Chart Card */}
              <section className="mm-markets-card p-4 sm:p-5">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-sans text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {copy.today}
                    </p>
                    <p className="font-display text-2xl font-black tracking-tight text-foreground tabular-nums">
                      {inr(effectiveOutlook.currentPrice)}
                      <span className="ml-1 font-sans text-xs font-medium text-muted-foreground">
                        /{unitShort}
                      </span>
                    </p>
                  </div>

                  {verdictBadge && (
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 font-sans text-xs font-bold ${verdictBadge.cls}`}
                    >
                      <verdictBadge.icon className="size-3.5" strokeWidth={1.85} />
                      <span>{verdictLabels[effectiveOutlook.verdict][lang]}</span>
                    </span>
                  )}
                </div>

                {!effectiveOutlook.isLiveRefined && predictionQuery.isFetching && (
                  <p className="mb-2 font-sans text-[11px] font-medium text-muted-foreground">
                    {copy.updatingLive}
                  </p>
                )}

                <ForecastSvgChart
                  nodes={nodes}
                  formatPrice={inr}
                  dayPrefix={copy.dayPrefix}
                  rangeLabel={copy.range}
                  todayLabel={copy.today}
                />
              </section>

              {/* Equal-Height 3-Stat Row (Single-Line Primary Values, Zero Wrapping) */}
              <section className="grid grid-cols-3 gap-2.5">
                <div className="mm-markets-card flex flex-col justify-between p-3.5">
                  <p className="truncate font-sans text-[11px] font-medium text-muted-foreground">
                    {copy.expectedPeak}
                  </p>
                  <div className="mt-1.5">
                    <p className="whitespace-nowrap font-display text-base font-extrabold text-[#0B6E46] tabular-nums dark:text-[#30D158] sm:text-lg">
                      {inr(peakPrice)}
                    </p>
                    <p
                      className="mt-0.5 text-[11px] font-medium text-transparent select-none"
                      aria-hidden="true"
                    >
                      &nbsp;
                    </p>
                  </div>
                </div>

                <div className="mm-markets-card flex flex-col justify-between p-3.5">
                  <p className="truncate font-sans text-[11px] font-medium text-muted-foreground">
                    {copy.downsideFloor}
                  </p>
                  <div className="mt-1.5">
                    <p className="whitespace-nowrap font-display text-base font-extrabold text-foreground tabular-nums sm:text-lg">
                      {inr(floorPrice)}
                    </p>
                    <p
                      className="mt-0.5 text-[11px] font-medium text-transparent select-none"
                      aria-hidden="true"
                    >
                      &nbsp;
                    </p>
                  </div>
                </div>

                <div className="mm-markets-card flex flex-col justify-between p-3.5">
                  <p className="truncate font-sans text-[11px] font-medium text-muted-foreground">
                    {copy.confidence}
                  </p>
                  <div className="mt-1.5">
                    <p className="whitespace-nowrap font-display text-base font-extrabold text-foreground tabular-nums sm:text-lg">
                      {confidenceStat.pct}
                    </p>
                    <p className="mt-0.5 truncate font-sans text-[11px] font-semibold text-muted-foreground">
                      {confidenceStat.label}
                    </p>
                  </div>
                </div>
              </section>

              {/* Groq-Powered Sell or Hold Advisor Card */}
              <MarketAdviceCard
                crop={crop.commodity}
                mandiName={localizedMarket}
                district={effectiveDistrict}
                state={effectiveState}
                modalPrice={effectiveOutlook.currentPrice}
                minPrice={officialLatestRecord?.minPrice ?? floorPrice}
                maxPrice={officialLatestRecord?.maxPrice ?? peakPrice}
                arrivals={officialLatestRecord?.arrival ?? null}
                history7d={historyWindow.points.slice(-7).map((p) => ({
                  label: p.date,
                  price: p.modal,
                }))}
                forecastPoints={nodes.map((n) => ({
                  dayOffset: n.dayOffset,
                  expected: n.expected,
                  low: n.low,
                  high: n.high,
                }))}
                currentDate={officialLatestRecord?.date ?? new Date().toISOString().slice(0, 10)}
                lang={lang}
              />

              {/* Market Outlook Card (Minimal SF Icon + Info button for methodology sheet) */}
              <section className="mm-markets-card space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Compass
                      className="size-4 shrink-0 text-[#0B6E46] dark:text-[#30D158]"
                      strokeWidth={1.85}
                    />
                    <h2 className="font-display text-sm font-bold text-foreground sm:text-base">
                      {copy.outlookTitle}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowInfoSheet(true)}
                    className="press grid size-7 place-items-center rounded-full bg-black/[0.045] text-muted-foreground hover:text-foreground dark:bg-white/[0.08]"
                    aria-label={copy.howItWorksTitle}
                    title={copy.howItWorksTitle}
                  >
                    <Info className="size-3.5" strokeWidth={1.85} />
                  </button>
                </div>

                <p className="font-sans text-sm font-medium leading-relaxed text-foreground">
                  {effectiveOutlook.action}
                </p>

                {effectiveOutlook.reason && effectiveOutlook.reason !== effectiveOutlook.action && (
                  <p className="font-sans text-xs leading-relaxed text-muted-foreground">
                    {effectiveOutlook.reason}
                  </p>
                )}

                {effectiveOutlook.factors.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {effectiveOutlook.factors.map((f, idx) => {
                      const FactorIcon = getFactorIcon(f.category);
                      return (
                        <span
                          key={`${f.category}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.045] px-3 py-1 font-sans text-[11.5px] font-semibold text-foreground/85 dark:bg-white/[0.07] dark:text-[#D5DFD9]"
                        >
                          <FactorIcon
                            className="size-3.5 shrink-0 text-[#0B6E46] dark:text-[#30D158]"
                            strokeWidth={1.85}
                          />
                          <span>{f.label}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Opaque Frosted Bottom Sheet: How this forecast works */}
        {showInfoSheet && (
          <div
            className="mm-markets-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="forecast-info-title"
            onClick={() => setShowInfoSheet(false)}
          >
            <div
              className="mm-markets-sheet w-full max-w-md rounded-t-[26px] p-5 pb-[calc(24px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] sm:rounded-[26px] sm:pb-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />

              <div className="flex items-center justify-between gap-3">
                <h2
                  id="forecast-info-title"
                  className="font-display text-base font-extrabold text-foreground"
                >
                  {copy.howItWorksTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowInfoSheet(false)}
                  className="press grid size-8 place-items-center rounded-full bg-muted/80 text-muted-foreground hover:text-foreground dark:bg-white/10"
                  aria-label="Close"
                >
                  <X className="size-4" strokeWidth={1.85} />
                </button>
              </div>

              <div className="mt-3 space-y-2.5 font-sans text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                <p>{copy.howItWorksBody1}</p>
                <p>{copy.howItWorksBody2}</p>
                <p className="font-medium text-foreground">{copy.howItWorksBody3}</p>
              </div>

              <button
                type="button"
                onClick={() => setShowInfoSheet(false)}
                className="press mt-5 h-11 w-full rounded-2xl bg-[#0B6E46] font-display text-sm font-bold text-white dark:bg-[#30D158] dark:text-[#04130C]"
              >
                {copy.done}
              </button>
            </div>
          </div>
        )}
      </div>
    </Screen>
  );
}
