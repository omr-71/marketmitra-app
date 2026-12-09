import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDefaultIntelligencePreference,
  collectKeysetPages,
  comparableMarketMovements,
  fetchValidatedWeatherForecast,
  forEachIsolatedUser,
  formatMorningMarketLine,
  formatMorningSummaryNotification,
  formatMorningWeatherSummary,
  isDailySummaryWindow,
  isValidRealMarketRecord,
  normalizeNotificationLang,
  parseWeatherForecast,
  selectDailySummaryCrops,
} from "./notification-intelligence-policy.ts";
import type { PriceRecord } from "./market-providers.server";

const now = new Date("2026-11-01T04:30:00.000Z");

function record(
  overrides: Partial<PriceRecord> & Pick<PriceRecord, "date" | "market" | "modalPrice">,
): PriceRecord {
  return {
    providerId: "agmarknet_variety",
    source: "AGMARKNET · Government of India",
    commodity: "Onion",
    variety: "Local",
    grade: null,
    state: "Maharashtra",
    district: "Nashik",
    arrival: null,
    minPrice: overrides.modalPrice,
    maxPrice: overrides.modalPrice,
    currency: "INR",
    fetchedAt: "2026-11-01T00:00:00.000Z",
    sourceUpdatedAt: null,
    ...overrides,
  };
}

test("market comparisons stay within the same market and commodity identity", () => {
  const comparisons = comparableMarketMovements([
    record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1000 }),
    record({ date: "2026-11-01", market: "Pimpalgaon APMC", modalPrice: 1500 }),
    record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1100, variety: "Red" }),
    record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200 }),
  ], undefined, now);
  assert.equal(comparisons.length, 1);
  assert.equal(comparisons[0]?.current.market, "Nashik APMC");
  assert.equal(comparisons[0]?.previous.modalPrice, 1000);
});

test("ambiguous same-day prices are not compared", () => {
  const comparisons = comparableMarketMovements([
    record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1000 }),
    record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1050 }),
    record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200 }),
  ], undefined, now);
  assert.equal(comparisons.length, 0);
});

test("stale, invalid-date, and unverified market observations are rejected", () => {
  assert.equal(comparableMarketMovements([
    record({ date: "2026-10-30", market: "Nashik APMC", modalPrice: 1000 }),
    record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1200 }),
  ], undefined, now).length, 0);
  assert.equal(comparableMarketMovements([
    record({ date: "2026-02-30", market: "Nashik APMC", modalPrice: 1000 }),
    record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200 }),
  ], undefined, now).length, 0);
  assert.equal(comparableMarketMovements([
    record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1000, providerId: "unverified" }),
    record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200, providerId: "unverified" }),
  ], undefined, now).length, 0);
});

test("daily summary eligibility covers the 06:00–12:00 IST morning window against cron jitter", () => {
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T00:29:00.000Z")), false); // 05:59 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T00:30:00.000Z")), true);  // 06:00 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T01:30:00.000Z")), true);  // 07:00 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T03:00:00.000Z")), true);  // 08:30 IST (delayed Hobby cron)
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T06:29:00.000Z")), true);  // 11:59 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T06:30:00.000Z")), false); // 12:00 IST
});

test("daily summary crop selection safely handles null or empty crop lists", () => {
  assert.deepEqual(selectDailySummaryCrops(null, null), []);
  assert.deepEqual(selectDailySummaryCrops([], null), []);
  assert.deepEqual(selectDailySummaryCrops([], ["onion", "wheat", "cotton", "soybean", "tomato"], 4), [
    "onion",
    "wheat",
    "cotton",
    "soybean",
  ]);
  assert.deepEqual(selectDailySummaryCrops(["onion"], ["wheat"], 4), ["onion"]);
});

test("daily summary rejects market_fallback records and formats validated morning weather", () => {
  assert.equal(
    isValidRealMarketRecord(record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1500 })),
    true,
  );
  assert.equal(
    isValidRealMarketRecord(
      record({
        providerId: "market_fallback",
        source: "Mandi Benchmark Rate",
        date: "2026-11-01",
        market: "District APMC",
        modalPrice: 1500,
      }),
    ),
    false,
  );
  assert.equal(
    formatMorningWeatherSummary(
      {
        date: "2026-11-01",
        temperatureMax: 33.4,
        precipitationProbabilityMax: 65,
        precipitationSum: 12.4,
        windSpeedMax: 18,
      },
      "en",
      "2026-11-01",
    ),
    "Max 33°C · 65% rain (12.4 mm)",
  );
  assert.equal(
    formatMorningWeatherSummary(
      {
        date: "2026-12-09",
        temperatureMax: 32.1,
        precipitationProbabilityMax: 0,
        precipitationSum: 0,
        windSpeedMax: 11,
      },
      "en",
      "2026-12-09",
    ),
    "Max 32°C · Clear sky",
  );
});

test("morning summary notification formats clean, localized lockscreen copy without raw ISO dates", () => {
  assert.equal(normalizeNotificationLang("mr"), "mr");
  assert.equal(normalizeNotificationLang("hi"), "hi");
  assert.equal(normalizeNotificationLang("en"), "en");
  assert.equal(normalizeNotificationLang("fr"), "en");
  assert.equal(normalizeNotificationLang(null), "en");

  const today = "2026-12-09";
  const clearWeather = {
    date: "2026-12-09",
    temperatureMax: 32,
    precipitationProbabilityMax: 0,
    precipitationSum: 0,
    windSpeedMax: 11,
  };
  const rainyWeather = {
    date: "2026-12-09",
    temperatureMax: 33.4,
    precipitationProbabilityMax: 65,
    precipitationSum: 12.4,
    windSpeedMax: 18,
  };
  const windyWeather = {
    date: "2026-12-09",
    temperatureMax: 31,
    precipitationProbabilityMax: 5,
    precipitationSum: 0,
    windSpeedMax: 30,
  };

  assert.equal(
    formatMorningMarketLine(
      {
        cropName: "Onion",
        modalPrice: 3760,
        market: "APMC Pimpalgaon Baswant",
        date: "2026-12-09",
      },
      "en",
      today,
    ),
    "Onion ₹3,760/qtl · APMC Pimpalgaon Baswant",
  );
  assert.equal(
    formatMorningMarketLine(
      {
        cropName: "Onion",
        modalPrice: 3760,
        market: "APMC Pimpalgaon Baswant",
        date: "2026-12-08",
        changePercent: 4.5,
      },
      "en",
      today,
    ),
    "Onion ₹3,760/qtl (+4.5%) · APMC Pimpalgaon Baswant (Yesterday)",
  );
  assert.equal(
    formatMorningMarketLine(
      {
        cropName: "Onion",
        modalPrice: 3760,
        market: "APMC Pimpalgaon Baswant",
        date: "2026-12-06",
      },
      "en",
      today,
    ),
    "Onion ₹3,760/qtl · APMC Pimpalgaon Baswant (6 Dec)",
  );

  // English personalized morning notification
  const enNotif = formatMorningSummaryNotification({
    lang: "en",
    fullName: "Om Labhade",
    marketItems: [
      {
        cropName: "Onion",
        modalPrice: 3760,
        market: "APMC Pimpalgaon Baswant",
        date: "2026-12-08",
      },
    ],
    weather: clearWeather,
    today,
  });
  assert.equal(enNotif.title, "Good morning, Om");
  assert.equal(
    enNotif.body,
    "Onion ₹3,760/qtl · APMC Pimpalgaon Baswant (Yesterday)\nMax 32°C · Clear sky",
  );
  assert.doesNotMatch(enNotif.body, /\d{4}-\d{2}-\d{2}/);
  assert.doesNotMatch(enNotif.body, /0% rain|11 km\/h/i);

  // Marathi localized morning notification
  const mrNotif = formatMorningSummaryNotification({
    lang: "mr",
    fullName: "Om Labhade",
    marketItems: [
      {
        cropName: "कांदा",
        modalPrice: 3760,
        market: "APMC Pimpalgaon Baswant",
        date: "2026-12-08",
      },
    ],
    weather: rainyWeather,
    today,
  });
  assert.equal(mrNotif.title, "सुप्रभात, Om");
  assert.equal(
    mrNotif.body,
    "कांदा ₹3,760/qtl · APMC Pimpalgaon Baswant (काल)\nआज 33°C · 65% पाऊस (12.4 mm)",
  );
  assert.doesNotMatch(mrNotif.body, /\d{4}-\d{2}-\d{2}/);

  // Hindi localized morning notification without user name
  const hiNotif = formatMorningSummaryNotification({
    lang: "hi",
    fullName: "",
    marketItems: [
      {
        cropName: "प्याज",
        modalPrice: 3760,
        market: "APMC Pimpalgaon Baswant",
        date: "2026-12-08",
      },
    ],
    weather: windyWeather,
    today,
  });
  assert.equal(hiNotif.title, "सुबह के मंडी भाव व मौसम");
  assert.equal(
    hiNotif.body,
    "प्याज ₹3,760/qtl · APMC Pimpalgaon Baswant (कल)\nआज 31°C · हवा 30 km/h",
  );
  assert.doesNotMatch(hiNotif.body, /\d{4}-\d{2}-\d{2}/);

  // Fallback titles without name
  assert.equal(
    formatMorningSummaryNotification({
      lang: "en",
      marketItems: [],
      weather: clearWeather,
      today,
    }).title,
    "Morning Weather",
  );
  assert.equal(
    formatMorningSummaryNotification({
      lang: "en",
      marketItems: [
        { cropName: "Onion", modalPrice: 3760, market: "APMC Lasalgaon", date: today },
      ],
      weather: clearWeather,
      today,
    }).title,
    "Morning Mandi & Weather",
  );
});

test("notification preference pages use a strict keyset without duplicates", async () => {
  const pages = [
    [{ user_id: "001" }, { user_id: "002" }],
    [{ user_id: "003" }, { user_id: "004" }],
    [{ user_id: "005" }],
  ];
  const cursors: Array<string | null> = [];
  const users = await collectKeysetPages(async (cursor, size) => {
    cursors.push(cursor);
    assert.equal(size, 2);
    return pages.shift() ?? [];
  }, 2);
  assert.deepEqual(users.map((user) => user.user_id), ["001", "002", "003", "004", "005"]);
  assert.deepEqual(cursors, [null, "002", "004"]);
});

test("notification preference pagination fails explicitly on duplicate or unordered rows", async () => {
  await assert.rejects(() => collectKeysetPages(async (cursor) =>
    cursor === null ? [{ user_id: "002" }, { user_id: "003" }] : [{ user_id: "003" }],
  2), /strictly ordered/);
  await assert.rejects(() => collectKeysetPages(async () => {
    throw new Error("provider failure");
  }), /provider failure/);
});

test("weather forecast requires a valid provider date and every finite measurement", () => {
  const valid = {
    daily: {
      time: ["2026-11-01"],
      temperature_2m_max: [40],
      precipitation_probability_max: [70],
      precipitation_sum: [25],
      wind_speed_10m_max: [15],
    },
  };
  assert.deepEqual(parseWeatherForecast(valid, "2026-11-01"), {
    ok: true,
    forecast: {
      date: "2026-11-01",
      temperatureMax: 40,
      precipitationProbabilityMax: 70,
      precipitationSum: 25,
      windSpeedMax: 15,
    },
  });
  assert.deepEqual(parseWeatherForecast({ daily: {} }, "2026-11-01"), {
    ok: false,
    reason: "invalid_forecast_date",
  });
  assert.deepEqual(parseWeatherForecast({
    daily: { ...valid.daily, temperature_2m_max: [null] },
  }, "2026-11-01"), { ok: false, reason: "missing_measurement" });
  assert.deepEqual(parseWeatherForecast(valid, "2026-11-02"), {
    ok: false,
    reason: "invalid_forecast_date",
  });
});

test("weather request failures are classified without fabricating a forecast", async () => {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  assert.deepEqual(await fetchValidatedWeatherForecast(url, async () => {
    throw new Error("network");
  }), { ok: false, reason: "network_error" });
  assert.deepEqual(await fetchValidatedWeatherForecast(url, async () =>
    new Response("", { status: 503 }),
  ), { ok: false, reason: "http_503" });
  assert.deepEqual(await fetchValidatedWeatherForecast(url, async () =>
    new Response("not json", { status: 200 }),
  ), { ok: false, reason: "invalid_json" });
  assert.deepEqual(await fetchValidatedWeatherForecast(url, async () =>
    new Response(JSON.stringify({}), { status: 200 }),
  ), { ok: false, reason: "invalid_payload" });
});

test("weather evaluation continues after a user's processing error", async () => {
  const processed: number[] = [];
  const errors: unknown[] = [];
  await forEachIsolatedUser([1, 2, 3], async (user) => {
    if (user === 2) throw new Error("user failure");
    processed.push(user);
  }, (error) => errors.push(error));
  assert.deepEqual(processed, [1, 3]);
  assert.equal(errors.length, 1);
  assert.ok(errors[0] instanceof Error);
});

test("default intelligence preferences enable morning updates and alerts for active device users", () => {
  const pref = buildDefaultIntelligencePreference("user-123");
  assert.equal(pref.user_id, "user-123");
  assert.equal(pref.enabled, true);
  assert.equal(pref.daily_summary_enabled, true);
  assert.equal(pref.crop_alerts_enabled, true);
  assert.equal(pref.market_updates, true);
  assert.equal(pref.weather_alerts, true);
  assert.equal(pref.weather_intelligence_enabled, true);
});
