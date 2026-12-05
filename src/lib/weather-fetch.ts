import { queryOptions } from "@tanstack/react-query";

import {
  fetchWeather,
  type HourlyForecast,
  type WeatherDay,
  type WeatherResult,
} from "./weather.functions";
import {
  combineAbortSignals,
  dedupedFetch,
  readSwrCache,
  writeSwrCache,
} from "./swr-cache";

const WEATHER_SWR_TTL_MS = 2 * 60 * 60 * 1000;

function weatherCacheKey(latitude: number, longitude: number): string {
  return `weather:${latitude.toFixed(3)},${longitude.toFixed(3)}`;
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

      url.searchParams.set(
        "current",
        "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,is_day,surface_pressure,visibility",
      );

      url.searchParams.set(
        "daily",
        "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max",
      );

      url.searchParams.set(
        "hourly",
        "temperature_2m,weather_code,precipitation_probability,is_day",
      );

      url.searchParams.set("timezone", "Asia/Kolkata");
      url.searchParams.set("forecast_days", "7");

      const { signal: fetchSignal, cleanup } = combineAbortSignals(2500, signal);

      try {
        const response = await fetch(url.toString(), {
          headers: { accept: "application/json" },
          signal: fetchSignal,
        });

        if (!response.ok) {
          throw new Error(`open-meteo ${response.status}`);
        }

        const json = (await response.json()) as {
          current: Record<string, number | string>;
          hourly: {
            time: string[];
            temperature_2m: number[];
            weather_code: number[];
            precipitation_probability: (number | null)[];
            is_day: number[];
          };
          daily: {
            time: string[];
            weather_code: number[];
            temperature_2m_max: number[];
            temperature_2m_min: number[];
            precipitation_probability_max: (number | null)[];
            precipitation_sum: (number | null)[];
            sunrise: string[];
            sunset: string[];
            uv_index_max: (number | null)[];
            wind_speed_10m_max: (number | null)[];
          };
        };

        const num = (key: string) => Number(json.current[key] ?? 0);

        const days: WeatherDay[] = json.daily.time.map((date, i) => ({
          date,
          max: Math.round(json.daily.temperature_2m_max[i] ?? 0),
          min: Math.round(json.daily.temperature_2m_min[i] ?? 0),
          rainChance: Math.round(json.daily.precipitation_probability_max[i] ?? 0),
          rainMm: Number((json.daily.precipitation_sum[i] ?? 0).toFixed(1)),
          code: json.daily.weather_code[i] ?? 0,
          uvIndex: Number((json.daily.uv_index_max[i] ?? 0).toFixed(1)),
          windMax: Math.round(json.daily.wind_speed_10m_max[i] ?? 0),
        }));

        // Parse hourly forecast – next 24 hours from current hour
        const nowIso =
          typeof json.current["time"] === "string"
            ? json.current["time"]
            : new Date().toISOString();
        const nowHour = nowIso.slice(0, 13); // "YYYY-MM-DDTHH"
        const startIdx = json.hourly.time.findIndex((t) =>
          t.replace(" ", "T").startsWith(nowHour),
        );
        const hourlySlice = startIdx >= 0 ? startIdx : 0;
        const hourly: HourlyForecast[] = json.hourly.time
          .slice(hourlySlice, hourlySlice + 24)
          .map((t, i) => {
            const idx = hourlySlice + i;
            return {
              time: t,
              temperature: Math.round(json.hourly.temperature_2m[idx] ?? 0),
              code: json.hourly.weather_code[idx] ?? 0,
              rainChance: Math.round(json.hourly.precipitation_probability[idx] ?? 0),
              isDay: json.hourly.is_day[idx] === 1,
            };
          });

        const result: WeatherResult = {
          ok: true,
          updatedAt: new Date().toISOString(),

          current: {
            temperature: Math.round(num("temperature_2m")),
            apparent: Math.round(num("apparent_temperature")),
            humidity: Math.round(num("relative_humidity_2m")),
            wind: Math.round(num("wind_speed_10m")),
            rainChance: Math.round(num("precipitation_probability")),
            code: num("weather_code"),
            isDay: num("is_day") === 1,
            pressure: Math.round(num("surface_pressure")),
            uvIndex: days[0]?.uvIndex ?? 0,
            precipitation: Number(num("precipitation").toFixed(1)),
            windGust: Math.round(num("wind_gusts_10m")),
            visibility: Math.round(num("visibility") / 1000),
          },

          observedAt: typeof json.current["time"] === "string" ? json.current["time"] : "",

          sunrise: json.daily.sunrise[0] ?? "",
          sunset: json.daily.sunset[0] ?? "",
          days,
          hourly,
          source: "Open-Meteo",
        };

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
    queryKey: ["weather", latitude, longitude] as const,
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
