import { createFileRoute, Link } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { motion, AnimatePresence } from "motion/react";
import { Screen, TopBar } from "@/components/app-shell";
import { navBridge } from "@/components/navigation/NavContext";
import { SafeRangeSlider } from "@/components/safe-range-slider";
import { buildPageHead } from "@/lib/seo";
import { Reveal } from "@/components/reveal";
import { useLang, type DictKey } from "@/lib/i18n";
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
  canonicalVarietyKey,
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
  formatApmcCount,
  formatCompactMandiName,
  formatShortChartDate,
  localizeDistrict,
  localizeMarketName,
  localizeState,
  localizeUnit,
  localizeUnitShort,
  localizeVariety,
} from "@/lib/market-locale";
import {
  Building2,
  ChevronRight,
  Filter,
  Info,
  MapPin,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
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

/** How many mandis we quietly pre-warm OSRM road routes for (for Market Detail). */
const GEO_LIMIT = 10;
/** Radius (km) for classifying neighboring-district markets. */
const NEARBY_RADIUS_KM = 220;
/** Chunk size for smooth rendering on mobile `.cap-native` when State/All India returns 50+ mandis. */
const PAGE_CHUNK = 30;
/** Records aged 0–3 days count as fresh active auctions; 4–14 days render cleanly in "Earlier reports". */
const FRESH_WINDOW_DAYS = 3;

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

const SCOPE_COPY: Record<
  Lang,
  {
    nearby: string;
    nearbyDistricts: string;
    allIndia: string;
    indiaShort: string;
    moreIn: (state: string) => string;
    acrossIndia: string;
    earlierReports: string;
    noDistrictExpanded: (district: string) => string;
    showMore: (remaining: number) => string;
    sugarcaneNote: string;
  }
> = {
  en: {
    nearby: "Nearby",
    nearbyDistricts: "Nearby districts",
    allIndia: "All India",
    indiaShort: "India",
    moreIn: (st) => `More in ${st}`,
    acrossIndia: "Across India",
    earlierReports: "More markets",
    noDistrictExpanded: (dist) =>
      `No active APMC listings in ${dist} — showing verified markets nearby.`,
    showMore: (rem) => `Show more (${rem} more)`,
    sugarcaneNote:
      "Sugarcane is mostly sold directly to sugar mills on government FRP rates rather than daily APMC auctions.",
  },
  mr: {
    nearby: "जवळपास",
    nearbyDistricts: "जवळचे जिल्हे",
    allIndia: "संपूर्ण भारत",
    indiaShort: "भारत",
    moreIn: (st) => `${st} मधील इतर बाजार`,
    acrossIndia: "भारतातील इतर बाजार",
    earlierReports: "इतर बाजार",
    noDistrictExpanded: (dist) =>
      `${dist} जिल्ह्यात बाजारभाव उपलब्ध नाहीत — जवळपासचे अधिकृत बाजारभाव दाखवत आहोत.`,
    showMore: (rem) => `आणखी दाखवा (${rem} शिल्लक)`,
    sugarcaneNote:
      "ऊस बहुतांश साखर कारखान्यांना सरकारी FRP दराने थेट विकला जातो, त्यामुळे APMC लिलाव नोंदी कमी असतात.",
  },
  hi: {
    nearby: "आस-पास",
    nearbyDistricts: "नज़दीकी ज़िले",
    allIndia: "पूरा भारत",
    indiaShort: "भारत",
    moreIn: (st) => `${st} के अन्य मार्केट`,
    acrossIndia: "भारत के अन्य मार्केट",
    earlierReports: "अन्य मार्केट",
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
  const copy = SCOPE_COPY[lang];

  const loadRoadRoutes = useServerFn(getRoadRoutes);
  const loadFuelRates = useServerFn(getLiveFuelRates);

  const { quintals: syncedQty, updateMemory: updateFarmMemory } = useSyncedFarmMemory();
  const [query, setQuery] = useState("");
  const [batchQty, setBatchQty] = useState(qty ?? syncedQty);
  const [commission, setCommission] = useState(DEFAULT_MARKET_FEE_PERCENT);
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<"profit" | "price" | "distance" | "name">("profit");
  const [scope, setScope] = useState<MarketScope>("district");
  const [varietyFilter, setVarietyFilter] = useState<string>("all");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_CHUNK);

  useEffect(() => {
    if (qty != null) {
      setBatchQty(qty);
    } else {
      setBatchQty(syncedQty);
    }
  }, [qty, syncedQty]);

  const handleSetBatchQty = useCallback(
    (nextQty: number) => {
      const clamped = Math.max(1, Math.min(500, Math.round(nextQty)));
      setBatchQty(clamped);
      updateFarmMemory({ quintals: clamped });
    },
    [updateFarmMemory],
  );

  // Reset scope, variety filter & chunk limit when user switches crop or location
  useEffect(() => {
    setScope("district");
    setVarietyFilter("all");
    setVisibleLimit(PAGE_CHUNK);
    recordMitraActivity({
      kind: "market",
      key: `market-compare:${crop.name.en}:${currentDistrict}`,
      crop: crop.name.en,
      place: currentDistrict,
    });
  }, [crop.id, currentDistrict, currentState]);

  useEffect(() => {
    setVisibleLimit(PAGE_CHUNK);
  }, [scope, sortBy, query, varietyFilter]);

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

  // Pre-warm all common crops for the active district so switching crops renders in 0ms.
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

  // Deduplicated rolling 14-day verified APMC records across India (never synthetic benchmarks)
  // Extra display-level dedup removes identical market + localized variety + date + modalPrice rows
  // (e.g. duplicate "Nashik · Pole · ₹1,650" entries caused by raw whitespace/spelling aliases).
  const allNationalRecords = useMemo<PriceRecord[]>(() => {
    if (!result?.records?.length) return [];
    const rolling = latestRollingPerMarket(result.records);
    const seenDisplay = new Set<string>();
    const out: PriceRecord[] = [];
    for (const r of rolling) {
      const mKey = localizeMarketName(r.market, "en")
        .replace(/\b(APMC|Market Committee|Agricultural Produce Market Committee)\b/gi, "")
        .replace(/[^a-z0-9]+/gi, " ")
        .trim()
        .toLowerCase();
      const vKey = r.variety ? localizeVariety(r.variety, "en").trim().toLowerCase() : "";
      const sig = `${mKey}|${vKey}|${r.date}|${Math.round(r.modalPrice)}`;
      if (seenDisplay.has(sig)) continue;
      seenDisplay.add(sig);
      out.push(r);
    }
    return out;
  }, [result]);

  /* Resolve user origin (live GPS or district centroid fallback for accurate Nearby sorting). */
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

  // Partition all verified records into honest geographic tiers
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

  // Determine the active pool of records for search, geo resolution, and highlight stats
  const activePool = useMemo(() => {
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

    if (q) {
      // Searching searches across the entire All-India pool so farmers can find ANY mandi instantly
      return buckets.india.filter(matchQuery);
    }
    if (scope === "nearby") return buckets.nearby;
    if (scope === "state") return buckets.state;
    if (scope === "india") return buckets.india;

    // Default `district` scope: if sparse (< 5), include auto-expanded nearby/state/(india) records
    if (buckets.district.length >= 5) return buckets.district;
    const expanded: PriceRecord[] = [
      ...buckets.district,
      ...buckets.nearby,
      ...buckets.moreInState,
    ];
    if (buckets.state.length <= 2) {
      expanded.push(...buckets.outOfState);
    }
    return expanded;
  }, [buckets, scope, query, lang]);

  // Available distinct varieties inside the active geographic pool (for 1-tap Variety Switcher)
  const availableVarieties = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const r of activePool) {
      const vKey = canonicalVarietyKey(r.variety);
      if (!vKey || !r.variety) continue;
      const existing = map.get(vKey);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(vKey, {
          key: vKey,
          label: localizeVariety(r.variety, lang),
          count: 1,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6);
  }, [activePool, lang]);

  const visible = useMemo(() => {
    if (varietyFilter === "all") return activePool;
    return activePool.filter((r) => canonicalVarietyKey(r.variety) === varietyFilter);
  }, [activePool, varietyFilter]);

  // Synchronous 0ms mandi coordinates + precision metadata (exact town vs district centroid fallback).
  // Locking comparison-card distances to this deterministic synchronous path prevents mid-read jumps
  // (e.g. 176.8 km -> 159.8 km 1s after opening) while Market Detail still uses exact OSRM road routes.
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

  // Synchronously read any previously cached exact OSRM road routes for this origin (0ms, zero mid-read jump)
  const cachedRoutesByMarket = useMemo(() => {
    const map: Record<string, CachedRoadRoute> = {};
    if (!origin) return map;
    for (const record of visible) {
      const hit = readCachedRoadRoute(origin, record.market);
      if (hit) map[record.market] = hit;
    }
    return map;
  }, [origin, visible]);

  // Silently warm OSRM routes into localStorage cache in the background for Market Detail
  // WITHOUT mutating already-rendered comparison cards mid-read.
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

  const rows = useMemo(
    () =>
      visible.map((record) => {
        const cachedExactRoute = cachedRoutesByMarket[record.market];
        const coordMatch = syncCoordMeta[record.market];
        const fallbackKm = origin && coordMatch ? roadDistanceKm(origin, coordMatch.coords) : null;
        // Same sanity guard as /home: reject stale/corrupt road-route cache entries (e.g. "2 km" for a 60 km town).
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
          trips: 1,
          fuelPricePerLitre: effectiveFuelPrice,
          mileageKmPerLitre: effectiveMileage,
          feePercent: commission,
          durationMin: isExactRoute ? (cachedExactRoute?.durationMin ?? null) : null,
          isExactRoute,
        });

        const ageDays = marketRecordAgeDays(record.date);
        const isFresh = isFreshAuctionDate(record.date);
        const shortDate = formatShortChartDate(record.date, lang);
        const varietyText = record.variety ? localizeVariety(record.variety, lang) : "";
        const moreReasonLabel = !isFresh
          ? [varietyText || null, shortDate || (ageDays != null ? `${ageDays}d ago` : "Earlier")]
              .filter(Boolean)
              .join(" · ")
          : null;

        return {
          record,
          gross: netCalc.grossValue,
          transport: netCalc.transport,
          commissionCost: netCalc.marketFee,
          net: netCalc.netInHand,
          isFresh,
          moreReasonLabel,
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

  const sortMarketRows = useCallback(
    (inputRows: MarketRow[]) => {
      const list = [...inputRows];
      if (sortBy === "profit") {
        return list.sort((a, b) => {
          const netDiff = b.net - a.net;
          if (netDiff !== 0) return netDiff;
          return b.record.modalPrice - a.record.modalPrice;
        });
      }
      if (sortBy === "price") {
        return list.sort((a, b) => b.record.modalPrice - a.record.modalPrice);
      }
      if (sortBy === "distance") {
        return list.sort((a, b) => {
          const distA = a.transport?.distanceKm ?? 9999;
          const distB = b.transport?.distanceKm ?? 9999;
          return distA - distB;
        });
      }
      return list.sort((a, b) => a.record.market.localeCompare(b.record.market));
    },
    [sortBy],
  );

  // Separate fresh auctions (<= 3 days) from earlier reports (4–14 days) so stale 12-day-old
  // prices never hijack #1 over fresh today/yesterday auctions while staying visible below.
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

  // Flat sorted order always places fresh auctions first, then earlier reports below.
  const sortedRows = useMemo(
    () => [...freshSortedRows, ...earlierSortedRows],
    [freshSortedRows, earlierSortedRows],
  );

  const sortFreshFirst = useCallback(
    (inputRows: MarketRow[]) => {
      const fresh = inputRows.filter((r) => r.isFresh);
      const earlier = inputRows.filter((r) => !r.isFresh);
      return [...sortMarketRows(fresh), ...sortMarketRows(earlier)];
    },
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

  // Grouped sections for automatic universal expansion when the selected district has < 5 mandis
  const groupedSections = useMemo(() => {
    if (!autoExpanded) return null;
    const toRows = (list: PriceRecord[]) =>
      list
        .map((r) =>
          rowByRecordKey.get(`${r.state}|${r.district}|${r.market}|${r.variety ?? ""}|${r.date}`),
        )
        .filter((r): r is MarketRow => Boolean(r));

    const districtRows = sortFreshFirst(toRows(buckets.district));
    // Nearby districts respect active sort (with fresh rows prioritized) or distance-sorted by default
    const nearbyRows =
      sortBy === "price" || sortBy === "profit"
        ? sortFreshFirst(toRows(buckets.nearby))
        : [
            ...toRows(buckets.nearby)
              .filter((r) => r.isFresh)
              .sort(
                (a, b) => (a.transport?.distanceKm ?? 9999) - (b.transport?.distanceKm ?? 9999),
              ),
            ...toRows(buckets.nearby)
              .filter((r) => !r.isFresh)
              .sort(
                (a, b) => (a.transport?.distanceKm ?? 9999) - (b.transport?.distanceKm ?? 9999),
              ),
          ];
    const moreInStateRows = sortFreshFirst(toRows(buckets.moreInState));
    const acrossIndiaRows =
      buckets.state.length <= 2 ? sortFreshFirst(toRows(buckets.outOfState)) : [];

    const sections: Array<{
      id: string;
      title: string;
      rows: MarketRow[];
      inUserDistrict: boolean;
    }> = [];

    if (districtRows.length > 0) {
      sections.push({
        id: "district",
        title: localizeDistrict(currentDistrict, lang),
        rows: districtRows,
        inUserDistrict: true,
      });
    }
    if (nearbyRows.length > 0) {
      sections.push({
        id: "nearby",
        title: copy.nearbyDistricts,
        rows: nearbyRows,
        inUserDistrict: false,
      });
    }
    if (moreInStateRows.length > 0) {
      sections.push({
        id: "state",
        title: copy.moreIn(localizeState(currentState, lang)),
        rows: moreInStateRows,
        inUserDistrict: false,
      });
    }
    if (acrossIndiaRows.length > 0) {
      sections.push({
        id: "india",
        title: copy.acrossIndia,
        rows: acrossIndiaRows,
        inUserDistrict: false,
      });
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

  // Compute Best Rate, Top Net, and Best badge strictly from the primary active displayed pool
  // (preferring fresh <= 3 day auctions when available) so header metrics NEVER contradict Card #1.
  const primaryDisplayPool = useMemo(() => {
    const base =
      groupedSections && groupedSections.length > 0 ? groupedSections[0]!.rows : sortedRows;
    const freshInBase = base.filter((r) => r.isFresh);
    return freshInBase.length > 0 ? freshInBase : base;
  }, [groupedSections, sortedRows]);

  const bestPrice = useMemo(
    () => [...primaryDisplayPool].sort((a, b) => b.record.modalPrice - a.record.modalPrice)[0],
    [primaryDisplayPool],
  );

  const topNetRow = useMemo(
    () => [...primaryDisplayPool].sort((a, b) => b.net - a.net)[0] ?? bestPrice,
    [primaryDisplayPool, bestPrice],
  );

  const topRowKey = topNetRow
    ? `${topNetRow.record.state}|${topNetRow.record.district}|${topNetRow.record.market}|${topNetRow.record.variety ?? ""}|${topNetRow.record.date}`
    : "";

  const prefetchMarketHistory = useCallback(
    (record: PriceRecord) => {
      // Pre-seed Market Detail's exact single-market query cache synchronously so opening
      // Market Detail renders Net in Hand & Transport instantaneously with zero skeleton flash.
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

  // Quietly warm the top market's history cache so tapping into Market Detail renders instantly
  const topRecord = topNetRow?.record ?? sortedRows[0]?.record;
  useEffect(() => {
    if (!topRecord) return;
    const timer = window.setTimeout(() => {
      prefetchMarketHistory(topRecord);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [topRecord, prefetchMarketHistory]);

  // Wire Compare Markets refresh button directly into FloatingTopBar's right circular glass slot
  const refetchPricesRef = useRef(priceQuery.refetch);
  refetchPricesRef.current = priceQuery.refetch;
  useEffect(() => {
    navBridge.setDetailNav({
      pathname: "/markets",
      title: t("compareMarkets"),
      onRefresh: () => void refetchPricesRef.current(),
    });
    return () => {
      const current = navBridge.getSnapshot().detailNav;
      if (current?.pathname === "/markets") {
        navBridge.setDetailNav(null);
      }
    };
  }, [t]);

  return (
    <Screen>
      <div className="mm-market-page relative isolate min-h-full">
        {/* Ambient atmospheric lighting layer (desktop only to keep mobile scrolling light) */}
        <div
          className="mm-market-world pointer-events-none absolute inset-x-0 top-0 -z-10 hidden overflow-hidden md:block"
          aria-hidden="true"
        >
          <div className="mm-market-world-grid opacity-30 dark:opacity-15" />
          <div className="mm-market-orb mm-market-orb-one opacity-40 dark:opacity-20" />
          <div className="mm-market-orb mm-market-orb-two opacity-40 dark:opacity-20" />
          <div className="mm-market-orb mm-market-orb-three opacity-30 dark:opacity-10" />
        </div>

        <TopBar
          title={t("compareMarkets")}
          subtitle={`${crop.name[lang]} · ${batchQty} ${localizeUnit(crop.unit, lang)} · ${localizeDistrict(currentDistrict, lang)}`}
          back="/crops"
          action={
            <button
              onClick={() => void priceQuery.refetch()}
              className="press grid size-9 place-items-center rounded-full bg-muted/80 backdrop-blur-md transition-all hover:bg-muted"
              aria-label={t("retry")}
            >
              <RefreshCw className={`size-4 ${priceQuery.isFetching ? "animate-spin" : ""}`} />
            </button>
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
                to="/crops"
                className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
              >
                <span>← {t("markets")}</span>
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate font-semibold text-foreground">{t("compareMarkets")}</span>
            </nav>
            <h1 className="mt-1 truncate font-display text-2xl font-extrabold tracking-tight text-foreground">
              {t("compareMarkets")}
            </h1>
            <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
              {crop.name[lang]} · {batchQty} {localizeUnit(crop.unit, lang)} ·{" "}
              {localizeDistrict(currentDistrict, lang)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void priceQuery.refetch()}
            className="press inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 text-xs font-semibold text-foreground shadow-2xs transition-all hover:border-emerald-500/35 hover:bg-emerald-50/50 dark:border-white/10 dark:bg-[#141A17] dark:hover:bg-[#1C2420]"
            aria-label={t("retry")}
          >
            <RefreshCw className={`size-3.5 ${priceQuery.isFetching ? "animate-spin" : ""}`} />
            <span>{t("retry")}</span>
          </button>
        </header>

        <div className="relative px-0 pt-0 pb-10">
          {/* Compact 1-Row Highlight Strip */}
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:px-3.5 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#141A17]">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-sans text-xs font-medium text-muted-foreground sm:text-sm">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>{t("bestRateLabel")}</span>
                {isInitialLoading ? (
                  <span
                    className="inline-block h-4 w-14 animate-pulse rounded-md bg-muted align-middle dark:bg-[#1C2420]"
                    aria-hidden="true"
                  />
                ) : (
                  <strong className="font-semibold text-foreground tabular-nums">
                    {bestPrice
                      ? `${inr(bestPrice.record.modalPrice)}/${localizeUnitShort(lang)}`
                      : "—"}
                  </strong>
                )}
              </span>
              <span aria-hidden="true" className="text-muted-foreground/60">
                ·
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>{t("topNetLabel")}</span>
                {isInitialLoading ? (
                  <span
                    className="inline-block h-4 w-16 animate-pulse rounded-md bg-muted align-middle dark:bg-[#1C2420]"
                    aria-hidden="true"
                  />
                ) : (
                  <strong className="font-semibold text-emerald-700 dark:text-[#34D399] tabular-nums">
                    {topNetRow ? inr(topNetRow.net) : "—"}
                  </strong>
                )}
              </span>
            </div>

            {!isInitialLoading && visible.length > 0 && (
              <div className="flex shrink-0 items-center gap-1.5">
                {result?.latestDate && (
                  <span className="hidden whitespace-nowrap font-sans text-[11px] font-medium text-muted-foreground sm:inline dark:text-[#9AA8A0]">
                    {lang === "mr" ? "अपडेट" : lang === "hi" ? "अपडेट" : "Updated"}{" "}
                    {formatShortChartDate(result.latestDate, lang)}
                  </span>
                )}
                <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-border/60 bg-muted/50 px-2 py-0.5 font-sans text-[11px] font-medium text-muted-foreground tabular-nums dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                  {formatApmcCount(visible.length, lang, true)}
                </span>
              </div>
            )}
          </div>

          {/* Scope Switcher Chips: District | Nearby | State | All India */}
          <div
            data-no-tab-swipe
            className="no-scrollbar mb-3 flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {(
              [
                {
                  id: "district" as const,
                  label: localizeDistrict(currentDistrict, lang),
                  shortLabel: localizeDistrict(currentDistrict, lang),
                  count: buckets.district.length,
                },
                {
                  id: "nearby" as const,
                  label: copy.nearby,
                  shortLabel: copy.nearby,
                  count: buckets.nearby.length,
                },
                {
                  id: "state" as const,
                  label: localizeState(currentState, lang),
                  shortLabel: localizeState(currentState, lang),
                  count: buckets.state.length,
                },
                {
                  id: "india" as const,
                  label: copy.allIndia,
                  shortLabel: copy.indiaShort,
                  count: buckets.india.length,
                },
              ] as const
            ).map((item) => {
              const active = !query.trim() && scope === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (query.trim()) setQuery("");
                    setScope(item.id);
                  }}
                  className={`press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 font-sans text-[11.5px] font-semibold transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-2xs dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#051A11] dark:shadow-none"
                      : "border-slate-200/90 bg-white text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                  }`}
                >
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                  {isInitialLoading ? (
                    <span
                      className={`inline-block h-3 w-4 animate-pulse rounded-full ${
                        active
                          ? "bg-primary-foreground/35 dark:bg-[#051A11]/30"
                          : "bg-muted-foreground/25 dark:bg-white/15"
                      }`}
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className={`tabular-nums text-[10.5px] sm:text-[11px] ${
                        active
                          ? "text-primary-foreground/85 dark:text-[#051A11]/80"
                          : "text-muted-foreground/80 dark:text-[#9AA8A0]/80"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 1-Tap Variety Filter Pills (only when multiple varieties exist) */}
          {!isInitialLoading && availableVarieties.length >= 2 && (
            <div
              data-no-tab-swipe
              className="no-scrollbar mb-3 flex items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              <button
                type="button"
                onClick={() => setVarietyFilter("all")}
                className={`press shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-colors ${
                  varietyFilter === "all"
                    ? "border-emerald-700 bg-emerald-700 text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#051A11]"
                    : "border-slate-200/90 bg-white text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0]"
                }`}
              >
                {lang === "mr" ? "सर्व वाण" : lang === "hi" ? "सभी किस्में" : "All varieties"}
              </button>
              {availableVarieties.map((v) => {
                const active = varietyFilter === v.key;
                return (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => setVarietyFilter(v.key)}
                    className={`press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-colors ${
                      active
                        ? "border-amber-600 bg-amber-600 text-white dark:border-amber-400 dark:bg-amber-400 dark:text-black"
                        : "border-slate-200/90 bg-white text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0]"
                    }`}
                  >
                    <span>{v.label}</span>
                    <span className="tabular-nums opacity-75">{v.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Search, Sort & Filters Bar */}
          <div className="mb-3.5 flex flex-col sm:flex-row gap-2 sm:gap-2.5 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 min-w-0">
              <label className="relative flex h-10 sm:h-11 w-full items-center gap-2 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#1C2420] px-3 shadow-2xs dark:shadow-none transition-all focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20 md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#1C2420]">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("searchMarket")}
                  maxLength={60}
                  className="w-full bg-transparent font-sans text-xs sm:text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground/75"
                />
              </label>
            </div>

            <div className="flex min-w-0 items-center gap-2 justify-between sm:shrink-0 sm:justify-start">
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-2xl border border-border/60 bg-muted/50 p-1 font-sans text-xs font-medium dark:border-white/[0.08] dark:bg-[#141A17] md:bg-muted/40 md:backdrop-blur-md dark:md:bg-[#141A17] sm:flex-none">
                <button
                  type="button"
                  onClick={() => setSortBy("profit")}
                  className={`press shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-center font-sans font-medium transition-all sm:px-3 ${
                    sortBy === "profit"
                      ? "bg-primary text-primary-foreground shadow-2xs dark:bg-[#10B981] dark:text-[#051A11] dark:shadow-none"
                      : "text-muted-foreground hover:text-foreground dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                  }`}
                >
                  {t("maxProfit")}
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("price")}
                  className={`press shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-center font-sans font-medium transition-all sm:px-3 ${
                    sortBy === "price"
                      ? "bg-primary text-primary-foreground shadow-2xs dark:bg-[#10B981] dark:text-[#051A11] dark:shadow-none"
                      : "text-muted-foreground hover:text-foreground dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                  }`}
                >
                  {t("topPrice")}
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("distance")}
                  className={`press shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-center font-sans font-medium transition-all sm:px-3 ${
                    sortBy === "distance"
                      ? "bg-primary text-primary-foreground shadow-2xs dark:bg-[#10B981] dark:text-[#051A11] dark:shadow-none"
                      : "text-muted-foreground hover:text-foreground dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                  }`}
                >
                  {t("nearest")}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((s) => !s)}
                className={`press flex h-10 sm:h-11 items-center gap-1.5 whitespace-nowrap rounded-2xl px-3 font-sans text-xs font-medium transition-all shrink-0 ${
                  showFilters
                    ? "bg-primary text-primary-foreground shadow-sm dark:bg-[#10B981] dark:text-[#051A11] dark:shadow-none"
                    : "border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#1C2420] text-muted-foreground dark:text-[#F2F5F3] hover:text-foreground shadow-2xs dark:shadow-none md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#1C2420]"
                }`}
                aria-label={t("filters")}
              >
                <SlidersHorizontal className="size-3.5 shrink-0" />
                <span>{t("filters")}</span>
              </button>
            </div>
          </div>

          {/* Collapsible Filter Drawer */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                className="mb-3.5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:rounded-3xl sm:p-5 md:bg-white/85 md:backdrop-blur-xl dark:md:bg-[#141A17]"
                initial={{ opacity: 0, height: 0, y: -6 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={{ opacity: 0, height: 0, y: -6 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between font-sans text-xs font-medium">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <Package className="size-3.5 text-primary" /> {t("batchLabel")}
                      </span>
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-sans font-semibold text-primary tabular-nums">
                        {batchQty} {localizeUnit(crop.unit, lang)}
                      </span>
                    </div>

                    <SafeRangeSlider
                      min={1}
                      max={200}
                      step={1}
                      value={Math.min(batchQty, 200)}
                      onChange={handleSetBatchQty}
                      ariaLabel={t("batchLabel")}
                      className="mt-1.5"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between font-sans text-xs font-medium">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <Filter className="size-3.5 text-primary" /> {t("commissionRate")}
                      </span>
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-sans font-semibold text-primary tabular-nums">
                        {commission}%
                      </span>
                    </div>

                    <SafeRangeSlider
                      min={0}
                      max={10}
                      step={0.5}
                      value={commission}
                      onChange={setCommission}
                      ariaLabel={t("commissionRate")}
                      className="mt-1.5"
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Honest FRP Mill-Sale Context for Sugarcane when national APMC rows are sparse */}
          {crop.id === "sugarcane" && !priceQuery.isPending && buckets.india.length <= 5 && (
            <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200">
              <Info className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" />
              <p>{copy.sugarcaneNote}</p>
            </div>
          )}

          {/* Market Comparison List */}
          {priceQuery.isPending && rows.length === 0 ? (
            <MarketCardSkeleton count={3} />
          ) : rows.length === 0 ? (
            <Reveal className="mt-5" y={18}>
              <div className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#141A17] p-8 text-center shadow-xs dark:shadow-none md:bg-white/80 md:backdrop-blur-xl dark:md:bg-[#141A17]">
                <Building2 className="mx-auto size-10 text-muted-foreground/60" />
                <h3 className="mt-3 font-display text-lg font-bold text-foreground">
                  {t("noActiveMandis")}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground max-w-md mx-auto">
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
                      className="press inline-flex items-center gap-1.5 rounded-2xl bg-primary px-4 py-2 font-sans text-xs font-semibold text-primary-foreground shadow-sm dark:bg-[#10B981] dark:text-[#051A11]"
                    >
                      <MapPin className="size-3.5" /> {copy.allIndia} ({buckets.india.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      void priceQuery.refetch();
                    }}
                    className="press inline-flex items-center gap-2 rounded-2xl border border-border/70 bg-muted/60 px-4 py-2 font-sans text-xs font-semibold text-foreground dark:border-white/10 dark:bg-[#1C2420]"
                  >
                    <RefreshCw className="size-3.5" /> {t("resetFilters")}
                  </button>
                </div>
              </div>
            </Reveal>
          ) : groupedSections && groupedSections.length > 0 ? (
            <div className="space-y-4">
              {buckets.district.length === 0 && (
                <p className="rounded-2xl border border-border/60 bg-muted/40 px-3.5 py-2 font-sans text-xs font-medium text-muted-foreground dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#9AA8A0]">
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
                    <section key={section.id} className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="font-sans text-xs font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                          {section.title}
                        </h2>
                        <span className="font-sans text-[11px] font-medium text-muted-foreground tabular-nums dark:text-[#9AA8A0]">
                          {section.rows.length}
                        </span>
                      </div>
                      <div className="space-y-3">
                        {slice.map((row) => {
                          const rowKey = `${row.record.state}|${row.record.district}|${row.record.market}|${row.record.variety ?? ""}|${row.record.date}`;
                          return (
                            <MarketComparisonCard
                              key={rowKey}
                              row={row}
                              crop={crop}
                              qty={batchQty}
                              commission={commission}
                              isBest={primaryDisplayPool.length > 1 && rowKey === topRowKey}
                              showLocationSub={!section.inUserDistrict}
                              showStateSub={!sameState(row.record.state, currentState)}
                              lang={lang}
                              t={t}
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
                  className="press mt-2 w-full rounded-2xl border border-slate-200/90 bg-white py-3 font-sans text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted/40 dark:border-white/10 dark:bg-[#141A17] dark:text-[#F2F5F3] dark:shadow-none"
                >
                  {copy.showMore(rows.length - visibleLimit)}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {(() => {
                const showEarlierDivider =
                  freshSortedRows.length > 0 && earlierSortedRows.length > 0;
                const freshSlice = freshSortedRows.slice(0, visibleLimit);
                const remainingForEarlier = Math.max(0, visibleLimit - freshSlice.length);
                const earlierSlice = earlierSortedRows.slice(0, remainingForEarlier);

                const renderCard = (row: MarketRow) => {
                  const rowKey = `${row.record.state}|${row.record.district}|${row.record.market}|${row.record.variety ?? ""}|${row.record.date}`;
                  const inUserDistrict =
                    sameState(row.record.state, currentState) &&
                    marketDistrictMatches(row.record.district, currentDistrict);
                  return (
                    <MarketComparisonCard
                      key={rowKey}
                      row={row}
                      crop={crop}
                      qty={batchQty}
                      commission={commission}
                      isBest={primaryDisplayPool.length > 1 && rowKey === topRowKey}
                      showLocationSub={!inUserDistrict}
                      showStateSub={!sameState(row.record.state, currentState)}
                      lang={lang}
                      t={t}
                      onPrefetch={prefetchMarketHistory}
                    />
                  );
                };

                return (
                  <>
                    {freshSlice.length > 0 && (
                      <div className="space-y-3">{freshSlice.map(renderCard)}</div>
                    )}
                    {earlierSlice.length > 0 && (
                      <section className="space-y-2.5">
                        {showEarlierDivider && (
                          <div className="flex items-center justify-between px-1 pt-1">
                            <h2 className="font-sans text-xs font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                              {copy.earlierReports} ·{" "}
                              <span className="font-medium normal-case tracking-normal opacity-80">
                                {lang === "mr"
                                  ? "पूर्वीच्या नोंदी"
                                  : lang === "hi"
                                    ? "पुरानी रिपोर्ट"
                                    : "older dates (>3d)"}
                              </span>
                            </h2>
                            <span className="font-sans text-[11px] font-medium text-muted-foreground tabular-nums dark:text-[#9AA8A0]">
                              {earlierSortedRows.length}
                            </span>
                          </div>
                        )}
                        <div className="space-y-3">{earlierSlice.map(renderCard)}</div>
                      </section>
                    )}
                  </>
                );
              })()}
              {sortedRows.length > visibleLimit && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + PAGE_CHUNK)}
                  className="press mt-2 w-full rounded-2xl border border-slate-200/90 bg-white py-3 font-sans text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted/40 dark:border-white/10 dark:bg-[#141A17] dark:text-[#F2F5F3] dark:shadow-none"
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
  isFresh: boolean;
  moreReasonLabel: string | null;
  distanceLabel: string | null;
};

const MarketComparisonCard = memo(function MarketComparisonCard({
  row,
  crop,
  qty,
  commission,
  isBest,
  showLocationSub,
  showStateSub,
  lang,
  t,
  onPrefetch,
}: {
  row: MarketRow;
  crop: Crop;
  qty: number;
  commission: number;
  isBest: boolean;
  showLocationSub: boolean;
  showStateSub: boolean;
  lang: "en" | "mr" | "hi";
  t: (key: DictKey) => string;
  onPrefetch: (record: PriceRecord) => void;
}) {
  const displayMarket = formatCompactMandiName(row.record.market, lang);
  const displayVariety = row.record.variety ? localizeVariety(row.record.variety, lang) : "";
  const locationSubtitle = showLocationSub
    ? showStateSub
      ? `${localizeDistrict(row.record.district, lang)}, ${localizeState(row.record.state, lang)}`
      : localizeDistrict(row.record.district, lang)
    : "";

  return (
    <Link
      to="/market/$marketId"
      onPointerDown={() => onPrefetch(row.record)}
      onMouseEnter={() => onPrefetch(row.record)}
      params={{
        marketId: row.record.market,
      }}
      search={{
        crop: crop.id,
        state: row.record.state,
        district: row.record.district,
        qty,
        commission,
        ...(row.record.variety ? { variety: row.record.variety } : {}),
      }}
      className={`group relative block min-w-0 overflow-hidden rounded-2xl border transition-colors duration-150 active:scale-[0.99] md:rounded-3xl md:transition-all md:duration-200 md:hover:-translate-y-0.5 md:hover:shadow-md dark:hover:shadow-none ${
        isBest
          ? "border-emerald-500/35 bg-white shadow-xs dark:border-[#22C55E]/50 dark:bg-[#141A17] dark:shadow-none md:bg-white/85 dark:md:bg-[#141A17]"
          : "border-slate-200/80 bg-white shadow-2xs dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:bg-white/80 dark:md:bg-[#141A17]"
      } p-4 sm:p-5 md:backdrop-blur-xl`}
    >
      {/* Card Header: Compact Market Name + Variety Tag + Best Pill */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <h3 className="font-display text-[15px] font-bold leading-snug text-foreground break-words transition-colors group-hover:text-primary sm:text-lg">
              {displayMarket}
            </h3>

            {displayVariety && (
              <span className="inline-flex max-w-full items-center truncate rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/12 dark:text-amber-300">
                {displayVariety}
              </span>
            )}

            {row.moreReasonLabel && (
              <span className="inline-flex max-w-full items-center truncate rounded-full border border-slate-300/70 bg-slate-100 px-2 py-0.5 font-sans text-[10.5px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-[#9AA8A0]">
                {row.moreReasonLabel}
              </span>
            )}
          </div>

          {locationSubtitle && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[11px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin className="size-3 shrink-0 opacity-75" />
                <span className="truncate">{locationSubtitle}</span>
                {row.distanceLabel && (
                  <span className="shrink-0 tabular-nums">· {row.distanceLabel}</span>
                )}
              </span>
            </div>
          )}
        </div>

        {isBest && (
          <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-600 px-2.5 py-0.5 font-sans text-[11px] font-medium text-white dark:bg-[#16A34A]">
            {t("bestBadge")}
          </span>
        )}
      </div>

      {/* Crisp 1-Row MIN / MODAL / MAX */}
      <div className="mt-3 grid grid-cols-3 divide-x divide-border/50 rounded-xl border border-border/50 bg-muted/30 py-2.5 text-center dark:border-white/[0.08] dark:bg-[#1C2420]">
        <div className="min-w-0 px-2">
          <p className="font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {t("minPrice")}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold text-foreground tabular-nums sm:text-base">
            {inr(row.record.minPrice)}
          </p>
        </div>

        <div className="min-w-0 px-2">
          <p className="font-sans text-[10px] font-medium uppercase tracking-wider text-primary dark:text-[#34D399]">
            {t("modalPrice")}
          </p>
          <p className="mt-0.5 font-display text-base font-black text-primary dark:text-[#34D399] tabular-nums sm:text-lg">
            {inr(row.record.modalPrice)}
          </p>
        </div>

        <div className="min-w-0 px-2">
          <p className="font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {t("maxPrice")}
          </p>
          <p className="mt-0.5 font-display text-sm font-bold text-foreground tabular-nums sm:text-base">
            {inr(row.record.maxPrice)}
          </p>
        </div>
      </div>

      {/* Clean Bottom Row: Net in Hand on left, Details > on right */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-3">
        <p className="flex min-w-0 items-center gap-1.5 truncate font-sans text-xs font-medium text-muted-foreground sm:text-sm">
          <span>{t("netInHand")}</span>
          <strong className="font-display text-sm font-black text-emerald-700 tabular-nums dark:text-[#34D399] sm:text-base">
            {inr(row.net)}
          </strong>
        </p>

        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-sans text-xs font-semibold text-primary dark:text-[#34D399] transition-transform group-hover:translate-x-0.5 sm:text-sm">
          <span>{t("detailsShort")}</span>
          <ChevronRight className="size-4 shrink-0" />
        </span>
      </div>
    </Link>
  );
});

/** Elegant Liquid Frosted Loading Skeletons */
function MarketCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="relative overflow-hidden rounded-2xl border border-white/60 bg-white/60 p-4 shadow-md backdrop-blur-xl animate-pulse dark:border-white/10 dark:bg-card/60 sm:rounded-3xl sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="h-5 w-44 rounded-xl bg-muted/70" />
              <div className="h-3.5 w-24 rounded-lg bg-muted/50" />
            </div>
            <div className="h-6 w-24 rounded-full bg-muted/60" />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-muted/30 p-2.5 sm:rounded-2xl sm:p-3">
            <div className="h-9 rounded-xl bg-muted/50" />
            <div className="h-9 rounded-xl bg-muted/70" />
            <div className="h-9 rounded-xl bg-muted/50" />
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-border/40 pt-2.5">
            <div className="h-8 w-32 rounded-xl bg-muted/70" />
            <div className="h-5 w-24 rounded-lg bg-muted/50" />
          </div>
        </div>
      ))}
    </div>
  );
}
