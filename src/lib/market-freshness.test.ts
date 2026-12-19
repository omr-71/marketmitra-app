import assert from "node:assert/strict";
import test from "node:test";

import {
  computeFreshness,
  isCurrentMarketDate,
  isRecentTradingDate,
  RECENT_TRADING_WINDOW_DAYS,
} from "./market-freshness";

const now = new Date("2026-10-25T10:00:00+05:30");

test("accepts today and yesterday as recent market reports", () => {
  assert.equal(RECENT_TRADING_WINDOW_DAYS, 1);
  assert.equal(isCurrentMarketDate("2026-10-25", now), true);
  assert.equal(isCurrentMarketDate("2026-10-24", now), true);
  assert.equal(isRecentTradingDate("2026-10-25", now), true);
  assert.equal(isRecentTradingDate("2026-10-24", now), true);
  assert.equal(computeFreshness({ dataDate: "2026-10-25", now }).level, "today");
  assert.equal(computeFreshness({ dataDate: "2026-10-24", now }).level, "yesterday");
});

test("rejects stale (2+ day old) and future market dates even with custom maxAgeDays", () => {
  assert.equal(isCurrentMarketDate("2026-10-23", now), false);
  assert.equal(isCurrentMarketDate("2026-10-26", now), false);
  assert.equal(isRecentTradingDate("2026-10-23", now, 3), false);
  assert.equal(isRecentTradingDate("2026-10-22", now, 3), false);
  assert.equal(computeFreshness({ dataDate: "2026-10-23", now }).level, "unavailable");
  assert.equal(computeFreshness({ dataDate: "2026-10-23", now, maxAgeDays: 3 }).level, "unavailable");
});
