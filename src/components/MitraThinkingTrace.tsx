import type { UIMessage } from "ai";
import {
  AlertCircle,
  BellRing,
  Check,
  ChevronDown,
  CloudSun,
  Database,
  ExternalLink,
  FileCheck2,
  Globe2,
  Landmark,
  MapPin,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Lang } from "@/lib/crops";
import { normalizeIndianPlaceName } from "@/lib/place-normalize";

export type WebDomainLink = {
  domain: string;
  url: string;
  title: string;
  snippet?: string;
  publishedAt?: string | null;
};

export type ToolTraceStep = {
  id: string;
  toolName: string;
  phaseTitle: string;
  runningLabel: string;
  doneLabel: string;
  searchQuery?: string | null;
  elapsedLabel?: string | null;
  badge: string | null;
  sourceLabel: string | null;
  timestampLabel: string | null;
  subStep: { label: string; badge: string | null } | null;
  webLinks: WebDomainLink[];
  contextLabel: string | null;
  done: boolean;
  isError: boolean;
  sourceKind: "market" | "weather" | "web" | "scheme" | "scan" | "founder" | "alert" | "other";
};

export type ExtractedThinkingTrace = {
  steps: ToolTraceStep[];
  hasRunningTool: boolean;
  hasContent: boolean;
  derivedContextLabel: string | null;
  webLinks: WebDomainLink[];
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

function formatApmcDisplayDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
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
    // Fall through to raw string
  }
  return trimmed;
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
    const commodity = readString(input, "commodity") || "Crop";
    const district = normalizeIndianPlaceName(readString(input, "district"));
    const state = normalizeIndianPlaceName(readString(input, "state"));
    const distanceOrigin = normalizeIndianPlaceName(readString(output, "distanceOrigin"));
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

    const contextPlace = distanceOrigin || district || state;
    const contextLabel = [commodity, contextPlace].filter(Boolean).join(" · ") || null;

    const phaseTitle =
      lang === "mr"
        ? "ताजे बाजारभाव तपासत आहे"
        : lang === "hi"
          ? "लाइव बाज़ार भाव जाँच रहा है"
          : "Checking live APMC markets";

    const runningLabel =
      lang === "mr"
        ? `${target} बाजार नोंदी शोधत आहे`
        : lang === "hi"
          ? `${target} बाज़ार रिकॉर्ड खोज रहा है`
          : `Looking up ${place ? `${place} & nearby ` : ""}${commodity} rates`;

    const doneLabel = failed
      ? lang === "mr"
        ? `${target} बाजारभाव उपलब्ध नाहीत`
        : lang === "hi"
          ? `${target} बाज़ार भाव उपलब्ध नहीं`
          : `No live ${target} APMC rows found`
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

    const hasModalFallback = Boolean(summary?.["hasModalFallback"]);
    const badge =
      !failed && topModal
        ? hasModalFallback
          ? `Top ${formatRupeeCompact(topModal)}/q (modal N/A)`
          : `Top ${formatRupeeCompact(topModal)}/q`
        : null;
    const formattedDate = formatApmcDisplayDate(latestDate);

    const subStep = null;

    return {
      id,
      toolName,
      phaseTitle,
      runningLabel,
      doneLabel,
      badge,
      sourceLabel: source,
      timestampLabel: formattedDate ? `Updated ${formattedDate}` : null,
      subStep,
      webLinks: [],
      contextLabel,
      done,
      isError: failed,
      sourceKind: "market",
    };
  }

  if (toolName === "research_web") {
    const query = readString(input, "query");
    const elapsedMs = readNumber(output, "elapsedMs");
    const rawResults =
      output &&
      typeof output === "object" &&
      Array.isArray((output as Record<string, unknown>)["results"])
        ? ((output as Record<string, unknown>)["results"] as Array<Record<string, unknown>>)
        : [];
    const seenUrls = new Set<string>();
    const webLinks: WebDomainLink[] = [];
    for (const r of rawResults) {
      const domain = typeof r["domain"] === "string" ? r["domain"].trim() : "";
      const url = typeof r["url"] === "string" ? r["url"].trim() : "";
      const title = typeof r["title"] === "string" ? r["title"].trim() : "";
      const snippet = typeof r["snippet"] === "string" ? r["snippet"].trim() : undefined;
      const publishedAt = typeof r["publishedAt"] === "string" ? r["publishedAt"].trim() : null;
      if (!domain || !url.startsWith("http")) continue;
      const normUrl = url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
      if (seenUrls.has(normUrl)) continue;
      seenUrls.add(normUrl);
      webLinks.push({ domain, url, title, ...(snippet ? { snippet } : {}), publishedAt });
      if (webLinks.length >= 5) break;
    }
    const elapsedLabel = elapsedMs && elapsedMs > 0 ? formatDurationMs(elapsedMs) : null;

    return {
      id,
      toolName,
      phaseTitle:
        lang === "mr"
          ? "वेब संशोधन सुरू आहे"
          : lang === "hi"
            ? "वेब रिसर्च जारी है"
            : "Searching live sources",
      runningLabel: query
        ? lang === "mr"
          ? `"${query}" माहिती शोधत आहे`
          : lang === "hi"
            ? `"${query}" पर ताज़ा जानकारी खोज रहा है`
            : `Searching "${query}"`
        : "Searching live sources…",
      doneLabel: failed
        ? "Live search unavailable right now"
        : webLinks.length > 0
          ? lang === "mr"
            ? `${webLinks.length} ताजे वेब स्रोत तपासले`
            : lang === "hi"
              ? `${webLinks.length} ताज़ा वेब स्रोत जाँचे`
              : `Read ${webLinks.length} verified ${webLinks.length === 1 ? "source" : "sources"}`
          : "Checked live web sources",
      searchQuery: query || null,
      elapsedLabel,
      badge: webLinks.length > 0 ? `${webLinks.length} web` : null,
      sourceLabel: "Live Web Research",
      timestampLabel: null,
      subStep: null,
      webLinks,
      contextLabel: null,
      done,
      isError: failed,
      sourceKind: "web",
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

    return {
      id,
      toolName,
      phaseTitle:
        lang === "mr"
          ? "हवामान अंदाज तपासत आहे"
          : lang === "hi"
            ? "मौसम पूर्वानुमान जाँच रहा है"
            : "Checking 24h weather",
      runningLabel:
        lang === "mr"
          ? `${displayPlace ? `${displayPlace} ` : ""}पाऊस व वारा तपासत आहे`
          : lang === "hi"
            ? `${displayPlace ? `${displayPlace} ` : ""}बारिश और हवा देख रहा है`
            : `Fetching rain & wind${displayPlace ? ` for ${displayPlace}` : ""}`,
      doneLabel: failed
        ? lang === "mr"
          ? "हवामान माहिती मिळाली नाही"
          : lang === "hi"
            ? "मौसम जानकारी नहीं मिली"
            : "Weather service unavailable"
        : lang === "mr"
          ? `${displayPlace ? `${displayPlace} ` : ""}24 तासांचा अंदाज तयार`
          : lang === "hi"
            ? `${displayPlace ? `${displayPlace} ` : ""}24 घंटे का पूर्वानुमान तैयार`
            : `24h forecast ready${displayPlace ? ` · ${displayPlace}` : ""}`,
      badge:
        !failed && bestWindow ? bestWindow : !failed && rainRisk ? `${rainRisk} rain risk` : null,
      sourceLabel: source,
      timestampLabel: "Live IST",
      subStep: null,
      webLinks: [],
      contextLabel: displayPlace || null,
      done,
      isError: failed,
      sourceKind: "weather",
    };
  }

  if (toolName === "lookup_founder_profile") {
    return {
      id,
      toolName,
      phaseTitle: "Checking founder details",
      runningLabel: "Fetching Om Labhade portfolio & details",
      doneLabel: "Verified founder profile",
      badge: "om-labhade.web.app",
      sourceLabel: "Founder Portfolio",
      timestampLabel: null,
      subStep: null,
      webLinks: [],
      contextLabel: null,
      done,
      isError: failed,
      sourceKind: "founder",
    };
  }

  if (toolName === "create_price_alert") {
    const crop = readString(input, "crop") || "crop";
    return {
      id,
      toolName,
      phaseTitle: "Preparing price alert",
      runningLabel: `Preparing ${crop} target price alert`,
      doneLabel: `Price alert ready for ${crop}`,
      badge: null,
      sourceLabel: "MarketMitra Alerts",
      timestampLabel: null,
      subStep: null,
      webLinks: [],
      contextLabel: null,
      done,
      isError: failed,
      sourceKind: "alert",
    };
  }

  if (toolName === "save_farm_memory") {
    return {
      id,
      toolName,
      phaseTitle: "Updating My Farm",
      runningLabel: "Saving your farm preferences",
      doneLabel: "Updated My Farm memory",
      badge: null,
      sourceLabel: "My Farm",
      timestampLabel: null,
      subStep: null,
      webLinks: [],
      contextLabel: null,
      done,
      isError: failed,
      sourceKind: "other",
    };
  }

  if (toolName === "get_schemes") {
    const query = readString(input, "query");
    const count = readArrayLength(output, "schemes");

    return {
      id,
      toolName,
      phaseTitle: "Checking farmer schemes",
      runningLabel: query
        ? `Checking "${query}" scheme eligibility`
        : "Checking government scheme catalog",
      doneLabel:
        count !== null
          ? `Found ${count} matching ${count === 1 ? "scheme" : "schemes"}`
          : "Checked farmer schemes",
      badge: count !== null ? `${count} listed` : null,
      sourceLabel: "Official Schemes",
      timestampLabel: null,
      subStep: null,
      webLinks: [],
      contextLabel: null,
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
      phaseTitle: "Reading crop scans",
      runningLabel: "Reading saved crop scan history",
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
      webLinks: [],
      contextLabel: null,
      done,
      isError: failed,
      sourceKind: "scan",
    };
  }

  return {
    id,
    toolName,
    phaseTitle: "Checking live data",
    runningLabel: "Checking live farm details",
    doneLabel: "Checked live farm details",
    badge: null,
    sourceLabel: "Live Data",
    timestampLabel: null,
    subStep: null,
    webLinks: [],
    contextLabel: null,
    done,
    isError: failed,
    sourceKind: "other",
  };
}

export function extractRealThinkingTrace(
  parts: UIMessage["parts"],
  lang: Lang,
): ExtractedThinkingTrace {
  const steps: ToolTraceStep[] = [];
  const webLinks: WebDomainLink[] = [];
  const seenDomains = new Set<string>();
  let marketContext: string | null = null;
  let weatherContext: string | null = null;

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

    const step = buildStepFromTool(
      toolName,
      part["input"],
      part["output"],
      done,
      isError,
      id,
      lang,
    );
    steps.push(step);

    if (step.sourceKind === "market" && step.contextLabel) marketContext = step.contextLabel;
    if (step.sourceKind === "weather" && step.contextLabel) weatherContext = step.contextLabel;

    for (const link of step.webLinks) {
      const normUrl = link.url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
      if (!seenDomains.has(normUrl)) {
        seenDomains.add(normUrl);
        webLinks.push(link);
      }
    }
  }

  return {
    steps,
    hasRunningTool: steps.some((s) => !s.done),
    hasContent: steps.length > 0,
    derivedContextLabel: marketContext || weatherContext || null,
    webLinks,
  };
}

function SourcePillIcon({ kind }: { kind: ToolTraceStep["sourceKind"] }) {
  switch (kind) {
    case "market":
      return <TrendingUp className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "weather":
      return <CloudSun className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "web":
      return <Globe2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "scheme":
      return <Landmark className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "scan":
      return <FileCheck2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "founder":
      return <UserCheck className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case "alert":
      return <BellRing className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />;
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
  if (step.sourceKind === "web") {
    return lang === "mr" ? "वेब संशोधन" : lang === "hi" ? "वेब रिसर्च" : "Web Research";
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

function sanitizeReasoningText(raw: string): string {
  const toolMap: Array<[RegExp, string]> = [
    [/\bget_mandi_prices\b/gi, "APMC market rates"],
    [/\bget_weather\b/gi, "weather forecast"],
    [/\bresearch_web\b/gi, "web sources"],
    [/\bget_schemes\b/gi, "government schemes"],
    [/\blookup_founder_profile\b/gi, "founder profile"],
    [/\bget_vionly_company_knowledge\b/gi, "company profile"],
    [/\bcreate_price_alert\b/gi, "price alert"],
    [/\bsave_farm_memory\b/gi, "farm profile"],
    [/\bget_crop_diagnosis_history\b/gi, "scan history"],
    [/\bAFMC\b/g, "APMC"],
  ];

  // Drop internal prompt-recital, tool-name debugging, and casing debate lines.
  const metaLineRe =
    /^(?:user\s+(?:asks|wants|is\s+asking|requested)|this\s+is\s+(?:a\s+)?casual|we\s+(?:need|should)\s+(?:to\s+)?call|let'?s\s+call|i(?:'ll|\s+will|\s+need\s+to)\s+call|should\s+district\s+be|should\s+i\s+pass|tool\s+['"`]?[a-z_]+['"`]?\s+likely|likely\s+includes|parameter(?:s)?\s*:|args?\s*:|always\s+call|do\s+not\s+append|never\s+append|persona\s*&|strict\s+guardrail|reply\s+in\s+1-2\s+lines)/i;

  const cleanedLines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return true;
      if (metaLineRe.test(line)) return false;
      if (/should\s+district\s+be\s+['"`]|tool\s+['"`]markets['"`]|json\s+key/i.test(line)) {
        return false;
      }
      return true;
    })
    .map((line) => {
      let next = line;
      for (const [pattern, replacement] of toolMap) {
        next = next.replace(pattern, replacement);
      }
      return next;
    });

  return cleanedLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function MitraThinkingTrace({
  parts,
  isStreaming,
  hasBody,
  lang,
}: {
  parts: UIMessage["parts"];
  isStreaming: boolean;
  hasBody: boolean;
  lang: Lang;
  profileSummary?: string | null;
}) {
  const trace = useMemo(() => extractRealThinkingTrace(parts, lang), [parts, lang]);
  const reasoningText = useMemo(() => {
    const chunks: string[] = [];
    for (const rawPart of parts) {
      const p = rawPart as Record<string, unknown> | undefined;
      if (p?.["type"] === "reasoning" && typeof p["text"] === "string" && p["text"].trim()) {
        const sanitized = sanitizeReasoningText(p["text"].trim());
        if (sanitized) chunks.push(sanitized);
      }
    }
    return chunks.join("\n\n").trim();
  }, [parts]);
  const hasRealReasoning = reasoningText.length > 0;
  // ALWAYS collapsed by default (Gemini-style). Only expands when the user taps "Show thinking".
  const [expanded, setExpanded] = useState(false);

  const hasAnyTrace = trace.hasContent || hasRealReasoning;
  // Keep timer running accurately until the FIRST answer token renders (never freeze at 1.5s while screen is blank!)
  const isThinkingActive = isStreaming && !hasBody;

  const startRef = useRef<number | null>(null);
  const endRef = useRef<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const now = Date.now();
  if (hasAnyTrace && startRef.current === null) startRef.current = now;
  if (!isThinkingActive && hasAnyTrace && endRef.current === null) endRef.current = now;

  useEffect(() => {
    if (!isThinkingActive || !hasAnyTrace) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [isThinkingActive, hasAnyTrace]);

  const elapsedSec =
    startRef.current !== null
      ? (
          Math.max(
            100,
            (isThinkingActive ? nowTick : (endRef.current ?? nowTick)) - startRef.current,
          ) / 1000
        ).toFixed(1)
      : null;

  // NEVER show thinking row on simple/casual turns with zero reasoning and zero tools.
  if (!hasAnyTrace) return null;

  // Exact count of unique verified URLs + non-web data tools (matches rendered source chips 1-to-1!)
  const uniqueWebCount = trace.webLinks.length;
  const nonWebStepCount = trace.steps.filter((s) => s.sourceKind !== "web").length;
  const sourceCount = uniqueWebCount + nonWebStepCount;

  const activeStep = [...trace.steps].reverse().find((s) => !s.done) ?? null;
  const activeLabel =
    activeStep?.runningLabel ||
    (uniqueWebCount > 0 && !hasBody
      ? lang === "mr"
        ? `${uniqueWebCount} स्रोत वाचत आहे…`
        : lang === "hi"
          ? `${uniqueWebCount} स्रोत पढ़ रहा है…`
          : `Reading ${uniqueWebCount} ${uniqueWebCount === 1 ? "source" : "sources"}…`
      : trace.steps.length > 0 && !hasBody
        ? lang === "mr"
          ? "उत्तर तयार करत आहे…"
          : lang === "hi"
            ? "जवाब तैयार कर रहा है…"
            : "Drafting answer…"
        : lang === "mr"
          ? "विचार करत आहे…"
          : lang === "hi"
            ? "सोच रहा है…"
            : "Thinking…");

  const showLabel =
    lang === "mr"
      ? expanded
        ? "विचार लपवा"
        : "विचार पहा"
      : lang === "hi"
        ? expanded
          ? "विचार छिपाएँ"
          : "विचार देखें"
        : elapsedSec
          ? `Thought for ${elapsedSec}s${sourceCount > 0 ? ` · ${sourceCount} ${sourceCount === 1 ? "source" : "sources"}` : ""}`
          : expanded
            ? "Hide thinking"
            : "Show thinking";

  return (
    <div className="mb-2.5 w-full">
      {isThinkingActive ? (
        <div className="inline-flex items-center gap-2 py-0.5">
          <span
            aria-hidden="true"
            className="mm-breath-dot size-[9px] shrink-0 rounded-full bg-[#059669] dark:bg-[#10B981]"
          />
          <span className="mm-thinking-shimmer text-[13px] font-medium leading-snug text-[#5D5D5D] dark:text-[#A3A3A3]">
            {activeLabel}
          </span>
          {elapsedSec && (
            <span className="text-[12px] font-normal tabular-nums text-[#6E6E6E] dark:text-[#9A9A9A]">
              {elapsedSec}s
            </span>
          )}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="group inline-flex items-center gap-1 py-0.5 text-left text-[13px] font-medium text-[#6E6E6E] transition-colors hover:text-[#0D0D0D] dark:text-[#9A9A9A] dark:hover:text-[#ECECEC]"
          >
            <span>{showLabel}</span>
            <ChevronDown
              className={`size-3.5 shrink-0 opacity-75 transition-transform duration-200 ${
                expanded ? "rotate-180" : "-rotate-90"
              }`}
            />
          </button>

          <div className="mm-reasoning-collapse" data-open={expanded ? "true" : "false"}>
            <div>
              <div className="mm-reasoning-rail mt-2 space-y-2 py-0.5 text-[12.5px] leading-[1.58] text-[#4F6257] dark:text-[#9BAEA3]">
                {trace.steps.length > 0 && (
                  <ul className="space-y-1.5">
                    {trace.steps.map((step) => (
                      <li key={step.id} className="space-y-1">
                        <div className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className={`mt-[7px] size-1.5 shrink-0 rounded-full ${
                              step.isError ? "bg-rose-500" : "bg-emerald-500/75"
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="font-medium text-[#2F3E36] dark:text-[#C7D6CE]">
                              {step.doneLabel}
                            </span>
                            {step.searchQuery ? (
                              <span className="text-[#5C6E64] dark:text-[#8CA095]">
                                {" "}
                                · “{step.searchQuery}”
                              </span>
                            ) : null}
                            {step.elapsedLabel ? (
                              <span className="tabular-nums text-[#6B7D73] dark:text-[#7D9186]">
                                {" "}
                                ({step.elapsedLabel})
                              </span>
                            ) : step.badge && step.sourceKind !== "web" ? (
                              ` (${step.badge})`
                            ) : null}
                          </span>
                        </div>
                        {step.webLinks.length > 0 && (
                          <div className="ml-3.5 space-y-1">
                            {step.webLinks.map((link) => (
                              <div key={link.url} className="flex flex-col">
                                <a
                                  href={link.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex w-fit items-center gap-1 text-[11.5px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                                >
                                  <Globe2 className="size-2.5 shrink-0" />
                                  <span>{link.domain}</span>
                                  {link.publishedAt ? (
                                    <span className="text-[#6B7D73] dark:text-[#7D9186]">
                                      · {link.publishedAt}
                                    </span>
                                  ) : null}
                                  <ExternalLink className="size-2.5 shrink-0 opacity-65" />
                                </a>
                                {link.snippet && link.snippet !== link.title ? (
                                  <p className="line-clamp-2 text-[11px] leading-[1.45] text-[#64746B] dark:text-[#84968C]">
                                    {link.snippet}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {hasRealReasoning && (
                  <p className="whitespace-pre-wrap border-t border-black/[0.06] pt-1.5 text-[12px] text-[#5C6E64] dark:border-white/[0.07] dark:text-[#90A398]">
                    {reasoningText}
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
