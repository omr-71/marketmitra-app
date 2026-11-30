import assert from "node:assert/strict";
import test from "node:test";
import { VIONLY_AI_URL } from "./seo.ts";
import {
  VIONLY_AI_IDENTITY,
  buildViOnlyBrandIdentityPrompt,
  isBrandAttributionQuery,
  selectBrandResponseStyle,
} from "./vionly-brand-identity.ts";

test("uses the official https://vionly-ai.web.app URL everywhere", () => {
  assert.equal(VIONLY_AI_URL, "https://vionly-ai.web.app");
  assert.equal(VIONLY_AI_IDENTITY.website, "https://vionly-ai.web.app");
});

test("recognizes English, Marathi, and Hindi brand & ecosystem questions", () => {
  const queries = [
    "What is viONLY AI?",
    "Who developed MarketMitra?",
    "What products are available under viONLY AI?",
    "Tell me everything about the company.",
    "Explain all the products developed by viONLY AI.",
    "What is the purpose of each product?",
    "Tell me about the company's founder.",
    "What technologies does viONLY AI use?",
    "Give me a detailed company introduction.",
    "What is the official website of viONLY AI?",
    "Tell me about CeePlay",
    "Compare the company's products.",
    "Is this powered by viONLY AI?",
    "MarketMitra कोणी बनवले?",
    "या अ‍ॅपमागे कोणती कंपनी आहे?",
    "MarketMitra किसने बनाया है?",
    "viONLY AI क्या है?",
  ];

  for (const query of queries) {
    assert.equal(isBrandAttributionQuery(query), true, `Expected match for: ${query}`);
  }
});

test("does not falsely flag unrelated farming queries as company queries", () => {
  const farmingQueries = [
    "What is today's onion price in Lasalgaon?",
    "Should I spray fungicide tomorrow morning?",
    "My tomato leaves have yellow spots",
    "आजचा कांदा भाव काय आहे?",
    "पीएम किसान योजना की जानकारी दें",
  ];

  for (const query of farmingQueries) {
    assert.equal(isBrandAttributionQuery(query), false, `Did not expect match for: ${query}`);
  }
});

test("selects varied response styles based on question intent and prior turns", () => {
  assert.equal(
    selectBrandResponseStyle("Compare the company's products."),
    "product_comparison",
  );
  assert.equal(
    selectBrandResponseStyle("What products are available under viONLY AI?"),
    "product_ecosystem",
  );
  assert.equal(
    selectBrandResponseStyle("What is the vision and mission of viONLY AI?"),
    "vision_and_mission",
  );
  assert.equal(
    selectBrandResponseStyle("What technologies does viONLY AI use?"),
    "technical_developer",
  );
  assert.equal(selectBrandResponseStyle("What is viONLY AI?", 0), "detailed_corporate");
  assert.equal(selectBrandResponseStyle("What is viONLY AI?", 1), "premium_brand");
  assert.equal(selectBrandResponseStyle("Who owns this product?", 0), "product_development");
  assert.equal(
    selectBrandResponseStyle("What is the official website of viONLY AI?"),
    "short_professional",
  );
});

test("system prompt includes official viONLY AI profile, tool guidance, founder, and factual guardrails", () => {
  const prompt = buildViOnlyBrandIdentityPrompt({
    latestUserText: "What products has viONLY AI developed?",
    priorBrandTurns: 1,
  });

  assert.match(prompt, /viONLY AI/);
  assert.match(prompt, /https:\/\/vionly-ai\.web\.app/);
  assert.match(prompt, /Intelligence that moves ideas forward\./);
  assert.match(prompt, /Om Labhade/);
  assert.match(prompt, /get_vionly_company_knowledge/);
  assert.match(prompt, /NEVER attribute the development or ownership/);
  assert.match(prompt, /No legal registration or incorporation status/);
  assert.match(prompt, /CURRENT TURN GUIDANCE \(ACTIVE\)/);
  assert.match(prompt, /noticeably fresh opening/);
  assert.equal(VIONLY_AI_IDENTITY.founder, "Om Labhade");
});
