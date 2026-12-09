import type { Lang } from "./crops";

export const DEFAULT_EDGE_VOICES = {
  mr: "mr-IN-AarohiNeural",
  hi: "hi-IN-SwaraNeural",
  en: "en-IN-NeerjaNeural",
} as const satisfies Record<Lang, string>;

export const MALE_EDGE_VOICES = {
  mr: "mr-IN-ManoharNeural",
  hi: "hi-IN-MadhurNeural",
  en: "en-IN-PrabhatNeural",
} as const satisfies Record<Lang, string>;

export type SpeechMood = "friendly" | "informative" | "concerned" | "reassuring" | "happy";

export type EdgeProsody = {
  rate: string;
  pitch: string;
  volume: string;
};

type UnitLexicon = {
  rupees: string;
  per: string;
  to: string;
  about: string;
  percent: string;
  degreesCelsius: string;
  kmPerHour: string;
  km: string;
  mm: string;
  mlPerLiter: string;
  gramsPerLiter: string;
  ml: string;
  liter: string;
  kg: string;
  gram: string;
  quintal: string;
  ton: string;
  acre: string;
  hectare: string;
  bag: string;
  box: string;
  crate: string;
  dozen: string;
  apmc: string;
  msp: string;
  and: string;
  forExample: string;
  thatIs: string;
  etc: string;
};

const LEXICON: Record<Lang, UnitLexicon> = {
  en: {
    rupees: "rupees",
    per: "per",
    to: "to",
    about: "about",
    percent: "percent",
    degreesCelsius: "degrees Celsius",
    kmPerHour: "kilometers per hour",
    km: "kilometers",
    mm: "millimeters",
    mlPerLiter: "milliliters per liter",
    gramsPerLiter: "grams per liter",
    ml: "milliliters",
    liter: "liters",
    kg: "kilograms",
    gram: "grams",
    quintal: "quintal",
    ton: "ton",
    acre: "acre",
    hectare: "hectare",
    bag: "bag",
    box: "box",
    crate: "crate",
    dozen: "dozen",
    apmc: "A P M C",
    msp: "M S P",
    and: "and",
    forExample: "for example",
    thatIs: "that is",
    etc: "and more",
  },
  mr: {
    rupees: "रुपये",
    per: "प्रति",
    to: "ते",
    about: "सुमारे",
    percent: "टक्के",
    degreesCelsius: "अंश सेल्सिअस",
    kmPerHour: "किलोमीटर प्रति तास",
    km: "किलोमीटर",
    mm: "मिलिमीटर",
    mlPerLiter: "मिलिलीटर प्रति लिटर",
    gramsPerLiter: "ग्रॅम प्रति लिटर",
    ml: "मिलिलीटर",
    liter: "लिटर",
    kg: "किलो",
    gram: "ग्रॅम",
    quintal: "क्विंटल",
    ton: "टन",
    acre: "एकर",
    hectare: "हेक्टर",
    bag: "पोते",
    box: "बॉक्स",
    crate: "क्रेट",
    dozen: "डझन",
    apmc: "एपीएमसी",
    msp: "एमएसपी",
    and: "आणि",
    forExample: "उदाहरणार्थ",
    thatIs: "म्हणजेच",
    etc: "इत्यादी",
  },
  hi: {
    rupees: "रुपये",
    per: "प्रति",
    to: "से",
    about: "लगभग",
    percent: "प्रतिशत",
    degreesCelsius: "डिग्री सेल्सियस",
    kmPerHour: "किलोमीटर प्रति घंटा",
    km: "किलोमीटर",
    mm: "मिलीमीटर",
    mlPerLiter: "मिलीलीटर प्रति लीटर",
    gramsPerLiter: "ग्राम प्रति लीटर",
    ml: "मिलीलीटर",
    liter: "लीटर",
    kg: "किलो",
    gram: "ग्राम",
    quintal: "क्विंटल",
    ton: "टन",
    acre: "एकड़",
    hectare: "हेक्टेयर",
    bag: "बोरी",
    box: "बॉक्स",
    crate: "क्रेट",
    dozen: "दर्जन",
    apmc: "एपीएमसी",
    msp: "एमएसपी",
    and: "और",
    forExample: "जैसे",
    thatIs: "यानी",
    etc: "आदि",
  },
};

function normalizeNumericDigits(raw: string): string {
  // Remove Indian/Western thousands separators like 3,760 or ३,७६० -> 3760 / ३७६०.
  return raw.replace(/,(?=[0-9०-९]{2,3}(?![0-9०-९]))/g, "");
}

function spokenUnitLabel(rawUnit: string, lex: UnitLexicon): string {
  const unit = rawUnit.trim().toLowerCase();
  if (
    unit === "qtl" ||
    unit === "qtls" ||
    unit === "quintal" ||
    unit === "quintals" ||
    unit === "क्विंटल"
  ) {
    return lex.quintal;
  }
  if (
    unit === "kg" ||
    unit === "kgs" ||
    unit === "kilo" ||
    unit === "kilogram" ||
    unit === "kilograms" ||
    unit === "किलो"
  ) {
    return lex.kg;
  }
  if (unit === "g" || unit === "gm" || unit === "gms" || unit === "gram" || unit === "grams") {
    return lex.gram;
  }
  if (unit === "ton" || unit === "tons" || unit === "tonne" || unit === "tonnes" || unit === "mt") {
    return lex.ton;
  }
  if (unit === "acre" || unit === "acres" || unit === "एकर" || unit === "एकड़") {
    return lex.acre;
  }
  if (unit === "ha" || unit === "hectare" || unit === "hectares") {
    return lex.hectare;
  }
  if (unit === "bag" || unit === "bags") return lex.bag;
  if (unit === "box" || unit === "boxes") return lex.box;
  if (unit === "crate" || unit === "crates") return lex.crate;
  if (unit === "dozen" || unit === "doz") return lex.dozen;
  if (
    unit === "l" ||
    unit === "ltr" ||
    unit === "liter" ||
    unit === "litre" ||
    unit === "liters" ||
    unit === "litres"
  ) {
    return lex.liter;
  }
  return rawUnit;
}

const PER_UNIT_PATTERN =
  "(?:quintals?|qtls?|क्विंटल|kgs?|kilograms?|kilo|किलो|gms?|grams?|tonnes?|tons?|mt|acres?|एकर|एकड़|hectares?|ha|bags?|boxes?|crates?|dozens?|doz|liters?|litres?|ltr|l)";

/**
 * Prepares assistant text so Microsoft Edge Neural TTS delivers it like warm,
 * natural human speech: strips markdown/emojis/URLs, spells out Indian farm
 * currency/units in the active language, and smooths line/dash pauses.
 */
export function conditionTextForSpeech(input: string, lang: Lang): string {
  const lex = LEXICON[lang];
  let text = input.normalize("NFC");

  // 1. Strip code fences, markdown links, and raw URLs.
  text = text.replace(/```[\s\S]*?```/g, " ");
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.|\/)[^)]+\)/gi, "$1");
  text = text.replace(/\bhttps?:\/\/\S+/gi, "");
  text = text.replace(/\bwww\.\S+/gi, "");

  // 2. Strip emojis, pictographs, and decorative symbols while keeping Devanagari/Latin text.
  text = text.replace(/\p{Extended_Pictographic}/gu, "");
  text = text.replace(/[\uFE0E\uFE0F\u200D]/g, "");
  text = text.replace(/[→←↑↓↗↘↖↙⇒⇐•▪▸▹◦●○■□◆◇★☆✓✔✕✖✗✘]/g, " ");

  // 3. Strip markdown formatting tokens while preserving line structure for pause normalization.
  text = text.replace(/`([^`]+)`/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/~~([^~]+)~~/g, "$1");
  text = text.replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:।]|$)/g, "$1$2");
  text = text.replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?;:।]|$)/g, "$1$2");
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  text = text.replace(/^\s*>\s?/gm, "");
  text = text.replace(/^\s*[-*+]\s+/gm, "");
  text = text.replace(/[*_#`]/g, "");

  // 4. Convert currency + range + per-unit phrases into natural spoken wording.
  //    Example: ₹2,800–₹3,400/quintal -> 2800 to 3400 rupees per quintal
  const NUM_PATTERN = "[0-9०-९][0-9०-९,]*(?:\\.[0-9०-९]+)?";
  const currencyRangePerUnit = new RegExp(
    `(?:₹|Rs\\.?|INR)\\s*(${NUM_PATTERN})\\s*(?:[-–—]|to)\\s*(?:₹|Rs\\.?|INR)?\\s*(${NUM_PATTERN})\\s*(?:\\/|per\\s+)(${PER_UNIT_PATTERN})(?![\\p{L}\\p{N}])`,
    "giu",
  );
  text = text.replace(currencyRangePerUnit, (_m, a: string, b: string, u: string) => {
    const start = normalizeNumericDigits(a);
    const end = normalizeNumericDigits(b);
    return `${start} ${lex.to} ${end} ${lex.rupees} ${lex.per} ${spokenUnitLabel(u, lex)}`;
  });

  //    Example: ₹3,760/quintal or ₹३,७६०/क्विंटल -> 3760 rupees per quintal / ३७६० रुपये प्रति क्विंटल
  const currencyPerUnit = new RegExp(
    `(?:₹|Rs\\.?|INR)\\s*(${NUM_PATTERN})\\s*(?:\\/|per\\s+)(${PER_UNIT_PATTERN})(?![\\p{L}\\p{N}])`,
    "giu",
  );
  text = text.replace(currencyPerUnit, (_m, amount: string, u: string) => {
    return `${normalizeNumericDigits(amount)} ${lex.rupees} ${lex.per} ${spokenUnitLabel(u, lex)}`;
  });

  //    Example: ₹2,800–₹3,400 -> 2800 to 3400 rupees
  const currencyRange = new RegExp(
    `(?:₹|Rs\\.?|INR)\\s*(${NUM_PATTERN})\\s*[-–—]\\s*(?:₹|Rs\\.?|INR)?\\s*(${NUM_PATTERN})`,
    "giu",
  );
  text = text.replace(
    currencyRange,
    (_m, a: string, b: string) =>
      `${normalizeNumericDigits(a)} ${lex.to} ${normalizeNumericDigits(b)} ${lex.rupees}`,
  );

  //    Example: ₹3,760 -> 3760 rupees
  const currencySingle = new RegExp(`(?:₹|Rs\\.?|INR)\\s*(${NUM_PATTERN})`, "giu");
  text = text.replace(
    currencySingle,
    (_m, amount: string) => `${normalizeNumericDigits(amount)} ${lex.rupees}`,
  );

  // 5. Convert agricultural, weather, and dosage units cleanly.
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*°\s*C\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.degreesCelsius}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*(?:km\/h|kmph|kph)\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.kmPerHour}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*ml\s*\/\s*(?:l|ltr|liter|litre)\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.mlPerLiter}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*(?:g|gm|gms)\s*\/\s*(?:l|ltr|liter|litre)\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.gramsPerLiter}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*mm\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.mm}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*km\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.km}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*ml\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.ml}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*kgs?\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.kg}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*qtls?\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.quintal}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*(?:gms?|grams?)\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.gram}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*ha\b/gi,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.hectare}`,
  );

  // Approximate and percentage values (e.g., ~7.5% -> about 7.5 percent)
  text = text.replace(
    /~\s*(\d[\d,]*(?:\.\d+)?)\s*%/g,
    (_m, n: string) => `${lex.about} ${normalizeNumericDigits(n)} ${lex.percent}`,
  );
  text = text.replace(
    /(\d[\d,]*(?:\.\d+)?)\s*%/g,
    (_m, n: string) => `${normalizeNumericDigits(n)} ${lex.percent}`,
  );
  text = text.replace(
    /~\s*(\d[\d,]*(?:\.\d+)?)/g,
    (_m, n: string) => `${lex.about} ${normalizeNumericDigits(n)}`,
  );

  // Common abbreviations and ampersands
  text = text.replace(/\bAPMC\b/g, lex.apmc);
  text = text.replace(/\bMSP\b/g, lex.msp);
  text = text.replace(/\be\.g\.,?/gi, lex.forExample);
  text = text.replace(/\bi\.e\.,?/gi, lex.thatIs);
  text = text.replace(/\betc\./gi, lex.etc);
  text = text.replace(/\bapprox\.?/gi, lex.about);
  text = text.replace(/\s*&\s*/g, ` ${lex.and} `);

  // Strip commas inside remaining formatted numbers (e.g., 1,25,000 -> 125000)
  text = text.replace(/\b\d{1,3}(?:,\d{2,3})+\b/g, (num) => normalizeNumericDigits(num));

  // 6. Normalize sentence pauses (newlines, long dashes, middots, pipes).
  const lines = text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (/[.!?।,:;]$/.test(line)) return line;
      return `${line}.`;
    });
  text = lines.join(" ");

  text = text.replace(/\s*[—–]\s*/g, ", ");
  text = text.replace(/\s*--\s*/g, ", ");
  text = text.replace(/\s*[·|]\s*/g, ", ");
  text = text.replace(/\.{2,}/g, ".");
  text = text.replace(/([!?,;।])\1+/g, "$1");
  text = text.replace(/,\s*([.!?।])/g, "$1");
  text = text.replace(/\s+([.,!?;:।])/g, "$1");
  text = text.replace(/\s{2,}/g, " ").trim();

  return text;
}

/** Escapes XML special characters before embedding text in SSML. */
export function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const MOOD_PROSODY_OFFSET: Record<SpeechMood, { rateDelta: number; pitchDeltaHz: number }> = {
  friendly: { rateDelta: 0, pitchDeltaHz: 0 },
  informative: { rateDelta: 0, pitchDeltaHz: 0 },
  concerned: { rateDelta: -3, pitchDeltaHz: -1 },
  reassuring: { rateDelta: -4, pitchDeltaHz: 1 },
  happy: { rateDelta: 2, pitchDeltaHz: 1 },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function formatSigned(value: number, suffix: "%" | "Hz"): string {
  const rounded = Math.round(value);
  return `${rounded >= 0 ? "+" : ""}${rounded}${suffix}`;
}

/**
 * Builds gentle conversational prosody anchored at rate "-4%" and pitch "+2Hz"
 * for warm, unhurried, human-like delivery.
 */
export function buildProsodyOptions(options?: {
  speed?: number;
  mood?: SpeechMood;
  rateOffset?: number;
  pitchOffsetHz?: number;
}): EdgeProsody {
  const speed = clamp(options?.speed ?? 1, 0.7, 1.4);
  const moodOffset = MOOD_PROSODY_OFFSET[options?.mood ?? "informative"];
  const ratePct = clamp(
    Math.round((speed - 1) * 75) - 4 + moodOffset.rateDelta + (options?.rateOffset ?? 0),
    -30,
    30,
  );
  const pitchHz = clamp(2 + moodOffset.pitchDeltaHz + (options?.pitchOffsetHz ?? 0), -6, 6);

  return {
    rate: formatSigned(ratePct, "%"),
    pitch: formatSigned(pitchHz, "Hz"),
    volume: "default",
  };
}
