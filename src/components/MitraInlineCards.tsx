import type { UIMessage } from "ai";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  CloudRain,
  Compass,
  Droplets,
  ExternalLink,
  Globe2,
  Loader2,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sprout,
  Wind,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import type { Lang } from "@/lib/crops";
import { writeStoredFarmMemory } from "@/lib/farm-memory";
import { recordQuotedMarket } from "@/lib/mitra-memory";
import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  autoSelectVehicleForLoad,
  calculateMarketNet,
  computeTripCount,
} from "@/lib/market-math";
import { useReducedMotion } from "@/lib/motion";
import type { WebResearchResponse } from "@/lib/mitra-research.server";
import type {
  MitraMarketResult,
  MitraMarketRow,
  MitraSpraySlot,
  MitraTrend7d,
  MitraWeatherResult,
} from "@/lib/mitra-tools.server";
import { getTransportVehicle } from "@/lib/transport";

type OkMarketData = Extract<MitraMarketResult, { ok: true }>;
type OkWeatherData = Extract<MitraWeatherResult, { ok: true }>;
type OkWebData = Extract<WebResearchResponse, { ok: true }>;

export type PriceAlertDraft = {
  crop: string;
  market: string;
  targetPerQuintal: number;
};

export type FarmMemoryToolUpdate = {
  crop: string | null;
  district: string | null;
  quintals: number | null;
  acres: number | null;
};

export type ExtractedToolArtifacts = {
  market: OkMarketData | null;
  weather: OkWeatherData | null;
  web: OkWebData | null;
  alertDraft: PriceAlertDraft | null;
  farmMemoryUpdate: FarmMemoryToolUpdate | null;
};

const PRICE_ALERTS_STORAGE_KEY = "mm-mitra-price-alerts:v1";

function isOkMarketOutput(val: unknown): val is OkMarketData {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return (
    obj["ok"] === true &&
    Array.isArray(obj["rows"]) &&
    obj["rows"].length > 0 &&
    Boolean(obj["summary"])
  );
}

function isOkWeatherOutput(val: unknown): val is OkWeatherData {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return obj["ok"] === true && Array.isArray(obj["sprayTimeline"]);
}

function isOkWebOutput(val: unknown): val is OkWebData {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return obj["ok"] === true && Array.isArray(obj["results"]) && obj["results"].length > 0;
}

export function extractToolArtifacts(parts: UIMessage["parts"]): ExtractedToolArtifacts {
  let market: OkMarketData | null = null;
  let weather: OkWeatherData | null = null;
  let web: OkWebData | null = null;
  let alertDraft: PriceAlertDraft | null = null;
  let farmMemoryUpdate: FarmMemoryToolUpdate | null = null;

  for (const rawPart of parts) {
    const part = rawPart as Record<string, unknown> | undefined;
    if (!part || typeof part["type"] !== "string") continue;
    if (part["state"] !== "output-available") continue;

    if (part["type"] === "tool-get_mandi_prices" && isOkMarketOutput(part["output"])) {
      market = part["output"];
    } else if (part["type"] === "tool-get_weather" && isOkWeatherOutput(part["output"])) {
      weather = part["output"];
    } else if (part["type"] === "tool-research_web" && isOkWebOutput(part["output"])) {
      const next = part["output"];
      if (!web) {
        web = next;
      } else {
        // Merge multiple research_web calls in one turn (deduped by normalized URL)
        const seen = new Set(
          web.results.map((r) => r.url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase()),
        );
        const merged: OkWebData["results"] = [...web.results];
        for (const item of next.results) {
          const key = item.url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(item);
          if (merged.length >= 5) break;
        }
        web = { ...next, results: merged };
      }
    } else if (part["type"] === "tool-create_price_alert") {
      const out = part["output"] as { ok?: boolean; alert?: PriceAlertDraft } | undefined;
      if (out?.ok && out.alert) alertDraft = out.alert;
    } else if (part["type"] === "tool-save_farm_memory") {
      const out = part["output"] as { ok?: boolean; saved?: FarmMemoryToolUpdate } | undefined;
      if (out?.ok && out.saved) farmMemoryUpdate = out.saved;
    }
  }

  return { market, weather, web, alertDraft, farmMemoryUpdate };
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function formatApmcDisplayDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const trimmed = isoDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return isoDate;
  try {
    const istNow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(),
    );
    if (trimmed === istNow) return "Today";
    const todayMs = Date.parse(`${istNow}T00:00:00Z`);
    const dateMs = Date.parse(`${trimmed}T00:00:00Z`);
    if (Number.isFinite(todayMs) && Number.isFinite(dateMs)) {
      const diffDays = Math.round((todayMs - dateMs) / 86_400_000);
      if (diffDays === 1) return "Yesterday";
      return new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(dateMs));
    }
  } catch {
    // Fall through to raw date
  }
  return trimmed;
}

function parseAssistantRecommendation(assistantText: string): "SELL" | "WATCH" | "HOLD" | null {
  if (!assistantText) return null;
  const cleaned = assistantText.replace(/[*_`]/g, "");
  const explicitLine =
    /(?:recommendation|verdict|decision|advice|निर्णय|सल्ला|सलाह)\s*[:\-–]\s*([^\n.]{1,60})/i.exec(
      cleaned,
    )?.[1];
  const candidate = explicitLine ?? cleaned.slice(0, 220);

  if (
    /\b(?:sell\s+(?:today|now|immediately)|go\s+ahead\s+and\s+sell|recommended\s+to\s+sell)\b|आज\s*(?:विक्री|विका|बेचें|बेच\s*दें)/i.test(
      candidate,
    )
  ) {
    return "SELL";
  }
  if (
    /\b(?:hold|wait\s+(?:for|a\s+few|2|3|today)|store\s+for\s+now|delay\s+selling)\b|थांबा|रुकें|रोककर\s*रखें/i.test(
      candidate,
    )
  ) {
    return "HOLD";
  }
  if (
    /\b(?:watch|split\s+(?:lot|sales?)|sell\s+half|partial\s+sell|caution)\b|वाट\s*पहा|निगरानी|आधा\s*बेचें/i.test(
      candidate,
    )
  ) {
    return "WATCH";
  }
  return null;
}

function formatPerKg(modalPerQuintal: number): string {
  const val = Math.round((modalPerQuintal / 100) * 10) / 10;
  return `₹${Number.isInteger(val) ? val.toString() : val.toFixed(1)}/kg`;
}

function isCrateCrop(commodity: string): boolean {
  return /tomato|capsicum|brinjal|cauliflower|cabbage|grape|pomegranate|okra|bhindi|chilli|cucumber/i.test(
    commodity,
  );
}

function normalizeMarketKey(name: string): string {
  return name
    .replace(/^apmc\s+/i, "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/[^a-z0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function parseRequestedQuintals(userPrompt: string, fallbackQuintals = 20): number {
  const m = /\b(\d{1,3})\s*(?:q|qtl|quintal|quintals|क्विंटल)\b/i.exec(userPrompt);
  if (!m?.[1]) return Math.min(100, Math.max(5, Math.round(fallbackQuintals / 5) * 5));
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return fallbackQuintals;
  return Math.min(100, Math.max(5, Math.round(n / 5) * 5));
}

function isSellHoldQuestion(userPrompt: string): boolean {
  return /\b(sell|hold|wait|store|today or hold|sell now|hold or sell)\b|विकू|थांबू|बेचूं|रोकूं|बेचना|रुकना/i.test(
    userPrompt,
  );
}

/**
 * Tiny crisp SVG 7-day sparkline rendered strictly when >= 3 real dated DB records exist.
 */
function Trend7dSparkline({ trend, lang }: { trend: MitraTrend7d; lang: Lang }) {
  const pts = trend.points;
  if (pts.length < 3) return null;

  const minV = Math.min(...pts.map((p) => p.modal));
  const maxV = Math.max(...pts.map((p) => p.modal));
  const span = Math.max(1, maxV - minV);
  const w = 72;
  const h = 22;
  const poly = pts
    .map((p, idx) => {
      const x = Math.round((idx / (pts.length - 1)) * (w - 4) + 2);
      const y = Math.round(h - 3 - ((p.modal - minV) / span) * (h - 6));
      return `${x},${y}`;
    })
    .join(" ");

  const strokeClass =
    trend.direction === "up"
      ? "text-emerald-600 dark:text-emerald-400"
      : trend.direction === "down"
        ? "text-amber-600 dark:text-amber-400"
        : "text-zinc-500 dark:text-zinc-400";

  const deltaText =
    trend.direction === "up"
      ? `↑ +${formatInr(Math.abs(trend.deltaFromAvg))} vs 7d`
      : trend.direction === "down"
        ? `↓ -${formatInr(Math.abs(trend.deltaFromAvg))} vs 7d`
        : lang === "mr"
          ? "स्थिर (7 दिवस)"
          : lang === "hi"
            ? "स्थिर (7 दिन)"
            : "Steady vs 7d";

  return (
    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-black/[0.015] px-3 py-1.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
      <div className="min-w-0">
        <p className="truncate text-[11px] font-medium text-[#374151] dark:text-[#D1D5DB]">
          {trend.market} · 7d trend
        </p>
        <p className={`text-[11px] font-semibold tabular-nums ${strokeClass}`}>{deltaText}</p>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className={`h-5 w-[72px] shrink-0 ${strokeClass}`} fill="none">
        <polyline
          points={poly}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/**
 * 1. Sell vs. Hold Decision Meter Card
 */
function MitraDecisionMeterCard({
  market,
  weather,
  assistantText,
  lang,
}: {
  market: OkMarketData;
  weather: OkWeatherData | null;
  assistantText: string;
  lang: Lang;
}) {
  const { verdict, markerPct, bullets } = useMemo(() => {
    const {
      avgModal,
      minModal,
      maxModal,
      topModal,
      topMarket,
      totalMarkets,
      bestNet20qMarket,
      hasOutlier,
      hasModalFallback,
    } = market.summary;
    const spread = Math.max(0, maxModal - minModal);
    const spreadPct = avgModal > 0 ? Math.round((spread / avgModal) * 100) : 0;
    const topAboveAvgPct = avgModal > 0 ? Math.round(((topModal - avgModal) / avgModal) * 100) : 0;
    const rainRisk = weather?.rainRisk24h ?? "low";

    let score = 50;
    if (totalMarkets >= 2) {
      if (topAboveAvgPct >= 12) score += 20;
      else if (topAboveAvgPct >= 5) score += 10;
      else if (topAboveAvgPct <= 2) score -= 12;
    }

    if (rainRisk === "high") score += 22;
    else if (rainRisk === "moderate") score += 10;
    else score -= 4;

    if (spreadPct >= 25 && !hasOutlier) score += 8;

    let clamped = Math.min(92, Math.max(10, score));
    let computedVerdict: "SELL" | "WATCH" | "HOLD" =
      clamped >= 64 ? "SELL" : clamped <= 38 ? "HOLD" : "WATCH";

    // Sync immediately with the assistant's explicit recommendation on first paint
    // so the badge never flashes HOLD under "Recommendation: Sell today."
    const parsedRec = parseAssistantRecommendation(assistantText);
    if (parsedRec) {
      computedVerdict = parsedRec;
      if (parsedRec === "SELL" && clamped < 68) clamped = Math.max(76, clamped);
      else if (parsedRec === "HOLD" && clamped > 34) clamped = Math.min(24, clamped);
      else if (parsedRec === "WATCH" && (clamped < 42 || clamped > 60)) clamped = 52;
    }

    const rateNote = hasModalFallback ? " (Top rate · modal N/A)" : "";
    const items: string[] = [];
    if (totalMarkets >= 2 && topAboveAvgPct >= 5) {
      items.push(
        lang === "mr"
          ? `${topMarket} मध्ये ${formatInr(topModal)}/q${rateNote} — सरासरीपेक्षा ${topAboveAvgPct}% जास्त`
          : lang === "hi"
            ? `${topMarket} में ${formatInr(topModal)}/q${rateNote} — औसत से ${topAboveAvgPct}% बेहतर`
            : `${topMarket} at ${formatInr(topModal)}/q${rateNote} is ${topAboveAvgPct}% above the ${formatInr(avgModal)}/q average`,
      );
    } else if (totalMarkets === 1) {
      items.push(
        lang === "mr"
          ? `${topMarket} बाजारभाव ${formatInr(topModal)}/q${rateNote}`
          : lang === "hi"
            ? `${topMarket} बाज़ार भाव ${formatInr(topModal)}/q${rateNote}`
            : `${topMarket} reported ${formatInr(topModal)}/q${rateNote}`,
      );
    } else {
      items.push(
        lang === "mr"
          ? `जिल्हा सरासरी ${formatInr(avgModal)}/q (फरक ${formatInr(spread)}/q)`
          : lang === "hi"
            ? `ज़िला औसत ${formatInr(avgModal)}/q (अंतर ${formatInr(spread)}/q)`
            : `Reliable market average sits at ${formatInr(avgModal)}/q across yards`,
      );
    }

    if (bestNet20qMarket) {
      items.push(
        lang === "mr"
          ? `वाहतूक खर्च वजा करून ${bestNet20qMarket} मध्ये सर्वाधिक निव्वळ रक्कम`
          : lang === "hi"
            ? `परिवहन घटाकर ${bestNet20qMarket} में सबसे ज़्यादा शुद्ध कमाई`
            : `${bestNet20qMarket} leads on Net in Hand after estimated transport`,
      );
    }

    if (weather) {
      items.push(
        rainRisk === "high"
          ? "Heavy rain / storm risk in 24h — moisture/spoilage risk favors selling ready stock"
          : rainRisk === "moderate"
            ? "Moderate / light rain caution in 24h — keep stock covered and dry if waiting"
            : "Low 24h rain risk — weather does not force a rushed sale today",
      );
    }

    return { verdict: computedVerdict, markerPct: clamped, bullets: items };
  }, [market, weather, assistantText, lang]);

  const badgeTone =
    verdict === "SELL"
      ? "border-emerald-600/25 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300"
      : verdict === "WATCH"
        ? "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300"
        : "border-zinc-500/25 bg-zinc-500/10 text-zinc-800 dark:border-zinc-400/25 dark:bg-zinc-400/15 dark:text-zinc-200";

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-[#F7F8FA] p-3.5 dark:border-white/[0.07] dark:bg-[#141416]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="size-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
          <p className="text-[12.5px] font-semibold tracking-tight text-neutral-950 dark:text-white">
            {lang === "mr"
              ? "विक्री की थांबा? निर्णय मीटर"
              : lang === "hi"
                ? "बेचें या रुकें? निर्णय मीटर"
                : "Sell vs. Hold Decision Meter"}
          </p>
        </div>

        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${badgeTone}`}
        >
          {verdict}
        </span>
      </div>

      <div className="mt-3">
        <div className="relative h-2 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
          <div className="grid h-full w-full grid-cols-3">
            <div className="bg-zinc-400/50 dark:bg-zinc-500/45" />
            <div className="bg-amber-400/75 dark:bg-amber-400/65" />
            <div className="bg-emerald-500/85 dark:bg-emerald-400/80" />
          </div>
          <span
            aria-hidden="true"
            style={{ left: `calc(${markerPct}% - 7px)` }}
            className="absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full border-2 border-white bg-[#111827] shadow-sm transition-[left] duration-300 dark:border-black dark:bg-white"
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-medium uppercase tracking-wider text-[#6B7280] dark:text-[#8E9B94]">
          <span>HOLD</span>
          <span>WATCH</span>
          <span>SELL</span>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5 text-[12px] leading-snug text-[#374151] dark:text-[#D1D5DB]">
        {bullets.map((bullet) => (
          <li key={bullet} className="flex items-start gap-2">
            <span className="mt-1.5 size-1 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 2. Interactive Net Profit & Quantity Slider Card with 1-Tap Unit Switcher (₹/q | ₹/kg | Crate/Bag),
 * Outlier Guard Badge, 7-Day Trend Sparkline, and Quick Target Alert trigger.
 */
function MitraNetSliderCard({
  market,
  initialQuintals,
  lang,
  onOpenAlert,
}: {
  market: OkMarketData;
  initialQuintals: number;
  lang: Lang;
  onOpenAlert: (draft: PriceAlertDraft) => void;
}) {
  const [quintals, setQuintals] = useState(initialQuintals);
  const [unitMode, setUnitMode] = useState<"q" | "kg" | "pack">("q");
  const [scope, setScope] = useState<"local" | "statewide">(market.scopeUsed ?? "local");
  const [showOutliers, setShowOutliers] = useState(false);

  useEffect(() => {
    setQuintals(initialQuintals);
  }, [initialQuintals]);

  useEffect(() => {
    setScope(market.scopeUsed ?? "local");
  }, [market.scopeUsed]);

  const activeRows =
    scope === "statewide" && market.statewideRows && market.statewideRows.length > 0
      ? market.statewideRows
      : market.rows;
  const hasStatewideSwitch = Boolean(
    market.statewideRows && market.statewideRows.length > market.rows.length,
  );
  const excludedOutliers = market.excludedOutliers ?? [];

  const activeVehicleId = autoSelectVehicleForLoad(quintals);
  const activeVehicle = getTransportVehicle(activeVehicleId);
  const activeTrips = computeTripCount(quintals, activeVehicleId);
  const vehicleBadgeLabel =
    activeTrips > 1 ? `${activeVehicle.shortLabel} ×${activeTrips}` : activeVehicle.shortLabel;

  const useCrate = isCrateCrop(market.summary.commodity);
  const packKg = useCrate ? 20 : 50;
  const packLabel = useCrate ? "20kg crate" : "50kg bag";

  const formatRateForUnit = (modalPerQuintal: number): string => {
    if (unitMode === "kg") return formatPerKg(modalPerQuintal);
    if (unitMode === "pack") {
      const perPack = Math.round((modalPerQuintal * packKg) / 100);
      return `${formatInr(perPack)}/${useCrate ? "crate" : "bag"}`;
    }
    return `${formatInr(modalPerQuintal)}/q`;
  };

  const ranked = useMemo(() => {
    const computed = activeRows.slice(0, 6).map((row: MitraMarketRow) => {
      const calc = calculateMarketNet({
        modalPrice: row.modal,
        quintals,
        distanceKm: row.km,
        vehicleId: activeVehicleId,
        trips: activeTrips,
        fuelPricePerLitre: DEFAULT_DIESEL_PRICE_PER_LITRE,
        feePercent: DEFAULT_MARKET_FEE_PERCENT,
      });
      return {
        row,
        gross: calc.grossValue,
        marketFee: calc.marketFee,
        feePercent: calc.feePercent,
        transportCost: row.km !== null ? calc.transportCost : null,
        net: calc.netInHand,
      };
    });

    computed.sort((a, b) => {
      const aOut = a.row.outlierWarning ? 1 : 0;
      const bOut = b.row.outlierWarning ? 1 : 0;
      if (aOut !== bOut) return aOut - bOut;
      return b.net - a.net;
    });
    return computed.slice(0, 3);
  }, [activeRows, quintals, activeVehicleId, activeTrips]);

  if (ranked.length === 0) return null;

  const leader = ranked[0]!;
  const runnerUp = ranked[1] ?? null;
  const edgeDelta =
    runnerUp && !leader.row.outlierWarning && !runnerUp.row.outlierWarning
      ? leader.net - runnerUp.net
      : 0;

  const totalUnitsText =
    unitMode === "kg"
      ? `${(quintals * 100).toLocaleString("en-IN")} kg`
      : unitMode === "pack"
        ? `${Math.round((quintals * 100) / packKg)} ${useCrate ? "crates" : "bags"}`
        : `${quintals} q`;

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-[#F7F8FA] p-3.5 dark:border-white/[0.07] dark:bg-[#141416]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[12.5px] font-semibold tracking-tight text-neutral-950 dark:text-white">
                {lang === "mr"
                  ? "निव्वळ नफा कॅल्क्युलेटर"
                  : lang === "hi"
                    ? "शुद्ध लाभ कैलकुलेटर"
                    : "Net in Hand Calculator"}
              </p>
              <span className="inline-flex items-center rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300">
                {vehicleBadgeLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              {market.summary.commodity}
              {market.distanceOrigin ? ` · from ${market.distanceOrigin}` : ""} · 2% fee incl.
            </p>
          </div>
        </div>

        {/* 1-Tap Unit Switcher (₹/q | ₹/kg | Crate/Bag) */}
        <div className="inline-flex items-center rounded-full border border-black/[0.08] bg-black/[0.03] p-0.5 text-[10.5px] font-semibold dark:border-white/[0.1] dark:bg-white/[0.04]">
          {(
            [
              { id: "q", label: "₹/q" },
              { id: "kg", label: "₹/kg" },
              { id: "pack", label: useCrate ? "Crate" : "Bag" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setUnitMode(opt.id)}
              title={opt.id === "pack" ? packLabel : opt.label}
              className={`rounded-full px-2 py-0.5 transition-colors ${
                unitMode === opt.id
                  ? "bg-[#14532D] text-white dark:bg-emerald-400 dark:text-black"
                  : "text-[#4B5563] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Segmented Scope Switch: Local (≤120 km) | Statewide */}
      {hasStatewideSwitch && (
        <div className="mt-2.5 inline-flex items-center rounded-full border border-black/[0.08] bg-black/[0.03] p-0.5 text-[11px] font-semibold dark:border-white/[0.1] dark:bg-white/[0.04]">
          <button
            type="button"
            onClick={() => setScope("local")}
            className={`rounded-full px-2.5 py-0.5 transition-colors ${
              scope === "local"
                ? "bg-white text-[#0D0D0D] shadow-xs dark:bg-[#1E2622] dark:text-[#ECECEC]"
                : "text-[#5D5D5D] dark:text-[#A3A3A3]"
            }`}
          >
            {lang === "mr"
              ? `जवळचे (≤${market.radiusKm ?? 120} किमी)`
              : lang === "hi"
                ? `पास के (≤${market.radiusKm ?? 120} किमी)`
                : `Local (≤${market.radiusKm ?? 120} km)`}
          </button>
          <button
            type="button"
            onClick={() => setScope("statewide")}
            className={`rounded-full px-2.5 py-0.5 transition-colors ${
              scope === "statewide"
                ? "bg-white text-[#0D0D0D] shadow-xs dark:bg-[#1E2622] dark:text-[#ECECEC]"
                : "text-[#5D5D5D] dark:text-[#A3A3A3]"
            }`}
          >
            {lang === "mr" ? "संपूर्ण राज्य" : lang === "hi" ? "पूरा राज्य" : "Statewide"}
          </button>
        </div>
      )}

      {/* 1-tap Load Simulator Pills (`10q | 20q | 40q | 60q`) — zero API calls */}
      <div className="mt-2.5 flex items-center gap-1.5">
        {([10, 20, 40, 60] as const).map((preset) => {
          const active = quintals === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                  try {
                    navigator.vibrate(6);
                  } catch {
                    // ignore
                  }
                }
                setQuintals(preset);
              }}
              className={`h-7 flex-1 rounded-full text-[11px] font-bold tabular-nums transition-colors ${
                active
                  ? "bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#03150E]"
                  : "border border-black/[0.08] bg-white text-[#4B5563] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#CBD5D0]"
              }`}
            >
              {preset}q
            </button>
          );
        })}
      </div>

      {/* Quantity slider */}
      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#4B5563] dark:text-[#9CA3AF]">
          <span>
            {lang === "mr" ? "अंदाजित माल" : lang === "hi" ? "अनुमानित मात्रा" : "Load size"}
          </span>
          <span className="font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
            {totalUnitsText}
          </span>
        </div>
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          value={quintals}
          onChange={(e) => {
            const nextQ = Number(e.target.value);
            setQuintals(nextQ);
            writeStoredFarmMemory({ quintals: nextQ });
          }}
          aria-label="Quantity in quintals"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-black/[0.08] accent-emerald-600 dark:bg-white/[0.12] dark:accent-emerald-400"
        />
        <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
          <span>5q</span>
          <span>20q</span>
          <span>50q</span>
          <span>100q</span>
        </div>
      </div>

      {/* Top 3 full-width live net comparisons (2 crisp lines, zero truncation) */}
      <div className="mt-3 space-y-2">
        {ranked.map((item, idx) => {
          const isOutlier = Boolean(item.row.outlierWarning);
          const isBest = idx === 0 && !isOutlier;
          const line2Left = [
            item.row.variety,
            formatRateForUnit(item.row.modal),
            item.row.km !== null ? `${item.row.km} km` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const feeLabel = `Fee ${formatInr(item.marketFee)} (${item.feePercent}%)`;
          const fuelLabel =
            item.transportCost !== null ? ` · Fuel ${formatInr(item.transportCost)}` : "";

          return (
            <div
              key={`${item.row.market}-${item.row.variety ?? idx}`}
              className={`rounded-xl border px-3 py-2.5 transition-colors ${
                isOutlier
                  ? "border-amber-500/35 bg-amber-500/[0.05] dark:border-amber-400/30 dark:bg-amber-400/[0.07]"
                  : isBest
                    ? "border-emerald-600/28 bg-emerald-500/[0.06] dark:border-emerald-400/28 dark:bg-emerald-400/[0.08]"
                    : "border-black/[0.06] bg-white dark:border-white/[0.07] dark:bg-white/[0.025]"
              }`}
            >
              {/* Line 1: Full Market Name + Best tag | Right Net Payout */}
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <p className="text-[13.5px] font-semibold leading-snug text-[#0B120E] dark:text-[#F4F7F5]">
                    {item.row.market}
                  </p>
                  {isBest && (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-300">
                      Best
                    </span>
                  )}
                  {isOutlier && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="size-2.5" />
                      Verify at gate
                    </span>
                  )}
                </div>
                <p className="shrink-0 text-[14.5px] font-bold tabular-nums text-[#0B120E] dark:text-white">
                  {formatInr(item.net)}
                </p>
              </div>

              {/* Line 2: Variety · Rate · Distance | Right exact Fee & Fuel */}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11.5px] tabular-nums text-[#5F7167] dark:text-[#9BAEA3]">
                <span>
                  {line2Left}
                  {item.row.rateBasis === "top_fallback" ? " (Top rate)" : ""}
                </span>
                <span>
                  {feeLabel}
                  {fuelLabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quarantined Outlier Transparency Bar */}
      {excludedOutliers.length > 0 && (
        <div className="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] px-3 py-1.5 dark:border-amber-400/25 dark:bg-amber-400/[0.06]">
          <button
            type="button"
            onClick={() => setShowOutliers((prev) => !prev)}
            aria-expanded={showOutliers}
            className="flex w-full items-center justify-between text-left text-[11px] font-medium text-amber-800 dark:text-amber-300"
          >
            <span>
              {lang === "mr"
                ? `वगळलेले संशयास्पद भाव (${excludedOutliers.length})`
                : lang === "hi"
                  ? `हटाए गए असामान्य भाव (${excludedOutliers.length})`
                  : `Excluded outliers (${excludedOutliers.length})`}
            </span>
            <ChevronDown
              className={`size-3.5 transition-transform duration-150 ${
                showOutliers ? "rotate-180" : ""
              }`}
            />
          </button>
          {showOutliers && (
            <ul className="mt-1.5 space-y-1 border-t border-amber-500/20 pt-1.5 text-[11px] text-amber-900 dark:text-amber-200">
              {excludedOutliers.map((out, i) => (
                <li key={`${out.market}-${i}`} className="tabular-nums">
                  <span className="font-semibold">{out.market}</span> ({formatInr(out.modal)}/q) —{" "}
                  {out.outlierWarning}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Long-haul warning if top row is > 250 km away */}
      {leader.row.longHaulWarning && (
        <p className="mt-2 text-[11px] leading-snug text-amber-800 dark:text-amber-300">
          {leader.row.longHaulWarning}
        </p>
      )}

      {/* Real 7-day sparkline when >= 3 dated DB records exist */}
      {market.trend7d && <Trend7dSparkline trend={market.trend7d} lang={lang} />}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        {edgeDelta > 0 && runnerUp ? (
          <p className="text-[11px] text-[#4B5563] dark:text-[#9CA3AF]">
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
              +{formatInr(edgeDelta)}
            </span>{" "}
            more net in {leader.row.market} vs {runnerUp.row.market}
          </p>
        ) : (
          <span />
        )}
      </div>

      <div className="mt-2.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() =>
            onOpenAlert({
              crop: market.summary.commodity,
              market: leader.row.market,
              targetPerQuintal: Math.round((leader.row.modal * 1.1) / 50) * 50,
            })
          }
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.02] px-2.5 py-1 text-[11px] font-medium text-[#374151] transition-colors hover:border-emerald-600/30 hover:text-emerald-800 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#D1D5DB] dark:hover:text-emerald-300"
        >
          <Bell className="size-3" />
          <span>{lang === "mr" ? "अलर्ट" : lang === "hi" ? "अलर्ट" : "Alert"}</span>
        </button>

        <a
          href={`https://wa.me/?text=${encodeURIComponent(
            [
              `*MarketMitra — ${market.summary.commodity} (${quintals}q)*`,
              `${leader.row.market}: ${formatInr(leader.row.modal)}/q`,
              `Net in hand (${vehicleBadgeLabel}): ${formatInr(leader.net)}`,
              ...(runnerUp ? [`Next: ${runnerUp.row.market} (${formatInr(runnerUp.net)})`] : []),
              "https://marketmitra.app",
            ].join("\n"),
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-500/18 dark:border-emerald-400/25 dark:bg-emerald-400/12 dark:text-emerald-300"
        >
          <ExternalLink className="size-3" />
          <span>{lang === "mr" ? "WhatsApp" : lang === "hi" ? "WhatsApp" : "WhatsApp Slip"}</span>
        </a>

        <a
          href={`/markets?crop=${encodeURIComponent(market.summary.commodity.toLowerCase())}&qty=${quintals}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B120E] transition-colors hover:border-emerald-600/35 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F4F7F5]"
        >
          <span>{lang === "mr" ? "बाजार पहा" : lang === "hi" ? "मंडी खोलें" : "Open Markets"}</span>
          <ArrowRight className="size-3" />
        </a>
      </div>
    </div>
  );
}

/**
 * 3. One-Tap Target Price Alert Card (syncs local target + Supabase notification_preferences)
 */
function MitraPriceAlertCard({
  draft,
  lang,
  userId,
}: {
  draft: PriceAlertDraft;
  lang: Lang;
  userId?: string | null;
}) {
  const [target, setTarget] = useState(String(draft.targetPerQuintal));
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const parsed = Math.round(Number(target));
    if (!Number.isFinite(parsed) || parsed <= 0 || saving) return;
    setSaving(true);
    try {
      // Persist exact target alert locally
      if (typeof window !== "undefined") {
        const raw = window.localStorage.getItem(PRICE_ALERTS_STORAGE_KEY);
        const existing = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
        const next = [
          {
            id: `${draft.crop}-${draft.market}-${Date.now()}`,
            crop: draft.crop,
            market: draft.market,
            targetPerQuintal: parsed,
            createdAt: new Date().toISOString(),
          },
          ...existing.filter((a) => a["crop"] !== draft.crop || a["market"] !== draft.market),
        ].slice(0, 12);
        window.localStorage.setItem(PRICE_ALERTS_STORAGE_KEY, JSON.stringify(next));
      }

      // Also enable real Supabase crop alerts + preferred market when signed in
      if (userId) {
        const { data: prefs } = await supabase
          .from("notification_preferences")
          .select("selected_crops")
          .eq("user_id", userId)
          .maybeSingle();
        const prevCrops = Array.isArray(prefs?.selected_crops) ? prefs.selected_crops : [];
        const mergedCrops = Array.from(new Set([...prevCrops, draft.crop.toLowerCase()])).slice(
          0,
          8,
        );
        await supabase.from("notification_preferences").upsert(
          {
            user_id: userId,
            enabled: true,
            crop_alerts_enabled: true,
            market_updates: true,
            preferred_market: draft.market,
            selected_crops: mergedCrops,
          } as never,
          { onConflict: "user_id" },
        );
      }

      setSaved(true);
    } catch {
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-[#F7F8FA] p-3.5 dark:border-white/[0.07] dark:bg-[#141416]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BellRing className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <p className="text-[12.5px] font-semibold text-neutral-950 dark:text-white">
              {lang === "mr"
                ? `${draft.crop} भाव अलर्ट`
                : lang === "hi"
                  ? `${draft.crop} भाव अलर्ट`
                  : `${draft.crop} Price Alert`}
            </p>
            <p className="text-[11px] text-[#4B5563] dark:text-[#9CA3AF]">{draft.market}</p>
          </div>
        </div>

        {saved ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-emerald-400 dark:text-black">
            <Check className="size-3" />
            Alert set · {formatInr(Number(target))}/q
          </span>
        ) : (
          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-full border border-black/[0.12] bg-white px-2.5 py-1 text-[12px] font-semibold dark:border-white/[0.14] dark:bg-[#111614]">
              <span className="mr-0.5 text-[#6B7280]">₹</span>
              <input
                type="number"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-16 bg-transparent tabular-nums text-[#111827] focus:outline-none dark:text-white"
              />
              <span className="text-[10.5px] font-normal text-[#6B7280]">/q</span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#14532D] px-3 py-1.5 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#114425] disabled:opacity-60 dark:bg-emerald-400 dark:text-black"
            >
              {saving ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Check className="size-3" strokeWidth={2.5} />
              )}
              <span>{lang === "mr" ? "सेव्ह" : lang === "hi" ? "सेव" : "Save"}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 4. 24-Hour Spray-Window Timeline Bar
 */
function MitraSprayTimelineCard({ weather, lang }: { weather: OkWeatherData; lang: Lang }) {
  const slots = weather.sprayTimeline;
  const [selectedIdx, setSelectedIdx] = useState<number>(() => {
    const firstSafe = slots.findIndex((s) => s.status === "safe");
    return firstSafe >= 0 ? firstSafe : 0;
  });

  if (slots.length === 0) return null;

  const activeSlot: MitraSpraySlot | undefined = slots[selectedIdx] ?? slots[0];

  const slotColor = (status: MitraSpraySlot["status"], selected: boolean) => {
    if (status === "safe") {
      return selected
        ? "bg-emerald-600 ring-2 ring-emerald-500/40 dark:bg-emerald-400"
        : "bg-emerald-500/80 hover:bg-emerald-500 dark:bg-emerald-400/75";
    }
    if (status === "caution") {
      return selected
        ? "bg-amber-500 ring-2 ring-amber-400/45 dark:bg-amber-400"
        : "bg-amber-400/80 hover:bg-amber-400 dark:bg-amber-400/70";
    }
    return selected
      ? "bg-rose-500 ring-2 ring-rose-400/45 dark:bg-rose-400"
      : "bg-rose-500/75 hover:bg-rose-500 dark:bg-rose-400/70";
  };

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-[#F7F8FA] p-3.5 dark:border-white/[0.07] dark:bg-[#141416]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Droplets className="size-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
          <div>
            <p className="text-[12.5px] font-semibold tracking-tight text-neutral-950 dark:text-white">
              {lang === "mr"
                ? `24 तास फवारणी वेळापत्रक · ${weather.location}`
                : lang === "hi"
                  ? `24 घंटे छिड़काव विंडो · ${weather.location}`
                  : `24h Spray Window · ${weather.location}`}
            </p>
            {weather.fallbackNote && (
              <p className="text-[10.5px] text-amber-700 dark:text-amber-300">
                {weather.fallbackNote}
              </p>
            )}
          </div>
        </div>

        {weather.bestSprayWindow && (
          <span className="rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300">
            Best: {weather.bestSprayWindow}
          </span>
        )}
      </div>

      <div className="mt-3">
        <div className="grid grid-cols-8 gap-1">
          {slots.map((slot, idx) => (
            <button
              key={`${slot.label}-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              aria-label={`${slot.label}: ${slot.status}, rain ${slot.rainChance}%, wind ${slot.windKmh} km/h`}
              className="group flex flex-col items-center gap-1.5 focus:outline-none"
            >
              <span
                className={`h-3 w-full rounded-full transition-all ${slotColor(
                  slot.status,
                  idx === selectedIdx,
                )}`}
              />
              <span
                className={`text-[9.5px] tabular-nums leading-none ${
                  idx === selectedIdx
                    ? "font-bold text-[#111827] dark:text-white"
                    : "text-[#6B7280] dark:text-[#9CA3AF]"
                }`}
              >
                {slot.label.replace(" ", "")}
              </span>
            </button>
          ))}
        </div>

        {activeSlot && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-black/[0.02] px-3 py-2 text-[11.5px] dark:border-white/[0.07] dark:bg-white/[0.03]">
            <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {activeSlot.label} ·{" "}
              <span
                className={
                  activeSlot.status === "safe"
                    ? "text-emerald-700 dark:text-emerald-300"
                    : activeSlot.status === "caution"
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-rose-600 dark:text-rose-400"
                }
              >
                {activeSlot.status === "safe"
                  ? "Safe to spray"
                  : activeSlot.status === "caution"
                    ? "Marginal / breezy"
                    : "Avoid spraying"}
              </span>
            </span>

            <div className="flex items-center gap-3 tabular-nums text-[#4B5563] dark:text-[#D1D5DB]">
              <span className="inline-flex items-center gap-1">
                <CloudRain className="size-3 opacity-75" />
                {activeSlot.rainChance}%
              </span>
              <span className="inline-flex items-center gap-1">
                <Wind className="size-3 opacity-75" />
                {activeSlot.windKmh} km/h
              </span>
              <span>{activeSlot.temp}°C</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 5. Structured Photo Diagnosis & 15L-Pump Spray Card (parsed cleanly from crop vision replies)
 */
function MitraPhotoDiagnosisCard({ assistantText }: { assistantText: string }) {
  const parsed = useMemo(() => {
    const issue = /Likely Issue:\s*(.+)/i.exec(assistantText)?.[1]?.trim();
    const organic = /Organic Option:\s*(.+)/i.exec(assistantText)?.[1]?.trim();
    const chemical = /Chemical Option(?:\s*\(15L pump\))?:\s*(.+)/i
      .exec(assistantText)?.[1]
      ?.trim();
    const safety = /Waiting Period\s*(?:&|and)?\s*Safety:\s*(.+)/i.exec(assistantText)?.[1]?.trim();
    if (!issue || (!organic && !chemical)) return null;
    return {
      issue: issue.replace(/[*`]/g, ""),
      organic: organic?.replace(/[*`]/g, "") ?? null,
      chemical: chemical?.replace(/[*`]/g, "") ?? null,
      safety: safety?.replace(/[*`]/g, "") ?? null,
    };
  }, [assistantText]);

  if (!parsed) return null;

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-[#F7F8FA] p-3.5 dark:border-white/[0.07] dark:bg-[#141416]">
      <div className="flex items-center gap-2">
        <Sprout className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p className="text-[12.5px] font-semibold text-neutral-950 dark:text-white">
          Field Diagnosis & 15L Pump Guide
        </p>
      </div>

      <dl className="mt-2.5 space-y-2 text-[12px]">
        <div className="rounded-xl bg-emerald-500/[0.06] px-2.5 py-1.5 dark:bg-emerald-400/[0.08]">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
            Likely Issue
          </dt>
          <dd className="mt-0.5 font-medium text-[#111827] dark:text-white">{parsed.issue}</dd>
        </div>

        {parsed.organic && (
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#9CA3AF]">
              Organic Option
            </dt>
            <dd className="mt-0.5 text-[#374151] dark:text-[#D1D5DB]">{parsed.organic}</dd>
          </div>
        )}

        {parsed.chemical && (
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#9CA3AF]">
              Chemical Option (15L Pump)
            </dt>
            <dd className="mt-0.5 text-[#374151] dark:text-[#D1D5DB]">{parsed.chemical}</dd>
          </div>
        )}

        {parsed.safety && (
          <div className="flex items-start gap-1.5 border-t border-black/[0.05] pt-2 text-[11.5px] text-amber-800 dark:border-white/[0.07] dark:text-amber-300">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            <span>{parsed.safety}</span>
          </div>
        )}
      </dl>
    </div>
  );
}

/**
 * 6. Smart Gate-Check Collapsible Strip (appears below market comparison / sell cards)
 */
function MitraGateCheckStrip({
  rainRisk24h,
  lang,
}: {
  rainRisk24h: "low" | "moderate" | "high" | null;
  lang: Lang;
}) {
  const [open, setOpen] = useState(false);
  const showRainCover = rainRisk24h === "moderate" || rainRisk24h === "high";

  const items = [
    lang === "mr"
      ? "माल वाळलेला व प्रतवारीनुसार (A/B ग्रेड) वेगळा भरा — भाव चांगला मिळतो"
      : lang === "hi"
        ? "माल सूखा और ग्रेड (A/B) के हिसाब से छांटकर भरें — बेहतर बोली मिलती है"
        : "Sort dry A/B grade lots separately — mixed lots pull down the bid",
    lang === "mr"
      ? "वजनकाटा पावतीवर निव्वळ वजन आणि तारीख तपासा"
      : lang === "hi"
        ? "धर्मकांटा पर्ची पर शुद्ध वजन और तारीख ज़रूर जांचें"
        : "Double-check net weight & date on the weighbridge slip",
    lang === "mr"
      ? "हमाली, तोलाई व कमिशन वजावट पावतीवर स्पष्ट नोंदवून घ्या"
      : lang === "hi"
        ? "हमाली, तुलाई और कमीशन कटौती बिल पर साफ लिखवाएँ"
        : "Confirm hamali, weighing, and commission deductions on the bill",
    ...(showRainCover
      ? [
          lang === "mr"
            ? "पावसाची शक्यता आहे — ताडपत्री / कव्हर सोबत ठेवा"
            : lang === "hi"
              ? "बारिश की संभावना है — तिरपाल / कवर साथ रखें"
              : "Rain chance ≥ 30% — pack a tarpaulin cover for the load",
        ]
      : []),
  ];

  return (
    <div className="rounded-xl border border-black/[0.07] bg-black/[0.015] px-3 py-2 dark:border-white/[0.08] dark:bg-white/[0.025]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between text-left text-[11.5px] font-medium text-[#374151] dark:text-[#D1D5DB]"
      >
        <span>
          {lang === "mr"
            ? "बाजारात निघण्यापूर्वी →"
            : lang === "hi"
              ? "मंडी निकलने से पहले →"
              : "Before you leave →"}
        </span>
        <ChevronDown
          className={`size-3.5 text-[#6B7280] transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open && (
        <ul className="mt-2 space-y-1 border-t border-black/[0.06] pt-2 text-[11.5px] text-[#4B5563] dark:border-white/[0.07] dark:text-[#9CA3AF]">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-1.5">
              <Check className="mt-0.5 size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function extractGroundedKeyFacts(assistantText: string): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  const lineRe = /^(?:[-*•]\s*)?\*\*([A-Za-z][A-Za-z0-9\s/&'-]{1,26}):\*\*\s*([^\n]{2,64})$/gm;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(assistantText)) !== null && rows.length < 4) {
    const label = (match[1] ?? "").trim();
    const value = (match[2] ?? "").replace(/[*_`]/g, "").trim();
    if (!label || !value) continue;
    if (/^(the call|verdict|watch out|note|next|now|follow-up|summary)$/i.test(label)) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ label, value });
  }
  return rows.length >= 2 ? rows : [];
}

function MitraKeyFactsCard({ facts }: { facts: Array<{ label: string; value: string }> }) {
  if (facts.length < 2) return null;
  return (
    <div className="divide-y divide-black/[0.06] overflow-hidden rounded-xl border border-black/[0.07] bg-black/[0.015] dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-white/[0.025]">
      {facts.map((fact) => (
        <div
          key={fact.label}
          className="flex items-baseline justify-between gap-3 px-3 py-2 text-[12px]"
        >
          <span className="shrink-0 font-medium text-[#5D6D64] dark:text-[#90A398]">
            {fact.label}
          </span>
          <span className="min-w-0 text-right font-semibold tabular-nums text-[#0D1511] dark:text-[#ECECEC]">
            {fact.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Main wrapper for all inline data artifacts + Source Freshness Footer.
 */
export function MitraInlineCards({
  parts,
  userPrompt,
  assistantText,
  lang,
  defaultQuintals = 20,
  userId,
}: {
  parts: UIMessage["parts"];
  userPrompt: string;
  assistantText: string;
  lang: Lang;
  defaultQuintals?: number;
  userId?: string | null;
}) {
  const reducedMotion = useReducedMotion();
  const artifacts = useMemo(() => extractToolArtifacts(parts), [parts]);
  const [manualAlertDraft, setManualAlertDraft] = useState<PriceAlertDraft | null>(null);
  const [mathExpanded, setMathExpanded] = useState(false);

  useEffect(() => {
    const top = artifacts.market?.rows[0];
    if (!top || !artifacts.market?.summary.commodity) return;
    recordQuotedMarket({
      market: top.market,
      crop: artifacts.market.summary.commodity,
      modal: top.modal,
      date: top.date,
    });
  }, [artifacts.market]);

  const hasPendingWeather = useMemo(
    () =>
      parts.some((rawPart) => {
        const p = rawPart as Record<string, unknown> | undefined;
        return (
          p?.["type"] === "tool-get_weather" &&
          p["state"] !== "output-available" &&
          p["state"] !== "output-error"
        );
      }),
    [parts],
  );
  const hasParsedRecommendation = Boolean(parseAssistantRecommendation(assistantText));

  // Strict 1-Card Rule:
  //   - Sell vs. Hold -> Decision Meter + collapsed "View payout math ▸" toggle (no giant stacked cards!)
  //   - Rate comparison -> ONE unified Net in Hand Calculator card
  //   - Spray Timeline -> ONLY when the user explicitly asks about spraying / weather window
  const asksAboutSpray =
    /\b(spray|spraying|pesticide|fungicide|rain\s*window|weather\s*forecast)\b|फवारणी|छिड़काव|पाऊस|बारिश/i.test(
      userPrompt,
    );
  const showDecision = Boolean(
    artifacts.market &&
    isSellHoldQuestion(userPrompt) &&
    (!hasPendingWeather || hasParsedRecommendation),
  );
  const showSlider = Boolean(
    artifacts.market && artifacts.market.rows.length >= 2 && !showDecision,
  );
  const showCollapsedMathToggle = Boolean(
    artifacts.market && artifacts.market.rows.length >= 2 && showDecision,
  );
  const showSpray = Boolean(
    artifacts.weather && artifacts.weather.sprayTimeline.length > 0 && asksAboutSpray,
  );
  const activeAlertDraft = artifacts.alertDraft ?? manualAlertDraft;
  const initialQty = useMemo(
    () => parseRequestedQuintals(userPrompt, defaultQuintals),
    [userPrompt, defaultQuintals],
  );
  const hasPhotoDiagnosis = /Likely Issue:/i.test(assistantText);

  if (
    !showDecision &&
    !showSlider &&
    !showSpray &&
    !artifacts.market &&
    !artifacts.weather &&
    !artifacts.web &&
    !activeAlertDraft &&
    !hasPhotoDiagnosis
  ) {
    return null;
  }

  const freshnessParts: string[] = [];
  if (artifacts.market) {
    const formattedMarketDate = formatApmcDisplayDate(artifacts.market.latestDate);
    freshnessParts.push(`APMC${formattedMarketDate ? ` · Updated ${formattedMarketDate}` : ""}`);
  }
  if (artifacts.weather) {
    freshnessParts.push(`${artifacts.weather.source} · ${artifacts.weather.location}`);
  }

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="mt-3 space-y-2.5"
    >
      {hasPhotoDiagnosis && <MitraPhotoDiagnosisCard assistantText={assistantText} />}
      {showDecision && artifacts.market && (
        <MitraDecisionMeterCard
          market={artifacts.market}
          weather={artifacts.weather}
          assistantText={assistantText}
          lang={lang}
        />
      )}
      {showSlider && artifacts.market && (
        <MitraNetSliderCard
          market={artifacts.market}
          initialQuintals={initialQty}
          lang={lang}
          onOpenAlert={(draft) => setManualAlertDraft(draft)}
        />
      )}
      {showCollapsedMathToggle && artifacts.market && (
        <div>
          <button
            type="button"
            onClick={() => setMathExpanded((prev) => !prev)}
            aria-expanded={mathExpanded}
            className="inline-flex items-center gap-1 py-0.5 text-[12.5px] font-medium text-[#5B6B62] transition-colors hover:text-[#141C18] dark:text-[#9BAEA3] dark:hover:text-[#F4F7F5]"
          >
            <span>
              {lang === "mr"
                ? mathExpanded
                  ? "गणित लपवा"
                  : "निव्वळ रक्कम गणित पहा"
                : lang === "hi"
                  ? mathExpanded
                    ? "गणना छिपाएँ"
                    : "शुद्ध कमाई गणना देखें"
                  : mathExpanded
                    ? "Hide payout math"
                    : "View payout math"}
            </span>
            <ChevronDown
              className={`size-3.5 transition-transform duration-150 ${
                mathExpanded ? "rotate-180" : ""
              }`}
            />
          </button>
          {mathExpanded && (
            <div className="mt-2">
              <MitraNetSliderCard
                market={artifacts.market}
                initialQuintals={initialQty}
                lang={lang}
                onOpenAlert={(draft) => setManualAlertDraft(draft)}
              />
            </div>
          )}
        </div>
      )}
      {activeAlertDraft && (
        <MitraPriceAlertCard draft={activeAlertDraft} lang={lang} userId={userId ?? null} />
      )}
      {showSpray && artifacts.weather && (
        <MitraSprayTimelineCard weather={artifacts.weather} lang={lang} />
      )}
      {artifacts.web && !artifacts.market && !artifacts.weather && (
        <MitraKeyFactsCard facts={extractGroundedKeyFacts(assistantText)} />
      )}

      {/* Source Freshness + Clickable Web Research Source Pills (matches exact N sources count!) */}
      {(freshnessParts.length > 0 || artifacts.web) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-[#6B7280] dark:text-[#8E9B94]">
          {freshnessParts.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-black/[0.02] px-2.5 py-0.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
              <Compass className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{freshnessParts.join("  •  ")}</span>
            </span>
          )}
          {artifacts.web?.results.slice(0, 5).map((res) => (
            <a
              key={res.url}
              href={res.url}
              target="_blank"
              rel="noopener noreferrer"
              title={res.title}
              className="inline-flex items-center gap-1 rounded-full border border-black/[0.07] bg-white px-2.5 py-0.5 font-medium text-[#374151] transition-colors hover:border-emerald-600/35 hover:text-emerald-800 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-[#D1D5DB] dark:hover:text-emerald-300"
            >
              <Globe2 className="size-2.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="max-w-[140px] truncate">{res.domain}</span>
              <ExternalLink className="size-2.5 shrink-0 opacity-60" />
            </a>
          ))}
        </div>
      )}
    </motion.div>
  );
}

/**
 * Dynamic Follow-Up Suggestion Chips — guarantees 2 genuinely DISTINCT markets for Compare chips.
 */
export function MitraFollowUpChips({
  parts,
  assistantText,
  lang,
  disabled,
  onSelect,
}: {
  parts: UIMessage["parts"];
  assistantText: string;
  lang: Lang;
  disabled: boolean;
  onSelect: (prompt: string) => void;
}) {
  const chips = useMemo(() => {
    const artifacts = extractToolArtifacts(parts);
    const hasTools = Boolean(artifacts.market || artifacts.weather || artifacts.web);
    if (!hasTools && assistantText.trim().length < 110) return [];

    const out: Array<{ label: string; prompt: string }> = [];

    if (artifacts.market) {
      // Pick 2 genuinely distinct markets (skipping any alias duplicates)
      const distinctMarkets: string[] = [];
      const seenKeys = new Set<string>();
      for (const row of artifacts.market.rows) {
        const key = normalizeMarketKey(row.market);
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        distinctMarkets.push(row.market);
        if (distinctMarkets.length >= 2) break;
      }

      const [top1, top2] = distinctMarkets;
      const crop = artifacts.market.summary.commodity;

      if (top1 && top2) {
        out.push({
          label:
            lang === "mr"
              ? `${top1.split(" ")[0]} vs ${top2.split(" ")[0]}`
              : lang === "hi"
                ? `${top1.split(" ")[0]} vs ${top2.split(" ")[0]}`
                : `${top1.split(" ")[0]} vs ${top2.split(" ")[0]} net`,
          prompt: `Compare net profit after transport for 20 quintals of ${crop} between ${top1} and ${top2}.`,
        });
      }

      if (!artifacts.weather) {
        out.push({
          label:
            lang === "mr"
              ? "आज विकू की थांबू?"
              : lang === "hi"
                ? "आज बेचें या रुकें?"
                : "Sell today or hold?",
          prompt: `Based on today's ${crop} market rates and 24h weather risk, should I sell today or hold?`,
        });
      }
    }

    if (artifacts.weather && !artifacts.market) {
      out.push({
        label:
          lang === "mr"
            ? "आजचे बाजारभाव पहा"
            : lang === "hi"
              ? "आज के बाज़ार भाव देखें"
              : "Check today's market rates",
        prompt: "Check today's market rates for my saved crop and tell me where I can net more.",
      });
      out.push({
        label:
          lang === "mr"
            ? "पुढचे 5 दिवस पाऊस?"
            : lang === "hi"
              ? "अगले 5 दिन बारिश?"
              : "5-day rain & harvest outlook",
        prompt: `Give me the 5-day rain risk and field-work outlook for ${artifacts.weather.location}.`,
      });
    }

    if (out.length < 3 && (hasTools || assistantText.trim().length >= 160)) {
      if (lang === "en") {
        out.push({
          label: "मराठीत सांगा",
          prompt: "Explain that briefly in simple Marathi.",
        });
      } else if (lang === "mr") {
        out.push({
          label: "हिंदी में बताएं",
          prompt: "इसे सरल हिंदी में संक्षेप में बताएं।",
        });
      } else {
        out.push({
          label: "In English",
          prompt: "Summarize that briefly in English.",
        });
      }
    }

    return out.slice(0, 3);
  }, [parts, assistantText, lang]);

  if (chips.length === 0) return null;

  return (
    <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {chips.map((chip) => (
        <button
          key={chip.label}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(chip.prompt)}
          className="group inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F2F3F5] px-3 py-1.5 text-[12px] font-medium text-neutral-800 transition-all hover:bg-[#E7E9ED] active:scale-[0.97] disabled:opacity-50 dark:bg-[#1A1A1D] dark:text-neutral-200 dark:hover:bg-[#252529]"
        >
          <span>{chip.label}</span>
          <ArrowRight className="size-3 shrink-0 opacity-45 transition-transform group-hover:translate-x-0.5" />
        </button>
      ))}
    </div>
  );
}

/**
 * Formats a clean plain-text summary card for WhatsApp / system share.
 */
export function buildWhatsAppShareText(assistantText: string, parts: UIMessage["parts"]): string {
  const { market, weather } = extractToolArtifacts(parts);
  const lines: string[] = [];

  if (market) {
    const formattedDate = formatApmcDisplayDate(market.latestDate);
    lines.push(
      `*MarketMitra — ${market.summary.commodity} Market Rates*${
        formattedDate ? ` (${formattedDate})` : ""
      }`,
    );
    for (const row of market.rows.slice(0, 4)) {
      lines.push(
        `• ${row.market}: ${formatInr(row.modal)}/quintal${
          row.rateBasis === "top_fallback" ? " (Top rate · modal N/A)" : ""
        } (~${formatPerKg(row.modal)})${
          row.variety ? ` · ${row.variety}` : ""
        }${row.outlierWarning ? " [Verify at gate]" : ""}`,
      );
    }
    if (market.summary.bestNet20qMarket && market.summary.bestNet20qInr) {
      lines.push(
        `Best Net (20q): ${market.summary.bestNet20qMarket} (${formatInr(
          market.summary.bestNet20qInr,
        )})`,
      );
    }
    lines.push("");
  }

  if (weather) {
    lines.push(`*Weather & Spray — ${weather.location}*`);
    if (weather.bestSprayWindow) {
      lines.push(`• Best spray window: ${weather.bestSprayWindow}`);
    }
    lines.push(`• 24h rain risk: ${weather.rainRisk24h}`);
    lines.push("");
  }

  const plainBody = assistantText
    .replace(/\|[^\n]+\|/g, "")
    .replace(/[#*`_~]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (plainBody) {
    lines.push(plainBody.slice(0, 900));
  }

  lines.push("");
  lines.push("Shared via MarketMitra · https://marketmitra.app");
  return lines.join("\n").trim();
}
