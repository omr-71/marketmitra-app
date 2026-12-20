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
  { id: "cash", label: { en: "Cash", mr: "थेट मदत", hi: "नकद" } },
  { id: "insurance", label: { en: "Insurance", mr: "पीक विमा", hi: "बीमा" } },
  { id: "loans", label: { en: "Loans", mr: "कर्ज", hi: "कर्ज़" } },
  { id: "solar", label: { en: "Solar", mr: "सौर पंप", hi: "सोलर" } },
  { id: "irrigation", label: { en: "Irrigation", mr: "सिंचन", hi: "सिंचाई" } },
  { id: "machinery", label: { en: "Machinery", mr: "यंत्रे", hi: "मशीनरी" } },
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

export function formatCompactSyncLabel(iso: string | null | undefined, lang: Lang): string {
  if (!iso) {
    return lang === "mr" ? "आज" : lang === "hi" ? "आज" : "Today";
  }
  const parsed = new Date(iso);
  if (!Number.isNaN(parsed.getTime())) {
    const now = new Date();
    const sameDay =
      parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) ===
      now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (sameDay) {
      return lang === "mr" ? "आज" : lang === "hi" ? "आज" : "Today";
    }
  }
  return formatSchemeHumanDate(iso, lang);
}

/** Detects Kisan Helpline / Call Centre entries so they render as a sleek 1-line call strip, not a scheme card. */
export function isHelplineEntry(scheme: Pick<FarmerScheme, "slug" | "title" | "shortTitle">): boolean {
  const hay = `${scheme.slug} ${scheme.title.en} ${scheme.shortTitle.en}`.toLowerCase();
  return (
    hay.includes("kisan-helpline") ||
    hay.includes("kisan helpline") ||
    hay.includes("kisan call centre") ||
    hay.includes("kisan-call-centre") ||
    hay.includes("1800-180-1551")
  );
}

/**
 * Detects generic state-portal catch-all entries (directing farmers to "check state portal"
 * without a verified rupee/% figure) so they stay collapsed under "More state portals"
 * when browsing All/category tabs, while appearing normally if the user picks that state or searches.
 */
export function isStubStateScheme(scheme: FarmerScheme): boolean {
  if (scheme.level !== "state") return false;
  const benefitEn = scheme.benefitHeadline.en.toLowerCase();
  const hasConcreteFigure =
    /₹\s*\d|\b\d{1,3}\s*%|\b\d+(?:\.\d+)?\s*(?:lakh|crore)\b/i.test(benefitEn);
  const saysCheckPortal =
    /check\s+(?:the\s+)?(?:state|official)\s+portal|verify\s+on\s+(?:state|official)\s+portal|portal\s+for\s+(?:exact|active|current)/i.test(
      benefitEn,
    );
  return saysCheckPortal && !hasConcreteFigure;
}

/**
 * Macro programme/district outlay schemes where the big ₹ number is a government
 * district/national package rather than an individual cash payout.
 */
export function isMacroPackageScheme(scheme: Pick<FarmerScheme, "slug" | "benefitHeadline">): boolean {
  const slug = scheme.slug.toLowerCase();
  if (
    slug === "pm-ddky" ||
    slug === "pm-dhan-dhaanya" ||
    slug === "pm-dhan-dhaanya-krishi-yojana" ||
    slug === "pulses-mission"
  ) {
    return true;
  }
  return /\b100\s+(?:low-yield|agri|focus)?\s*districts\b|\b₹\s*[\d,]+\s*cr(?:ore)?\b.*(?:mission|outlay|package)/i.test(
    scheme.benefitHeadline.en,
  );
}

const FLAGSHIP_SHORT_METRICS: Record<string, SchemeLocalizedText> = {
  "pm-kisan": { en: "₹6,000/yr", mr: "₹6,000/वर्ष", hi: "₹6,000/वर्ष" },
  "namo-shetkari-mahasanman": { en: "₹6,000/yr", mr: "₹6,000/वर्ष", hi: "₹6,000/वर्ष" },
  pmfby: { en: "1.5%–2%", mr: "1.5%–2%", hi: "1.5%–2%" },
  kcc: { en: "4% loan", mr: "4% कर्ज", hi: "4% कर्ज़" },
  kusum: { en: "60%+ off", mr: "60%+ सूट", hi: "60%+ छूट" },
  "pm-kusum": { en: "60%+ off", mr: "60%+ सूट", hi: "60%+ छूट" },
  "magel-tyala-solar-pump": { en: "90–95% off", mr: "90–95% सूट", hi: "90–95% छूट" },
  "magel-tyala-saur-krishi-pump": { en: "90–95% off", mr: "90–95% सूट", hi: "90–95% छूट" },
  "agristack-farmer-id": { en: "Free ID", mr: "मोफत ID", hi: "मुफ़्त ID" },
  "pm-ddky": { en: "100 districts", mr: "100 जिल्हे", hi: "100 ज़िले" },
  "pm-dhan-dhaanya": { en: "100 districts", mr: "100 जिल्हे", hi: "100 ज़िले" },
  "pm-dhan-dhaanya-krishi-yojana": { en: "100 districts", mr: "100 जिल्हे", hi: "100 ज़िले" },
  "pulses-mission": { en: "100% MSP", mr: "100% MSP", hi: "100% MSP" },
  pmksy: { en: "45–55% off", mr: "45–55% सूट", hi: "45–55% छूट" },
  "pmksy-pdmc": { en: "45–55% off", mr: "45–55% सूट", hi: "45–55% छूट" },
  "mh-micro-irrigation": { en: "Up to 80%", mr: "80% सूट", hi: "80% छूट" },
  "mahadbt-micro-irrigation": { en: "Up to 80%", mr: "80% सूट", hi: "80% छूट" },
  smam: { en: "40–50% off", mr: "40–50% सूट", hi: "40–50% छूट" },
  "mh-farm-mechanization": { en: "40–50% off", mr: "40–50% सूट", hi: "40–50% छूट" },
  "mahadbt-farm-machinery": { en: "40–50% off", mr: "40–50% सूट", hi: "40–50% छूट" },
  "mh-gopinath-munde-apghat": { en: "Up to ₹2L", mr: "₹2L मदत", hi: "₹2L मदद" },
  "mh-drought-relief": { en: "DBT relief", mr: "थेट मदत", hi: "DBT राहत" },
  aif: { en: "₹2 cr loan", mr: "₹2 को. कर्ज", hi: "₹2 क. कर्ज़" },
  "pm-kmy": { en: "₹3,000/mo", mr: "₹3,000/माह", hi: "₹3,000/माह" },
  pkvy: { en: "₹31.5k/ha", mr: "₹31.5k/हे.", hi: "₹31.5k/हे." },
  "natural-farming": { en: "₹4,000/ac", mr: "₹4,000/एकर", hi: "₹4,000/एकड़" },
  "namo-drone-didi": { en: "80% off", mr: "80% सूट", hi: "80% छूट" },
  "soil-health": { en: "Free test", mr: "मोफत तपासणी", hi: "मुफ़्त जाँच" },
  "soil-health-card": { en: "Free test", mr: "मोफत तपासणी", hi: "मुफ़्त जाँच" },
  enam: { en: "Online mandi", mr: "ऑनलाइन मंडी", hi: "ऑनलाइन मंडी" },
  pmfme: { en: "35% off", mr: "35% सूट", hi: "35% छूट" },
  rkvy: { en: "State grant", mr: "राज्य अनुदान", hi: "राज्य अनुदान" },
  nbhm: { en: "Bee subsidy", mr: "मधमाशी सूट", hi: "मधुमक्खी छूट" },
  nlm: { en: "50% off", mr: "50% सूट", hi: "50% छूट" },
  pmmsy: { en: "40–60% off", mr: "40–60% सूट", hi: "40–60% छूट" },
  midh: { en: "40–50% off", mr: "40–50% सूट", hi: "40–50% छूट" },
  "fpo-10000": { en: "₹18L grant", mr: "₹18L अनुदान", hi: "₹18L अनुदान" },
  "pm-aasha": { en: "MSP cover", mr: "MSP हमी", hi: "MSP सुरक्षा" },
  "pm-vishwakarma-agri": { en: "5% loan", mr: "5% कर्ज", hi: "5% कर्ज़" },
  "nmeo-oilseeds": { en: "Seed kits", mr: "बियाणे संच", hi: "बीज किट" },
  "rashtriya-gokul": { en: "Up to 50%", mr: "50% सूट", hi: "50% छूट" },
  "pm-kisan-samriddhi-kendra": { en: "Agri hub", mr: "कृषी केंद्र", hi: "कृषि केंद्र" },
  "ami-storage": { en: "25–33% off", mr: "25–33% सूट", hi: "25–33% छूट" },
  "pm-kusum-feeder": { en: "Solar lease", mr: "सौर उत्पन्न", hi: "सोलर आय" },
  "pm-matsya-kisan-samridhi": { en: "40% + ID", mr: "40% + ID", hi: "40% + ID" },
};

const COMPACT_LIST_TITLES: Record<string, SchemeLocalizedText> = {
  "pm-kisan": { en: "PM-KISAN", mr: "पीएम-किसान", hi: "पीएम-किसान" },
  "namo-shetkari-mahasanman": { en: "Namo Shetkari", mr: "नमो शेतकरी", hi: "नमो शेतकरी" },
  pmfby: { en: "Crop Insurance", mr: "पीक विमा (PMFBY)", hi: "फसल बीमा (PMFBY)" },
  kcc: { en: "Kisan Credit Card", mr: "किसान क्रेडिट कार्ड", hi: "किसान क्रेडिट कार्ड" },
  "agristack-farmer-id": { en: "AgriStack Farmer ID", mr: "AgriStack शेतकरी ID", hi: "AgriStack किसान ID" },
  "pm-ddky": { en: "PM Dhan-Dhaanya", mr: "पीएम धन-धान्य कृषी", hi: "पीएम धन-धान्य कृषि" },
  "pulses-mission": { en: "Pulses Mission", mr: "कडधान्य अभियान", hi: "दलहन मिशन" },
  kusum: { en: "PM-KUSUM Solar Pump", mr: "पीएम-कुसुम सौर पंप", hi: "पीएम-कुसुम सोलर पंप" },
  pmksy: { en: "PMKSY Drip Irrigation", mr: "PMKSY ठिबक सिंचन", hi: "PMKSY ड्रिप सिंचाई" },
  smam: { en: "Farm Machinery", mr: "कृषी यांत्रिकीकरण", hi: "कृषि यंत्र अनुदान" },
  "soil-health": { en: "Soil Health Card", mr: "मृदा आरोग्य पत्रिका", hi: "मृदा स्वास्थ्य कार्ड" },
  enam: { en: "e-NAM Online Mandi", mr: "ई-नाम ऑनलाइन बाजार", hi: "ई-नाम ऑनलाइन मंडी" },
  aif: { en: "Agri Infra Fund", mr: "कृषी पायाभूत निधी", hi: "कृषि अवसंरचना निधि" },
  pmfme: { en: "Food Processing", mr: "अन्न प्रक्रिया उद्योग", hi: "खाद्य प्रसंस्करण" },
  rkvy: { en: "RKVY Agri Projects", mr: "RKVY कृषी प्रकल्प", hi: "RKVY कृषि परियोजना" },
  pkvy: { en: "Organic Farming", mr: "सेंद्रिय शेती (PKVY)", hi: "जैविक खेती (PKVY)" },
  "natural-farming": { en: "Natural Farming", mr: "नैसर्गिक शेती", hi: "प्राकृतिक खेती" },
  "namo-drone-didi": { en: "Namo Drone Didi", mr: "नमो ड्रोन दीदी", hi: "नमो ड्रोन दीदी" },
  "pm-kmy": { en: "Farmer Pension", mr: "शेतकरी पेन्शन", hi: "किसान पेंशन" },
  nbhm: { en: "Beekeeping (NBHM)", mr: "मधमाशी पालन", hi: "मधुमक्खी पालन" },
  nlm: { en: "Goat, Sheep & Poultry", mr: "शेळी, मेंढी व कुक्कुट", hi: "बकरी, भेड़ व मुर्गीपालन" },
  pmmsy: { en: "Fisheries Subsidy", mr: "मत्स्यपालन अनुदान", hi: "मत्स्य पालन सब्सिडी" },
  midh: { en: "Polyhouse & Orchards", mr: "फळबाग व पॉलिहाऊस", hi: "बागवानी व पॉलीहाउस" },
  "pm-aasha": { en: "PM-AASHA MSP", mr: "पीएम-आशा MSP", hi: "पीएम-आशा MSP" },
  "fpo-10000": { en: "FPO Grant", mr: "शेतकरी गट (FPO)", hi: "FPO अनुदान" },
  "pm-vishwakarma-agri": { en: "PM Vishwakarma", mr: "पीएम विश्वकर्मा", hi: "पीएम विश्वकर्मा" },
  "nmeo-oilseeds": { en: "Oilseeds Seed Kits", mr: "तेलबिया बियाणे मदत", hi: "तिलहन बीज सहायता" },
  "rashtriya-gokul": { en: "Dairy Breed & AI", mr: "दुग्ध व गोवंश सुधार", hi: "डेयरी व नस्ल सुधार" },
  "pm-kisan-samriddhi-kendra": { en: "Kisan Samriddhi Kendra", mr: "किसान समृद्धी केंद्र", hi: "किसान समृद्धि केंद्र" },
  "ami-storage": { en: "Rural Godown", mr: "ग्रामीण गोदाम अनुदान", hi: "ग्रामीण गोदाम सब्सिडी" },
  "pm-kusum-feeder": { en: "Solar Land Lease", mr: "पडीक जमिनीवर सौर ऊर्जा", hi: "बंजर भूमि सोलर आय" },
  "pm-matsya-kisan-samridhi": { en: "Fish Farmer ID", mr: "मत्स्य शेतकरी ID", hi: "मत्स्य किसान ID" },
  "magel-tyala-solar-pump": { en: "Magel Tyala Solar Pump", mr: "मागेल त्याला सौर पंप", hi: "मागेल त्याला सोलर पंप" },
  "mh-micro-irrigation": { en: "MahaDBT Drip Irrigation", mr: "महाडीबीटी ठिबक सिंचन", hi: "महाडीबीटी ड्रिप सिंचाई" },
  "mh-farm-mechanization": { en: "MahaDBT Tractors", mr: "महाडीबीटी ट्रॅक्टर व यंत्रे", hi: "महाडीबीटी ट्रैक्टर" },
  "mh-gopinath-munde-apghat": { en: "Farmer Accident Relief", mr: "शेतकरी अपघात मदत", hi: "किसान दुर्घटना राहत" },
  "mh-drought-relief": { en: "Drought Relief", mr: "दुष्काळ / पीक नुकसान मदत", hi: "सूखा / फसल राहत" },
};

/** Returns a concise, zero-truncation title for compact list cards & Related Schemes (full official title stays on Detail). */
export function formatCompactCardTitle(scheme: FarmerScheme, lang: Lang): string {
  const override = COMPACT_LIST_TITLES[scheme.slug.toLowerCase()];
  if (override) return override[lang];
  const raw = scheme.shortTitle[lang] || scheme.title[lang];
  return raw
    .replace(/\s*\((?:₹[^)]+|\d+%[^)]*|Up to [^)]+|Free [^)]+|MSP [^)]+|MH|HR|AP|UP|MP)\)\s*$/iu, "")
    .trim();
}

/**
 * Extracts a crisp, scannable emerald metric badge (<= 12 chars, Western digits `0-9`)
 * for compact list cards and Related Schemes pills — never wraps or truncates mid-word.
 */
export function extractSchemeShortMetric(scheme: FarmerScheme, lang: Lang): string {
  const override = FLAGSHIP_SHORT_METRICS[scheme.slug.toLowerCase()];
  if (override) return override[lang];

  const text = scheme.benefitHeadline.en;
  const offWord = lang === "mr" ? "सूट" : lang === "hi" ? "छूट" : "off";
  const loanWord = lang === "mr" ? "कर्ज" : lang === "hi" ? "कर्ज़" : "loan";
  const yrWord = lang === "mr" ? "वर्ष" : lang === "hi" ? "वर्ष" : "yr";
  const moWord = lang === "mr" ? "माह" : lang === "hi" ? "माह" : "mo";

  const perYr = /₹\s*([\d,]+)\s*(?:\/\s*year|\/\s*yr|per\s*year)/i.exec(text);
  if (perYr?.[1]) return `₹${perYr[1]}/${yrWord}`;

  const perAcre = /₹\s*([\d,]+)\s*(?:\/\s*acre|per\s*acre)/i.exec(text);
  if (perAcre?.[1]) {
    const unit = lang === "mr" ? "एकर" : lang === "hi" ? "एकड़" : "ac";
    return `₹${perAcre[1]}/${unit}`;
  }

  const perHa = /₹\s*([\d,]+)\s*(?:\/\s*hectare|\/\s*ha|per\s*hectare)/i.exec(text);
  if (perHa?.[1]) {
    const rawNum = Number(perHa[1].replace(/,/g, ""));
    const compact = Number.isFinite(rawNum) && rawNum >= 10000 ? `${(rawNum / 1000).toFixed(rawNum % 1000 === 0 ? 0 : 1)}k` : perHa[1];
    return `₹${compact}/ha`;
  }

  const perMo = /₹\s*([\d,]+)\s*(?:\/\s*month|\/\s*mo|per\s*month)/i.exec(text);
  if (perMo?.[1]) return `₹${perMo[1]}/${moWord}`;

  // Only match percentage ranges tied to subsidy/grant/off (never "pay just 5%-10%")
  const pctRange = /(\d{1,2})\s*%?\s*[–-]\s*(\d{1,2})\s*%\s*(?:total\s+|capital\s+)?(?:subsidy|grant|off|rebate|assistance)/i.exec(text);
  if (pctRange?.[1] && pctRange[2]) {
    return `${pctRange[1]}–${pctRange[2]}% ${offWord}`;
  }

  const interestPct = /(\d(?:\.\d)?)\s*%\s*(?:effective\s+)?(?:interest|loan|p\.a)/i.exec(text);
  if (interestPct?.[1]) return `${interestPct[1]}% ${loanWord}`;

  const singlePct = /(\d{2})\s*%\s*(?:total\s+|capital\s+|credit-linked\s+)?(?:subsidy|grant|off|assistance|rebate)/i.exec(text);
  if (singlePct?.[1]) return `${singlePct[1]}% ${offWord}`;

  const croreAmt = /₹\s*([\d,.]+)\s*(?:crore|cr)/i.exec(text);
  if (croreAmt?.[1]) {
    return `₹${croreAmt[1]} cr`;
  }

  const lakhAmt = /₹\s*([\d,.]+)\s*lakh/i.exec(text);
  if (lakhAmt?.[1]) {
    return `₹${lakhAmt[1]}L`;
  }

  const rupeeAmt = /₹\s*([\d,]+)/.exec(text);
  if (rupeeAmt?.[1]) return `₹${rupeeAmt[1]}`;

  if (/\b0%\s*interest|interest[- ]free\b/i.test(text)) {
    return `0% ${loanWord}`;
  }
  if (/\bsubsidy\b/i.test(text)) {
    return lang === "mr" ? "अनुदान" : lang === "hi" ? "सब्सिडी" : "Subsidy";
  }
  if (/\bfree\b/i.test(text)) {
    return lang === "mr" ? "मोफत" : lang === "hi" ? "मुफ़्त" : "Free";
  }
  if (/\bmsp\b/i.test(text)) {
    return lang === "mr" ? "MSP हमी" : lang === "hi" ? "MSP मदद" : "MSP cover";
  }

  return lang === "mr" ? "तपशील" : lang === "hi" ? "विवरण" : "Check";
}

export function extractCleanDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
}

export type DocumentMicroTip = {
  tip: string;
  linkSlug?: string;
  linkLabel?: string;
};

/** Returns a concise, practical 1-line farmer tip (and optional 1-tap AgriStack deep link) for a document item. */
export function getDocumentMicroTip(doc: SchemeDocItem, lang: Lang): DocumentMicroTip | null {
  const hay = `${doc.id} ${doc.label.en}`.toLowerCase();

  if (hay.includes("agristack") || hay.includes("farmer-id") || hay.includes("farmer id")) {
    return {
      tip:
        lang === "mr"
          ? "नवीन योजनांसाठी ओळखपत्र आवश्यक"
          : lang === "hi"
            ? "नई योजनाओं के लिए किसान पहचान ज़रूरी"
            : "Required for faster DBT verification",
      linkSlug: "agristack-farmer-id",
      linkLabel:
        lang === "mr" ? "शेतकरी ID काढा" : lang === "hi" ? "किसान ID बनवाएँ" : "Get Farmer ID",
    };
  }
  if (hay.includes("aadhaar") || hay.includes("aadhar")) {
    return {
      tip:
        lang === "mr"
          ? "OTP साठी मोबाईल नंबर लिंक ठेवा"
          : lang === "hi"
            ? "OTP के लिए मोबाइल नंबर लिंक रखें"
            : "Keep mobile linked for OTP",
    };
  }
  if (hay.includes("7/12") || hay.includes("8a") || hay.includes("land") || hay.includes("khatauni") || hay.includes("ror")) {
    return {
      tip:
        lang === "mr"
          ? "महाभूलेख / राज्य पोर्टलवरून ताजा उतारा"
          : lang === "hi"
            ? "राज्य भूलेख पोर्टल से ताज़ा नकल"
            : "Latest extract from state land portal",
    };
  }
  if (hay.includes("bank") || hay.includes("passbook") || hay.includes("dbt")) {
    return {
      tip:
        lang === "mr"
          ? "खाते आधार-DBT सीडेड असणे आवश्यक"
          : lang === "hi"
            ? "खाता आधार/DBT से सीडेड होना चाहिए"
            : "Must be Aadhaar/DBT seeded",
    };
  }
  if (hay.includes("e-kyc") || hay.includes("ekyc")) {
    return {
      tip:
        lang === "mr"
          ? "OTP किंवा जवळच्या CSC मध्ये 2 मिनिटांत होते"
          : lang === "hi"
            ? "OTP या नज़दीकी CSC में 2 मिनट में पूरा"
            : "2-min OTP check online or at CSC",
    };
  }
  if (hay.includes("water") || hay.includes("borewell") || hay.includes("well")) {
    return {
      tip:
        lang === "mr"
          ? "7/12 वर नोंद किंवा ग्रामपंचायत दाखला"
          : lang === "hi"
            ? "खतौनी में दर्ज या ग्राम पंचायत प्रमाण"
            : "Land entry or Gram Panchayat NOC",
    };
  }
  if (hay.includes("sowing") || hay.includes("peek") || hay.includes("crop")) {
    return {
      tip:
        lang === "mr"
          ? "ताजी ई-पीक पाहणी किंवा तलाठी नोंद"
          : lang === "hi"
            ? "ताज़ा फसल बुवाई / पटवारी दर्ज"
            : "Current season sowing / e-Peek entry",
    };
  }
  if (hay.includes("caste")) {
    return {
      tip:
        lang === "mr"
          ? "फक्त SC/ST वाढीव अनुदानासाठी लागू"
          : lang === "hi"
            ? "केवल SC/ST अतिरिक्त सब्सिडी के लिए"
            : "Only for SC/ST higher subsidy slab",
    };
  }
  if (hay.includes("photo")) {
    return {
      tip:
        lang === "mr"
          ? "अलीकडील स्पष्ट पासपोर्ट फोटो ठेवा"
          : lang === "hi"
            ? "हालिया साफ पासपोर्ट फोटो साथ रखें"
            : "Recent clear passport photo",
    };
  }
  if (hay.includes("dpr") || hay.includes("quotation") || hay.includes("project")) {
    return {
      tip:
        lang === "mr"
          ? "अधिकृत डीलरकडून GST कोटेशन घ्या"
          : lang === "hi"
            ? "अधिकृत डीलर से GST कोटेशन लें"
            : "Get GST quote from an authorised dealer",
    };
  }
  return null;
}

/** Builds a WhatsApp share link containing ONLY unchecked/missing documents (or an "All ready" message). */
export function buildMissingDocsWhatsAppUrl(
  scheme: FarmerScheme,
  missingDocs: readonly SchemeDocItem[],
  lang: Lang,
): string {
  const title = scheme.shortTitle[lang] || scheme.title[lang];
  const link = `https://www.marketmitra.app/schemes/${scheme.slug}`;

  if (missingDocs.length === 0) {
    const readyText =
      lang === "mr"
        ? `✅ *${title}* साठी सर्व आवश्यक कागदपत्रे तयार आहेत!\nतपशील: ${link}`
        : lang === "hi"
          ? `✅ *${title}* के लिए सभी ज़रूरी कागज़ात तैयार हैं!\nविवरण: ${link}`
          : `✅ All documents ready for *${title}*!\nDetails: ${link}`;
    return `https://wa.me/?text=${encodeURIComponent(readyText)}`;
  }

  const header =
    lang === "mr"
      ? `*${title}* — बाकी कागदपत्रे (${missingDocs.length}):`
      : lang === "hi"
        ? `*${title}* — बचे हुए कागज़ात (${missingDocs.length}):`
        : `*${title}* — Missing documents (${missingDocs.length}):`;
  const bullets = missingDocs.map((d) => `☐ ${d.label[lang]}`);
  const footer =
    lang === "mr"
      ? `MarketMitra वर पूर्ण यादी: ${link}`
      : lang === "hi"
        ? `MarketMitra पर पूरी सूची: ${link}`
        : `Full checklist on MarketMitra: ${link}`;

  return `https://wa.me/?text=${encodeURIComponent([header, ...bullets, footer].join("\n"))}`;
}

export type RelatedSchemeItem = {
  scheme: FarmerScheme;
  reasonLabel: string;
  reasonTone: "emerald" | "amber" | "blue" | "neutral";
};

function getRelationshipBadge(
  current: FarmerScheme,
  candidate: FarmerScheme,
  userStateCode: string,
  lang: Lang,
): { label: string; tone: RelatedSchemeItem["reasonTone"] } {
  const slug = candidate.slug.toLowerCase();
  const curSlug = current.slug.toLowerCase();

  if (slug === "agristack-farmer-id" && curSlug !== "agristack-farmer-id") {
    return {
      label: lang === "mr" ? "आधी आवश्यक" : lang === "hi" ? "पहले ज़रूरी" : "Needed first",
      tone: "amber",
    };
  }
  if (
    (curSlug === "pm-kisan" && slug === "namo-shetkari-mahasanman") ||
    (curSlug === "namo-shetkari-mahasanman" && slug === "pm-kisan") ||
    (current.category === "cash" && candidate.category === "cash" && current.level !== candidate.level)
  ) {
    return {
      label: lang === "mr" ? "एकत्र फायदा" : lang === "hi" ? "साथ में लाभ" : "Stack together",
      tone: "emerald",
    };
  }
  if (candidate.category === "loans" || slug === "kcc") {
    return {
      label: lang === "mr" ? "स्वस्त कर्ज" : lang === "hi" ? "सस्ता कर्ज़" : "Low-cost loan",
      tone: "blue",
    };
  }
  if (candidate.category === "irrigation") {
    return {
      label: lang === "mr" ? "पाणी वाचवा" : lang === "hi" ? "पानी बचाएँ" : "Save water",
      tone: "blue",
    };
  }
  if (candidate.category === "solar") {
    return {
      label: lang === "mr" ? "सौर ऊर्जा" : lang === "hi" ? "सोलर बिजली" : "Solar power",
      tone: "amber",
    };
  }
  if (candidate.category === "insurance") {
    return {
      label: lang === "mr" ? "पीक संरक्षण" : lang === "hi" ? "फसल सुरक्षा" : "Crop cover",
      tone: "emerald",
    };
  }
  if (candidate.level === "state" && candidate.stateCode === userStateCode) {
    return {
      label: lang === "mr" ? "तुमचे राज्य" : lang === "hi" ? "आपका राज्य" : "Your state",
      tone: "emerald",
    };
  }
  return {
    label: lang === "mr" ? "संबंधित" : lang === "hi" ? "संबंधित" : "Related",
    tone: "neutral",
  };
}

const SMART_PAIR_SLUGS: Record<string, readonly string[]> = {
  "pm-kisan": ["namo-shetkari-mahasanman", "agristack-farmer-id", "kcc", "pmfby"],
  "namo-shetkari-mahasanman": ["pm-kisan", "agristack-farmer-id", "mh-micro-irrigation", "magel-tyala-solar-pump"],
  "pm-ddky": ["pmksy", "kcc", "aif", "agristack-farmer-id"],
  "pulses-mission": ["pm-aasha", "pmfby", "kcc", "enam"],
  "magel-tyala-solar-pump": ["agristack-farmer-id", "mh-micro-irrigation", "kusum", "namo-shetkari-mahasanman"],
  "mh-micro-irrigation": ["agristack-farmer-id", "magel-tyala-solar-pump", "pmksy", "mh-farm-mechanization"],
  "mh-farm-mechanization": ["agristack-farmer-id", "smam", "kcc", "mh-micro-irrigation"],
  pmfby: ["kcc", "pm-kisan", "agristack-farmer-id", "enam"],
  kcc: ["pmfby", "pm-kisan", "aif", "agristack-farmer-id"],
  "soil-health": ["pkvy", "natural-farming", "pm-kisan-samriddhi-kendra", "agristack-farmer-id"],
  "agristack-farmer-id": ["pm-kisan", "namo-shetkari-mahasanman", "pmfby", "kcc"],
};

/** Picks up to 4 high-value companion schemes with localized relationship pills (excluding stubs/helplines). */
export function getRelatedSchemesWithReason(
  current: FarmerScheme,
  allSchemes: readonly FarmerScheme[],
  userStateCode: string,
  lang: Lang,
  maxItems = 4,
): RelatedSchemeItem[] {
  const bySlug = new Map(allSchemes.map((s) => [s.slug.toLowerCase(), s]));
  const picked: FarmerScheme[] = [];
  const seen = new Set<string>([current.slug.toLowerCase()]);

  const tryAdd = (cand: FarmerScheme | undefined) => {
    if (!cand) return;
    const key = cand.slug.toLowerCase();
    if (seen.has(key)) return;
    if (isHelplineEntry(cand) || isStubStateScheme(cand)) return;
    // Don't recommend another state's scheme unless it matches user's state or current scheme's state
    if (
      cand.level === "state" &&
      cand.stateCode !== userStateCode &&
      cand.stateCode !== current.stateCode
    ) {
      return;
    }
    seen.add(key);
    picked.push(cand);
  };

  // 1. Explicit smart pairs + scheme's own relatedSlugs
  const preferredSlugs = [
    ...(SMART_PAIR_SLUGS[current.slug.toLowerCase()] ?? []),
    ...(current.relatedSlugs ?? []),
  ];
  for (const slug of preferredSlugs) {
    if (picked.length >= maxItems) break;
    tryAdd(bySlug.get(slug.toLowerCase()));
  }

  // 2. Same-state companion schemes
  if (picked.length < maxItems && userStateCode !== "IN") {
    for (const s of allSchemes) {
      if (picked.length >= maxItems) break;
      if (s.level === "state" && s.stateCode === userStateCode) {
        tryAdd(s);
      }
    }
  }

  // 3. Same-category or AgriStack fallback
  if (picked.length < maxItems) {
    tryAdd(bySlug.get("agristack-farmer-id"));
    for (const s of allSchemes) {
      if (picked.length >= maxItems) break;
      if (s.category === current.category) {
        tryAdd(s);
      }
    }
  }

  return picked.slice(0, maxItems).map((cand) => {
    const badge = getRelationshipBadge(current, cand, userStateCode, lang);
    return {
      scheme: cand,
      reasonLabel: badge.label,
      reasonTone: badge.tone,
    };
  });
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
