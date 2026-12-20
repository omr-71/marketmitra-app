/**
 * Freshness rules for mandi price data. Client-safe (no server imports).
 *
 * The whole point of this module is trust: a record is only ever labelled
 * "LIVE" when the official source published today AND the record itself is
 * dated today. Anything older is labelled by its real age, never as current.
 */

export type FreshnessLevel = "today" | "yesterday" | "recent" | "unavailable";

export type Freshness = {
  level: FreshnessLevel;
  label: string;
  /** Whole days between the market record date and today (IST). */
  ageDays: number | null;
};

/** Today's date in Indian Standard Time as yyyy-MM-dd. */
export function istToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

function daysBetween(fromIso: string, toIso: string) {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

/** Only today's and yesterday's official mandi reports are strictly current. */
export const MAX_FRESHNESS_DAYS = 1;

/** Rolling latest-per-market lookback window (days) so closed days / 2-3x weekly crops never vanish. */
export const ROLLING_MARKET_WINDOW_DAYS = 14;

/** Strict live trading window (today + yesterday only — 2+ day old reports are never shown as live). */
export const RECENT_TRADING_WINDOW_DAYS = MAX_FRESHNESS_DAYS;

/** Whole IST days between `dataDate` and today (0 = today, 1 = yesterday, null = invalid). */
export function marketRecordAgeDays(dataDate: string, now: Date = new Date()): number | null {
  return daysBetween(dataDate, istToday(now));
}

/** True for an official report dated strictly today or yesterday in India time. */
export function isCurrentMarketDate(dataDate: string, now: Date = new Date()): boolean {
  const ageDays = daysBetween(dataDate, istToday(now));
  return ageDays !== null && ageDays >= 0 && ageDays <= MAX_FRESHNESS_DAYS;
}

/** True for a verified official report within the rolling lookback window (default 14 days, IST). */
export function isRollingMarketDate(
  dataDate: string,
  now: Date = new Date(),
  maxAgeDays: number = ROLLING_MARKET_WINDOW_DAYS,
): boolean {
  const effectiveMaxAge = Math.max(0, Math.min(maxAgeDays, ROLLING_MARKET_WINDOW_DAYS));
  const ageDays = daysBetween(dataDate, istToday(now));
  return ageDays !== null && ageDays >= 0 && ageDays <= effectiveMaxAge;
}

/** True only for an official report dated strictly today or yesterday in India time. */
export function isRecentTradingDate(
  dataDate: string,
  now: Date = new Date(),
  maxAgeDays: number = MAX_FRESHNESS_DAYS,
): boolean {
  const effectiveMaxAge = Math.max(0, Math.min(maxAgeDays, MAX_FRESHNESS_DAYS));
  const ageDays = daysBetween(dataDate, istToday(now));
  return ageDays !== null && ageDays >= 0 && ageDays <= effectiveMaxAge;
}

export function computeFreshness(input: {
  /** Official reporting date of the record (yyyy-MM-dd). */
  dataDate: string | null | undefined;
  /** When the upstream dataset was last published (ISO), if known. */
  sourceUpdatedAt?: string | null;
  now?: Date;
  /** Optional override (capped at MAX_FRESHNESS_DAYS so 2+ day old data is never labelled current). */
  maxAgeDays?: number;
}): Freshness {
  const today = istToday(input.now);
  if (!input.dataDate) return { level: "unavailable", label: "UNAVAILABLE", ageDays: null };

  const ageDays = daysBetween(input.dataDate, today);
  if (ageDays == null || ageDays < 0)
    return { level: "unavailable", label: "UNAVAILABLE", ageDays: null };

  const allowedMaxAge = Math.max(0, Math.min(input.maxAgeDays ?? MAX_FRESHNESS_DAYS, MAX_FRESHNESS_DAYS));

  if (ageDays === 0) return { level: "today", label: "UPDATED TODAY", ageDays: 0 };
  if (ageDays === 1 && allowedMaxAge >= 1)
    return { level: "yesterday", label: "YESTERDAY'S DATA", ageDays: 1 };
  return { level: "unavailable", label: "UNAVAILABLE", ageDays };
}

export const freshnessTone: Record<FreshnessLevel, string> = {
  today: "bg-primary/10 text-primary ring-primary/20",
  yesterday: "bg-amber-500/12 text-amber-600 ring-amber-500/25 dark:text-amber-400",
  recent: "bg-amber-500/12 text-amber-600 ring-amber-500/25 dark:text-amber-400",
  unavailable: "bg-muted text-muted-foreground ring-border",
};
