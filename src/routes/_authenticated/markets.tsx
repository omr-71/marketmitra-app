import { createFileRoute, Link } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Screen } from "@/components/app-shell";
import { navBridge } from "@/components/navigation/NavContext";
import { buildPageHead } from "@/lib/seo";
import { Reveal } from "@/components/reveal";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops, findCrop, type Crop, type Lang } from "@/lib/crops";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import { recordMitraActivity } from "@/lib/mitraActivity";
import { useLocationContext } from "@/lib/location";
import { marketDistrictMatches } from "@/lib/market-district";
import { istToday, marketRecordAgeDays } from "@/lib/market-freshness";
import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  autoSelectVehicleForLoad,
  calculateMarketNet,
  normalizeRouteDistanceKm,
} from "@/lib/market-math";
import { fetchPriceHistory } from "@/lib/market.functions";
import {
  latestRollingPerMarket,
  prefetchCommonCrops,
  readCachedFuelRates,
  readCachedRoadRoute,
  scopedMarketPricesQuery,
  writeCachedFuelRates,
  writeCachedRoadRoutes,
  type CachedRoadRoute,
} from "@/lib/market-queries";
import type { AggregateResult, MarketScope, PriceRecord } from "@/lib/market-types";
import { useServerFn } from "@tanstack/react-start";
import {
  locateMarketSyncWithMeta,
  lookupDistrictCoords,
  type MarketCoordMatch,
} from "@/lib/market-geo";
import {
  getTransportVehicle,
  roadDistanceKm,
  type Coords,
  type TransportEstimate,
} from "@/lib/transport";
import { getLiveFuelRates, getRoadRoutes } from "@/lib/transport.functions";
import { inr } from "@/lib/format";
import {
  formatCompactMandiName,
  formatShortChartDate,
  localizeDistrict,
  localizeMarketName,
  localizeState,
  localizeUnitShort,
} from "@/lib/market-locale";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Info,
  MapPin,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

const searchSchema = z.object({
  crop: z.string().catch("onion"),
  qty: z.number().min(1).max(500).optional().catch(undefined),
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

const GEO_LIMIT = 10;
const NEARBY_RADIUS_KM = 220;
const PAGE_CHUNK = 30;
const FRESH_WINDOW_DAYS = 3;

type SortMode = "profit" | "distance" | "price" | "trend";

const SORT_OPTIONS: readonly { id: SortMode; label: Record<Lang, string> }[] = [
  { id: "profit", label: { en: "Best Net", mr: "सर्वोत्तम", hi: "बेस्ट नेट" } },
  { id: "distance", label: { en: "Nearest", mr: "जवळचा", hi: "नज़दीकी" } },
  { id: "price", label: { en: "Highest", mr: "सर्वाधिक", hi: "उच्चतम" } },
  { id: "trend", label: { en: "Trend", mr: "कल", hi: "रुझान" } },
];

function isFreshAuctionDate(isoDate: string): boolean {
  const age = marketRecordAgeDays(isoDate);
  return age !== null && age >= 0 && age <= FRESH_WINDOW_DAYS;
}

function normalizeStateKey(state: string): string {
  const token = state.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (token === "chattisgarh") return "chhattisgarh";
  if (token === "uttrakhand") return "uttarakhand";
  if (token === "pondicherry") return "puducherry";
  if (token === "orissa") return "odisha";
  if (token === "delhi") return "nctofdelhi";
  if (token === "jammukashmir") return "jammuandkashmir";
  return token;
}

function sameState(a: string, b: string): boolean {
  const left = normalizeStateKey(a);
  const right = normalizeStateKey(b);
  return Boolean(left && right && left === right);
}

const UI_COPY: Record<
  Lang,
  {
    back: string;
    todaysBestProfit: string;
    vsAvg: string;
    bestBadge: string;
    netShort: string;
    modalShort: string;
    nearby: string;
    stateShort: string;
    allShort: string;
    nearbyDistricts: string;
    moreIn: (state: string) => string;
    acrossIndia: string;
    earlierReports: string;
    noDistrictExpanded: (district: string) => string;
    showMore: (remaining: number) => string;
    sugarcaneNote: string;
  }
> = {
  en: {
    back: "Crops",
    todaysBestProfit: "BEST NET RETURN",
    vsAvg: "vs avg",
    bestBadge: "#1 Best",
    netShort: "Net",
    modalShort: "Modal",
    nearby: "Nearby",
    stateShort: "State",
    allShort: "All",
    nearbyDistricts: "Nearby districts",
    moreIn: (st) => `More in ${st}`,
    acrossIndia: "Across India",
    earlierReports: "Earlier reports",
    noDistrictExpanded: (dist) =>
      `No active APMC listings in ${dist} — showing verified markets nearby.`,
    showMore: (rem) => `Show more (${rem} more)`,
    sugarcaneNote:
      "Sugarcane is mostly sold directly to sugar mills on government FRP rates rather than daily APMC auctions.",
  },
  mr: {
    back: "पिके",
    todaysBestProfit: "सर्वोत्तम निव्वळ नफा",
    vsAvg: "सरासरीपेक्षा",
    bestBadge: "सर्वोत्तम",
    netShort: "निव्वळ",
    modalShort: "भाव",
    nearby: "जवळपास",
    stateShort: "राज्य",
    allShort: "सर्व",
    nearbyDistricts: "जवळचे जिल्हे",
    moreIn: (st) => `${st} मधील इतर बाजार`,
    acrossIndia: "भारतातील इतर बाजार",
    earlierReports: "पूर्वीच्या नोंदी",
    noDistrictExpanded: (dist) =>
      `${dist} जिल्ह्यात बाजारभाव उपलब्ध नाहीत — जवळपासचे अधिकृत बाजारभाव दाखवत आहोत.`,
    showMore: (rem) => `आणखी दाखवा (${rem} शिल्लक)`,
    sugarcaneNote:
      "ऊस बहुतांश साखर कारखान्यांना सरकारी FRP दराने थेट विकला जातो, त्यामुळे APMC लिलाव नोंदी कमी असतात.",
  },
  hi: {
    back: "फसलें",
    todaysBestProfit: "सर्वश्रेष्ठ शुद्ध नफा",
    vsAvg: "औसत से",
    bestBadge: "बेस्ट",
    netShort: "शुद्ध",
    modalShort: "भाव",
    nearby: "आस-पास",
    stateShort: "राज्य",
    allShort: "सभी",
    nearbyDistricts: "नज़दीकी ज़िले",
    moreIn: (st) => `${st} के अन्य मार्केट`,
    acrossIndia: "भारत के अन्य मार्केट",
    earlierReports: "पुरानी रिपोर्ट",
    noDistrictExpanded: (dist) =>
      `${dist} ज़िले में बाजारभाव उपलब्ध नहीं हैं — आस-पास के प्रमाणित मार्केट दिखाए जा रहे हैं।`,
    showMore: (rem) => `और दिखाएं (${rem} बाकी)`,
    sugarcaneNote:
      "गन्ना ज़्यादातर सीधे चीनी मिलों को सरकारी FRP दर पर बेचा जाता है, इसलिए APMC मार्केट नीलामी कम होती है।",
  },
};

function MarketsPage() {
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
  const { crop: cropId, qty, district: searchDistrict, state: searchState } = Route.useSearch();
  const { location } = useLocationContext();

  const currentDistrict = searchDistrict || location?.district || "Nashik";
  const currentState = searchState || location?.state || "Maharashtra";

  const crop = findCrop(cropId) ?? crops[0]!;
  const copy = UI_COPY[lang];
  const unitShort = localizeUnitShort(lang);

  const loadRoadRoutes = useServerFn(getRoadRoutes);
  const loadFuelRates = useServerFn(getLiveFuelRates);

  const { quintals: syncedQty } = useSyncedFarmMemory();
  const [query, setQuery] = useState("");
  const [batchQty, setBatchQty] = useState(qty ?? syncedQty);
  const [commission] = useState(DEFAULT_MARKET_FEE_PERCENT);
  const [sortBy, setSortBy] = useState<SortMode>("profit");
  const [scope, setScope] = useState<MarketScope>("district");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_CHUNK);
  const [showEarlierReports, setShowEarlierReports] = useState(false);

  useEffect(() => {
    setBatchQty(qty ?? syncedQty);
  }, [qty, syncedQty]);

  useEffect(() => {
    setScope("district");
    setVisibleLimit(PAGE_CHUNK);
    setShowEarlierReports(false);
    recordMitraActivity({
      kind: "market",
      key: `market-compare:${crop.name.en}:${currentDistrict}`,
      crop: crop.name.en,
      place: currentDistrict,
    });
  }, [crop.id, crop.name.en, currentDistrict, currentState]);

  useEffect(() => {
    setVisibleLimit(PAGE_CHUNK);
    setShowEarlierReports(false);
  }, [scope, sortBy, query]);

  const activeVehicleId = autoSelectVehicleForLoad(batchQty);
  const defaultVehicle = useMemo(() => getTransportVehicle(activeVehicleId), [activeVehicleId]);

  const cachedFuel = useMemo(
    () => readCachedFuelRates(currentState, currentDistrict),
    [currentState, currentDistrict],
  );

  const fuelQuery = useQuery({
    queryKey: ["live-fuel-rates", currentState, currentDistrict],
    queryFn: async () => {
      const res = await loadFuelRates({
        data: {
          state: currentState,
          district: currentDistrict,
        },
      });
      if (res && Number.isFinite(res.diesel) && Number.isFinite(res.petrol)) {
        writeCachedFuelRates(currentState, currentDistrict, res);
      }
      return res;
    },
    initialData: cachedFuel ?? undefined,
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });

  const effectiveFuelPrice = fuelQuery.data?.diesel ?? DEFAULT_DIESEL_PRICE_PER_LITRE;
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

  useEffect(() => {
    return prefetchCommonCrops(queryClient, {
      state: currentState,
      district: currentDistrict,
      extraCommodities: [crop.commodity],
    });
  }, [queryClient, currentState, currentDistrict, crop.commodity]);

  const priceQuery = useQuery(
    scopedMarketPricesQuery({
      commodity: crop.commodity,
      state: currentState,
      district: currentDistrict,
      userLat: location?.latitude ?? null,
      userLon: location?.longitude ?? null,
    }),
  );

  const result = priceQuery.data ?? null;
  const isInitialLoading = priceQuery.isPending && !result;

  const allNationalRecords = useMemo<PriceRecord[]>(() => {
    if (!result?.records?.length) return [];
    const rolling = latestRollingPerMarket(result.records);
    // Deduplicate same mandi + price (e.g. duplicate Lasalgaon ₹1,850 rows) keeping latest date / highest arrival
    const bestBySig = new Map<string, PriceRecord>();
    for (const r of rolling) {
      const mKey = formatCompactMandiName(r.market, "en")
        .replace(/[^a-z0-9]+/gi, " ")
        .trim()
        .toLowerCase();
      const sig = `${mKey}|${Math.round(r.modalPrice)}`;
      const existing = bestBySig.get(sig);
      if (!existing) {
        bestBySig.set(sig, r);
      } else {
        const isNewer = r.date > existing.date;
        const isSameDateHigherArrival =
          r.date === existing.date && (r.arrival ?? -1) > (existing.arrival ?? -1);
        if (isNewer || isSameDateHigherArrival) {
          bestBySig.set(sig, r);
        }
      }
    }
    return [...bestBySig.values()];
  }, [result]);

  const origin = useMemo<Coords | null>(
    () =>
      location?.latitude != null && location?.longitude != null
        ? {
            latitude: location.latitude,
            longitude: location.longitude,
          }
        : lookupDistrictCoords(currentDistrict),
    [location?.latitude, location?.longitude, currentDistrict],
  );

  const buckets = useMemo(() => {
    const districtList: PriceRecord[] = [];
    const nearbyList: Array<{ record: PriceRecord; km: number }> = [];
    const stateList: PriceRecord[] = [];

    for (const r of allNationalRecords) {
      const inState = sameState(r.state, currentState);
      const inDistrict = inState && marketDistrictMatches(r.district, currentDistrict);
      if (inState) stateList.push(r);
      if (inDistrict) {
        districtList.push(r);
        continue;
      }
      if (origin) {
        const match = locateMarketSyncWithMeta(r.market, r.district, r.state);
        const coords = match?.coords ?? lookupDistrictCoords(r.district);
        if (coords) {
          const km = roadDistanceKm(origin, coords);
          if (km <= NEARBY_RADIUS_KM) {
            nearbyList.push({ record: r, km });
          }
        }
      }
    }

    nearbyList.sort((a, b) => a.km - b.km);
    const nearbyRecords = nearbyList.map((item) => item.record);
    const nearbyKeys = new Set(
      nearbyRecords.map((r) => `${r.state}|${r.district}|${r.market}|${r.variety ?? ""}`),
    );
    const districtKeys = new Set(
      districtList.map((r) => `${r.state}|${r.district}|${r.market}|${r.variety ?? ""}`),
    );
    const moreInStateRecords = stateList.filter((r) => {
      const k = `${r.state}|${r.district}|${r.market}|${r.variety ?? ""}`;
      return !districtKeys.has(k) && !nearbyKeys.has(k);
    });
    const outOfStateRecords = allNationalRecords.filter((r) => {
      const k = `${r.state}|${r.district}|${r.market}|${r.variety ?? ""}`;
      return !sameState(r.state, currentState) && !nearbyKeys.has(k);
    });

    return {
      district: districtList,
      nearby: nearbyRecords,
      state: stateList,
      moreInState: moreInStateRecords,
      outOfState: outOfStateRecords,
      india: allNationalRecords,
    };
  }, [allNationalRecords, currentState, currentDistrict, origin]);

  const autoExpanded = scope === "district" && !query.trim() && buckets.district.length < 5;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchQuery = (r: PriceRecord) =>
      !q ||
      r.market.toLowerCase().includes(q) ||
      r.district.toLowerCase().includes(q) ||
      r.state.toLowerCase().includes(q) ||
      formatCompactMandiName(r.market, lang).toLowerCase().includes(q) ||
      localizeMarketName(r.market, lang).toLowerCase().includes(q) ||
      localizeDistrict(r.district, lang).toLowerCase().includes(q) ||
      localizeState(r.state, lang).toLowerCase().includes(q);

    if (q) return buckets.india.filter(matchQuery);
    if (scope === "nearby") return buckets.nearby;
    if (scope === "state") return buckets.state;
    if (scope === "india") return buckets.india;

    if (buckets.district.length >= 5) return buckets.district;
    const expanded: PriceRecord[] = [
      ...buckets.district,
      ...buckets.nearby,
      ...buckets.moreInState,
    ];
    if (buckets.state.length <= 2) expanded.push(...buckets.outOfState);
    return expanded;
  }, [buckets, scope, query, lang]);

  const syncCoordMeta = useMemo(() => {
    const out: Record<string, MarketCoordMatch> = {};
    for (const record of visible) {
      const hit = locateMarketSyncWithMeta(record.market, record.district, record.state);
      if (hit) {
        out[record.market] = hit;
      } else {
        const fallback = lookupDistrictCoords(record.district);
        if (fallback) {
          out[record.market] = { coords: fallback, precision: "centroid" };
        }
      }
    }
    return out;
  }, [visible]);

  const cachedRoutesByMarket = useMemo(() => {
    const map: Record<string, CachedRoadRoute> = {};
    if (!origin) return map;
    for (const record of visible) {
      const hit = readCachedRoadRoute(origin, record.market);
      if (hit) map[record.market] = hit;
    }
    return map;
  }, [origin, visible]);

  const geoTargets = visible.slice(0, GEO_LIMIT);
  const uncachedExactDestinations = useMemo(() => {
    if (!origin) return [];
    const list: Array<{ id: string; latitude: number; longitude: number }> = [];
    for (const record of geoTargets) {
      if (cachedRoutesByMarket[record.market]) continue;
      const match = syncCoordMeta[record.market];
      if (!match || match.precision !== "exact") continue;
      list.push({
        id: record.market,
        latitude: match.coords.latitude,
        longitude: match.coords.longitude,
      });
    }
    return list;
  }, [origin, geoTargets, cachedRoutesByMarket, syncCoordMeta]);

  const routeSignature = origin
    ? `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}|${uncachedExactDestinations
        .map((d) => `${d.id}:${d.latitude.toFixed(3)},${d.longitude.toFixed(3)}`)
        .join(";")}`
    : "";

  const warmedRouteSigRef = useRef<string>("");
  useEffect(() => {
    if (!origin || uncachedExactDestinations.length === 0 || !routeSignature) return;
    if (warmedRouteSigRef.current === routeSignature) return;
    warmedRouteSigRef.current = routeSignature;
    void loadRoadRoutes({
      data: {
        origin,
        destinations: uncachedExactDestinations,
      },
    })
      .then((res) => {
        if (res?.routes?.length) {
          writeCachedRoadRoutes(origin, res.routes);
        }
      })
      .catch(() => undefined);
  }, [origin, uncachedExactDestinations, routeSignature, loadRoadRoutes]);

  const rawRows = useMemo(
    () =>
      visible.map((record) => {
        const cachedExactRoute = cachedRoutesByMarket[record.market];
        const coordMatch = syncCoordMeta[record.market];
        const fallbackKm = origin && coordMatch ? roadDistanceKm(origin, coordMatch.coords) : null;
        const isExactRoute = Boolean(
          cachedExactRoute?.exact &&
          coordMatch?.precision === "exact" &&
          Number.isFinite(cachedExactRoute.distanceKm) &&
          (fallbackKm === null ||
            fallbackKm <= 10 ||
            cachedExactRoute.distanceKm >= fallbackKm * 0.35),
        );
        const rawKm = isExactRoute ? cachedExactRoute!.distanceKm : fallbackKm;
        const roundedKm = normalizeRouteDistanceKm(rawKm);

        const netCalc = calculateMarketNet({
          modalPrice: record.modalPrice,
          quintals: batchQty,
          distanceKm: roundedKm,
          vehicleId: defaultVehicle.id,
          fuelPricePerLitre: effectiveFuelPrice,
          mileageKmPerLitre: effectiveMileage,
          feePercent: commission,
          durationMin: isExactRoute ? (cachedExactRoute?.durationMin ?? null) : null,
          isExactRoute,
        });

        const isFresh = isFreshAuctionDate(record.date);
        const shortDateLabel = !isFresh ? formatShortChartDate(record.date, lang) : null;

        return {
          record,
          gross: netCalc.grossValue,
          transport: netCalc.transport,
          commissionCost: netCalc.marketFee,
          net: netCalc.netInHand,
          netPerQuintal: netCalc.netPerQuintal,
          distanceKm: roundedKm,
          isFresh,
          shortDateLabel,
          distanceLabel: roundedKm != null ? `${isExactRoute ? "" : "~"}${roundedKm} km` : null,
        };
      }),
    [
      visible,
      batchQty,
      cachedRoutesByMarket,
      syncCoordMeta,
      origin,
      defaultVehicle.id,
      effectiveFuelPrice,
      effectiveMileage,
      commission,
      lang,
    ],
  );

  const { avgModalPrice, avgNetPerQuintal, maxNetPerQuintal } = useMemo(() => {
    if (rawRows.length === 0) {
      return { avgModalPrice: 0, avgNetPerQuintal: 0, maxNetPerQuintal: 1 };
    }
    let modalSum = 0;
    let netQSum = 0;
    let maxNetQ = 1;
    for (const r of rawRows) {
      modalSum += r.record.modalPrice;
      netQSum += r.netPerQuintal;
      if (r.netPerQuintal > maxNetQ) maxNetQ = r.netPerQuintal;
    }
    return {
      avgModalPrice: modalSum / rawRows.length,
      avgNetPerQuintal: netQSum / rawRows.length,
      maxNetPerQuintal: maxNetQ,
    };
  }, [rawRows]);

  const rows: MarketRow[] = useMemo(
    () =>
      rawRows.map((r) => {
        const pctVsAvg =
          avgModalPrice > 0
            ? Number((((r.record.modalPrice - avgModalPrice) / avgModalPrice) * 100).toFixed(1))
            : 0;
        const profitRatio =
          maxNetPerQuintal > 0
            ? Math.max(0.14, Math.min(1, r.netPerQuintal / maxNetPerQuintal))
            : 0.5;
        return {
          ...r,
          pctVsAvg,
          profitRatio,
        };
      }),
    [rawRows, avgModalPrice, maxNetPerQuintal],
  );

  const sortMarketRows = useCallback(
    (inputRows: MarketRow[]) => {
      const list = [...inputRows];
      if (sortBy === "profit") {
        return list.sort((a, b) => b.net - a.net || b.record.modalPrice - a.record.modalPrice);
      }
      if (sortBy === "price") {
        return list.sort((a, b) => b.record.modalPrice - a.record.modalPrice);
      }
      if (sortBy === "distance") {
        return list.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
      }
      return list.sort(
        (a, b) => b.pctVsAvg - a.pctVsAvg || b.record.modalPrice - a.record.modalPrice,
      );
    },
    [sortBy],
  );

  const { freshSortedRows, earlierSortedRows } = useMemo(() => {
    const fresh: MarketRow[] = [];
    const earlier: MarketRow[] = [];
    for (const row of rows) {
      if (row.isFresh) fresh.push(row);
      else earlier.push(row);
    }
    return {
      freshSortedRows: sortMarketRows(fresh),
      earlierSortedRows: sortMarketRows(earlier),
    };
  }, [rows, sortMarketRows]);

  const sortedRows = useMemo(
    () => [...freshSortedRows, ...earlierSortedRows],
    [freshSortedRows, earlierSortedRows],
  );

  const sortFreshFirst = useCallback(
    (inputRows: MarketRow[]) => [
      ...sortMarketRows(inputRows.filter((r) => r.isFresh)),
      ...sortMarketRows(inputRows.filter((r) => !r.isFresh)),
    ],
    [sortMarketRows],
  );

  const rowByRecordKey = useMemo(() => {
    const map = new Map<string, MarketRow>();
    for (const row of rows) {
      map.set(
        `${row.record.state}|${row.record.district}|${row.record.market}|${row.record.variety ?? ""}|${row.record.date}`,
        row,
      );
    }
    return map;
  }, [rows]);

  const groupedSections = useMemo(() => {
    if (!autoExpanded) return null;
    const toRows = (list: PriceRecord[]) =>
      list
        .map((r) =>
          rowByRecordKey.get(`${r.state}|${r.district}|${r.market}|${r.variety ?? ""}|${r.date}`),
        )
        .filter((r): r is MarketRow => Boolean(r));

    const districtRows = sortFreshFirst(toRows(buckets.district));
    const nearbyRows =
      sortBy === "distance"
        ? [
            ...toRows(buckets.nearby)
              .filter((r) => r.isFresh)
              .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999)),
            ...toRows(buckets.nearby)
              .filter((r) => !r.isFresh)
              .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999)),
          ]
        : sortFreshFirst(toRows(buckets.nearby));
    const moreInStateRows = sortFreshFirst(toRows(buckets.moreInState));
    const acrossIndiaRows =
      buckets.state.length <= 2 ? sortFreshFirst(toRows(buckets.outOfState)) : [];

    const sections: Array<{
      id: string;
      title: string;
      rows: MarketRow[];
    }> = [];

    if (districtRows.length > 0) {
      sections.push({
        id: "district",
        title: localizeDistrict(currentDistrict, lang),
        rows: districtRows,
      });
    }
    if (nearbyRows.length > 0) {
      sections.push({ id: "nearby", title: copy.nearbyDistricts, rows: nearbyRows });
    }
    if (moreInStateRows.length > 0) {
      sections.push({
        id: "state",
        title: copy.moreIn(localizeState(currentState, lang)),
        rows: moreInStateRows,
      });
    }
    if (acrossIndiaRows.length > 0) {
      sections.push({ id: "india", title: copy.acrossIndia, rows: acrossIndiaRows });
    }

    return sections;
  }, [
    autoExpanded,
    buckets,
    rowByRecordKey,
    sortFreshFirst,
    sortBy,
    currentDistrict,
    currentState,
    lang,
    copy,
  ]);

  const primaryDisplayPool = useMemo(() => {
    const base =
      groupedSections && groupedSections.length > 0 ? groupedSections[0]!.rows : sortedRows;
    const freshInBase = base.filter((r) => r.isFresh);
    return freshInBase.length > 0 ? freshInBase : base;
  }, [groupedSections, sortedRows]);

  const topNetRow = useMemo(
    () => [...primaryDisplayPool].sort((a, b) => b.net - a.net)[0],
    [primaryDisplayPool],
  );

  const makeRowKey = (r: MarketRow) =>
    `${r.record.state}|${r.record.district}|${r.record.market}|${r.record.variety ?? ""}|${r.record.date}`;

  const topRowKey = topNetRow ? makeRowKey(topNetRow) : "";

  const spotlightDiffPerQ =
    topNetRow && avgNetPerQuintal > 0 ? Math.round(topNetRow.netPerQuintal - avgNetPerQuintal) : 0;

  const prefetchMarketHistory = useCallback(
    (record: PriceRecord) => {
      const detailKey = [
        "market-prices",
        istToday(),
        crop.commodity,
        record.state,
        record.district,
        record.market,
      ];
      if (!queryClient.getQueryData<AggregateResult>(detailKey)) {
        const seed: AggregateResult = {
          records: [record],
          todayRecords: isFreshAuctionDate(record.date) ? [record] : [],
          yesterdayRecords: [],
          todayAvailable: isFreshAuctionDate(record.date),
          attempts: [],
          providerId: record.providerId,
          source: record.source,
          archive: false,
          latestDate: record.date,
          sourceUpdatedAt: record.sourceUpdatedAt,
          fetchedAt: record.fetchedAt,
          freshness: {
            level: "today",
            label: "CACHED",
            ageDays: marketRecordAgeDays(record.date) ?? 0,
          },
          corroboratedBy: [],
          consensus: "single",
        };
        queryClient.setQueryData(detailKey, seed);
      }

      void queryClient.prefetchQuery({
        queryKey: ["history", crop.commodity, record.state, record.district, record.market],
        queryFn: () =>
          fetchPriceHistory({
            data: {
              commodity: crop.commodity,
              state: record.state,
              district: record.district,
              market: record.market,
            },
          }),
        staleTime: 10 * 60 * 1000,
      });
    },
    [queryClient, crop.commodity],
  );

  const topRecord = topNetRow?.record ?? sortedRows[0]?.record;
  useEffect(() => {
    if (!topRecord) return;
    const timer = window.setTimeout(() => {
      prefetchMarketHistory(topRecord);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [topRecord, prefetchMarketHistory]);

  const refetchPricesRef = useRef(priceQuery.refetch);
  refetchPricesRef.current = priceQuery.refetch;
  useEffect(() => {
    navBridge.setDetailNav({
      pathname: "/markets",
      title: crop.name[lang],
      onRefresh: () => void refetchPricesRef.current(),
    });
    return () => {
      const current = navBridge.getSnapshot().detailNav;
      if (current?.pathname === "/markets") {
        navBridge.setDetailNav(null);
      }
    };
  }, [crop.name, lang]);

  const activeSortIndex = Math.max(
    0,
    SORT_OPTIONS.findIndex((o) => o.id === sortBy),
  );

  return (
    <Screen>
      <div className="mm-markets-scope mm-markets-page-top relative isolate min-h-full">
        <div className="space-y-3 pb-28 md:pb-12">
          {/* 2 Clean iOS Controls: Search Bar + True Sliding Segmented Sort */}
          <div className="space-y-2.5">
            <label className="mm-markets-glass relative flex h-[38px] w-full items-center gap-2 rounded-[12px] px-3 transition-colors focus-within:border-[#0B6E46]/45 dark:focus-within:border-[#30D158]/45">
              <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.85} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchMarket")}
                maxLength={60}
                className="w-full bg-transparent font-sans text-[13px] font-medium text-foreground outline-none placeholder:text-muted-foreground/75"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="grid size-5 shrink-0 place-items-center rounded-full bg-muted/80 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="size-3" strokeWidth={1.85} />
                </button>
              )}
            </label>

            {/* True iOS Sliding Segmented Control: Best Net | Nearest | Highest | Trend */}
            <div
              role="tablist"
              aria-label="Sort markets"
              className="mm-markets-segmented grid-cols-4"
            >
              <span
                aria-hidden="true"
                className="mm-markets-segmented-thumb"
                style={{
                  width: "calc((100% - 6px) / 4)",
                  transform: `translate3d(${activeSortIndex * 100}%, 0, 0)`,
                }}
              />
              {SORT_OPTIONS.map((opt) => {
                const active = sortBy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-active={active}
                    onClick={() => setSortBy(opt.id)}
                    className="mm-markets-segmented-btn h-8 px-1 font-sans text-[11.5px] font-semibold sm:text-xs"
                  >
                    <span className="truncate">{opt.label[lang]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* True iOS Sliding Segmented Control for Scope (Nearby | State | All) */}
          {(() => {
            const scopeItems = [
              { id: "district" as const, label: copy.nearby },
              { id: "state" as const, label: copy.stateShort },
              { id: "india" as const, label: copy.allShort },
            ] as const;
            const activeScopeIdx = scope === "state" ? 1 : scope === "india" ? 2 : 0;
            return (
              <div
                role="tablist"
                aria-label="Market scope"
                className="mm-markets-segmented grid-cols-3"
              >
                <span
                  aria-hidden="true"
                  className="mm-markets-segmented-thumb"
                  style={{
                    width: "calc((100% - 6px) / 3)",
                    transform: `translate3d(${activeScopeIdx * 100}%, 0, 0)`,
                  }}
                />
                {scopeItems.map((item, idx) => {
                  const active = !query.trim() && activeScopeIdx === idx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-active={active}
                      onClick={() => {
                        if (query.trim()) setQuery("");
                        setScope(item.id);
                      }}
                      className="mm-markets-segmented-btn h-7.5 px-2 font-sans text-[11.5px] font-semibold"
                    >
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* Hero Spotlight Card: Today's Best Profit */}
          {isInitialLoading ? (
            <div className="mm-markets-card animate-pulse p-4">
              <div className="h-3.5 w-32 rounded-full bg-muted/70" />
              <div className="mt-3 flex items-end justify-between gap-4">
                <div className="space-y-2">
                  <div className="h-6 w-40 rounded-lg bg-muted/80" />
                  <div className="h-3.5 w-28 rounded-md bg-muted/60" />
                </div>
                <div className="space-y-1.5 text-right">
                  <div className="h-7 w-24 rounded-lg bg-muted/80" />
                  <div className="ml-auto h-3.5 w-20 rounded-full bg-muted/60" />
                </div>
              </div>
            </div>
          ) : topNetRow ? (
            <Link
              to="/market/$marketId"
              onPointerDown={() => prefetchMarketHistory(topNetRow.record)}
              onMouseEnter={() => prefetchMarketHistory(topNetRow.record)}
              params={{ marketId: topNetRow.record.market }}
              search={{
                crop: crop.id,
                state: topNetRow.record.state,
                district: topNetRow.record.district,
                qty: batchQty,
                commission,
                ...(topNetRow.record.variety ? { variety: topNetRow.record.variety } : {}),
              }}
              className="mm-markets-spotlight group block p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-sans text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {copy.todaysBestProfit}
                </span>

                {spotlightDiffPerQ > 0 ? (
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-[#0B6E46]/10 px-2 py-0.5 font-sans text-[11px] font-semibold text-[#0B6E46] tabular-nums dark:bg-[#30D158]/16 dark:text-[#30D158]">
                    +{inr(spotlightDiffPerQ)}/{unitShort} {copy.vsAvg}
                  </span>
                ) : null}
              </div>

              <div className="mt-2 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-[18px] font-semibold tracking-tight text-foreground sm:text-xl">
                    {formatCompactMandiName(topNetRow.record.market, lang)}
                  </h2>
                  <p className="mt-0.5 truncate font-sans text-xs font-medium text-muted-foreground tabular-nums">
                    {topNetRow.distanceLabel ? `${topNetRow.distanceLabel} · ` : ""}
                    {copy.modalShort} {inr(topNetRow.record.modalPrice)}/{unitShort}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="font-display text-[22px] font-bold leading-tight tracking-tight text-[#0B6E46] tabular-nums dark:text-[#30D158]">
                    {inr(topNetRow.netPerQuintal)}
                    <span className="ml-0.5 font-sans text-xs font-medium text-muted-foreground">
                      /{unitShort}
                    </span>
                  </p>
                  <p className="mt-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                    {copy.netShort} {inr(topNetRow.net)}
                  </p>
                </div>
              </div>
            </Link>
          ) : null}

          {crop.id === "sugarcane" && !priceQuery.isPending && buckets.india.length <= 5 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200">
              <Info
                className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300"
                strokeWidth={1.85}
              />
              <p>{copy.sugarcaneNote}</p>
            </div>
          )}

          {/* Inset-Grouped Mandi List */}
          {priceQuery.isPending && rows.length === 0 ? (
            <MarketListSkeleton count={5} />
          ) : rows.length === 0 ? (
            <Reveal className="mt-4" y={14}>
              <div className="mm-markets-card p-8 text-center">
                <Building2 className="mx-auto size-9 text-muted-foreground/60" strokeWidth={1.85} />
                <h3 className="mt-3 font-display text-base font-bold text-foreground">
                  {t("noActiveMandis")}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  {t("noPrices")}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {scope !== "india" && buckets.india.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setScope("india");
                      }}
                      className="press inline-flex items-center gap-1.5 rounded-full bg-[#0B6E46] px-4 py-2 font-sans text-xs font-semibold text-white dark:bg-[#30D158] dark:text-[#04130C]"
                    >
                      <MapPin className="size-3.5" strokeWidth={1.85} /> {copy.allShort} (
                      {buckets.india.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      void priceQuery.refetch();
                    }}
                    className="press mm-markets-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-sans text-xs font-semibold text-foreground"
                  >
                    <RefreshCw className="size-3.5" strokeWidth={1.85} /> {t("resetFilters")}
                  </button>
                </div>
              </div>
            </Reveal>
          ) : groupedSections && groupedSections.length > 0 ? (
            <div className="space-y-4">
              {buckets.district.length === 0 && (
                <p className="rounded-2xl border border-border/60 bg-muted/40 px-3.5 py-2 font-sans text-xs font-medium text-muted-foreground dark:border-white/[0.08] dark:bg-[#1C1C1E]">
                  {copy.noDistrictExpanded(localizeDistrict(currentDistrict, lang))}
                </p>
              )}
              {(() => {
                let remainingBudget = visibleLimit;
                return groupedSections.map((section) => {
                  if (remainingBudget <= 0) return null;
                  const slice = section.rows.slice(0, remainingBudget);
                  remainingBudget -= slice.length;
                  return (
                    <section key={section.id} className="space-y-1.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="font-sans text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          {section.title}
                        </h2>
                        <span className="font-sans text-[11px] font-medium text-muted-foreground tabular-nums">
                          {section.rows.length}
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {slice.map((row) => {
                          const rowKey = makeRowKey(row);
                          const isBest = primaryDisplayPool.length > 1 && rowKey === topRowKey;
                          return (
                            <MandiGroupedRow
                              key={rowKey}
                              row={row}
                              crop={crop}
                              qty={batchQty}
                              commission={commission}
                              bestLabel={isBest ? copy.bestBadge : null}
                              netShort={copy.netShort}
                              unitShort={unitShort}
                              lang={lang}
                              onPrefetch={prefetchMarketHistory}
                            />
                          );
                        })}
                      </div>
                    </section>
                  );
                });
              })()}
              {rows.length > visibleLimit && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + PAGE_CHUNK)}
                  className="press mm-markets-card w-full py-3 font-sans text-xs font-semibold text-foreground"
                >
                  {copy.showMore(rows.length - visibleLimit)}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {(() => {
                const showEarlierDivider =
                  freshSortedRows.length > 0 && earlierSortedRows.length > 0;
                const freshSlice = freshSortedRows.slice(0, visibleLimit);
                const remainingForEarlier = Math.max(0, visibleLimit - freshSlice.length);
                const earlierSlice = earlierSortedRows.slice(0, remainingForEarlier);

                const renderRow = (row: MarketRow) => {
                  const rowKey = makeRowKey(row);
                  const isBest = primaryDisplayPool.length > 1 && rowKey === topRowKey;
                  return (
                    <MandiGroupedRow
                      key={rowKey}
                      row={row}
                      crop={crop}
                      qty={batchQty}
                      commission={commission}
                      bestLabel={isBest ? copy.bestBadge : null}
                      netShort={copy.netShort}
                      unitShort={unitShort}
                      lang={lang}
                      onPrefetch={prefetchMarketHistory}
                    />
                  );
                };

                return (
                  <>
                    {freshSlice.length > 0 && (
                      <div className="space-y-2.5">{freshSlice.map(renderRow)}</div>
                    )}
                    {earlierSlice.length > 0 && (
                      <section className="space-y-2.5">
                        {showEarlierDivider ? (
                          <>
                            <button
                              type="button"
                              aria-expanded={showEarlierReports}
                              onClick={() => setShowEarlierReports((open) => !open)}
                              className="mm-markets-card flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/30"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="truncate font-sans text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                  {copy.earlierReports}
                                </span>
                                <span className="rounded-full bg-muted/80 px-2 py-0.5 font-sans text-[10.5px] font-semibold text-muted-foreground tabular-nums dark:bg-white/[0.08]">
                                  {earlierSortedRows.length}
                                </span>
                              </div>
                              <ChevronDown
                                className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                                  showEarlierReports ? "rotate-180" : ""
                                }`}
                                strokeWidth={1.85}
                              />
                            </button>
                            {showEarlierReports && (
                              <div className="space-y-2.5">{earlierSlice.map(renderRow)}</div>
                            )}
                          </>
                        ) : (
                          <div className="space-y-2.5">{earlierSlice.map(renderRow)}</div>
                        )}
                      </section>
                    )}
                  </>
                );
              })()}
              {sortedRows.length > visibleLimit && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + PAGE_CHUNK)}
                  className="press mm-markets-card w-full py-3 font-sans text-xs font-semibold text-foreground"
                >
                  {copy.showMore(sortedRows.length - visibleLimit)}
                </button>
              )}
            </div>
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
  netPerQuintal: number;
  distanceKm: number | null;
  isFresh: boolean;
  shortDateLabel: string | null;
  distanceLabel: string | null;
  pctVsAvg: number;
  profitRatio: number;
};

const MandiGroupedRow = memo(function MandiGroupedRow({
  row,
  crop,
  qty,
  commission,
  bestLabel,
  netShort,
  unitShort,
  lang,
  onPrefetch,
}: {
  row: MarketRow;
  crop: Crop;
  qty: number;
  commission: number;
  bestLabel: string | null;
  netShort: string;
  unitShort: string;
  lang: Lang;
  onPrefetch: (record: PriceRecord) => void;
}) {
  const displayMarket = formatCompactMandiName(row.record.market, lang);
  const pctFormatted =
    row.pctVsAvg > 0 ? `+${row.pctVsAvg}%` : row.pctVsAvg < 0 ? `${row.pctVsAvg}%` : "0.0%";
  const pctBadgeClass =
    row.pctVsAvg > 0
      ? "bg-[#34C759]/16 text-[#0B6E46] dark:bg-[#30D158]/22 dark:text-[#30D158]"
      : row.pctVsAvg < 0
        ? "bg-rose-500/14 text-rose-600 dark:bg-rose-500/22 dark:text-rose-400"
        : "bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]";

  return (
    <Link
      to="/market/$marketId"
      onPointerDown={() => onPrefetch(row.record)}
      onMouseEnter={() => onPrefetch(row.record)}
      params={{ marketId: row.record.market }}
      search={{
        crop: crop.id,
        state: row.record.state,
        district: row.record.district,
        qty,
        commission,
        ...(row.record.variety ? { variety: row.record.variety } : {}),
      }}
      className="mm-markets-item-card group p-4"
    >
      {/* Top Row: Mandi Name + #1 Best pill (only #1) | Modal Price + % badge + chevron */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h3 className="truncate font-display text-[16px] font-semibold tracking-[-0.01em] text-black dark:text-white">
            {displayMarket}
          </h3>
          {bestLabel && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#0B6E46]/12 px-2 py-0.5 font-sans text-[10.5px] font-semibold leading-none text-[#0B6E46] dark:bg-[#30D158]/18 dark:text-[#30D158]">
              {bestLabel}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="font-display text-[16px] font-bold text-black tabular-nums dark:text-white">
            {inr(row.record.modalPrice)}
          </span>
          <span
            className={`inline-block rounded-[6px] px-1.5 py-0.5 font-sans text-[11px] font-bold leading-none tabular-nums ${pctBadgeClass}`}
          >
            {pctFormatted}
          </span>
          <ChevronRight
            className="size-4 text-muted-foreground/45 transition-transform group-hover:translate-x-0.5"
            strokeWidth={1.85}
          />
        </div>
      </div>

      {/* Bottom Metadata Row: Distance · Date (if earlier) · Net in hand */}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-sans text-[12.5px] font-medium text-muted-foreground tabular-nums">
        {row.distanceLabel && <span>{row.distanceLabel}</span>}
        {row.distanceLabel && row.shortDateLabel && <span aria-hidden="true">·</span>}
        {row.shortDateLabel && <span>{row.shortDateLabel}</span>}
        {(row.distanceLabel || row.shortDateLabel) && <span aria-hidden="true">·</span>}
        <span className="font-semibold text-[#0B6E46] dark:text-[#30D158]">
          {netShort} {inr(row.netPerQuintal)}/{unitShort}
        </span>
      </div>
    </Link>
  );
});

function MarketListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="mm-markets-card overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="mm-markets-row animate-pulse px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="h-4 w-36 rounded-md bg-muted/80" />
              <div className="h-3 w-28 rounded-md bg-muted/60" />
            </div>
            <div className="space-y-1.5 text-right">
              <div className="ml-auto h-4 w-16 rounded-md bg-muted/80" />
              <div className="ml-auto h-3 w-10 rounded-md bg-muted/60" />
            </div>
          </div>
          <div className="mt-2.5 h-[3px] w-full rounded-full bg-muted/50" />
        </div>
      ))}
    </div>
  );
}
