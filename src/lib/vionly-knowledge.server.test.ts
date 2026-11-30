import assert from "node:assert/strict";
import test from "node:test";
import { crawlViOnlyWebsite } from "./vionly-knowledge-crawler.server.ts";
import {
  queryCompanyKnowledge,
  resetCompanyKnowledgeCacheForTests,
  syncCompanyKnowledge,
} from "./vionly-knowledge.server.ts";

function createMockSiteFetcher(options: { includeThirdProduct?: boolean; failAll?: boolean } = {}) {
  let fetchCount = 0;
  const thirdProductSnippet = options.includeThirdProduct
    ? `,{slug:\`verveai\`,name:\`VerveAI\`,category:\`AI Workflow Assistant\`,roleLabel:\`Product 03\`,shortDescription:\`VerveAI streamlines document understanding for small teams.\`,externalUrl:\`https://verveai.web.app\`,displayUrl:\`verveai.web.app\`,internalPath:\`/products/verveai\`,audience:\`Small teams\`,focusAreas:[\`Document summarization\`,\`Workflow automation\`]}`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head>
  <title>viONLY AI — Intelligence that moves ideas forward</title>
  <meta name="description" content="viONLY AI builds intelligent software products." />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "viONLY AI",
    "description": "An AI technology company building AI-powered products and intelligent software solutions.",
    "slogan": "Intelligence that moves ideas forward."
  }
  </script>
  <script type="module" src="/assets/index-test.js"></script>
</head>
<body><div id="root"></div><a href="https://unrelated-external-site.example/page">External</a></body>
</html>`;

  const bundleJs = `
    var K={companyName:\`viONLY AI\`,tagline:\`Intelligence that moves ideas forward.\`,heroSupportingText:\`We build intelligent products.\`,marketMitraUrl:\`https://www.marketmitra.app\`,ceePlayUrl:\`https://ceeplay.ai.web.app\`};
    var od=[
      {slug:\`marketmitra\`,name:\`MarketMitra\`,category:\`Agriculture Intelligence Platform\`,roleLabel:\`Flagship Product 01\`,shortDescription:\`MarketMitra helps farmers with mandi prices and crop guidance.\`,externalUrl:K.marketMitraUrl,displayUrl:\`marketmitra.app\`,internalPath:\`/products/marketmitra\`,audience:\`Farmers\`,focusAreas:[\`APMC mandi prices\`,\`Crop advisory\`]},
      {slug:\`ceeplay\`,name:\`CeePlay\`,category:\`Interactive AI Programming & C Learning Platform\`,roleLabel:\`Flagship Product 02\`,shortDescription:\`CeePlay makes learning C visual with 3D memory visualizations and an AI Tutor.\`,externalUrl:K.ceePlayUrl,displayUrl:\`ceeplay.ai.web.app\`,internalPath:\`/products/ceeplay\`,audience:\`Students and developers\`,focusAreas:[\`3D memory visualization\`,\`Plain-English debugger & AI Tutor\`]}${thirdProductSnippet}
    ];
    var routes={
      home:{id:\`home\`,path:\`/\`,title:\`viONLY AI\`,description:\`Home\`},
      products:{id:\`products\`,path:\`/products\`,title:\`Products — viONLY AI\`,description:\`Products\`},
      about:{id:\`about\`,path:\`/about\`,title:\`About — viONLY AI\`,description:\`About\`}
    };
    var mission=\`Our mission is to build AI-powered software products that make critical information more accessible.\`;
    var vision=\`We envision technology that earns trust through clarity and restraint.\`;
  `;

  const requestedUrls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    requestedUrls.push(url);
    fetchCount++;

    if (options.failAll) {
      throw new Error("Simulated network outage");
    }
    if (url.endsWith("/assets/index-test.js")) {
      return new Response(bundleJs, {
        status: 200,
        headers: { "content-type": "application/javascript" },
      });
    }
    return new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  };

  return { fetcher, getFetchCount: () => fetchCount, requestedUrls };
}

test("crawls SPA site, enforces same-origin boundary, and extracts all products", async () => {
  const { fetcher, requestedUrls } = createMockSiteFetcher();
  const result = await crawlViOnlyWebsite({ fetcher });
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.snapshot.company.name, "viONLY AI");
  assert.equal(result.snapshot.company.officialWebsite, "https://vionly-ai.web.app");
  assert.equal(result.snapshot.company.founder, "Om Labhade");
  assert.equal(result.snapshot.products.length, 2);
  assert.deepEqual(
    result.snapshot.products.map((p) => p.name),
    ["MarketMitra", "CeePlay"],
  );
  // Must never crawl unrelated external links
  assert.equal(
    requestedUrls.some((u) => u.includes("unrelated-external-site.example")),
    false,
  );
});

test("caches synchronized knowledge without re-crawling on every query and detects new products on sync", async () => {
  resetCompanyKnowledgeCacheForTests();
  const mock1 = createMockSiteFetcher({ includeThirdProduct: false });

  const first = await queryCompanyKnowledge(
    { topic: "products" },
    { fetcher: mock1.fetcher, skipDatabase: true },
  );
  assert.equal(first.verified, true);
  if (!first.verified) return;
  assert.equal(first.totalPublishedProducts, 2);
  const countAfterFirst = mock1.getFetchCount();

  // Second query within TTL should hit cache (0 additional fetches)
  const second = await queryCompanyKnowledge(
    { topic: "overview" },
    { fetcher: mock1.fetcher, skipDatabase: true },
  );
  assert.equal(second.verified, true);
  assert.equal(mock1.getFetchCount(), countAfterFirst);

  // Syncing unchanged site reports changed: false (no duplicate content)
  const unchangedSync = await syncCompanyKnowledge({
    fetcher: mock1.fetcher,
    skipDatabase: true,
  });
  assert.equal(unchangedSync.ok, true);
  assert.equal(unchangedSync.changed, false);
  assert.deepEqual(unchangedSync.addedProducts, []);

  // Simulating a newly published product on the official website
  const mock2 = createMockSiteFetcher({ includeThirdProduct: true });
  const updatedSync = await syncCompanyKnowledge({
    fetcher: mock2.fetcher,
    skipDatabase: true,
  });
  assert.equal(updatedSync.ok, true);
  assert.equal(updatedSync.changed, true);
  assert.deepEqual(updatedSync.addedProducts, ["VerveAI"]);
  assert.equal(updatedSync.productsCount, 3);
});

test("handles website unavailability gracefully both on cold start and with cached snapshot", async () => {
  resetCompanyKnowledgeCacheForTests();
  const failing = createMockSiteFetcher({ failAll: true });

  // 1. Cold start + site unavailable -> explicit unavailable status, never invents products
  const coldUnavailable = await queryCompanyKnowledge(
    { topic: "products" },
    { fetcher: failing.fetcher, skipDatabase: true },
  );
  assert.equal(coldUnavailable.verified, false);
  assert.equal("status" in coldUnavailable && coldUnavailable.status, "unavailable");

  // 2. Populate cache, then simulate website outage on forceRefresh -> graceful cached fallback with warning
  const healthy = createMockSiteFetcher();
  const populated = await syncCompanyKnowledge({ fetcher: healthy.fetcher, skipDatabase: true });
  assert.equal(populated.ok, true);

  const degraded = await queryCompanyKnowledge(
    { topic: "products", forceRefresh: true },
    { fetcher: failing.fetcher, skipDatabase: true },
  );
  assert.equal(degraded.verified, true);
  if (!degraded.verified) return;
  assert.equal(degraded.verifiedLive, false);
  assert.equal(degraded.usingCachedSnapshot, true);
  assert.ok(degraded.warning && degraded.warning.length > 0);
});

test("live crawl of https://vionly-ai.web.app discovers complete published ecosystem", async () => {
  resetCompanyKnowledgeCacheForTests();
  const live = await queryCompanyKnowledge(
    { topic: "products", forceRefresh: true },
    { skipDatabase: true },
  );
  assert.equal(live.verified, true);
  if (!live.verified || !("company" in live) || !live.company || !live.products) return;
  assert.equal(live.officialWebsite, "https://vionly-ai.web.app");
  assert.ok((live.totalPublishedProducts ?? 0) >= 2, "Expected at least MarketMitra and CeePlay");
  const names = live.products.map((p) => p.name);
  assert.ok(names.includes("MarketMitra"));
  assert.ok(names.includes("CeePlay"));
  assert.ok(live.company.mission && live.company.mission.length > 20);
  assert.ok(live.company.technologyLayers.length >= 4);
});
