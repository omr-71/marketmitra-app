/**
 * Resolve mandi coordinates so transport distance is a real geographic distance
 * rendered in 0ms via synchronous known-mandi lookup + Haversine road factor,
 * with optional background Open-Meteo geocoding (strict 2.5s timeout) and
 * localStorage caching for obscure mandis.
 */
import type { Coords } from "./transport";
import { combineAbortSignals } from "./swr-cache";

const CACHE_KEY = "mm-market-geo";
const MISS = "none";
const GEO_TIMEOUT_MS = 2500;

type CacheShape = Record<string, { lat: number; lon: number } | typeof MISS>;

/**
 * Verified geographic coordinates of major APMC market yards and district centers
 * for instant 0ms Haversine distance calculations without blocking UI renders.
 */
const KNOWN_MANDI_COORDS: Record<string, Coords> = {
  // Nashik district & major mandis
  lasalgaon: { latitude: 20.1436, longitude: 74.2392 },
  pimpalgaon: { latitude: 20.1683, longitude: 73.9877 },
  "pimpalgaon baswant": { latitude: 20.1683, longitude: 73.9877 },
  nashik: { latitude: 19.9975, longitude: 73.7898 },
  nasik: { latitude: 19.9975, longitude: 73.7898 },
  yeola: { latitude: 20.0427, longitude: 74.4892 },
  kalwan: { latitude: 20.4995, longitude: 74.0273 },
  malegaon: { latitude: 20.5579, longitude: 74.5287 },
  chandwad: { latitude: 20.3266, longitude: 74.2449 },
  sinnar: { latitude: 19.845, longitude: 73.9985 },
  satana: { latitude: 20.5944, longitude: 74.2054 },
  niphad: { latitude: 20.0771, longitude: 74.1072 },
  devala: { latitude: 20.4648, longitude: 74.241 },
  deola: { latitude: 20.4648, longitude: 74.241 },
  dindori: { latitude: 20.2036, longitude: 73.8359 },
  manmad: { latitude: 20.2551, longitude: 74.4375 },
  nandgaon: { latitude: 20.3095, longitude: 74.6579 },
  umrane: { latitude: 20.386, longitude: 74.265 },
  vinnchur: { latitude: 20.1045, longitude: 74.2442 },
  vinchur: { latitude: 20.1045, longitude: 74.2442 },
  // Pune district
  pune: { latitude: 18.5204, longitude: 73.8567 },
  moshi: { latitude: 18.674, longitude: 73.8482 },
  junnar: { latitude: 19.2086, longitude: 73.8744 },
  manchar: { latitude: 19.0044, longitude: 73.9442 },
  khed: { latitude: 18.855, longitude: 73.8842 },
  rajgurunagar: { latitude: 18.855, longitude: 73.8842 },
  shirur: { latitude: 18.8266, longitude: 74.3752 },
  baramati: { latitude: 18.1517, longitude: 74.5768 },
  indapur: { latitude: 18.1135, longitude: 75.0258 },
  daund: { latitude: 18.4648, longitude: 74.5789 },
  // Ahmednagar / Ahilyanagar
  ahmednagar: { latitude: 19.0948, longitude: 74.748 },
  ahilyanagar: { latitude: 19.0948, longitude: 74.748 },
  rahata: { latitude: 19.7145, longitude: 74.4777 },
  sangamner: { latitude: 19.5771, longitude: 74.2079 },
  kopargaon: { latitude: 19.8834, longitude: 74.4789 },
  shrirampur: { latitude: 19.6194, longitude: 74.6565 },
  newasa: { latitude: 19.5536, longitude: 74.928 },
  rahuri: { latitude: 19.3924, longitude: 74.6488 },
  ghodegaon: { latitude: 19.048, longitude: 73.835 },
  // Solapur
  solapur: { latitude: 17.6599, longitude: 75.9064 },
  barshi: { latitude: 18.2345, longitude: 75.6915 },
  karmala: { latitude: 18.4046, longitude: 75.1955 },
  pandharpur: { latitude: 17.6746, longitude: 75.3237 },
  mangalwedha: { latitude: 17.5082, longitude: 75.4487 },
  akluj: { latitude: 17.8891, longitude: 75.0238 },
  // Jalgaon, Dhule, Nandurbar
  jalgaon: { latitude: 21.0077, longitude: 75.5626 },
  bhusawal: { latitude: 21.0436, longitude: 75.7851 },
  chalisgaon: { latitude: 20.4614, longitude: 75.0029 },
  chopda: { latitude: 21.2465, longitude: 75.2966 },
  raver: { latitude: 21.2484, longitude: 76.0342 },
  dhule: { latitude: 20.9042, longitude: 74.7749 },
  nandurbar: { latitude: 21.3707, longitude: 74.2409 },
  // Western & Southern Maharashtra
  kolhapur: { latitude: 16.705, longitude: 74.2433 },
  gadhinglaj: { latitude: 16.2244, longitude: 74.3496 },
  jaysingpur: { latitude: 16.774, longitude: 74.5579 },
  sangli: { latitude: 16.8524, longitude: 74.5815 },
  satara: { latitude: 17.6805, longitude: 74.0183 },
  karad: { latitude: 17.2891, longitude: 74.1817 },
  phaltan: { latitude: 17.9912, longitude: 74.4317 },
  // Marathwada & Vidarbha
  aurangabad: { latitude: 19.8762, longitude: 75.3433 },
  "chhatrapati sambhajinagar": { latitude: 19.8762, longitude: 75.3433 },
  jalna: { latitude: 19.8347, longitude: 75.8816 },
  latur: { latitude: 18.4088, longitude: 76.5604 },
  nanded: { latitude: 19.1383, longitude: 77.321 },
  parbhani: { latitude: 19.2608, longitude: 76.7748 },
  beed: { latitude: 18.9891, longitude: 75.7601 },
  osmanabad: { latitude: 18.186, longitude: 76.0419 },
  dharashiv: { latitude: 18.186, longitude: 76.0419 },
  amravati: { latitude: 20.932, longitude: 77.7523 },
  achalpur: { latitude: 21.2571, longitude: 77.5101 },
  morshi: { latitude: 21.3264, longitude: 78.0128 },
  warud: { latitude: 21.4664, longitude: 78.2683 },
  nagpur: { latitude: 21.1458, longitude: 79.0882 },
  kalameshwar: { latitude: 21.2339, longitude: 78.9178 },
  katol: { latitude: 21.2738, longitude: 78.5877 },
  saoner: { latitude: 21.3871, longitude: 78.9206 },
  akola: { latitude: 20.7002, longitude: 77.0082 },
  buldhana: { latitude: 20.5292, longitude: 76.1842 },
  yavatmal: { latitude: 20.3888, longitude: 78.1204 },
  wardha: { latitude: 20.7453, longitude: 78.6022 },
  // Other major Indian agri hubs
  indore: { latitude: 22.7196, longitude: 75.8577 },
  ujjain: { latitude: 23.1765, longitude: 75.7885 },
  bhopal: { latitude: 23.2599, longitude: 77.4126 },
  surat: { latitude: 21.1702, longitude: 72.8311 },
  rajkot: { latitude: 22.3039, longitude: 70.8022 },
  ahmedabad: { latitude: 23.0225, longitude: 72.5714 },
  bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  bangalore: { latitude: 12.9716, longitude: 77.5946 },
  hyderabad: { latitude: 17.385, longitude: 78.4867 },
  jaipur: { latitude: 26.9124, longitude: 75.7873 },
  delhi: { latitude: 28.7041, longitude: 77.1025 },
  azadpur: { latitude: 28.7155, longitude: 77.1775 },
};

let memoryGeoCache: CacheShape | null = null;

function readCache(): CacheShape {
  if (memoryGeoCache) return memoryGeoCache;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    memoryGeoCache = raw ? (JSON.parse(raw) as CacheShape) : {};
    return memoryGeoCache;
  } catch {
    memoryGeoCache = {};
    return memoryGeoCache;
  }
}

function writeCache(cache: CacheShape) {
  memoryGeoCache = cache;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* private mode */
  }
}

/** "Pune(Moshi) APMC" -> "Pune", "AGRICULTURE PRODUCE MARKET COMITEE CHANDWAD" -> "Chandwad" */
export function marketPlaceName(market: string) {
  let name = market
    .replace(/\bAPMC\b/gi, "")
    .replace(/AGRICULTURE PRODUCE MARKET (COMITEE|COMMITTEE)/gi, "")
    .replace(/\b(Frui|Fruit|Veg\.?|Vegetable|Market|Mandi|Yard|Main|RBZ)\b/gi, "")
    .replace(/\(([^)]*)\)/g, " $1 ")
    .replace(/[,&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) name = market.trim();
  return name;
}

function lookupBuiltInCoords(market: string, district: string): Coords | null {
  const cleaned = marketPlaceName(market).toLowerCase();
  if (KNOWN_MANDI_COORDS[cleaned]) return KNOWN_MANDI_COORDS[cleaned]!;

  // Check individual tokens (e.g., "Pune Moshi" -> "moshi" first, then "pune")
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const token = tokens[i]!;
    if (KNOWN_MANDI_COORDS[token]) return KNOWN_MANDI_COORDS[token]!;
  }

  const distKey = district.trim().toLowerCase();
  if (KNOWN_MANDI_COORDS[distKey]) return KNOWN_MANDI_COORDS[distKey]!;

  return null;
}

/**
 * Synchronous 0ms coordinate lookup from localStorage cache or built-in mandi coordinates.
 * Enables immediate Haversine road-distance & freight rendering with zero network wait.
 */
export function locateMarketSync(
  market: string,
  district: string,
  state: string,
): Coords | null {
  const key = `${market}|${district}|${state}`.toLowerCase();
  const cache = readCache();
  const cached = cache[key];
  if (cached && cached !== MISS) {
    return { latitude: cached.lat, longitude: cached.lon };
  }
  return lookupBuiltInCoords(market, district);
}

async function geocode(query: string, state: string): Promise<Coords | null> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "10");
  url.searchParams.set("language", "en");
  url.searchParams.set("countryCode", "IN");
  url.searchParams.set("format", "json");

  const { signal, cleanup } = combineAbortSignals(GEO_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      headers: { accept: "application/json" },
      signal,
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      results?: { latitude: number; longitude: number; admin1?: string }[];
    };
    const hits = json.results ?? [];
    if (hits.length === 0) return null;
    const inState = state
      ? hits.filter((h) => (h.admin1 ?? "").toLowerCase().includes(state.toLowerCase().slice(0, 6)))
      : hits;
    const hit = (inState[0] ?? hits[0])!;
    return { latitude: hit.latitude, longitude: hit.longitude };
  } finally {
    cleanup();
  }
}

/**
 * Look up coordinates for a mandi. Checks synchronous cache & built-in table first,
 * then optionally refines via Open-Meteo geocoding with a strict 2.5s timeout.
 */
export async function locateMarket(
  market: string,
  district: string,
  state: string,
): Promise<Coords | null> {
  const syncHit = locateMarketSync(market, district, state);
  if (syncHit) return syncHit;

  const key = `${market}|${district}|${state}`.toLowerCase();
  const cache = readCache();
  if (cache[key] === MISS) return null;

  const attempts = [marketPlaceName(market), district].filter(Boolean);
  for (const attempt of attempts) {
    try {
      const hit = await geocode(attempt, state);
      if (hit) {
        cache[key] = { lat: hit.latitude, lon: hit.longitude };
        writeCache(cache);
        return hit;
      }
    } catch {
      return null; // timeout/network problem: don't poison the cache
    }
  }
  cache[key] = MISS;
  writeCache(cache);
  return null;
}
