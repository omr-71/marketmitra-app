/**
 * Live data readers for Mitra AI. These hit the same official sources the app
 * screens use — AGMARKNET (data.gov.in) for APMC market prices and Open-Meteo
 * for weather — so the assistant never invents numbers.
 */

import { locateMarketSync } from "./market-geo";
import { estimateFuelTransport, roadDistanceKm } from "./transport";

export type MitraMandiRow = {
  market: string;
  district: string;
  state: string;
  variety: string | null;
  priceUnit: "INR per quintal (100 kg)";
  minPricePerQuintal: number;
  maxPricePerQuintal: number;
  modalPricePerQuintal: number;
  approxModalPricePerKg: number;
  distanceKm: number | null;
  estimatedTransportCostFor20qInr: number | null;
  netInHandFor20qInr: number | null;
  arrivalDate: string;
};

export async function readMandiPrices(input: {
  commodity: string;
  state: string;
  district?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}) {
  try {
    const { aggregateMarketPrices } = await import("./market-providers.server");
    const result = await aggregateMarketPrices({
      commodity: input.commodity,
      state: input.state,
      ...(input.district ? { district: input.district } : {}),
    });

    const hasOrigin =
      typeof input.latitude === "number" &&
      Number.isFinite(input.latitude) &&
      typeof input.longitude === "number" &&
      Number.isFinite(input.longitude);
    const origin = hasOrigin
      ? { latitude: input.latitude as number, longitude: input.longitude as number }
      : null;

    const rows: MitraMandiRow[] = result.records.slice(0, 25).map((record) => {
      const coords = origin ? locateMarketSync(record.market, record.district, record.state) : null;
      const distanceKm =
        origin && coords ? Math.max(1, Math.round(roadDistanceKm(origin, coords))) : null;
      const transport =
        distanceKm !== null
          ? estimateFuelTransport({
              distanceKm,
              quintals: 20,
              vehicleId: "pickup",
              fuelPricePerLitre: 91.5,
            })
          : null;
      const transportCost = transport ? Math.round(transport.totalCost) : null;
      const gross20q = Math.round(record.modalPrice * 20);
      const net20q = transportCost !== null ? Math.max(0, gross20q - transportCost) : null;

      return {
        market: record.market,
        district: record.district,
        state: record.state,
        variety: record.variety,
        priceUnit: "INR per quintal (100 kg)",
        minPricePerQuintal: record.minPrice,
        maxPricePerQuintal: record.maxPrice,
        modalPricePerQuintal: record.modalPrice,
        approxModalPricePerKg: Math.round((record.modalPrice / 100) * 10) / 10,
        distanceKm,
        estimatedTransportCostFor20qInr: transportCost,
        netInHandFor20qInr: net20q,
        arrivalDate: record.date,
      };
    });

    if (rows.length === 0) {
      return { ok: false as const, error: "No recent official market records are available." };
    }

    const avgModal = Math.round(
      rows.reduce((sum, r) => sum + r.modalPricePerQuintal, 0) / rows.length,
    );
    const topByModal = rows.reduce((best, r) =>
      r.modalPricePerQuintal > best.modalPricePerQuintal ? r : best,
    );
    const rowsWithNet = rows.filter((r) => r.netInHandFor20qInr !== null);
    const topByNet =
      rowsWithNet.length > 0
        ? rowsWithNet.reduce((best, r) =>
            (r.netInHandFor20qInr ?? 0) > (best.netInHandFor20qInr ?? 0) ? r : best,
          )
        : null;

    return {
      ok: true as const,
      unitRule:
        "ALL official AGMARKNET prices are in ₹/quintal (1 quintal = 100 kg). ALWAYS label modal/min/max prices as ₹/quintal — NEVER ₹/kg. You may optionally mention approxModalPricePerKg as ~₹/kg.",
      summary: {
        commodity: input.commodity,
        marketCount: rows.length,
        averageModalPerQuintal: avgModal,
        highestModalMarket: topByModal.market,
        highestModalPerQuintal: topByModal.modalPricePerQuintal,
        bestNet20qMarket: topByNet?.market ?? null,
        bestNet20qInr: topByNet?.netInHandFor20qInr ?? null,
      },
      rows,
      latestDate: result.latestDate,
      source: result.source ?? "AGMARKNET · Government of India",
      note: null,
    };
  } catch (error) {
    console.error("mitra market price read failed", error);
    return { ok: false as const, error: "The government market price service is unavailable." };
  }
}

export async function readWeather(input: { latitude: number; longitude: number }) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(input.latitude));
  url.searchParams.set("longitude", String(input.longitude));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m",
  );
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max,wind_speed_10m_max",
  );
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("timezone", "Asia/Kolkata");

  try {
    const response = await fetch(url, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(String(response.status));
    const payload = (await response.json()) as {
      current?: Record<string, number | string>;
      daily?: Record<string, (number | string)[]>;
    };
    const daily = payload.daily ?? {};
    const days = (daily["time"] ?? []).map((date, i) => ({
      date: String(date),
      maxTemp: Number(daily["temperature_2m_max"]?.[i]),
      minTemp: Number(daily["temperature_2m_min"]?.[i]),
      rainChance: Number(daily["precipitation_probability_max"]?.[i]),
      rainMm: Number(daily["precipitation_sum"]?.[i]),
      uvIndexMax: Number(daily["uv_index_max"]?.[i]),
      windMax: Number(daily["wind_speed_10m_max"]?.[i]),
    }));

    return {
      ok: true as const,
      current: payload.current ?? null,
      days,
      source: "Open-Meteo forecast (IST)",
    };
  } catch (error) {
    console.error("mitra weather read failed", error);
    return { ok: false as const, error: "The weather service is unavailable right now." };
  }
}
