/**
 * Lightweight, privacy-local cross-chat memory & dynamic suggestion engine for Mitra AI.
 *
 * Reads persisted chat session metadata + recent local topic/price/feedback signals
 * + synced My Farm state + latest Diagnose scan to produce:
 *   1. A compact (< 450 token) structured memory digest injected into every Groq turn
 *   2. 3–4 short, single-line, untruncated dynamic suggestion pills below the start box
 */

import type { ChatSessionMeta } from "@/lib/chat-history";
import type { Lang } from "@/lib/crops";
import type { FarmMemory } from "@/lib/farm-memory";
import { normalizeIndianPlaceName } from "@/lib/place-normalize";

const MEMORY_LOG_KEY = "mm-mitra-memory-log:v1";
const FEEDBACK_LOG_KEY = "mm-mitra-feedback:v1";

export type QuotedMarketSnapshot = {
  market: string;
  crop: string;
  modal: number;
  date: string;
  recordedAt: number;
};

export type FeedbackEntry = {
  vote: "up" | "down";
  snippet: string;
  at: number;
};

type StoredMemoryLog = {
  recentUserTopics: Array<{ text: string; at: number }>;
  quotedMarkets: QuotedMarketSnapshot[];
  lastClearedAt?: number;
};

export type DynamicSuggestionPill = {
  id: string;
  label: string;
  prompt: string;
  kind: "scan" | "market" | "weather" | "scheme" | "followup";
};

export type UserMemoryDigest = {
  promptText: string;
  greetingLine: string | null;
  recentTopics: string[];
  recentCrops: string[];
  recentDiseases: string[];
  recentMarkets: string[];
  prefersConcise: boolean;
  lastQuoted: QuotedMarketSnapshot | null;
};

function readMemoryLog(): StoredMemoryLog {
  if (typeof window === "undefined") {
    return { recentUserTopics: [], quotedMarkets: [] };
  }
  try {
    const raw = window.localStorage.getItem(MEMORY_LOG_KEY);
    if (!raw) return { recentUserTopics: [], quotedMarkets: [] };
    const parsed = JSON.parse(raw) as Partial<StoredMemoryLog>;
    return {
      recentUserTopics: Array.isArray(parsed.recentUserTopics) ? parsed.recentUserTopics : [],
      quotedMarkets: Array.isArray(parsed.quotedMarkets) ? parsed.quotedMarkets : [],
      ...(typeof parsed.lastClearedAt === "number" ? { lastClearedAt: parsed.lastClearedAt } : {}),
    };
  } catch {
    return { recentUserTopics: [], quotedMarkets: [] };
  }
}

function writeMemoryLog(next: StoredMemoryLog): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MEMORY_LOG_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function readFeedbackLog(): FeedbackEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FEEDBACK_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as FeedbackEntry[]).slice(-24) : [];
  } catch {
    return [];
  }
}

export function recordFeedback(vote: "up" | "down" | null, snippet: string): void {
  if (typeof window === "undefined" || !vote) return;
  try {
    const current = readFeedbackLog();
    const cleaned = snippet.replace(/\s+/g, " ").trim().slice(0, 120);
    const next = [...current, { vote, snippet: cleaned, at: Date.now() }].slice(-24);
    window.localStorage.setItem(FEEDBACK_LOG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function recordUserTopicSnippet(text: string): void {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length < 6) return;
  // Skip pure casual greetings
  if (
    /^(?:hi+|hey+|hello+|namaste|namaskar|thanks?|thank\s*you|ok(?:ay)?|bye+|good\s*(?:morning|afternoon|evening|night))[\s!?.]*$/iu.test(
      cleaned,
    )
  ) {
    return;
  }
  const current = readMemoryLog();
  const short = cleaned.slice(0, 96);
  const deduped = current.recentUserTopics.filter(
    (entry) => entry.text.toLowerCase() !== short.toLowerCase(),
  );
  writeMemoryLog({
    ...current,
    recentUserTopics: [{ text: short, at: Date.now() }, ...deduped].slice(0, 20),
  });
}

export function recordQuotedMarket(input: {
  market: string;
  crop: string;
  modal: number;
  date: string;
}): void {
  if (!input.market || !input.crop || !Number.isFinite(input.modal) || input.modal <= 0) return;
  const current = readMemoryLog();
  const key = `${input.market.toLowerCase()}::${input.crop.toLowerCase()}`;
  const filtered = current.quotedMarkets.filter(
    (item) => `${item.market.toLowerCase()}::${item.crop.toLowerCase()}` !== key,
  );
  writeMemoryLog({
    ...current,
    quotedMarkets: [
      {
        market: normalizeIndianPlaceName(input.market) || input.market,
        crop: input.crop,
        modal: Math.round(input.modal),
        date: input.date.slice(0, 10),
        recordedAt: Date.now(),
      },
      ...filtered,
    ].slice(0, 12),
  });
}

export function clearMitraMemory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MEMORY_LOG_KEY,
      JSON.stringify({ recentUserTopics: [], quotedMarkets: [], lastClearedAt: Date.now() }),
    );
    window.localStorage.removeItem(FEEDBACK_LOG_KEY);
    window.dispatchEvent(new CustomEvent("mm:mitra-memory-cleared"));
  } catch {
    // Ignore storage errors
  }
}

const CROP_KEYWORDS = [
  "Onion",
  "Tomato",
  "Grape",
  "Potato",
  "Wheat",
  "Cotton",
  "Soybean",
  "Pomegranate",
  "Banana",
  "Sugarcane",
  "Chilli",
  "Garlic",
  "Maize",
  "Rice",
];

const DISEASE_KEYWORDS = [
  "Purple Blotch",
  "Early Blight",
  "Late Blight",
  "Powdery Mildew",
  "Downy Mildew",
  "Thrips",
  "Leaf Curl",
  "Borer",
  "Anthracnose",
  "Wilt",
  "Root Rot",
  "Blight",
];

const MARATHI_WORD_RE = /कांदा|टोमॅटो|द्राक्ष|बाजार|भाव|फवारणी|पाऊस|विकू|थांबू/;
const HINDI_WORD_RE = /प्याज|टमाटर|मंडी|छिड़काव|बारिश|बेचें|रुकें|योजना/;

function extractMatches(texts: string[], dictionary: string[]): string[] {
  const joined = texts.join(" \n ").toLowerCase();
  const out: string[] = [];
  for (const term of dictionary) {
    if (joined.includes(term.toLowerCase())) {
      out.push(term);
    }
  }
  return out;
}

function shortenLabel(text: string, max = 26): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const words = clean.split(" ");
  let acc = "";
  for (const word of words) {
    const candidate = acc ? `${acc} ${word}` : word;
    if (candidate.length > max) break;
    acc = candidate;
  }
  return acc || clean.slice(0, max);
}

function isGreetingTitle(title: string | null | undefined): boolean {
  if (!title) return true;
  const t = title.trim().toLowerCase();
  if (!t || t.length < 3) return true;
  return /^(?:new chat|untitled|quick chat|greeting|hi|hello|hey|namaste|whatsapp)$/.test(t);
}

/**
 * Builds a compact (< 450 token) cross-chat user memory digest combining:
 *   - All persisted chat titles (latest ~30 threads)
 *   - Local recent topic & quoted-market snapshots
 *   - Synced My Farm state + latest Diagnose scan
 *   - User feedback preferences (👍/👎)
 */
export function buildUserMemoryDigest(input: {
  sessions: ChatSessionMeta[];
  farmMemory: FarmMemory;
  farmerName: string | null;
  lang: Lang;
  diagnosisCrop?: string | null;
  diagnosisCondition?: string | null;
}): UserMemoryDigest {
  const log = readMemoryLog();
  const feedback = readFeedbackLog();
  const clearedAt = log.lastClearedAt ?? 0;

  const recentTitles = input.sessions
    .filter((s) => {
      if (isGreetingTitle(s.title)) return false;
      const updatedMs = Date.parse(s.updated_at || s.created_at || "");
      if (clearedAt > 0 && Number.isFinite(updatedMs) && updatedMs < clearedAt) return false;
      return true;
    })
    .slice(0, 28)
    .map((s) => (s.title ?? "").trim())
    .filter(Boolean);

  const localTopics = log.recentUserTopics.slice(0, 12).map((t) => t.text);
  const combinedTexts = [
    ...recentTitles,
    ...localTopics,
    input.diagnosisCrop ?? "",
    input.diagnosisCondition ?? "",
  ].filter(Boolean);

  const recentCrops = extractMatches(combinedTexts, CROP_KEYWORDS);
  const recentDiseases = extractMatches(combinedTexts, DISEASE_KEYWORDS);
  const recentMarkets = Array.from(new Set(log.quotedMarkets.map((q) => q.market))).slice(0, 4);

  const downVotes = feedback.filter((f) => f.vote === "down").length;
  const upVotes = feedback.filter((f) => f.vote === "up").length;
  const prefersConcise = downVotes >= 2 && downVotes >= upVotes;

  const detectedLang = MARATHI_WORD_RE.test(localTopics.join(" "))
    ? "mr"
    : HINDI_WORD_RE.test(localTopics.join(" "))
      ? "hi"
      : input.lang;

  const firstName = (input.farmerName ?? "").trim().split(/\s+/)[0] || null;
  const place = normalizeIndianPlaceName(input.farmMemory.district || "") || "";
  const crop = input.farmMemory.crop?.trim() || "";
  const lastQuoted = log.quotedMarkets[0] ?? null;

  const digestLines: string[] = [];
  if (firstName) digestLines.push(`- Farmer first name: ${firstName}`);
  if (crop || place) {
    digestLines.push(
      `- Active farm: ${[
        crop,
        place,
        input.farmMemory.quintals ? `${input.farmMemory.quintals}q` : "",
      ]
        .filter(Boolean)
        .join(" · ")}${input.farmMemory.acres ? ` (${input.farmMemory.acres} acres)` : ""}`,
    );
  }
  digestLines.push(`- Preferred reply language: ${detectedLang.toUpperCase()}`);
  if (input.diagnosisCrop && input.diagnosisCondition) {
    digestLines.push(`- Latest crop scan: ${input.diagnosisCrop} (${input.diagnosisCondition})`);
  }
  if (recentTitles.length > 0) {
    digestLines.push(`- Recent chat threads: ${recentTitles.slice(0, 6).join(" | ")}`);
  }
  if (recentDiseases.length > 0) {
    digestLines.push(`- Diseases/pests discussed: ${recentDiseases.slice(0, 3).join(", ")}`);
  }
  if (recentMarkets.length > 0 && lastQuoted) {
    digestLines.push(
      `- Last quoted rate: ${lastQuoted.market} ${lastQuoted.crop} ₹${lastQuoted.modal}/q (${lastQuoted.date})`,
    );
  }
  if (prefersConcise) {
    digestLines.push("- Style preference: keep replies extra concise and direct.");
  }

  // Warm, relaxed human greeting on bare "hi" / "hello" — NEVER force Purple Blotch or crop menus!
  let greetingLine: string | null = null;
  const hiName = firstName ? ` ${firstName}` : "";
  if (input.lang === "mr") {
    greetingLine = `नमस्कार${hiName}! बोला, कसं चाललंय? आज काय काम आहे?`;
  } else if (input.lang === "hi") {
    greetingLine = `नमस्ते${hiName}! बोलो, क्या चल रहा है?`;
  } else {
    greetingLine = `Hey${hiName}! What's up?`;
  }

  return {
    promptText: digestLines.join("\n").slice(0, 1400),
    greetingLine,
    recentTopics: recentTitles.slice(0, 8),
    recentCrops,
    recentDiseases,
    recentMarkets,
    prefersConcise,
    lastQuoted,
  };
}

/**
 * Generates 3–4 short, crisp, single-line suggestion pills (`<= 28 chars`, zero truncation)
 * dynamically ranked from cross-chat memory + active Diagnose scan + farm state.
 */
export function generateDynamicSuggestions(input: {
  digest: UserMemoryDigest;
  farmMemory: FarmMemory;
  lang: Lang;
  diagnosisCrop?: string | null;
  diagnosisCondition?: string | null;
}): DynamicSuggestionPill[] {
  const { digest, farmMemory, lang, diagnosisCrop, diagnosisCondition } = input;
  const crop =
    farmMemory.crop?.trim() || (lang === "mr" ? "कांदा" : lang === "hi" ? "प्याज" : "Onion");
  const area = normalizeIndianPlaceName(farmMemory.district || "") || "";
  const qty = farmMemory.quintals || 20;

  const pills: DynamicSuggestionPill[] = [];
  const seenIds = new Set<string>();
  const push = (pill: DynamicSuggestionPill) => {
    const label = shortenLabel(pill.label, 28);
    if (!label || seenIds.has(pill.id)) return;
    seenIds.add(pill.id);
    pills.push({ ...pill, label });
  };

  // Priority A: Active Diagnose scan or recently discussed disease
  const activeDisease = diagnosisCondition || digest.recentDiseases[0] || null;
  const activeDiseaseCrop = diagnosisCrop || digest.recentCrops[0] || crop;
  if (activeDisease) {
    push({
      id: "disease-followup",
      label:
        lang === "mr"
          ? `${shortenLabel(activeDisease, 16)} उपाय`
          : lang === "hi"
            ? `${shortenLabel(activeDisease, 16)} उपचार`
            : `${shortenLabel(activeDisease, 16)} check`,
      prompt: area
        ? `What is the best treatment and safe spray timing for ${activeDisease} on ${activeDiseaseCrop} in ${area}?`
        : `What is the best treatment and safe spray timing for ${activeDisease} on ${activeDiseaseCrop}?`,
      kind: "scan",
    });
  }

  // Priority B: Live market rates & sell/hold decision
  push({
    id: "market-rates",
    label:
      lang === "mr"
        ? area
          ? `${shortenLabel(area, 12)} ${shortenLabel(crop, 10)} भाव`
          : `${shortenLabel(crop, 14)} बाजारभाव`
        : lang === "hi"
          ? area
            ? `${shortenLabel(area, 12)} ${shortenLabel(crop, 10)} भाव`
            : `${shortenLabel(crop, 14)} भाव`
          : area
            ? `${shortenLabel(area, 10)} ${shortenLabel(crop, 10)} rates`
            : `${shortenLabel(crop, 14)} rates`,
    prompt: area
      ? `Compare today's ${crop} APMC market rates near ${area} for ${qty}q.`
      : `Check today's ${crop} APMC market rates for ${qty}q.`,
    kind: "market",
  });

  push({
    id: "sell-or-wait",
    label:
      lang === "mr"
        ? `${qty}q विकू की थांबू?`
        : lang === "hi"
          ? `${qty}q बेचें या रुकें?`
          : `Sell ${qty}q or wait?`,
    prompt: area
      ? `Based on today's ${crop} rates near ${area} and weather risk, should I sell ${qty}q today or wait?`
      : `Should I sell ${qty}q of ${crop} today or hold for a better rate?`,
    kind: "market",
  });

  // Priority C: Weather/spray window or PM-KISAN docs
  push({
    id: "spray-window",
    label: lang === "mr" ? "फवारणीची वेळ?" : lang === "hi" ? "छिड़काव का समय?" : "Safe to spray?",
    prompt: area
      ? `Based on today's weather in ${area}, when is the safest spraying window?`
      : "When is the safest spraying window based on today's weather?",
    kind: "weather",
  });

  if (pills.length < 4) {
    push({
      id: "schemes-pmkisan",
      label:
        lang === "mr"
          ? "PM-KISAN कागदपत्रे"
          : lang === "hi"
            ? "PM-KISAN दस्तावेज़"
            : "PM-KISAN docs",
      prompt: "What documents and eligibility checks do I need for PM-KISAN and crop insurance?",
      kind: "scheme",
    });
  }

  return pills.slice(0, 4);
}
