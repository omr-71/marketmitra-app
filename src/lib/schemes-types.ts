import type { Lang } from "./crops";
import { getStateNameByCode } from "./schemes-states";

export type SchemeLevel = "central" | "state";

export type SchemeStatus = "active" | "seasonal" | "new" | "archived";

export type SchemeCategoryId =
  | "cash"
  | "insurance"
  | "loans"
  | "irrigation"
  | "machinery"
  | "solar"
  | "organic"
  | "livestock"
  | "storage"
  | "market";

export type SchemeLocalizedText = Record<Lang, string>;
export type SchemeLocalizedList = Record<Lang, readonly string[]>;

export type SchemeDocItem = {
  id: string;
  label: SchemeLocalizedText;
};

export type SchemeFaqItem = {
  q: SchemeLocalizedText;
  a: SchemeLocalizedText;
};

export type FarmerScheme = {
  id: string;
  slug: string;
  level: SchemeLevel;
  stateCode: string; // "IN" for central, "MH"/"UP"/etc. for state
  category: SchemeCategoryId;
  status: SchemeStatus;
  title: SchemeLocalizedText;
  shortTitle: SchemeLocalizedText;
  dept: SchemeLocalizedText;
  benefitHeadline: SchemeLocalizedText;
  summary: SchemeLocalizedText;
  whoEligible: SchemeLocalizedList;
  whoExcluded: SchemeLocalizedList;
  documents: readonly SchemeDocItem[];
  applySteps: SchemeLocalizedList;
  faqs: readonly SchemeFaqItem[];
  deadlineText: SchemeLocalizedText;
  applyMode: SchemeLocalizedText;
  portalUrl: string;
  appName?: string | null;
  helpline?: string | null;
  sourceName: string;
  sourceUrl: string;
  relatedSlugs?: readonly string[];
  verifiedAt: string; // ISO date or timestamp
  publishedAt: string; // ISO date or timestamp
};

export const SCHEME_CATEGORIES: readonly {
  id: SchemeCategoryId;
  label: SchemeLocalizedText;
}[] = [
  { id: "cash", label: { en: "Cash Help", mr: "थेट मदत", hi: "नकद मदद" } },
  { id: "insurance", label: { en: "Crop Insurance", mr: "पीक विमा", hi: "फसल बीमा" } },
  { id: "loans", label: { en: "Loans", mr: "कर्ज", hi: "कर्ज़" } },
  { id: "irrigation", label: { en: "Irrigation", mr: "सिंचन", hi: "सिंचाई" } },
  { id: "machinery", label: { en: "Machinery", mr: "यंत्रसामग्री", hi: "मशीनरी" } },
  { id: "solar", label: { en: "Solar", mr: "सौर पंप", hi: "सोलर पंप" } },
  { id: "organic", label: { en: "Organic", mr: "सेंद्रिय", hi: "जैविक" } },
  { id: "livestock", label: { en: "Livestock", mr: "पशुपालन", hi: "पशुपालन" } },
  { id: "storage", label: { en: "Storage", mr: "साठवणूक", hi: "भंडारण" } },
  { id: "market", label: { en: "Mandi & ID", mr: "बाजार व ID", hi: "मंडी व ID" } },
] as const;

export const QUICK_NEEDS: readonly {
  id: string;
  label: SchemeLocalizedText;
  category: SchemeCategoryId;
  query?: string;
}[] = [
  { id: "cash", label: { en: "Get ₹ cash", mr: "₹ थेट मदत", hi: "₹ नकद सहायता" }, category: "cash" },
  { id: "protect", label: { en: "Protect crop", mr: "पीक संरक्षण", hi: "फसल बचाएँ" }, category: "insurance" },
  { id: "loan", label: { en: "Low-interest loan", mr: "स्वस्त कर्ज", hi: "सस्ता कर्ज़" }, category: "loans" },
  { id: "solar", label: { en: "Drip / solar pump", mr: "ठिबक / सौर पंप", hi: "ड्रिप / सोलर पंप" }, category: "solar" },
  { id: "tractor", label: { en: "Buy tractor / tool", mr: "ट्रॅक्टर / अवजारे", hi: "ट्रैक्टर / यंत्र" }, category: "machinery" },
] as const;

const MONTHS_BY_LANG: Record<Lang, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  mr: ["जाने", "फेब्रु", "मार्च", "एप्रि", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुल", "अग", "सितं", "अक्टू", "नवं", "दिसं"],
};

/** Formats ISO date/timestamp cleanly with Western digits (e.g. "20 Dec 2026" / "20 डिसें 2026"). */
export function formatSchemeHumanDate(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  let year: number;
  let month: number;
  let day: number;
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    year = parsed.getUTCFullYear();
    month = parsed.getUTCMonth() + 1;
    day = parsed.getUTCDate();
  }
  const monthLabel = MONTHS_BY_LANG[lang][month - 1] ?? MONTHS_BY_LANG.en[month - 1] ?? "";
  return `${day} ${monthLabel} ${year}`;
}

export function formatSyncUpdatedLabel(iso: string | null | undefined, lang: Lang): string {
  if (!iso) {
    return lang === "mr" ? "आज अपडेट केले" : lang === "hi" ? "आज अपडेट" : "Updated Today";
  }
  const parsed = new Date(iso);
  if (!Number.isNaN(parsed.getTime())) {
    const now = new Date();
    const sameDay =
      parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) ===
      now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (sameDay) {
      return lang === "mr" ? "आज अपडेट केले" : lang === "hi" ? "आज अपडेट" : "Updated Today";
    }
  }
  const formatted = formatSchemeHumanDate(iso, lang);
  return lang === "mr"
    ? `अपडेट: ${formatted}`
    : lang === "hi"
      ? `अपडेट: ${formatted}`
      : `Updated ${formatted}`;
}

export function formatSchemeCount(count: number, lang: Lang): string {
  if (lang === "mr") {
    return `${count} योजना`;
  }
  if (lang === "hi") {
    return count === 1 ? "1 योजना" : `${count} योजनाएँ`;
  }
  return count === 1 ? "1 scheme" : `${count} schemes`;
}

export function isRecentlyAddedScheme(publishedAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!publishedAt) return false;
  const ts = Date.parse(publishedAt);
  if (!Number.isFinite(ts)) return false;
  const ageDays = (nowMs - ts) / 86_400_000;
  return ageDays >= 0 && ageDays <= 14;
}

export function formatSchemeLevelBadge(scheme: Pick<FarmerScheme, "level" | "stateCode">, lang: Lang): string {
  if (scheme.level === "central") {
    return lang === "mr" ? "केंद्र" : lang === "hi" ? "केंद्र" : "CENTRAL";
  }
  const st = getStateNameByCode(scheme.stateCode, lang);
  const statePrefix = lang === "mr" ? "राज्य" : lang === "hi" ? "राज्य" : "STATE";
  return `${statePrefix} · ${st}`;
}

export function buildSchemeWhatsAppUrl(scheme: FarmerScheme, lang: Lang): string {
  const title = scheme.shortTitle[lang] || scheme.title[lang];
  const benefit = scheme.benefitHeadline[lang];
  const who = scheme.whoEligible[lang][0] ?? "";
  const link = `https://www.marketmitra.app/schemes/${scheme.slug}`;

  const lines =
    lang === "mr"
      ? [
          `*${title}*`,
          `फायदा: ${benefit}`,
          who ? `पात्रता: ${who}` : "",
          `अधिकृत पोर्टल: ${scheme.portalUrl}`,
          `MarketMitra वर पूर्ण माहिती: ${link}`,
        ]
      : lang === "hi"
        ? [
            `*${title}*`,
            `लाभ: ${benefit}`,
            who ? `पात्रता: ${who}` : "",
            `आधिकारिक पोर्टल: ${scheme.portalUrl}`,
            `MarketMitra पर पूरी जानकारी: ${link}`,
          ]
        : [
            `*${title}*`,
            `Benefit: ${benefit}`,
            who ? `Who gets it: ${who}` : "",
            `Official portal: ${scheme.portalUrl}`,
            `Full details on MarketMitra: ${link}`,
          ];

  return `https://wa.me/?text=${encodeURIComponent(lines.filter(Boolean).join("\n"))}`;
}

export type FarmerSchemeDbRow = {
  id: string;
  slug: string;
  level: string;
  state_code: string;
  category: string;
  status: string;
  title_en: string;
  title_mr: string;
  title_hi: string;
  short_title_en: string;
  short_title_mr: string;
  short_title_hi: string;
  benefit_headline_en: string;
  benefit_headline_mr: string;
  benefit_headline_hi: string;
  summary_en: string;
  summary_mr: string;
  summary_hi: string;
  who_eligible_en: unknown;
  who_eligible_mr: unknown;
  who_eligible_hi: unknown;
  who_excluded_en: unknown;
  who_excluded_mr: unknown;
  who_excluded_hi: unknown;
  documents_json: unknown;
  apply_steps_en: unknown;
  apply_steps_mr: unknown;
  apply_steps_hi: unknown;
  faqs_json: unknown;
  deadline_text_en: string;
  deadline_text_mr: string;
  deadline_text_hi: string;
  apply_mode_en: string;
  apply_mode_mr: string;
  apply_mode_hi: string;
  portal_url: string;
  app_name: string | null;
  helpline: string | null;
  source_name: string;
  source_url: string;
  related_slugs: string[] | null;
  verified_at: string;
  published_at: string;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function asDocItems(value: unknown): SchemeDocItem[] {
  if (!Array.isArray(value)) return [];
  const out: SchemeDocItem[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i] as Record<string, unknown> | string | null;
    if (typeof item === "string" && item.trim()) {
      out.push({ id: `doc-${i}`, label: { en: item, mr: item, hi: item } });
    } else if (item && typeof item === "object") {
      const labelObj = item["label"] as Record<string, unknown> | undefined;
      const en = String(labelObj?.["en"] ?? item["en"] ?? "").trim();
      const mr = String(labelObj?.["mr"] ?? item["mr"] ?? en).trim();
      const hi = String(labelObj?.["hi"] ?? item["hi"] ?? en).trim();
      if (en) {
        out.push({ id: String(item["id"] ?? `doc-${i}`), label: { en, mr, hi } });
      }
    }
  }
  return out;
}

function asFaqItems(value: unknown): SchemeFaqItem[] {
  if (!Array.isArray(value)) return [];
  const out: SchemeFaqItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const obj = raw as Record<string, unknown>;
    const q = obj["q"] as Record<string, unknown> | undefined;
    const a = obj["a"] as Record<string, unknown> | undefined;
    const qEn = String(q?.["en"] ?? "").trim();
    const aEn = String(a?.["en"] ?? "").trim();
    if (!qEn || !aEn) continue;
    out.push({
      q: {
        en: qEn,
        mr: String(q?.["mr"] ?? qEn).trim(),
        hi: String(q?.["hi"] ?? qEn).trim(),
      },
      a: {
        en: aEn,
        mr: String(a?.["mr"] ?? aEn).trim(),
        hi: String(a?.["hi"] ?? aEn).trim(),
      },
    });
  }
  return out;
}

const VALID_CATEGORIES = new Set<string>(SCHEME_CATEGORIES.map((c) => c.id));

export function mapDbRowToFarmerScheme(row: FarmerSchemeDbRow): FarmerScheme {
  const category = (VALID_CATEGORIES.has(row.category) ? row.category : "cash") as SchemeCategoryId;
  const level: SchemeLevel = row.level === "state" ? "state" : "central";
  const status: SchemeStatus =
    row.status === "seasonal" || row.status === "new" || row.status === "archived"
      ? row.status
      : "active";

  return {
    id: row.id,
    slug: row.slug,
    level,
    stateCode: row.state_code || "IN",
    category,
    status,
    title: { en: row.title_en, mr: row.title_mr || row.title_en, hi: row.title_hi || row.title_en },
    shortTitle: {
      en: row.short_title_en || row.title_en,
      mr: row.short_title_mr || row.title_mr || row.title_en,
      hi: row.short_title_hi || row.title_hi || row.title_en,
    },
    dept: {
      en: row.source_name,
      mr: row.source_name,
      hi: row.source_name,
    },
    benefitHeadline: {
      en: row.benefit_headline_en,
      mr: row.benefit_headline_mr || row.benefit_headline_en,
      hi: row.benefit_headline_hi || row.benefit_headline_en,
    },
    summary: {
      en: row.summary_en,
      mr: row.summary_mr || row.summary_en,
      hi: row.summary_hi || row.summary_en,
    },
    whoEligible: {
      en: asStringArray(row.who_eligible_en),
      mr: asStringArray(row.who_eligible_mr),
      hi: asStringArray(row.who_eligible_hi),
    },
    whoExcluded: {
      en: asStringArray(row.who_excluded_en),
      mr: asStringArray(row.who_excluded_mr),
      hi: asStringArray(row.who_excluded_hi),
    },
    documents: asDocItems(row.documents_json),
    applySteps: {
      en: asStringArray(row.apply_steps_en),
      mr: asStringArray(row.apply_steps_mr),
      hi: asStringArray(row.apply_steps_hi),
    },
    faqs: asFaqItems(row.faqs_json),
    deadlineText: {
      en: row.deadline_text_en || "Open year-round",
      mr: row.deadline_text_mr || "वर्षभर अर्ज सुरू",
      hi: row.deadline_text_hi || "साल भर आवेदन खुला",
    },
    applyMode: {
      en: row.apply_mode_en || "Online / CSC",
      mr: row.apply_mode_mr || "ऑनलाइन / CSC",
      hi: row.apply_mode_hi || "ऑनलाइन / CSC",
    },
    portalUrl: row.portal_url,
    appName: row.app_name,
    helpline: row.helpline,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    relatedSlugs: row.related_slugs ?? [],
    verifiedAt: row.verified_at,
    publishedAt: row.published_at,
  };
}
