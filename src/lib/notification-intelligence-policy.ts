import type { PriceRecord } from "@/lib/market-providers.server";
import { isCurrentMarketDate, istToday } from "./market-freshness.ts";

const DAILY_SUMMARY_START_MINUTE_IST = 6 * 60;
const DAILY_SUMMARY_END_MINUTE_IST = 12 * 60;

/** Active APMC auction hours for intraday price-move watcher (08:30–18:30 IST, Mon–Sat). */
export const INTRADAY_WINDOW_START_MINUTE_IST = 8 * 60 + 30;
export const INTRADAY_WINDOW_END_MINUTE_IST = 18 * 60 + 30;

/** Realistic local belt radius used for morning runner-ups and intraday price alerts. */
export const LOCAL_RADIUS_KM = 120;

/** Outlier quarantine band relative to local belt median modal (or baseline when peers < 3). */
export const OUTLIER_HIGH_MULTIPLIER = 1.75;
export const OUTLIER_LOW_MULTIPLIER = 0.45;

/** Intraday price-move alert trigger thresholds (fires when either condition is met). */
export const INTRADAY_MIN_ABS_MOVE_RS = 75;
export const INTRADAY_MIN_PCT_MOVE = 5;

/** Per-crop anti-spam cooldown unless price moves another >= ₹75/q or >= 5% beyond last alert. */
export const INTRADAY_COOLDOWN_MS = 2 * 60 * 60 * 1000;

/** Hard collapsed Android notification character caps to prevent ellipsis (`...`) truncation. */
export const MORNING_TITLE_MAX_CHARS = 36;
export const MORNING_BODY_MAX_CHARS = 58;

const VERIFIED_MARKET_PROVIDER = "agmarknet_variety";
const VERIFIED_MARKET_SOURCE = "AGMARKNET · Government of India";
const FALLBACK_MARKET_PROVIDER = "market_fallback";
const BENCHMARK_MARKET_PROVIDER = "market_benchmark";

export type NotificationLang = "en" | "mr" | "hi";

export type WeatherForecastDay = {
  date: string;
  temperatureMax: number;
  precipitationProbabilityMax: number;
  precipitationSum: number;
  windSpeedMax: number;
};

export type MorningMarketSummaryItem = {
  cropId?: string | null;
  cropName: string;
  modalPrice: number;
  previousModalPrice?: number | null;
  market: string;
  date: string;
  changePercent?: number | null;
  distanceKm?: number | null;
};

export type MorningMarketRunnerUp = {
  market: string;
  modalPrice: number;
  distanceKm?: number | null;
};

export type FormattedMorningNotification = {
  title: string;
  body: string;
  expandedBody: string;
  marketLines: string[];
  weatherLine: null;
};

export type PriceAlertLogEntry = {
  crop: string;
  mandi: string;
  price_date: string;
  last_alerted_modal: number;
  sent_at: string;
};

export type IntradayMoveCandidate = {
  cropId: string;
  cropName: string;
  market: string;
  district?: string | null;
  state?: string | null;
  date: string;
  modalPrice: number;
  previousModalPrice: number | null;
  previousDate?: string | null;
  distanceKm?: number | null;
  peerModals?: number[];
  providerId?: string;
  source?: string;
};

export type DetectedIntradayMove = {
  cropId: string;
  cropName: string;
  mandiKey: string;
  marketRaw: string;
  marketDisplay: string;
  date: string;
  previousModal: number;
  currentModal: number;
  deltaRs: number;
  deltaPct: number;
  baselineKind: "last_alert" | "last_close";
  distanceKm: number | null;
  runnerUps: MorningMarketRunnerUp[];
};

export type IntradayEvaluationResult = {
  moves: DetectedIntradayMove[];
  quarantined: number;
  skippedBelowThreshold: number;
  skippedDuplicate: number;
  skippedCooldown: number;
  skippedStale: number;
  skippedOutOfRadius: number;
  skippedInvalid: number;
};

export function normalizeNotificationLang(value: string | null | undefined): NotificationLang {
  if (value === "mr" || value === "hi") return value;
  return "en";
}

export type WeatherForecastResult =
  { ok: true; forecast: WeatherForecastDay } | { ok: false; reason: string };

const MONTH_SHORT: Record<NotificationLang, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  mr: [
    "जाने",
    "फेब्रु",
    "मार्च",
    "एप्रि",
    "मे",
    "जून",
    "जुलै",
    "ऑग",
    "सप्टें",
    "ऑक्टो",
    "नोव्हें",
    "डिसें",
  ],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुल", "अग", "सितं", "अक्टू", "नवं", "दिसं"],
};

const CROP_LABEL_OVERRIDES: Record<string, Partial<Record<NotificationLang, string>>> = {
  onion: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
  tomato: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
  potato: { en: "Potato", mr: "बटाटा", hi: "आलू" },
  wheat: { en: "Wheat", mr: "गहू", hi: "गेहूँ" },
  paddy: { en: "Paddy", mr: "भात", hi: "धान" },
  cotton: { en: "Cotton", mr: "कापूस", hi: "कपास" },
  soyabean: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
  maize: { en: "Maize", mr: "मका", hi: "मक्का" },
  bajra: { en: "Bajra", mr: "बाजरी", hi: "बाजरा" },
  jowar: { en: "Jowar", mr: "ज्वारी", hi: "ज्वार" },
  tur: { en: "Tur", mr: "तूर", hi: "तूर" },
  gram: { en: "Gram", mr: "हरभरा", hi: "चना" },
  groundnut: { en: "Groundnut", mr: "भुईमूग", hi: "मूँगफली" },
  sugarcane: { en: "Sugarcane", mr: "ऊस", hi: "गन्ना" },
  grapes: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
  banana: { en: "Banana", mr: "केळी", hi: "केला" },
  chilli: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
  turmeric: { en: "Turmeric", mr: "हळद", hi: "हल्दी" },
};

const PLACE_NAMES: Record<string, { mr: string; hi: string; en?: string }> = {
  lasalgaon: { en: "Lasalgaon", mr: "लासलगाव", hi: "लासलगांव" },
  pimpalgaon: { en: "Pimpalgaon", mr: "पिंपळगाव", hi: "पिंपलगांव" },
  "pimpalgaon baswant": { en: "Pimpalgaon", mr: "पिंपळगाव", hi: "पिंपलगांव" },
  nashik: { en: "Nashik", mr: "नाशिक", hi: "नासिक" },
  nasik: { en: "Nashik", mr: "नाशिक", hi: "नासिक" },
  yeola: { en: "Yeola", mr: "येवला", hi: "येवला" },
  kalwan: { en: "Kalwan", mr: "कळवण", hi: "कलवण" },
  malegaon: { en: "Malegaon", mr: "मालेगाव", hi: "मालेगांव" },
  chandwad: { en: "Chandwad", mr: "चांदवड", hi: "चांदवड" },
  sinnar: { en: "Sinnar", mr: "सिन्नर", hi: "सिन्नर" },
  satana: { en: "Satana", mr: "सटाणा", hi: "सटाणा" },
  niphad: { en: "Niphad", mr: "निफाड", hi: "निफाड" },
  manmad: { en: "Manmad", mr: "मनमाड", hi: "मनमाड" },
  dindori: { en: "Dindori", mr: "दिंडोरी", hi: "डिंडोरी" },
  deola: { en: "Deola", mr: "देवळा", hi: "देवला" },
  devala: { en: "Deola", mr: "देवळा", hi: "देवला" },
  nandgaon: { en: "Nandgaon", mr: "नांदगाव", hi: "नांदगांव" },
  vinchur: { en: "Vinchur", mr: "विंचूर", hi: "विंचूर" },
  umrane: { en: "Umrane", mr: "उमराणे", hi: "उमराणे" },
  pune: { en: "Pune", mr: "पुणे", hi: "पुणे" },
  moshi: { en: "Moshi", mr: "मोशी", hi: "मोशी" },
  junnar: { en: "Junnar", mr: "जुन्नर", hi: "जुन्नर" },
  manchar: { en: "Manchar", mr: "मंचर", hi: "मंचर" },
  baramati: { en: "Baramati", mr: "बारामती", hi: "बारामती" },
  ahmednagar: { en: "Ahilyanagar", mr: "अहिल्यानगर", hi: "अहिल्यानगर" },
  ahilyanagar: { en: "Ahilyanagar", mr: "अहिल्यानगर", hi: "अहिल्यानगर" },
  rahata: { en: "Rahata", mr: "राहाता", hi: "राहाता" },
  sangamner: { en: "Sangamner", mr: "संगमनेर", hi: "संगमनेर" },
  kopargaon: { en: "Kopargaon", mr: "कोपरगाव", hi: "कोपरगांव" },
  shrirampur: { en: "Shrirampur", mr: "श्रीरामपूर", hi: "श्रीरामपुर" },
  solapur: { en: "Solapur", mr: "सोलापूर", hi: "सोलापुर" },
  barshi: { en: "Barshi", mr: "बार्शी", hi: "बार्शी" },
  jalgaon: { en: "Jalgaon", mr: "जळगाव", hi: "जलगांव" },
  dhule: { en: "Dhule", mr: "धुळे", hi: "धुले" },
  nandurbar: { en: "Nandurbar", mr: "नंदुरबार", hi: "नंदुरबार" },
  kolhapur: { en: "Kolhapur", mr: "कोल्हापूर", hi: "कोल्हापुर" },
  sangli: { en: "Sangli", mr: "सांगली", hi: "सांगली" },
  satara: { en: "Satara", mr: "सातारा", hi: "सातारा" },
  aurangabad: { en: "Sambhajinagar", mr: "संभाजीनगर", hi: "संभाजीनगर" },
  "chhatrapati sambhajinagar": { en: "Sambhajinagar", mr: "संभाजीनगर", hi: "संभाजीनगर" },
  jalna: { en: "Jalna", mr: "जालना", hi: "जालना" },
  latur: { en: "Latur", mr: "लातूर", hi: "लातूर" },
  nanded: { en: "Nanded", mr: "नांदेड", hi: "नांदेड़" },
  parbhani: { en: "Parbhani", mr: "परभणी", hi: "परभणी" },
  amravati: { en: "Amravati", mr: "अमरावती", hi: "अमरावती" },
  nagpur: { en: "Nagpur", mr: "नागपूर", hi: "नागपुर" },
  akola: { en: "Akola", mr: "अकोला", hi: "अकोला" },
  indore: { en: "Indore", mr: "इंदूर", hi: "इंदौर" },
  azadpur: { en: "Azadpur", mr: "आझादपूर", hi: "आज़ादपुर" },
  kolar: { en: "Kolar", mr: "कोलार", hi: "कोलार" },
};

function normalizedIdentity(value: string | null | undefined) {
  return (value ?? "").normalize("NFKC").trim().toLocaleLowerCase("en-IN").replace(/\s+/g, " ");
}

function isBadText(value: string | null | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^(null|undefined|nan|n\/a|-)$/i.test(trimmed);
}

export function normalizeMandiKey(rawMarket: string | null | undefined): string {
  const cleaned = stripMandiNoise(rawMarket ?? "");
  return normalizedIdentity(cleaned);
}

export function stripMandiNoise(rawMarket: string): string {
  if (!rawMarket) return "";
  let s = rawMarket
    .replace(/\([^)]*\)/g, " ")
    .replace(
      /\b(a\.?p\.?m\.?c\.?|krishi\s+utpanna\s+bazar\s+samiti|market\s+yard|sub[\s-]*yard|sub[\s-]*market|main\s+yard|mandi\s+samiti|mandi|yard|bazar\s+samiti)\b/gi,
      " ",
    )
    .replace(/[,;/|]+/g, " ")
    .replace(/\s*-\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // Remove redundant suffix like "Pimpalgaon Baswant" -> "Pimpalgaon" if long
  if (s.length > 16 && /\bBaswant\b/i.test(s)) {
    s = s.replace(/\s*\bBaswant\b/gi, "").trim();
  }
  return s;
}

export function localizeCropLabel(
  cropId: string | null | undefined,
  fallbackName: string,
  lang: NotificationLang,
): string {
  const key = (cropId ?? "").trim().toLowerCase();
  const override = CROP_LABEL_OVERRIDES[key]?.[lang];
  if (override) return override;
  const byFallback = CROP_LABEL_OVERRIDES[fallbackName.trim().toLowerCase()]?.[lang];
  if (byFallback) return byFallback;
  return fallbackName.trim();
}

export function cleanShortMandiName(rawMarket: string, lang: NotificationLang = "en"): string {
  if (isBadText(rawMarket)) return "";
  const cleaned = stripMandiNoise(rawMarket);
  if (isBadText(cleaned)) return "";
  const lower = cleaned.toLowerCase();
  const exact = PLACE_NAMES[lower];
  if (exact) {
    return lang === "en" ? (exact.en ?? cleaned) : exact[lang];
  }
  const firstWord = lower.split(" ")[0] ?? "";
  if (firstWord && PLACE_NAMES[firstWord] && cleaned.split(" ").length <= 2) {
    const entry = PLACE_NAMES[firstWord]!;
    return lang === "en" ? (entry.en ?? cleaned) : entry[lang];
  }
  return cleaned;
}

export function localizePlaceName(
  rawPlace: string | null | undefined,
  lang: NotificationLang,
): string {
  if (isBadText(rawPlace)) return "";
  const cleaned = stripMandiNoise(rawPlace!);
  if (!cleaned) return "";
  const entry = PLACE_NAMES[cleaned.toLowerCase()];
  if (entry) return lang === "en" ? (entry.en ?? cleaned) : entry[lang];
  return cleaned;
}

function unitLabel(lang: NotificationLang): string {
  return lang === "en" ? "/q" : "/क्विं";
}

function formatRs(value: number): string {
  return `₹${Math.round(Math.abs(value)).toLocaleString("en-IN")}`;
}

export function formatCompactDate(isoDate: string, lang: NotificationLang = "en"): string {
  if (!isIsoDate(isoDate)) return "";
  const [, month, day] = isoDate.split("-").map(Number);
  const monthLabel = MONTH_SHORT[lang][(month ?? 1) - 1] ?? "";
  return monthLabel ? `${day} ${monthLabel}` : "";
}

function observationGroupKey(record: PriceRecord) {
  return [
    record.providerId,
    normalizedIdentity(record.source),
    normalizedIdentity(record.commodity),
    normalizedIdentity(record.variety),
    normalizedIdentity(record.grade),
    normalizedIdentity(record.state),
    normalizedIdentity(record.district),
    normalizedIdentity(record.market),
    record.currency,
  ].join("\u0000");
}

export function comparableMarketMovements(
  records: PriceRecord[],
  preferredMarket?: string,
  now = new Date(),
) {
  const marketFilter = preferredMarket ? normalizedIdentity(preferredMarket) : null;
  const groups = new Map<string, PriceRecord[]>();

  for (const record of records) {
    if (
      record.providerId !== VERIFIED_MARKET_PROVIDER ||
      normalizedIdentity(record.source) !== normalizedIdentity(VERIFIED_MARKET_SOURCE) ||
      !record.commodity ||
      !record.state ||
      !record.district ||
      !record.market ||
      !isIsoDate(record.date) ||
      !isCurrentMarketDate(record.date, now) ||
      !Number.isFinite(record.modalPrice) ||
      record.modalPrice <= 0 ||
      record.currency !== "INR" ||
      (marketFilter && normalizedIdentity(record.market) !== marketFilter)
    ) {
      continue;
    }

    const key = observationGroupKey(record);
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }

  const comparisons: Array<{ current: PriceRecord; previous: PriceRecord }> = [];
  for (const group of groups.values()) {
    const byDate = new Map<string, PriceRecord[]>();
    for (const record of group) {
      const observations = byDate.get(record.date) ?? [];
      observations.push(record);
      byDate.set(record.date, observations);
    }

    const uniqueDailyRecords: PriceRecord[] = [];
    for (const observations of byDate.values()) {
      const prices = new Set(observations.map((record) => record.modalPrice));
      if (prices.size === 1) uniqueDailyRecords.push(observations[0]!);
    }
    uniqueDailyRecords.sort((a, b) => b.date.localeCompare(a.date));
    if (uniqueDailyRecords.length >= 2) {
      comparisons.push({
        current: uniqueDailyRecords[0]!,
        previous: uniqueDailyRecords[1]!,
      });
    }
  }
  return comparisons;
}

function istClock(now = new Date()): { weekday: string; minuteOfDay: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? -1);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? -1);
  return { weekday, minuteOfDay: hour * 60 + minute };
}

export function isDailySummaryWindow(now = new Date()) {
  const { minuteOfDay } = istClock(now);
  return (
    minuteOfDay >= DAILY_SUMMARY_START_MINUTE_IST && minuteOfDay < DAILY_SUMMARY_END_MINUTE_IST
  );
}

/** True during active APMC auction hours: 08:30–18:30 IST, Mon–Sat. */
export function isIntradayMarketWindow(now = new Date()) {
  const { weekday, minuteOfDay } = istClock(now);
  if (weekday === "Sun") return false;
  return (
    minuteOfDay >= INTRADAY_WINDOW_START_MINUTE_IST && minuteOfDay < INTRADAY_WINDOW_END_MINUTE_IST
  );
}

export function selectDailySummaryCrops(
  selectedCrops: string[] | null | undefined,
  savedCrops: string[] | null | undefined,
  limit = 4,
): string[] {
  const normalizedSelected = Array.isArray(selectedCrops)
    ? selectedCrops.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  if (normalizedSelected.length > 0) return normalizedSelected.slice(0, limit);
  const normalizedSaved = Array.isArray(savedCrops)
    ? savedCrops.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  return normalizedSaved.slice(0, limit);
}

export function isValidRealMarketRecord(
  record: PriceRecord | null | undefined,
): record is PriceRecord {
  if (!record) return false;
  if (
    record.providerId === FALLBACK_MARKET_PROVIDER ||
    record.providerId === BENCHMARK_MARKET_PROVIDER
  ) {
    return false;
  }
  return (
    !isBadText(record.commodity) &&
    !isBadText(record.market) &&
    isIsoDate(record.date) &&
    Number.isFinite(record.modalPrice) &&
    record.modalPrice > 0 &&
    record.currency === "INR"
  );
}

export function computeMedianModalPrice(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) return valid[mid]!;
  return (valid[mid - 1]! + valid[mid]!) / 2;
}

/**
 * Outlier quarantine: rejects any modal price > 1.75x or < 0.45x the local belt median
 * (when 3+ local peer rows exist), or relative to the baseline modal when fewer than 3 peers exist.
 */
export function isOutlierModalPrice(
  modalPrice: number,
  peerModals: number[] = [],
  baselineModal?: number | null,
): boolean {
  if (!Number.isFinite(modalPrice) || modalPrice <= 0) return true;
  const cleanPeers = peerModals.filter((v) => Number.isFinite(v) && v > 0);
  if (cleanPeers.length >= 3) {
    const median = computeMedianModalPrice(cleanPeers);
    if (median !== null && median > 0) {
      if (modalPrice > median * OUTLIER_HIGH_MULTIPLIER) return true;
      if (modalPrice < median * OUTLIER_LOW_MULTIPLIER) return true;
    }
  }
  if (baselineModal != null && Number.isFinite(baselineModal) && baselineModal > 0) {
    if (modalPrice > baselineModal * OUTLIER_HIGH_MULTIPLIER) return true;
    if (modalPrice < baselineModal * OUTLIER_LOW_MULTIPLIER) return true;
  }
  return false;
}

function isValidMorningItem(item: MorningMarketSummaryItem): boolean {
  return (
    !isBadText(item.cropName) &&
    !isBadText(item.market) &&
    isIsoDate(item.date) &&
    Number.isFinite(item.modalPrice) &&
    item.modalPrice > 0
  );
}

function computeMorningDelta(item: MorningMarketSummaryItem): {
  deltaRs: number | null;
  deltaPct: number | null;
} {
  if (
    item.previousModalPrice != null &&
    Number.isFinite(item.previousModalPrice) &&
    item.previousModalPrice > 0
  ) {
    const deltaRs = Math.round(item.modalPrice - item.previousModalPrice);
    const deltaPct = ((item.modalPrice - item.previousModalPrice) / item.previousModalPrice) * 100;
    return { deltaRs, deltaPct };
  }
  if (typeof item.changePercent === "number" && Number.isFinite(item.changePercent)) {
    const pct = item.changePercent;
    const prev = pct > -99 ? item.modalPrice / (1 + pct / 100) : null;
    const deltaRs = prev && prev > 0 ? Math.round(item.modalPrice - prev) : null;
    return { deltaRs, deltaPct: pct };
  }
  return { deltaRs: null, deltaPct: null };
}

function clipWordBoundary(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  const sliced = value.slice(0, maxChars).trimEnd();
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace >= Math.floor(maxChars * 0.55)) {
    return sliced.slice(0, lastSpace).trimEnd();
  }
  return sliced;
}

function buildMorningTitle(
  cropLabel: string,
  modalPrice: number,
  mandiShort: string,
  lang: NotificationLang,
): string {
  const unit = unitLabel(lang);
  const pricePart = `${formatRs(modalPrice)}${unit}`;
  const full = `${cropLabel} ${pricePart} · ${mandiShort}`;
  if (full.length <= MORNING_TITLE_MAX_CHARS) return full;

  // Progressively trim mandi name (never emit "...") so collapsed Android view stays crisp.
  const firstWordMandi = mandiShort.split(" ")[0] ?? mandiShort;
  const compactMandi = `${cropLabel} ${pricePart} · ${firstWordMandi}`;
  if (compactMandi.length <= MORNING_TITLE_MAX_CHARS) return compactMandi;

  const prefix = `${cropLabel} ${pricePart} · `;
  const remaining = MORNING_TITLE_MAX_CHARS - prefix.length;
  if (remaining >= 4) {
    return `${prefix}${firstWordMandi.slice(0, remaining).trimEnd()}`;
  }

  return clipWordBoundary(`${cropLabel} ${pricePart}`, MORNING_TITLE_MAX_CHARS);
}

function buildMorningChangePhrase(
  deltaRs: number | null,
  lang: NotificationLang,
  variant: "compact" | "expanded",
): string {
  const isFlat = deltaRs !== null && Math.abs(deltaRs) < 5;
  if (deltaRs === null) {
    if (lang === "mr") return "ताजा मंडी भाव";
    if (lang === "hi") return "ताज़ा मंडी भाव";
    return "Latest close";
  }
  if (isFlat) {
    if (lang === "mr") return variant === "expanded" ? "मागील दरापेक्षा दर स्थिर" : "दर स्थिर";
    if (lang === "hi") return variant === "expanded" ? "पिछले भाव से भाव स्थिर" : "भाव स्थिर";
    return "Steady vs last close";
  }
  const abs = formatRs(deltaRs);
  const up = deltaRs > 0;
  if (lang === "mr") {
    return up ? `मागील दरापेक्षा ${abs} वाढ` : `मागील दरापेक्षा ${abs} घट`;
  }
  if (lang === "hi") {
    return up ? `पिछले भाव से ${abs} बढ़ा` : `पिछले भाव से ${abs} कम`;
  }
  return up ? `Up ${abs} vs last close` : `Down ${abs} vs last close`;
}

export function formatMorningMarketLine(
  item: MorningMarketSummaryItem,
  lang: NotificationLang = "en",
  today = istToday(),
): string {
  if (!isValidMorningItem(item)) return "";
  const cropLabel = localizeCropLabel(item.cropId, item.cropName, lang);
  const mandi = cleanShortMandiName(item.market, lang);
  const unit = unitLabel(lang);
  const { deltaRs } = computeMorningDelta(item);
  const dateLabel = item.date === today ? "" : formatCompactDate(item.date, lang);
  const deltaPart =
    deltaRs === null
      ? ""
      : Math.abs(deltaRs) < 5
        ? lang === "mr"
          ? " (स्थिर)"
          : lang === "hi"
            ? " (स्थिर)"
            : " (Flat)"
        : ` (${deltaRs > 0 ? "+" : "−"}${formatRs(deltaRs)})`;
  const datePart = dateLabel ? ` · ${dateLabel}` : "";
  return `${cropLabel} ${formatRs(item.modalPrice)}${unit} · ${mandi}${deltaPart}${datePart}`;
}

/**
 * Formats the morning notification with ZERO weather, ZERO "Good morning" greeting,
 * ZERO "APMC" prefix noise, ZERO "(Yesterday)", and strict collapsed character limits:
 *   - Title <= 36 chars
 *   - Collapsed body <= 58 chars
 * Plus a richer expandedBody for Android BigTextStyle / in-app detail view.
 */
export function formatMorningSummaryNotification(input: {
  lang?: NotificationLang;
  fullName?: string | null | undefined;
  marketItems: MorningMarketSummaryItem[];
  runnerUps?: MorningMarketRunnerUp[];
  weather?: WeatherForecastDay | null;
  today?: string;
}): FormattedMorningNotification | null {
  const lang = input.lang ?? "en";
  const today = input.today ?? istToday();

  const validItems = input.marketItems.filter(isValidMorningItem);
  const top = validItems[0];
  if (!top) return null;

  const cropLabel = localizeCropLabel(top.cropId, top.cropName, lang);
  const mandiShort = cleanShortMandiName(top.market, lang);
  if (!cropLabel || !mandiShort) return null;

  const title = buildMorningTitle(cropLabel, top.modalPrice, mandiShort, lang);
  const { deltaRs, deltaPct } = computeMorningDelta(top);
  const isToday = top.date === today;
  const dateShort = isToday ? "" : formatCompactDate(top.date, lang);

  // Collapsed body (strictly <= 58 chars, never truncated with "...")
  let bodyPhrase = buildMorningChangePhrase(deltaRs, lang, "compact");
  let body = dateShort ? `${bodyPhrase} · ${dateShort}` : bodyPhrase;
  if (body.length > MORNING_BODY_MAX_CHARS) {
    // Drop verbose comparator words cleanly if ever over limit
    if (deltaRs !== null && Math.abs(deltaRs) >= 5) {
      const abs = formatRs(deltaRs);
      bodyPhrase =
        lang === "mr"
          ? deltaRs > 0
            ? `${abs} वाढ`
            : `${abs} घट`
          : lang === "hi"
            ? deltaRs > 0
              ? `${abs} बढ़ा`
              : `${abs} कम`
            : deltaRs > 0
              ? `Up ${abs}`
              : `Down ${abs}`;
    } else if (deltaRs !== null) {
      bodyPhrase = lang === "mr" ? "दर स्थिर" : lang === "hi" ? "भाव स्थिर" : "Flat vs close";
    }
    body = dateShort ? `${bodyPhrase} · ${dateShort}` : bodyPhrase;
    if (body.length > MORNING_BODY_MAX_CHARS) {
      body = clipWordBoundary(body, MORNING_BODY_MAX_CHARS);
    }
  }

  // Expanded / Big-Text body
  const pctStr =
    deltaPct !== null && Number.isFinite(deltaPct) && Math.abs(deltaRs ?? 0) >= 5
      ? ` (${deltaPct > 0 ? "+" : "−"}${Math.abs(deltaPct).toFixed(1)}%)`
      : "";
  const dateExpanded = dateShort ? ` (${dateShort})` : "";
  const line1Base =
    deltaRs === null
      ? lang === "mr"
        ? `ताजा मंडी भाव`
        : lang === "hi"
          ? `ताज़ा मंडी भाव`
          : `Latest mandi close`
      : Math.abs(deltaRs) < 5
        ? lang === "mr"
          ? `मागील दरापेक्षा दर स्थिर`
          : lang === "hi"
            ? `पिछले भाव से भाव स्थिर`
            : `Steady vs last close`
        : lang === "mr"
          ? `${deltaRs > 0 ? "वाढ" : "घट"} ${formatRs(deltaRs)}${pctStr} मागील दरापेक्षा`
          : lang === "hi"
            ? `पिछले भाव से ${formatRs(deltaRs)}${pctStr} ${deltaRs > 0 ? "बढ़ा" : "कम"}`
            : `${deltaRs > 0 ? "Up" : "Down"} ${formatRs(deltaRs)}${pctStr} vs last close`;
  const line1 = `${line1Base}${dateExpanded}.`;

  const expandedLines = [line1];
  const validRunnerUps = (input.runnerUps ?? [])
    .filter(
      (r) =>
        !isBadText(r.market) &&
        Number.isFinite(r.modalPrice) &&
        r.modalPrice > 0 &&
        (r.distanceKm == null || r.distanceKm <= LOCAL_RADIUS_KM),
    )
    .slice(0, 2);

  if (validRunnerUps.length > 0) {
    const unit = unitLabel(lang);
    const prefix = lang === "mr" ? "इतर: " : lang === "hi" ? "अन्य: " : "Also: ";
    const parts = validRunnerUps.map(
      (r) => `${cleanShortMandiName(r.market, lang)} ${formatRs(r.modalPrice)}${unit}`,
    );
    expandedLines.push(`${prefix}${parts.join(" · ")}`);
  }

  const secondCrop = validItems[1];
  if (secondCrop) {
    const c2Label = localizeCropLabel(secondCrop.cropId, secondCrop.cropName, lang);
    const c2Mandi = cleanShortMandiName(secondCrop.market, lang);
    const { deltaRs: d2 } = computeMorningDelta(secondCrop);
    const unit = unitLabel(lang);
    const d2Text =
      d2 !== null && Math.abs(d2) >= 5 ? ` (${d2 > 0 ? "+" : "−"}${formatRs(d2)})` : "";
    expandedLines.push(
      `${c2Label} ${formatRs(secondCrop.modalPrice)}${unit} · ${c2Mandi}${d2Text}`,
    );
  }

  const marketLines = validItems
    .map((item) => formatMorningMarketLine(item, lang, today))
    .filter(Boolean);

  return {
    title,
    body,
    expandedBody: expandedLines.join("\n"),
    marketLines,
    weatherLine: null,
  };
}

/**
 * Evaluates candidate crop/mandi prices for meaningful intraday moves with:
 * - Local radius guard (<= 120 km when distance is known)
 * - Stale/invalid date rejection (today & yesterday IST only)
 * - Outlier quarantine (> 1.75x or < 0.45x belt median or baseline)
 * - Exact deduplication on (crop, mandi, price_date, modal_price)
 * - 2-hour per-crop cooldown unless price moved another >= ₹75/q or >= 5%
 */
export function evaluateIntradayPriceMoves(input: {
  lang?: NotificationLang;
  candidates: IntradayMoveCandidate[];
  priorLogs: PriceAlertLogEntry[];
  now?: Date;
  minAbsMoveRs?: number;
  minPctMove?: number;
  cooldownMs?: number;
}): IntradayEvaluationResult {
  const lang = input.lang ?? "en";
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const minAbsRs = input.minAbsMoveRs ?? INTRADAY_MIN_ABS_MOVE_RS;
  const minPct = input.minPctMove ?? INTRADAY_MIN_PCT_MOVE;
  const cooldownMs = input.cooldownMs ?? INTRADAY_COOLDOWN_MS;

  const exactSent = new Set<string>();
  const latestByCropMandi = new Map<string, PriceAlertLogEntry>();
  const latestByCrop = new Map<string, PriceAlertLogEntry>();

  for (const log of input.priorLogs) {
    const cropKey = log.crop.trim().toLowerCase();
    const mandiKey = normalizeMandiKey(log.mandi);
    exactSent.add(`${cropKey}|${mandiKey}|${log.price_date}|${Math.round(log.last_alerted_modal)}`);

    const cmKey = `${cropKey}|${mandiKey}`;
    const prevCm = latestByCropMandi.get(cmKey);
    if (!prevCm || Date.parse(log.sent_at) > Date.parse(prevCm.sent_at)) {
      latestByCropMandi.set(cmKey, log);
    }

    const prevCrop = latestByCrop.get(cropKey);
    if (!prevCrop || Date.parse(log.sent_at) > Date.parse(prevCrop.sent_at)) {
      latestByCrop.set(cropKey, log);
    }
  }

  // Group peer modals per crop for belt-median outlier checks
  const peerModalsByCrop = new Map<string, number[]>();
  for (const c of input.candidates) {
    if (
      c.providerId === FALLBACK_MARKET_PROVIDER ||
      c.providerId === BENCHMARK_MARKET_PROVIDER ||
      !Number.isFinite(c.modalPrice) ||
      c.modalPrice <= 0 ||
      !isIsoDate(c.date) ||
      !isCurrentMarketDate(c.date, now) ||
      (c.distanceKm != null && c.distanceKm > LOCAL_RADIUS_KM)
    ) {
      continue;
    }
    const cropKey = c.cropId.trim().toLowerCase();
    const arr = peerModalsByCrop.get(cropKey) ?? [];
    arr.push(c.modalPrice);
    peerModalsByCrop.set(cropKey, arr);
  }

  const moves: DetectedIntradayMove[] = [];
  let quarantined = 0;
  let skippedBelowThreshold = 0;
  let skippedDuplicate = 0;
  let skippedCooldown = 0;
  let skippedStale = 0;
  let skippedOutOfRadius = 0;
  let skippedInvalid = 0;

  // Keep best valid candidate per crop (closest/largest verified move) after checks
  const bestByCrop = new Map<string, DetectedIntradayMove>();

  for (const c of input.candidates) {
    if (
      c.providerId === FALLBACK_MARKET_PROVIDER ||
      c.providerId === BENCHMARK_MARKET_PROVIDER ||
      isBadText(c.cropId) ||
      isBadText(c.cropName) ||
      isBadText(c.market) ||
      !Number.isFinite(c.modalPrice) ||
      c.modalPrice <= 0
    ) {
      skippedInvalid += 1;
      continue;
    }
    if (!isIsoDate(c.date) || !isCurrentMarketDate(c.date, now)) {
      skippedStale += 1;
      continue;
    }
    if (c.distanceKm != null && c.distanceKm > LOCAL_RADIUS_KM) {
      skippedOutOfRadius += 1;
      continue;
    }

    const cropKey = c.cropId.trim().toLowerCase();
    const mandiKey = normalizeMandiKey(c.market);
    const roundedModal = Math.round(c.modalPrice);

    // Exact dedupe: never alert on the exact same (crop, mandi, price_date, modal_price) twice
    if (exactSent.has(`${cropKey}|${mandiKey}|${c.date}|${roundedModal}`)) {
      skippedDuplicate += 1;
      continue;
    }

    const priorMandiLog = latestByCropMandi.get(`${cropKey}|${mandiKey}`);
    const baselineModal =
      priorMandiLog && priorMandiLog.last_alerted_modal > 0
        ? priorMandiLog.last_alerted_modal
        : c.previousModalPrice != null &&
            Number.isFinite(c.previousModalPrice) &&
            c.previousModalPrice > 0
          ? Math.round(c.previousModalPrice)
          : null;
    const baselineKind: "last_alert" | "last_close" =
      priorMandiLog && priorMandiLog.last_alerted_modal > 0 ? "last_alert" : "last_close";

    if (baselineModal === null) {
      skippedInvalid += 1;
      continue;
    }

    // Outlier quarantine against local belt median and baseline
    const beltPeers = c.peerModals?.length ? c.peerModals : (peerModalsByCrop.get(cropKey) ?? []);
    if (isOutlierModalPrice(roundedModal, beltPeers, baselineModal)) {
      quarantined += 1;
      continue;
    }

    const deltaRs = roundedModal - baselineModal;
    const deltaPct = (deltaRs / baselineModal) * 100;
    const meetsThreshold = Math.abs(deltaRs) >= minAbsRs || Math.abs(deltaPct) >= minPct;
    if (!meetsThreshold) {
      skippedBelowThreshold += 1;
      continue;
    }

    // Per-crop 2-hour cooldown unless the move is another >= 5% or >= ₹75/q beyond last alert
    const priorCropLog = latestByCrop.get(cropKey);
    if (priorCropLog) {
      const elapsed = nowMs - Date.parse(priorCropLog.sent_at);
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < cooldownMs) {
        const moveVsLastCropAlertRs = Math.abs(roundedModal - priorCropLog.last_alerted_modal);
        const moveVsLastCropAlertPct =
          priorCropLog.last_alerted_modal > 0
            ? (moveVsLastCropAlertRs / priorCropLog.last_alerted_modal) * 100
            : 0;
        if (moveVsLastCropAlertRs < minAbsRs && moveVsLastCropAlertPct < minPct) {
          skippedCooldown += 1;
          continue;
        }
      }
    }

    const candidateMove: DetectedIntradayMove = {
      cropId: c.cropId,
      cropName: localizeCropLabel(c.cropId, c.cropName, lang),
      mandiKey,
      marketRaw: c.market,
      marketDisplay: cleanShortMandiName(c.market, lang),
      date: c.date,
      previousModal: baselineModal,
      currentModal: roundedModal,
      deltaRs,
      deltaPct: Number(deltaPct.toFixed(1)),
      baselineKind,
      distanceKm: c.distanceKm ?? null,
      runnerUps: [],
    };

    const existingBest = bestByCrop.get(cropKey);
    if (!existingBest || Math.abs(candidateMove.deltaRs) > Math.abs(existingBest.deltaRs)) {
      bestByCrop.set(cropKey, candidateMove);
    }
  }

  // Attach up to 2 verified nearby non-outlier runner-ups per selected move
  for (const move of bestByCrop.values()) {
    const cropKey = move.cropId.trim().toLowerCase();
    const beltPeers = peerModalsByCrop.get(cropKey) ?? [];
    const runnerUps = input.candidates
      .filter(
        (c) =>
          c.cropId.trim().toLowerCase() === cropKey &&
          normalizeMandiKey(c.market) !== move.mandiKey &&
          !isBadText(c.market) &&
          Number.isFinite(c.modalPrice) &&
          c.modalPrice > 0 &&
          isIsoDate(c.date) &&
          isCurrentMarketDate(c.date, now) &&
          (c.distanceKm == null || c.distanceKm <= LOCAL_RADIUS_KM) &&
          !isOutlierModalPrice(c.modalPrice, beltPeers, null),
      )
      .sort((a, b) => b.modalPrice - a.modalPrice)
      .slice(0, 2)
      .map((r) => ({
        market: r.market,
        modalPrice: Math.round(r.modalPrice),
        distanceKm: r.distanceKm ?? null,
      }));
    moves.push({ ...move, runnerUps });
  }

  // Highest magnitude move first for clean lead ordering
  moves.sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));

  return {
    moves,
    quarantined,
    skippedBelowThreshold,
    skippedDuplicate,
    skippedCooldown,
    skippedStale,
    skippedOutOfRadius,
    skippedInvalid,
  };
}

/**
 * Formats 1 move or 2+ batched moves into crisp EN / MR / HI copy with zero robotic filler.
 */
export function formatIntradayPriceMoveNotification(input: {
  lang?: NotificationLang;
  district?: string | null;
  moves: DetectedIntradayMove[];
}): { title: string; body: string; expandedBody: string; url: string } | null {
  const lang = input.lang ?? "en";
  const moves = input.moves;
  if (!moves.length) return null;

  const unit = unitLabel(lang);

  if (moves.length === 1) {
    const m = moves[0]!;
    const up = m.deltaRs > 0;
    const sign = up ? "+" : "−";
    const absRs = formatRs(m.deltaRs);
    const absPct = `${Math.abs(m.deltaPct).toFixed(1)}%`;
    const newPrice = formatRs(m.currentModal);
    const oldPrice = formatRs(m.previousModal);
    const prevLabel =
      m.baselineKind === "last_alert"
        ? lang === "mr"
          ? "मागील अलर्टपेक्षा"
          : lang === "hi"
            ? "पिछले अलर्ट से"
            : "vs last alert"
        : lang === "mr"
          ? "मागील दरापेक्षा"
          : lang === "hi"
            ? "पिछले भाव से"
            : "vs last close";

    const title =
      lang === "mr"
        ? `${m.marketDisplay}मध्ये ${m.cropName} ${sign}${absRs}${unit} ${up ? "वाढला" : "घसरला"}`
        : lang === "hi"
          ? `${m.marketDisplay} में ${m.cropName} ${sign}${absRs}${unit} ${up ? "बढ़ा" : "गिरा"}`
          : `${m.cropName} ${up ? "jumped" : "dropped"} ${sign}${absRs}${unit} in ${m.marketDisplay}`;

    const body =
      lang === "mr"
        ? `आता ${newPrice}${unit} (${sign}${absPct} ${prevLabel}) · दर पहा`
        : lang === "hi"
          ? `अब ${newPrice}${unit} (${sign}${absPct} ${prevLabel}) · भाव देखें`
          : `Now ${newPrice}${unit} (${sign}${absPct} ${prevLabel}) · Compare rates`;

    const dateStr = formatCompactDate(m.date, lang);
    const expandedLines = [
      `${m.cropName} · ${m.marketDisplay}: ${oldPrice} → ${newPrice}${unit} (${sign}${absRs}, ${sign}${absPct})${dateStr ? ` · ${dateStr}` : ""}`,
    ];
    if (m.runnerUps.length > 0) {
      const prefix = lang === "mr" ? "इतर: " : lang === "hi" ? "अन्य: " : "Also: ";
      expandedLines.push(
        `${prefix}${m.runnerUps
          .map((r) => `${cleanShortMandiName(r.market, lang)} ${formatRs(r.modalPrice)}${unit}`)
          .join(" · ")}`,
      );
    }

    return {
      title,
      body,
      expandedBody: expandedLines.join("\n"),
      url: `/markets?crop=${encodeURIComponent(m.cropId)}&market=${encodeURIComponent(m.marketRaw)}`,
    };
  }

  // Batched 2+ moves in the same 30-min sweep
  const districtLabel = localizePlaceName(input.district, lang);
  const count = moves.length;
  const title = districtLabel
    ? lang === "mr"
      ? `${districtLabel}जवळ ${count} दरांत बदल`
      : lang === "hi"
        ? `${districtLabel} के पास ${count} भाव बदले`
        : `${count} rate moves near ${districtLabel}`
    : lang === "mr"
      ? `${count} पिक दरांत बदल`
      : lang === "hi"
        ? `${count} फसल भाव बदले`
        : `${count} crop rate moves`;

  const bodyParts = moves.slice(0, 2).map((m) => {
    const sign = m.deltaRs > 0 ? "+" : "−";
    return `${m.cropName} ${sign}${formatRs(m.deltaRs)} (${m.marketDisplay})`;
  });
  const extraCount = moves.length - bodyParts.length;
  const body = extraCount > 0 ? `${bodyParts.join(" · ")} +${extraCount}` : bodyParts.join(" · ");

  const expandedLines = moves.map((m) => {
    const sign = m.deltaRs > 0 ? "+" : "−";
    return `${m.cropName} · ${m.marketDisplay}: ${formatRs(m.previousModal)} → ${formatRs(m.currentModal)}${unit} (${sign}${formatRs(m.deltaRs)}, ${sign}${Math.abs(m.deltaPct).toFixed(1)}%)`;
  });

  const lead = moves[0]!;
  return {
    title,
    body,
    expandedBody: expandedLines.join("\n"),
    url: `/markets?crop=${encodeURIComponent(lead.cropId)}&market=${encodeURIComponent(lead.marketRaw)}`,
  };
}

export async function collectKeysetPages<T extends { user_id: string }>(
  fetchPage: (afterUserId: string | null, pageSize: number) => Promise<T[]>,
  pageSize = 500,
) {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("Page size must be a positive integer.");
  }

  const collected: T[] = [];
  let cursor: string | null = null;
  while (true) {
    const page = await fetchPage(cursor, pageSize);
    if (page.length > pageSize) {
      throw new Error("Notification preference page exceeded its requested size.");
    }
    if (page.length === 0) break;

    for (const row of page) {
      if (!row.user_id || (cursor !== null && row.user_id <= cursor)) {
        throw new Error("Notification preference pages were not strictly ordered.");
      }
      collected.push(row);
      cursor = row.user_id;
    }
    if (page.length < pageSize) break;
  }
  return collected;
}

export async function forEachIsolatedUser<T>(
  users: T[],
  processUser: (user: T) => Promise<void>,
  onFailure: (error: unknown) => void,
) {
  for (const user of users) {
    try {
      await processUser(user);
    } catch (error) {
      onFailure(error);
    }
  }
}

export function buildDefaultIntelligencePreference(userId: string) {
  return {
    user_id: userId,
    enabled: true,
    daily_summary_enabled: true,
    crop_alerts_enabled: true,
    weather_alerts: true,
    weather_intelligence_enabled: true,
    market_updates: true,
    selected_crops: [] as string[],
    preferred_state: null as string | null,
    preferred_district: null as string | null,
    preferred_market: null as string | null,
    price_threshold_percent: 5,
    quiet_hours_enabled: true,
    quiet_from: "22:00",
    quiet_to: "06:00",
  };
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day
  );
}

export function parseWeatherForecast(payload: unknown, today = istToday()): WeatherForecastResult {
  if (!payload || typeof payload !== "object" || !("daily" in payload)) {
    return { ok: false, reason: "invalid_payload" };
  }
  const daily = payload.daily;
  if (!daily || typeof daily !== "object") return { ok: false, reason: "invalid_payload" };

  const fields = daily as Record<string, unknown>;
  const date = Array.isArray(fields["time"]) ? fields["time"][0] : undefined;
  if (!isIsoDate(date)) return { ok: false, reason: "invalid_forecast_date" };
  if (date < today || date > addIsoDays(today, 1)) {
    return { ok: false, reason: "invalid_forecast_date" };
  }

  const measurements = [
    fields["temperature_2m_max"],
    fields["precipitation_probability_max"],
    fields["precipitation_sum"],
    fields["wind_speed_10m_max"],
  ].map((values) => (Array.isArray(values) ? values[0] : undefined));
  if (measurements.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
    return { ok: false, reason: "missing_measurement" };
  }

  const [temperatureMax, precipitationProbabilityMax, precipitationSum, windSpeedMax] =
    measurements as [number, number, number, number];
  if (
    temperatureMax < -90 ||
    temperatureMax > 65 ||
    precipitationProbabilityMax < 0 ||
    precipitationProbabilityMax > 100 ||
    precipitationSum < 0 ||
    windSpeedMax < 0
  ) {
    return { ok: false, reason: "missing_measurement" };
  }
  return {
    ok: true,
    forecast: { date, temperatureMax, precipitationProbabilityMax, precipitationSum, windSpeedMax },
  };
}

export async function fetchValidatedWeatherForecast(
  url: URL,
  fetcher: typeof fetch = fetch,
): Promise<WeatherForecastResult> {
  let response: Response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(10000) });
  } catch {
    return { ok: false, reason: "network_error" };
  }
  if (!response.ok) return { ok: false, reason: `http_${response.status}` };

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
  return parseWeatherForecast(payload);
}

function addIsoDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year!, month! - 1, day! + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}
