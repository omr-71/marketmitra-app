import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { buildPageHead, canonicalUrl, SITE_URL } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Screen, TopBar } from "@/components/app-shell";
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
  autoSelectVehicleForLoad,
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
  TRANSPORT_VEHICLES,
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
  localizeVehicle,
} from "@/lib/market-locale";
import { toast } from "sonner";
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  Minus,
  Plus,
  RefreshCw,
  TrendingUp,
} from "lucide-react";

function WhatsAppIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.456 5.711 1.457h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

const recentPricesTitles: Record<Lang, string> = {
  en: "Recent Prices",
  mr: "अलीकडील भाव",
  hi: "हाल के भाव",
};

const editFuelFeeLabels: Record<Lang, string> = {
  en: "Edit fuel / fee",
  mr: "इंधन / फी बदला",
  hi: "ईंधन / शुल्क बदलें",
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

function MarketDetailPage() {
  const { t, lang } = useLang();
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
  const cropDisplayName = crop.name[lang];
  const localizedMarket = localizeMarketName(marketId, lang);
  const localizedDistrict = localizeDistrict(effectiveDistrict, lang);
  const localizedState = localizeState(effectiveState, lang);
  const unitLabel = localizeUnit(crop.unit, lang);
  const unitShort = localizeUnitShort(lang);

  const loadRoadRoutes = useServerFn(getRoadRoutes);
  const loadFuelRates = useServerFn(getLiveFuelRates);

  const {
    quintals: syncedQuintals,
    memory: farmMem,
    updateMemory: updateFarmMemory,
  } = useSyncedFarmMemory();
  const [batchQty, setBatchQty] = useState(searchQty ?? syncedQuintals);
  const [vehicleId, setVehicleId] = useState<VehicleTypeId>(
    () =>
      (farmMem.vehicleId as VehicleTypeId | undefined) ??
      autoSelectVehicleForLoad(searchQty ?? syncedQuintals),
  );
  const [mileageKmL, setMileageKmL] = useState<number>(
    () => getTransportVehicle(vehicleId).defaultMileageKmL,
  );
  const [customFuelPrice, setCustomFuelPrice] = useState<number | null>(null);
  const [commission, setCommission] = useState(searchCommission ?? DEFAULT_MARKET_FEE_PERCENT);
  const [showEditFuelFee, setShowEditFuelFee] = useState(false);
  const [resolvedMarketCoords, setResolvedMarketCoords] = useState<Coords | null>(null);

  useEffect(() => {
    if (searchQty != null) {
      setBatchQty(searchQty);
    } else {
      setBatchQty(syncedQuintals);
    }
  }, [searchQty, syncedQuintals]);

  useEffect(() => {
    if (searchCommission != null) setCommission(searchCommission);
  }, [searchCommission]);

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

  // Always keep mileage synchronized with the active vehicle's default whenever vehicle changes.
  useEffect(() => {
    setMileageKmL(getTransportVehicle(vehicleId).defaultMileageKmL);
  }, [vehicleId]);

  const handleSetBatchQty = (nextQty: number) => {
    const clamped = Math.max(1, Math.min(500, Math.round(nextQty)));
    setBatchQty(clamped);
    updateFarmMemory({ quintals: clamped });
  };

  const handleSelectVehicle = (nextId: VehicleTypeId) => {
    const nextVehicle = getTransportVehicle(nextId);
    setVehicleId(nextId);
    setMileageKmL(nextVehicle.defaultMileageKmL);
    setCustomFuelPrice(null);
    updateFarmMemory({ vehicleId: nextId });
  };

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

  const baseFuelPrice =
    activeVehicle.fuelType === "petrol"
      ? (fuelQuery.data?.petrol ?? DEFAULT_PETROL_PRICE_PER_LITRE)
      : (fuelQuery.data?.diesel ?? DEFAULT_DIESEL_PRICE_PER_LITRE);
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

  // Synchronously seed from the already-loaded district Markets cache so tapping a mandi
  // opens on the exact same validated crop/variety/mandi row with ZERO ₹2,400 -> ₹1,950 jump.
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

  // Never fabricate default/benchmark prices; show skeleton while loading or unavailable if none exist.
  const activeRecord = liveRecord ?? cachedDistrictRecord;
  const priceLoading = !activeRecord && todayQuery.isPending;

  const points = historyQuery.data?.points ?? [];

  // Shared 21-day official history window (synced 1:1 with Forecast screen)
  const historyWindow = useMemo(
    () => buildRecentPriceHistoryWindow(points, activeRecord, 21),
    [points, activeRecord],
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

  // Unified single-source-of-truth math: matches Compare Markets & Mitra AI down to ₹0!
  // Never block Net-in-hand behind live fuel-rate fetch; use cached/default fuel immediately and refine seamlessly.
  const exactRoute = cachedRoute ?? roadRouteQuery.data?.routes?.[0] ?? null;
  const transportPending = Boolean(
    origin && marketCoords && !exactRoute && roadRouteQuery.isPending && !syncMarketCoords,
  );
  const fallbackKm = origin && marketCoords ? roadDistanceKm(origin, marketCoords) : null;
  const rawRoadKm = exactRoute?.distanceKm ?? fallbackKm;
  const roadKm = normalizeRouteDistanceKm(rawRoadKm);

  const netResult = useMemo(
    () =>
      calculateMarketNet({
        modalPrice: activeRecord?.modalPrice ?? 0,
        quintals: batchQty,
        distanceKm: roadKm,
        vehicleId,
        trips: 1,
        fuelPricePerLitre: effectiveFuelPrice,
        mileageKmPerLitre: effectiveMileage,
        feePercent: commission,
        durationMin: exactRoute?.durationMin ?? null,
        isExactRoute: Boolean(exactRoute?.exact),
      }),
    [
      activeRecord?.modalPrice,
      batchQty,
      roadKm,
      vehicleId,
      effectiveFuelPrice,
      effectiveMileage,
      commission,
      exactRoute?.durationMin,
      exactRoute?.exact,
    ],
  );

  const transport = netResult.transport;
  const grossValue = netResult.grossValue;
  const transportDeduction = netResult.transportCost;
  const commissionCost = netResult.marketFee;
  const netProfit = netResult.netInHand;
  const netPerQuintal = netResult.netPerQuintal;

  // Smart next-best action: compare net vs nearest local mandi in the cached scoped pool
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
          quintals: batchQty,
          distanceKm: dKm,
          vehicleId,
          trips: 1,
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
    const delta = netProfit - nearest.net;
    if (delta <= 100) return null;
    const nearestName = localizeMarketName(nearest.rec.market, lang);
    return lang === "mr"
      ? `${localizedMarket} मध्ये ${nearestName} पेक्षा ${inr(delta)} जास्त निव्वळ कमाई (इंधन व फी वजा)`
      : lang === "hi"
        ? `${localizedMarket} में ${nearestName} से ${inr(delta)} ज़्यादा शुद्ध कमाई (ईंधन व शुल्क बाद)`
        : `${localizedMarket} earns +${inr(delta)} more than ${nearestName} local after fuel & fee`;
  }, [
    activeRecord,
    origin,
    queryClient,
    crop.commodity,
    effectiveState,
    effectiveDistrict,
    batchQty,
    vehicleId,
    effectiveFuelPrice,
    effectiveMileage,
    commission,
    netProfit,
    localizedMarket,
    lang,
  ]);

  // 24h price change: render badge ONLY once real trend data is available (no empty placeholder pill)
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

  const avgHistoryModal = historyWindow.avgModal ?? activeRecord?.modalPrice ?? 0;

  const maxHistoryModal = historyWindow.highModal ?? activeRecord?.maxPrice ?? 0;

  const handleShareWhatsApp = () => {
    if (!activeRecord) return;
    const cropShare =
      cropDisplayName.toLowerCase() === crop.commodity.toLowerCase()
        ? cropDisplayName
        : `${cropDisplayName} (${crop.commodity})`;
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
      trendDescription = `${formatSignedInr(trend.diff)} ↗ ${lang === "mr" ? "भाव वाढला" : lang === "hi" ? "भाव बढ़ा" : "Up"}`;
    } else if (trend?.direction === "down") {
      trendDescription = `${formatSignedInr(trend.diff)} ↘ ${lang === "mr" ? "भाव घसरला" : lang === "hi" ? "भाव गिरा" : "Down"}`;
    }

    let message = "";

    if (lang === "mr") {
      message = [
        `📊 *MarketMitra - बाजार समिती भाव रिपोर्ट*`,
        `──────────────────────`,
        `📍 *बाजार समिती:* ${localizedMarket} (${localizedDistrict}, ${localizedState})`,
        `🌾 *पीक:* ${cropDisplayName}`,
        `🏷️ *वाण:* ${varietyDisplay}`,
        ``,
        `💰 *बाजारभाव (₹/क्विंटल):*`,
        `• *सर्वसाधारण भाव:* ₹${activeRecord.modalPrice.toLocaleString("en-IN")}`,
        `• *किमान भाव:* ₹${activeRecord.minPrice.toLocaleString("en-IN")}`,
        `• *कमाल भाव:* ₹${activeRecord.maxPrice.toLocaleString("en-IN")}`,
        ``,
        `📈 *भावाचा कल:*`,
        `• 24 तासांचा बदल: ${trendDescription}`,
        `• सरासरी: ₹${avgHistoryModal.toLocaleString("en-IN")}/क्विंटल`,
        `• कमाल: ₹${maxHistoryModal.toLocaleString("en-IN")}/क्विंटल`,
        ``,
        `🔗 *ताजे बाजारभाव पहा:*`,
        `${shareUrl}`,
        `──────────────────────`,
        `_MarketMitra — शेतकऱ्यांसाठी ताजे बाजार समिती भाव_`,
      ].join("\n");
    } else if (lang === "hi") {
      message = [
        `📊 *MarketMitra - कृषि उपज मंडी भाव रिपोर्ट*`,
        `──────────────────────`,
        `📍 *मंडी:* ${localizedMarket} (${localizedDistrict}, ${localizedState})`,
        `🌾 *फसल:* ${cropDisplayName}`,
        `🏷️ *किस्म:* ${varietyDisplay}`,
        ``,
        `💰 *मंडी भाव (₹/क्विंटल):*`,
        `• *मॉडल भाव:* ₹${activeRecord.modalPrice.toLocaleString("en-IN")}`,
        `• *न्यूनतम भाव:* ₹${activeRecord.minPrice.toLocaleString("en-IN")}`,
        `• *अधिकतम भाव:* ₹${activeRecord.maxPrice.toLocaleString("en-IN")}`,
        ``,
        `📈 *भाव का रुझान:*`,
        `• 24 घंटे का बदलाव: ${trendDescription}`,
        `• औसत: ₹${avgHistoryModal.toLocaleString("en-IN")}/क्विंटल`,
        `• अधिकतम: ₹${maxHistoryModal.toLocaleString("en-IN")}/क्विंटल`,
        ``,
        `🔗 *ताज़ा मंडी भाव देखें:*`,
        `${shareUrl}`,
        `──────────────────────`,
        `_MarketMitra — किसानों के लिए ताज़ा मंडी भाव_`,
      ].join("\n");
    } else {
      message = [
        `📊 *MarketMitra APMC Market Rate Report*`,
        `──────────────────────`,
        `📍 *Market:* ${localizedMarket} (${localizedDistrict}, ${localizedState})`,
        `🌾 *Crop:* ${cropShare}`,
        `🏷️ *Variety:* ${varietyDisplay}`,
        ``,
        `💰 *Auction Rates (₹/quintal):*`,
        `• *Modal Price:* ₹${activeRecord.modalPrice.toLocaleString("en-IN")}`,
        `• *Min Rate:* ₹${activeRecord.minPrice.toLocaleString("en-IN")}`,
        `• *Max Rate:* ₹${activeRecord.maxPrice.toLocaleString("en-IN")}`,
        ``,
        `📈 *Price Trend:*`,
        `• 24h Change: ${trendDescription}`,
        `• Avg: ₹${avgHistoryModal.toLocaleString("en-IN")}/quintal`,
        `• High: ₹${maxHistoryModal.toLocaleString("en-IN")}/quintal`,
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
          title={localizedMarket}
          subtitle={`${cropDisplayName} · ${localizedDistrict}`}
          back="/markets"
          action={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="press inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-sans text-xs font-medium text-emerald-700 dark:text-emerald-400 backdrop-blur-md hover:bg-emerald-500/20 shadow-2xs transition-all"
                title="Share via WhatsApp"
                aria-label="Share via WhatsApp"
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

        {/* Desktop-only breadcrumb header row (>= 1024px) */}
        <header className="mb-5 hidden items-center justify-between gap-4 border-b border-border/60 pb-4 dark:border-white/[0.08] lg:flex">
          <div className="min-w-0">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
            >
              <Link
                to="/markets"
                search={{ crop: crop.id, qty: batchQty }}
                className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
              >
                <span>← {t("markets")}</span>
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate font-semibold text-foreground">{localizedMarket}</span>
            </nav>
            <h1 className="mt-1 truncate font-display text-2xl font-extrabold tracking-tight text-foreground">
              {localizedMarket}
            </h1>
            <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
              {cropDisplayName} · {localizedDistrict}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              disabled={!activeRecord}
              className="press inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 font-sans text-xs font-semibold text-emerald-700 transition-all hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
              title="Share via WhatsApp"
              aria-label="Share via WhatsApp"
            >
              <WhatsAppIcon className="size-3.5 fill-current" />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void todayQuery.refetch();
                void historyQuery.refetch();
              }}
              className="press grid size-10 place-items-center rounded-xl border border-slate-200/90 bg-white text-foreground shadow-2xs transition-all hover:border-emerald-500/35 hover:bg-emerald-50/50 dark:border-white/10 dark:bg-[#141A17] dark:hover:bg-[#1C2420]"
              aria-label={t("retry")}
            >
              <RefreshCw
                className={`size-4 ${
                  todayQuery.isFetching || historyQuery.isFetching ? "animate-spin" : ""
                }`}
              />
            </button>
          </div>
        </header>

        <div className="relative mx-auto max-w-3xl px-0 pt-0 pb-12 space-y-4 lg:max-w-none lg:space-y-5">
          {/* =====================================================
              1. SIMPLE PRICE CARD (Modal + 24h Change, Min & Max)
          ===================================================== */}
          {priceLoading ? (
            <section
              className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6"
              role="status"
              aria-busy="true"
            >
              <span className="sr-only">Loading market rate</span>
              <div className="flex items-baseline gap-3">
                <Shimmer className="h-11 w-40 rounded-xl" />
                <Shimmer className="h-5 w-20 rounded-lg" />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-4 border-t border-border/50 pt-4">
                <Shimmer className="h-6 w-28 rounded-lg" />
                <Shimmer className="h-6 w-28 rounded-lg" />
              </div>
            </section>
          ) : !activeRecord ? (
            <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6">
              <UnavailableState onRetry={() => void todayQuery.refetch()} />
            </section>
          ) : (
            <>
              <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#141A17]">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-2 lg:gap-x-3.5">
                  <span className="font-display text-4xl font-black tracking-tight text-foreground dark:text-[#34D399] tabular-nums sm:text-5xl">
                    {inr(activeRecord.modalPrice)}
                  </span>
                  <span className="font-sans text-sm font-medium text-muted-foreground lg:text-[15px]">
                    / {unitLabel}
                  </span>

                  {trend ? (
                    trend.direction === "up" ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2.5 py-0.5 font-sans text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-400 lg:ml-1 lg:px-3 lg:py-1 lg:font-semibold">
                        {formatSignedInr(trend.diff)}
                      </span>
                    ) : trend.direction === "down" ? (
                      <span className="inline-flex items-center rounded-full bg-rose-500/12 px-2.5 py-0.5 font-sans text-xs font-medium text-rose-700 tabular-nums dark:text-rose-400 lg:ml-1 lg:px-3 lg:py-1 lg:font-semibold">
                        {formatSignedInr(trend.diff)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 font-sans text-xs font-medium text-muted-foreground lg:ml-1 lg:px-3 lg:py-1">
                        {t("benchmarkStable")}
                      </span>
                    )
                  ) : null}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-4 border-t border-border/50 pt-4">
                  <div className="flex items-baseline justify-between sm:justify-start sm:gap-2">
                    <span className="font-sans text-xs font-medium text-muted-foreground">
                      {t("minPrice")}
                    </span>
                    <span className="font-display text-base font-bold text-foreground tabular-nums sm:text-lg">
                      {inr(activeRecord.minPrice)}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between border-l border-border/50 pl-4 sm:justify-start sm:gap-2">
                    <span className="font-sans text-xs font-medium text-muted-foreground">
                      {t("maxPrice")}
                    </span>
                    <span className="font-display text-base font-bold text-foreground tabular-nums sm:text-lg">
                      {inr(activeRecord.maxPrice)}
                    </span>
                  </div>
                </div>
              </section>

              {/* =====================================================
                  2. CLEAN PROFIT CALCULATOR CARD (No Nested Boxes, No Sliders)
              ===================================================== */}
              <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#141A17]">
                {/* Net in Hand Top Strip */}
                <div className="flex items-center justify-between gap-3 border-b border-emerald-500/20 bg-emerald-500/10 px-5 py-4 dark:border-[#22C55E]/25 dark:bg-[#10261B] sm:px-6">
                  <div className="min-w-0">
                    <p className="font-sans text-xs font-medium text-emerald-800 dark:text-[#9AA8A0] lg:text-xs lg:font-semibold lg:leading-snug lg:text-emerald-950 dark:lg:text-emerald-200">
                      {t("netInHand")}
                    </p>
                    {transportPending ? (
                      <Shimmer className="mt-1 h-4 w-24 rounded-md" />
                    ) : (
                      <p className="mt-0.5 font-sans text-xs font-medium text-emerald-700/80 tabular-nums dark:text-[#34D399]/85 lg:mt-1 lg:text-[13px] lg:font-semibold lg:leading-snug lg:text-emerald-900 dark:lg:text-emerald-300">
                        {inr(netPerQuintal)} / {unitLabel}
                      </p>
                    )}
                  </div>
                  {transportPending ? (
                    <Shimmer className="h-9 w-28 shrink-0 rounded-xl" />
                  ) : (
                    <p className="shrink-0 font-display text-3xl font-black tracking-tight text-emerald-700 tabular-nums dark:text-[#34D399] sm:text-4xl">
                      {inr(netProfit)}
                    </p>
                  )}
                </div>

                <div className="space-y-4 p-5 sm:p-6">
                  {/* Compact Quantity Stepper */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-sans text-sm font-medium text-foreground">
                      {t("batchLabel")}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSetBatchQty(batchQty - 5)}
                        className="press grid size-8 place-items-center rounded-xl border border-border/70 bg-background text-foreground hover:bg-muted dark:border-white/10 dark:bg-[#1C2420]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="size-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={batchQty}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val)) {
                            handleSetBatchQty(val);
                          }
                        }}
                        aria-label={`${t("batchLabel")} in ${crop.unit}`}
                        className="h-8 w-14 rounded-xl border border-border/70 bg-background text-center font-sans text-sm font-semibold tabular-nums outline-none focus:border-primary dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSetBatchQty(batchQty + 5)}
                        className="press grid size-8 place-items-center rounded-xl border border-border/70 bg-background text-foreground hover:bg-muted dark:border-white/10 dark:bg-[#1C2420]"
                        aria-label="Increase quantity"
                      >
                        <Plus className="size-3.5" />
                      </button>
                      <span className="pl-0.5 font-sans text-xs font-medium text-muted-foreground">
                        {unitLabel}
                      </span>
                    </div>
                  </div>

                  {/* Slim 4-Pill Vehicle Selector */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {TRANSPORT_VEHICLES.map((vehicle) => {
                      const active = vehicle.id === vehicleId;
                      return (
                        <button
                          key={vehicle.id}
                          type="button"
                          onClick={() => handleSelectVehicle(vehicle.id)}
                          className={`press rounded-xl border px-2 py-2 text-center font-sans text-xs font-medium transition-all ${
                            active
                              ? "border-primary bg-primary text-primary-foreground shadow-2xs dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#F2F5F3] dark:shadow-none"
                              : "border-border/60 bg-background/80 text-foreground hover:border-primary/40 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                          }`}
                        >
                          {localizeVehicle(vehicle.id, lang)}
                        </button>
                      );
                    })}
                  </div>

                  {/* Clean 3-Line Summary Table */}
                  <dl className="divide-y divide-border/50 border-t border-border/50 pt-1 text-sm">
                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="min-w-0 font-sans font-normal text-muted-foreground">
                        {t("grossValue")}{" "}
                        <span className="tabular-nums">
                          ({batchQty} {unitShort} × {inr(activeRecord.modalPrice)})
                        </span>
                      </dt>
                      <dd className="shrink-0 font-display font-bold text-foreground tabular-nums">
                        {inr(grossValue)}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="min-w-0 font-sans font-normal text-muted-foreground">
                        {t("transport")}{" "}
                        <span className="tabular-nums">
                          (
                          {transportPending
                            ? localizeVehicle(activeVehicle.id, lang)
                            : transport
                              ? `${transport.isExactRoute ? "" : "~"}${transport.distanceKm} km · ${localizeVehicle(activeVehicle.id, lang)}`
                              : localizeVehicle(activeVehicle.id, lang)}
                          )
                        </span>
                      </dt>
                      <dd className="shrink-0 font-display font-bold text-amber-600 tabular-nums dark:text-amber-400">
                        {transportPending ? (
                          <span
                            className="inline-block h-4 w-14 animate-pulse rounded-md bg-muted align-middle dark:bg-[#1C2420]"
                            aria-hidden="true"
                          />
                        ) : transport ? (
                          `-${inr(transportDeduction)}`
                        ) : (
                          "—"
                        )}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="min-w-0 font-sans font-normal text-muted-foreground">
                        {t("mandiFee")} <span className="tabular-nums">({commission}%)</span>
                      </dt>
                      <dd className="shrink-0 font-display font-bold text-muted-foreground tabular-nums">
                        -{inr(commissionCost)}
                      </dd>
                    </div>
                  </dl>

                  {/* Smart Next-Best Action Hint */}
                  {localComparisonHint && (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200">
                      <TrendingUp className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{localComparisonHint}</span>
                    </div>
                  )}

                  {/* Tiny Edit Fuel / Fee Toggle + 3 Side-by-Side Number Inputs */}
                  <div className="border-t border-border/50 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowEditFuelFee((open) => !open)}
                      aria-expanded={showEditFuelFee}
                      className="press inline-flex items-center gap-1 font-sans text-xs font-medium text-primary hover:underline dark:text-[#34D399]"
                    >
                      <span>{editFuelFeeLabels[lang]}</span>
                      <ChevronDown
                        className={`size-3.5 transition-transform duration-200 ${
                          showEditFuelFee ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {showEditFuelFee && (
                      <div className="mt-3 grid grid-cols-3 gap-2.5">
                        <label className="block min-w-0">
                          <span className="block font-sans text-[11px] font-medium text-muted-foreground">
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
                              if (Number.isFinite(val) && val > 0) {
                                setCustomFuelPrice(val);
                              }
                            }}
                            className="mt-1 h-9 w-full rounded-xl border border-border/80 bg-background px-2.5 font-sans text-sm font-medium tabular-nums outline-none focus:border-primary dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                          />
                        </label>

                        <label className="block min-w-0">
                          <span className="block font-sans text-[11px] font-medium text-muted-foreground">
                            {t("mileageKmL")}
                          </span>
                          <input
                            key={vehicleId}
                            type="number"
                            min={1}
                            max={100}
                            step={1}
                            value={effectiveMileage}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (Number.isFinite(val) && val >= 1) {
                                setMileageKmL(val);
                              }
                            }}
                            className="mt-1 h-9 w-full rounded-xl border border-border/80 bg-background px-2.5 font-sans text-sm font-medium tabular-nums outline-none focus:border-primary dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                          />
                        </label>

                        <label className="block min-w-0">
                          <span className="block font-sans text-[11px] font-medium text-muted-foreground">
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
                              if (Number.isFinite(val) && val >= 0 && val <= 10) {
                                setCommission(val);
                              }
                            }}
                            className="mt-1 h-9 w-full rounded-xl border border-border/80 bg-background px-2.5 font-sans text-sm font-medium tabular-nums outline-none focus:border-primary dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}

          {/* =====================================================
              3. READABLE PRICE HISTORY CHART
          ===================================================== */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#141A17]">
            <div>
              <h3 className="font-display text-base font-bold text-foreground sm:text-lg">
                {recentPricesTitles[lang]}
              </h3>
              {!historyQuery.isPending && recentHistoryPoints.length >= 2 && (
                <p className="mt-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                  {t("avgShort")} {inr(avgHistoryModal)} · {t("highShort")} {inr(maxHistoryModal)}
                </p>
              )}
            </div>

            <div className="pt-2">
              {historyQuery.isPending ? (
                <div className="mt-2 flex h-36 items-center justify-center rounded-2xl border border-border/50 bg-muted/25 text-xs font-medium text-muted-foreground">
                  {t("loading")}
                </div>
              ) : chartData.length < 2 ? (
                <div className="mt-2 rounded-2xl border border-dashed border-border/70 p-5 text-center text-xs text-muted-foreground">
                  <BarChart3 className="mx-auto mb-1.5 size-6 text-muted-foreground/60" />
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
                      : lang === "mr"
                        ? `${localizedMarket} साठी आत्तापर्यंत ${recentHistoryPoints.length} दिवसाची नोंद उपलब्ध आहे.`
                        : lang === "hi"
                          ? `${localizedMarket} के लिए अभी तक ${recentHistoryPoints.length} दिन का रिकॉर्ड उपलब्ध है।`
                          : `${recentHistoryPoints.length} day recorded so far for ${localizedMarket}.`}
                  </p>
                </div>
              ) : (
                <Suspense fallback={<ChartSkeleton variant="bar" />}>
                  <MarketHistoryBarChart
                    data={chartData}
                    tooltipLabel={t("modalPrice")}
                    formatPrice={inr}
                  />
                </Suspense>
              )}
            </div>
          </section>

          {/* =====================================================
              4. COMPACT FORECAST BANNER (1–2 lines + arrow button)
          ===================================================== */}
          <Link
            to="/predict"
            search={{
              crop: crop.id,
              market: marketId,
              state: effectiveState,
              district: effectiveDistrict,
            }}
            className="group flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-emerald-700 via-teal-700 to-primary px-5 py-4 text-white shadow-md transition-all hover:opacity-95"
          >
            <div className="flex min-w-0 items-center gap-3">
              <TrendingUp className="size-5 shrink-0 text-emerald-200" />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white sm:text-base">
                  {t("pricePrediction")}
                </p>
                <p className="truncate font-sans text-xs font-medium text-white/80">
                  {t("predictNext7DaysFor")} {localizedMarket}
                </p>
              </div>
            </div>

            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-primary shadow-xs transition-transform group-hover:translate-x-0.5">
              <ArrowRight className="size-4" />
            </span>
          </Link>
        </div>
      </div>
    </Screen>
  );
}
