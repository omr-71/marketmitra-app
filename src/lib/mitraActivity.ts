import { normalizeDisplayTitle } from "@/lib/chat-history";
import type { Lang } from "@/lib/crops";
import { normalizeIndianPlaceName } from "@/lib/place-normalize";

const ACTIVITY_STORAGE_KEY = "mm_recent_activity";
const ACTIVITY_EVENT = "mm:mitra-activity";
const MAX_ACTIVITIES = 20;

export type MitraActivityKind =
  "market" | "crop" | "weather" | "diagnose" | "scheme" | "link" | "chat";

export type MitraActivityEntry = {
  kind: MitraActivityKind;
  key: string;
  crop?: string | undefined;
  place?: string | undefined;
  market?: string | undefined;
  condition?: string | undefined;
  scheme?: string | undefined;
  topic?: string | undefined;
  ts: number;
};

export type MitraActivitySuggestion = {
  id: string;
  kind: MitraActivityKind;
  label: string;
  recencyTag: string;
  prompt: string;
  priority?: number;
};

const INVALID_VALUE_RE = /^(?:none|null|undefined|n\/a|na|-+)$/i;

function clean(value: string | null | undefined, max = 60): string {
  const s = (value ?? "")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || INVALID_VALUE_RE.test(s)) return "";
  return s.slice(0, max);
}

function shorten(value: string, max = 34): string {
  const s = normalizeDisplayTitle(clean(value, 80));
  if (s.length <= max) return s;
  const words = s.split(" ");
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out || `${s.slice(0, max - 1)}…`;
}

export function getRecentMitraActivities(): MitraActivityEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MitraActivityEntry =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.kind === "string" &&
        typeof item.key === "string" &&
        typeof item.ts === "number",
    );
  } catch {
    return [];
  }
}

export function recordMitraActivity(input: Omit<MitraActivityEntry, "ts"> & { ts?: number }): void {
  if (typeof window === "undefined") return;
  const normalizedKey = clean(input.key, 90).toLowerCase();
  if (!normalizedKey) return;

  const entry: MitraActivityEntry = {
    kind: input.kind,
    key: normalizedKey,
    crop: clean(input.crop, 40) || undefined,
    place: normalizeIndianPlaceName(clean(input.place, 40)) || clean(input.place, 40) || undefined,
    market: clean(input.market, 48) || undefined,
    condition: clean(input.condition, 48) || undefined,
    scheme: clean(input.scheme, 48) || undefined,
    topic: normalizeDisplayTitle(clean(input.topic, 54)) || undefined,
    ts: input.ts ?? Date.now(),
  };

  try {
    const existing = getRecentMitraActivities();
    const filtered = existing.filter((item) => item.key !== entry.key);
    const next = [entry, ...filtered].slice(0, MAX_ACTIVITIES);
    window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

/**
 * Removes matching `{ kind: "chat" }` entries from `mm_recent_activity` when a user
 * deletes a chat thread so deleted chats never linger as ghost suggestion cards.
 */
export function removeMitraChatActivity(topic?: string | null): void {
  if (typeof window === "undefined") return;
  const needle = normalizeDisplayTitle(clean(topic, 60)).toLowerCase();
  try {
    const existing = getRecentMitraActivities();
    const next = existing.filter((item) => {
      if (item.kind !== "chat") return true;
      if (!needle) return false;
      const itemTopic = normalizeDisplayTitle(item.topic ?? "").toLowerCase();
      return itemTopic !== needle && !item.key.includes(needle);
    });
    window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Clears all `{ kind: "chat" }` activity entries immediately when "Clear All" is run.
 */
export function clearAllMitraChatActivities(): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getRecentMitraActivities();
    const next = existing.filter((item) => item.kind !== "chat");
    window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function subscribeMitraActivity(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(ACTIVITY_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(ACTIVITY_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function readSavedSchemeSlugs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw =
      window.localStorage.getItem("mm_saved_schemes_v1") ||
      window.localStorage.getItem("marketmitra-saved-schemes");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .slice(0, 3);
  } catch {
    return [];
  }
}

function formatSlugToTitle(slug: string): string {
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\bpm kisan\b/i, "PM-KISAN")
    .replace(/\bkcc\b/i, "KCC")
    .replace(/\bpmfby\b/i, "PMFBY")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function buildSuggestionFromActivity(
  entry: MitraActivityEntry,
  lang: Lang,
  qty: number,
  fallbackPlace: string,
): MitraActivitySuggestion | null {
  const place = clean(entry.place) || fallbackPlace;

  if (entry.kind === "market") {
    const market = clean(entry.market) || place;
    const crop = clean(entry.crop);
    if (!market && !crop) return null;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "market",
        label: shorten(crop ? `${market} ${crop} विक्री की थांबावे?` : `${market} ताजे बाजारभाव`),
        recencyTag: "बाजार · थेट",
        prompt: crop
          ? `${market} बाजारात आज ${qty}q ${crop} साठी भाव आणि निव्वळ परतावा सांगा.`
          : `${market} बाजारातील आजचे ताजे बाजारभाव सांगा.`,
        priority: 95,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "market",
        label: shorten(crop ? `${market} ${crop} बेचें या रुकें?` : `${market} ताज़ा बाज़ार भाव`),
        recencyTag: "बाज़ार · लाइव",
        prompt: crop
          ? `${market} बाज़ार में आज ${qty}q ${crop} का भाव और शुद्ध भुगतान बताएं।`
          : `${market} बाज़ार के आज के ताज़ा भाव बताएं।`,
        priority: 95,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "market",
      label: shorten(crop ? `Compare ${crop} near ${market}` : `${market} market rates`),
      recencyTag: "MARKET · LIVE",
      prompt: crop
        ? `Compare ${crop} market rates in ${market} today for ${qty}q and estimate net payout.`
        : `Show today's latest market rates in ${market}.`,
      priority: 95,
    };
  }

  if (entry.kind === "crop") {
    const crop = clean(entry.crop);
    if (!crop) return null;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "crop",
        label: shorten(place ? `${place} जवळ ${crop} दर` : `${crop} बाजारभाव`),
        recencyTag: "बाजार · पीक",
        prompt: place
          ? `${place} जवळ ${qty}q ${crop} साठी आज सर्वोत्तम बाजारभाव कुठे आहेत?`
          : `${qty}q ${crop} साठी आजचे सर्वोत्तम बाजारभाव सांगा.`,
        priority: 88,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "crop",
        label: shorten(place ? `${place} के पास ${crop} भाव` : `${crop} बाज़ार भाव`),
        recencyTag: "बाज़ार · फसल",
        prompt: place
          ? `${place} के पास ${qty}q ${crop} के लिए आज सबसे अच्छा बाज़ार भाव कहाँ है?`
          : `${qty}q ${crop} के लिए आज के सबसे अच्छे बाज़ार भाव बताएं।`,
        priority: 88,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "crop",
      label: shorten(place ? `Best ${crop} market near ${place}` : `${crop} market rates`),
      recencyTag: "MARKET · CROP",
      prompt: place
        ? `Which nearby market near ${place} gives the best net payout for ${qty}q ${crop} today?`
        : `Show the best nearby market rates for ${qty}q ${crop} today.`,
      priority: 88,
    };
  }

  if (entry.kind === "diagnose") {
    const condition = clean(entry.condition);
    const crop = clean(entry.crop);
    if (!condition && !crop) return null;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "diagnose",
        label: shorten(condition ? `${condition} पुढील उपाय` : `${crop} तपासणी`),
        recencyTag: "निदान",
        prompt: condition
          ? `${crop ? `${crop} मधील ` : ""}${condition} साठी सुरक्षित फवारणी व प्रतिबंधक उपाय सांगा.`
          : `${crop} पिकाच्या आरोग्यासाठी आजच्या महत्त्वाच्या तपासण्या सांगा.`,
        priority: 92,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "diagnose",
        label: shorten(condition ? `${condition} अगला उपचार` : `${crop} जांच`),
        recencyTag: "जांच",
        prompt: condition
          ? `${crop ? `${crop} में ` : ""}${condition} के लिए सुरक्षित छिड़काव और रोकथाम के उपाय बताएं।`
          : `${crop} फसल के स्वास्थ्य के लिए आज की जरूरी जांच बताएं।`,
        priority: 92,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "diagnose",
      label: shorten(condition ? `Next steps for ${condition}` : `${crop} leaf check`),
      recencyTag: "DIAGNOSE",
      prompt: condition
        ? `Best treatment and safe spray timing for ${condition}${crop ? ` on ${crop}` : ""}.`
        : `Key field checks and preventive care for ${crop} this week.`,
      priority: 92,
    };
  }

  if (entry.kind === "weather") {
    const area = place;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "weather",
        label: shorten(area ? `${area} फवारणी वेळ` : "आज फवारणी योग्य का?"),
        recencyTag: "फवारणी वेळ",
        prompt: area
          ? `${area} मध्ये आजचे हवामान व वारा पाहता फवारणीसाठी योग्य वेळ कोणती?`
          : "आजचे हवामान व वारा पाहता फवारणीसाठी योग्य वेळ कोणती?",
        priority: 90,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "weather",
        label: shorten(area ? `${area} स्प्रे समय` : "आज छिड़काव सही है?"),
        recencyTag: "स्प्रे विंडो",
        prompt: area
          ? `${area} के आज के मौसम और हवा के हिसाब से छिड़काव का सही समय क्या है?`
          : "आज के मौसम और हवा के हिसाब से छिड़काव का सही समय क्या है?",
        priority: 90,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "weather",
      label: shorten(area ? `Safe spray window in ${area}` : "Best calm spray window"),
      recencyTag: "SPRAY WINDOW",
      prompt: area
        ? `Is today's weather and wind in ${area} safe for crop spraying?`
        : "Is today's weather and wind safe for crop spraying?",
      priority: 90,
    };
  }

  if (entry.kind === "scheme") {
    const scheme = clean(entry.scheme);
    if (!scheme) return null;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "scheme",
        label: shorten(`${scheme} कागदपत्रे व पात्रता`),
        recencyTag: "योजना",
        prompt: `${scheme} योजनेसाठी पात्रता, लाभ आणि लागणारी कागदपत्रे सांगा.`,
        priority: 82,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "scheme",
        label: shorten(`${scheme} दस्तावेज़ व पात्रता`),
        recencyTag: "योजना",
        prompt: `${scheme} योजना की पात्रता, लाभ और ज़रूरी दस्तावेज़ बताएं।`,
        priority: 82,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "scheme",
      label: shorten(`${scheme} checklist`),
      recencyTag: "SCHEME",
      prompt: `Explain eligibility, benefits, and documents required for ${scheme}.`,
      priority: 82,
    };
  }

  if (entry.kind === "link") {
    const topic = clean(entry.topic);
    if (!topic) return null;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "link",
        label: shorten(`${topic} भाडे व दर`),
        recencyTag: "मित्र लिंक",
        prompt: `${place ? `${place} जवळ ` : ""}${topic} साठी योग्य दर आणि काळजी सांगा.`,
        priority: 76,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "link",
        label: shorten(`${topic} किराया व दर`),
        recencyTag: "मित्र लिंक",
        prompt: `${place ? `${place} के पास ` : ""}${topic} के सही रेट और टिप्स बताएं।`,
        priority: 76,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "link",
      label: shorten(`${topic} rates${place ? ` near ${place}` : ""}`),
      recencyTag: "LINK",
      prompt: `What are typical local rates and tips for ${topic}${place ? ` near ${place}` : ""}?`,
      priority: 76,
    };
  }

  if (entry.kind === "chat") {
    const topic = normalizeDisplayTitle(clean(entry.topic));
    if (!topic) return null;
    if (lang === "mr") {
      return {
        id: `act-${entry.key}`,
        kind: "chat",
        label: shorten(topic),
        recencyTag: "मागील संवाद",
        prompt: `${topic} बद्दल पुढील अद्ययावत माहिती सांगा.`,
        priority: 64,
      };
    }
    if (lang === "hi") {
      return {
        id: `act-${entry.key}`,
        kind: "chat",
        label: shorten(topic),
        recencyTag: "पिछली चैट",
        prompt: `${topic} के बारे में आगे की जानकारी बताएं।`,
        priority: 64,
      };
    }
    return {
      id: `act-${entry.key}`,
      kind: "chat",
      label: shorten(topic),
      recencyTag: "RESUME CHAT",
      prompt: `Continue and update me on ${topic}.`,
      priority: 64,
    };
  }

  return null;
}

export type AppActivityAnalysisInput = {
  lang: Lang;
  locationPlace?: string | null;
  savedCrops?: string[];
  quintals?: number;
  diagnosisCrop?: string | null;
  diagnosisCondition?: string | null;
  /** Optional list of currently existing (non-deleted) chat titles to prevent ghost cards. */
  activeSessionTitles?: string[];
  max?: number;
};

/**
 * Multi-signal Context & Suggestion Synthesizer:
 * Combines real signals across Markets, Weather, Diagnose, Schemes, Mitra Link,
 * Profile (saved crops + location), and valid non-deleted chats (capped at max 1 slot).
 */
export function analyzeAppActivity(input: AppActivityAnalysisInput): MitraActivitySuggestion[] {
  const {
    lang,
    locationPlace,
    savedCrops = [],
    quintals = 15,
    diagnosisCrop,
    diagnosisCondition,
    activeSessionTitles,
    max = 4,
  } = input;

  const fallbackPlace =
    normalizeIndianPlaceName(clean(locationPlace, 40)) || clean(locationPlace, 40);
  const activities = getRecentMitraActivities();
  const activeTitlesSet =
    activeSessionTitles !== undefined
      ? new Set(
          activeSessionTitles.map((t) => normalizeDisplayTitle(t).toLowerCase()).filter(Boolean),
        )
      : null;

  const candidates: MitraActivitySuggestion[] = [];

  // 1. Real recorded in-app activity events (recency-weighted, chats validated against active sessions)
  activities.forEach((act, idx) => {
    if (act.kind === "chat" && activeTitlesSet !== null) {
      const normalizedTopic = normalizeDisplayTitle(act.topic ?? "").toLowerCase();
      if (!normalizedTopic || !activeTitlesSet.has(normalizedTopic)) {
        return;
      }
    }
    const suggestion = buildSuggestionFromActivity(act, lang, quintals, fallbackPlace);
    if (!suggestion) return;
    const recencyBonus = Math.max(0, 12 - idx * 2);
    candidates.push({ ...suggestion, priority: (suggestion.priority ?? 70) + recencyBonus });
  });

  // 2. Active diagnosis context (if present and not already in recent buffer)
  if (clean(diagnosisCondition)) {
    const diagSuggestion = buildSuggestionFromActivity(
      {
        kind: "diagnose",
        key: `ctx-diagnose:${clean(diagnosisCrop)}:${clean(diagnosisCondition)}`,
        crop: clean(diagnosisCrop) || undefined,
        condition: clean(diagnosisCondition),
        place: fallbackPlace || undefined,
        ts: Date.now(),
      },
      lang,
      quintals,
      fallbackPlace,
    );
    if (diagSuggestion) candidates.push(diagSuggestion);
  }

  // 3. Saved schemes from localStorage
  const savedSlugs = readSavedSchemeSlugs();
  for (const slug of savedSlugs.slice(0, 1)) {
    const s = buildSuggestionFromActivity(
      {
        kind: "scheme",
        key: `saved-scheme:${slug}`,
        scheme: formatSlugToTitle(slug),
        ts: Date.now(),
      },
      lang,
      quintals,
      fallbackPlace,
    );
    if (s) candidates.push({ ...s, priority: 78 });
  }

  // 4. Profile primary crops & location signals (ensures 4 diverse cards even on fresh sessions)
  const cleanCrops = savedCrops.map((c) => clean(c, 32)).filter(Boolean);
  for (const crop of cleanCrops.slice(0, 2)) {
    const s = buildSuggestionFromActivity(
      {
        kind: "crop",
        key: `profile-crop:${crop}`,
        crop,
        place: fallbackPlace || undefined,
        ts: Date.now(),
      },
      lang,
      quintals,
      fallbackPlace,
    );
    if (s) candidates.push({ ...s, priority: 74 });
  }

  // Always offer a location-aware spray/weather signal if weather wasn't already recorded
  if (fallbackPlace) {
    const w = buildSuggestionFromActivity(
      {
        kind: "weather",
        key: `profile-weather:${fallbackPlace}`,
        place: fallbackPlace,
        ts: Date.now(),
      },
      lang,
      quintals,
      fallbackPlace,
    );
    if (w) candidates.push({ ...w, priority: 72 });
  }

  // Time-of-day calm fallback for schemes if still under 4 slots
  const schemeOverview = buildSuggestionFromActivity(
    {
      kind: "scheme",
      key: "profile-scheme:pm-kisan",
      scheme: "PM-KISAN",
      ts: Date.now(),
    },
    lang,
    quintals,
    fallbackPlace,
  );
  if (schemeOverview) candidates.push({ ...schemeOverview, priority: 58 });

  // Sort by priority desc, enforce category diversity & cap chats at MAX 1 slot
  candidates.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  const out: MitraActivitySuggestion[] = [];
  const seenLabels = new Set<string>();
  const seenBuckets = new Set<string>();
  let chatCount = 0;

  const bucketOf = (kind: MitraActivityKind) => (kind === "crop" ? "market" : kind);

  // Pass 1: strictly 1 per bucket (market, weather, diagnose, scheme, link, chat)
  for (const item of candidates) {
    if (out.length >= max) break;
    if (item.kind === "chat" && chatCount >= 1) continue;
    const bucket = bucketOf(item.kind);
    if (seenBuckets.has(bucket)) continue;
    const labelKey = item.label.toLowerCase();
    if (seenLabels.has(labelKey)) continue;
    seenBuckets.add(bucket);
    seenLabels.add(labelKey);
    if (item.kind === "chat") chatCount += 1;
    out.push(item);
  }

  // Pass 2: fill any remaining slots up to max (still capping chat at 1)
  if (out.length < max) {
    for (const item of candidates) {
      if (out.length >= max) break;
      if (item.kind === "chat" && chatCount >= 1) continue;
      const labelKey = item.label.toLowerCase();
      if (seenLabels.has(labelKey)) continue;
      seenLabels.add(labelKey);
      if (item.kind === "chat") chatCount += 1;
      out.push(item);
    }
  }

  return out.slice(0, max);
}

/** Backward-compatible alias for `analyzeAppActivity`. */
export const getMitraActivitySuggestions = analyzeAppActivity;
