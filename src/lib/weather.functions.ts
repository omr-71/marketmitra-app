import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  fetchMetNorwayForecast,
  fetchWeatherFromProviders,
  mapMetNorwayForecast,
} from "./met-norway.server";
import { fetchWeatherResponse } from "./weather-provider";
import { normalizeIndianPlaceName } from "./place-normalize";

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
  windGustMax?: number | null;
  et0Mm?: number | null;
  sunshineHours?: number | null;
  sunrise?: string | null;
  sunset?: string | null;
};

export type HourlyForecast = {
  time: string;
  temperature: number;
  code: number | null;
  rainChance: number | null;
  isDay: boolean | null;
  wind?: number | null;
  windGust?: number | null;
  windDirection?: number | null;
  humidity?: number | null;
  dewPoint?: number | null;
  uvIndex?: number | null;
  rainMm?: number | null;
  pressure?: number | null;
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
        pressureDelta6h?: number | null;
        uvIndex: number | null;
        uvPeakToday?: number | null;
        uvPeakTomorrow?: number | null;
        precipitation: number | null;
        windGust: number | null;
        windDirection?: number | null;
        dewPoint?: number | null;
        visibility: number | null;
        et0Today?: number | null;
        soilMoisture?: number | null;
      };
      observedAt: string;
      sunrise: string | null;
      sunset: string | null;
      nextSunrise?: string | null;
      days: WeatherDay[];
      hourly: HourlyForecast[];
      source: string;
    }
  | { ok: false; error: string };

export const OPEN_METEO_CURRENT_PARAMS =
  "temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day,pressure_msl,visibility";

export const OPEN_METEO_HOURLY_PARAMS =
  "temperature_2m,relative_humidity_2m,dew_point_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index,pressure_msl,soil_moisture_0_to_1cm,is_day";

export const OPEN_METEO_DAILY_PARAMS =
  "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,sunshine_duration,uv_index_max,et0_fao_evapotranspiration,wind_speed_10m_max,wind_gusts_10m_max";

type OpenMeteoPayload = {
  current: Record<string, number | string | null | undefined>;
  hourly: {
    time: string[];
    temperature_2m: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    dew_point_2m?: (number | null)[];
    weather_code: (number | null)[];
    precipitation_probability: (number | null)[];
    precipitation?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
    wind_direction_10m?: (number | null)[];
    uv_index?: (number | null)[];
    pressure_msl?: (number | null)[];
    soil_moisture_0_to_1cm?: (number | null)[];
    is_day: (number | null)[];
  };
  daily: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    precipitation_probability_max: (number | null)[];
    precipitation_sum: (number | null)[];
    sunrise: (string | null)[];
    sunset: (string | null)[];
    sunshine_duration?: (number | null)[];
    uv_index_max: (number | null)[];
    et0_fao_evapotranspiration?: (number | null)[];
    wind_speed_10m_max: (number | null)[];
    wind_gusts_10m_max?: (number | null)[];
  };
};

function finiteNum(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function mapOpenMeteoPayload(
  payload: unknown,
  source = "Open-Meteo",
): Extract<WeatherResult, { ok: true }> {
  const json = payload as OpenMeteoPayload;
  const cur = json.current ?? {};
  const num = (key: string) => finiteNum(cur[key]);

  const days: WeatherDay[] = (json.daily?.time ?? []).map((date, i) => {
    const sunSec = finiteNum(json.daily.sunshine_duration?.[i]);
    const et0 = finiteNum(json.daily.et0_fao_evapotranspiration?.[i]);
    const gustMax = finiteNum(json.daily.wind_gusts_10m_max?.[i]);
    const uvMax = finiteNum(json.daily.uv_index_max?.[i]);
    const maxT = finiteNum(json.daily.temperature_2m_max?.[i]);
    const minT = finiteNum(json.daily.temperature_2m_min?.[i]);
    const rainProb = finiteNum(json.daily.precipitation_probability_max?.[i]);
    const rainSum = finiteNum(json.daily.precipitation_sum?.[i]);
    const windMax = finiteNum(json.daily.wind_speed_10m_max?.[i]);
    const code = finiteNum(json.daily.weather_code?.[i]);
    return {
      date,
      max: maxT !== null ? Math.round(maxT) : null,
      min: minT !== null ? Math.round(minT) : null,
      rainChance: rainProb !== null ? Math.round(rainProb) : null,
      rainMm: rainSum !== null ? Number(rainSum.toFixed(1)) : null,
      code: code !== null ? Math.round(code) : null,
      uvIndex: uvMax !== null ? Number(uvMax.toFixed(1)) : null,
      windMax: windMax !== null ? Math.round(windMax) : null,
      windGustMax: gustMax !== null ? Math.round(gustMax) : null,
      et0Mm: et0 !== null ? Number(et0.toFixed(1)) : null,
      sunshineHours: sunSec !== null ? Number((sunSec / 3600).toFixed(1)) : null,
      sunrise: json.daily.sunrise?.[i] ?? null,
      sunset: json.daily.sunset?.[i] ?? null,
    };
  });

  const nowIso = typeof cur["time"] === "string" ? cur["time"] : new Date().toISOString();
  const nowHour = nowIso.slice(0, 13); // "YYYY-MM-DDTHH"
  const hourlyTimes = json.hourly?.time ?? [];
  const startIdx = hourlyTimes.findIndex((t) => t.replace(" ", "T").startsWith(nowHour));
  const hourlySlice = startIdx >= 0 ? startIdx : 0;

  // Next 48 hours for 24h timeline + tomorrow morning/afternoon optimal spray windows
  const hourly: HourlyForecast[] = hourlyTimes.slice(hourlySlice, hourlySlice + 48).map((t, i) => {
    const idx = hourlySlice + i;
    const temp = finiteNum(json.hourly.temperature_2m?.[idx]) ?? 0;
    const code = finiteNum(json.hourly.weather_code?.[idx]);
    const rainProb = finiteNum(json.hourly.precipitation_probability?.[idx]);
    const rainMm = finiteNum(json.hourly.precipitation?.[idx]);
    const wind = finiteNum(json.hourly.wind_speed_10m?.[idx]);
    const gust = finiteNum(json.hourly.wind_gusts_10m?.[idx]);
    const windDir = finiteNum(json.hourly.wind_direction_10m?.[idx]);
    const hum = finiteNum(json.hourly.relative_humidity_2m?.[idx]);
    const dp = finiteNum(json.hourly.dew_point_2m?.[idx]);
    const uv = finiteNum(json.hourly.uv_index?.[idx]);
    const pres = finiteNum(json.hourly.pressure_msl?.[idx]);
    const isDayVal = json.hourly.is_day?.[idx];

    return {
      time: t,
      temperature: Math.round(temp),
      code: code !== null ? Math.round(code) : null,
      rainChance: rainProb !== null ? Math.round(rainProb) : null,
      isDay: isDayVal === 1 ? true : isDayVal === 0 ? false : null,
      wind: wind !== null ? Math.round(wind) : null,
      windGust: gust !== null ? Math.round(gust) : null,
      windDirection: windDir !== null ? Math.round(windDir) : null,
      humidity: hum !== null ? Math.round(hum) : null,
      dewPoint: dp !== null ? Number(dp.toFixed(1)) : null,
      uvIndex: uv !== null ? Number(Math.max(0, uv).toFixed(1)) : null,
      rainMm: rainMm !== null ? Number(rainMm.toFixed(1)) : null,
      pressure: pres !== null ? Math.round(pres) : null,
    };
  });

  const isDayNow = num("is_day") === 1;
  // Keep hourly[0] ("Now") strictly aligned with live current.is_day so sunset boundaries never contradict
  if (hourly[0]) {
    hourly[0] = {
      ...hourly[0],
      isDay: isDayNow,
      wind:
        num("wind_speed_10m") !== null
          ? Math.round(num("wind_speed_10m")!)
          : (hourly[0].wind ?? null),
      windGust:
        num("wind_gusts_10m") !== null
          ? Math.round(num("wind_gusts_10m")!)
          : (hourly[0].windGust ?? null),
    };
  }
  const hourlyUvNow = finiteNum(json.hourly?.uv_index?.[hourlySlice]);
  // Strictly 0 at night (is_day === 0); daytime uses live hourly UV index (never daily max)
  const currentUv = !isDayNow
    ? 0
    : hourlyUvNow !== null
      ? Number(Math.max(0, hourlyUvNow).toFixed(1))
      : null;

  // Mean sea-level pressure (pressure_msl) ONLY — never surface_pressure on plateau elevations
  const mslNow = num("pressure_msl") ?? finiteNum(json.hourly?.pressure_msl?.[hourlySlice]);
  const msl6hAgo =
    hourlySlice >= 6 ? finiteNum(json.hourly?.pressure_msl?.[hourlySlice - 6]) : null;
  const pressureDelta6h =
    mslNow !== null && msl6hAgo !== null ? Number((mslNow - msl6hAgo).toFixed(1)) : null;

  const visMeters = num("visibility");
  const dewPointNow = num("dew_point_2m") ?? finiteNum(json.hourly?.dew_point_2m?.[hourlySlice]);
  const windDirNow = num("wind_direction_10m");
  const soilMoistureNow = finiteNum(json.hourly?.soil_moisture_0_to_1cm?.[hourlySlice]);
  const precipNow = num("precipitation");

  return {
    ok: true,
    updatedAt: new Date().toISOString(),
    current: {
      temperature: Math.round(num("temperature_2m") ?? 0),
      apparent:
        num("apparent_temperature") !== null ? Math.round(num("apparent_temperature")!) : null,
      humidity:
        num("relative_humidity_2m") !== null ? Math.round(num("relative_humidity_2m")!) : null,
      wind: num("wind_speed_10m") !== null ? Math.round(num("wind_speed_10m")!) : null,
      rainChance:
        num("precipitation_probability") !== null
          ? Math.round(num("precipitation_probability")!)
          : null,
      code: num("weather_code") !== null ? Math.round(num("weather_code")!) : null,
      isDay: isDayNow,
      pressure: mslNow !== null ? Math.round(mslNow) : null,
      pressureDelta6h,
      uvIndex: currentUv,
      uvPeakToday: days[0]?.uvIndex ?? null,
      uvPeakTomorrow: days[1]?.uvIndex ?? null,
      precipitation: precipNow !== null ? Number(precipNow.toFixed(1)) : null,
      windGust: num("wind_gusts_10m") !== null ? Math.round(num("wind_gusts_10m")!) : null,
      windDirection: windDirNow !== null ? Math.round(windDirNow) : null,
      dewPoint: dewPointNow !== null ? Number(dewPointNow.toFixed(1)) : null,
      visibility: visMeters !== null ? Math.max(1, Math.round(visMeters / 1000)) : null,
      et0Today: days[0]?.et0Mm ?? null,
      soilMoisture:
        soilMoistureNow !== null && soilMoistureNow >= 0 && soilMoistureNow <= 1
          ? Number(soilMoistureNow.toFixed(2))
          : null,
    },
    observedAt: typeof cur["time"] === "string" ? cur["time"] : "",
    sunrise: json.daily?.sunrise?.[0] ?? null,
    sunset: json.daily?.sunset?.[0] ?? null,
    nextSunrise: json.daily?.sunrise?.[1] ?? null,
    days,
    hourly,
    source,
  };
}

export const fetchWeather = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<WeatherResult> => {
    const url = new URL("https://api.open-meteo.com/v1/forecast");

    url.searchParams.set("latitude", String(data.latitude));
    url.searchParams.set("longitude", String(data.longitude));
    url.searchParams.set("current", OPEN_METEO_CURRENT_PARAMS);
    url.searchParams.set("daily", OPEN_METEO_DAILY_PARAMS);
    url.searchParams.set("hourly", OPEN_METEO_HOURLY_PARAMS);
    url.searchParams.set("timezone", "Asia/Kolkata");
    url.searchParams.set("forecast_days", "14");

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

      return mapOpenMeteoPayload(payload, source);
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

      const cleanDistrict = normalizeIndianPlaceName(district.replace(/\s+district$/i, ""));
      const cleanName = normalizeIndianPlaceName(json.locality || json.city || cleanDistrict);

      return {
        name: cleanName,
        district: cleanDistrict,
        state: normalizeIndianPlaceName(json.principalSubdivision ?? ""),
      };
    } catch (error) {
      console.error("reverse geocode failed", error);
      return null;
    }
  });
