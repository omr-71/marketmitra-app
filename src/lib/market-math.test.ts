import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  autoSelectVehicleForLoad,
  calculateMarketNet,
  computeTripCount,
  isNetOrTotalColumnLabel,
  isPlausiblePerQuintalRate,
  normalizeRouteDistanceKm,
} from "./market-math";

test("autoSelectVehicleForLoad scales cleanly across 5q-100q", () => {
  assert.equal(autoSelectVehicleForLoad(5), "pickup");
  assert.equal(autoSelectVehicleForLoad(20), "pickup");
  assert.equal(autoSelectVehicleForLoad(21), "tractor");
  assert.equal(autoSelectVehicleForLoad(50), "tractor");
  assert.equal(autoSelectVehicleForLoad(51), "truck");
  assert.equal(autoSelectVehicleForLoad(95), "truck");
  assert.equal(computeTripCount(95, "truck"), 1);
  assert.equal(computeTripCount(120, "truck"), 2);
});

test("calculateMarketNet returns identical ₹0-delta numbers for rounded vs fractional km", () => {
  const fromCompare = calculateMarketNet({
    modalPrice: 1800,
    quintals: 20,
    distanceKm: normalizeRouteDistanceKm(32.3),
    fuelPricePerLitre: DEFAULT_DIESEL_PRICE_PER_LITRE,
    feePercent: DEFAULT_MARKET_FEE_PERCENT,
  });
  const fromDetail = calculateMarketNet({
    modalPrice: 1800,
    quintals: 20,
    distanceKm: 32.3,
    fuelPricePerLitre: DEFAULT_DIESEL_PRICE_PER_LITRE,
    feePercent: DEFAULT_MARKET_FEE_PERCENT,
  });
  assert.equal(fromCompare.netInHand, fromDetail.netInHand);
  assert.equal(fromCompare.transportCost, fromDetail.transportCost);
  assert.equal(fromCompare.marketFee, 720);
  assert.equal(fromCompare.grossValue, 36000);
  assert.equal(fromCompare.netInHand, 36000 - 720 - fromCompare.transportCost);
});

test("calculateMarketNet scales transport cost realistically from 20q -> 95q", () => {
  const load20 = calculateMarketNet({
    modalPrice: 1675,
    quintals: 20,
    distanceKm: 85,
    fuelPricePerLitre: DEFAULT_DIESEL_PRICE_PER_LITRE,
  });
  const load95 = calculateMarketNet({
    modalPrice: 1675,
    quintals: 95,
    distanceKm: 85,
    fuelPricePerLitre: DEFAULT_DIESEL_PRICE_PER_LITRE,
  });
  assert.equal(load20.vehicleId, "pickup");
  assert.equal(load95.vehicleId, "truck");
  assert.ok(load95.transportCost > load20.transportCost);
  assert.equal(load20.marketFee, Math.round(1675 * 20 * 0.02));
  assert.equal(load95.marketFee, Math.round(1675 * 95 * 0.02));
  assert.equal(load20.netInHand, load20.grossValue - load20.marketFee - load20.transportCost);
  assert.equal(load95.netInHand, load95.grossValue - load95.marketFee - load95.transportCost);
});

test("card parser sanity guards reject net load payouts as per-quintal unit prices", () => {
  assert.equal(isNetOrTotalColumnLabel("Net (20 q)"), true);
  assert.equal(isNetOrTotalColumnLabel("Total Payout"), true);
  assert.equal(isNetOrTotalColumnLabel("Net in Hand"), true);
  assert.equal(isNetOrTotalColumnLabel("Modal (₹/quintal)"), false);
  assert.equal(isNetOrTotalColumnLabel("Rate"), false);

  assert.equal(isPlausiblePerQuintalRate(32389), false);
  assert.equal(isPlausiblePerQuintalRate(32389, 1675), false);
  assert.equal(isPlausiblePerQuintalRate(1675, 1675), true);
  assert.equal(isPlausiblePerQuintalRate(2400), true);
});
