import type { QueryClient } from "@tanstack/react-query";

import { crops, findCrop, type Lang } from "@/lib/crops";
import {
  bestFarmingWindow,
  computeFarmReadiness,
  conditionLabel,
  heroFarmerVerdict,
  type FarmActionTile,
} from "@/lib/farm-insights";
import { geocodePlace } from "@/lib/geocode";
import type { FarmLocation } from "@/lib/location";
import { canonicalDistrictName, marketDistrictMatches } from "@/lib/market-district";
import { locateMarketSync, lookupDistrictCoords } from "@/lib/market-geo";
import { getScopedMarketPrices } from "@/lib/market-prices.functions";
import {
  clientMarketKey,
  latestRollingPerMarket,
  readCachedFuelRates,
  sourceBadgeLabel,
  writeCachedFuelRates,
} from "@/lib/market-queries";
import type { PriceRecord } from "@/lib/market-types";
import { resolveStateCode, type FarmerScheme } from "@/lib/schemes";
import { publishedSchemesQueryOptions } from "@/lib/schemes-client";
import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  calculateMarketNet,
} from "@/lib/market-math";
import { roadDistanceKm, type Coords } from "@/lib/transport";
import { getLiveFuelRates } from "@/lib/transport.functions";
import { getWeather } from "@/lib/weather-fetch";

export type MitraMandiCardRow = {
  market: string;
  district: string;
  state: string;
  variety: string | null;
  modalPrice: number;
  minPrice: number;
  maxPrice: number;
  date: string;
  sourceLabel: string;
  distanceKm: number | null;
  transportCost: number;
  grossValue: number;
  netInHand: number;
  netPerQuintal: number;
};

export type MitraLiveMandiCard = {
  kind: "mandi";
  cropId: string;
  cropName: string;
  commodity: string;
  quantityQuintals: number;
  locationLabel: string;
  latestDate: string;
  rows: MitraMandiCardRow[];
};

export type MitraLiveWeatherCard = {
  kind: "weather";
  locationLabel: string;
  temperature: number;
  maxTemp: number | null;
  minTemp: number | null;
  condition: string;
  rainChance: number | null;
  windKmh: number | null;
  verdict: string;
  bestWindow: string | null;
  source: string;
  actions: FarmActionTile[];
};

export type MitraLiveSchemeCard = {
  kind: "scheme";
  scheme: FarmerScheme;
};

export type MitraLiveCardData = MitraLiveMandiCard | MitraLiveWeatherCard | MitraLiveSchemeCard;

export type MitraToolExecutionContext = {
  lang: Lang;
  location: FarmLocation | null;
  profileState?: string | null;
  profileDistrict?: string | null;
  queryClient: QueryClient;
};

export type MitraToolExecutionResult = {
  isError: boolean;
  payload: Record<string, unknown>;
  card?: MitraLiveCardData;
};

const KNOWN_TOWN_TO_DISTRICT: Record<string, { district: string; state: string }> = {
  lasalgaon: { district: "Nashik", state: "Maharashtra" },
  pimpalgaon: { district: "Nashik", state: "Maharashtra" },
  "pimpalgaon baswant": { district: "Nashik", state: "Maharashtra" },
  yeola: { district: "Nashik", state: "Maharashtra" },
  yevla: { district: "Nashik", state: "Maharashtra" },
  kalwan: { district: "Nashik", state: "Maharashtra" },
  malegaon: { district: "Nashik", state: "Maharashtra" },
  chandwad: { district: "Nashik", state: "Maharashtra" },
  sinnar: { district: "Nashik", state: "Maharashtra" },
  satana: { district: "Nashik", state: "Maharashtra" },
  niphad: { district: "Nashik", state: "Maharashtra" },
  vinchur: { district: "Nashik", state: "Maharashtra" },
  manmad: { district: "Nashik", state: "Maharashtra" },
  baramati: { district: "Pune", state: "Maharashtra" },
  junnar: { district: "Pune", state: "Maharashtra" },
  manchar: { district: "Pune", state: "Maharashtra" },
  moshi: { district: "Pune", state: "Maharashtra" },
  rahata: { district: "Ahilyanagar", state: "Maharashtra" },
  sangamner: { district: "Ahilyanagar", state: "Maharashtra" },
  kopargaon: { district: "Ahilyanagar", state: "Maharashtra" },
  shrirampur: { district: "Ahilyanagar", state: "Maharashtra" },
  ghodegaon: { district: "Ahilyanagar", state: "Maharashtra" },
  barshi: { district: "Solapur", state: "Maharashtra" },
  pandharpur: { district: "Solapur", state: "Maharashtra" },
  akluj: { district: "Solapur", state: "Maharashtra" },
  tasgaon: { district: "Sangli", state: "Maharashtra" },
  phaltan: { district: "Satara", state: "Maharashtra" },
  karad: { district: "Satara", state: "Maharashtra" },
  indore: { district: "Indore", state: "Madhya Pradesh" },
  ujjain: { district: "Ujjain", state: "Madhya Pradesh" },
  azadpur: { district: "North Delhi", state: "NCT of Delhi" },
};

function readStringArg(args: Record<string, unknown>, key: string): string {
  const val = args[key];
  return typeof val === "string" ? val.trim() : "";
}

function readNumberArg(args: Record<string, unknown>, key: string): number | null {
  const val = args[key];
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function resolveCropFromInput(rawCrop: string) {
  const trimmed = rawCrop.trim();
  if (!trimmed) return null;
  const direct = findCrop(trimmed);
  if (direct) return direct;

  const lower = trimmed.toLowerCase();
  return (
    crops.find(
      (c) =>
        c.id.toLowerCase() === lower ||
        c.commodity.toLowerCase().includes(lower) ||
        c.name.en.toLowerCase() === lower ||
        c.name.mr === trimmed ||
        c.name.hi === trimmed ||
        c.commodityAliases?.some((alias) => alias.toLowerCase() === lower),
    ) ?? null
  );
}

async function resolveOriginCoords(
  location: FarmLocation | null,
  district: string,
  state: string,
): Promise<Coords | null> {
  if (
    location &&
    typeof location.latitude === "number" &&
    Number.isFinite(location.latitude) &&
    typeof location.longitude === "number" &&
    Number.isFinite(location.longitude)
  ) {
    return { latitude: location.latitude, longitude: location.longitude };
  }
  if (district) {
    const builtIn = lookupDistrictCoords(district);
    if (builtIn) return builtIn;
  }
  if (district || state) {
    const hit = await geocodePlace({ district, state }).catch(() => null);
    if (hit) return { latitude: hit.latitude, longitude: hit.longitude };
  }
  return null;
}

async function runGetMandiPrices(
  args: Record<string, unknown>,
  ctx: MitraToolExecutionContext,
): Promise<MitraToolExecutionResult> {
  const rawCrop = readStringArg(args, "crop") || "Onion";
  const matchedCrop = resolveCropFromInput(rawCrop);
  const commodity = matchedCrop?.commodity ?? rawCrop;
  const cropName = matchedCrop ? matchedCrop.name[ctx.lang] : rawCrop;
  const cropId = matchedCrop?.id ?? rawCrop.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  const requestedMarket = readStringArg(args, "market");
  const requestedDistrict = readStringArg(args, "district");
  const requestedState = readStringArg(args, "state");

  // Infer district/state if user named a known town/mandi (e.g. "Lasalgaon", "Yeola")
  const townHint =
    KNOWN_TOWN_TO_DISTRICT[requestedMarket.toLowerCase()] ??
    KNOWN_TOWN_TO_DISTRICT[requestedDistrict.toLowerCase()] ??
    null;

  const effectiveDistrict =
    (requestedDistrict && !KNOWN_TOWN_TO_DISTRICT[requestedDistrict.toLowerCase()]
      ? canonicalDistrictName(requestedDistrict)
      : townHint?.district) ||
    ctx.location?.district ||
    ctx.profileDistrict ||
    "";

  const effectiveState =
    requestedState || townHint?.state || ctx.location?.state || ctx.profileState || "Maharashtra";

  const marketSearchTerm =
    requestedMarket ||
    (requestedDistrict && KNOWN_TOWN_TO_DISTRICT[requestedDistrict.toLowerCase()]
      ? requestedDistrict
      : "");

  const rawQty = readNumberArg(args, "quantity_quintals");
  const quantityQuintals =
    rawQty !== null && rawQty >= 1 && rawQty <= 500 ? Math.round(rawQty) : 20;

  const origin = await resolveOriginCoords(ctx.location, effectiveDistrict, effectiveState);

  const scoped = await getScopedMarketPrices({
    data: {
      commodity,
      state: effectiveState,
      ...(effectiveDistrict ? { district: effectiveDistrict } : {}),
      ...(origin ? { userLat: origin.latitude, userLon: origin.longitude } : {}),
    },
  });

  // Strictly validated real official records only (never synthetic benchmarks)
  const officialRecords = latestRollingPerMarket(scoped.records);

  if (officialRecords.length === 0) {
    return {
      isError: false,
      payload: {
        available: false,
        crop: cropName,
        district: effectiveDistrict || null,
        state: effectiveState,
        message:
          "No verified official market records are currently available for this crop and area.",
      },
    };
  }

  let candidatePool: PriceRecord[] = officialRecords;

  if (marketSearchTerm) {
    const targetKey = clientMarketKey(marketSearchTerm);
    const exactMarketHits = officialRecords.filter((rec) => {
      const key = clientMarketKey(rec.market);
      return (
        key === targetKey ||
        key.includes(targetKey) ||
        targetKey.includes(key) ||
        rec.market.toLowerCase().includes(marketSearchTerm.toLowerCase())
      );
    });
    if (exactMarketHits.length > 0) {
      // Include exact market matches first plus top 2 comparison mandis in the same district
      const districtPeers = officialRecords.filter(
        (rec) =>
          !exactMarketHits.includes(rec) &&
          effectiveDistrict &&
          marketDistrictMatches(rec.district, effectiveDistrict),
      );
      candidatePool = [...exactMarketHits, ...districtPeers.slice(0, 3)];
    }
  } else if (effectiveDistrict) {
    const inDistrict = officialRecords.filter((rec) =>
      marketDistrictMatches(rec.district, effectiveDistrict),
    );
    if (inDistrict.length > 0) {
      candidatePool = inDistrict;
    }
  }

  // Resolve real diesel rate (cached or live via existing MarketMitra transport helper)
  let dieselPrice = DEFAULT_DIESEL_PRICE_PER_LITRE;
  const cachedFuel = effectiveDistrict
    ? readCachedFuelRates(effectiveState, effectiveDistrict)
    : null;
  if (cachedFuel?.diesel) {
    dieselPrice = cachedFuel.diesel;
  } else {
    try {
      const liveFuel = await getLiveFuelRates({
        data: {
          state: effectiveState,
          ...(effectiveDistrict ? { district: effectiveDistrict } : {}),
        },
      });
      if (liveFuel?.diesel) {
        dieselPrice = liveFuel.diesel;
        if (effectiveDistrict) {
          writeCachedFuelRates(effectiveState, effectiveDistrict, liveFuel);
        }
      }
    } catch {
      // Keep default diesel estimate when live fuel feed is unreachable
    }
  }

  const scoredRows: MitraMandiCardRow[] = candidatePool.map((record) => {
    const marketCoords = locateMarketSync(record.market, record.district, record.state);
    const distanceKm =
      origin && marketCoords ? Math.max(1, Math.round(roadDistanceKm(origin, marketCoords))) : null;
    const calc = calculateMarketNet({
      modalPrice: record.modalPrice,
      quintals: quantityQuintals,
      distanceKm,
      fuelPricePerLitre: dieselPrice,
      feePercent: DEFAULT_MARKET_FEE_PERCENT,
    });
    const grossValue = calc.grossValue;
    const transportCost = calc.transportCost;
    const netInHand = calc.netInHand;
    const netPerQuintal = calc.netPerQuintal;

    return {
      market: record.market,
      district: record.district,
      state: record.state,
      variety: record.variety,
      modalPrice: record.modalPrice,
      minPrice: record.minPrice,
      maxPrice: record.maxPrice,
      date: record.date,
      sourceLabel: sourceBadgeLabel(record.providerId),
      distanceKm,
      transportCost,
      grossValue,
      netInHand,
      netPerQuintal,
    };
  });

  // Sort by highest Net in Hand (keeping explicitly requested market first if present)
  const targetMarketKey = marketSearchTerm ? clientMarketKey(marketSearchTerm) : "";
  scoredRows.sort((a, b) => {
    if (targetMarketKey) {
      const aMatch = clientMarketKey(a.market).includes(targetMarketKey);
      const bMatch = clientMarketKey(b.market).includes(targetMarketKey);
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
    }
    return b.netInHand - a.netInHand;
  });

  const topRows = scoredRows.slice(0, 4);
  const latestDate =
    topRows.reduce((latest, r) => (r.date > latest ? r.date : latest), "") || scoped.latestDate;
  const locationLabel = [effectiveDistrict, effectiveState].filter(Boolean).join(", ");

  const card: MitraLiveMandiCard = {
    kind: "mandi",
    cropId,
    cropName,
    commodity,
    quantityQuintals,
    locationLabel,
    latestDate,
    rows: topRows,
  };

  return {
    isError: false,
    card,
    payload: {
      available: true,
      crop: cropName,
      commodity,
      quantity_quintals: quantityQuintals,
      latest_reporting_date: latestDate,
      markets: topRows.map((row) => ({
        market: row.market,
        district: row.district,
        variety: row.variety,
        modal_price_per_quintal_inr: row.modalPrice,
        min_price_inr: row.minPrice,
        max_price_inr: row.maxPrice,
        distance_km: row.distanceKm,
        estimated_fuel_cost_inr: row.transportCost,
        net_in_hand_inr: row.netInHand,
        date: row.date,
        source: row.sourceLabel,
      })),
    },
  };
}

async function runGetWeatherToday(
  args: Record<string, unknown>,
  ctx: MitraToolExecutionContext,
): Promise<MitraToolExecutionResult> {
  const requestedLoc = readStringArg(args, "location");
  const requestedDistrict = readStringArg(args, "district");
  const requestedState = readStringArg(args, "state");

  let latitude: number | null = null;
  let longitude: number | null = null;
  let locationLabel = "";

  const wantsCustomPlace = Boolean(requestedLoc || requestedDistrict);
  if (wantsCustomPlace) {
    const stateHint = requestedState || ctx.location?.state || ctx.profileState || "";
    const hit = await geocodePlace({
      ...(requestedLoc ? { city: requestedLoc } : {}),
      ...(requestedDistrict ? { district: requestedDistrict } : {}),
      ...(stateHint ? { state: stateHint } : {}),
    }).catch(() => null);
    if (hit) {
      latitude = hit.latitude;
      longitude = hit.longitude;
      locationLabel = [hit.name, hit.district]
        .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
        .join(", ");
    } else if (requestedDistrict) {
      const builtIn = lookupDistrictCoords(requestedDistrict);
      if (builtIn) {
        latitude = builtIn.latitude;
        longitude = builtIn.longitude;
        locationLabel = requestedDistrict;
      }
    }
  }

  if (latitude === null || longitude === null) {
    if (ctx.location?.latitude != null && ctx.location?.longitude != null) {
      latitude = ctx.location.latitude;
      longitude = ctx.location.longitude;
      locationLabel = ctx.location.place || ctx.location.district || ctx.location.state;
    } else {
      const fallbackDistrict = ctx.location?.district || ctx.profileDistrict || "";
      const fallbackState = ctx.location?.state || ctx.profileState || "";
      if (fallbackDistrict || fallbackState) {
        const coords = await resolveOriginCoords(null, fallbackDistrict, fallbackState);
        if (coords) {
          latitude = coords.latitude;
          longitude = coords.longitude;
          locationLabel = [fallbackDistrict, fallbackState].filter(Boolean).join(", ");
        }
      }
    }
  }

  if (latitude === null || longitude === null) {
    return {
      isError: false,
      payload: {
        available: false,
        message:
          "Location coordinates are not set yet. Ask the farmer which town or district to check.",
      },
    };
  }

  const weather = await getWeather(latitude, longitude);
  if (!weather.ok) {
    return {
      isError: false,
      payload: {
        available: false,
        location: locationLabel,
        message: weather.error || "Live weather is temporarily unavailable.",
      },
    };
  }

  const actions = computeFarmReadiness(weather, ctx.lang);
  const verdict = heroFarmerVerdict(weather, ctx.lang);
  const condition = conditionLabel(weather.current.code, ctx.lang);
  const bestWin = bestFarmingWindow(weather, ctx.lang);
  const today = weather.days[0];

  const card: MitraLiveWeatherCard = {
    kind: "weather",
    locationLabel: locationLabel || "Farm location",
    temperature: weather.current.temperature,
    maxTemp: today?.max ?? null,
    minTemp: today?.min ?? null,
    condition,
    rainChance: today?.rainChance ?? weather.current.rainChance ?? null,
    windKmh: weather.current.wind,
    verdict,
    bestWindow: bestWin?.window ?? null,
    source: weather.source,
    actions,
  };

  return {
    isError: false,
    card,
    payload: {
      available: true,
      location: card.locationLabel,
      temperature_c: weather.current.temperature,
      today_high_c: today?.max ?? null,
      today_low_c: today?.min ?? null,
      condition,
      rain_chance_percent: card.rainChance,
      rain_mm_today: today?.rainMm ?? null,
      wind_kmh: weather.current.wind,
      verdict,
      best_spray_window: card.bestWindow,
      todays_work: actions.map((tile) => ({
        task: tile.id,
        label: tile.title,
        status: tile.status,
        note: tile.detail,
      })),
    },
  };
}

function scoreSchemeMatch(
  scheme: FarmerScheme,
  query: string,
  slug: string,
  userStateCode: string,
): number {
  const cleanSlug = slug.trim().toLowerCase();
  if (
    cleanSlug &&
    (scheme.slug.toLowerCase() === cleanSlug || scheme.id.toLowerCase() === cleanSlug)
  ) {
    return 1000;
  }

  const q = query.trim().toLowerCase();
  if (!q) return 0;

  let score = 0;
  const hay = [
    scheme.slug,
    scheme.title.en,
    scheme.title.mr,
    scheme.title.hi,
    scheme.shortTitle.en,
    scheme.shortTitle.mr,
    scheme.shortTitle.hi,
    scheme.benefitHeadline.en,
    scheme.benefitHeadline.mr,
    scheme.benefitHeadline.hi,
    scheme.summary.en,
    scheme.category,
  ]
    .join(" ")
    .toLowerCase();

  if (scheme.slug.toLowerCase() === q) score += 400;
  if (hay.includes(q)) score += 160;

  const tokens = q.split(/[\s,/-]+/).filter((t) => t.length >= 2);
  for (const token of tokens) {
    if (scheme.slug.toLowerCase().includes(token)) score += 60;
    if (scheme.title.en.toLowerCase().includes(token)) score += 50;
    if (
      scheme.title.mr.toLowerCase().includes(token) ||
      scheme.title.hi.toLowerCase().includes(token)
    ) {
      score += 55;
    }
    if (hay.includes(token)) score += 20;
  }

  // Common farmer shorthand boosts
  if (/pm\s*-?\s*kisan|पीएम किसान|किसान सम्मान/.test(q) && scheme.slug.includes("pm-kisan"))
    score += 250;
  if (
    /fasal\s*bima|pmfby|पीक विमा|फसल बीमा|insurance/.test(q) &&
    (scheme.slug.includes("pmfby") || scheme.category === "insurance")
  )
    score += 200;
  if (/namo|नमो शेतकरी/.test(q) && scheme.slug.includes("namo")) score += 250;
  if (
    /kusum|solar|सौर|सोलर/.test(q) &&
    (scheme.slug.includes("kusum") || scheme.category === "solar")
  )
    score += 200;
  if (/kcc|credit card|किसान क्रेडिट/.test(q) && scheme.slug.includes("kcc")) score += 220;
  if (/drip|ठिबक|सिंचन|irrigation/.test(q) && scheme.category === "irrigation") score += 150;
  if (/mahadbt|महाडीबीटी/.test(q) && scheme.stateCode === "MH") score += 140;

  if (score > 0 && userStateCode && scheme.stateCode === userStateCode) {
    score += 35;
  }
  return score;
}

async function runGetSchemeChecklist(
  args: Record<string, unknown>,
  ctx: MitraToolExecutionContext,
): Promise<MitraToolExecutionResult> {
  const query = readStringArg(args, "query");
  const slug = readStringArg(args, "slug");
  const stateArg = readStringArg(args, "state") || ctx.location?.state || ctx.profileState || "";
  const userStateCode = stateArg ? (resolveStateCode(stateArg) ?? "") : "";

  const published = await ctx.queryClient.ensureQueryData(publishedSchemesQueryOptions());
  const allSchemes = published.schemes ?? [];

  if (allSchemes.length === 0) {
    return {
      isError: false,
      payload: {
        available: false,
        message: "Official scheme details are temporarily unavailable.",
      },
    };
  }

  let bestScheme: FarmerScheme | null = null;
  let bestScore = 0;

  for (const scheme of allSchemes) {
    const score = scoreSchemeMatch(scheme, query, slug, userStateCode);
    if (score > bestScore) {
      bestScore = score;
      bestScheme = scheme;
    }
  }

  if (!bestScheme || bestScore === 0) {
    return {
      isError: false,
      payload: {
        available: false,
        query,
        message: "No matching official scheme was found in MarketMitra for that request.",
      },
    };
  }

  const card: MitraLiveSchemeCard = {
    kind: "scheme",
    scheme: bestScheme,
  };

  return {
    isError: false,
    card,
    payload: {
      available: true,
      slug: bestScheme.slug,
      title: bestScheme.title[ctx.lang] || bestScheme.title.en,
      level: bestScheme.level,
      benefit: bestScheme.benefitHeadline[ctx.lang] || bestScheme.benefitHeadline.en,
      eligibility: bestScheme.whoEligible[ctx.lang].slice(0, 3),
      documents: bestScheme.documents.map((doc) => doc.label[ctx.lang] || doc.label.en),
      apply_mode: bestScheme.applyMode[ctx.lang] || bestScheme.applyMode.en,
      deadline: bestScheme.deadlineText[ctx.lang] || bestScheme.deadlineText.en,
      portal_url: bestScheme.portalUrl,
      source: bestScheme.sourceName,
    },
  };
}

/**
 * Executes a declared Mitra Live function call against MarketMitra's real data sources.
 */
export async function executeMitraLiveTool(
  name: string,
  args: Record<string, unknown> | undefined,
  ctx: MitraToolExecutionContext,
): Promise<MitraToolExecutionResult> {
  const safeArgs = args && typeof args === "object" ? args : {};
  try {
    if (name === "get_mandi_prices") {
      return await runGetMandiPrices(safeArgs, ctx);
    }
    if (name === "get_weather_today") {
      return await runGetWeatherToday(safeArgs, ctx);
    }
    if (name === "get_scheme_checklist") {
      return await runGetSchemeChecklist(safeArgs, ctx);
    }
    return {
      isError: true,
      payload: { error: `Unknown tool: ${name}` },
    };
  } catch (err) {
    console.error("[MitraLive] tool execution failed", {
      tool: name,
      type: err instanceof Error ? err.name : "Error",
    });
    return {
      isError: true,
      payload: {
        available: false,
        error: "Live data lookup failed temporarily. Inform the farmer calmly.",
      },
    };
  }
}
