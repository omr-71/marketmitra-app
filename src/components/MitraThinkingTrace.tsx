import type { UIMessage } from "ai";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  CloudSun,
  Database,
  FileCheck2,
  Landmark,
  MapPin,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Lang } from "@/lib/crops";
import { useReducedMotion } from "@/lib/motion";
import { normalizeIndianPlaceName } from "@/lib/place-normalize";

export type ToolTraceStep = {
  id: string;
  toolName: string;
  runningLabel: string;
  doneLabel: string;
  badge: string | null;
  sourceLabel: string | null;
  timestampLabel: string | null;
  subStep: { label: string; badge: string | null } | null;
  done: boolean;
  isError: boolean;
  sourceKind: "market" | "weather" | "scheme" | "scan" | "brand" | "other";
};

export type ExtractedThinkingTrace = {
  steps: ToolTraceStep[];
  hasRunningTool: boolean;
  hasContent: boolean;
};

function readString(obj: unknown, key: string): string {
  if (!obj || typeof obj !== "object") return "";
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === "string" ? val.trim() : "";
}

function readRecord(obj: unknown, key: string): Record<string, unknown> | null {
  if (!obj || typeof obj !== "object") return null;
  const val = (obj as Record<string, unknown>)[key];
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function readArrayLength(obj: unknown, key: string): number | null {
  if (!obj || typeof obj !== "object") return null;
  const val = (obj as Record<string, unknown>)[key];
  return Array.isArray(val) ? val.length : null;
}

function readNumber(obj: unknown, key: string): number | null {
  if (!obj || typeof obj !== "object") return null;
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function formatRupeeCompact(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.max(80, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function buildStepFromTool(
  toolName: string,
  input: unknown,
  output: unknown,
  done: boolean,
  isError: boolean,
  id: string,
  lang: Lang,
): ToolTraceStep {
  const outOk =
    output && typeof output === "object"
      ? (output as Record<string, unknown>)["ok"] !== false &&
        !("error" in (output as Record<string, unknown>))
      : true;
  const failed = isError || (done && !outOk);

  if (toolName === "get_mandi_prices") {
    const commodity = readString(input, "commodity") || "crop";
    const district = normalizeIndianPlaceName(readString(input, "district"));
    const state = normalizeIndianPlaceName(readString(input, "state"));
    const place = district || state;
    const target = [place, commodity].filter(Boolean).join(" ");

    const rowsCount = readArrayLength(output, "rows");
    const summary = readRecord(output, "summary");
    const totalMarkets = readNumber(summary, "totalMarkets") ?? rowsCount;
    const topModal = readNumber(summary, "topModal");
    const bestNetMarket = normalizeIndianPlaceName(readString(summary, "bestNet20qMarket"));
    const bestNetInr = readNumber(summary, "bestNet20qInr");
    const latestDate = readString(output, "latestDate") || null;
    const source = readString(output, "source") || "AGMARKNET APMC";

    const runningLabel =
      lang === "mr"
        ? `${target} बाजारभाव तपासत आहे`
        : lang === "hi"
          ? `${target} बाज़ार भाव देख रहा है`
          : `Looking up ${place ? `${place} & nearby ` : ""}${commodity} markets`;

    const doneLabel = failed
      ? lang === "mr"
        ? `${target} बाजारभाव उपलब्ध नाहीत`
        : lang === "hi"
          ? `${target} बाज़ार भाव उपलब्ध नहीं`
          : `No live ${target} market rows found`
      : totalMarkets && totalMarkets > 0
        ? lang === "mr"
          ? `${totalMarkets} ${target} बाजार नोंदी मिळाल्या`
          : lang === "hi"
            ? `${totalMarkets} ${target} बाज़ार रिकॉर्ड मिले`
            : `Found ${totalMarkets} ${target} market ${totalMarkets === 1 ? "record" : "records"}`
        : lang === "mr"
          ? `${target} बाजारभाव तपासले`
          : lang === "hi"
            ? `${target} बाज़ार भाव जाँचे`
            : `Checked ${target} market rates`;

    const badge = !failed && topModal ? `Top ${formatRupeeCompact(topModal)}/q` : null;

    const subStep =
      done && !failed && bestNetMarket && bestNetInr
        ? {
            label:
              lang === "mr"
                ? "वाहतूक खर्चासह निव्वळ नफा तुलना"
                : lang === "hi"
                  ? "परिवहन घटाकर शुद्ध लाभ तुलना"
                  : "Compared net profit after transport",
            badge: `Best: ${bestNetMarket}`,
          }
        : null;

    return {
      id,
      toolName,
      runningLabel,
      doneLabel,
      badge,
      sourceLabel: source,
      timestampLabel: latestDate ? `Updated ${latestDate}` : null,
      subStep,
      done,
      isError: failed,
      sourceKind: "market",
    };
  }

  if (toolName === "get_weather") {
    const reqPlace = normalizeIndianPlaceName(
      readString(input, "place") || readString(input, "district"),
    );
    const outPlace = normalizeIndianPlaceName(readString(output, "location"));
    const displayPlace = outPlace || reqPlace;
    const bestWindow = readString(output, "bestSprayWindow");
    const rainRisk = readString(output, "rainRisk24h");
    const source = readString(output, "source") || "Open-Meteo Forecast";

    const runningLabel =
      lang === "mr"
        ? `${displayPlace ? `${displayPlace} ` : ""}24 तासांचा पाऊस व वारा तपासत आहे`
        : lang === "hi"
          ? `${displayPlace ? `${displayPlace} ` : ""}24 घंटे की बारिश और हवा देख रहा है`
          : `Checking 24h rain & wind${displayPlace ? ` for ${displayPlace}` : ""}`;

    const doneLabel = failed
      ? lang === "mr"
        ? "हवामान माहिती मिळाली नाही"
        : lang === "hi"
          ? "मौसम जानकारी नहीं मिली"
          : "Weather service unavailable"
      : lang === "mr"
        ? `${displayPlace ? `${displayPlace} ` : ""}24 तासांचा अंदाज तयार`
        : lang === "hi"
          ? `${displayPlace ? `${displayPlace} ` : ""}24 घंटे का पूर्वानुमान तैयार`
          : `24h forecast ready${displayPlace ? ` · ${displayPlace}` : ""}`;

    const badge =
      !failed && bestWindow ? bestWindow : !failed && rainRisk ? `${rainRisk} rain risk` : null;

    return {
      id,
      toolName,
      runningLabel,
      doneLabel,
      badge,
      sourceLabel: source,
      timestampLabel: "Live IST",
      subStep: null,
      done,
      isError: failed,
      sourceKind: "weather",
    };
  }

  if (toolName === "get_schemes") {
    const query = readString(input, "query");
    const count = readArrayLength(output, "schemes");

    return {
      id,
      toolName,
      runningLabel:
        lang === "mr"
          ? query
            ? `"${query}" सरकारी योजना तपासत आहे`
            : "सरकारी योजना तपासत आहे"
          : lang === "hi"
            ? query
              ? `"${query}" सरकारी योजनाएँ देख रहा है`
              : "सरकारी योजनाएँ देख रहा है"
            : query
              ? `Checking "${query}" scheme eligibility`
              : "Checking government scheme catalog",
      doneLabel:
        count !== null
          ? lang === "mr"
            ? `${count} सरकारी योजना मिळाल्या`
            : lang === "hi"
              ? `${count} सरकारी योजनाएँ मिलीं`
              : `Found ${count} matching ${count === 1 ? "scheme" : "schemes"}`
          : "Checked farmer schemes",
      badge: count !== null ? `${count} listed` : null,
      sourceLabel: "Official Schemes",
      timestampLabel: null,
      subStep: null,
      done,
      isError: failed,
      sourceKind: "scheme",
    };
  }

  if (toolName === "get_crop_diagnosis_history") {
    const count = readArrayLength(output, "scans");
    return {
      id,
      toolName,
      runningLabel:
        lang === "mr"
          ? "मागील पीक तपासणी नोंदी पाहत आहे"
          : lang === "hi"
            ? "पिछली फसल जाँच रिपोर्ट देख रहा है"
            : "Reading saved crop scan history",
      doneLabel:
        count !== null
          ? count > 0
            ? `Loaded ${count} saved crop ${count === 1 ? "scan" : "scans"}`
            : "No saved crop scans found"
          : "Checked crop scan history",
      badge: count && count > 0 ? `${count} saved` : null,
      sourceLabel: "Crop Scan History",
      timestampLabel: null,
      subStep: null,
      done,
      isError: failed,
      sourceKind: "scan",
    };
  }

  if (toolName === "get_vionly_company_knowledge") {
    return {
      id,
      toolName,
      runningLabel: "Checking MarketMitra details",
      doneLabel: "Verified MarketMitra details",
      badge: null,
      sourceLabel: "MarketMitra",
      timestampLabel: null,
      subStep: null,
      done,
      isError: failed,
      sourceKind: "brand",
    };
  }

  return {
    id,
    toolName,
    runningLabel: "Checking live farm data",
    doneLabel: "Checked live farm data",
    badge: null,
    sourceLabel: "Live Data",
    timestampLabel: null,
    subStep: null,
    done,
    isError: failed,
    sourceKind: "other",
  };
}

/**
 * Extracts strictly authentic tool-execution steps (NEVER raw model scratchpad
 * or internal tool names). Returns empty when zero tools ran (casual greetings).
 */
export function extractRealThinkingTrace(
  parts: UIMessage["parts"],
  lang: Lang,
): ExtractedThinkingTrace {
  const steps: ToolTraceStep[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i] as Record<string, unknown> | undefined;
    if (!part || typeof part["type"] !== "string") continue;

    const isNamedTool = part["type"].startsWith("tool-");
    const isDynamicTool = part["type"] === "dynamic-tool";
    if (!isNamedTool && !isDynamicTool) continue;

    const toolName = isNamedTool
      ? part["type"].slice("tool-".length)
      : typeof part["toolName"] === "string"
        ? part["toolName"]
        : "tool";
    const state = typeof part["state"] === "string" ? part["state"] : "";
    const done = state === "output-available" || state === "output-error";
    const isError = state === "output-error";
    const id =
      typeof part["toolCallId"] === "string" && part["toolCallId"]
        ? part["toolCallId"]
        : `${toolName}-${i}`;

    steps.push(buildStepFromTool(toolName, part["input"], part["output"], done, isError, id, lang));
  }

  const hasRunningTool = steps.some((s) => !s.done);

  return {
    steps,
    hasRunningTool,
    hasContent: steps.length > 0,
  };
}

function SourcePillIcon({ kind }: { kind: ToolTraceStep["sourceKind"] }) {
  switch (kind) {
    case "market":
      return <TrendingUp className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "weather":
      return <CloudSun className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "scheme":
      return <Landmark className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "scan":
      return <FileCheck2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    default:
      return <Database className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
}

function sourcePillName(step: ToolTraceStep, lang: Lang): string {
  if (step.sourceKind === "market") {
    return lang === "mr" ? "APMC ताजे भाव" : lang === "hi" ? "APMC लाइव भाव" : "APMC Live Rates";
  }
  if (step.sourceKind === "weather") {
    return lang === "mr" ? "हवामान अंदाज" : lang === "hi" ? "मौसम पूर्वानुमान" : "Weather Forecast";
  }
  if (step.sourceKind === "scheme") {
    return lang === "mr" ? "सरकारी योजना" : lang === "hi" ? "सरकारी योजनाएँ" : "Official Schemes";
  }
  if (step.sourceKind === "scan") {
    return lang === "mr" ? "पीक स्कॅन नोंदी" : lang === "hi" ? "फसल स्कैन रिकॉर्ड" : "Crop Scans";
  }
  return step.sourceLabel ?? "Live Source";
}

function OrbitMicroRing({ active }: { active: boolean }) {
  if (!active) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
      >
        <Check className="size-2.5" strokeWidth={2.75} />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className="relative inline-flex size-4 shrink-0 items-center justify-center"
    >
      <svg viewBox="0 0 18 18" className="mm-orbit-ring size-4" fill="none">
        <circle
          cx="9"
          cy="9"
          r="7"
          stroke="currentColor"
          strokeWidth="1.6"
          className="text-emerald-500/20 dark:text-emerald-400/20"
        />
        <path
          d="M9 2 A7 7 0 0 1 16 9"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          className="text-emerald-600 dark:text-emerald-400"
        />
      </svg>
      <span className="absolute size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
    </span>
  );
}

export function MitraThinkingTrace({
  parts,
  isStreaming,
  hasBody,
  lang,
  profileSummary,
}: {
  parts: UIMessage["parts"];
  isStreaming: boolean;
  hasBody: boolean;
  lang: Lang;
  profileSummary?: string | null;
}) {
  const reducedMotion = useReducedMotion();
  const trace = useMemo(() => extractRealThinkingTrace(parts, lang), [parts, lang]);
  const [expanded, setExpanded] = useState(false);
  const [userToggled, setUserToggled] = useState(false);

  // Track real per-step start/end timings without re-rendering when settled
  const timingsRef = useRef<Map<string, { start: number; end?: number }>>(new Map());
  const traceStartRef = useRef<number | null>(null);
  const traceEndRef = useRef<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const isThinkingActive = isStreaming && (trace.hasRunningTool || !hasBody);

  // Record real timestamps whenever steps appear or finish
  const now = Date.now();
  if (trace.hasContent && traceStartRef.current === null) {
    traceStartRef.current = now;
  }
  for (const step of trace.steps) {
    const existing = timingsRef.current.get(step.id);
    if (!existing) {
      timingsRef.current.set(step.id, { start: now, ...(step.done ? { end: now } : {}) });
    } else if (step.done && existing.end === undefined) {
      existing.end = now;
    }
  }
  if (!isThinkingActive && trace.hasContent && traceEndRef.current === null) {
    traceEndRef.current = now;
  }

  // Smooth elapsed timer strictly while active
  useEffect(() => {
    if (!isThinkingActive || !trace.hasContent) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [isThinkingActive, trace.hasContent]);

  // Expand live step rail while actively fetching tools, auto-collapse smoothly once body arrives/settles
  useEffect(() => {
    if (userToggled) return;
    if (isThinkingActive && trace.hasRunningTool) {
      setExpanded(true);
    } else if (!isThinkingActive || hasBody) {
      setExpanded(false);
    }
  }, [isThinkingActive, trace.hasRunningTool, hasBody, userToggled]);

  // NEVER show thinking trace on simple casual turns where zero live tools ran
  if (!trace.hasContent) return null;

  const activeStep = [...trace.steps].reverse().find((s) => !s.done) ?? null;
  const lastStep = trace.steps[trace.steps.length - 1] ?? null;

  const totalElapsedMs =
    traceStartRef.current !== null
      ? Math.max(
          100,
          (isThinkingActive ? nowTick : (traceEndRef.current ?? nowTick)) - traceStartRef.current,
        )
      : null;

  const sourceCount = trace.steps.length;
  const settledSummary =
    lang === "mr"
      ? `${sourceCount} थेट ${sourceCount === 1 ? "स्रोत" : "स्रोत"} तपासले`
      : lang === "hi"
        ? `${sourceCount} लाइव स्रोत जाँचे`
        : `Checked ${sourceCount} ${sourceCount === 1 ? "source" : "sources"}`;

  const headline = isThinkingActive
    ? activeStep?.runningLabel || lastStep?.doneLabel || settledSummary
    : settledSummary;

  // Unique source pills shown in settled compact strip
  const uniqueSources: ToolTraceStep[] = [];
  const seenKinds = new Set<string>();
  for (const step of trace.steps) {
    if (!step.isError && !seenKinds.has(step.sourceKind)) {
      seenKinds.add(step.sourceKind);
      uniqueSources.push(step);
    }
  }

  return (
    <div className="mb-3 w-full">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setUserToggled(true);
            setExpanded((prev) => !prev);
          }}
          aria-expanded={expanded}
          className="group inline-flex max-w-full items-center gap-2 rounded-full border border-black/[0.08] bg-white/90 px-3 py-1.5 text-left text-[12px] font-medium text-[#374151] shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-md transition-colors hover:border-emerald-600/30 hover:bg-emerald-500/[0.04] dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#D1D5DB] dark:hover:border-emerald-400/30 dark:hover:bg-emerald-400/[0.08]"
        >
          <OrbitMicroRing active={isThinkingActive} />
          <span
            className={`min-w-0 truncate ${
              isThinkingActive ? "mm-thinking-shimmer font-semibold" : ""
            }`}
          >
            {headline}
          </span>
          {totalElapsedMs !== null && (
            <span className="shrink-0 text-[11px] font-normal tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
              · {formatDurationMs(totalElapsedMs)}
            </span>
          )}
          <ChevronDown
            className={`size-3.5 shrink-0 text-[#6B7280] transition-transform duration-200 dark:text-[#9CA3AF] ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </button>

        {/* Compact clickable Source Pills in settled state */}
        {!isThinkingActive &&
          uniqueSources.map((step) => (
            <button
              key={`pill-${step.id}`}
              type="button"
              onClick={() => {
                setUserToggled(true);
                setExpanded((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/15 bg-emerald-500/[0.06] px-2.5 py-1 text-[11px] font-medium text-[#065F46] transition-colors hover:bg-emerald-500/[0.12] dark:border-emerald-400/20 dark:bg-emerald-400/[0.09] dark:text-[#A7F3D0] dark:hover:bg-emerald-400/[0.16]"
            >
              <SourcePillIcon kind={step.sourceKind} />
              <span>{sourcePillName(step, lang)}</span>
            </button>
          ))}

        {!isThinkingActive && profileSummary && (
          <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.07] bg-black/[0.025] px-2.5 py-1 text-[11px] font-medium text-[#4B5563] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#9CA3AF]">
            <MapPin className="size-2.5 shrink-0 opacity-75" />
            <span>{profileSummary}</span>
          </span>
        )}
      </div>

      {/* Animated expanding vertical step rail */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="mitra-step-rail"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-2xl border border-black/[0.07] bg-white/95 px-3.5 py-3 shadow-[0_6px_20px_-14px_rgba(0,0,0,0.12)] backdrop-blur-md dark:border-white/[0.09] dark:bg-[#0B0F0D]/95 dark:shadow-none">
              <ol className="relative space-y-2.5 before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-[1.5px] before:bg-gradient-to-b before:from-emerald-500/40 before:via-emerald-500/20 before:to-transparent">
                {trace.steps.map((step) => {
                  const t = timingsRef.current.get(step.id);
                  const stepMs =
                    t && t.end !== undefined ? t.end - t.start : t ? nowTick - t.start : null;

                  return (
                    <li key={step.id} className="relative pl-6">
                      <span
                        aria-hidden="true"
                        className={`absolute top-0.5 left-0 flex size-4 items-center justify-center rounded-full border ${
                          step.isError
                            ? "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : step.done
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "border-emerald-500/50 bg-emerald-500/10"
                        }`}
                      >
                        {step.isError ? (
                          <AlertCircle className="size-2.5" />
                        ) : step.done ? (
                          <Check className="size-2.5" strokeWidth={2.75} />
                        ) : (
                          <span className="size-1.5 animate-pulse rounded-full bg-emerald-500 dark:bg-emerald-400" />
                        )}
                      </span>

                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <span
                          className={`text-[12.5px] leading-snug ${
                            !step.done
                              ? "mm-thinking-shimmer font-medium"
                              : "font-medium text-[#111827] dark:text-[#F3F4F6]"
                          }`}
                        >
                          {step.done ? step.doneLabel : step.runningLabel}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {step.badge && (
                            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
                              {step.badge}
                            </span>
                          )}
                          {stepMs !== null && (
                            <span className="text-[10.5px] tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                              {formatDurationMs(stepMs)}
                            </span>
                          )}
                        </div>
                      </div>

                      {step.done && (step.sourceLabel || step.timestampLabel) && (
                        <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                          {[step.sourceLabel, step.timestampLabel].filter(Boolean).join(" · ")}
                        </p>
                      )}

                      {step.subStep && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-600/12 bg-emerald-500/[0.04] px-2.5 py-1.5 text-[11.5px] dark:border-emerald-400/15 dark:bg-emerald-400/[0.06]">
                          <span className="text-[#374151] dark:text-[#D1D5DB]">
                            {step.subStep.label}
                          </span>
                          {step.subStep.badge && (
                            <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-300">
                              {step.subStep.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
