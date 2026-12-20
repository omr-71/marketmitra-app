import { queryOptions } from "@tanstack/react-query";

import {
  OPEN_METEO_CURRENT_PARAMS,
  OPEN_METEO_DAILY_PARAMS,
  OPEN_METEO_HOURLY_PARAMS,
  fetchWeather,
  mapOpenMeteoPayload,
  type WeatherResult,
} from "./weather.functions";
import {
  combineAbortSignals,
  dedupedFetch,
  readSwrCache,
  writeSwrCache,
} from "./swr-cache";

const WEATHER_SWR_TTL_MS = 2 * 60 * 60 * 1000;

// v2 busts pre-fix localStorage snapshots that stored surface_pressure (~952 hPa) & 7-day-only arrays
function weatherCacheKey(latitude: number, longitude: number): string {
  return `weather:v2:${latitude.toFixed(3)},${longitude.toFixed(3)}`;
}

/**
 * Open-Meteo is CORS-enabled and needs no key, so the request is made from the
 * user's own browser. That keeps every farmer on their own rate-limit bucket
 * instead of sharing one server IP (which returns HTTP 429 under load).
 * If the browser request fails, we fall back to the server function.
 * Deduplicates concurrent calls, honors AbortSignal cancellation, and caches
 * validated responses in two-tier SWR local storage.
 */
export function getWeather(
  latitude: number,
  longitude: number,
  externalSignal?: AbortSignal,
): Promise<WeatherResult> {
  const cacheKey = weatherCacheKey(latitude, longitude);

  return dedupedFetch(
    cacheKey,
    async (signal): Promise<WeatherResult> => {
      const url = new URL("https://api.open-meteo.com/v1/forecast");

      url.searchParams.set("latitude", String(latitude));
      url.searchParams.set("longitude", String(longitude));
      url.searchParams.set("current", OPEN_METEO_CURRENT_PARAMS);
      url.searchParams.set("daily", OPEN_METEO_DAILY_PARAMS);
      url.searchParams.set("hourly", OPEN_METEO_HOURLY_PARAMS);
      url.searchParams.set("timezone", "Asia/Kolkata");
      url.searchParams.set("forecast_days", "14");

      const { signal: fetchSignal, cleanup } = combineAbortSignals(3500, signal);

      try {
        const response = await fetch(url.toString(), {
          headers: { accept: "application/json" },
          signal: fetchSignal,
        });

        if (!response.ok) {
          throw new Error(`open-meteo ${response.status}`);
        }

        const payload = await response.json();
        const result = mapOpenMeteoPayload(payload, "Open-Meteo");

        writeSwrCache(cacheKey, result);
        return result;
      } catch (error) {
        if (signal.aborted) {
          throw error;
        }

        console.warn("browser weather fetch failed, retrying on the server", error);

        try {
          const fallback = await fetchWeather({
            data: { latitude, longitude },
          });
          if (fallback.ok) {
            writeSwrCache(cacheKey, fallback);
          }
          return fallback;
        } catch {
          return {
            ok: false,
            error: "Could not reach the weather service. Please try again.",
          };
        }
      } finally {
        cleanup();
      }
    },
    externalSignal,
  );
}

/**
 * Shared TanStack Query definition for Home and Weather so both screens read
 * from the exact same in-memory + localStorage SWR cache entry with 0ms load.
 */
export function weatherQueryOptions(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
) {
  const hasLocation = latitude != null && longitude != null;
  const cached = hasLocation
    ? readSwrCache<WeatherResult>(weatherCacheKey(latitude, longitude), WEATHER_SWR_TTL_MS)
    : null;

  return queryOptions({
    queryKey: ["weather", "v2", latitude, longitude] as const,
    enabled: hasLocation,
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchInterval: 15 * 60 * 1000,
    refetchOnReconnect: true,
    ...(cached
      ? {
          initialData: cached.data,
          initialDataUpdatedAt: cached.updatedAt,
        }
      : {}),
    queryFn: ({ signal }) => getWeather(latitude!, longitude!, signal),
  });
}
