import type { UIMessage } from "ai";
import { motion } from "motion/react";
import {
  ArrowRight,
  CalendarClock,
  CloudRain,
  Compass,
  Droplets,
  Scale,
  SlidersHorizontal,
  TrendingUp,
  Wind,
} from "lucide-react";
import { useMemo, useState } from "react";

import type { Lang } from "@/lib/crops";
import { useReducedMotion } from "@/lib/motion";
import type {
  MitraMarketResult,
  MitraMarketRow,
  MitraSpraySlot,
  MitraWeatherResult,
} from "@/lib/mitra-tools.server";
import { estimateFuelTransport } from "@/lib/transport";

type OkMarketData = Extract<MitraMarketResult, { ok: true }>;
type OkWeatherData = Extract<MitraWeatherResult, { ok: true }>;

export type ExtractedToolArtifacts = {
  market: OkMarketData | null;
  weather: OkWeatherData | null;
};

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

export function extractToolArtifacts(parts: UIMessage["parts"]): ExtractedToolArtifacts {
  let market: OkMarketData | null = null;
  let weather: OkWeatherData | null = null;

  for (const rawPart of parts) {
    const part = rawPart as Record<string, unknown> | undefined;
    if (!part || typeof part["type"] !== "string") continue;
    if (part["state"] !== "output-available") continue;

    if (part["type"] === "tool-get_mandi_prices" && isOkMarketOutput(part["output"])) {
      market = part["output"];
    } else if (part["type"] === "tool-get_weather" && isOkWeatherOutput(part["output"])) {
      weather = part["output"];
    }
  }

  return { market, weather };
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function parseRequestedQuintals(userPrompt: string): number {
  const m = /\b(\d{1,3})\s*(?:q|qtl|quintal|quintals|क्विंटल)\b/i.exec(userPrompt);
  if (!m?.[1]) return 20;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return 20;
  return Math.min(100, Math.max(5, Math.round(n / 5) * 5));
}

function isSellHoldQuestion(userPrompt: string): boolean {
  return /\b(sell|hold|wait|store|today or hold|sell now|hold or sell)\b|विकू|थांबू|बेचूं|रोकूं|बेचना|रुकना/i.test(
    userPrompt,
  );
}

/**
 * 1. Sell vs. Hold Decision Meter Card
 * Derived strictly from returned APMC modal spread + weather rain risk (zero fake numbers).
 */
function MitraDecisionMeterCard({
  market,
  weather,
  lang,
}: {
  market: OkMarketData;
  weather: OkWeatherData | null;
  lang: Lang;
}) {
  const { verdict, markerPct, bullets } = useMemo(() => {
    const { avgModal, minModal, maxModal, topModal, topMarket, bestNet20qMarket } = market.summary;
    const spread = Math.max(0, maxModal - minModal);
    const spreadPct = avgModal > 0 ? Math.round((spread / avgModal) * 100) : 0;
    const topAboveAvgPct = avgModal > 0 ? Math.round(((topModal - avgModal) / avgModal) * 100) : 0;
    const rainRisk = weather?.rainRisk24h ?? "low";

    // Score 0 (strong HOLD) -> 100 (strong SELL)
    let score = 50;
    if (topAboveAvgPct >= 12) score += 20;
    else if (topAboveAvgPct >= 5) score += 10;
    else if (topAboveAvgPct <= 2) score -= 12;

    if (rainRisk === "high") score += 22;
    else if (rainRisk === "moderate") score += 10;
    else score -= 4;

    if (spreadPct >= 25) score += 8;

    const clamped = Math.min(92, Math.max(10, score));
    const computedVerdict: "SELL" | "WATCH" | "HOLD" =
      clamped >= 64 ? "SELL" : clamped <= 38 ? "HOLD" : "WATCH";

    const items: string[] = [];
    if (topAboveAvgPct >= 5) {
      items.push(
        lang === "mr"
          ? `${topMarket} मध्ये ${formatInr(topModal)}/q — सरासरीपेक्षा ${topAboveAvgPct}% जास्त`
          : lang === "hi"
            ? `${topMarket} में ${formatInr(topModal)}/q — औसत से ${topAboveAvgPct}% बेहतर`
            : `${topMarket} at ${formatInr(topModal)}/q is ${topAboveAvgPct}% above the ${formatInr(avgModal)}/q average`,
      );
    } else {
      items.push(
        lang === "mr"
          ? `जिल्हा सरासरी ${formatInr(avgModal)}/q (फरक ${formatInr(spread)}/q)`
          : lang === "hi"
            ? `ज़िला औसत ${formatInr(avgModal)}/q (अंतर ${formatInr(spread)}/q)`
            : `Market average sits at ${formatInr(avgModal)}/q with a ${formatInr(spread)}/q spread across yards`,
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
          ? lang === "mr"
            ? "पुढील 24 तासांत पावसाचा धोका जास्त — माल सुरक्षित विकणे योग्य"
            : lang === "hi"
              ? "अगले 24 घंटे बारिश का ज़्यादा ख़तरा — भीगने से पहले बिक्री पर विचार करें"
              : "High 24h rain risk — moisture/spoilage risk favors selling ready stock"
          : rainRisk === "moderate"
            ? lang === "mr"
              ? "पुढील 24 तासांत मध्यम पावसाची शक्यता — साठवण कोरडी ठेवा"
              : lang === "hi"
                ? "अगले 24 घंटे हल्की बारिश की संभावना — स्टॉक सूखा रखें"
                : "Moderate 24h rain risk — keep stored stock dry if waiting"
            : lang === "mr"
              ? "पुढील 24 तासांत पावसाचा धोका कमी — चांगला भाव मिळण्यासाठी 1–2 दिवस थांबता येते"
              : lang === "hi"
                ? "अगले 24 घंटे बारिश का ख़तरा कम — बेहतर भाव के लिए थोड़ा इंतज़ार सुरक्षित"
                : "Low 24h rain risk — weather does not force a rushed sale today",
      );
    }

    return { verdict: computedVerdict, markerPct: clamped, bullets: items };
  }, [market, weather, lang]);

  const badgeTone =
    verdict === "SELL"
      ? "border-emerald-600/25 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300"
      : verdict === "WATCH"
        ? "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300"
        : "border-zinc-500/25 bg-zinc-500/10 text-zinc-800 dark:border-zinc-400/25 dark:bg-zinc-400/15 dark:text-zinc-200";

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 shadow-[0_6px_22px_-16px_rgba(0,0,0,0.12)] dark:border-white/[0.09] dark:bg-[#0B0F0D] dark:shadow-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-6 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            <Scale className="size-3.5" />
          </span>
          <p className="text-[12.5px] font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6]">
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

      {/* 3-zone visual gauge */}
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
        <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
          <span className={verdict === "HOLD" ? "text-[#111827] dark:text-white" : ""}>HOLD</span>
          <span className={verdict === "WATCH" ? "text-amber-700 dark:text-amber-300" : ""}>
            WATCH
          </span>
          <span className={verdict === "SELL" ? "text-emerald-700 dark:text-emerald-300" : ""}>
            SELL
          </span>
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

      {market.latestDate && (
        <div className="mt-2.5 flex items-center gap-1.5 border-t border-black/[0.05] pt-2 text-[11px] text-[#6B7280] dark:border-white/[0.06] dark:text-[#9CA3AF]">
          <CalendarClock className="size-3 shrink-0" />
          <span>
            {market.summary.commodity} · APMC data {market.latestDate}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * 2. Interactive Net Profit & Quantity Slider Card (5q – 100q)
 * Dynamically recalculates Gross, Fuel Transport, and Net in Hand across top markets with zero LLM call.
 */
function MitraNetSliderCard({
  market,
  initialQuintals,
  lang,
}: {
  market: OkMarketData;
  initialQuintals: number;
  lang: Lang;
}) {
  const [quintals, setQuintals] = useState(initialQuintals);

  const ranked = useMemo(() => {
    const computed = market.rows.slice(0, 5).map((row: MitraMarketRow) => {
      const gross = Math.round(row.modal * quintals);
      let transportCost: number | null = null;
      if (row.km !== null) {
        try {
          transportCost = Math.round(
            estimateFuelTransport({
              distanceKm: row.km,
              quintals,
              vehicleId: "pickup",
              fuelPricePerLitre: 91.5,
            }).totalCost,
          );
        } catch {
          transportCost = row.fuel20q !== null ? Math.round((row.fuel20q / 20) * quintals) : null;
        }
      }
      const net = transportCost !== null ? Math.max(0, gross - transportCost) : gross;
      return {
        row,
        gross,
        transportCost,
        net,
      };
    });

    computed.sort((a, b) => b.net - a.net);
    return computed.slice(0, 3);
  }, [market.rows, quintals]);

  if (ranked.length < 2) return null;

  const leader = ranked[0]!;
  const runnerUp = ranked[1]!;
  const edgeDelta = leader.net - runnerUp.net;

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 shadow-[0_6px_22px_-16px_rgba(0,0,0,0.12)] dark:border-white/[0.09] dark:bg-[#0B0F0D] dark:shadow-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-6 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            <SlidersHorizontal className="size-3.5" />
          </span>
          <div>
            <p className="text-[12.5px] font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6]">
              {lang === "mr"
                ? "निव्वळ नफा कॅल्क्युलेटर"
                : lang === "hi"
                  ? "शुद्ध लाभ कैलकुलेटर"
                  : "Net in Hand Calculator"}
            </p>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              {market.summary.commodity} · {ranked.length} top markets
            </p>
          </div>
        </div>

        <span className="rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-bold tabular-nums text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300">
          {quintals} q
        </span>
      </div>

      {/* Quantity slider */}
      <div className="mt-3">
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          value={quintals}
          onChange={(e) => setQuintals(Number(e.target.value))}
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

      {/* Top 3 live net comparisons */}
      <div className="mt-3 space-y-2">
        {ranked.map((item, idx) => {
          const isBest = idx === 0;
          return (
            <div
              key={`${item.row.market}-${item.row.variety ?? idx}`}
              className={`rounded-xl border px-3 py-2 transition-colors ${
                isBest
                  ? "border-emerald-600/30 bg-emerald-500/[0.06] dark:border-emerald-400/30 dark:bg-emerald-400/[0.08]"
                  : "border-black/[0.06] bg-black/[0.015] dark:border-white/[0.07] dark:bg-white/[0.02]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {item.row.market}
                    </p>
                    {isBest && (
                      <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-white dark:bg-emerald-400 dark:text-black">
                        #1 Net
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                    {formatInr(item.row.modal)}/q (~₹{item.row.perKg}/kg)
                    {item.row.km !== null ? ` · ${item.row.km} km` : ""}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-[14px] font-bold tabular-nums text-[#111827] dark:text-white">
                    {formatInr(item.net)}
                  </p>
                  <p className="text-[10.5px] tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                    {item.transportCost !== null
                      ? `-${formatInr(item.transportCost)} fuel`
                      : "Gross est."}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {edgeDelta > 0 && (
        <p className="mt-2.5 text-[11px] text-[#4B5563] dark:text-[#9CA3AF]">
          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
            +{formatInr(edgeDelta)}
          </span>{" "}
          {lang === "mr"
            ? `${leader.row.market} मध्ये ${runnerUp.row.market} पेक्षा जास्त निव्वळ नफा (${quintals}q साठी)`
            : lang === "hi"
              ? `${leader.row.market} में ${runnerUp.row.market} से ज़्यादा शुद्ध लाभ (${quintals}q पर)`
              : `more net in ${leader.row.market} vs ${runnerUp.row.market} for ${quintals}q`}
        </p>
      )}
    </div>
  );
}

/**
 * 3. 24-Hour Spray-Window Timeline Bar
 * Horizontal color-coded 24h bar with interactive slot inspection.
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
    <div className="rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 shadow-[0_6px_22px_-16px_rgba(0,0,0,0.12)] dark:border-white/[0.09] dark:bg-[#0B0F0D] dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-6 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            <Droplets className="size-3.5" />
          </span>
          <div>
            <p className="text-[12.5px] font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6]">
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
            {lang === "mr" ? "उत्तम वेळ: " : lang === "hi" ? "बेहतर समय: " : "Best: "}
            {weather.bestSprayWindow}
          </span>
        )}
      </div>

      {/* Horizontal 24h color-coded timeline */}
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

        {/* Selected slot telemetry */}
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
                  ? lang === "mr"
                    ? "सुरक्षित"
                    : lang === "hi"
                      ? "सुरक्षित"
                      : "Safe to spray"
                  : activeSlot.status === "caution"
                    ? lang === "mr"
                      ? "सावधगिरी"
                      : lang === "hi"
                        ? "सावधानी"
                        : "Marginal / breezy"
                    : lang === "mr"
                      ? "टाळा"
                      : lang === "hi"
                        ? "टालें"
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

        {/* Compact legend */}
        <div className="mt-2 flex items-center gap-3 text-[10.5px] text-[#6B7280] dark:text-[#9CA3AF]">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-emerald-500" />
            {lang === "mr" ? "सुरक्षित" : lang === "hi" ? "सुरक्षित" : "Safe"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-amber-400" />
            {lang === "mr" ? "वारा/सावध" : lang === "hi" ? "हवा/सावधान" : "Marginal"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-rose-500" />
            {lang === "mr"
              ? "पाऊस/तेज वारा"
              : lang === "hi"
                ? "बारिश/तेज़ हवा"
                : "Rain / high wind"}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * 4. Source Freshness Footer + wrapper for all inline data artifacts.
 */
export function MitraInlineCards({
  parts,
  userPrompt,
  lang,
}: {
  parts: UIMessage["parts"];
  userPrompt: string;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();
  const artifacts = useMemo(() => extractToolArtifacts(parts), [parts]);
  const showDecision = Boolean(artifacts.market && isSellHoldQuestion(userPrompt));
  const showSlider = Boolean(artifacts.market && artifacts.market.rows.length >= 2);
  const showSpray = Boolean(artifacts.weather && artifacts.weather.sprayTimeline.length > 0);
  const initialQty = useMemo(() => parseRequestedQuintals(userPrompt), [userPrompt]);

  if (!showDecision && !showSlider && !showSpray && !artifacts.market && !artifacts.weather) {
    return null;
  }

  const freshnessParts: string[] = [];
  if (artifacts.market) {
    freshnessParts.push(
      `APMC Market Data${artifacts.market.latestDate ? ` · Updated ${artifacts.market.latestDate}` : ""}`,
    );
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
      {showDecision && artifacts.market && (
        <MitraDecisionMeterCard market={artifacts.market} weather={artifacts.weather} lang={lang} />
      )}
      {showSlider && artifacts.market && (
        <MitraNetSliderCard market={artifacts.market} initialQuintals={initialQty} lang={lang} />
      )}
      {showSpray && artifacts.weather && (
        <MitraSprayTimelineCard weather={artifacts.weather} lang={lang} />
      )}

      {freshnessParts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-[#6B7280] dark:text-[#8E9B94]">
          <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-black/[0.02] px-2.5 py-0.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <Compass className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{freshnessParts.join("  •  ")}</span>
          </span>
        </div>
      )}
    </motion.div>
  );
}

/**
 * 5. Dynamic Follow-Up Suggestion Chips
 * Contextual next steps derived directly from real tool outputs & conversation language.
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
    // Skip follow-up chips on very short casual greetings
    const artifacts = extractToolArtifacts(parts);
    const hasTools = Boolean(artifacts.market || artifacts.weather);
    if (!hasTools && assistantText.trim().length < 90) return [];

    const out: Array<{ label: string; prompt: string }> = [];

    if (artifacts.market) {
      const top1 = artifacts.market.rows[0]?.market;
      const top2 = artifacts.market.rows[1]?.market;
      const crop = artifacts.market.summary.commodity;

      if (top1 && top2) {
        out.push({
          label:
            lang === "mr"
              ? `${top1} vs ${top2} निव्वळ तुलना`
              : lang === "hi"
                ? `${top1} vs ${top2} शुद्ध तुलना`
                : `Compare ${top1} vs ${top2} net`,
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

    // Add language switch chip if room
    if (out.length < 3) {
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
    <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {chips.map((chip) => (
        <button
          key={chip.label}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(chip.prompt)}
          className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all hover:border-emerald-600/35 hover:bg-emerald-500/[0.05] hover:text-emerald-800 active:scale-[0.97] disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#E5E7EB] dark:hover:border-emerald-400/35 dark:hover:bg-emerald-400/[0.08] dark:hover:text-emerald-300"
        >
          <TrendingUp className="size-3 shrink-0 text-emerald-600/80 dark:text-emerald-400/80" />
          <span>{chip.label}</span>
          <ArrowRight className="size-3 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5" />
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
    lines.push(
      `*MarketMitra — ${market.summary.commodity} Market Rates*${
        market.latestDate ? ` (${market.latestDate})` : ""
      }`,
    );
    for (const row of market.rows.slice(0, 4)) {
      lines.push(
        `• ${row.market}: ${formatInr(row.modal)}/quintal (~₹${row.perKg}/kg)${
          row.variety ? ` · ${row.variety}` : ""
        }`,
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

  // Strip heavy markdown syntax for crisp WhatsApp readability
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
