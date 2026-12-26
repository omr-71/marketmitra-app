import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDefaultIntelligencePreference,
  cleanShortMandiName,
  collectKeysetPages,
  comparableMarketMovements,
  evaluateIntradayPriceMoves,
  fetchValidatedWeatherForecast,
  forEachIsolatedUser,
  formatIntradayPriceMoveNotification,
  formatMorningMarketLine,
  formatMorningSummaryNotification,
  isDailySummaryWindow,
  isIntradayMarketWindow,
  isOutlierModalPrice,
  isValidRealMarketRecord,
  MORNING_BODY_MAX_CHARS,
  MORNING_TITLE_MAX_CHARS,
  normalizeNotificationLang,
  parseWeatherForecast,
  selectDailySummaryCrops,
  type PriceAlertLogEntry,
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
  const comparisons = comparableMarketMovements(
    [
      record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1000 }),
      record({ date: "2026-11-01", market: "Pimpalgaon APMC", modalPrice: 1500 }),
      record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1100, variety: "Red" }),
      record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200 }),
    ],
    undefined,
    now,
  );
  assert.equal(comparisons.length, 1);
  assert.equal(comparisons[0]?.current.market, "Nashik APMC");
  assert.equal(comparisons[0]?.previous.modalPrice, 1000);
});

test("ambiguous same-day prices are not compared", () => {
  const comparisons = comparableMarketMovements(
    [
      record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1000 }),
      record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1050 }),
      record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200 }),
    ],
    undefined,
    now,
  );
  assert.equal(comparisons.length, 0);
});

test("stale, invalid-date, and unverified market observations are rejected", () => {
  assert.equal(
    comparableMarketMovements(
      [
        record({ date: "2026-10-30", market: "Nashik APMC", modalPrice: 1000 }),
        record({ date: "2026-10-31", market: "Nashik APMC", modalPrice: 1200 }),
      ],
      undefined,
      now,
    ).length,
    0,
  );
  assert.equal(
    comparableMarketMovements(
      [
        record({ date: "2026-02-30", market: "Nashik APMC", modalPrice: 1000 }),
        record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1200 }),
      ],
      undefined,
      now,
    ).length,
    0,
  );
  assert.equal(
    comparableMarketMovements(
      [
        record({
          date: "2026-10-31",
          market: "Nashik APMC",
          modalPrice: 1000,
          providerId: "unverified",
        }),
        record({
          date: "2026-11-01",
          market: "Nashik APMC",
          modalPrice: 1200,
          providerId: "unverified",
        }),
      ],
      undefined,
      now,
    ).length,
    0,
  );
});

test("daily summary eligibility covers the 06:00–12:00 IST morning window against cron jitter", () => {
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T00:29:00.000Z")), false); // 05:59 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T00:30:00.000Z")), true); // 06:00 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T01:30:00.000Z")), true); // 07:00 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T01:52:00.000Z")), true); // 07:22 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T03:00:00.000Z")), true); // 08:30 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T06:29:00.000Z")), true); // 11:59 IST
  assert.equal(isDailySummaryWindow(new Date("2026-11-01T06:30:00.000Z")), false); // 12:00 IST
});

test("intraday market window covers 08:30–18:30 IST Mon–Sat and skips Sundays", () => {
  // 2026-12-21 is Monday
  assert.equal(isIntradayMarketWindow(new Date("2026-12-21T02:59:00.000Z")), false); // 08:29 IST
  assert.equal(isIntradayMarketWindow(new Date("2026-12-21T03:00:00.000Z")), true); // 08:30 IST
  assert.equal(isIntradayMarketWindow(new Date("2026-12-21T05:00:00.000Z")), true); // 10:30 IST
  assert.equal(isIntradayMarketWindow(new Date("2026-12-21T12:59:00.000Z")), true); // 18:29 IST
  assert.equal(isIntradayMarketWindow(new Date("2026-12-21T13:00:00.000Z")), false); // 18:30 IST
  // 2026-12-20 is Sunday
  assert.equal(isIntradayMarketWindow(new Date("2026-12-20T05:00:00.000Z")), false); // Sun 10:30 IST
  // 2026-12-26 is Saturday
  assert.equal(isIntradayMarketWindow(new Date("2026-12-26T05:00:00.000Z")), true); // Sat 10:30 IST
});

test("daily summary crop selection safely handles null or empty crop lists", () => {
  assert.deepEqual(selectDailySummaryCrops(null, null), []);
  assert.deepEqual(selectDailySummaryCrops([], null), []);
  assert.deepEqual(
    selectDailySummaryCrops([], ["onion", "wheat", "cotton", "soybean", "tomato"], 4),
    ["onion", "wheat", "cotton", "soybean"],
  );
  assert.deepEqual(selectDailySummaryCrops(["onion"], ["wheat"], 4), ["onion"]);
});

test("morning notification drops weather, greetings, APMC noise, qtl, and respects collapsed limits", () => {
  assert.equal(normalizeNotificationLang("mr"), "mr");
  assert.equal(normalizeNotificationLang("hi"), "hi");
  assert.equal(normalizeNotificationLang("en"), "en");
  assert.equal(normalizeNotificationLang("fr"), "en");
  assert.equal(normalizeNotificationLang(null), "en");

  assert.equal(cleanShortMandiName("APMC Lasalgaon", "en"), "Lasalgaon");
  assert.equal(cleanShortMandiName("APMC Pimpalgaon Baswant", "mr"), "पिंपळगाव");
  assert.equal(cleanShortMandiName("Nashik Market Yard", "hi"), "नासिक");

  const today = "2026-12-22";
  const runnerUps = [
    { market: "APMC Pimpalgaon Baswant", modalPrice: 1760, distanceKm: 32 },
    { market: "APMC Nashik", modalPrice: 1725, distanceKm: 55 },
    { market: "Pune Market Yard", modalPrice: 2100, distanceKm: 210 }, // outside 120 km -> dropped
  ];
  const baseItems = [
    {
      cropId: "onion",
      cropName: "Onion",
      modalPrice: 1800,
      previousModalPrice: 1900,
      market: "APMC Lasalgaon",
      date: "2026-12-21",
    },
    {
      cropId: "tomato",
      cropName: "Tomato",
      modalPrice: 1280,
      previousModalPrice: 1220,
      market: "APMC Pimpalgaon",
      date: "2026-12-21",
    },
  ];

  for (const lang of ["en", "mr", "hi"] as const) {
    const out = formatMorningSummaryNotification({
      lang,
      fullName: "Om Labhade",
      marketItems: baseItems,
      runnerUps,
      today,
    });
    assert.ok(out, `Expected morning payload for ${lang}`);
    assert.ok(
      out.title.length <= MORNING_TITLE_MAX_CHARS,
      `${lang} title too long (${out.title.length}): ${out.title}`,
    );
    assert.ok(
      out.body.length <= MORNING_BODY_MAX_CHARS,
      `${lang} body too long (${out.body.length}): ${out.body}`,
    );
    assert.equal(out.weatherLine, null);
    assert.doesNotMatch(out.title, /good morning|सुप्रभात|apmc|om|weather|°c|rain|\.\.\./i);
    assert.doesNotMatch(out.body, /good morning|apmc|yesterday|काल|कल|qtl|weather|°c|rain|\.\.\./i);
    assert.doesNotMatch(out.expandedBody, /pune|पुणे/i); // > 120 km excluded
    assert.match(out.expandedBody, /5\.3%/);
  }

  // Exact EN assertions
  const en = formatMorningSummaryNotification({
    lang: "en",
    marketItems: baseItems,
    runnerUps,
    today,
  })!;
  assert.equal(en.title, "Onion ₹1,800/q · Lasalgaon");
  assert.equal(en.body, "Down ₹100 vs last close · 21 Dec");
  assert.match(en.expandedBody, /Also: Pimpalgaon ₹1,760\/q · Nashik ₹1,725\/q/);
  assert.match(en.expandedBody, /Tomato ₹1,280\/q · Pimpalgaon \(\+₹60\)/);

  // Drop date when auction is today
  const enToday = formatMorningSummaryNotification({
    lang: "en",
    marketItems: [
      {
        cropId: "onion",
        cropName: "Onion",
        modalPrice: 1920,
        previousModalPrice: 1800,
        market: "APMC Lasalgaon",
        date: today,
      },
    ],
    today,
  })!;
  assert.equal(enToday.body, "Up ₹120 vs last close");

  // Steady price
  const enFlat = formatMorningSummaryNotification({
    lang: "en",
    marketItems: [
      {
        cropId: "onion",
        cropName: "Onion",
        modalPrice: 1800,
        previousModalPrice: 1800,
        market: "APMC Lasalgaon",
        date: "2026-12-21",
      },
    ],
    today,
  })!;
  assert.equal(enFlat.body, "Steady vs last close · 21 Dec");

  // Reject bad/empty/zero/NaN rows cleanly
  assert.equal(
    formatMorningSummaryNotification({
      lang: "en",
      marketItems: [
        { cropId: "onion", cropName: "Onion", modalPrice: 0, market: "Lasalgaon", date: today },
        {
          cropId: "onion",
          cropName: "Onion",
          modalPrice: Number.NaN,
          market: "Lasalgaon",
          date: today,
        },
        { cropId: "onion", cropName: "Onion", modalPrice: 1800, market: "null", date: today },
        { cropId: "onion", cropName: "Onion", modalPrice: 1800, market: "", date: today },
      ],
      today,
    }),
    null,
  );

  // Very long unknown mandi name still obeys <= 36 chars with zero ellipsis
  const longMandi = formatMorningSummaryNotification({
    lang: "en",
    marketItems: [
      {
        cropId: "groundnut",
        cropName: "Groundnut",
        modalPrice: 6850,
        previousModalPrice: 6700,
        market: "APMC Shri Chhatrapati Shivaji Maharaj Krishi Market Yard",
        date: today,
      },
    ],
    today,
  })!;
  assert.ok(longMandi.title.length <= MORNING_TITLE_MAX_CHARS);
  assert.doesNotMatch(longMandi.title, /\.\.\./);

  // formatMorningMarketLine uses /q and short mandi name
  assert.equal(
    formatMorningMarketLine(
      {
        cropId: "onion",
        cropName: "Onion",
        modalPrice: 1800,
        previousModalPrice: 1900,
        market: "APMC Lasalgaon",
        date: "2026-12-21",
      },
      "en",
      today,
    ),
    "Onion ₹1,800/q · Lasalgaon (−₹100) · 21 Dec",
  );
});

test("intraday alert rejects market_fallback and validates outlier quarantine", () => {
  assert.equal(
    isValidRealMarketRecord(
      record({ date: "2026-11-01", market: "Nashik APMC", modalPrice: 1500 }),
    ),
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

  // Outlier > 1.75x or < 0.45x belt median
  assert.equal(isOutlierModalPrice(3500, [1750, 1800, 1820, 3500]), true);
  assert.equal(isOutlierModalPrice(700, [1750, 1800, 1820, 700]), true);
  assert.equal(isOutlierModalPrice(1920, [1750, 1800, 1820, 1920]), false);
  // Also catches single-mandi misreported unit spike against baseline
  assert.equal(isOutlierModalPrice(3500, [3500], 1800), true);
  assert.equal(isOutlierModalPrice(1920, [1920], 1800), false);
});

test("intraday watcher 10:00 AM jump fires once at 10:30 AM and deduplicates at 11:00 AM", () => {
  const run1030 = new Date("2026-12-26T05:00:00.000Z"); // 10:30 IST
  const run1100 = new Date("2026-12-26T05:30:00.000Z"); // 11:00 IST
  const run1130 = new Date("2026-12-26T06:00:00.000Z"); // 11:30 IST

  const candidates = [
    {
      cropId: "onion",
      cropName: "Onion",
      market: "APMC Lasalgaon",
      date: "2026-12-26",
      modalPrice: 1920,
      previousModalPrice: 1800,
      distanceKm: 28,
    },
    {
      cropId: "onion",
      cropName: "Onion",
      market: "APMC Pimpalgaon",
      date: "2026-12-26",
      modalPrice: 1815, // tiny ₹15 move -> skipped
      previousModalPrice: 1800,
      distanceKm: 35,
    },
    {
      cropId: "onion",
      cropName: "Onion",
      market: "APMC Nashik",
      date: "2026-12-26",
      modalPrice: 3500, // outlier spike -> quarantined
      previousModalPrice: 1800,
      distanceKm: 52,
    },
    {
      cropId: "onion",
      cropName: "Onion",
      market: "APMC Pune",
      date: "2026-12-26",
      modalPrice: 2100, // outside 120 km -> skipped
      previousModalPrice: 1800,
      distanceKm: 210,
    },
  ];

  // 10:30 AM sweep: fires 1 alert for Lasalgaon ₹1,800 -> ₹1,920
  const first = evaluateIntradayPriceMoves({
    lang: "en",
    candidates,
    priorLogs: [],
    now: run1030,
  });
  assert.equal(first.moves.length, 1);
  assert.equal(first.moves[0]?.marketDisplay, "Lasalgaon");
  assert.equal(first.moves[0]?.deltaRs, 120);
  assert.equal(first.moves[0]?.deltaPct, 6.7);
  assert.equal(first.skippedBelowThreshold, 1);
  assert.equal(first.quarantined, 1);
  assert.equal(first.skippedOutOfRadius, 1);

  const sentLog: PriceAlertLogEntry[] = [
    {
      crop: "onion",
      mandi: "lasalgaon",
      price_date: "2026-12-26",
      last_alerted_modal: 1920,
      sent_at: run1030.toISOString(),
    },
  ];

  // 11:00 AM re-run with same ₹1,920: fires 0 duplicates!
  const second = evaluateIntradayPriceMoves({
    lang: "en",
    candidates,
    priorLogs: sentLog,
    now: run1100,
  });
  assert.equal(second.moves.length, 0);
  assert.equal(second.skippedDuplicate, 1);

  // 11:30 AM small follow-up drift (₹1,920 -> ₹1,950 = +₹30): blocked by threshold/cooldown
  const smallDrift = evaluateIntradayPriceMoves({
    lang: "en",
    candidates: [
      {
        cropId: "onion",
        cropName: "Onion",
        market: "APMC Lasalgaon",
        date: "2026-12-26",
        modalPrice: 1950,
        previousModalPrice: 1800,
        distanceKm: 28,
      },
    ],
    priorLogs: sentLog,
    now: run1130,
  });
  assert.equal(smallDrift.moves.length, 0);

  // 11:30 AM another BIG move (₹1,920 -> ₹2,060 = +₹140, +7.3%): breaks cooldown and fires!
  const bigSecondMove = evaluateIntradayPriceMoves({
    lang: "en",
    candidates: [
      {
        cropId: "onion",
        cropName: "Onion",
        market: "APMC Lasalgaon",
        date: "2026-12-26",
        modalPrice: 2060,
        previousModalPrice: 1800,
        distanceKm: 28,
      },
    ],
    priorLogs: sentLog,
    now: run1130,
  });
  assert.equal(bigSecondMove.moves.length, 1);
  assert.equal(bigSecondMove.moves[0]?.baselineKind, "last_alert");
  assert.equal(bigSecondMove.moves[0]?.previousModal, 1920);
  assert.equal(bigSecondMove.moves[0]?.deltaRs, 140);
});

test("intraday stale dates are skipped", () => {
  const res = evaluateIntradayPriceMoves({
    lang: "en",
    candidates: [
      {
        cropId: "onion",
        cropName: "Onion",
        market: "APMC Lasalgaon",
        date: "2026-12-20", // 6 days stale
        modalPrice: 2000,
        previousModalPrice: 1800,
        distanceKm: 28,
      },
    ],
    priorLogs: [],
    now: new Date("2026-12-26T05:00:00.000Z"),
  });
  assert.equal(res.moves.length, 0);
  assert.equal(res.skippedStale, 1);
});

test("intraday formatter renders localized single jump/drop and batched 2-crop move", () => {
  const jumpMove = evaluateIntradayPriceMoves({
    lang: "en",
    candidates: [
      {
        cropId: "onion",
        cropName: "Onion",
        market: "APMC Lasalgaon",
        date: "2026-12-26",
        modalPrice: 1920,
        previousModalPrice: 1800,
        distanceKm: 28,
      },
      {
        cropId: "onion",
        cropName: "Onion",
        market: "APMC Pimpalgaon",
        date: "2026-12-26",
        modalPrice: 1860,
        previousModalPrice: 1840,
        distanceKm: 35,
      },
    ],
    priorLogs: [],
    now: new Date("2026-12-26T05:00:00.000Z"),
  }).moves;

  const singleEn = formatIntradayPriceMoveNotification({ lang: "en", moves: jumpMove })!;
  assert.equal(singleEn.title, "Onion jumped +₹120/q in Lasalgaon");
  assert.equal(singleEn.body, "Now ₹1,920/q (+6.7% vs last close) · Compare rates");
  assert.match(singleEn.expandedBody, /₹1,800 → ₹1,920\/q/);
  assert.match(singleEn.url, /^\/markets\?crop=onion&market=APMC%20Lasalgaon$/);

  const dropMovesMr = evaluateIntradayPriceMoves({
    lang: "mr",
    candidates: [
      {
        cropId: "onion",
        cropName: "कांदा",
        market: "APMC Lasalgaon",
        date: "2026-12-26",
        modalPrice: 1680,
        previousModalPrice: 1800,
        distanceKm: 28,
      },
    ],
    priorLogs: [],
    now: new Date("2026-12-26T05:00:00.000Z"),
  }).moves;
  const singleMr = formatIntradayPriceMoveNotification({ lang: "mr", moves: dropMovesMr })!;
  assert.equal(singleMr.title, "लासलगावमध्ये कांदा −₹120/क्विं घसरला");
  assert.equal(singleMr.body, "आता ₹1,680/क्विं (−6.7% मागील दरापेक्षा) · दर पहा");

  const batchedEn = evaluateIntradayPriceMoves({
    lang: "en",
    candidates: [
      {
        cropId: "onion",
        cropName: "Onion",
        market: "APMC Lasalgaon",
        date: "2026-12-26",
        modalPrice: 1920,
        previousModalPrice: 1800,
        distanceKm: 28,
      },
      {
        cropId: "tomato",
        cropName: "Tomato",
        market: "APMC Pimpalgaon",
        date: "2026-12-26",
        modalPrice: 1280,
        previousModalPrice: 1370,
        distanceKm: 32,
      },
    ],
    priorLogs: [],
    now: new Date("2026-12-26T05:00:00.000Z"),
  }).moves;
  const batchMsg = formatIntradayPriceMoveNotification({
    lang: "en",
    district: "Nashik",
    moves: batchedEn,
  })!;
  assert.equal(batchMsg.title, "2 rate moves near Nashik");
  assert.equal(batchMsg.body, "Onion +₹120 (Lasalgaon) · Tomato −₹90 (Pimpalgaon)");
  assert.match(batchMsg.expandedBody, /Onion · Lasalgaon: ₹1,800 → ₹1,920\/q/);
  assert.match(batchMsg.expandedBody, /Tomato · Pimpalgaon: ₹1,370 → ₹1,280\/q/);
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
  assert.deepEqual(
    users.map((user) => user.user_id),
    ["001", "002", "003", "004", "005"],
  );
  assert.deepEqual(cursors, [null, "002", "004"]);
});

test("notification preference pagination fails explicitly on duplicate or unordered rows", async () => {
  await assert.rejects(
    () =>
      collectKeysetPages(
        async (cursor) =>
          cursor === null ? [{ user_id: "002" }, { user_id: "003" }] : [{ user_id: "003" }],
        2,
      ),
    /strictly ordered/,
  );
  await assert.rejects(
    () =>
      collectKeysetPages(async () => {
        throw new Error("provider failure");
      }),
    /provider failure/,
  );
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
  assert.deepEqual(
    parseWeatherForecast(
      {
        daily: { ...valid.daily, temperature_2m_max: [null] },
      },
      "2026-11-01",
    ),
    { ok: false, reason: "missing_measurement" },
  );
  assert.deepEqual(parseWeatherForecast(valid, "2026-11-02"), {
    ok: false,
    reason: "invalid_forecast_date",
  });
});

test("weather request failures are classified without fabricating a forecast", async () => {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  assert.deepEqual(
    await fetchValidatedWeatherForecast(url, async () => {
      throw new Error("network");
    }),
    { ok: false, reason: "network_error" },
  );
  assert.deepEqual(
    await fetchValidatedWeatherForecast(url, async () => new Response("", { status: 503 })),
    { ok: false, reason: "http_503" },
  );
  assert.deepEqual(
    await fetchValidatedWeatherForecast(url, async () => new Response("not json", { status: 200 })),
    { ok: false, reason: "invalid_json" },
  );
  assert.deepEqual(
    await fetchValidatedWeatherForecast(
      url,
      async () => new Response(JSON.stringify({}), { status: 200 }),
    ),
    { ok: false, reason: "invalid_payload" },
  );
});

test("weather evaluation continues after a user's processing error", async () => {
  const processed: number[] = [];
  const errors: unknown[] = [];
  await forEachIsolatedUser(
    [1, 2, 3],
    async (user) => {
      if (user === 2) throw new Error("user failure");
      processed.push(user);
    },
    (error) => errors.push(error),
  );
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
  assert.equal(pref.price_threshold_percent, 5);
});
