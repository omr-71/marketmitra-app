import assert from "node:assert/strict";
import test from "node:test";

import {
  aggregateMarketPrices,
  clearMarketCaches,
  currentMarketRecords,
  normalizeRows,
  providers,
} from "./market-providers.server";
import { istToday } from "./market-freshness";
import {
  canonicalizeMaharashtraDistrict,
  dedupeMergedRecords,
  districtsMatch,
  expandDistrictVariants,
  normalizeMarketName,
  normalizePriceToQuintal,
  recordDedupeKey,
  resolveMaharashtraDistrict,
} from "./market-adapters/normalize.server";
import {
  clearMsambCache,
  fetchMsambPrices,
  parseMsambGridHtml,
  resolveMsambCommodityCodes,
} from "./market-adapters/msamb.server";
import { clearEnamCache, fetchEnamPrices, normalizeEnamRows } from "./market-adapters/enam.server";
import { clientMarketKey, latestPerMarket, summarizeMarketSources } from "./market-queries";

test("normalizes AGMARKNET source fields without changing crop, district, date, or prices", () => {
  const records = normalizeRows(
    [
      {
        Arrival_Date: "24/10/2026",
        Commodity: "Onion",
        District: "Nashik",
        Grade: "Local",
        Market: "APMC Devala ",
        Max_Price: 4300,
        Min_Price: 1000,
        Modal_Price: 3830,
        State: "Maharashtra",
        Variety: "Unhali",
      },
    ],
    {
      providerId: "agmarknet_variety",
      source: "AGMARKNET · Government of India",
      sourceUpdatedAt: "2026-10-25T05:00:00.000Z",
      fetchedAt: "2026-10-25T05:01:00.000Z",
    },
  );

  assert.equal(records.length, 1);
  assert.deepEqual(
    {
      commodity: records[0]!.commodity,
      district: records[0]!.district,
      market: records[0]!.market,
      date: records[0]!.date,
      minPrice: records[0]!.minPrice,
      maxPrice: records[0]!.maxPrice,
      modalPrice: records[0]!.modalPrice,
      sourceUpdatedAt: records[0]!.sourceUpdatedAt,
    },
    {
      commodity: "Onion",
      district: "Nashik",
      market: "APMC Devala",
      date: "2026-10-24",
      minPrice: 1000,
      maxPrice: 4300,
      modalPrice: 3830,
      sourceUpdatedAt: "2026-10-25T05:00:00.000Z",
    },
  );

  assert.equal(
    currentMarketRecords(
      records,
      { commodity: "Onion", state: "Maharashtra", district: "Nashik" },
      new Date("2026-10-25T10:00:00+05:30"),
    ).length,
    1,
  );
  assert.equal(
    currentMarketRecords(
      records,
      { commodity: "Tomato", state: "Maharashtra", district: "Nashik" },
      new Date("2026-10-25T10:00:00+05:30"),
    ).length,
    0,
  );
  assert.equal(
    currentMarketRecords(
      records,
      { commodity: "Onion", state: "Maharashtra", district: "Pune" },
      new Date("2026-10-25T10:00:00+05:30"),
    ).length,
    0,
  );
});

test("drops malformed AGMARKNET price rows instead of inventing values", () => {
  const records = normalizeRows(
    [
      {
        Arrival_Date: "24/10/2026",
        Commodity: "Onion",
        District: "Nashik",
        Market: "APMC Devala",
        Min_Price: "not a price",
        Max_Price: 4300,
        Modal_Price: 3830,
        State: "Maharashtra",
      },
    ],
    {
      providerId: "agmarknet_variety",
      source: "AGMARKNET · Government of India",
      sourceUpdatedAt: null,
      fetchedAt: "2026-10-25T05:01:00.000Z",
    },
  );

  assert.deepEqual(records, []);
});

test("retries commodity aliases after mismatched responses and isolates crop and district", async () => {
  const today = istToday();
  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  const apiDate = (date: string) => date.split("-").reverse().join("/");
  const row = (commodity: string, district: string, date: string) => ({
    Arrival_Date: apiDate(date),
    Commodity: commodity,
    District: district,
    Market: `APMC ${district}`,
    Min_Price: 1000,
    Max_Price: 3000,
    Modal_Price: 2000,
    State: "Maharashtra",
  });
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  const requests: string[] = [];
  process.env["AGMARKNET_API_KEY"] = "market-provider-test-key";
  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    requests.push(url.searchParams.get("filters[Commodity]") ?? "");
    const commodity = url.searchParams.get("filters[Commodity]");
    const records =
      commodity === "Tomato"
        ? [
            row("Tomato", "Nashik", today),
            row("Onion", "Nashik", today),
            row("Tomato", "Pune", today),
          ]
        : commodity === "Soybean"
          ? [
              row("Soybean", "Nasik", yesterday),
              row("Tomato", "Nasik", yesterday),
              row("Soybean", "Pune", yesterday),
            ]
          : [row("Tomato", "Nashik", today)];
    return new Response(JSON.stringify({ records, total: records.length }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const provider = providers.find(({ id }) => id === "agmarknet_variety");
    assert.ok(provider);

    const tomato = await provider.fetch({
      commodity: "Tomato",
      state: "Maharashtra",
      district: "Nashik",
    });
    assert.deepEqual(
      tomato.records.map(({ commodity, district, date }) => ({ commodity, district, date })),
      [{ commodity: "Tomato", district: "Nashik", date: today }],
    );

    const soybean = await provider.fetch({
      commodity: "Soyabean",
      state: "Maharashtra",
      district: "Nashik",
    });
    assert.deepEqual(
      soybean.records.map(({ commodity, district, date }) => ({ commodity, district, date })),
      [{ commodity: "Soybean", district: "Nasik", date: yesterday }],
    );
    assert.ok(requests.includes("Soyabean"));
    assert.ok(requests.includes("Soybean"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
  }
});

test("uses today's data per market, falls back strictly to yesterday, and shifts to today when available", async () => {
  const today = istToday();
  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  const twoDaysAgoDate = new Date(`${today}T00:00:00Z`);
  twoDaysAgoDate.setUTCDate(twoDaysAgoDate.getUTCDate() - 2);
  const twoDaysAgo = twoDaysAgoDate.toISOString().slice(0, 10);
  const fetchedAt = new Date().toISOString();
  const record = (
    market: string,
    date: string,
    providerId: string,
    variety: string | null = null,
  ) => ({
    providerId,
    source: providerId,
    commodity: "Onion",
    variety,
    grade: null,
    state: "Maharashtra",
    district: "Ahilyanagar",
    market,
    date,
    arrival: null,
    minPrice: 1000,
    maxPrice: 3000,
    modalPrice: 2000,
    currency: "INR" as const,
    fetchedAt,
    sourceUpdatedAt: null,
  });
  const originalProviders = providers.splice(0);
  const originalFetch = globalThis.fetch;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];
  const originalServiceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const requests: string[] = [];

  process.env["SUPABASE_URL"] = "https://market-test.invalid";
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "market-test-key";
  globalThis.fetch = async (input) => {
    requests.push(input instanceof Request ? input.url : String(input));
    return new Response("[]", {
      status: 201,
      headers: { "content-type": "application/json" },
    });
  };
  providers.push(
    {
      id: "live-test",
      name: "Live test provider",
      priority: 1,
      envKey: null,
      coverage: "test",
      archive: false,
      fetch: async () => ({
        records: [record("APMC Sangamner", today, "live-test", "Red")],
        sourceUpdatedAt: null,
        statusCode: 200,
      }),
    },
    {
      id: "archive-test",
      name: "Archive test provider",
      priority: 9,
      envKey: null,
      coverage: "test",
      archive: true,
      fetch: async () => ({
        records: [
          record("APMC Sangamner", yesterday, "archive-test", "Local"),
          record("APMC Kopargaon", yesterday, "archive-test", "Red"),
          record("APMC Rahata", twoDaysAgo, "archive-test", "Red"),
        ],
        sourceUpdatedAt: null,
        statusCode: 200,
      }),
    },
  );

  try {
    // Market with today's data uses today only; other district market without today falls back to yesterday;
    // records older than yesterday are never included.
    const result = await aggregateMarketPrices({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Ahilyanagar",
    });

    assert.deepEqual(
      result.records.map(({ market, date }) => ({ market, date })),
      [
        { market: "APMC Sangamner", date: today },
        { market: "APMC Kopargaon", date: yesterday },
      ],
    );
    assert.ok(requests.length >= 2);
    assert.ok(requests.every((url) => url.startsWith("https://market-test.invalid/")));

    // Once today's data arrives for APMC Kopargaon, it shifts automatically from yesterday to today.
    providers[0]!.fetch = async () => ({
      records: [
        record("APMC Sangamner", today, "live-test", "Red"),
        record("APMC Kopargaon", today, "live-test", "Red"),
      ],
      sourceUpdatedAt: null,
      statusCode: 200,
    });
    const shiftedResult = await aggregateMarketPrices({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Ahilyanagar",
    });
    assert.deepEqual(
      shiftedResult.records.map(({ market, date }) => ({ market, date })),
      [
        { market: "APMC Sangamner", date: today },
        { market: "APMC Kopargaon", date: today },
      ],
    );

    // When no market has today's data yet, all eligible markets fall back strictly to yesterday.
    providers[0]!.fetch = async () => ({
      records: [],
      sourceUpdatedAt: null,
      statusCode: 200,
    });
    const yesterdayResult = await aggregateMarketPrices({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Ahilyanagar",
    });
    assert.deepEqual(
      yesterdayResult.records.map(({ market, date }) => ({ market, date })),
      [
        { market: "APMC Sangamner", date: yesterday },
        { market: "APMC Kopargaon", date: yesterday },
      ],
    );
  } finally {
    providers.splice(0, providers.length, ...originalProviders);
    globalThis.fetch = originalFetch;
    if (originalSupabaseUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabaseUrl;
    if (originalServiceKey === undefined) delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    else process.env["SUPABASE_SERVICE_ROLE_KEY"] = originalServiceKey;
  }
});

test("normalizes market names, units to ₹/quintal, and deduplicates by market+commodity+variety+date preferring richest and newest entry", () => {
  assert.equal(normalizeMarketName("APMC Lasalgaon"), "lasalgaon");
  assert.equal(normalizeMarketName("Lasalgaon APMC"), "lasalgaon");
  assert.equal(normalizeMarketName("LASALGAON"), "lasalgaon");
  assert.equal(normalizeMarketName("Lasalgaon-Vinchur"), "lasalgaonvinchur");

  assert.deepEqual(normalizePriceToQuintal(1800, 2600, 2200, "QUINTAL"), {
    minPrice: 1800,
    maxPrice: 2600,
    modalPrice: 2200,
  });
  assert.deepEqual(normalizePriceToQuintal(18, 26, 22, "KG"), {
    minPrice: 1800,
    maxPrice: 2600,
    modalPrice: 2200,
  });
  assert.deepEqual(normalizePriceToQuintal(18000, 26000, 22000, "TONNE"), {
    minPrice: 1800,
    maxPrice: 2600,
    modalPrice: 2200,
  });
  assert.equal(normalizePriceToQuintal(50, 90, 70, "NAG"), null);
  assert.equal(normalizePriceToQuintal(50, 90, 70, "DOZEN"), null);

  const today = istToday();
  const base = {
    commodity: "Onion",
    variety: "Red",
    grade: null,
    state: "Maharashtra",
    district: "Nashik",
    date: today,
    minPrice: 1500,
    maxPrice: 2700,
    modalPrice: 2200,
    currency: "INR" as const,
  };

  const sparseAgmarknet = {
    ...base,
    providerId: "agmarknet_variety",
    source: "AGMARKNET · Government of India",
    market: "APMC Lasalgaon",
    arrival: null,
    fetchedAt: "2026-12-17T06:00:00.000Z",
    sourceUpdatedAt: null,
  };
  const richMsamb = {
    ...base,
    providerId: "msamb_apmc",
    source: "MSAMB · Maharashtra APMC",
    market: "Lasalgaon",
    arrival: 4250,
    fetchedAt: "2026-12-17T07:00:00.000Z",
    sourceUpdatedAt: "2026-12-17T06:55:00.000Z",
  };

  assert.equal(recordDedupeKey(sparseAgmarknet), recordDedupeKey(richMsamb));

  const merged = dedupeMergedRecords([
    { record: sparseAgmarknet, priority: 2 },
    { record: richMsamb, priority: 4 },
  ]);
  assert.equal(merged.records.length, 1);
  assert.equal(merged.records[0]!.providerId, "msamb_apmc");
  assert.equal(merged.records[0]!.arrival, 4250);
  assert.equal(merged.conflict, false);
});

test("MSAMB adapter parses HTML price grids, converts units, resolves Maharashtra districts, and skips non-Maharashtra states", async () => {
  const now = new Date("2026-12-17T12:00:00+05:30");
  const html = `
    <tr><td colspan="7">17/12/2026</td></tr>
    <tr>
      <td>LASALGAON-VINCHUR</td>
      <td>UNHALI</td>
      <td>QUINTAL</td>
      <td>5120</td>
      <td>1200</td>
      <td>2800</td>
      <td>2350</td>
    </tr>
    <tr>
      <td>PIMPALGAON (B)-SAYKHEDA</td>
      <td>----</td>
      <td>KG</td>
      <td>400</td>
      <td>15</td>
      <td>25</td>
      <td>21</td>
    </tr>
    <tr>
      <td>SINNAR</td>
      <td>LAL</td>
      <td>NAG</td>
      <td>100</td>
      <td>10</td>
      <td>20</td>
      <td>15</td>
    </tr>
    <tr><td colspan="7">10/12/2026</td></tr>
    <tr>
      <td>YEOLA</td>
      <td>LAL</td>
      <td>QUINTAL</td>
      <td>1000</td>
      <td>1100</td>
      <td>2400</td>
      <td>1900</td>
    </tr>
  `;

  const parsed = parseMsambGridHtml(html, {
    commodity: "Onion",
    fetchedAt: "2026-12-17T07:00:00.000Z",
    now,
  });

  // Old 10/12/2026 row and non-weight NAG row are excluded; KG row converts to ₹/quintal.
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]!.market, "Lasalgaon-Vinchur");
  assert.equal(parsed[0]!.district, "Nashik");
  assert.equal(parsed[0]!.variety, "Unhali");
  assert.equal(parsed[0]!.arrival, 5120);
  assert.equal(parsed[0]!.modalPrice, 2350);
  assert.equal(parsed[0]!.date, "2026-12-17");

  assert.equal(parsed[1]!.market, "Pimpalgaon (B)-Saykheda");
  assert.equal(parsed[1]!.district, "Nashik");
  assert.equal(parsed[1]!.variety, null);
  assert.equal(parsed[1]!.modalPrice, 2100);

  // Exact commodity match does not collide with Cherry Tomato or Sweet Potato.
  const catalog = [
    { code: "18011", name: "CHERRY TOMATO" },
    { code: "08071", name: "TOMATO" },
    { code: "08063", name: "SWEET POTATO" },
    { code: "08007", name: "POTATO" },
  ];
  assert.deepEqual(resolveMsambCommodityCodes("Tomato", catalog), [
    { code: "08071", name: "TOMATO" },
  ]);
  assert.deepEqual(resolveMsambCommodityCodes("Potato", catalog), [
    { code: "08007", name: "POTATO" },
  ]);
  assert.equal(resolveMaharashtraDistrict("SINNAR-DODI BUDRUK"), "Nashik");

  // Non-Maharashtra query exits immediately without making network calls.
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("should not call fetch for non-Maharashtra state");
  };
  try {
    clearMsambCache();
    const gujarat = await fetchMsambPrices({ commodity: "Onion", state: "Gujarat" });
    assert.deepEqual(gujarat.records, []);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("e-NAM adapter normalizes JSON trade rows and fails cleanly on HTTP 500", async () => {
  const now = new Date("2026-12-17T12:00:00+05:30");
  const rows = [
    {
      state: "MAHARASHTRA",
      apmc: "LASALGAON",
      commodity: "ONION",
      min_price: "1600",
      max_price: "2900",
      modal_price: "2400",
      commodity_arrivals: "3200",
      Commodity_Uom: "Qui",
      created_at: "2026-12-17",
    },
    {
      state: "MAHARASHTRA",
      apmc: "PUNE",
      commodity: "ONION",
      min_price: "1500",
      max_price: "2600",
      modal_price: "2100",
      Commodity_Uom: "Qui",
      created_at: "2026-12-17",
    },
    {
      state: "MAHARASHTRA",
      apmc: "YEOLA",
      commodity: "ONION",
      min_price: "10",
      max_price: "20",
      modal_price: "15",
      Commodity_Uom: "Nag",
      created_at: "2026-12-17",
    },
  ];

  const normalized = normalizeEnamRows(rows, {
    filters: { commodity: "Onion", state: "Maharashtra", district: "Nashik" },
    fetchedAt: "2026-12-17T07:00:00.000Z",
    now,
  });
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0]!.market, "Lasalgaon");
  assert.equal(normalized[0]!.district, "Nashik");
  assert.equal(normalized[0]!.modalPrice, 2400);
  assert.equal(normalized[0]!.arrival, 3200);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 500 });
  try {
    clearEnamCache();
    await assert.rejects(
      () => fetchEnamPrices({ commodity: "Onion", state: "Maharashtra", district: "Nashik" }),
      /HTTP 500/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Agmarknet paginates cleanly across pages and merges district spelling aliases", async () => {
  clearMarketCaches();
  const today = istToday();
  const apiDate = today.split("-").reverse().join("/");
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  process.env["AGMARKNET_API_KEY"] = "pagination-test-key";

  const seenUrls: URL[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    seenUrls.push(url);
    const offset = Number(url.searchParams.get("offset") ?? "0");
    const district = url.searchParams.get("filters[District]") ?? "";

    // Simulate 2 pages for "Nashik" (page 0 full 1000 rows, page 1 with 1 extra market)
    // and 1 additional market under alias spelling "Nasik".
    if (district === "Nashik" && offset === 0) {
      const filler = Array.from({ length: 1000 }, (_, idx) => ({
        Arrival_Date: apiDate,
        Commodity: "Onion",
        District: "Nashik",
        Market: idx === 0 ? "Lasalgaon APMC" : "Lasalgaon APMC",
        Variety: "Red",
        Min_Price: 1200,
        Max_Price: 2800,
        Modal_Price: 2200,
        State: "Maharashtra",
      }));
      return new Response(JSON.stringify({ records: filler, total: 1001 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (district === "Nashik" && offset === 1000) {
      return new Response(
        JSON.stringify({
          records: [
            {
              Arrival_Date: apiDate,
              Commodity: "Onion",
              District: "Nashik",
              Market: "Pimpalgaon APMC",
              Variety: "Red",
              Min_Price: 1300,
              Max_Price: 2900,
              Modal_Price: 2350,
              State: "Maharashtra",
            },
          ],
          total: 1001,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (district === "Nasik") {
      return new Response(
        JSON.stringify({
          records: [
            {
              Arrival_Date: apiDate,
              Commodity: "Onion",
              District: "Nasik",
              Market: "Yeola APMC",
              Variety: "Red",
              Min_Price: 1100,
              Max_Price: 2600,
              Modal_Price: 2100,
              State: "Maharashtra",
            },
          ],
          total: 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const provider = providers.find(({ id }) => id === "agmarknet_variety");
    assert.ok(provider);
    const result = await provider.fetch({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Nashik",
    });
    const markets = result.records.map((r) => r.market).sort();
    assert.deepEqual(markets, ["Lasalgaon APMC", "Pimpalgaon APMC", "Yeola APMC"]);
    assert.ok(seenUrls.some((u) => u.searchParams.get("offset") === "1000"));
    assert.ok(seenUrls.some((u) => u.searchParams.get("filters[District]") === "Nasik"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
    clearMarketCaches();
  }
});

test("Promise.allSettled isolates failing/slow sources, merges distinct markets across sources, and caches merged results briefly", async () => {
  clearMarketCaches();
  const today = istToday();
  const fetchedAt = new Date().toISOString();
  const originalProviders = providers.splice(0);
  const originalFetch = globalThis.fetch;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];
  const originalServiceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

  process.env["SUPABASE_URL"] = "https://market-cache-test.invalid";
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "market-test-key";
  globalThis.fetch = async () =>
    new Response("[]", { status: 201, headers: { "content-type": "application/json" } });

  let agmarknetCalls = 0;
  let msambCalls = 0;

  providers.push(
    {
      id: "agmarknet_variety",
      name: "AGMARKNET",
      priority: 2,
      envKey: null,
      coverage: "test",
      archive: false,
      fetch: async () => {
        agmarknetCalls += 1;
        return {
          records: [
            {
              providerId: "agmarknet_variety",
              source: "AGMARKNET · Government of India",
              commodity: "Onion",
              variety: "Red",
              grade: null,
              state: "Maharashtra",
              district: "Nashik",
              market: "APMC Lasalgaon",
              date: today,
              arrival: null,
              minPrice: 1400,
              maxPrice: 2600,
              modalPrice: 2150,
              currency: "INR",
              fetchedAt,
              sourceUpdatedAt: null,
            },
          ],
          sourceUpdatedAt: null,
          statusCode: 200,
        };
      },
    },
    {
      id: "msamb_apmc",
      name: "MSAMB",
      priority: 4,
      envKey: null,
      coverage: "test",
      archive: false,
      fetch: async () => {
        msambCalls += 1;
        return {
          records: [
            {
              providerId: "msamb_apmc",
              source: "MSAMB · Maharashtra APMC",
              commodity: "Onion",
              variety: "Red",
              grade: null,
              state: "Maharashtra",
              district: "Nashik",
              market: "Lasalgaon",
              date: today,
              arrival: 4800,
              minPrice: 1450,
              maxPrice: 2650,
              modalPrice: 2200,
              currency: "INR",
              fetchedAt,
              sourceUpdatedAt: null,
            },
            {
              providerId: "msamb_apmc",
              source: "MSAMB · Maharashtra APMC",
              commodity: "Onion",
              variety: "Unhali",
              grade: null,
              state: "Maharashtra",
              district: "Nashik",
              market: "Yeola",
              date: today,
              arrival: 1900,
              minPrice: 1300,
              maxPrice: 2500,
              modalPrice: 2050,
              currency: "INR",
              fetchedAt,
              sourceUpdatedAt: null,
            },
          ],
          sourceUpdatedAt: null,
          statusCode: 200,
        };
      },
    },
    {
      id: "enam_trade",
      name: "e-NAM",
      priority: 5,
      envKey: null,
      coverage: "test",
      archive: false,
      timeoutMs: 100,
      fetch: async () => {
        throw Object.assign(new Error("e-NAM responded with HTTP 500"), { statusCode: 500 });
      },
    },
  );

  try {
    const filters = { commodity: "Onion", state: "Maharashtra", district: "Nashik" };
    // Concurrent requests coalesce onto a single upstream fan-out.
    const [first, second] = await Promise.all([
      aggregateMarketPrices(filters),
      aggregateMarketPrices(filters),
    ]);
    assert.equal(agmarknetCalls, 1);
    assert.equal(msambCalls, 1);

    // Lasalgaon deduplicates across AGMARKNET + MSAMB (retaining richer MSAMB entry with arrival),
    // Yeola from MSAMB is preserved, and e-NAM 500 failure is isolated cleanly in attempts.
    assert.equal(first.records.length, 2);
    const lasalgaon = first.records.find((r) => normalizeMarketName(r.market) === "lasalgaon");
    const yeola = first.records.find((r) => normalizeMarketName(r.market) === "yeola");
    assert.ok(lasalgaon);
    assert.ok(yeola);
    assert.equal(lasalgaon.arrival, 4800);
    assert.equal(second.records.length, 2);

    const enamAttempt = first.attempts.find((a) => a.providerId === "enam_trade");
    assert.ok(enamAttempt);
    assert.equal(enamAttempt.ok, false);
    assert.equal(enamAttempt.statusCode, 500);

    // Subsequent request within cache TTL hits in-memory merged cache without calling providers again.
    const third = await aggregateMarketPrices(filters);
    assert.equal(agmarknetCalls, 1);
    assert.equal(msambCalls, 1);
    assert.equal(third.records.length, 2);
  } finally {
    providers.splice(0, providers.length, ...originalProviders);
    globalThis.fetch = originalFetch;
    if (originalSupabaseUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabaseUrl;
    if (originalServiceKey === undefined) delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    else process.env["SUPABASE_SERVICE_ROLE_KEY"] = originalServiceKey;
    clearMarketCaches();
  }
});

test("resolves all non-Nashik Maharashtra districts, disambiguates shared taluka names, and keeps distinct talukas separate", () => {
  // Disambiguate talukas that exist in multiple districts
  assert.equal(resolveMaharashtraDistrict("KARJAT (Raigad)"), "Raigad");
  assert.equal(resolveMaharashtraDistrict("KARJAT (A- Nagar)"), "Ahilyanagar");
  assert.equal(resolveMaharashtraDistrict("KARJAT-MIRAJGAON"), "Ahilyanagar");
  assert.equal(resolveMaharashtraDistrict("MALEGAON (Washim)"), "Washim");
  assert.equal(resolveMaharashtraDistrict("MALEGAON-MUNGSE"), "Nashik");
  assert.equal(resolveMaharashtraDistrict("ASHTI (Wardha)"), "Wardha");
  assert.equal(resolveMaharashtraDistrict("ASHTI-KARANJA"), "Wardha");
  assert.equal(resolveMaharashtraDistrict("KALAMB (Dharashiv)"), "Dharashiv");
  assert.equal(resolveMaharashtraDistrict("LATUR-MURUD"), "Latur");
  assert.equal(resolveMaharashtraDistrict("VARORA-SHEGAON"), "Chandrapur");
  assert.equal(resolveMaharashtraDistrict("VARUD-RAJURA BAZAR"), "Amravati");
  assert.equal(resolveMaharashtraDistrict("SINDI (SELU)"), "Wardha");
  assert.equal(resolveMaharashtraDistrict("JALGAON JAMOD-AASALGAON"), "Buldhana");

  // Non-Nashik districts & MSAMB spelling quirks
  assert.equal(resolveMaharashtraDistrict("DOUND-KEDGAON"), "Pune");
  assert.equal(resolveMaharashtraDistrict("JUNNAR (ALEPHATA)"), "Pune");
  assert.equal(resolveMaharashtraDistrict("PUNE-MOSHI"), "Pune");
  assert.equal(resolveMaharashtraDistrict("NEWASA-GHODEGAON"), "Ahilyanagar");
  assert.equal(resolveMaharashtraDistrict("RAHURI-VAMBORI"), "Ahilyanagar");
  assert.equal(resolveMaharashtraDistrict("KURDWADI-MODNIMB"), "Solapur");
  assert.equal(resolveMaharashtraDistrict("BARSHI-VAIRAG"), "Solapur");
  assert.equal(resolveMaharashtraDistrict("CHALISGAON-NAGADROAD"), "Jalgaon");
  assert.equal(resolveMaharashtraDistrict("SILLOD-BHARADI"), "Chhatrapati Sambhajinagar");
  assert.equal(resolveMaharashtraDistrict("PARLI-VAIJNATH"), "Beed");
  assert.equal(resolveMaharashtraDistrict("HADGAON-TAMSA"), "Nanded");
  assert.equal(resolveMaharashtraDistrict("CHANDUR RLY."), "Amravati");
  assert.equal(resolveMaharashtraDistrict("DHAMANGAON-RLY"), "Amravati");
  assert.equal(resolveMaharashtraDistrict("UMARED"), "Nagpur");
  assert.equal(resolveMaharashtraDistrict("ZARIJAMINI"), "Yavatmal");
  assert.equal(resolveMaharashtraDistrict("PALGHAR(BEVUR)"), "Palghar");
  assert.equal(resolveMaharashtraDistrict("RATANAGARI"), "Ratnagiri");
  assert.equal(resolveMaharashtraDistrict("SANGALI"), "Sangli");
  assert.equal(resolveMaharashtraDistrict("KOLHAPUR-LAXMIPURI"), "Kolhapur");
  assert.equal(resolveMaharashtraDistrict("DONDAICHA"), "Dhule");
  assert.equal(resolveMaharashtraDistrict("SHAHADA"), "Nandurbar");
  assert.equal(resolveMaharashtraDistrict("PHALTAN"), "Satara");
  assert.equal(resolveMaharashtraDistrict("GANGAKHED"), "Parbhani");
  assert.equal(resolveMaharashtraDistrict("BHOKARDAN-PIMPALGAON RENU"), "Jalna");
  assert.equal(resolveMaharashtraDistrict("AKOLA (Borgaon Manju)"), "Akola");
  assert.equal(resolveMaharashtraDistrict("ARMORI-DESAIGANJ"), "Gadchiroli");

  // Canonicalization & alias matching across upstream spellings
  assert.equal(canonicalizeMaharashtraDistrict("Paghar"), "Palghar");
  assert.equal(canonicalizeMaharashtraDistrict("Yewatmal"), "Yavatmal");
  assert.equal(canonicalizeMaharashtraDistrict("Gondiya"), "Gondia");
  assert.equal(districtsMatch("Bid", "Beed"), true);
  assert.equal(districtsMatch("Buldana", "Buldhana"), true);
  assert.equal(districtsMatch("Gondiya", "Gondia"), true);
  assert.equal(districtsMatch("Raigarh", "Raigad"), true);
  assert.equal(districtsMatch("Sholapur", "Solapur"), true);
  assert.equal(districtsMatch("Yewatmal", "Yavatmal"), true);
  assert.equal(districtsMatch("Paghar", "Palghar"), true);
  assert.equal(districtsMatch("Baroda", "Vadodara"), true);
  assert.equal(districtsMatch("Belgaum", "Belagavi"), true);
  assert.ok(expandDistrictVariants("Beed").includes("Bid"));
  assert.ok(expandDistrictVariants("Buldhana").includes("Buldana"));

  // Multi-taluka Pune HTML grid keeps every taluka/sub-yard separate and state-wide returns all districts
  const now = new Date("2026-12-17T12:00:00+05:30");
  const multiDistrictHtml = `
    <tr><td colspan="7">17/12/2026</td></tr>
    <tr><td>PUNE-MOSHI</td><td>LOCAL</td><td>QUINTAL</td><td>840</td><td>1400</td><td>2600</td><td>2100</td></tr>
    <tr><td>PUNE-MANJRI</td><td>LOCAL</td><td>QUINTAL</td><td>310</td><td>1500</td><td>2500</td><td>2050</td></tr>
    <tr><td>JUNNAR (ALEPHATA)</td><td>LOCAL</td><td>QUINTAL</td><td>950</td><td>1300</td><td>2700</td><td>2200</td></tr>
    <tr><td>DOUND-KEDGAON</td><td>LOCAL</td><td>QUINTAL</td><td>420</td><td>1350</td><td>2550</td><td>2000</td></tr>
    <tr><td>BARAMATI-JALOCHI</td><td>LOCAL</td><td>QUINTAL</td><td>280</td><td>1450</td><td>2650</td><td>2150</td></tr>
    <tr><td>SANGAMNER</td><td>LAL</td><td>QUINTAL</td><td>1200</td><td>1200</td><td>2900</td><td>2300</td></tr>
    <tr><td>NEWASA-GHODEGAON</td><td>LAL</td><td>QUINTAL</td><td>1500</td><td>1250</td><td>2850</td><td>2250</td></tr>
    <tr><td>BARSHI-VAIRAG</td><td>LAL</td><td>QUINTAL</td><td>610</td><td>1100</td><td>2400</td><td>1900</td></tr>
    <tr><td>KOLHAPUR-LAXMIPURI</td><td>----</td><td>QUINTAL</td><td>2400</td><td>1000</td><td>2800</td><td>2200</td></tr>
    <tr><td>CHALISGAON-NAGADROAD</td><td>LAL</td><td>QUINTAL</td><td>530</td><td>1150</td><td>2500</td><td>1950</td></tr>
    <tr><td>SILLOD-BHARADI</td><td>LAL</td><td>QUINTAL</td><td>490</td><td>1100</td><td>2350</td><td>1850</td></tr>
    <tr><td>AMRAVATI-FRUIT AND VEGETABLES</td><td>LOCAL</td><td>QUINTAL</td><td>770</td><td>1200</td><td>2600</td><td>2000</td></tr>
    <tr><td>NAGPUR</td><td>LOCAL</td><td>QUINTAL</td><td>1650</td><td>1300</td><td>2700</td><td>2100</td></tr>
  `;

  const allRecords = parseMsambGridHtml(multiDistrictHtml, {
    commodity: "Onion",
    fetchedAt: "2026-12-17T07:00:00.000Z",
    now,
  });
  assert.equal(allRecords.length, 13);

  const distinctDistricts = new Set(allRecords.map((r) => r.district));
  assert.deepEqual([...distinctDistricts].sort(), [
    "Ahilyanagar",
    "Amravati",
    "Chhatrapati Sambhajinagar",
    "Jalgaon",
    "Kolhapur",
    "Nagpur",
    "Pune",
    "Solapur",
  ]);

  // Deduplication keeps all 5 distinct Pune talukas/sub-yards intact without overwriting each other
  const puneRecords = currentMarketRecords(
    allRecords,
    { commodity: "Onion", state: "Maharashtra", district: "Pune" },
    now,
  );
  assert.deepEqual(puneRecords.map((r) => r.market).sort(), [
    "Baramati-Jalochi",
    "Dound-Kedgaon",
    "Junnar (Alephata)",
    "Pune-Manjri",
    "Pune-Moshi",
  ]);

  const ahilyanagarRecords = currentMarketRecords(
    allRecords,
    { commodity: "Onion", state: "Maharashtra", district: "Ahmednagar" },
    now,
  );
  assert.deepEqual(ahilyanagarRecords.map((r) => r.market).sort(), [
    "Newasa-Ghodegaon",
    "Sangamner",
  ]);
});

test("Agmarknet state-wide pagination covers all districts evenly and queries non-Nashik district spelling aliases", async () => {
  clearMarketCaches();
  const today = istToday();
  const apiDate = today.split("-").reverse().join("/");
  const oldDate = "01/01/2025";
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  process.env["AGMARKNET_API_KEY"] = "multi-district-test-key";

  const seenDistrictParams: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    const offset = Number(url.searchParams.get("offset") ?? "0");
    const district = url.searchParams.get("filters[District]") ?? "";
    if (district) seenDistrictParams.push(district);

    // 1) District query for Beed -> upstream stores records under spelling "Bid"
    if (district === "Beed") {
      return new Response(JSON.stringify({ records: [], total: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (district === "Bid") {
      return new Response(
        JSON.stringify({
          records: [
            {
              Arrival_Date: apiDate,
              Commodity: "Soyabean",
              District: "Bid",
              Market: "Majalgaon",
              Variety: "Yellow",
              Min_Price: 4400,
              Max_Price: 4900,
              Modal_Price: 4700,
              State: "Maharashtra",
            },
            {
              Arrival_Date: apiDate,
              Commodity: "Soyabean",
              District: "Bid",
              Market: "Parli Vaijnath",
              Variety: "Yellow",
              Min_Price: 4350,
              Max_Price: 4850,
              Modal_Price: 4650,
              State: "Maharashtra",
            },
          ],
          total: 2,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    // 2) State-wide query (no district filter): page 0 has mixed dates (last row old, first rows current)
    //    and page 1 has additional non-Nashik districts — pagination must NOT cut off early on page 0!
    if (!district && offset === 0) {
      const page0 = [
        {
          Arrival_Date: apiDate,
          Commodity: "Soyabean",
          District: "Latur",
          Market: "Latur APMC",
          Variety: "Yellow",
          Min_Price: 4500,
          Max_Price: 5000,
          Modal_Price: 4800,
          State: "Maharashtra",
        },
        ...Array.from({ length: 999 }, () => ({
          Arrival_Date: oldDate,
          Commodity: "Soyabean",
          District: "Latur",
          Market: "Latur APMC",
          Variety: "Yellow",
          Min_Price: 4100,
          Max_Price: 4400,
          Modal_Price: 4250,
          State: "Maharashtra",
        })),
      ];
      return new Response(JSON.stringify({ records: page0, total: 1002 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (!district && offset === 1000) {
      return new Response(
        JSON.stringify({
          records: [
            {
              Arrival_Date: apiDate,
              Commodity: "Soyabean",
              District: "Akola",
              Market: "Akot APMC",
              Variety: "Yellow",
              Min_Price: 4450,
              Max_Price: 4950,
              Modal_Price: 4720,
              State: "Maharashtra",
            },
            {
              Arrival_Date: apiDate,
              Commodity: "Soyabean",
              District: "Amravati",
              Market: "Achalpur APMC",
              Variety: "Yellow",
              Min_Price: 4400,
              Max_Price: 4920,
              Modal_Price: 4680,
              State: "Maharashtra",
            },
          ],
          total: 1002,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const provider = providers.find(({ id }) => id === "agmarknet_variety");
    assert.ok(provider);

    const beedResult = await provider.fetch({
      commodity: "Soyabean",
      state: "Maharashtra",
      district: "Beed",
    });
    assert.ok(seenDistrictParams.includes("Beed"));
    assert.ok(seenDistrictParams.includes("Bid"));
    assert.deepEqual(beedResult.records.map((r) => r.market).sort(), [
      "Majalgaon",
      "Parli Vaijnath",
    ]);

    const stateWide = await provider.fetch({
      commodity: "Soyabean",
      state: "Maharashtra",
    });
    assert.deepEqual(stateWide.records.map((r) => `${r.district}:${r.market}`).sort(), [
      "Akola:Akot APMC",
      "Amravati:Achalpur APMC",
      "Latur:Latur APMC",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
    clearMarketCaches();
  }
});

test("e-NAM adapter supports non-Nashik Maharashtra districts and other Indian states", () => {
  const now = new Date("2026-12-17T12:00:00+05:30");
  const rows = [
    {
      state: "MAHARASHTRA",
      apmc: "SANGAMNER",
      commodity: "ONION",
      min_price: "1300",
      max_price: "2700",
      modal_price: "2200",
      Commodity_Uom: "Qui",
      created_at: "2026-12-17",
    },
    {
      state: "MAHARASHTRA",
      apmc: "BARAMATI",
      commodity: "ONION",
      min_price: "1400",
      max_price: "2600",
      modal_price: "2150",
      Commodity_Uom: "Qui",
      created_at: "2026-12-17",
    },
    {
      state: "KARNATAKA",
      apmc: "BELGAUM",
      commodity: "ONION",
      min_price: "1500",
      max_price: "2800",
      modal_price: "2300",
      Commodity_Uom: "Qui",
      created_at: "2026-12-17",
    },
  ];

  const ahilyanagar = normalizeEnamRows(rows, {
    filters: { commodity: "Onion", state: "Maharashtra", district: "Ahilyanagar" },
    fetchedAt: "2026-12-17T07:00:00.000Z",
    now,
  });
  assert.equal(ahilyanagar.length, 1);
  assert.equal(ahilyanagar[0]!.district, "Ahilyanagar");
  assert.equal(ahilyanagar[0]!.market, "Sangamner");

  const belagavi = normalizeEnamRows(rows, {
    filters: { commodity: "Onion", state: "Karnataka", district: "Belagavi" },
    fetchedAt: "2026-12-17T07:00:00.000Z",
    now,
  });
  assert.equal(belagavi.length, 1);
  assert.equal(belagavi[0]!.market, "Belgaum");
});

test("AGMARKNET variety uses indexed Arrival_Date filters without sort and daily uses state.keyword + commodity with exact state casing", async () => {
  clearMarketCaches();
  const today = istToday();
  const apiDate = today.split("-").reverse().join("/");
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  process.env["AGMARKNET_API_KEY"] = "filter-test-key";

  const varietyUrls: URL[] = [];
  const dailyUrls: URL[] = [];

  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    if (url.pathname.includes("35985678-0d79-46b4-9ed6-6f13308a1d24")) {
      varietyUrls.push(url);
      return new Response(
        JSON.stringify({
          records: [
            {
              Arrival_Date: apiDate,
              Commodity: "Potato",
              District: "Agra",
              Market: "Agra APMC",
              Variety: "Desi",
              Min_Price: 1100,
              Max_Price: 1500,
              Modal_Price: 1300,
              State: "Uttar Pradesh",
            },
          ],
          total: 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.pathname.includes("9ef84268-d588-465a-a308-a864a43d0070")) {
      dailyUrls.push(url);
      const stateKw = url.searchParams.get("filters[state.keyword]");
      if (stateKw === "NCT of Delhi") {
        return new Response(
          JSON.stringify({
            records: [
              {
                arrival_date: apiDate,
                commodity: "Onion",
                district: "Delhi",
                market: "Azadpur",
                variety: "Red",
                min_price: 1600,
                max_price: 2500,
                modal_price: 2100,
                state: "NCT of Delhi",
              },
            ],
            total: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ records: [], total: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const varietyProvider = providers.find(({ id }) => id === "agmarknet_variety");
    const dailyProvider = providers.find(({ id }) => id === "agmarknet_daily");
    assert.ok(varietyProvider && dailyProvider);

    const varietyResult = await varietyProvider.fetch({
      commodity: "Potato",
      state: "Uttar Pradesh",
    });
    assert.equal(varietyResult.records.length, 1);
    assert.ok(varietyUrls.length >= 1);
    assert.ok(varietyUrls.every((u) => Boolean(u.searchParams.get("filters[Arrival_Date]"))));
    assert.ok(varietyUrls.every((u) => u.searchParams.get("sort[Arrival_Date]") === null));

    const dailyResult = await dailyProvider.fetch({
      commodity: "Onion",
      state: "NCT of Delhi",
    });
    assert.equal(dailyResult.records.length, 1);
    assert.equal(dailyResult.records[0]!.market, "Azadpur");
    assert.equal(dailyUrls[0]!.searchParams.get("filters[state.keyword]"), "NCT of Delhi");
    assert.equal(dailyUrls[0]!.searchParams.get("filters[commodity]"), "Onion");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
    clearMarketCaches();
  }
});

test("e-NAM and CEDA back off cleanly after upstream failure without repeated network calls", async () => {
  clearMarketCaches();
  const originalFetch = globalThis.fetch;
  let enamFetchCount = 0;
  let cedaFetchCount = 0;

  globalThis.fetch = async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("enam.gov.in")) {
      enamFetchCount += 1;
      return new Response("", { status: 500 });
    }
    if (url.includes("agmarknet.ceda.ashoka.edu.in")) {
      cedaFetchCount += 1;
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }
    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    // e-NAM throws on initial HTTP 500, then backs off cleanly on subsequent calls.
    await assert.rejects(
      () => fetchEnamPrices({ commodity: "Onion", state: "Maharashtra" }),
      /HTTP 500/,
    );
    assert.equal(enamFetchCount, 1);

    const backedOffEnam = await fetchEnamPrices({ commodity: "Onion", state: "Maharashtra" });
    assert.equal(enamFetchCount, 1);
    assert.deepEqual(backedOffEnam.records, []);
    assert.equal(backedOffEnam.skippedLog, true);

    // CEDA fails gracefully on timeout without throwing, then backs off cleanly.
    const cedaProvider = providers.find(({ id }) => id === "ceda_agmarknet");
    assert.ok(cedaProvider);
    const firstCeda = await cedaProvider.fetch({ commodity: "Onion", state: "Maharashtra" });
    assert.deepEqual(firstCeda.records, []);
    assert.equal(firstCeda.skippedLog, true);
    const callsAfterFirst = cedaFetchCount;
    assert.ok(callsAfterFirst >= 1);

    const secondCeda = await cedaProvider.fetch({ commodity: "Onion", state: "Maharashtra" });
    assert.equal(cedaFetchCount, callsAfterFirst);
    assert.deepEqual(secondCeda.records, []);
    assert.equal(secondCeda.skippedLog, true);
  } finally {
    globalThis.fetch = originalFetch;
    clearMarketCaches();
  }
});

test("strictly enforces today + yesterday window (no 2+ day fallback) and merges duplicate APMC district tags", async () => {
  clearMarketCaches();
  const today = istToday();
  const shift = (days: number) => {
    const dt = new Date(`${today}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  };
  const yesterday = shift(-1);
  const twoDaysAgo = shift(-2);
  const threeDaysAgo = shift(-3);
  const fetchedAt = new Date().toISOString();

  // Parenthetical district tags strip cleanly in both server and client normalizers,
  // while distinct taluka sub-yards remain distinct.
  assert.equal(normalizeMarketName("APMC Karjat"), "karjat");
  assert.equal(normalizeMarketName("Karjat (A- Nagar)"), "karjat");
  assert.equal(normalizeMarketName("Karjat (A.Nagar)"), "karjat");
  assert.equal(normalizeMarketName("Karjat (Ahmednagar)"), "karjat");
  assert.equal(normalizeMarketName("Junnar (Alephata)"), "junnaralephata");
  assert.equal(normalizeMarketName("Pune (Moshi)"), "punemoshi");

  assert.equal(clientMarketKey("APMC Karjat"), "karjat");
  assert.equal(clientMarketKey("Karjat (A- Nagar)"), "karjat");
  assert.equal(clientMarketKey("Karjat (A.Nagar)"), "karjat");
  assert.equal(clientMarketKey("Karjat (Ahmednagar)"), "karjat");
  assert.equal(clientMarketKey("Junnar (Alephata)"), "junnaralephata");

  // Deduplication merges "APMC Karjat" (AGMARKNET) + "Karjat (A- Nagar)" (MSAMB) in Ahilyanagar
  // into 1 row while keeping "Karjat (Raigad)" in Raigad separate.
  const karjatRecords = [
    {
      providerId: "agmarknet_variety",
      source: "AGMARKNET",
      commodity: "Onion",
      variety: "Red",
      grade: null,
      state: "Maharashtra",
      district: "Ahmadnagar",
      market: "APMC Karjat",
      date: today,
      arrival: null,
      minPrice: 1200,
      maxPrice: 2400,
      modalPrice: 1900,
      currency: "INR" as const,
      fetchedAt,
      sourceUpdatedAt: null,
    },
    {
      providerId: "msamb_apmc",
      source: "MSAMB",
      commodity: "Onion",
      variety: "Red",
      grade: null,
      state: "Maharashtra",
      district: "Ahilyanagar",
      market: "Karjat (A- Nagar)",
      date: today,
      arrival: 1200,
      minPrice: 1250,
      maxPrice: 2450,
      modalPrice: 1950,
      currency: "INR" as const,
      fetchedAt,
      sourceUpdatedAt: null,
    },
    {
      providerId: "msamb_apmc",
      source: "MSAMB",
      commodity: "Onion",
      variety: "Red",
      grade: null,
      state: "Maharashtra",
      district: "Raigad",
      market: "Karjat (Raigad)",
      date: today,
      arrival: 800,
      minPrice: 1400,
      maxPrice: 2600,
      modalPrice: 2100,
      currency: "INR" as const,
      fetchedAt,
      sourceUpdatedAt: null,
    },
  ];
  const deduped = dedupeMergedRecords([
    { priority: 2, record: karjatRecords[0]! },
    { priority: 4, record: karjatRecords[1]! },
    { priority: 4, record: karjatRecords[2]! },
  ]);
  assert.equal(deduped.records.length, 2);
  assert.deepEqual(deduped.records.map((r) => r.district).sort(), ["Ahilyanagar", "Raigad"]);

  // Client latestPerMarket also merges APMC Karjat + Karjat (A- Nagar) into 1 row and rejects 2+ day old rows.
  const clientMerged = latestPerMarket([
    ...karjatRecords,
    { ...karjatRecords[0]!, market: "APMC Pathardi", date: twoDaysAgo },
  ]);
  assert.equal(clientMerged.length, 2);
  assert.deepEqual(clientMerged.map((r) => r.district).sort(), ["Ahilyanagar", "Raigad"]);

  // Sparse district queries NEVER pull 2-3 day old rows — only today + yesterday are shown.
  const originalProviders = providers.splice(0);
  const originalFetch = globalThis.fetch;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];
  const originalServiceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  process.env["SUPABASE_URL"] = "https://sparse-district-test.invalid";
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "market-test-key";
  globalThis.fetch = async () =>
    new Response("[]", { status: 201, headers: { "content-type": "application/json" } });

  const mk = (market: string, date: string, district: string, providerId: string) => ({
    providerId,
    source: providerId,
    commodity: "Onion",
    variety: "Red",
    grade: null,
    state: "Maharashtra",
    district,
    market,
    date,
    arrival: null,
    minPrice: 1200,
    maxPrice: 2600,
    modalPrice: 2000,
    currency: "INR" as const,
    fetchedAt,
    sourceUpdatedAt: null,
  });

  providers.push(
    {
      id: "agmarknet_daily",
      name: "AGMARKNET Daily",
      priority: 3,
      envKey: null,
      coverage: "test",
      archive: false,
      fetch: async () => ({
        records: [mk("APMC Rahata", today, "Ahilyanagar", "agmarknet_daily")],
        sourceUpdatedAt: null,
        statusCode: 200,
      }),
    },
    {
      id: "msamb_apmc",
      name: "MSAMB",
      priority: 4,
      envKey: null,
      coverage: "test",
      archive: false,
      fetch: async () => ({
        records: [
          mk("Rahata", today, "Ahilyanagar", "msamb_apmc"),
          mk("Karjat (A- Nagar)", yesterday, "Ahilyanagar", "msamb_apmc"),
          mk("Sangamner", twoDaysAgo, "Ahilyanagar", "msamb_apmc"),
          mk("Kopargaon", threeDaysAgo, "Ahilyanagar", "msamb_apmc"),
        ],
        sourceUpdatedAt: null,
        statusCode: 200,
      }),
    },
  );

  try {
    const result = await aggregateMarketPrices({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Ahmadnagar",
    });
    assert.deepEqual(
      result.records.map((r) => ({ market: r.market, date: r.date })),
      [
        { market: "APMC Rahata", date: today },
        { market: "Karjat (A- Nagar)", date: yesterday },
      ],
    );
  } finally {
    providers.splice(0, providers.length, ...originalProviders);
    globalThis.fetch = originalFetch;
    if (originalSupabaseUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabaseUrl;
    if (originalServiceKey === undefined) delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    else process.env["SUPABASE_SERVICE_ROLE_KEY"] = originalServiceKey;
    clearMarketCaches();
  }
});

test("AGMARKNET paginates all pages beyond 2000 rows and matches all-India state spelling aliases without dropping records", async () => {
  clearMarketCaches();
  const today = istToday();
  const apiDate = today.split("-").reverse().join("/");
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  process.env["AGMARKNET_API_KEY"] = "all-india-pagination-key";

  const seenOffsets = new Set<number>();

  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    const offset = Number(url.searchParams.get("offset") ?? "0");
    const stateKw = url.searchParams.get("filters[state.keyword]") ?? "";

    // Simulate 2,500 rows across 3 pages (0, 1000, 2000) for Uttarakhand queried via "Uttrakhand".
    if (stateKw === "Uttarakhand") {
      seenOffsets.add(offset);
      if (offset === 0) {
        const page0 = Array.from({ length: 1000 }, (_, i) => ({
          arrival_date: apiDate,
          commodity: "Potato",
          district: "Dehradun",
          market: i === 0 ? "Dehradun APMC" : "Dehradun APMC",
          variety: "Local",
          min_price: 1000,
          max_price: 1600,
          modal_price: 1300,
          state: "Uttarakhand",
        }));
        return new Response(JSON.stringify({ records: page0, total: 2002 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (offset === 1000) {
        const page1 = Array.from({ length: 1000 }, () => ({
          arrival_date: apiDate,
          commodity: "Potato",
          district: "Hardwar",
          market: "Haridwar APMC",
          variety: "Local",
          min_price: 1050,
          max_price: 1650,
          modal_price: 1350,
          state: "Uttarakhand",
        }));
        return new Response(JSON.stringify({ records: page1, total: 2002 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (offset === 2000) {
        return new Response(
          JSON.stringify({
            records: [
              {
                arrival_date: apiDate,
                commodity: "Potato",
                district: "Udhamsingh Nagar",
                market: "Haldwani APMC",
                variety: "Local",
                min_price: 1100,
                max_price: 1700,
                modal_price: 1400,
                state: "Uttarakhand",
              },
              {
                arrival_date: apiDate,
                commodity: "Potato",
                district: "Nainital",
                market: "Ramnagar APMC",
                variety: "Local",
                min_price: 1120,
                max_price: 1720,
                modal_price: 1420,
                state: "Uttarakhand",
              },
            ],
            total: 2002,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
    }

    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const dailyProvider = providers.find(({ id }) => id === "agmarknet_daily");
    assert.ok(dailyProvider);

    // User passes legacy spelling "Uttrakhand"; upstream returns "Uttarakhand" across 3 pages.
    const result = await dailyProvider.fetch({
      commodity: "Potato",
      state: "Uttrakhand",
    });
    assert.deepEqual([...seenOffsets].sort((a, b) => a - b), [0, 1000, 2000]);
    assert.deepEqual(result.records.map((r) => r.market).sort(), [
      "Dehradun APMC",
      "Haldwani APMC",
      "Haridwar APMC",
      "Ramnagar APMC",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
    clearMarketCaches();
  }
});

test("Maharashtra full-sweep preserves every APMC and sub-yard and summarizes per-source counts cleanly", async () => {
  clearMarketCaches();
  const today = istToday();
  const apiDate = today.split("-").reverse().join("/");
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  process.env["AGMARKNET_API_KEY"] = "mh-full-sweep-test-key";

  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    // Maharashtra state-wide sweep returns rows across multiple Maharashtra districts & sub-yards
    if (
      url.pathname.includes("35985678-0d79-46b4-9ed6-6f13308a1d24") &&
      url.searchParams.get("filters[State]") === "Maharashtra" &&
      !url.searchParams.get("filters[District]")
    ) {
      const records = [
        { Arrival_Date: apiDate, Commodity: "Onion", District: "Ahilyanagar", Market: "APMC Kopargaon", Variety: "Red", Min_Price: 1200, Max_Price: 2500, Modal_Price: 1900, State: "Maharashtra" },
        { Arrival_Date: apiDate, Commodity: "Onion", District: "Ahmednagar", Market: "Rahuri(Vambori)", Variety: "Red", Min_Price: 1300, Max_Price: 2600, Modal_Price: 2000, State: "Maharashtra" },
        { Arrival_Date: apiDate, Commodity: "Onion", District: "Ahmadnagar", Market: "APMC Shrirampur", Variety: "Red", Min_Price: 1100, Max_Price: 2400, Modal_Price: 1850, State: "Maharashtra" },
        { Arrival_Date: apiDate, Commodity: "Onion", District: "Pune", Market: "Baramati", Variety: "Local", Min_Price: 1400, Max_Price: 2700, Modal_Price: 2100, State: "Maharashtra" },
        { Arrival_Date: apiDate, Commodity: "Onion", District: "Pune", Market: "Pune(Moshi)", Variety: "Local", Min_Price: 1350, Max_Price: 2650, Modal_Price: 2050, State: "Maharashtra" },
      ];
      return new Response(JSON.stringify({ records, total: records.length }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const varietyProvider = providers.find(({ id }) => id === "agmarknet_variety");
    assert.ok(varietyProvider);

    const ahmadnagar = await varietyProvider.fetch({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Ahmadnagar",
    });
    // Captures all 3 spelling variants (Ahilyanagar + Ahmednagar + Ahmadnagar) from the single state sweep
    assert.deepEqual(ahmadnagar.records.map((r) => r.market).sort(), [
      "APMC Kopargaon",
      "APMC Shrirampur",
      "Rahuri(Vambori)",
    ]);

    const pune = await varietyProvider.fetch({
      commodity: "Onion",
      state: "Maharashtra",
      district: "Pune",
    });
    assert.deepEqual(pune.records.map((r) => r.market).sort(), ["Baramati", "Pune(Moshi)"]);

    // Verify client latestPerMarket & source summary keep every distinct sub-yard and group sources accurately
    const pulse = latestPerMarket([
      ...ahmadnagar.records,
      {
        ...ahmadnagar.records[0]!,
        providerId: "msamb_apmc",
        source: "MSAMB · Maharashtra APMC",
        market: "Kopargaon-Shirasgaon Tilwani",
      },
    ]);
    assert.equal(pulse.length, 4);
    assert.deepEqual(summarizeMarketSources(pulse), [
      { label: "MSAMB", count: 1 },
      { label: "AGMARKNET", count: 3 },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
    clearMarketCaches();
  }
});

test("AGMARKNET fans out across co-active multi-commodity names without early-break truncation", async () => {
  clearMarketCaches();
  const today = istToday();
  const apiDate = today.split("-").reverse().join("/");
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["AGMARKNET_API_KEY"];
  process.env["AGMARKNET_API_KEY"] = "multi-crop-fanout-key";

  const requestedVarietyCommodities: string[] = [];
  const requestedDailyCommodities: string[] = [];

  globalThis.fetch = async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    if (url.pathname.includes("35985678-0d79-46b4-9ed6-6f13308a1d24")) {
      const commodity = url.searchParams.get("filters[Commodity]") ?? "";
      requestedVarietyCommodities.push(commodity);
      if (commodity === "Groundnut" && url.searchParams.get("filters[Arrival_Date]") === apiDate) {
        return new Response(
          JSON.stringify({
            records: [
              {
                Arrival_Date: apiDate,
                Commodity: "Groundnut",
                District: "Jalgaon",
                Market: "Jalgaon APMC",
                Variety: "Local",
                Min_Price: 5800,
                Max_Price: 6800,
                Modal_Price: 6300,
                State: "Maharashtra",
              },
            ],
            total: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (
        commodity === "Ground Nut Seed" &&
        url.searchParams.get("filters[Arrival_Date]") === apiDate
      ) {
        return new Response(
          JSON.stringify({
            records: [
              {
                Arrival_Date: apiDate,
                Commodity: "Ground Nut Seed",
                District: "Solapur",
                Market: "Barshi APMC",
                Variety: "Bold",
                Min_Price: 6100,
                Max_Price: 7200,
                Modal_Price: 6700,
                State: "Maharashtra",
              },
            ],
            total: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
    }
    if (url.pathname.includes("9ef84268-d588-465a-a308-a864a43d0070")) {
      const commodity = url.searchParams.get("filters[commodity]") ?? "";
      requestedDailyCommodities.push(commodity);
      if (commodity === "Paddy(Common)") {
        return new Response(
          JSON.stringify({
            records: [
              {
                arrival_date: apiDate,
                commodity: "Paddy(Common)",
                district: "Gondia",
                market: "Gondia APMC",
                variety: "Common",
                min_price: 2100,
                max_price: 2450,
                modal_price: 2300,
                state: "Maharashtra",
              },
            ],
            total: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (commodity === "Rice") {
        return new Response(
          JSON.stringify({
            records: [
              {
                arrival_date: apiDate,
                commodity: "Rice",
                district: "Pune",
                market: "Baramati APMC",
                variety: "Sona",
                min_price: 3400,
                max_price: 4200,
                modal_price: 3800,
                state: "Maharashtra",
              },
            ],
            total: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
    }
    return new Response(JSON.stringify({ records: [], total: 0 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const varietyProvider = providers.find(({ id }) => id === "agmarknet_variety");
    const dailyProvider = providers.find(({ id }) => id === "agmarknet_daily");
    assert.ok(varietyProvider && dailyProvider);

    const groundnut = await varietyProvider.fetch({
      commodity: "Groundnut",
      state: "Maharashtra",
    });
    assert.ok(requestedVarietyCommodities.includes("Groundnut"));
    assert.ok(requestedVarietyCommodities.includes("Ground Nut Seed"));
    assert.deepEqual(groundnut.records.map((r) => r.market).sort(), [
      "Barshi APMC",
      "Jalgaon APMC",
    ]);

    const paddy = await dailyProvider.fetch({
      commodity: "Paddy(Dhan)(Common)",
      state: "Maharashtra",
    });
    assert.equal(requestedDailyCommodities[0], "Paddy(Common)");
    assert.ok(requestedDailyCommodities.includes("Rice"));
    assert.deepEqual(paddy.records.map((r) => r.market).sort(), ["Baramati APMC", "Gondia APMC"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["AGMARKNET_API_KEY"];
    else process.env["AGMARKNET_API_KEY"] = originalApiKey;
    clearMarketCaches();
  }
});
