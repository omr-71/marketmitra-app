/**
 * Live data readers for Mitra AI. These hit the same official sources the app
 * screens use — AGMARKNET (data.gov.in) for APMC market prices and Open-Meteo
 * for weather — so the assistant never invents numbers.
 */

import { locateMarket, locateMarketSync } from "./market-geo";
import { normalizeIndianPlaceName } from "./place-normalize";
import { estimateFuelTransport, roadDistanceKm } from "./transport";

export type MitraMarketRow = {
  market: string;
  district: string;
  variety: string | null;
  modal: number;
  min: number;
  max: number;
  perKg: number;
  km: number | null;
  fuel20q: number | null;
  net20q: number | null;
  date: string;
};

export type MitraMarketResult =
  | {
      ok: true;
      priceUnit: "INR per quintal (100 kg)";
      summary: {
        commodity: string;
        state: string;
        district: string | null;
        totalMarkets: number;
        shownMarkets: number;
        avgModal: number;
        minModal: number;
        maxModal: number;
        topMarket: string;
        topModal: number;
        bestNet20qMarket: string | null;
        bestNet20qInr: number | null;
      };
      rows: MitraMarketRow[];
      latestDate: string | null;
      source: string;
    }
  | {
      ok: false;
      error: string;
      code?: "timeout" | "no_data" | "provider_error";
    };

export type MitraSpraySlot = {
  label: string;
  hour: number;
  temp: number;
  rainChance: number;
  windKmh: number;
  status: "safe" | "caution" | "avoid";
};

export type MitraWeatherResult =
  | {
      ok: true;
      location: string;
      fallbackNote: string | null;
      current: {
        tempC: number | null;
        humidity: number | null;
        rainMm: number | null;
        rainChance: number | null;
        windKmh: number | null;
        gustKmh: number | null;
        weatherCode: number | null;
      };
      rainRisk24h: "low" | "moderate" | "high";
      bestSprayWindow: string | null;
      sprayTimeline: MitraSpraySlot[];
      days: Array<{
        date: string;
        maxTemp: number;
        minTemp: number;
        rainChance: number;
        rainMm: number;
        windMax: number;
      }>;
      source: string;
    }
  | {
      ok: false;
      error: string;
      code?: "timeout" | "missing_location" | "provider_error";
    };

const MARKET_TIMEOUT_MS = 8500;
const WEATHER_TIMEOUT_MS = 6500;
const MAX_MARKET_ROWS = 8;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`${label} timed out after ${ms}ms`);
          err.name = "TimeoutError";
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function readMandiPrices(input: {
  commodity: string;
  state: string;
  district?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<MitraMarketResult> {
  const normalizedDistrict = input.district ? normalizeIndianPlaceName(input.district) : null;
  try {
    const { aggregateMarketPrices } = await import("./market-providers.server");
    const result = await withTimeout(
      aggregateMarketPrices({
        commodity: input.commodity,
        state: input.state,
        ...(normalizedDistrict ? { district: normalizedDistrict } : {}),
      }),
      MARKET_TIMEOUT_MS,
      "Market price lookup",
    );

    const hasOrigin =
      typeof input.latitude === "number" &&
      Number.isFinite(input.latitude) &&
      typeof input.longitude === "number" &&
      Number.isFinite(input.longitude);
    const origin = hasOrigin
      ? { latitude: input.latitude as number, longitude: input.longitude as number }
      : null;

    // Deduplicate by market name (keeping the highest-modal latest record per market)
    const deduped = new Map<string, (typeof result.records)[number]>();
    for (const record of result.records) {
      const marketClean = normalizeIndianPlaceName(record.market) || record.market;
      const key = `${marketClean.toLowerCase()}|${(record.variety ?? "").toLowerCase()}`;
      const existing = deduped.get(key);
      if (
        !existing ||
        record.date > existing.date ||
        (record.date === existing.date && record.modalPrice > existing.modalPrice)
      ) {
        deduped.set(key, record);
      }
    }

    const enriched: MitraMarketRow[] = Array.from(deduped.values()).map((record) => {
      const marketName = normalizeIndianPlaceName(record.market) || record.market;
      const districtName = normalizeIndianPlaceName(record.district) || record.district;
      let km: number | null = null;
      let fuel20q: number | null = null;
      let net20q: number | null = null;

      if (origin) {
        try {
          const coords = locateMarketSync(marketName, districtName, record.state);
          if (coords) {
            km = Math.max(1, Math.round(roadDistanceKm(origin, coords)));
            const transport = estimateFuelTransport({
              distanceKm: km,
              quintals: 20,
              vehicleId: "pickup",
              fuelPricePerLitre: 91.5,
            });
            fuel20q = Math.round(transport.totalCost);
            net20q = Math.max(0, Math.round(record.modalPrice * 20) - fuel20q);
          }
        } catch {
          // Optional transport enrichment never fails the real market row
          km = null;
          fuel20q = null;
          net20q = null;
        }
      }

      return {
        market: marketName,
        district: districtName,
        variety: record.variety ?? null,
        modal: Math.round(record.modalPrice),
        min: Math.round(record.minPrice),
        max: Math.round(record.maxPrice),
        perKg: Math.round((record.modalPrice / 100) * 10) / 10,
        km,
        fuel20q,
        net20q,
        date: record.date,
      };
    });

    if (enriched.length === 0) {
      return {
        ok: false,
        code: "no_data",
        error: "No recent official market records are available for this crop and region.",
      };
    }

    // Rank by Net in Hand (when GPS available) or Modal price descending
    enriched.sort((a, b) => {
      if (a.net20q !== null && b.net20q !== null && b.net20q !== a.net20q) {
        return b.net20q - a.net20q;
      }
      return b.modal - a.modal;
    });

    const modals = enriched.map((r) => r.modal);
    const avgModal = Math.round(modals.reduce((sum, n) => sum + n, 0) / modals.length);
    const minModal = Math.min(...modals);
    const maxModal = Math.max(...modals);
    const topByModal = enriched.reduce((best, r) => (r.modal > best.modal ? r : best));
    const withNet = enriched.filter((r) => r.net20q !== null);
    const topByNet =
      withNet.length > 0
        ? withNet.reduce((best, r) => ((r.net20q ?? 0) > (best.net20q ?? 0) ? r : best))
        : null;

    // Keep top markets (up to MAX_MARKET_ROWS) to stay well within LLM token budgets
    const topRows = enriched.slice(0, MAX_MARKET_ROWS);

    return {
      ok: true,
      priceUnit: "INR per quintal (100 kg)",
      summary: {
        commodity: input.commodity,
        state: input.state,
        district: normalizedDistrict,
        totalMarkets: enriched.length,
        shownMarkets: topRows.length,
        avgModal,
        minModal,
        maxModal,
        topMarket: topByModal.market,
        topModal: topByModal.modal,
        bestNet20qMarket: topByNet?.market ?? null,
        bestNet20qInr: topByNet?.net20q ?? null,
      },
      rows: topRows,
      latestDate: result.latestDate ?? topRows[0]?.date ?? null,
      source: result.source ?? "AGMARKNET · Government of India",
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    console.error("mitra market price read failed", {
      code: isTimeout ? "timeout" : "provider_error",
      commodity: input.commodity,
      state: input.state,
      district: normalizedDistrict,
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      ok: false,
      code: isTimeout ? "timeout" : "provider_error",
      error: isTimeout
        ? "Official market price servers took too long to respond."
        : "The government market price service is temporarily unavailable.",
    };
  }
}

function formatHourLabel(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function classifySpraySlot(
  rainChance: number,
  rainMm: number,
  windKmh: number,
  tempC: number,
  isDay: number,
): "safe" | "caution" | "avoid" {
  if (rainChance >= 45 || rainMm >= 0.4 || windKmh >= 18) return "avoid";
  if (rainChance >= 20 || windKmh >= 12 || tempC >= 35 || isDay === 0) return "caution";
  return "safe";
}

function computeBestSprayWindow(slots: MitraSpraySlot[]): string | null {
  const safeSlots = slots.filter((s) => s.status === "safe");
  if (safeSlots.length === 0) {
    const cautionSlots = slots.filter((s) => s.status === "caution");
    if (cautionSlots.length === 0) return null;
    const first = cautionSlots[0]!;
    return `${first.label}–${formatHourLabel(first.hour + 3)} (caution)`;
  }
  const first = safeSlots[0]!;
  let endHour = first.hour + 3;
  for (let i = 1; i < safeSlots.length; i++) {
    const next = safeSlots[i]!;
    if (next.hour === endHour % 24) {
      endHour = (endHour + 3) % 24;
    } else {
      break;
    }
  }
  return `${first.label}–${formatHourLabel(endHour)}`;
}

export async function readWeather(input: {
  place?: string | null;
  district?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  fallbackLabel?: string | null;
}): Promise<MitraWeatherResult> {
  const requestedPlace = normalizeIndianPlaceName(input.place ?? input.district ?? "");
  const state = normalizeIndianPlaceName(input.state ?? "") || "Maharashtra";
  const fallbackLabel = normalizeIndianPlaceName(input.fallbackLabel ?? "") || "your location";

  let lat =
    typeof input.latitude === "number" && Number.isFinite(input.latitude) ? input.latitude : null;
  let lon =
    typeof input.longitude === "number" && Number.isFinite(input.longitude)
      ? input.longitude
      : null;
  let resolvedLocation = requestedPlace || fallbackLabel;
  let fallbackNote: string | null = null;

  // When a specific city/district is explicitly asked (e.g., "Nashik"), resolve its own coordinates first
  if (requestedPlace) {
    const lookupDistrict = normalizeIndianPlaceName(input.district ?? "") || requestedPlace;
    try {
      const resolved = await locateMarket(requestedPlace, lookupDistrict, state);
      if (resolved) {
        lat = resolved.latitude;
        lon = resolved.longitude;
        resolvedLocation = requestedPlace;
      } else if (lat !== null && lon !== null) {
        resolvedLocation = fallbackLabel;
        fallbackNote = `Exact coordinates for ${requestedPlace} weren't available; showing nearby ${fallbackLabel}.`;
      }
    } catch {
      if (lat !== null && lon !== null) {
        resolvedLocation = fallbackLabel;
        fallbackNote = `Could not resolve ${requestedPlace}; showing nearby ${fallbackLabel}.`;
      }
    }
  }

  if (lat === null || lon === null) {
    return {
      ok: false,
      code: "missing_location",
      error: "Please share your location or mention a district/city name for the forecast.",
    };
  }

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m",
  );
  url.searchParams.set(
    "hourly",
    "temperature_2m,precipitation_probability,precipitation,wind_speed_10m,is_day",
  );
  url.searchParams.set("forecast_hours", "24");
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
  );
  url.searchParams.set("forecast_days", "5");
  url.searchParams.set("timezone", "Asia/Kolkata");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
    const payload = (await response.json()) as {
      current?: Record<string, number | string>;
      hourly?: Record<string, (number | string)[]>;
      daily?: Record<string, (number | string)[]>;
    };

    const currentRaw = payload.current ?? {};
    const numOrNull = (val: unknown) =>
      typeof val === "number" && Number.isFinite(val) ? Math.round(val * 10) / 10 : null;

    const hourly = payload.hourly ?? {};
    const times = (hourly["time"] ?? []).map(String);
    const temps = (hourly["temperature_2m"] ?? []).map(Number);
    const rainProbs = (hourly["precipitation_probability"] ?? []).map(Number);
    const rainMms = (hourly["precipitation"] ?? []).map(Number);
    const winds = (hourly["wind_speed_10m"] ?? []).map(Number);
    const isDays = (hourly["is_day"] ?? []).map(Number);

    // Compress 24 hourly points into 8 crisp 3-hour spray windows
    const sprayTimeline: MitraSpraySlot[] = [];
    for (let i = 0; i < Math.min(24, times.length); i += 3) {
      const sliceEnd = Math.min(i + 3, times.length);
      const timeStr = times[i] ?? "";
      const hourMatch = /T(\d{2}):/.exec(timeStr);
      const hour = hourMatch ? Number(hourMatch[1]) : i % 24;
      const chunkTemps = temps.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkRainProb = rainProbs.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkRainMm = rainMms.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkWind = winds.slice(i, sliceEnd).filter(Number.isFinite);
      const chunkDay = isDays.slice(i, sliceEnd).filter(Number.isFinite);

      const maxRainChance = chunkRainProb.length > 0 ? Math.round(Math.max(...chunkRainProb)) : 0;
      const maxRainMm = chunkRainMm.length > 0 ? Math.max(...chunkRainMm) : 0;
      const maxWind = chunkWind.length > 0 ? Math.round(Math.max(...chunkWind)) : 0;
      const avgTemp =
        chunkTemps.length > 0
          ? Math.round(chunkTemps.reduce((s, n) => s + n, 0) / chunkTemps.length)
          : 0;
      const dayFlag = chunkDay.some((d) => d === 1) ? 1 : 0;

      sprayTimeline.push({
        label: formatHourLabel(hour),
        hour,
        temp: avgTemp,
        rainChance: maxRainChance,
        windKmh: maxWind,
        status: classifySpraySlot(maxRainChance, maxRainMm, maxWind, avgTemp, dayFlag),
      });
    }

    const max24hRainChance =
      sprayTimeline.length > 0 ? Math.max(...sprayTimeline.map((s) => s.rainChance)) : 0;
    const rainRisk24h: "low" | "moderate" | "high" =
      max24hRainChance >= 55 ? "high" : max24hRainChance >= 25 ? "moderate" : "low";

    const daily = payload.daily ?? {};
    const days = (daily["time"] ?? []).slice(0, 5).map((date, i) => ({
      date: String(date),
      maxTemp: Math.round(Number(daily["temperature_2m_max"]?.[i]) * 10) / 10,
      minTemp: Math.round(Number(daily["temperature_2m_min"]?.[i]) * 10) / 10,
      rainChance: Math.round(Number(daily["precipitation_probability_max"]?.[i]) || 0),
      rainMm: Math.round((Number(daily["precipitation_sum"]?.[i]) || 0) * 10) / 10,
      windMax: Math.round(Number(daily["wind_speed_10m_max"]?.[i]) || 0),
    }));

    return {
      ok: true,
      location: resolvedLocation,
      fallbackNote,
      current: {
        tempC: numOrNull(currentRaw["temperature_2m"]),
        humidity: numOrNull(currentRaw["relative_humidity_2m"]),
        rainMm: numOrNull(currentRaw["precipitation"]),
        rainChance: numOrNull(currentRaw["precipitation_probability"]),
        windKmh: numOrNull(currentRaw["wind_speed_10m"]),
        gustKmh: numOrNull(currentRaw["wind_gusts_10m"]),
        weatherCode: numOrNull(currentRaw["weather_code"]),
      },
      rainRisk24h,
      bestSprayWindow: computeBestSprayWindow(sprayTimeline),
      sprayTimeline,
      days,
      source: "Open-Meteo Forecast (IST)",
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    console.error("mitra weather read failed", {
      code: isTimeout ? "timeout" : "provider_error",
      location: resolvedLocation,
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      ok: false,
      code: isTimeout ? "timeout" : "provider_error",
      error: isTimeout
        ? "Weather service took too long to respond."
        : "The weather service is temporarily unavailable.",
    };
  } finally {
    clearTimeout(timer);
  }
}
