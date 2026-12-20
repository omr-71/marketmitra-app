import assert from "node:assert/strict";
import test from "node:test";

import { crops } from "./crops.ts";
import {
  agmarknetCommodityPlan,
  marketCommodityMatches,
  marketCommodityVariants,
  normalizeMarketCommodity,
} from "./market-commodity.ts";

test("every catalog crop has a stable commodity mapping", () => {
  assert.equal(crops.length, 18);
  for (const crop of crops) {
    assert.ok(marketCommodityVariants(crop.commodity).includes(crop.commodity), crop.id);
    const plan = agmarknetCommodityPlan(crop.commodity);
    assert.ok(plan.active.length >= 1, `${crop.id} should have at least one active AGMARKNET name`);
  }
});

test("maps source spellings to the selected catalog commodity", () => {
  const cases = [
    ["Soyabean", "Soybean"],
    ["Paddy(Dhan)(Common)", "Dhan"],
    ["Paddy(Dhan)(Common)", "Paddy(Common)"],
    ["Paddy(Dhan)(Common)", "Paddy(Fine/Superfine/Grade A)"],
    ["Paddy(Dhan)(Common)", "Paddy(Basmati)"],
    ["Paddy(Dhan)(Common)", "Rice"],
    ["Bajra(Pearl Millet/Cumbu)", "Pearl Millet"],
    ["Jowar(Sorghum)", "Sorghum"],
    ["Arhar (Tur/Red Gram)(Whole)", "Tur"],
    ["Arhar (Tur/Red Gram)(Whole)", "Red gram/Arhar/Tur(whole)"],
    ["Bengal Gram(Gram)(Whole)", "Chana"],
    ["Groundnut", "Ground Nut Seed"],
    ["Groundnut", "Groundnut pods(raw)"],
    ["Groundnut", "Groundnut pods (raw)"],
    ["Groundnut", "Groundnut(Split)"],
    ["Groundnut", "Groundnut (Split)"],
    ["Bengal Gram(Gram)(Whole)", "Gram Raw(Chholia)"],
    ["Bengal Gram(Gram)(Whole)", "Kabuli Chana(Chickpeas-White)"],
    ["Arhar (Tur/Red Gram)(Whole)", "Arhar Dal(Tur Dal)"],
    ["Banana", "Banana - Green"],
    ["Green Chilli", "Chilli Green"],
    ["Green Chilli", "Chilli Red"],
    ["Green Chilli", "Chillies"],
    ["Turmeric", "Turmeric(raw)"],
    ["Turmeric", "Turmeric (raw)"],
  ] as const;

  for (const [selected, reported] of cases) {
    assert.equal(marketCommodityMatches(selected, reported), true);
    assert.equal(normalizeMarketCommodity(reported, selected), reported);
  }
});

test("prioritizes live AGMARKNET spellings and co-active names per crop", () => {
  assert.deepEqual(agmarknetCommodityPlan("Arhar (Tur/Red Gram)(Whole)"), {
    active: ["Arhar (Tur/Red Gram)(Whole)", "Red gram/Arhar/Tur(whole)"],
    fallback: ["Arhar Dal(Tur Dal)", "Red Gram", "Tur(Arhar)"],
  });
  assert.deepEqual(agmarknetCommodityPlan("Paddy(Dhan)(Common)"), {
    active: [
      "Paddy(Dhan)(Common)",
      "Paddy(Common)",
      "Paddy(Dhan)(Basmati)",
      "Paddy(Fine/Superfine/Grade A)",
      "Paddy(Basmati)",
      "Rice",
    ],
    fallback: ["Paddy(Dhan)", "Paddy (Dhan)(Common)", "Paddy (Dhan)(Basmati)"],
  });
  assert.deepEqual(agmarknetCommodityPlan("Groundnut"), {
    active: ["Groundnut", "Ground Nut Seed", "Groundnut pods (raw)", "Groundnut (Split)"],
    fallback: ["Groundnut pods(raw)", "Groundnut(Split)"],
  });
});

test("does not normalize a different crop as the selected commodity", () => {
  assert.equal(marketCommodityMatches("Onion", "Tomato"), false);
  assert.equal(normalizeMarketCommodity("Onion", "Tomato"), null);
});

test("unknown commodities retain exact-match behavior", () => {
  assert.deepEqual(marketCommodityVariants("Unlisted Crop"), ["Unlisted Crop"]);
  assert.equal(marketCommodityMatches("Unlisted Crop", "unlisted-crop"), true);
  assert.equal(marketCommodityMatches("Unlisted Crop", "Another Crop"), false);
});
