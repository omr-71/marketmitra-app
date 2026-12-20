import { useEffect, useState } from "react";
import type { Lang } from "./crops";

export const IST_TIME_ZONE = "Asia/Kolkata";

const WEEKDAYS_BY_LANG: Record<Lang, readonly string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  mr: ["रवि", "सोम", "मंगळ", "बुध", "गुरु", "शुक्र", "शनि"],
  hi: ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"],
};

const SHORT_MONTHS_BY_LANG: Record<Lang, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  mr: ["जाने", "फेब्रु", "मार्च", "एप्रि", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुल", "अग", "सितं", "अक्टू", "नवं", "दिसं"],
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getIstParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIME_ZONE,
    weekday: "short",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour24 = Number(get("hour")) % 24;
  return {
    weekdayIdx: WEEKDAY_INDEX[get("weekday")] ?? 0,
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour24,
    minute: Number(get("minute")),
  };
}

function localizedDayPeriod(hour24: number, lang: Lang): string {
  if (lang === "mr") {
    if (hour24 < 4) return "रा.";
    if (hour24 < 12) return "स.";
    if (hour24 < 16) return "दु.";
    if (hour24 < 20) return "सायं.";
    return "रा.";
  }
  if (lang === "hi") {
    if (hour24 < 4) return "रात";
    if (hour24 < 12) return "सुबह";
    if (hour24 < 16) return "दोप.";
    if (hour24 < 20) return "शाम";
    return "रात";
  }
  return hour24 < 12 ? "am" : "pm";
}

export const inr = (n: number | null | undefined) => {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return "₹" + Math.round(Number(n)).toLocaleString("en-IN", { maximumFractionDigits: 0 });
};

/** dd MMM yyyy, hh:mm am/pm in IST (Western digits, localized month & period) */
export function formatIstDateTime(value: string | number | Date, lang: Lang = "en") {
  const date = istDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (lang === "en") {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIME_ZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  }
  const p = getIstParts(date);
  const month = SHORT_MONTHS_BY_LANG[lang][p.month - 1] ?? "";
  return `${String(p.day).padStart(2, "0")} ${month} ${p.year}, ${formatIstTime(date, lang)}`;
}

/** dd MMM yyyy in IST */
export function formatIstDate(value: string | number | Date, lang: Lang = "en") {
  const date = istDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (lang === "en") {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIME_ZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
  }
  const p = getIstParts(date);
  const month = SHORT_MONTHS_BY_LANG[lang][p.month - 1] ?? "";
  return `${String(p.day).padStart(2, "0")} ${month} ${p.year}`;
}

/**
 * Open-Meteo returns local (IST) wall-clock strings without an offset, e.g.
 * "2026-08-05T06:11". Anchor those to IST so they don't get read as UTC.
 */
export function istDate(value: string | number | Date) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
    return new Date(`${value}+05:30`);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00+05:30`);
  }
  return new Date(value);
}

/** hh:mm am/pm in IST (localized period prefix for Marathi/Hindi, Western digits) */
export function formatIstTime(value: string | number | Date, lang: Lang = "en") {
  const date = istDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (lang === "en") {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  }
  const p = getIstParts(date);
  const hour12 = p.hour24 % 12 || 12;
  const period = localizedDayPeriod(p.hour24, lang);
  return `${period} ${String(hour12).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** Compact hour label for hourly weather cards (e.g. "2 pm", "दु. 2", "दोप. 2") */
export function formatIstHour(value: string | number | Date, lang: Lang = "en") {
  const date = istDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (lang === "en") {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIME_ZONE,
      hour: "numeric",
      hour12: true,
    }).format(date);
  }
  const p = getIstParts(date);
  const hour12 = p.hour24 % 12 || 12;
  return `${localizedDayPeriod(p.hour24, lang)} ${hour12}`;
}

export function formatIstWeekday(value: string | number | Date, lang: Lang = "en") {
  const date = istDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  const p = getIstParts(date);
  return WEEKDAYS_BY_LANG[lang][p.weekdayIdx] ?? "—";
}

const NICE_PRICE_Y_STEPS = [50, 100, 200, 250, 500, 1000, 1500, 2000, 2500, 5000, 10000] as const;

/**
 * Computes human-friendly rounded Y-axis bounds and 3 evenly spaced ticks
 * (e.g., ₹1,500 / ₹2,500 / ₹3,500 instead of awkward ₹1,650 / ₹2,575 / ₹3,500)
 * with comfortable headroom above and below the data range.
 */
export function computeNicePriceYAxis(
  low: number,
  high: number,
): { yMin: number; yMid: number; yMax: number; ticks: [number, number, number] } {
  const safeLow = Number.isFinite(low) && low > 0 ? Math.round(low) : 0;
  const safeHigh = Number.isFinite(high) && high > safeLow ? Math.round(high) : safeLow;
  const rawSpan = Math.max(safeHigh - safeLow, 100);
  const pad = Math.max(50, Math.round(rawSpan * 0.14));
  const targetMin = Math.max(0, safeLow - pad);
  const targetMax = safeHigh + pad;

  for (const step of NICE_PRICE_Y_STEPS) {
    const alignedMin = Math.max(0, Math.floor(targetMin / step) * step);
    if (alignedMin + step * 2 >= targetMax) {
      const yMin = alignedMin;
      const yMid = yMin + step;
      const yMax = yMin + step * 2;
      return { yMin, yMid, yMax, ticks: [yMin, yMid, yMax] };
    }

    const anchorStep = step >= 1000 ? 500 : step >= 200 ? 100 : 50;
    if (anchorStep < step && step % anchorStep === 0) {
      const anchorAlignedMin = Math.max(0, Math.floor(targetMin / anchorStep) * anchorStep);
      if (anchorAlignedMin + step * 2 >= targetMax) {
        const yMin = anchorAlignedMin;
        const yMid = yMin + step;
        const yMax = yMin + step * 2;
        return { yMin, yMid, yMax, ticks: [yMin, yMid, yMax] };
      }
    }
  }

  const fallbackStep = Math.ceil((targetMax - targetMin) / 2 / 1000) * 1000 || 1000;
  const yMin = Math.max(0, Math.floor(targetMin / fallbackStep) * fallbackStep);
  const yMid = yMin + fallbackStep;
  const yMax = yMin + fallbackStep * 2;
  return { yMin, yMid, yMax, ticks: [yMin, yMid, yMax] };
}

/** dd MMM yyyy, weekday + live clock in IST, refreshed every second */
export function useIstNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return {
    date: now,
    dateLabel: new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIME_ZONE,
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(now),
    timeLabel: new Intl.DateTimeFormat("en-IN", {
      timeZone: IST_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(now),
  };
}
