import type { UIMessage } from "ai";
import { Check, ChevronDown, Database, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { Lang } from "@/lib/crops";

type ToolTraceItem = {
  id: string;
  toolName: string;
  label: string;
  done: boolean;
  isError: boolean;
};

export type ExtractedThinkingTrace = {
  reasoningText: string;
  latestReasoningLine: string;
  isReasoningStreaming: boolean;
  tools: ToolTraceItem[];
  hasRunningTool: boolean;
  hasContent: boolean;
};

function readStringField(obj: unknown, key: string): string {
  if (!obj || typeof obj !== "object") return "";
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === "string" ? val.trim() : "";
}

function readRowCount(output: unknown): number | null {
  if (!output || typeof output !== "object") return null;
  const rows = (output as Record<string, unknown>)["rows"];
  if (Array.isArray(rows)) return rows.length;
  const schemes = (output as Record<string, unknown>)["schemes"];
  if (Array.isArray(schemes)) return schemes.length;
  const scans = (output as Record<string, unknown>)["scans"];
  if (Array.isArray(scans)) return scans.length;
  return null;
}

function formatRealToolLabel(
  toolName: string,
  input: unknown,
  output: unknown,
  done: boolean,
  lang: Lang,
): string {
  const count = done ? readRowCount(output) : null;

  if (toolName === "get_mandi_prices") {
    const commodity = readStringField(input, "commodity");
    const district = readStringField(input, "district");
    const state = readStringField(input, "state");
    const place = district || state;
    const target = [place, commodity].filter(Boolean).join(" ");
    if (done) {
      if (count !== null && count > 0) {
        if (lang === "mr") return `${target || "APMC"} चे ${count} बाजारभाव मिळाले`;
        if (lang === "hi") return `${target || "APMC"} के ${count} बाजारभाव मिले`;
        return `Fetched ${count} ${target || "APMC"} market rows`;
      }
      if (lang === "mr") return `${target || "APMC"} बाजारभाव तपासले`;
      if (lang === "hi") return `${target || "APMC"} बाजारभाव जाँचे`;
      return `Checked ${target || "APMC"} market prices`;
    }
    if (lang === "mr") return `${target || "APMC"} ताजे बाजारभाव आणत आहे`;
    if (lang === "hi") return `${target || "APMC"} ताज़ा बाजारभाव ला रहा है`;
    return `Fetching ${target || "APMC"} market rows`;
  }

  if (toolName === "get_weather") {
    if (done) {
      if (lang === "mr") return "हवामान व फवारणी वेळ तपासली";
      if (lang === "hi") return "मौसम और छिड़काव समय जाँचा";
      return "Checked 7-day forecast & spray window";
    }
    if (lang === "mr") return "हवामान व फवारणी वेळ पाहत आहे";
    if (lang === "hi") return "मौसम और छिड़काव समय देख रहा है";
    return "Checking forecast & spray window";
  }

  if (toolName === "get_schemes") {
    const query = readStringField(input, "query");
    if (done) {
      if (lang === "mr") return query ? `"${query}" योजना तपासल्या` : "सरकारी योजना तपासल्या";
      if (lang === "hi") return query ? `"${query}" योजनाएँ जाँचीं` : "सरकारी योजनाएँ जाँचीं";
      return query ? `Checked "${query}" schemes` : "Checked official farmer schemes";
    }
    if (lang === "mr") return query ? `"${query}" योजना शोधत आहे` : "सरकारी योजना शोधत आहे";
    if (lang === "hi") return query ? `"${query}" योजनाएँ खोज रहा है` : "सरकारी योजनाएँ खोज रहा है";
    return query ? `Looking up "${query}" schemes` : "Looking up official farmer schemes";
  }

  if (toolName === "get_crop_diagnosis_history") {
    if (done) {
      return lang === "mr"
        ? "मागील पीक तपासणी नोंदी पाहिल्या"
        : lang === "hi"
          ? "पिछली फसल जाँच रिपोर्ट देखी"
          : "Checked saved crop scan history";
    }
    return lang === "mr"
      ? "मागील पीक तपासणी नोंदी पाहत आहे"
      : lang === "hi"
        ? "पिछली फसल जाँच रिपोर्ट देख रहा है"
        : "Reading saved crop scan history";
  }

  if (toolName === "browser_search") {
    return done
      ? lang === "mr"
        ? "ऑनलाइन माहिती तपासली"
        : lang === "hi"
          ? "लाइव स्रोत जाँचे"
          : "Checked live web sources"
      : lang === "mr"
        ? "ऑनलाइन माहिती पाहत आहे"
        : lang === "hi"
          ? "लाइव स्रोत देख रहा है"
          : "Searching live web sources";
  }

  if (toolName === "get_vionly_company_knowledge") {
    return done ? "Checked MarketMitra details" : "Checking MarketMitra details";
  }

  return done
    ? `Completed ${toolName.replace(/_/g, " ")}`
    : `Running ${toolName.replace(/_/g, " ")}`;
}

function extractLatestReasoningSnippet(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  // Pick the most recent sentence/clause being reasoned so the single-line header reflects real live thought
  const chunks = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  const latest = chunks[chunks.length - 1] ?? cleaned;
  return latest.length > 110 ? `${latest.slice(0, 107).trimEnd()}…` : latest;
}

export function extractRealThinkingTrace(
  parts: UIMessage["parts"],
  lang: Lang,
): ExtractedThinkingTrace {
  const reasoningChunks: string[] = [];
  let isReasoningStreaming = false;
  const tools: ToolTraceItem[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i] as Record<string, unknown> | undefined;
    if (!part || typeof part["type"] !== "string") continue;

    if (part["type"] === "reasoning") {
      const txt = typeof part["text"] === "string" ? part["text"] : "";
      if (txt.trim()) {
        reasoningChunks.push(txt.trim());
      }
      if (part["state"] === "streaming") {
        isReasoningStreaming = true;
      }
      continue;
    }

    const isNamedTool = part["type"].startsWith("tool-");
    const isDynamicTool = part["type"] === "dynamic-tool";
    if (isNamedTool || isDynamicTool) {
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
      tools.push({
        id,
        toolName,
        label: formatRealToolLabel(toolName, part["input"], part["output"], done, lang),
        done,
        isError,
      });
    }
  }

  const reasoningText = reasoningChunks.join("\n\n").trim();
  const hasRunningTool = tools.some((t) => !t.done);

  return {
    reasoningText,
    latestReasoningLine: extractLatestReasoningSnippet(reasoningText),
    isReasoningStreaming,
    tools,
    hasRunningTool,
    hasContent: reasoningText.length > 0 || tools.length > 0,
  };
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
}) {
  const trace = useMemo(() => extractRealThinkingTrace(parts, lang), [parts, lang]);
  const [expanded, setExpanded] = useState(false);
  const [userToggled, setUserToggled] = useState(false);

  const isThinkingActive =
    isStreaming && (trace.isReasoningStreaming || trace.hasRunningTool || !hasBody);

  // Auto-collapse smoothly once the answer finishes (unless user explicitly opened it)
  useEffect(() => {
    if (!isThinkingActive && !userToggled) {
      setExpanded(false);
    }
  }, [isThinkingActive, userToggled]);

  if (!trace.hasContent) return null;

  const activeTool = [...trace.tools].reverse().find((t) => !t.done) ?? null;
  const lastTool = trace.tools[trace.tools.length - 1] ?? null;

  const doneSummaryLabel =
    trace.tools.length > 0
      ? lang === "mr"
        ? `विचार व ${trace.tools.length} थेट स्रोत`
        : lang === "hi"
          ? `विचार और ${trace.tools.length} लाइव स्रोत`
          : `Thought process · ${trace.tools.length} live ${trace.tools.length === 1 ? "source" : "sources"}`
      : lang === "mr"
        ? "विचार प्रक्रिया"
        : lang === "hi"
          ? "विचार प्रक्रिया"
          : "Thought process";

  const liveHeadline = isThinkingActive
    ? activeTool?.label || trace.latestReasoningLine || lastTool?.label || doneSummaryLabel
    : doneSummaryLabel;

  return (
    <div className="mb-2.5 w-full">
      <button
        type="button"
        onClick={() => {
          setUserToggled(true);
          setExpanded((prev) => !prev);
        }}
        aria-expanded={expanded}
        className="group inline-flex max-w-full items-center gap-2 rounded-full border border-[#E5E7EB]/85 bg-[#F8FAF9]/90 px-2.5 py-1 text-left text-[12px] font-medium text-[#4B5563] transition-colors hover:border-[#14532D]/25 hover:bg-[#F1F6F3] hover:text-[#14532D] dark:border-white/[0.08] dark:bg-[#141A17]/90 dark:text-[#9AA8A0] dark:hover:border-[#34D399]/25 dark:hover:bg-[#1B2420] dark:hover:text-[#E2EAE5]"
      >
        <span
          aria-hidden="true"
          className={`size-1.5 shrink-0 rounded-full ${
            isThinkingActive
              ? "animate-pulse bg-emerald-500 dark:bg-emerald-400"
              : "bg-emerald-600/60 dark:bg-emerald-400/60"
          }`}
        />
        <span className="min-w-0 truncate">{liveHeadline}</span>
        <ChevronDown
          className={`size-3.5 shrink-0 opacity-70 transition-transform duration-200 ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {expanded && (
        <div className="mt-2 space-y-2 rounded-2xl border border-[#E5E7EB]/85 bg-[#FAFBFB] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#4B5563] dark:border-white/[0.08] dark:bg-[#111714] dark:text-[#9AA8A0]">
          {trace.tools.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {trace.tools.map((tool) => (
                <span
                  key={tool.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/15 bg-emerald-500/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-[#14532D] dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-[#86EFAC]"
                >
                  {tool.done ? (
                    <Check className="size-3 shrink-0" strokeWidth={2.5} />
                  ) : (
                    <Loader2 className="size-3 shrink-0 animate-spin" />
                  )}
                  <Database className="size-2.5 shrink-0 opacity-70" />
                  <span>{tool.label}</span>
                </span>
              ))}
            </div>
          )}

          {trace.reasoningText && (
            <div className="max-h-52 overflow-y-auto whitespace-pre-wrap border-l-2 border-emerald-600/25 pl-2.5 text-[12px] leading-relaxed text-[#4B5563] dark:border-emerald-400/25 dark:text-[#9AA8A0]">
              {trace.reasoningText}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
