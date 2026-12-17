import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { normalizeStateName } from "@/lib/geo-hierarchy";

/* ----------------------------------------------------------- Types & Caches */

export type IndiaPlaceHit = {
  key: string;
  primary: string;
  secondary: string;
  village: string;
  taluka: string;
  district: string;
  state: string;
  latitude: number;
  longitude: number;
  kind: "village" | "taluka" | "district";
};

export type RoadRouteResult = {
  id: string;
  distanceKm: number;
  durationMin: number | null;
  exact: boolean;
};

export type LiveFuelRateResult = {
  petrol: number;
  diesel: number;
  state: string;
  matchedDistrict: string | null;
  isLive: boolean;
  source: string;
  updatedDate: string;
};

type CacheEntry<T> = { value: T; expiresAt: number };

const placeSearchCache = new Map<string, CacheEntry<IndiaPlaceHit[]>>();
const routePairCache = new Map<string, CacheEntry<{ distanceKm: number; durationMin: number | null }>>();
const fuelRateCache = new Map<string, CacheEntry<LiveFuelRateResult>>();

const PLACE_CACHE_TTL_MS = 30 * 60 * 1000;
const ROUTE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FUEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function readCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number, maxSize: number) {
  if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/* ------------------------------------------- 1. India Village/Place Geocoder */

function cleanAdminName(value: string | undefined | null): string {
  if (!value) return "";
  return value
    .replace(/\s+(?:District|Taluka|Tehsil|Sub-District|Subdistrict|Mandal|Division)$/i, "")
    .trim();
}

function dedupePlaceHits(hits: IndiaPlaceHit[]): IndiaPlaceHit[] {
  const seen = new Set<string>();
  const out: IndiaPlaceHit[] = [];
  for (const hit of hits) {
    const sig = `${hit.primary.toLowerCase()}|${hit.district.toLowerCase()}|${hit.state.toLowerCase()}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(hit);
  }
  return out;
}

type PhotonResponse = {
  features?: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: {
      name?: string;
      city?: string;
      county?: string;
      district?: string;
      state?: string;
      countrycode?: string;
      osm_value?: string;
    };
  }>;
};

type NominatimItem = {
  lat?: string;
  lon?: string;
  name?: string;
  addresstype?: string;
  display_name?: string;
  address?: {
    village?: string;
    hamlet?: string;
    suburb?: string;
    town?: string;
    city?: string;
    county?: string;
    state_district?: string;
    state?: string;
    country_code?: string;
  };
};

async function queryPhotonIndia(query: string): Promise<IndiaPlaceHit[]> {
  try {
    const url = new URL("https://photon.komoot.io/api/");
    url.searchParams.set("q", `${query} India`);
    url.searchParams.set("limit", "6");
    url.searchParams.set("lang", "en");

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "MarketMitra/1.0 (+https://marketmitra.in)",
        accept: "application/json",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as PhotonResponse;

    const hits: IndiaPlaceHit[] = [];
    for (const feature of json.features ?? []) {
      const props = feature.properties;
      const coords = feature.geometry?.coordinates;
      if (!props || !coords || coords.length < 2) continue;
      if (props.countrycode && props.countrycode.toUpperCase() !== "IN") continue;

      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      // Sanity check India bounding box
      if (lat < 6 || lat > 38 || lon < 67 || lon > 98) continue;

      const rawState = props.state?.trim() ?? "";
      const state = (rawState ? normalizeStateName(rawState) ?? rawState : "").trim();
      const district = cleanAdminName(props.county || props.district);
      const city = cleanAdminName(props.city);
      const name = cleanAdminName(props.name);
      if (!name || !state) continue;

      // Skip POIs like railway stations, hospitals, schools when searching farm locations
      const osmVal = (props.osm_value ?? "").toLowerCase();
      if (
        /(?:station|hospital|school|college|bank|atm|hotel|restaurant|temple|mosque|bus_stop|pharmacy|clinic)/i.test(
          osmVal,
        ) ||
        /\b(?:railway station|bus stand|hospital|college|school|police|airport|junction)\b/i.test(
          name,
        )
      ) {
        continue;
      }

      const resolvedDistrict = district || city || name;
      const isDistrict =
        osmVal === "district" ||
        osmVal === "county" ||
        name.toLowerCase() === resolvedDistrict.toLowerCase();
      const isVillage = osmVal === "village" || osmVal === "hamlet" || osmVal === "suburb";
      const taluka = isDistrict ? resolvedDistrict : city || name;
      const village = isVillage ? name : "";

      hits.push({
        key: `ph:${lat.toFixed(4)},${lon.toFixed(4)}:${name}`,
        primary: name,
        secondary: [taluka !== name ? taluka : "", resolvedDistrict !== name ? resolvedDistrict : "", state]
          .filter(Boolean)
          .join(", "),
        village,
        taluka,
        district: resolvedDistrict,
        state,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
        kind: isDistrict ? "district" : isVillage ? "village" : "taluka",
      });
    }
    return hits;
  } catch {
    return [];
  }
}

async function queryNominatimIndia(query: string): Promise<IndiaPlaceHit[]> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("countrycodes", "in");
    url.searchParams.set("limit", "6");

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "MarketMitra/1.0 (+https://marketmitra.in)",
        accept: "application/json",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return [];
    const rows = (await response.json()) as NominatimItem[];

    const hits: IndiaPlaceHit[] = [];
    for (const row of rows ?? []) {
      const addr = row.address;
      if (!addr) continue;
      const lat = Number(row.lat);
      const lon = Number(row.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      const rawState = addr.state?.trim() ?? "";
      const state = (rawState ? normalizeStateName(rawState) ?? rawState : "").trim();
      if (!state) continue;

      const village = cleanAdminName(addr.village || addr.hamlet || addr.suburb);
      const taluka = cleanAdminName(addr.county || addr.town || addr.city);
      const district = cleanAdminName(addr.state_district || addr.city || addr.county);
      const primary = village || taluka || cleanAdminName(row.name) || district;
      if (!primary) continue;

      const resolvedDistrict = district || taluka || primary;
      const resolvedTaluka = taluka || primary;
      const kind: IndiaPlaceHit["kind"] = village
        ? "village"
        : primary.toLowerCase() === resolvedDistrict.toLowerCase()
          ? "district"
          : "taluka";

      hits.push({
        key: `nom:${lat.toFixed(4)},${lon.toFixed(4)}:${primary}`,
        primary,
        secondary: [
          resolvedTaluka !== primary ? resolvedTaluka : "",
          resolvedDistrict !== primary ? resolvedDistrict : "",
          state,
        ]
          .filter(Boolean)
          .join(", "),
        village,
        taluka: resolvedTaluka,
        district: resolvedDistrict,
        state,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
        kind,
      });
    }
    return hits;
  } catch {
    return [];
  }
}

export const searchIndiaPlaces = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        query: z.string().trim().min(2).max(120),
        state: z.string().trim().max(64).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<IndiaPlaceHit[]> => {
    const cacheKey = `${data.query.toLowerCase()}|${(data.state ?? "").toLowerCase()}`;
    const cached = readCache(placeSearchCache, cacheKey);
    if (cached) return cached;

    const scopedQuery =
      data.state && !data.query.toLowerCase().includes(data.state.toLowerCase())
        ? `${data.query}, ${data.state}`
        : data.query;

    const [nominatimHits, photonHits] = await Promise.all([
      queryNominatimIndia(scopedQuery),
      queryPhotonIndia(scopedQuery),
    ]);

    let merged = dedupePlaceHits([...nominatimHits, ...photonHits]);
    if (merged.length === 0 && scopedQuery !== data.query) {
      const [broadNom, broadPh] = await Promise.all([
        queryNominatimIndia(data.query),
        queryPhotonIndia(data.query),
      ]);
      merged = dedupePlaceHits([...broadNom, ...broadPh]);
    }

    const result = merged.slice(0, 8);
    writeCache(placeSearchCache, cacheKey, result, PLACE_CACHE_TTL_MS, 250);
    return result;
  });

/* ------------------------------------------- 2. Exact OSRM Road Routing */

function coordPairKey(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): string {
  return `${a.latitude.toFixed(4)},${a.longitude.toFixed(4)}->${b.latitude.toFixed(4)},${b.longitude.toFixed(4)}`;
}

export const getRoadRoutes = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        origin: z.object({
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
        }),
        destinations: z
          .array(
            z.object({
              id: z.string().min(1).max(140),
              latitude: z.number().min(-90).max(90),
              longitude: z.number().min(-180).max(180),
            }),
          )
          .min(1)
          .max(25),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; routes: RoadRouteResult[] }> => {
    const resolved: RoadRouteResult[] = [];
    const uncached: typeof data.destinations = [];

    for (const dest of data.destinations) {
      const hit = readCache(routePairCache, coordPairKey(data.origin, dest));
      if (hit) {
        resolved.push({
          id: dest.id,
          distanceKm: hit.distanceKm,
          durationMin: hit.durationMin,
          exact: true,
        });
      } else {
        uncached.push(dest);
      }
    }

    if (uncached.length === 0) {
      return { ok: true, routes: resolved };
    }

    try {
      const coordList = [
        `${data.origin.longitude.toFixed(5)},${data.origin.latitude.toFixed(5)}`,
        ...uncached.map((d) => `${d.longitude.toFixed(5)},${d.latitude.toFixed(5)}`),
      ].join(";");

      const url = `https://router.project-osrm.org/table/v1/driving/${coordList}?sources=0&annotations=distance,duration`;
      const response = await fetch(url, {
        headers: {
          "User-Agent": "MarketMitra/1.0 (+https://marketmitra.in)",
          accept: "application/json",
        },
        signal: AbortSignal.timeout(7000),
      });

      if (!response.ok) {
        return { ok: resolved.length > 0, routes: resolved };
      }

      const json = (await response.json()) as {
        code?: string;
        distances?: Array<Array<number | null>>;
        durations?: Array<Array<number | null>>;
      };

      const distanceRow = json.distances?.[0];
      const durationRow = json.durations?.[0];

      if (json.code !== "Ok" || !distanceRow) {
        return { ok: resolved.length > 0, routes: resolved };
      }

      for (let i = 0; i < uncached.length; i += 1) {
        const dest = uncached[i]!;
        const meters = distanceRow[i + 1];
        const seconds = durationRow?.[i + 1];
        if (typeof meters !== "number" || !Number.isFinite(meters) || meters < 0) continue;

        const distanceKm = Math.max(0.5, Number((meters / 1000).toFixed(1)));
        const durationMin =
          typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
            ? Math.max(1, Math.round(seconds / 60))
            : null;

        writeCache(
          routePairCache,
          coordPairKey(data.origin, dest),
          { distanceKm, durationMin },
          ROUTE_CACHE_TTL_MS,
          2000,
        );

        resolved.push({
          id: dest.id,
          distanceKm,
          durationMin,
          exact: true,
        });
      }

      return { ok: resolved.length > 0, routes: resolved };
    } catch {
      return { ok: resolved.length > 0, routes: resolved };
    }
  });

/* ------------------------------------------- 3. Live Indian Fuel Rates */

const STATE_FUEL_SLUGS: Record<string, string> = {
  "andhra pradesh": "andhra-pradesh",
  "arunachal pradesh": "arunachal-pradesh",
  assam: "assam",
  bihar: "bihar",
  chandigarh: "chandigarh",
  chhattisgarh: "chhattisgarh",
  delhi: "delhi",
  goa: "goa",
  gujarat: "gujarat",
  haryana: "haryana",
  "himachal pradesh": "himachal-pradesh",
  "jammu & kashmir": "jammu-and-kashmir",
  jharkhand: "jharkhand",
  karnataka: "karnataka",
  kerala: "kerala",
  "madhya pradesh": "madhya-pradesh",
  maharashtra: "maharashtra",
  manipur: "manipur",
  meghalaya: "meghalaya",
  mizoram: "mizoram",
  nagaland: "nagaland",
  odisha: "odisha",
  puducherry: "puducherry",
  punjab: "punjab",
  rajasthan: "rajasthan",
  sikkim: "sikkim",
  "tamil nadu": "tamil-nadu",
  telangana: "telangana",
  tripura: "tripura",
  "uttar pradesh": "uttar-pradesh",
  uttarakhand: "uttarakhand",
  "west bengal": "west-bengal",
};

/** Honest fallback state reference rates used ONLY when live fuel feeds fail. */
const REFERENCE_FUEL_RATES: Record<string, { petrol: number; diesel: number }> = {
  maharashtra: { petrol: 105.0, diesel: 91.5 },
  gujarat: { petrol: 95.0, diesel: 90.5 },
  karnataka: { petrol: 103.0, diesel: 89.0 },
  "madhya pradesh": { petrol: 107.0, diesel: 92.5 },
  rajasthan: { petrol: 105.5, diesel: 91.0 },
  "uttar pradesh": { petrol: 95.0, diesel: 88.2 },
  punjab: { petrol: 97.5, diesel: 88.0 },
  haryana: { petrol: 95.5, diesel: 88.3 },
  "andhra pradesh": { petrol: 109.5, diesel: 97.5 },
  telangana: { petrol: 107.5, diesel: 95.8 },
  "tamil nadu": { petrol: 101.0, diesel: 92.6 },
  kerala: { petrol: 107.5, diesel: 96.4 },
  bihar: { petrol: 106.0, diesel: 93.0 },
  "west bengal": { petrol: 105.5, diesel: 92.0 },
  odisha: { petrol: 101.5, diesel: 93.2 },
  delhi: { petrol: 94.8, diesel: 87.7 },
};

const DISTRICT_ALIASES: Record<string, string[]> = {
  ahilyanagar: ["ahmednagar", "ahmadnagar", "ahilyanagar"],
  ahmednagar: ["ahmednagar", "ahmadnagar", "ahilyanagar"],
  ahmadnagar: ["ahmednagar", "ahmadnagar", "ahilyanagar"],
  "chhatrapati sambhajinagar": ["aurangabad", "chhatrapati sambhajinagar", "sambhajinagar"],
  aurangabad: ["aurangabad", "chhatrapati sambhajinagar"],
  dharashiv: ["osmanabad", "dharashiv"],
  osmanabad: ["osmanabad", "dharashiv"],
  belagavi: ["belgaum", "belagavi"],
  bengaluru: ["bangalore", "bengaluru"],
  mysuru: ["mysore", "mysuru"],
  nasik: ["nashik", "nasik"],
  nashik: ["nashik", "nasik"],
};

async function fetchNdtvStateFuel(
  fuel: "petrol" | "diesel",
  stateSlug: string,
  district?: string,
): Promise<{ rate: number; matchedDistrict: string | null } | null> {
  try {
    const url = `https://www.ndtv.com/fuel-prices/${fuel}-price-in-${stateSlug}-state`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "MarketMitra/1.0 (+https://marketmitra.in)",
        accept: "text/html",
      },
      signal: AbortSignal.timeout(5500),
    });
    if (!response.ok) return null;
    const html = await response.text();

    const entries: Array<{ name: string; rate: number }> = [];
    const rowRegex =
      /<tr[^>]*>\s*<td[^>]*>\s*<a[^>]*>([^<]{2,50})<\/a>\s*<\/td>\s*<td[^>]*>\s*([0-9]{2,3}\.\d{1,2})\s*(?:₹\/L|Rs)?/gi;

    let match: RegExpExecArray | null;
    while ((match = rowRegex.exec(html)) !== null) {
      const name = match[1]?.trim() ?? "";
      const rate = Number(match[2]);
      if (name && Number.isFinite(rate) && rate >= 60 && rate <= 160) {
        entries.push({ name, rate });
      }
    }

    if (entries.length === 0) return null;

    if (district?.trim()) {
      const normDist = district.trim().toLowerCase();
      const aliasList = DISTRICT_ALIASES[normDist] ?? [normDist];
      const exact = entries.find((e) => {
        const lower = e.name.toLowerCase();
        return aliasList.some((alias) => lower === alias || lower.includes(alias) || alias.includes(lower));
      });
      if (exact) {
        return { rate: Number(exact.rate.toFixed(2)), matchedDistrict: exact.name };
      }
    }

    // Fallback to state average across listed districts when specific district isn't listed
    const avg = entries.reduce((sum, item) => sum + item.rate, 0) / entries.length;
    return { rate: Number(avg.toFixed(2)), matchedDistrict: null };
  } catch {
    return null;
  }
}

export const getLiveFuelRates = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        state: z.string().trim().min(1).max(64).default("Maharashtra"),
        district: z.string().trim().max(64).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<LiveFuelRateResult> => {
    const normalizedState = normalizeStateName(data.state) ?? data.state.trim();
    const stateKey = normalizedState.toLowerCase();
    const districtKey = (data.district ?? "").trim().toLowerCase();
    const cacheKey = `${stateKey}|${districtKey}`;

    const cached = readCache(fuelRateCache, cacheKey);
    if (cached) return cached;

    const slug = STATE_FUEL_SLUGS[stateKey] ?? stateKey.replace(/[^a-z0-9]+/g, "-");
    const [petrolRes, dieselRes] = await Promise.all([
      fetchNdtvStateFuel("petrol", slug, data.district),
      fetchNdtvStateFuel("diesel", slug, data.district),
    ]);

    const todayIso = new Date().toISOString().slice(0, 10);

    if (petrolRes && dieselRes) {
      const liveResult: LiveFuelRateResult = {
        petrol: petrolRes.rate,
        diesel: dieselRes.rate,
        state: normalizedState,
        matchedDistrict: petrolRes.matchedDistrict ?? dieselRes.matchedDistrict,
        isLive: true,
        source: "Live fuel feed (NDTV)",
        updatedDate: todayIso,
      };
      writeCache(fuelRateCache, cacheKey, liveResult, FUEL_CACHE_TTL_MS, 200);
      return liveResult;
    }

    const fallback = REFERENCE_FUEL_RATES[stateKey] ?? { petrol: 102.0, diesel: 90.0 };
    const fallbackResult: LiveFuelRateResult = {
      petrol: petrolRes?.rate ?? fallback.petrol,
      diesel: dieselRes?.rate ?? fallback.diesel,
      state: normalizedState,
      matchedDistrict: petrolRes?.matchedDistrict ?? dieselRes?.matchedDistrict ?? null,
      isLive: false,
      source: "State reference rate (live feed unavailable)",
      updatedDate: "2026-12",
    };
    writeCache(fuelRateCache, cacheKey, fallbackResult, 30 * 60 * 1000, 200);
    return fallbackResult;
  });
