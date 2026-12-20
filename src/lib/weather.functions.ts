import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  fetchMetNorwayForecast,
  fetchWeatherFromProviders,
  mapMetNorwayForecast,
} from "./met-norway.server";
import { fetchWeatherResponse } from "./weather-provider";

const schema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export type WeatherDay = {
  date: string;
  max: number | null;
  min: number | null;
  rainChance: number | null;
  rainMm: number | null;
  code: number | null;
  uvIndex: number | null;
  windMax: number | null;
};

export type HourlyForecast = {
  time: string;
  temperature: number;
  code: number | null;
  rainChance: number | null;
  isDay: boolean | null;
};

export type WeatherResult =
  | {
      ok: true;
      updatedAt: string;
      current: {
        temperature: number;
        apparent: number | null;
        humidity: number | null;
        wind: number | null;
        rainChance: number | null;
        code: number | null;
        isDay: boolean | null;
        pressure: number | null;
        uvIndex: number | null;
        precipitation: number | null;
        windGust: number | null;
        visibility: number | null;
      };
      observedAt: string;
      sunrise: string | null;
      sunset: string | null;
      days: WeatherDay[];
      hourly: HourlyForecast[];
      source: string;
    }
  | { ok: false; error: string };

export const fetchWeather = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<WeatherResult> => {
    const url = new URL("https://api.open-meteo.com/v1/forecast");

    url.searchParams.set("latitude", String(data.latitude));
    url.searchParams.set("longitude", String(data.longitude));

    url.searchParams.set(
      "current",
      "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,is_day,pressure_msl,surface_pressure,visibility",
    );

    url.searchParams.set(
      "daily",
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max",
    );

    url.searchParams.set("hourly", "temperature_2m,weather_code,precipitation_probability,is_day");

    url.searchParams.set("timezone", "Asia/Kolkata");
    url.searchParams.set("forecast_days", "7");

    try {
      const { source, payload } = await fetchWeatherFromProviders(
        url,
        data.latitude,
        data.longitude,
        {
          fetchPrimary: fetchWeatherResponse,
          fetchFallback: fetchMetNorwayForecast,
        },
      );

      if (source === "MET Norway") {
        console.warn("Open-Meteo is temporarily unavailable; serving the MET Norway forecast.");
        return mapMetNorwayForecast(payload);
      }
      const json = payload as {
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
        typeof json.current["time"] === "string" ? json.current["time"] : new Date().toISOString();
      const nowHour = nowIso.slice(0, 13); // "YYYY-MM-DDTHH"
      const startIdx = json.hourly.time.findIndex((t) => t.replace(" ", "T").startsWith(nowHour));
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

      return {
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
          pressure:
            json.current["pressure_msl"] != null
              ? Math.round(Number(json.current["pressure_msl"]))
              : json.current["surface_pressure"] != null
                ? Math.round(Number(json.current["surface_pressure"]))
                : null,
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

        source,
      };
    } catch (error) {
      console.error("Open-Meteo network error", error);
      const { logApplicationError } = await import("./error-logging.server");
      await logApplicationError({
        service: "weather",
        requestId: crypto.randomUUID(),
        provider: "Open-Meteo",
        errorType: error instanceof Error ? error.name : "UnknownError",
        message: "Weather provider request failed.",
      });

      return {
        ok: false,
        error: "Could not reach the weather service.",
      };
    }
  });

const geoSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export type PlaceResult = {
  name: string;
  district: string;
  state: string;
} | null;

export const reverseGeocode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => geoSchema.parse(data))
  .handler(async ({ data }): Promise<PlaceResult> => {
    const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");

    url.searchParams.set("latitude", String(data.latitude));
    url.searchParams.set("longitude", String(data.longitude));
    url.searchParams.set("localityLanguage", "en");

    try {
      const response = await fetch(url, {
        headers: {
          accept: "application/json",
        },
      });

      if (!response.ok) return null;

      const json = (await response.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
        localityInfo?: {
          administrative?: {
            name?: string;
            adminLevel?: number;
          }[];
        };
      };

      const admin = json.localityInfo?.administrative ?? [];

      const district =
        admin.find((a) => a.adminLevel === 5)?.name ??
        admin.find((a) => a.adminLevel === 6)?.name ??
        json.city ??
        "";

      return {
        name: json.locality || json.city || district,
        district: district.replace(/\s+district$/i, ""),
        state: json.principalSubdivision ?? "",
      };
    } catch (error) {
      console.error("reverse geocode failed", error);
      return null;
    }
  });
