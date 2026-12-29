import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { buildPageHead, canonicalUrl, SITE_URL } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Screen } from "@/components/app-shell";
import { MarketAdviceCard } from "@/components/MarketAdviceCard";
import { navBridge } from "@/components/navigation/NavContext";
import { UnavailableState } from "@/components/market-meta";
import { ChartSkeleton, Shimmer } from "@/components/skeletons";
import { useLang } from "@/lib/i18n";
import { crops, findCrop, type Lang } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import { recordMitraActivity } from "@/lib/mitraActivity";
import { noRecentMarketPricesMessage } from "@/lib/market-district";
import { locateMarket, locateMarketSync } from "@/lib/market-geo";
import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  DEFAULT_PETROL_PRICE_PER_LITRE,
  calculateMarketNet,
  normalizeRouteDistanceKm,
} from "@/lib/market-math";
import { fetchPriceHistory } from "@/lib/market.functions";
import {
  buildRecentPriceHistoryWindow,
  clientMarketKey,
  findCachedDistrictMarketRecord,
  latestRollingPerMarket,
  marketPricesQuery,
  pickMarketDetailRecord,
  readCachedFuelRates,
  readCachedRoadRoute,
  scopedMarketPricesQuery,
  writeCachedFuelRates,
  writeCachedRoadRoutes,
} from "@/lib/market-queries";
import {
  getTransportVehicle,
  roadDistanceKm,
  type Coords,
  type VehicleTypeId,
} from "@/lib/transport";
import { getLiveFuelRates, getRoadRoutes } from "@/lib/transport.functions";
import { inr } from "@/lib/format";
import {
  formatShortChartDate,
  localizeDistrict,
  localizeMarketName,
  localizeState,
  localizeUnit,
  localizeUnitShort,
  localizeVariety,
} from "@/lib/market-locale";
import { ArrowRight, BarChart3, Check, TrendingUp, X } from "lucide-react";

const QTY_PRESETS = [5, 10, 20, 50, 100] as const;

function recommendVehicleForQuintals(quintals: number): VehicleTypeId {
  const safeQty = Math.max(1, Number.isFinite(quintals) ? quintals : 20);
  if (safeQty <= 12) return "pickup";
  if (safeQty <= 35) return "tractor";
  return "truck";
}

const DETAIL_COPY: Record<
  Lang,
  {
    back: string;
    goodTimeToSell: string;
    holdRising: string;
    arrivals: string;
    netCashCalculator: string;
    quantity: string;
    grossRevenue: string;
    transportCost: string;
    hamaliWeighing: string;
    netCashInHand: string;
    editFee: string;
    editFeeTitle: string;
    done: string;
    historyTitle: string;
    forecastCta: string;
    copiedToast: string;
  }
> = {
  en: {
    back: "Back",
    goodTimeToSell: "Good Time to Sell",
    holdRising: "Hold · Rising",
    arrivals: "Arrivals",
    netCashCalculator: "Net Cash Calculator",
    quantity: "Quantity",
    grossRevenue: "Gross Revenue",
    transportCost: "Transport",
    hamaliWeighing: "Mandi Hamali / Weighing",
    netCashInHand: "Net Cash in Hand",
    editFee: "Edit Fee",
    editFeeTitle: "Edit Transport & Mandi Fee",
    done: "Done",
    historyTitle: "7-Day Price History",
    forecastCta: "View 7D / 14D / 30D Price Forecast",
    copiedToast: "Summary copied · Opening WhatsApp",
  },
  mr: {
    back: "मागे",
    goodTimeToSell: "विक्रीसाठी योग्य वेळ",
    holdRising: "थांबा · भाव वाढत आहेत",
    arrivals: "आवक",
    netCashCalculator: "निव्वळ रोख कॅल्क्युलेटर",
    quantity: "प्रमाण",
    grossRevenue: "एकूण रक्कम",
    transportCost: "वाहतूक",
    hamaliWeighing: "बाजार हमाली / तोलाई",
    netCashInHand: "हातात निव्वळ रोख",
    editFee: "फी बदला",
    editFeeTitle: "वाहतूक व बाजार फी बदला",
    done: "पूर्ण झाले",
    historyTitle: "7 दिवसांचा भाव इतिहास",
    forecastCta: "7D / 14D / 30D भाव अंदाज पहा",
    copiedToast: "रिपोर्ट कॉपी झाला · WhatsApp उघडत आहे",
  },
  hi: {
    back: "पीछे",
    goodTimeToSell: "बेचने का अच्छा समय",
    holdRising: "रुकें · भाव बढ़ रहे हैं",
    arrivals: "आवक",
    netCashCalculator: "शुद्ध नकद कैलकुलेटर",
    quantity: "मात्रा",
    grossRevenue: "कुल बिक्री",
    transportCost: "परिवहन",
    hamaliWeighing: "मंडी हमाली / तुलाई",
    netCashInHand: "हाथ में शुद्ध नकद",
    editFee: "शुल्क बदलें",
    editFeeTitle: "परिवहन और मंडी शुल्क बदलें",
    done: "हो गया",
    historyTitle: "7 दिन का भाव इतिहास",
    forecastCta: "7D / 14D / 30D भाव पूर्वानुमान देखें",
    copiedToast: "रिपोर्ट कॉपी हुई · WhatsApp खुल रहा है",
  },
};

const MarketHistoryBarChart = lazy(() => import("@/components/charts/market-history-bar-chart"));

const searchSchema = z.object({
  crop: z.string().catch("onion"),
  state: z.string().catch("Maharashtra"),
  district: z.string().catch(""),
  variety: z.string().optional().catch(undefined),
  qty: z.coerce.number().min(1).max(500).optional().catch(undefined),
  commission: z.coerce.number().min(0).max(10).optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/market/$marketId")({
  validateSearch: searchSchema,
  head: ({ params }) =>
    buildPageHead({
      title: `${params.marketId} Market Prices | MarketMitra`,
      description: `Recorded price range, price history, and net returns for the ${params.marketId} APMC market.`,
      path: `/market/${params.marketId}`,
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Dataset",
            name: `${params.marketId} APMC market price records`,
            description: `Daily minimum, maximum and modal price records reported by the ${params.marketId} APMC market.`,
            url: canonicalUrl(`/market/${params.marketId}`),
            license: "https://data.gov.in/government-open-data-license-india",
            isAccessibleForFree: true,
            creator: {
              "@type": "GovernmentOrganization",
              name: "Directorate of Marketing & Inspection (Agmarknet)",
            },
            publisher: { "@id": `${SITE_URL}/#organization` },
            spatialCoverage: { "@type": "Place", name: `${params.marketId}, India` },
          }),
        },
      ],
    }),
  component: MarketDetailPage,
});

function formatSignedInr(diff: number): string {
  if (diff > 0) return `+${inr(diff)}`;
  if (diff < 0) return `-${inr(Math.abs(diff))}`;
  return inr(0);
}

/**
 * Isolated 60fps Net Cash Calculator.
 * Keeps local `qty` state + native `<input type="range">` with zero CSS transitions
 * so dragging NEVER re-renders the Hero card, 7-day bar chart, or router.
 */
const MarketNetCalculator = memo(function MarketNetCalculator({
  initialQty,
  modalPrice,
  roadKm,
  durationMin,
  isExactRoute,
  transportPending,
  dieselPrice,
  petrolPrice,
  customFuelPrice,
  customMileage,
  commission,
  unitLabel,
  unitShort,
  copy,
  localComparisonHint,
  onOpenEditFee,
  onCommitQty,
}: {
  initialQty: number;
  modalPrice: number;
  roadKm: number | null;
  durationMin: number | null;
  isExactRoute: boolean;
  transportPending: boolean;
  dieselPrice: number;
  petrolPrice: number;
  customFuelPrice: number | null;
  customMileage: number | null;
  commission: number;
  unitLabel: string;
  unitShort: string;
  copy: (typeof DETAIL_COPY)[Lang];
  localComparisonHint: string | null;
  onOpenEditFee: () => void;
  onCommitQty: (finalQty: number) => void;
}) {
  const [qty, setQty] = useState(initialQty);
  const [isGliding, setIsGliding] = useState(false);
  const glideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setQty(initialQty);
  }, [initialQty]);

  useEffect(() => {
    return () => {
      if (glideTimerRef.current) window.clearTimeout(glideTimerRef.current);
    };
  }, []);

  const triggerPresetGlide = (preset: number) => {
    if (glideTimerRef.current) window.clearTimeout(glideTimerRef.current);
    setIsGliding(true);
    setQty(preset);
    onCommitQty(preset);
    glideTimerRef.current = window.setTimeout(() => setIsGliding(false), 240);
  };

  const stopGlideForDrag = () => {
    if (glideTimerRef.current) window.clearTimeout(glideTimerRef.current);
    if (isGliding) setIsGliding(false);
  };

  const vehicleId = recommendVehicleForQuintals(qty);
  const activeVehicle = getTransportVehicle(vehicleId);
  const baseFuel = activeVehicle.fuelType === "petrol" ? petrolPrice : dieselPrice;
  const effectiveFuelPrice = customFuelPrice ?? baseFuel;
  const effectiveMileage = customMileage ?? activeVehicle.defaultMileageKmL;

  const netResult = useMemo(
    () =>
      calculateMarketNet({
        modalPrice,
        quintals: qty,
        distanceKm: roadKm,
        vehicleId,
        fuelPricePerLitre: effectiveFuelPrice,
        mileageKmPerLitre: effectiveMileage,
        feePercent: commission,
        durationMin,
        isExactRoute,
      }),
    [
      modalPrice,
      qty,
      roadKm,
      vehicleId,
      effectiveFuelPrice,
      effectiveMileage,
      commission,
      durationMin,
      isExactRoute,
    ],
  );

  const ratio = (Math.max(1, Math.min(100, qty)) - 1) / 99;

  return (
    <section className="mm-markets-card space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="whitespace-nowrap font-display text-base font-bold text-foreground">
          {copy.netCashCalculator}
        </h2>

        <button
          type="button"
          onClick={onOpenEditFee}
          className="press whitespace-nowrap rounded-full bg-black/[0.05] px-3 py-1 font-sans text-xs font-semibold text-[#0B6E46] transition-colors hover:bg-black/[0.08] dark:bg-white/[0.08] dark:text-[#30D158]"
        >
          {copy.editFee}
        </button>
      </div>

      {/* Quantity Row + Native 60fps iOS Slider (glides on preset tap, instant on finger drag) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-sans text-xs font-semibold text-muted-foreground">
            {copy.quantity}
          </span>
          <span className="rounded-full bg-[#0B6E46]/12 px-2.5 py-0.5 font-sans text-xs font-bold text-[#0B6E46] tabular-nums dark:bg-[#30D158]/16 dark:text-[#30D158]">
            {qty} {unitShort}
          </span>
        </div>

        <div className="mm-markets-slider-wrap" data-glide={isGliding}>
          <div className="mm-markets-slider-track" aria-hidden="true">
            <div className="mm-markets-slider-fill" style={{ transform: `scaleX(${ratio})` }} />
          </div>
          <input
            type="range"
            min={1}
            max={100}
            step={1}
            value={qty}
            aria-label={copy.quantity}
            data-no-tab-swipe
            onPointerDown={stopGlideForDrag}
            onTouchStart={stopGlideForDrag}
            onInput={(e) => setQty(Number((e.target as HTMLInputElement).value))}
            onChange={(e) => setQty(Number(e.target.value))}
            onPointerUp={() => onCommitQty(qty)}
            onTouchEnd={() => onCommitQty(qty)}
            onBlur={() => onCommitQty(qty)}
            className="mm-markets-range"
          />
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {QTY_PRESETS.map((preset) => {
            const active = qty === preset;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => triggerPresetGlide(preset)}
                className={`press h-8 rounded-full font-sans text-[11.5px] font-semibold tabular-nums transition-colors ${
                  active
                    ? "bg-[#0B6E46] text-white dark:bg-[#30D158] dark:text-[#04130C]"
                    : "bg-black/[0.05] text-foreground/80 hover:bg-black/[0.08] dark:bg-white/[0.07] dark:text-[#D5DFD9]"
                }`}
              >
                {preset}
                {unitShort}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hairline Divider + Clean 3-Row Ledger */}
      <dl className="divide-y divide-border/50 border-t border-border/50 text-sm">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="min-w-0 font-sans text-xs font-medium text-muted-foreground sm:text-sm">
            {copy.grossRevenue}{" "}
            <span className="tabular-nums opacity-80">
              ({qty} {unitShort} × {inr(modalPrice)})
            </span>
          </dt>
          <dd className="shrink-0 font-display font-bold text-foreground tabular-nums">
            {inr(netResult.grossValue)}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="min-w-0 font-sans text-xs font-medium text-muted-foreground sm:text-sm">
            {copy.transportCost}
            {netResult.transport ? (
              <span className="ml-1 tabular-nums opacity-80">
                ({netResult.transport.isExactRoute ? "" : "~"}
                {netResult.transport.distanceKm} km)
              </span>
            ) : null}
          </dt>
          <dd className="shrink-0 font-display font-bold text-muted-foreground tabular-nums">
            {transportPending ? (
              <span
                className="inline-block h-4 w-14 animate-pulse rounded bg-muted"
                aria-hidden="true"
              />
            ) : netResult.transport ? (
              `−${inr(netResult.transportCost)}`
            ) : (
              "—"
            )}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="min-w-0 font-sans text-xs font-medium text-muted-foreground sm:text-sm">
            {copy.hamaliWeighing} <span className="tabular-nums opacity-80">({commission}%)</span>
          </dt>
          <dd className="shrink-0 font-display font-bold text-muted-foreground tabular-nums">
            −{inr(netResult.marketFee)}
          </dd>
        </div>
      </dl>

      {/* Unmistakable High-Contrast Emerald Net Cash in Hand Box */}
      <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#0B6E46] px-4 py-4 text-white shadow-xs dark:bg-[#30D158] dark:text-[#04130C]">
        <div className="min-w-0">
          <p className="font-sans text-xs font-semibold opacity-90">{copy.netCashInHand}</p>
          <p className="mt-0.5 font-sans text-xs font-medium opacity-80 tabular-nums">
            {inr(netResult.netPerQuintal)} / {unitLabel}
          </p>
        </div>

        {transportPending ? (
          <Shimmer className="h-9 w-28 shrink-0 rounded-xl opacity-30" />
        ) : (
          <p className="shrink-0 font-display text-[28px] font-extrabold leading-none tracking-tight tabular-nums">
            {inr(netResult.netInHand)}
          </p>
        )}
      </div>

      {/* Clean 1-line comparison note */}
      {localComparisonHint && (
        <p className="flex items-center gap-1.5 font-sans text-xs font-medium text-muted-foreground">
          <TrendingUp
            className="size-3.5 shrink-0 text-[#0B6E46] dark:text-[#30D158]"
            strokeWidth={1.85}
          />
          <span className="truncate">{localComparisonHint}</span>
        </p>
      )}
    </section>
  );
});

function MarketDetailPage() {
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { marketId } = Route.useParams();
  const {
    crop: cropId,
    state: searchState,
    district: searchDistrict,
    variety: searchVariety,
    qty: searchQty,
    commission: searchCommission,
  } = Route.useSearch();
  const { location } = useLocationContext();

  const effectiveDistrict = searchDistrict || location?.district || "Nashik";
  const effectiveState = searchState || location?.state || "Maharashtra";

  const crop = findCrop(cropId) ?? crops[0]!;
  const copy = DETAIL_COPY[lang];
  const cropDisplayName = crop.name[lang];
  const localizedMarket = localizeMarketName(marketId, lang);
  const localizedDistrict = localizeDistrict(effectiveDistrict, lang);
  const localizedState = localizeState(effectiveState, lang);
  const unitLabel = localizeUnit(crop.unit, lang);
  const unitShort = localizeUnitShort(lang);

  const loadRoadRoutes = useServerFn(getRoadRoutes);
  const loadFuelRates = useServerFn(getLiveFuelRates);

  const { quintals: syncedQuintals, updateMemory: updateFarmMemory } = useSyncedFarmMemory();
  const initialQty = Math.max(1, Math.min(100, Math.round(searchQty ?? syncedQuintals)));
  const [committedQty, setCommittedQty] = useState(initialQty);
  const [customFuelPrice, setCustomFuelPrice] = useState<number | null>(null);
  const [customMileage, setCustomMileage] = useState<number | null>(null);
  const [commission, setCommission] = useState(searchCommission ?? DEFAULT_MARKET_FEE_PERCENT);
  const [showFeeSheet, setShowFeeSheet] = useState(false);
  const [resolvedMarketCoords, setResolvedMarketCoords] = useState<Coords | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setCommittedQty(Math.max(1, Math.min(100, Math.round(searchQty ?? syncedQuintals))));
  }, [searchQty, syncedQuintals]);

  useEffect(() => {
    if (searchCommission != null) setCommission(searchCommission);
  }, [searchCommission]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showFeeSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowFeeSheet(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showFeeSheet]);

  useEffect(() => {
    if (!marketId) return;
    recordMitraActivity({
      kind: "market",
      key: `market-detail:${marketId}:${crop.name.en}`,
      market: marketId,
      crop: crop.name.en,
      place: effectiveDistrict || undefined,
    });
  }, [marketId, crop.name.en, effectiveDistrict]);

  const handleCommitQty = useCallback(
    (finalQty: number) => {
      const clamped = Math.max(1, Math.min(100, Math.round(finalQty)));
      setCommittedQty(clamped);
      updateFarmMemory({ quintals: clamped });
      void navigate({
        to: "/market/$marketId",
        params: { marketId },
        search: (prev) => ({ ...prev, qty: clamped }),
        replace: true,
      });
    },
    [updateFarmMemory, navigate, marketId],
  );

  const handleOpenEditFee = useCallback(() => {
    setShowFeeSheet(true);
  }, []);

  const vehicleId = recommendVehicleForQuintals(committedQty);
  const activeVehicle = useMemo(() => getTransportVehicle(vehicleId), [vehicleId]);

  const cachedFuel = useMemo(
    () => readCachedFuelRates(effectiveState, effectiveDistrict),
    [effectiveState, effectiveDistrict],
  );

  const fuelQuery = useQuery({
    queryKey: ["live-fuel-rates", effectiveState, effectiveDistrict],
    queryFn: async () => {
      const res = await loadFuelRates({
        data: {
          state: effectiveState,
          district: effectiveDistrict,
        },
      });
      if (res && Number.isFinite(res.diesel) && Number.isFinite(res.petrol)) {
        writeCachedFuelRates(effectiveState, effectiveDistrict, res);
      }
      return res;
    },
    initialData: cachedFuel ?? undefined,
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  const dieselPrice = fuelQuery.data?.diesel ?? DEFAULT_DIESEL_PRICE_PER_LITRE;
  const petrolPrice = fuelQuery.data?.petrol ?? DEFAULT_PETROL_PRICE_PER_LITRE;
  const effectiveFuelPrice =
    customFuelPrice ?? (activeVehicle.fuelType === "petrol" ? petrolPrice : dieselPrice);
  const effectiveMileage = customMileage ?? activeVehicle.defaultMileageKmL;

  const origin = useMemo<Coords | null>(
    () =>
      location?.latitude != null && location?.longitude != null
        ? {
            latitude: location.latitude,
            longitude: location.longitude,
          }
        : null,
    [location?.latitude, location?.longitude],
  );

  const syncMarketCoords = useMemo(
    () => locateMarketSync(marketId, effectiveDistrict, effectiveState),
    [marketId, effectiveDistrict, effectiveState],
  );

  useEffect(() => {
    if (syncMarketCoords) {
      setResolvedMarketCoords(null);
      return;
    }

    let cancelled = false;
    void locateMarket(marketId, effectiveDistrict, effectiveState).then((coords) => {
      if (!cancelled && coords) {
        setResolvedMarketCoords(coords);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [marketId, effectiveDistrict, effectiveState, syncMarketCoords]);

  const marketCoords = syncMarketCoords ?? resolvedMarketCoords;
  const cachedRoute = useMemo(() => readCachedRoadRoute(origin, marketId), [origin, marketId]);

  const routeSignature =
    origin && marketCoords
      ? `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}|${marketId}:${marketCoords.latitude.toFixed(3)},${marketCoords.longitude.toFixed(3)}`
      : "";

  const roadRouteQuery = useQuery({
    queryKey: ["osrm-road-route-detail", routeSignature],
    enabled: Boolean(origin && marketCoords && !cachedRoute),
    queryFn: async () => {
      const res = await loadRoadRoutes({
        data: {
          origin: origin!,
          destinations: [
            {
              id: marketId,
              latitude: marketCoords!.latitude,
              longitude: marketCoords!.longitude,
            },
          ],
        },
      });
      if (res?.routes?.length) {
        writeCachedRoadRoutes(origin, res.routes);
      }
      return res;
    },
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  const todayQuery = useQuery(
    marketPricesQuery({
      commodity: crop.commodity,
      state: effectiveState,
      district: effectiveDistrict,
      market: marketId,
    }),
  );

  const historyQuery = useQuery({
    queryKey: ["history", crop.commodity, effectiveState, effectiveDistrict, marketId],
    enabled: Boolean(effectiveDistrict),
    queryFn: () =>
      fetchPriceHistory({
        data: {
          commodity: crop.commodity,
          state: effectiveState,
          district: effectiveDistrict,
          market: marketId,
        },
      }),
    staleTime: 10 * 60 * 1000,
  });

  const cachedDistrictRecord = useMemo(
    () =>
      findCachedDistrictMarketRecord(queryClient, {
        commodity: crop.commodity,
        state: effectiveState,
        district: effectiveDistrict,
        market: marketId,
        variety: searchVariety,
      }),
    [queryClient, crop.commodity, effectiveState, effectiveDistrict, marketId, searchVariety],
  );

  const liveRecord = useMemo(
    () => pickMarketDetailRecord(todayQuery.data?.records, marketId, searchVariety),
    [todayQuery.data?.records, marketId, searchVariety],
  );

  const activeRecord = liveRecord ?? cachedDistrictRecord;
  const priceLoading = !activeRecord && todayQuery.isPending;

  const historyWindow = useMemo(
    () => buildRecentPriceHistoryWindow(historyQuery.data?.points ?? [], activeRecord, 21),
    [historyQuery.data?.points, activeRecord],
  );
  const recentHistoryPoints = historyWindow.points;

  const chartData = useMemo(
    () =>
      recentHistoryPoints.map((p) => ({
        label: formatShortChartDate(p.date, lang),
        price: p.modal,
      })),
    [recentHistoryPoints, lang],
  );

  const exactRoute = cachedRoute ?? roadRouteQuery.data?.routes?.[0] ?? null;
  const transportPending = Boolean(
    origin && marketCoords && !exactRoute && roadRouteQuery.isPending && !syncMarketCoords,
  );
  const fallbackKm = origin && marketCoords ? roadDistanceKm(origin, marketCoords) : null;
  const rawRoadKm = exactRoute?.distanceKm ?? fallbackKm;
  const roadKm = normalizeRouteDistanceKm(rawRoadKm);

  const shareNetResult = useMemo(
    () =>
      calculateMarketNet({
        modalPrice: activeRecord?.modalPrice ?? 0,
        quintals: committedQty,
        distanceKm: roadKm,
        vehicleId,
        fuelPricePerLitre: effectiveFuelPrice,
        mileageKmPerLitre: effectiveMileage,
        feePercent: commission,
        durationMin: exactRoute?.durationMin ?? null,
        isExactRoute: Boolean(exactRoute?.exact),
      }),
    [
      activeRecord?.modalPrice,
      committedQty,
      roadKm,
      vehicleId,
      effectiveFuelPrice,
      effectiveMileage,
      commission,
      exactRoute?.durationMin,
      exactRoute?.exact,
    ],
  );

  const localComparisonHint = useMemo(() => {
    if (!activeRecord || !origin) return null;
    const cachedScoped = queryClient.getQueryData(
      scopedMarketPricesQuery({
        commodity: crop.commodity,
        state: effectiveState,
        district: effectiveDistrict,
      }).queryKey,
    );
    if (!cachedScoped?.records?.length) return null;
    const others = latestRollingPerMarket(cachedScoped.records).filter(
      (r) => clientMarketKey(r.market) !== clientMarketKey(activeRecord.market),
    );
    if (others.length === 0) return null;
    const withDist = others
      .map((rec) => {
        const c = locateMarketSync(rec.market, rec.district, rec.state);
        if (!c) return null;
        const dKm = normalizeRouteDistanceKm(roadDistanceKm(origin, c));
        if (dKm == null) return null;
        const calc = calculateMarketNet({
          modalPrice: rec.modalPrice,
          quintals: committedQty,
          distanceKm: dKm,
          vehicleId,
          fuelPricePerLitre: effectiveFuelPrice,
          mileageKmPerLitre: effectiveMileage,
          feePercent: commission,
        });
        return { rec, dKm, net: calc.netInHand };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    if (withDist.length === 0) return null;
    withDist.sort((a, b) => a.dKm - b.dKm);
    const nearest = withDist[0]!;
    const delta = shareNetResult.netInHand - nearest.net;
    if (delta <= 100) return null;
    const nearestName = localizeMarketName(nearest.rec.market, lang);
    return lang === "mr"
      ? `${localizedMarket} मध्ये ${nearestName} पेक्षा +${inr(delta)} जास्त निव्वळ कमाई`
      : lang === "hi"
        ? `${localizedMarket} में ${nearestName} से +${inr(delta)} ज़्यादा शुद्ध कमाई`
        : `${localizedMarket} earns +${inr(delta)} more than ${nearestName}`;
  }, [
    activeRecord,
    origin,
    queryClient,
    crop.commodity,
    effectiveState,
    effectiveDistrict,
    committedQty,
    vehicleId,
    effectiveFuelPrice,
    effectiveMileage,
    commission,
    shareNetResult.netInHand,
    localizedMarket,
    lang,
  ]);

  const trend = useMemo(() => {
    if (historyQuery.isPending || priceLoading || !activeRecord || recentHistoryPoints.length < 2) {
      return null;
    }
    const prev = recentHistoryPoints[recentHistoryPoints.length - 2]?.modal ?? 0;
    const curr =
      recentHistoryPoints[recentHistoryPoints.length - 1]?.modal ?? activeRecord.modalPrice;
    const diff = curr - prev;
    return {
      diff,
      direction: diff > 0 ? ("up" as const) : diff < 0 ? ("down" as const) : ("flat" as const),
    };
  }, [historyQuery.isPending, priceLoading, recentHistoryPoints, activeRecord]);

  const maxHistoryModal = historyWindow.highModal ?? activeRecord?.maxPrice ?? 0;

  const isHoldRising = Boolean(
    trend?.direction === "up" && activeRecord && maxHistoryModal > activeRecord.modalPrice,
  );

  const spreadPct = useMemo(() => {
    if (!activeRecord) return 50;
    const span = activeRecord.maxPrice - activeRecord.minPrice;
    if (span <= 0) return 50;
    return Math.max(
      4,
      Math.min(96, ((activeRecord.modalPrice - activeRecord.minPrice) / span) * 100),
    );
  }, [activeRecord]);

  const showIosToast = (message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2400);
  };

  const handleShareWhatsApp = () => {
    if (!activeRecord) return;
    const varietyDisplay = activeRecord.variety
      ? localizeVariety(activeRecord.variety, lang)
      : lang === "mr"
        ? "साधारण"
        : lang === "hi"
          ? "सामान्य"
          : "Standard";
    const shareUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `${SITE_URL}/market/${encodeURIComponent(marketId)}?crop=${encodeURIComponent(crop.id)}`;

    let trendDescription = lang === "mr" ? "स्थिर" : lang === "hi" ? "स्थिर" : "Stable";
    if (trend?.direction === "up") {
      trendDescription = `${formatSignedInr(trend.diff)} ↗`;
    } else if (trend?.direction === "down") {
      trendDescription = `${formatSignedInr(trend.diff)} ↘`;
    }

    const message = [
      `📊 *MarketMitra — ${localizedMarket}*`,
      `${cropDisplayName} (${varietyDisplay}) · ${localizedDistrict}, ${localizedState}`,
      ``,
      `• Modal: ${inr(activeRecord.modalPrice)}/${unitShort} (${trendDescription})`,
      `• Range: ${inr(activeRecord.minPrice)} – ${inr(activeRecord.maxPrice)}`,
      `• Est. Net (${committedQty} ${unitShort}): ${inr(shareNetResult.netInHand)} (${inr(shareNetResult.netPerQuintal)}/${unitShort})`,
      ``,
      shareUrl,
    ].join("\n");

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(message).catch(() => {});
    }

    showIosToast(copy.copiedToast);
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`, "_blank");
  };

  const shareWhatsAppRef = useRef(handleShareWhatsApp);
  shareWhatsAppRef.current = handleShareWhatsApp;
  const detailPathname = `/market/${marketId}`;

  useEffect(() => {
    navBridge.setDetailNav({
      pathname: detailPathname,
      title: localizedMarket,
      onShare: () => shareWhatsAppRef.current(),
    });
    return () => {
      const current = navBridge.getSnapshot().detailNav;
      if (current?.pathname === detailPathname) {
        navBridge.setDetailNav(null);
      }
    };
  }, [detailPathname, localizedMarket]);

  return (
    <Screen>
      <div className="mm-markets-scope mm-markets-page-top relative isolate min-h-full">
        {/* Centered iOS Toast */}
        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className="mm-markets-toast inline-flex items-center gap-2 rounded-full px-4 py-2 font-sans text-xs font-semibold"
          >
            <Check className="size-3.5 text-[#30D158]" strokeWidth={1.85} />
            <span>{toastMsg}</span>
          </div>
        )}

        <div className="mx-auto max-w-3xl space-y-4 pb-28 md:pb-12 lg:max-w-none">
          {/* 1. HERO PRICE CARD */}
          {priceLoading ? (
            <section className="mm-markets-card p-5" role="status" aria-busy="true">
              <Shimmer className="h-6 w-32 rounded-full" />
              <div className="mt-4 flex items-baseline gap-2">
                <Shimmer className="h-11 w-36 rounded-xl" />
                <Shimmer className="h-4 w-16 rounded-md" />
              </div>
              <Shimmer className="mt-5 h-2.5 w-full rounded-full" />
            </section>
          ) : !activeRecord ? (
            <section className="mm-markets-card p-5">
              <UnavailableState onRetry={() => void todayQuery.refetch()} />
            </section>
          ) : (
            <>
              <section className="mm-markets-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 font-sans text-[11.5px] font-bold ${
                      isHoldRising
                        ? "bg-amber-500/14 text-amber-700 dark:bg-amber-400/18 dark:text-amber-300"
                        : "bg-[#0B6E46]/12 text-[#0B6E46] dark:bg-[#30D158]/16 dark:text-[#30D158]"
                    }`}
                  >
                    {isHoldRising ? copy.holdRising : copy.goodTimeToSell}
                  </span>

                  {activeRecord.arrival != null && activeRecord.arrival > 0 ? (
                    <span className="font-sans text-xs font-medium text-muted-foreground tabular-nums">
                      {copy.arrivals}:{" "}
                      <strong className="font-semibold text-foreground">
                        {activeRecord.arrival.toLocaleString("en-IN")} {unitShort}
                      </strong>
                    </span>
                  ) : null}
                </div>

                <div className="mt-3.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-display text-4xl font-black tracking-tight text-foreground tabular-nums sm:text-5xl">
                    {inr(activeRecord.modalPrice)}
                  </span>
                  <span className="font-sans text-sm font-medium text-muted-foreground">
                    / {unitLabel}
                  </span>
                </div>

                <div className="mt-5">
                  <div className="relative h-2 w-full rounded-full bg-black/[0.06] dark:bg-white/10">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#0B6E46]/45 to-[#0B6E46] dark:from-[#30D158]/45 dark:to-[#30D158]"
                      style={{ width: `${spreadPct}%` }}
                    />
                    <span
                      className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#0B6E46] shadow-sm ring-4 ring-[#0B6E46]/18 dark:border-[#1C1C1E] dark:bg-[#30D158] dark:ring-[#30D158]/20"
                      style={{ left: `${spreadPct}%` }}
                      aria-hidden="true"
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between font-sans text-xs font-medium text-muted-foreground tabular-nums">
                    <span>
                      {t("minPrice")}{" "}
                      <strong className="font-bold text-foreground">
                        {inr(activeRecord.minPrice)}
                      </strong>
                    </span>
                    <span>
                      {t("maxPrice")}{" "}
                      <strong className="font-bold text-foreground">
                        {inr(activeRecord.maxPrice)}
                      </strong>
                    </span>
                  </div>
                </div>
              </section>

              {/* 2. GROQ-POWERED SELL OR HOLD ADVISOR */}
              <MarketAdviceCard
                crop={crop.commodity}
                mandiName={localizedMarket}
                district={effectiveDistrict}
                state={effectiveState}
                modalPrice={activeRecord.modalPrice}
                minPrice={activeRecord.minPrice}
                maxPrice={activeRecord.maxPrice}
                arrivals={activeRecord.arrival}
                history7d={chartData}
                currentDate={activeRecord.date}
                lang={lang}
              />

              {/* 3. ISOLATED 60FPS NET CASH CALCULATOR */}
              <MarketNetCalculator
                initialQty={committedQty}
                modalPrice={activeRecord.modalPrice}
                roadKm={roadKm}
                durationMin={exactRoute?.durationMin ?? null}
                isExactRoute={Boolean(exactRoute?.exact)}
                transportPending={transportPending}
                dieselPrice={dieselPrice}
                petrolPrice={petrolPrice}
                customFuelPrice={customFuelPrice}
                customMileage={customMileage}
                commission={commission}
                unitLabel={unitLabel}
                unitShort={unitShort}
                copy={copy}
                localComparisonHint={localComparisonHint}
                onOpenEditFee={handleOpenEditFee}
                onCommitQty={handleCommitQty}
              />
            </>
          )}

          {/* 3. 7-DAY PRICE HISTORY BAR CHART */}
          <section className="mm-markets-card p-5">
            <h3 className="font-display text-base font-bold text-foreground">
              {copy.historyTitle}
            </h3>

            {historyQuery.isPending ? (
              <div className="mt-3 flex h-40 items-center justify-center rounded-2xl bg-muted/30 text-xs font-medium text-muted-foreground">
                {t("loading")}
              </div>
            ) : chartData.length < 2 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-border/70 p-5 text-center text-xs text-muted-foreground">
                <BarChart3
                  className="mx-auto mb-1.5 size-6 text-muted-foreground/60"
                  strokeWidth={1.85}
                />
                <p className="font-semibold text-foreground">
                  {lang === "mr"
                    ? "अजून पुरेशी भाव नोंद उपलब्ध नाही"
                    : lang === "hi"
                      ? "अभी पर्याप्त भाव इतिहास उपलब्ध नहीं है"
                      : "Not enough price history yet"}
                </p>
                <p className="mt-1">
                  {recentHistoryPoints.length === 0
                    ? noRecentMarketPricesMessage(localizedDistrict, lang)
                    : `${recentHistoryPoints.length} day recorded so far for ${localizedMarket}.`}
                </p>
              </div>
            ) : (
              <Suspense fallback={<ChartSkeleton variant="bar" />}>
                <MarketHistoryBarChart
                  data={chartData}
                  tooltipLabel={t("modalPrice")}
                  formatPrice={inr}
                  avgLabel={t("avgShort")}
                  highLabel={t("highShort")}
                />
              </Suspense>
            )}
          </section>

          {/* 4. BOTTOM PRIMARY CTA */}
          <Link
            to="/predict"
            search={{
              crop: crop.id,
              market: marketId,
              state: effectiveState,
              district: effectiveDistrict,
            }}
            className="press flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#0B6E46] px-5 font-display text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#095a39] dark:bg-[#30D158] dark:text-[#04130C] dark:hover:bg-[#34d399]"
          >
            <span>{copy.forecastCta}</span>
            <ArrowRight className="size-4 shrink-0" strokeWidth={1.85} />
          </Link>
        </div>

        {/* Opaque Frosted Edit Fee Bottom Sheet */}
        {showFeeSheet && (
          <div
            className="mm-markets-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-fee-sheet-title"
            onClick={() => setShowFeeSheet(false)}
          >
            <div
              className="mm-markets-sheet w-full max-w-md rounded-t-[26px] p-5 pb-[calc(24px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] sm:rounded-[26px] sm:pb-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />

              <div className="flex items-center justify-between gap-3">
                <h2
                  id="edit-fee-sheet-title"
                  className="font-display text-base font-extrabold text-foreground"
                >
                  {copy.editFeeTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFeeSheet(false)}
                  className="press grid size-8 place-items-center rounded-full bg-muted/80 text-muted-foreground hover:text-foreground dark:bg-white/10"
                  aria-label="Close"
                >
                  <X className="size-4" strokeWidth={1.85} />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3">
                <label className="block min-w-0">
                  <span className="block truncate font-sans text-[11px] font-medium text-muted-foreground">
                    {t("fuelPerLitre")}
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={200}
                    step={0.5}
                    value={effectiveFuelPrice}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) setCustomFuelPrice(val);
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border/80 bg-background px-2.5 font-sans text-sm font-semibold tabular-nums outline-none focus:border-[#0B6E46] dark:border-white/10 dark:bg-[#2C2C2E]"
                  />
                </label>

                <label className="block min-w-0">
                  <span className="block truncate font-sans text-[11px] font-medium text-muted-foreground">
                    {t("mileageKmL")}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={effectiveMileage}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 1) setCustomMileage(val);
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border/80 bg-background px-2.5 font-sans text-sm font-semibold tabular-nums outline-none focus:border-[#0B6E46] dark:border-white/10 dark:bg-[#2C2C2E]"
                  />
                </label>

                <label className="block min-w-0">
                  <span className="block truncate font-sans text-[11px] font-medium text-muted-foreground">
                    {t("feePercent")}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={commission}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 0 && val <= 10) setCommission(val);
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border/80 bg-background px-2.5 font-sans text-sm font-semibold tabular-nums outline-none focus:border-[#0B6E46] dark:border-white/10 dark:bg-[#2C2C2E]"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => setShowFeeSheet(false)}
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
