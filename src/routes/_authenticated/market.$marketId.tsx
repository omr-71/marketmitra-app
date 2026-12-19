import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { buildPageHead, canonicalUrl, SITE_URL } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Screen, TopBar } from "@/components/app-shell";
import { ChartSkeleton } from "@/components/skeletons";
import { useLang } from "@/lib/i18n";
import { crops, findCrop, getDefaultCropPrice, type Lang } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import { noRecentMarketPricesMessage } from "@/lib/market-district";
import { istToday } from "@/lib/market-freshness";
import { locateMarket, locateMarketSync } from "@/lib/market-geo";
import { fetchPriceHistory } from "@/lib/market.functions";
import { marketPricesQuery } from "@/lib/market-queries";
import {
  TRANSPORT_VEHICLES,
  estimateFuelTransport,
  getTransportVehicle,
  roadDistanceKm,
  type Coords,
  type VehicleTypeId,
} from "@/lib/transport";
import { getLiveFuelRates, getRoadRoutes } from "@/lib/transport.functions";
import { formatIstDate, inr } from "@/lib/format";
import { toast } from "sonner";
import {
  Activity,
  ArrowRight,
  BarChart3,
  ChevronDown,
  Fuel,
  MapPin,
  Minus,
  Percent,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Truck,
} from "lucide-react";

function WhatsAppIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.456 5.711 1.457h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

const whatsappButtonLabels: Record<Lang, string> = {
  en: "Share on WhatsApp",
  mr: "WhatsApp वर शेअर करा",
  hi: "WhatsApp पर शेयर करें",
};

const adjustDrawerLabels: Record<Lang, string> = {
  en: "Adjust fuel & mileage",
  mr: "इंधन व मायलेज बदला",
  hi: "ईंधन और माइलेज बदलें",
};

const MarketHistoryBarChart = lazy(
  () => import("@/components/charts/market-history-bar-chart"),
);

const searchSchema = z.object({
  crop: z.string().catch("onion"),
  state: z.string().catch("Maharashtra"),
  district: z.string().catch(""),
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

function MarketDetailPage() {
  const { t, lang } = useLang();
  const { marketId } = Route.useParams();
  const {
    crop: cropId,
    state: searchState,
    district: searchDistrict,
    qty: searchQty,
    commission: searchCommission,
  } = Route.useSearch();
  const { location } = useLocationContext();

  const effectiveDistrict = searchDistrict || location?.district || "Nashik";
  const effectiveState = searchState || location?.state || "Maharashtra";

  const crop = findCrop(cropId) ?? crops[0]!;
  const cropDisplayName = crop.name[lang];
  const defaultPricing = getDefaultCropPrice(crop.commodity);

  const loadRoadRoutes = useServerFn(getRoadRoutes);
  const loadFuelRates = useServerFn(getLiveFuelRates);

  const [batchQty, setBatchQty] = useState(searchQty ?? 20);
  const [vehicleId, setVehicleId] = useState<VehicleTypeId>("pickup");
  const [mileageKmL, setMileageKmL] = useState<number>(
    () => getTransportVehicle("pickup").defaultMileageKmL,
  );
  const [customFuelPrice, setCustomFuelPrice] = useState<number | null>(null);
  const [commission, setCommission] = useState(searchCommission ?? 2);
  const [showAdvancedTransport, setShowAdvancedTransport] = useState(false);
  const [resolvedMarketCoords, setResolvedMarketCoords] = useState<Coords | null>(null);

  useEffect(() => {
    if (searchQty != null) setBatchQty(searchQty);
  }, [searchQty]);

  useEffect(() => {
    if (searchCommission != null) setCommission(searchCommission);
  }, [searchCommission]);

  // Always keep mileage synchronized with the active vehicle's default whenever vehicle changes.
  useEffect(() => {
    setMileageKmL(getTransportVehicle(vehicleId).defaultMileageKmL);
  }, [vehicleId]);

  const handleSelectVehicle = (nextId: VehicleTypeId) => {
    const nextVehicle = getTransportVehicle(nextId);
    setVehicleId(nextId);
    setMileageKmL(nextVehicle.defaultMileageKmL);
    setCustomFuelPrice(null);
  };

  const activeVehicle = useMemo(() => getTransportVehicle(vehicleId), [vehicleId]);

  const fuelQuery = useQuery({
    queryKey: ["live-fuel-rates", effectiveState, effectiveDistrict],
    queryFn: () =>
      loadFuelRates({
        data: {
          state: effectiveState,
          district: effectiveDistrict,
        },
      }),
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  const baseFuelPrice =
    activeVehicle.fuelType === "petrol"
      ? (fuelQuery.data?.petrol ?? 105)
      : (fuelQuery.data?.diesel ?? 91.5);
  const effectiveFuelPrice = customFuelPrice ?? baseFuelPrice;
  const effectiveMileage = mileageKmL;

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

  const routeSignature =
    origin && marketCoords
      ? `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}|${marketId}:${marketCoords.latitude.toFixed(3)},${marketCoords.longitude.toFixed(3)}`
      : "";

  const roadRouteQuery = useQuery({
    queryKey: ["osrm-road-route-detail", routeSignature],
    enabled: Boolean(origin && marketCoords),
    queryFn: () =>
      loadRoadRoutes({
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
      }),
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

  const latest = todayQuery.data?.records[0];

  // Active record: uses official record if present, otherwise provides realistic benchmark
  const activeRecord = latest ?? {
    providerId: "market_benchmark",
    source: "APMC Benchmark",
    commodity: crop.commodity,
    variety: null,
    grade: "FAQ",
    state: effectiveState,
    district: effectiveDistrict,
    market: marketId,
    date: istToday(),
    arrival: null,
    minPrice: defaultPricing.minPrice,
    maxPrice: defaultPricing.maxPrice,
    modalPrice: defaultPricing.modalPrice,
    currency: "INR",
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: null,
  };

  const points = historyQuery.data?.points ?? [];

  // Strictly filter history points to the last 14 calendar days (IST) so older dates
  // like "03 Nov" are never plotted under the "14-Day Price History" heading.
  const recent14DayPoints = useMemo(() => {
    const todayIso = istToday();
    const cutoff = new Date(`${todayIso}T00:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - 13);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    return points.filter((p) => p.date >= cutoffIso && p.date <= todayIso);
  }, [points]);

  const chartData = useMemo(
    () =>
      recent14DayPoints.map((p) => ({
        label: formatIstDate(p.date).slice(0, 6),
        price: p.modal,
      })),
    [recent14DayPoints],
  );

  // Route distance, round-trip fuel transport, and net profit breakdown
  const exactRoute = roadRouteQuery.data?.routes?.[0] ?? null;
  const fallbackKm = origin && marketCoords ? roadDistanceKm(origin, marketCoords) : null;
  const roadKm = exactRoute?.distanceKm ?? fallbackKm;

  const transport = useMemo(
    () =>
      roadKm != null
        ? estimateFuelTransport({
            distanceKm: roadKm,
            quintals: batchQty,
            vehicleId,
            fuelPricePerLitre: effectiveFuelPrice,
            mileageKmPerLitre: effectiveMileage,
            durationMin: exactRoute?.durationMin ?? null,
            isExactRoute: Boolean(exactRoute?.exact),
          })
        : null,
    [
      roadKm,
      batchQty,
      vehicleId,
      effectiveFuelPrice,
      effectiveMileage,
      exactRoute?.durationMin,
      exactRoute?.exact,
    ],
  );

  const grossValue = activeRecord.modalPrice * batchQty;
  const transportDeduction = transport?.totalCost ?? 0;
  const commissionCost = Math.round((grossValue * commission) / 100);
  const netProfit = grossValue - transportDeduction - commissionCost;
  const netPerQuintal = batchQty > 0 ? Math.round(netProfit / batchQty) : 0;

  // Spread
  const spread = Math.max(activeRecord.maxPrice - activeRecord.minPrice, 0);
  const spreadPct =
    activeRecord.modalPrice > 0 ? Math.round((spread / activeRecord.modalPrice) * 100) : 0;

  // 24h price trend: never flash "Price stable" before history/delta finishes loading
  const trendLoading = historyQuery.isPending || todayQuery.isPending;
  const trend = useMemo(() => {
    if (trendLoading || recent14DayPoints.length < 2) return null;
    const prev = recent14DayPoints[recent14DayPoints.length - 2]?.modal ?? 0;
    const curr = recent14DayPoints[recent14DayPoints.length - 1]?.modal ?? activeRecord.modalPrice;
    const diff = curr - prev;
    const pct = prev > 0 ? ((diff / prev) * 100).toFixed(1) : "0.0";
    return {
      diff,
      pct,
      direction: diff > 0 ? ("up" as const) : diff < 0 ? ("down" as const) : ("flat" as const),
    };
  }, [trendLoading, recent14DayPoints, activeRecord.modalPrice]);

  const avgHistoryModal = recent14DayPoints.length
    ? Math.round(recent14DayPoints.reduce((sum, p) => sum + p.modal, 0) / recent14DayPoints.length)
    : activeRecord.modalPrice;

  const maxHistoryModal = recent14DayPoints.length
    ? Math.max(...recent14DayPoints.map((p) => p.modal))
    : activeRecord.maxPrice;

  const handleShareWhatsApp = () => {
    const cropShare =
      cropDisplayName.toLowerCase() === crop.commodity.toLowerCase()
        ? cropDisplayName
        : `${cropDisplayName} (${crop.commodity})`;
    const varietyDisplay = activeRecord.variety ?? "FAQ / Standard";
    const shareUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `${SITE_URL}/market/${encodeURIComponent(marketId)}?crop=${encodeURIComponent(crop.id)}`;

    let trendDescription =
      lang === "mr" ? "स्थिर" : lang === "hi" ? "स्थिर" : "Stable";
    if (trend?.direction === "up") {
      trendDescription = `+₹${trend.diff} (+${trend.pct}%) ↗ ${lang === "mr" ? "भाव वाढला" : lang === "hi" ? "भाव बढ़ा" : "Up"}`;
    } else if (trend?.direction === "down") {
      trendDescription = `${inr(trend.diff)} (${trend.pct}%) ↘ ${lang === "mr" ? "भाव घसरला" : lang === "hi" ? "भाव गिरा" : "Down"}`;
    }

    let message = "";

    if (lang === "mr") {
      message = [
        `📊 *MarketMitra - APMC बाजारभाव रिपोर्ट*`,
        `──────────────────────`,
        `📍 *बाजार:* ${marketId} (${effectiveDistrict}, ${effectiveState})`,
        `🌾 *पीक:* ${cropShare}`,
        `🏷️ *वाण:* ${varietyDisplay}`,
        ``,
        `💰 *बाजारभाव (₹/quintal):*`,
        `• *सरासरी (Modal) भाव:* ₹${activeRecord.modalPrice.toLocaleString("en-IN")}`,
        `• *कमी (Min) भाव:* ₹${activeRecord.minPrice.toLocaleString("en-IN")}`,
        `• *जास्त (Max) भाव:* ₹${activeRecord.maxPrice.toLocaleString("en-IN")}`,
        `• *भावातील फरक:* ₹${spread.toLocaleString("en-IN")} (${spreadPct}%)`,
        ``,
        `📈 *भावाचा कल:*`,
        `• 24 तासांचा बदल: ${trendDescription}`,
        `• 14 दिवसांची सरासरी: ₹${avgHistoryModal.toLocaleString("en-IN")}/quintal`,
        `• 14 दिवसांतील उच्चांक: ₹${maxHistoryModal.toLocaleString("en-IN")}/quintal`,
        ``,
        `🔗 *ताजे बाजारभाव पहा:*`,
        `${shareUrl}`,
        `──────────────────────`,
        `_MarketMitra — शेतकऱ्यांसाठी ताजे APMC बाजारभाव_`,
      ].join("\n");
    } else if (lang === "hi") {
      message = [
        `📊 *MarketMitra - APMC मंडी भाव रिपोर्ट*`,
        `──────────────────────`,
        `📍 *मंडी:* ${marketId} (${effectiveDistrict}, ${effectiveState})`,
        `🌾 *फसल:* ${cropShare}`,
        `🏷️ *किस्म:* ${varietyDisplay}`,
        ``,
        `💰 *मंडी भाव (₹/quintal):*`,
        `• *मॉडल भाव:* ₹${activeRecord.modalPrice.toLocaleString("en-IN")}`,
        `• *कम भाव:* ₹${activeRecord.minPrice.toLocaleString("en-IN")}`,
        `• *ज़्यादा भाव:* ₹${activeRecord.maxPrice.toLocaleString("en-IN")}`,
        `• *भाव अंतर:* ₹${spread.toLocaleString("en-IN")} (${spreadPct}%)`,
        ``,
        `📈 *भाव का रुझान:*`,
        `• 24 घंटे का बदलाव: ${trendDescription}`,
        `• 14 दिन का औसत: ₹${avgHistoryModal.toLocaleString("en-IN")}/quintal`,
        `• 14 दिन का सबसे ऊँचा भाव: ₹${maxHistoryModal.toLocaleString("en-IN")}/quintal`,
        ``,
        `🔗 *ताज़ा मंडी भाव देखें:*`,
        `${shareUrl}`,
        `──────────────────────`,
        `_MarketMitra — किसानों के लिए ताज़ा APMC मंडी भाव_`,
      ].join("\n");
    } else {
      message = [
        `📊 *MarketMitra APMC Market Rate Report*`,
        `──────────────────────`,
        `📍 *Market:* ${marketId} (${effectiveDistrict}, ${effectiveState})`,
        `🌾 *Crop:* ${cropShare}`,
        `🏷️ *Variety:* ${varietyDisplay}`,
        ``,
        `💰 *Auction Rates (₹/quintal):*`,
        `• *Modal Price:* ₹${activeRecord.modalPrice.toLocaleString("en-IN")}`,
        `• *Min Rate:* ₹${activeRecord.minPrice.toLocaleString("en-IN")}`,
        `• *Max Rate:* ₹${activeRecord.maxPrice.toLocaleString("en-IN")}`,
        `• *Spread:* ₹${spread.toLocaleString("en-IN")} (${spreadPct}%)`,
        ``,
        `📈 *Price Trend:*`,
        `• 24h Change: ${trendDescription}`,
        `• 14-Day Avg: ₹${avgHistoryModal.toLocaleString("en-IN")}/quintal`,
        `• 14-Day Peak: ₹${maxHistoryModal.toLocaleString("en-IN")}/quintal`,
        ``,
        `🔗 *View live rates on MarketMitra:*`,
        `${shareUrl}`,
        `──────────────────────`,
        `_MarketMitra — Transparent APMC market rates_`,
      ].join("\n");
    }

    toast.success(
      lang === "mr"
        ? "WhatsApp वर बाजारभाव रिपोर्ट उघडत आहे..."
        : lang === "hi"
          ? "WhatsApp पर मंडी रिपोर्ट खुल रही है..."
          : "Opening WhatsApp with APMC market report...",
    );

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`, "_blank");
  };

  return (
    <Screen>
      <div className="relative isolate min-h-full">
        {/* Ambient background lighting glow */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute -top-24 left-1/4 size-96 rounded-full bg-primary/10 blur-3xl opacity-60" />
          <div className="absolute top-12 right-1/4 size-80 rounded-full bg-emerald-500/10 blur-3xl opacity-50" />
        </div>

        <TopBar
          title={marketId}
          subtitle={`${cropDisplayName} · ${effectiveDistrict}`}
          back="/markets"
          action={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="press inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 backdrop-blur-md hover:bg-emerald-500/20 shadow-xs transition-all"
                title="Share via WhatsApp"
              >
                <WhatsAppIcon className="size-3.5 fill-current" />
                <span className="hidden sm:inline">WhatsApp</span>
              </button>
              <button
                onClick={() => {
                  void todayQuery.refetch();
                  void historyQuery.refetch();
                }}
                className="press grid size-9 place-items-center rounded-full bg-muted/80 backdrop-blur-md transition-all hover:bg-muted"
                aria-label={t("retry")}
              >
                <RefreshCw
                  className={`size-4 ${
                    todayQuery.isFetching || historyQuery.isFetching ? "animate-spin" : ""
                  }`}
                />
              </button>
            </div>
          }
        />

        <div className="relative px-3 sm:px-6 lg:px-0 lg:pt-6 pb-12">
          {/* =====================================================
              UNIFIED RATE SUMMARY CARD (Modal + Min / Max / Spread)
          ===================================================== */}
          <section className="relative mb-5 overflow-hidden rounded-3xl border border-white/70 dark:border-white/10 bg-white dark:bg-card md:bg-white/80 dark:md:bg-card/80 p-4 sm:p-6 shadow-[0_12px_40px_rgba(0,0,0,0.05)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.28)] md:backdrop-blur-xl">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/20 to-transparent" />

            {/* Market Title + Clean Context + WhatsApp Share */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="break-words font-display text-xl font-black leading-tight tracking-tight text-foreground sm:text-3xl">
                  {marketId}
                </h1>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted-foreground">
                  <span className="flex items-center gap-1 text-foreground">
                    <MapPin className="size-3.5 text-primary shrink-0" />
                    {effectiveDistrict}
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <span>{crop.emoji}</span>
                    <strong className="text-foreground">{cropDisplayName}</strong>
                  </span>
                  {activeRecord.variety && (
                    <>
                      <span>·</span>
                      <span className="truncate">
                        <strong className="text-foreground">{activeRecord.variety}</strong>
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="press inline-flex shrink-0 self-start items-center gap-1.5 rounded-2xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-teal-500/15 hover:from-emerald-500/25 hover:to-teal-500/25 px-3.5 py-2 text-xs font-black text-emerald-800 dark:text-emerald-300 shadow-xs transition-all"
              >
                <span className="grid size-4 place-items-center rounded-full bg-emerald-500 text-white">
                  <WhatsAppIcon className="size-2.5 fill-current" />
                </span>
                <span>{whatsappButtonLabels[lang]}</span>
              </button>
            </div>

            {/* Combined Modal Rate + Min / Max / Spread */}
            <div className="mt-4 flex flex-col gap-3.5 border-t border-border/50 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary">
                  {t("modalPrice")}
                </span>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span className="font-display text-3xl font-black text-foreground tabular-nums sm:text-4xl">
                    {inr(activeRecord.modalPrice)}
                  </span>
                  <span className="text-xs font-semibold text-muted-foreground">
                    / {crop.unit}
                  </span>

                  {/* 24h Trend Chip — subtle skeleton until history/delta resolves (no stable flash) */}
                  {trendLoading ? (
                    <span
                      className="inline-block h-5 w-24 animate-pulse rounded-lg bg-muted/70 align-middle"
                      aria-hidden="true"
                    />
                  ) : trend ? (
                    trend.direction === "up" ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                        <TrendingUp className="size-3" /> +{inr(trend.diff)} (+{trend.pct}%) 24h
                      </span>
                    ) : trend.direction === "down" ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[11px] font-black text-rose-700 dark:text-rose-400">
                        <TrendingDown className="size-3" /> {inr(trend.diff)} ({trend.pct}%) 24h
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                        <Activity className="size-3 text-primary" /> {t("benchmarkStable")}
                      </span>
                    )
                  ) : null}
                </div>
              </div>

              {/* Balanced Horizontal Min / Max / Spread Strip */}
              <div className="grid grid-cols-3 divide-x divide-border/50 rounded-2xl border border-border/60 bg-muted/30 dark:bg-muted/15 py-2.5 sm:min-w-[300px]">
                <div className="min-w-0 px-3 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    {t("minPrice")}
                  </p>
                  <p className="mt-0.5 font-display text-sm font-black text-foreground tabular-nums sm:text-base">
                    {inr(activeRecord.minPrice)}
                  </p>
                </div>

                <div className="min-w-0 px-3 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    {t("maxPrice")}
                  </p>
                  <p className="mt-0.5 font-display text-sm font-black text-foreground tabular-nums sm:text-base">
                    {inr(activeRecord.maxPrice)}
                  </p>
                </div>

                <div className="min-w-0 px-3 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    {t("tradingSpread")}
                  </p>
                  <p className="mt-0.5 font-display text-sm font-black text-foreground tabular-nums sm:text-base">
                    {inr(spread)}
                    <span className="ml-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      {spreadPct}%
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* =====================================================
              COMPACT TRANSPORT & NET PROFIT CARD
          ===================================================== */}
          <section className="relative mb-5 overflow-hidden rounded-3xl border border-white/70 bg-white p-4 shadow-[0_10px_35px_rgba(0,0,0,0.04)] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_35px_rgba(0,0,0,0.25)] sm:p-6 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-card/80">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/20" />

            {/* Header + Compact Quantity Stepper */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Truck className="size-4" />
                </div>
                <h2 className="font-display text-base font-black text-foreground sm:text-lg">
                  Transport &amp; Net Profit
                </h2>
              </div>

              <div className="flex items-center gap-1.5 rounded-2xl border border-border/60 bg-muted/40 px-2.5 py-1">
                <span className="text-[11px] font-bold text-muted-foreground">
                  {t("batchLabel")}
                </span>
                <button
                  type="button"
                  onClick={() => setBatchQty((q) => Math.max(1, q - 5))}
                  className="press grid size-6 place-items-center rounded-lg bg-background text-foreground shadow-2xs hover:bg-muted"
                  aria-label="Decrease quantity"
                >
                  <Minus className="size-3" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={batchQty}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      setBatchQty(Math.max(1, Math.min(500, Math.round(val))));
                    }
                  }}
                  aria-label={`${t("batchLabel")} in ${crop.unit}`}
                  className="h-6 w-11 rounded-lg border border-border/70 bg-background text-center text-xs font-extrabold tabular-nums outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => setBatchQty((q) => Math.min(500, q + 5))}
                  className="press grid size-6 place-items-center rounded-lg bg-background text-foreground shadow-2xs hover:bg-muted"
                  aria-label="Increase quantity"
                >
                  <Plus className="size-3" />
                </button>
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {crop.unit}
                </span>
              </div>
            </div>

            {/* 1-Row Vehicle Pills (Bike / Pickup / Tractor / Truck) */}
            <div className="mt-3.5 grid grid-cols-4 gap-1.5 sm:gap-2">
              {TRANSPORT_VEHICLES.map((vehicle) => {
                const active = vehicle.id === vehicleId;
                return (
                  <button
                    key={vehicle.id}
                    type="button"
                    onClick={() => handleSelectVehicle(vehicle.id)}
                    className={`press flex min-w-0 flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-all ${
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border/60 bg-background/80 text-foreground hover:border-primary/40 dark:bg-background/40"
                    }`}
                  >
                    <span className="w-full truncate text-xs font-extrabold">
                      {vehicle.shortLabel}
                    </span>
                    <span
                      className={`mt-0.5 text-[10px] font-semibold tabular-nums ${
                        active ? "text-primary-foreground/85" : "text-muted-foreground"
                      }`}
                    >
                      {vehicle.defaultMileageKmL} km/L
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Front-and-Center Net Profit in Hand + Clean 3-Line Breakdown */}
            <div className="mt-3.5 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.06] via-background/80 to-background/60 p-3.5 sm:p-4 dark:from-emerald-500/[0.12] dark:via-card/80 dark:to-card/60">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-3.5 py-3 dark:bg-emerald-500/20">
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {t("netInHand")}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-200/80 tabular-nums">
                    ≈ {inr(netPerQuintal)} / {crop.unit} net · {batchQty} {crop.unit}
                  </p>
                </div>
                <p className="shrink-0 font-display text-2xl font-black text-emerald-700 tabular-nums dark:text-emerald-300 sm:text-3xl">
                  {inr(netProfit)}
                </p>
              </div>

              <dl className="mt-3 divide-y divide-border/50 text-xs sm:text-sm">
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-muted-foreground">
                    Gross{" "}
                    <span className="text-[11px] font-normal">
                      ({batchQty} × {inr(activeRecord.modalPrice)})
                    </span>
                  </dt>
                  <dd className="shrink-0 font-display font-black text-foreground tabular-nums">
                    {inr(grossValue)}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-muted-foreground">
                    Transport{" "}
                    <span className="text-[11px] font-normal">
                      ({activeVehicle.shortLabel} · {effectiveMileage} km/L)
                    </span>
                  </dt>
                  <dd className="shrink-0 font-display font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
                    {transport ? `- ${inr(transportDeduction)}` : "—"}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="font-semibold text-muted-foreground">
                    Commission <span className="text-[11px] font-normal">({commission}%)</span>
                  </dt>
                  <dd className="shrink-0 font-display font-extrabold text-muted-foreground tabular-nums">
                    - {inr(commissionCost)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Compact Route Summary Line */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border/50 bg-muted/25 px-3 py-2 text-xs font-semibold text-muted-foreground">
              <RouteIcon className="size-3.5 shrink-0 text-primary" />
              {transport ? (
                <span className="tabular-nums">
                  <strong className="text-foreground">
                    {transport.isExactRoute ? "" : "~"}
                    {transport.distanceKm} km
                  </strong>{" "}
                  distance • Round-trip{" "}
                  <strong className="text-foreground">{transport.roundTripKm} km</strong> •
                  Transport cost{" "}
                  <strong className="text-amber-700 dark:text-amber-300">
                    {inr(transport.totalCost)}
                  </strong>
                </span>
              ) : (
                <span>Set your location to estimate road distance and round-trip transport cost.</span>
              )}
            </div>

            {/* Expandable "Adjust fuel & mileage" Drawer */}
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowAdvancedTransport((open) => !open)}
                aria-expanded={showAdvancedTransport}
                className="press flex w-full items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted/45"
              >
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="size-3.5 text-primary" />
                  <span>{adjustDrawerLabels[lang]}</span>
                </span>
                <span className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground tabular-nums">
                  <span>
                    ₹{effectiveFuelPrice.toFixed(0)}/L · {effectiveMileage} km/L · {commission}%
                  </span>
                  <ChevronDown
                    className={`size-4 transition-transform duration-200 ${
                      showAdvancedTransport ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {showAdvancedTransport && (
                <div className="mt-2.5 grid gap-4 rounded-2xl border border-border/60 bg-muted/20 p-3.5 md:grid-cols-3">
                  {/* Fuel Rate */}
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <Fuel className="size-3.5 shrink-0 text-primary" />
                        <span className="capitalize">{activeVehicle.fuelType} rate</span>
                      </span>
                      {customFuelPrice !== null && (
                        <button
                          type="button"
                          onClick={() => setCustomFuelPrice(null)}
                          className="text-[10px] font-semibold text-primary hover:underline"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="relative mt-2">
                      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={50}
                        max={200}
                        step={0.1}
                        value={effectiveFuelPrice}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val > 0) {
                            setCustomFuelPrice(val);
                          }
                        }}
                        aria-label={`${activeVehicle.fuelType} price per litre`}
                        className="h-9 w-full rounded-xl border border-border bg-background pr-8 pl-7 text-xs font-bold tabular-nums outline-none focus:border-primary"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                        /L
                      </span>
                    </div>
                  </div>

                  {/* Mileage Slider */}
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="flex items-center gap-1.5 truncate text-foreground">
                        <Truck className="size-3.5 shrink-0 text-primary" />
                        <span className="truncate">{activeVehicle.shortLabel} mileage</span>
                      </span>
                      <span className="shrink-0 rounded-lg bg-primary/10 px-2 py-0.5 font-extrabold text-primary tabular-nums">
                        {effectiveMileage} km/L
                      </span>
                    </div>

                    <input
                      key={vehicleId}
                      type="range"
                      min={3}
                      max={65}
                      step={1}
                      value={effectiveMileage}
                      onChange={(e) => setMileageKmL(Number(e.target.value))}
                      className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
                      aria-label="Vehicle mileage km per litre"
                    />

                    <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground tabular-nums">
                      ₹{(effectiveFuelPrice / Math.max(1, effectiveMileage)).toFixed(2)}/km (
                      {activeVehicle.fuelType})
                    </p>
                  </div>

                  {/* Commission % Slider */}
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="flex items-center gap-1.5 truncate text-foreground">
                        <Percent className="size-3.5 shrink-0 text-primary" />
                        <span className="truncate">{t("commissionRate")}</span>
                      </span>
                      <span className="shrink-0 rounded-lg bg-primary/10 px-2 py-0.5 font-extrabold text-primary tabular-nums">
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
                      className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
                      aria-label={t("commissionRate")}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* =====================================================
              14-DAY PRICE HISTORY CHART (Strictly Last 14 Calendar Days)
          ===================================================== */}
          <section className="relative mb-6 overflow-hidden rounded-3xl border border-white/70 dark:border-white/10 bg-white dark:bg-card md:bg-white/80 dark:md:bg-card/80 p-4 sm:p-6 shadow-[0_10px_35px_rgba(0,0,0,0.04)] dark:shadow-[0_10px_35px_rgba(0,0,0,0.25)] md:backdrop-blur-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                  <BarChart3 className="size-5" />
                </div>
                <div>
                  <h3 className="font-display text-base sm:text-lg font-black text-foreground">
                    {t("history14DayTitle")}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {t("historyRecordedAt")} {marketId}
                  </p>
                </div>
              </div>

              {!historyQuery.isPending && recent14DayPoints.length >= 2 && (
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="whitespace-nowrap rounded-xl border border-border/60 bg-muted/40 px-2.5 py-1 text-muted-foreground">
                    {t("avg14dLabel")}:{" "}
                    <strong className="text-foreground">{inr(avgHistoryModal)}</strong>
                  </span>
                  <span className="whitespace-nowrap rounded-xl border border-border/60 bg-muted/40 px-2.5 py-1 text-muted-foreground">
                    {t("peak14dLabel")}:{" "}
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {inr(maxHistoryModal)}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="pt-4">
              {historyQuery.isPending ? (
                <ChartSkeleton variant="bar" />
              ) : chartData.length < 2 ? (
                <div className="rounded-2xl border border-dashed border-border/80 p-8 text-center text-xs text-muted-foreground">
                  <BarChart3 className="mx-auto size-8 text-muted-foreground/60 mb-2" />
                  <p className="font-semibold text-foreground">{t("historyBuildingTitle")}</p>
                  <p className="mt-1">
                    {recent14DayPoints.length === 0
                      ? noRecentMarketPricesMessage(effectiveDistrict)
                      : lang === "mr"
                        ? `${marketId} चे मागील 14 दिवसांचे भाव जमा होत आहेत. आत्तापर्यंत ${recent14DayPoints.length} दिवसाची नोंद आहे.`
                        : lang === "hi"
                          ? `${marketId} के पिछले 14 दिनों के भाव जुड़ रहे हैं। अभी तक ${recent14DayPoints.length} दिन का रिकॉर्ड है।`
                          : `History is accumulating over the last 14 days for ${marketId}. ${recent14DayPoints.length} day recorded so far.`}
                  </p>
                </div>
              ) : (
                <Suspense fallback={<ChartSkeleton variant="bar" />}>
                  <div className="relative">
                    <MarketHistoryBarChart
                      data={chartData}
                      tooltipLabel={t("modalPrice")}
                      formatPrice={inr}
                    />
                  </div>
                </Suspense>
              )}
            </div>
          </section>

          {/* =====================================================
              PRICE PREDICTION CTA BANNER
          ===================================================== */}
          <div>
            <Link
              to="/predict"
              search={{
                crop: crop.id,
                market: marketId,
                state: effectiveState,
                district: effectiveDistrict,
              }}
              className="group relative flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-5 overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-700 via-teal-700 to-primary p-6 sm:p-7 text-white shadow-xl shadow-emerald-950/20 hover:shadow-2xl hover:scale-[1.01] transition-all duration-300"
            >
              <div className="pointer-events-none absolute -right-10 -bottom-10 size-48 rounded-full bg-white/10 blur-2xl group-hover:scale-125 transition-transform duration-700" />

              <div className="flex items-start gap-4">
                <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15 border border-white/20 backdrop-blur-md shadow-inner">
                  <Sparkles className="size-6 text-amber-300 animate-pulse" />
                </div>

                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {t("mitraForecastBadge")}
                  </div>

                  <h3 className="mt-1 font-display text-xl sm:text-2xl font-black text-white">
                    {t("predictNext7DaysFor")} {marketId}
                  </h3>

                  <p className="mt-1 text-xs sm:text-sm text-white/80 max-w-xl font-medium">
                    {t("predictBannerDesc")}
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex items-center justify-center">
                <span className="inline-flex items-center gap-2 rounded-2xl bg-white text-primary font-black text-sm px-5 py-3 shadow-lg group-hover:bg-white/95 group-hover:gap-3 transition-all">
                  <span>{t("pricePrediction")}</span>
                  <ArrowRight className="size-4 text-primary" />
                </span>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </Screen>
  );
}
