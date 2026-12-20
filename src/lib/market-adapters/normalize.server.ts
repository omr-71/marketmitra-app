/**
 * Shared normalization, unit-conversion, district-alias, and cross-source
 * deduplication helpers for MarketMitra's multi-source backend market adapters.
 *
 * Pure server-side utilities — never alters frontend contracts or invents data.
 */

import { cropForCommodity } from "../market-commodity";
import {
  canonicalDistrictName,
  marketDistrictMatches,
  marketDistrictVariants,
} from "../market-district";
import type { PriceRecord } from "../market-types";

const NON_ALNUM = /[^a-z0-9]/g;

/** Compact alphanumeric key for loose case/punctuation-insensitive comparison. */
export function normalizeToken(value: string): string {
  return value.toLowerCase().replace(NON_ALNUM, "");
}

/** Clean Title Case for display-ready market, district, and variety labels. */
export function toTitleCase(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s()/\\-])\p{L}/gu, (letter) => letter.toUpperCase());
}

/**
 * Extended official & upstream district spelling alias groups covering ALL
 * Maharashtra districts (including MSAMB/AGMARKNET spelling quirks like
 * Beed/Bid, Buldhana/Buldana, Gondia/Gondiya, Raigad/Raigarh, Solapur/Sholapur,
 * Yavatmal/Yeotmal/Yewatmal, Palghar/Paghar, Dhule/Dhulia) and major districts
 * across other Indian states.
 */
const EXTENDED_DISTRICT_ALIAS_GROUPS: string[][] = [
  // Maharashtra
  ["Ahilyanagar", "Ahmednagar", "Ahmadnagar", "A- Nagar", "A Nagar", "Nager", "Nagar"],
  ["Chhatrapati Sambhajinagar", "Chattrapati Sambhajinagar", "Sambhajinagar", "Aurangabad"],
  ["Dharashiv", "Osmanabad"],
  ["Nashik", "Nasik"],
  ["Beed", "Bid"],
  ["Buldhana", "Buldana"],
  ["Gondia", "Gondiya"],
  ["Raigad", "Raigarh"],
  ["Solapur", "Sholapur"],
  ["Yavatmal", "Yeotmal", "Yewatmal"],
  ["Dhule", "Dhulia"],
  ["Palghar", "Paghar"],
  ["Mumbai", "Mumbai City", "Mumbai Suburban"],
  ["Thane", "Thana"],
  ["Pune", "Poona"],
  ["Ratnagiri", "Ratnagari", "Ratanagari"],
  ["Sangli", "Sangali"],
  ["Amravati", "Amraoti"],
  ["Chandrapur", "Chanda"],
  // Gujarat
  ["Kutch", "Kachchh"],
  ["Vadodara", "Baroda"],
  ["Bharuch", "Broach"],
  ["Banaskantha", "Banas Kantha"],
  ["Sabarkantha", "Sabar Kantha"],
  ["Panchmahal", "Panch Mahals"],
  ["Mehsana", "Mahesana"],
  ["Dahod", "Dohad"],
  // Karnataka
  ["Bengaluru Urban", "Bangalore Urban", "Bangalore", "Bengaluru"],
  ["Bengaluru Rural", "Bangalore Rural"],
  ["Mysuru", "Mysore"],
  ["Belagavi", "Belgaum"],
  ["Kalaburagi", "Gulbarga"],
  ["Vijayapura", "Bijapur"],
  ["Ballari", "Bellary"],
  ["Shivamogga", "Shimoga"],
  ["Tumakuru", "Tumkur"],
  ["Chikkamagaluru", "Chikmagalur"],
  ["Chamarajanagar", "Chamrajnagar"],
  ["Dakshina Kannada", "Mangaluru", "Mangalore"],
  // Uttar Pradesh / Haryana / Delhi / MP / Rajasthan / South / East
  ["Prayagraj", "Allahabad"],
  ["Ayodhya", "Faizabad"],
  ["Varanasi", "Benares"],
  ["Kanpur Nagar", "Kanpur"],
  ["Lakhimpur Kheri", "Kheri"],
  ["Gautam Buddha Nagar", "Noida"],
  ["Gurugram", "Gurgaon"],
  ["Hisar", "Hissar"],
  ["Sonipat", "Sonepat"],
  ["Nuh", "Mewat"],
  ["Visakhapatnam", "Vishakhapatnam"],
  ["Kadapa", "Cuddapah", "Y.S.R."],
  ["Tiruchirappalli", "Trichy"],
  ["Thoothukudi", "Tuticorin"],
  ["Kanyakumari", "Kanniyakumari"],
  ["Kozhikode", "Calicut"],
  ["Thiruvananthapuram", "Trivandrum"],
  ["Thrissur", "Trichur"],
  ["Kollam", "Quilon"],
  ["Alappuzha", "Alleppey"],
  ["Palakkad", "Palghat"],
  ["Kannur", "Cannanore"],
  ["Kasaragod", "Kasargod"],
  ["Purba Medinipur", "East Midnapore"],
  ["Paschim Medinipur", "West Midnapore"],
  ["Bardhaman", "Burdwan"],
  ["Hooghly", "Hugli"],
  ["Howrah", "Haora"],
  ["Darjeeling", "Darjiling"],
  ["Malda", "Maldah"],
];

/** Canonical Maharashtra district spellings (fixes upstream MSAMB/AGMARKNET typos). */
const MAHARASHTRA_CANONICAL_DISTRICT: Record<string, string> = {
  ahilyanagar: "Ahilyanagar",
  ahmednagar: "Ahilyanagar",
  ahmadnagar: "Ahilyanagar",
  anagar: "Ahilyanagar",
  nager: "Ahilyanagar",
  akola: "Akola",
  amravati: "Amravati",
  amraoti: "Amravati",
  chhatrapatisambhajinagar: "Chhatrapati Sambhajinagar",
  chattrapatisambhajinagar: "Chhatrapati Sambhajinagar",
  sambhajinagar: "Chhatrapati Sambhajinagar",
  aurangabad: "Chhatrapati Sambhajinagar",
  beed: "Beed",
  bid: "Beed",
  bhandara: "Bhandara",
  buldhana: "Buldhana",
  buldana: "Buldhana",
  chandrapur: "Chandrapur",
  chanda: "Chandrapur",
  dharashiv: "Dharashiv",
  osmanabad: "Dharashiv",
  dhule: "Dhule",
  dhulia: "Dhule",
  gadchiroli: "Gadchiroli",
  gondia: "Gondia",
  gondiya: "Gondia",
  hingoli: "Hingoli",
  jalgaon: "Jalgaon",
  jalna: "Jalna",
  kolhapur: "Kolhapur",
  latur: "Latur",
  mumbai: "Mumbai",
  mumbaicity: "Mumbai",
  mumbaisuburban: "Mumbai",
  nagpur: "Nagpur",
  nanded: "Nanded",
  nandurbar: "Nandurbar",
  nashik: "Nashik",
  nasik: "Nashik",
  palghar: "Palghar",
  paghar: "Palghar",
  parbhani: "Parbhani",
  pune: "Pune",
  poona: "Pune",
  raigad: "Raigad",
  raigarh: "Raigad",
  ratnagiri: "Ratnagiri",
  ratnagari: "Ratnagiri",
  ratanagari: "Ratnagiri",
  sangli: "Sangli",
  sangali: "Sangli",
  satara: "Satara",
  sindhudurg: "Sindhudurg",
  solapur: "Solapur",
  sholapur: "Solapur",
  thane: "Thane",
  thana: "Thane",
  wardha: "Wardha",
  washim: "Washim",
  yavatmal: "Yavatmal",
  yeotmal: "Yavatmal",
  yewatmal: "Yavatmal",
};

/** Canonicalizes a Maharashtra district name (e.g. "Paghar" -> "Palghar", "Yewatmal" -> "Yavatmal"). */
export function canonicalizeMaharashtraDistrict(district: string): string {
  const token = normalizeToken(district);
  return MAHARASHTRA_CANONICAL_DISTRICT[token] ?? toTitleCase(district);
}

/**
 * Returns all known upstream spelling variants for a district (e.g. "Beed" -> ["Beed", "Bid"],
 * "Ahilyanagar" -> ["Ahilyanagar", "Ahmednagar", "Ahmadnagar"]), excluding shorthand hints
 * that are not valid AGMARKNET district filter values.
 */
export function expandDistrictVariants(district: string): string[] {
  const base = marketDistrictVariants(district);
  const norm = normalizeToken(district);
  const extended = EXTENDED_DISTRICT_ALIAS_GROUPS.find((group) =>
    group.some((candidate) => normalizeToken(candidate) === norm),
  );
  const canonical = canonicalDistrictName(district);
  // Put canonical official spelling (e.g. "Ahilyanagar" before "Ahmadnagar",
  // "Belagavi" before "Belgaum", "Prayagraj" before "Allahabad") first so upstream
  // AGMARKNET queries hit the primary spelling immediately.
  const all = [...(canonical ? [canonical] : []), ...(extended ?? []), ...base];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const candidate of all) {
    const token = normalizeToken(candidate);
    // Skip short parenthetical hints like "A- Nagar" / "Nager" / "Nagar" for upstream query filters.
    if (
      !token ||
      token === "anagar" ||
      token === "nager" ||
      token === "nagar" ||
      token === "paghar" ||
      token === "yewatmal" ||
      token === "ratanagari" ||
      token === "sangali" ||
      seen.has(token)
    ) {
      continue;
    }
    seen.add(token);
    out.push(candidate);
  }

  return out;
}

/**
 * Matches two district names across all official & upstream spelling variants
 * (e.g. "Bid" == "Beed", "Buldana" == "Buldhana", "Gondiya" == "Gondia",
 * "Paghar" == "Palghar", "Yewatmal" == "Yavatmal", "Ahmednagar" == "Ahilyanagar").
 */
export function districtsMatch(recordDistrict: string, selectedDistrict: string): boolean {
  if (!recordDistrict || !selectedDistrict) return false;
  if (marketDistrictMatches(recordDistrict, selectedDistrict)) return true;

  const left = normalizeToken(recordDistrict);
  const right = normalizeToken(selectedDistrict);
  if (!left || !right) return false;
  if (left === right) return true;

  const leftCanonical = MAHARASHTRA_CANONICAL_DISTRICT[left];
  const rightCanonical = MAHARASHTRA_CANONICAL_DISTRICT[right];
  if (leftCanonical && rightCanonical && leftCanonical === rightCanonical) {
    return true;
  }

  return EXTENDED_DISTRICT_ALIAS_GROUPS.some((group) => {
    const tokens = group.map(normalizeToken);
    return tokens.includes(left) && tokens.includes(right);
  });
}

/**
 * Canonical district token used internally for cross-source `marketIdentity`
 * so "Ahmednagar" / "Ahmadnagar" (AGMARKNET) and "Ahilyanagar" (MSAMB), or
 * "Belgaum" and "Belagavi", map to the same canonical district key across all Indian states.
 */
export function canonicalDistrictToken(district: string): string {
  const token = normalizeToken(district);
  const mh = MAHARASHTRA_CANONICAL_DISTRICT[token];
  if (mh) return normalizeToken(mh);
  const canonical = canonicalDistrictName(district);
  if (canonical) return normalizeToken(canonical);
  const group = EXTENDED_DISTRICT_ALIAS_GROUPS.find((g) =>
    g.some((candidate) => normalizeToken(candidate) === token),
  );
  return group ? normalizeToken(group[0]!) : token;
}

/**
 * Normalized district/abbreviation tokens that frequently appear inside parenthetical
 * disambiguation suffixes in MSAMB / AGMARKNET market names (e.g. "Karjat (A- Nagar)",
 * "Karjat (A.Nagar)", "Karjat (Ahmednagar)", "Karjat (Raigad)", "Malegaon (Washim)").
 */
const PARENTHETICAL_DISTRICT_TOKENS: ReadonlySet<string> = new Set([
  ...Object.keys(MAHARASHTRA_CANONICAL_DISTRICT),
  ...EXTENDED_DISTRICT_ALIAS_GROUPS.flatMap((group) => group.map(normalizeToken)),
  "nagar",
  "nager",
  "anagar",
  "csnagar",
]);

function isParentheticalDistrictTag(rawInside: string): boolean {
  const trimmed = rawInside.trim();
  if (!trimmed) return false;
  if (/^(?:dist\.?|district)\b/i.test(trimmed)) return true;
  if (/^[a-z]\s*[-.]\s*(?:[a-z]\s*[-.]\s*)?nagar$/i.test(trimmed)) return true;
  const token = normalizeToken(trimmed);
  return Boolean(token && PARENTHETICAL_DISTRICT_TOKENS.has(token));
}

function stripParentheticalDistrictTags(market: string): string {
  return market.replace(/\(([^)]+)\)/g, (full, inside: string) => {
    const trimmed = inside.trim();
    if (/^(?:main|main\s+yard|apmc|market|mandi)$/i.test(trimmed)) return " ";
    return isParentheticalDistrictTag(inside) ? " " : full;
  });
}

/**
 * Standardizes a market/APMC name for cross-source deduplication so
 * "APMC Lasalgaon", "Lasalgaon APMC", "LASALGAON", and "Lasalgaon Market"
 * collapse to "lasalgaon", and district-disambiguated names like "APMC Karjat",
 * "Karjat (A- Nagar)", "Karjat (A.Nagar)", and "Karjat (Ahmednagar)" all collapse
 * to "karjat", while distinct taluka sub-yards like "Pune-Moshi", "Pune-Manjri",
 * "Junnar (Alephata)", "Indore (F&V)", and "Junnar-Otur" remain completely distinct.
 */
export function normalizeMarketName(market: string): string {
  const cleaned = stripParentheticalDistrictTags(market)
    .trim()
    .replace(/पिंपळगाव\s*(?:\(\s*ब\.?\s*\)|[-/]\s*ब\.?|\s+ब\.?(?=\s|$|[-/(]))/gu, "pimpalgaon baswant")
    .replace(/पिंपलगांव\s*(?:\(\s*ब\.?\s*\)|[-/]\s*ब\.?|\s+ब\.?(?=\s|$|[-/(]))/gu, "pimpalgaon baswant")
    .replace(/पिंपळगाव\s+बसवंत/gu, "pimpalgaon baswant")
    .replace(/पिंपलगांव\s+बसवंत/gu, "pimpalgaon baswant")
    .replace(/\s*(?:कृषी\s+उत्पन्न\s+)?बाजार\s+समिती\s*/gu, " ")
    .replace(/\s*(?:कृषि\s+उपज\s+)?मंडी\s*(?:समिति)?\s*/gu, " ")
    .toLowerCase()
    .replace(/\bpimpalgaon\s*(?:\(\s*b\.?\s*\)|[-/]\s*b\.?(?=\s|$|[-/(])|\s+b\.?(?=\s|$|[-/(]))/gi, "pimpalgaon baswant")
    .replace(/\bbasawant\b/gi, "baswant")
    .replace(/\bchandvad\b/gi, "chandwad")
    .replace(/\byevla\b/gi, "yeola")
    .replace(/\baandarsul\b/gi, "andarsul")
    .replace(/\bsinner\b/gi, "sinnar")
    .replace(/\bkalvan\b/gi, "kalwan")
    .replace(/\bdeola\b/gi, "devala")
    .replace(/\bnewasa\b/gi, "nevasa")
    .replace(/\bagricultur(?:e|al)\s+produce\s+market\s+comm?itt?ee\b/gi, " ")
    .replace(/\bkrishi\s+upaj\s+mandi(?:\s+samiti)?\b/gi, " ")
    .replace(/\bregulated\s+market(?:\s+comm?itt?ee)?\b/gi, " ")
    .replace(/\bmarket\s+comm?itt?ee\b/gi, " ")
    .replace(/\b(?:apmc|mandi|market|mkt|yard|main\s+yard|samiti|kums|rmc|rbz)\b/gi, " ")
    .replace(NON_ALNUM, "");
  if (
    cleaned === "pimpalgaonsaykheda" ||
    cleaned === "pimpalgaonbsaykheda" ||
    cleaned === "pimpalgaonbasawantsaykheda"
  ) {
    return "pimpalgaonbaswantsaykheda";
  }
  if (
    cleaned === "pimpalgaon" ||
    cleaned === "pimpalgaonb" ||
    cleaned === "pimpalgaonbasawant"
  ) {
    return "pimpalgaonbaswant";
  }
  return cleaned || normalizeToken(market);
}

/**
 * Standardizes a commodity name to a canonical key using the catalog crop ID
 * when known so "Soyabean" and "Soybean", or "Green Chilli" and "GREEN CHILI",
 * deduplicate cleanly across AGMARKNET, MSAMB, and e-NAM.
 */
export function normalizeCommodityName(commodity: string): string {
  const crop = cropForCommodity(commodity);
  if (crop) return normalizeToken(crop.id);
  return normalizeToken(commodity);
}

const SERVER_VARIETY_ALIASES: Record<string, string> = {
  pol: "pole",
  pole: "pole",
  lal: "red",
  red: "red",
  redonion: "red",
  unhal: "unhali",
  unhali: "unhali",
  summer: "unhali",
  rangda: "rangda",
  rangada: "rangda",
  white: "white",
  safed: "white",
  pandhara: "white",
  local: "local",
  desi: "local",
  deshi: "local",
  gavran: "local",
  gavras: "local",
  lok1: "lokwan",
  lokvan: "lokwan",
  lokwan: "lokwan",
  sharbati: "sharbati",
  sarbati: "sharbati",
  hd2189: "2189",
  maharashtra2189: "2189",
  maha2189: "2189",
  mh2189: "2189",
  "147average": "147",
  maharashtra147: "147",
  maha147: "147",
};

/**
 * Standardizes variety labels; placeholders like "----", "NA", "Other" become "".
 * Also collapses equivalent state-prefixed cultivar codes (e.g. "Maharashtra 2189" == "2189",
 * "HD-2189" == "2189", "Lok-1" == "Lokwan") while keeping genuinely distinct varieties
 * ("Deshi Red" vs "Red" vs "Yellow", "Pole" vs "Red") completely separate.
 */
export function normalizeVarietyName(variety: string | null | undefined): string {
  if (!variety) return "";
  const trimmed = variety.trim().replace(/\s+/g, " ");
  if (!trimmed || /^[-–—_.]+$/.test(trimmed)) return "";
  // Strip redundant leading state prefix when directly preceding a numeric cultivar code (e.g. "Maharashtra 2189" -> "2189")
  const stripped = trimmed.replace(
    /^(?:maharashtra|maha\.?|mh|madhya\s*pradesh|mp|gujarat|gj|rajasthan|rj|karnataka|ka|punjab|pb|haryana|hr|uttar\s*pradesh|up)\s+(?=(?:hd[\s-]*)?\d{2,5}\b)/i,
    "",
  );
  const token = normalizeToken(stripped);
  if (
    token === "na" ||
    token === "nil" ||
    token === "none" ||
    token === "other" ||
    token === "standard" ||
    token === "common" ||
    token === "faq" ||
    token === "faqstandard"
  ) {
    return "";
  }
  return SERVER_VARIETY_ALIASES[token] ?? token;
}

/** Cleans raw upstream variety strings for storage/display; returns null for empty placeholders. */
export function cleanVarietyLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed || /^[-–—_.]+$/.test(trimmed)) return null;
  const token = normalizeToken(trimmed);
  if (token === "na" || token === "nil" || token === "none") return null;
  return toTitleCase(trimmed);
}

/** Canonical state token map covering official/legacy Indian state & UT spellings. */
const CANONICAL_STATE_TOKENS: Record<string, string> = {
  chattisgarh: "chhattisgarh",
  chhattisgarh: "chhattisgarh",
  uttrakhand: "uttarakhand",
  uttarakhand: "uttarakhand",
  pondicherry: "puducherry",
  puducherry: "puducherry",
  orissa: "odisha",
  odisha: "odisha",
  nctofdelhi: "nctofdelhi",
  delhi: "nctofdelhi",
  jammuandkashmir: "jammuandkashmir",
  jammukashmir: "jammuandkashmir",
  andamanandnicobar: "andamanandnicobar",
  andamanandnicobarislands: "andamanandnicobar",
  andamannicobar: "andamanandnicobar",
  dadraandnagarhaveli: "dadraandnagarhaveli",
  dadranagarhaveli: "dadraandnagarhaveli",
  damananddiu: "damananddiu",
  damandiu: "damananddiu",
};

/** Canonical state token used for cross-source state matching and deduplication. */
export function canonicalStateToken(state: string): string {
  const token = normalizeToken(state);
  return CANONICAL_STATE_TOKENS[token] ?? token;
}

/**
 * Canonical cross-source deduplication key:
 * `canonicalStateToken + canonicalDistrictToken + normalizedMarketName + normalizedCommodity + normalizedVariety + arrivalDate`.
 * Including canonical state & district tokens ensures spelling/casing variants of the same
 * state/district merge cleanly while shared market names across different states/districts
 * never drop valid rows.
 */
export function recordDedupeKey(
  record: Pick<PriceRecord, "market" | "commodity" | "variety" | "date"> & {
    state?: string | null;
    district?: string | null;
  },
): string {
  const stateKey = record.state ? canonicalStateToken(record.state) : "";
  const districtKey = record.district ? canonicalDistrictToken(record.district) : "";
  return [
    stateKey,
    districtKey,
    normalizeMarketName(record.market),
    normalizeCommodityName(record.commodity),
    normalizeVarietyName(record.variety),
    record.date.trim(),
  ].join("|");
}

/**
 * Converts upstream price triplet into ₹/quintal based on the source's unit.
 * Returns null for non-weight or unconvertible units (e.g., Nag, Dozen, Nos, Crate)
 * so we never fabricate a conversion factor.
 */
export function normalizePriceToQuintal(
  minPrice: number,
  maxPrice: number,
  modalPrice: number,
  unitRaw?: string | null,
): { minPrice: number; maxPrice: number; modalPrice: number } | null {
  if (
    !Number.isFinite(minPrice) ||
    !Number.isFinite(maxPrice) ||
    !Number.isFinite(modalPrice) ||
    modalPrice <= 0 ||
    minPrice < 0 ||
    maxPrice < minPrice
  ) {
    return null;
  }

  const unit = normalizeToken(unitRaw ?? "quintal");
  let factor: number | null = null;

  if (
    !unit ||
    unit === "quintal" ||
    unit === "quintals" ||
    unit === "qtl" ||
    unit === "qtls" ||
    unit === "qui" ||
    unit === "q" ||
    unit === "100kg" ||
    unit === "perquintal" ||
    unit === "rsquintal"
  ) {
    factor = 1;
  } else if (
    unit === "kg" ||
    unit === "kgs" ||
    unit === "kilogram" ||
    unit === "kilograms" ||
    unit === "perkg"
  ) {
    factor = 100;
  } else if (
    unit === "ton" ||
    unit === "tons" ||
    unit === "tonne" ||
    unit === "tonnes" ||
    unit === "mt" ||
    unit === "metricton" ||
    unit === "metrictonne"
  ) {
    factor = 0.1;
  }

  if (factor === null) return null;

  const scale = (value: number) => Math.round(value * factor * 100) / 100;
  return {
    minPrice: scale(minPrice),
    maxPrice: scale(maxPrice),
    modalPrice: scale(modalPrice),
  };
}

/** Returns true for aggregate pseudo-market labels (like CEDA district/state averages). */
export function isAggregateMarketLabel(market: string): boolean {
  const lower = market.toLowerCase();
  return lower.endsWith("district average") || lower.endsWith("state average");
}

function parseTimestampMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Scores how complete and specific a normalized market record is so deduplication
 * retains the richest entry when multiple official sources report the same mandi.
 */
export function recordCompletenessScore(record: PriceRecord): number {
  let score = 0;
  if (!isAggregateMarketLabel(record.market)) score += 3;
  if (record.district && normalizeToken(record.district) !== "alldistricts") score += 2;
  if (record.arrival !== null && record.arrival > 0) score += 2;
  if (record.variety) score += 2;
  if (record.grade) score += 1;
  if (record.sourceUpdatedAt) score += 1;
  if (record.minPrice > 0 && record.maxPrice > 0 && record.modalPrice > 0) score += 1;
  return score;
}

export type DedupeEntry = {
  record: PriceRecord;
  priority: number;
  archive?: boolean;
};

/**
 * Compares two candidate entries for the same dedupe key.
 * Returns positive if `candidate` should replace `existing`.
 */
function compareCandidates(candidate: DedupeEntry, existing: DedupeEntry): number {
  const candidateArchive = Boolean(candidate.archive);
  const existingArchive = Boolean(existing.archive);
  if (candidateArchive !== existingArchive) {
    return candidateArchive ? -1 : 1;
  }

  if (candidate.record.date !== existing.record.date) {
    return candidate.record.date > existing.record.date ? 1 : -1;
  }

  const candidateCompleteness = recordCompletenessScore(candidate.record);
  const existingCompleteness = recordCompletenessScore(existing.record);
  if (candidateCompleteness !== existingCompleteness) {
    return candidateCompleteness - existingCompleteness;
  }

  const candidateUpdated = parseTimestampMs(candidate.record.sourceUpdatedAt);
  const existingUpdated = parseTimestampMs(existing.record.sourceUpdatedAt);
  if (candidateUpdated !== existingUpdated) {
    return candidateUpdated - existingUpdated;
  }

  if (candidate.priority !== existing.priority) {
    return existing.priority - candidate.priority;
  }

  const candidateFetched = parseTimestampMs(candidate.record.fetchedAt);
  const existingFetched = parseTimestampMs(existing.record.fetchedAt);
  return candidateFetched - existingFetched;
}

/**
 * Deduplicates merged records across multiple sources using
 * `normalizedMarketName + normalizedCommodity + normalizedVariety + arrivalDate`,
 * preferring the most recent and complete entry and flagging material (>12%)
 * modal price conflicts between sources.
 */
export function dedupeMergedRecords(entries: DedupeEntry[]): {
  records: PriceRecord[];
  conflict: boolean;
} {
  const chosen = new Map<string, DedupeEntry>();
  let conflict = false;

  for (const entry of entries) {
    const key = recordDedupeKey(entry.record);
    const existing = chosen.get(key);
    if (!existing) {
      chosen.set(key, entry);
      continue;
    }

    const spread =
      Math.abs(existing.record.modalPrice - entry.record.modalPrice) /
      Math.max(existing.record.modalPrice, entry.record.modalPrice);
    if (spread > 0.12) {
      conflict = true;
    }

    if (compareCandidates(entry, existing) > 0) {
      chosen.set(key, entry);
    }
  }

  const records = [...chosen.values()]
    .map((entry) => entry.record)
    .sort((a, b) => (a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1));

  return { records, conflict };
}

/**
 * Complete, official APMC-to-District mapping covering ALL 35 Maharashtra districts
 * and ALL 309+ official MSAMB APMC Bazaar Samitis + alternate spellings/sub-yards.
 * Sourced directly from MSAMB (`GetDistrictForAPMCProfile` & `GetApmcForArrivalPriceInfo`).
 * Ensures 100% resolution across every district & taluka in Maharashtra even on cold
 * start or when the live profile endpoint is slow/unavailable.
 */
const MAHARASHTRA_APMC_DISTRICT_MAP: Record<string, string> = {
  // Ahilyanagar (Ahmednagar) — 14 APMCs + sub-yards
  ahilyanagar: "Ahilyanagar",
  ahmednagar: "Ahilyanagar",
  ahmadnagar: "Ahilyanagar",
  akole: "Ahilyanagar",
  jamkhed: "Ahilyanagar",
  karjatanagar: "Ahilyanagar",
  karjatnager: "Ahilyanagar",
  karjatnagar: "Ahilyanagar",
  karjatmirajgaon: "Ahilyanagar",
  karjatrashin: "Ahilyanagar",
  karjat: "Ahilyanagar",
  kopargaon: "Ahilyanagar",
  newasa: "Ahilyanagar",
  nevasa: "Ahilyanagar",
  ghodegaon: "Ahilyanagar",
  parner: "Ahilyanagar",
  pathardi: "Ahilyanagar",
  rahata: "Ahilyanagar",
  rahuri: "Ahilyanagar",
  sangamner: "Ahilyanagar",
  shevgaon: "Ahilyanagar",
  shrigonda: "Ahilyanagar",
  shrirampur: "Ahilyanagar",

  // Akola — 7 APMCs
  akola: "Akola",
  akot: "Akola",
  balapur: "Akola",
  barshitakli: "Akola",
  murtizapur: "Akola",
  patur: "Akola",
  telhara: "Akola",

  // Amravati — 12 APMCs + spellings
  achalpur: "Amravati",
  amravati: "Amravati",
  anajngaonsurji: "Amravati",
  anjangaonsurji: "Amravati",
  chandurbajar: "Amravati",
  chandurbazar: "Amravati",
  chandurrailway: "Amravati",
  chandurrly: "Amravati",
  daryapur: "Amravati",
  dhamngaonrailway: "Amravati",
  dhamangaonrailway: "Amravati",
  dhamangaonrly: "Amravati",
  dharni: "Amravati",
  morshi: "Amravati",
  nandgaonkhandeshwar: "Amravati",
  tiwasa: "Amravati",
  tiosa: "Amravati",
  varud: "Amravati",
  warud: "Amravati",

  // Beed — 10 APMCs
  ambejogai: "Beed",
  ambajogai: "Beed",
  beed: "Beed",
  bid: "Beed",
  gevrai: "Beed",
  georai: "Beed",
  kada: "Beed",
  kaij: "Beed",
  kej: "Beed",
  killedharur: "Beed",
  dharur: "Beed",
  majalgaon: "Beed",
  paralivaijyanath: "Beed",
  parlivaijnath: "Beed",
  parli: "Beed",
  patoda: "Beed",
  vadvani: "Beed",
  wadwani: "Beed",
  ashti: "Beed",

  // Bhandara — 5 APMCs
  bhandara: "Bhandara",
  lakhandur: "Bhandara",
  lakhani: "Bhandara",
  pavani: "Bhandara",
  pauni: "Bhandara",
  tumsar: "Bhandara",

  // Buldhana — 13 APMCs
  buldhana: "Buldhana",
  buldana: "Buldhana",
  chikhali: "Buldhana",
  chikhli: "Buldhana",
  deulgaonraja: "Buldhana",
  jalgaonjamod: "Buldhana",
  khamgaon: "Buldhana",
  lonar: "Buldhana",
  malkapur: "Buldhana",
  mehekar: "Buldhana",
  mehkar: "Buldhana",
  motala: "Buldhana",
  nandura: "Buldhana",
  sangrampur: "Buldhana",
  shegaon: "Buldhana",
  sindkhedraja: "Buldhana",

  // Chandrapur — 13 APMCs
  bhadrawati: "Chandrapur",
  bhadravati: "Chandrapur",
  brahmpuri: "Chandrapur",
  bramhapuri: "Chandrapur",
  chandrapur: "Chandrapur",
  chimur: "Chandrapur",
  gondpimpri: "Chandrapur",
  korpana: "Chandrapur",
  mul: "Chandrapur",
  nagbhid: "Chandrapur",
  pombhurni: "Chandrapur",
  rajura: "Chandrapur",
  savali: "Chandrapur",
  saoli: "Chandrapur",
  sindevahi: "Chandrapur",
  sindewahi: "Chandrapur",
  varora: "Chandrapur",
  warora: "Chandrapur",

  // Chhatrapati Sambhajinagar (Aurangabad) — 10 APMCs
  chhatrapatisambhajinagar: "Chhatrapati Sambhajinagar",
  chattrapatisambhajinagar: "Chhatrapati Sambhajinagar",
  sambhajinagar: "Chhatrapati Sambhajinagar",
  aurangabad: "Chhatrapati Sambhajinagar",
  fulmbri: "Chhatrapati Sambhajinagar",
  fulambri: "Chhatrapati Sambhajinagar",
  phulambri: "Chhatrapati Sambhajinagar",
  gangapur: "Chhatrapati Sambhajinagar",
  kannad: "Chhatrapati Sambhajinagar",
  khultabad: "Chhatrapati Sambhajinagar",
  khuldabad: "Chhatrapati Sambhajinagar",
  lasurstation: "Chhatrapati Sambhajinagar",
  paithan: "Chhatrapati Sambhajinagar",
  sillod: "Chhatrapati Sambhajinagar",
  soygaon: "Chhatrapati Sambhajinagar",
  soegaon: "Chhatrapati Sambhajinagar",
  vaijapur: "Chhatrapati Sambhajinagar",

  // Dharashiv (Osmanabad) — 9 APMCs
  bhoom: "Dharashiv",
  bhum: "Dharashiv",
  dharashiv: "Dharashiv",
  osmanabad: "Dharashiv",
  kalambdharashiv: "Dharashiv",
  kalambosmanabad: "Dharashiv",
  kalamb: "Dharashiv",
  lohara: "Dharashiv",
  murum: "Dharashiv",
  paranda: "Dharashiv",
  tuljapur: "Dharashiv",
  umarga: "Dharashiv",
  omerga: "Dharashiv",
  washidharashiv: "Dharashiv",
  washi: "Dharashiv",

  // Dhule — 4 APMCs
  dhule: "Dhule",
  dhulia: "Dhule",
  dondaicha: "Dhule",
  sakri: "Dhule",
  shirpur: "Dhule",

  // Gadchiroli — 5 APMCs
  aheri: "Gadchiroli",
  armori: "Gadchiroli",
  chamorshi: "Gadchiroli",
  gadchiroli: "Gadchiroli",
  sironcha: "Gadchiroli",

  // Gondia — 7 APMCs
  aamgaon: "Gondia",
  amgaon: "Gondia",
  arjunimorgaon: "Gondia",
  arjuni: "Gondia",
  devari: "Gondia",
  deori: "Gondia",
  gondia: "Gondia",
  gondiya: "Gondia",
  goregaon: "Gondia",
  sadakarjuni: "Gondia",
  tiroda: "Gondia",
  tirora: "Gondia",

  // Hingoli — 6 APMCs
  akhadabalapur: "Hingoli",
  hingoli: "Hingoli",
  jawalabajar: "Hingoli",
  jawalabazar: "Hingoli",
  kalamnuri: "Hingoli",
  sengaon: "Hingoli",
  sirsum: "Hingoli",

  // Jalgaon — 12 APMCs
  amalner: "Jalgaon",
  bhusaval: "Jalgaon",
  bhusawal: "Jalgaon",
  bodwad: "Jalgaon",
  chalisgaon: "Jalgaon",
  chopda: "Jalgaon",
  dharangaon: "Jalgaon",
  jalgaon: "Jalgaon",
  jamner: "Jalgaon",
  pachora: "Jalgaon",
  parola: "Jalgaon",
  raver: "Jalgaon",
  yawal: "Jalgaon",

  // Jalna — 9 APMCs
  ambad: "Jalna",
  ambadvadigodri: "Jalna",
  ashtijalna: "Jalna",
  badnapur: "Jalna",
  bhokardan: "Jalna",
  ghansawangi: "Jalna",
  ghansawangikumbhar: "Jalna",
  jafrabad: "Jalna",
  jalna: "Jalna",
  mantha: "Jalna",
  partur: "Jalna",

  // Kolhapur — 4 APMCs
  gadhinglaj: "Kolhapur",
  jaysingpur: "Kolhapur",
  kolhapur: "Kolhapur",
  vadgaonpeth: "Kolhapur",

  // Latur — 11 APMCs
  ahmedpur: "Latur",
  auradshahajani: "Latur",
  ausa: "Latur",
  chakur: "Latur",
  devani: "Latur",
  deoni: "Latur",
  jalkot: "Latur",
  latur: "Latur",
  nilanga: "Latur",
  renapur: "Latur",
  shiruranantpal: "Latur",
  udgir: "Latur",

  // Mumbai — 1 APMC + sub-markets
  mumbai: "Mumbai",

  // Nagpur — 13 APMCs
  bhiwapur: "Nagpur",
  hingna: "Nagpur",
  kalmeshwar: "Nagpur",
  kalameshwar: "Nagpur",
  kamthi: "Nagpur",
  kamptee: "Nagpur",
  katol: "Nagpur",
  mandhal: "Nagpur",
  mauda: "Nagpur",
  mouda: "Nagpur",
  nagpur: "Nagpur",
  narkhed: "Nagpur",
  parshiwani: "Nagpur",
  parseoni: "Nagpur",
  ramtek: "Nagpur",
  savner: "Nagpur",
  saoner: "Nagpur",
  umred: "Nagpur",
  umared: "Nagpur",

  // Nanded — 19 APMCs
  bhokar: "Nanded",
  biloli: "Nanded",
  deglur: "Nanded",
  degloor: "Nanded",
  dharmabad: "Nanded",
  hadgaon: "Nanded",
  hanegaon: "Nanded",
  himayatnagar: "Nanded",
  islapur: "Nanded",
  kandhar: "Nanded",
  kinwat: "Nanded",
  kundalwadi: "Nanded",
  kuntur: "Nanded",
  loha: "Nanded",
  mahur: "Nanded",
  mudkhed: "Nanded",
  mukhed: "Nanded",
  naigaon: "Nanded",
  nanded: "Nanded",
  umari: "Nanded",
  umri: "Nanded",

  // Nandurbar — 6 APMCs
  akkalkuwa: "Nandurbar",
  akkalkua: "Nandurbar",
  dhadgaon: "Nandurbar",
  nandurbar: "Nandurbar",
  navapur: "Nandurbar",
  nawapur: "Nandurbar",
  shahada: "Nandurbar",
  taloda: "Nandurbar",

  // Nashik — 17 APMCs + sub-yards
  chandvad: "Nashik",
  chandwad: "Nashik",
  devala: "Nashik",
  deola: "Nashik",
  dindori: "Nashik",
  ghoti: "Nashik",
  kalvan: "Nashik",
  kalwan: "Nashik",
  lasalgaon: "Nashik",
  malegaonnashik: "Nashik",
  malegaonmungse: "Nashik",
  malegaon: "Nashik",
  manmad: "Nashik",
  nampur: "Nashik",
  nandgaon: "Nashik",
  nashik: "Nashik",
  nasik: "Nashik",
  niphad: "Nashik",
  pimpalgaonbasawant: "Nashik",
  pimpalgaonbaswant: "Nashik",
  pimpalgaonb: "Nashik",
  pimpalgaon: "Nashik",
  satana: "Nashik",
  sinner: "Nashik",
  sinnar: "Nashik",
  suragana: "Nashik",
  surgana: "Nashik",
  umrane: "Nashik",
  vinchur: "Nashik",
  yeola: "Nashik",

  // Palghar — 3 APMCs
  dahanu: "Palghar",
  palghar: "Palghar",
  palgharbevur: "Palghar",
  vasai: "Palghar",

  // Parbhani — 13 APMCs
  basmat: "Parbhani",
  bori: "Parbhani",
  gangakhed: "Parbhani",
  jintur: "Parbhani",
  manwat: "Parbhani",
  palam: "Parbhani",
  parbhani: "Parbhani",
  pathari: "Parbhani",
  pathri: "Parbhani",
  purna: "Parbhani",
  selu: "Parbhani",
  sailu: "Parbhani",
  sirsam: "Parbhani",
  sonpeth: "Parbhani",
  tadkalas: "Parbhani",

  // Pune — 12 APMCs + sub-yards
  baramati: "Pune",
  bhor: "Pune",
  dound: "Pune",
  daund: "Pune",
  indapur: "Pune",
  junnar: "Pune",
  khed: "Pune",
  chakan: "Pune",
  rajgurunagar: "Pune",
  manchar: "Pune",
  moshi: "Pune",
  mulshi: "Pune",
  nira: "Pune",
  pune: "Pune",
  purandar: "Pune",
  saswad: "Pune",
  shirur: "Pune",
  talegaondabhade: "Pune",
  talegaon: "Pune",
  maval: "Pune",

  // Raigad — 9 APMCs
  alibag: "Raigad",
  karjatraigad: "Raigad",
  khalapur: "Raigad",
  khalapurshilphata: "Raigad",
  mahad: "Raigad",
  mangaon: "Raigad",
  mangaonbhadav: "Raigad",
  murud: "Raigad",
  panvel: "Raigad",
  pen: "Raigad",
  roha: "Raigad",

  // Ratnagiri — 1 APMC
  ratnagiri: "Ratnagiri",
  ratnagirinachane: "Ratnagiri",
  ratanagari: "Ratnagiri",
  ratnagari: "Ratnagiri",

  // Sangli — 7 APMCs
  aatpadi: "Sangli",
  atpadi: "Sangli",
  islampur: "Sangli",
  miraj: "Sangli",
  palus: "Sangli",
  sangli: "Sangli",
  sangali: "Sangli",
  shirala: "Sangli",
  tasgaon: "Sangli",
  vita: "Sangli",

  // Satara — 10 APMCs
  dahivadi: "Satara",
  dahiwadi: "Satara",
  jawali: "Satara",
  jaoli: "Satara",
  karad: "Satara",
  koregaon: "Satara",
  lonand: "Satara",
  patan: "Satara",
  phaltan: "Satara",
  satara: "Satara",
  vaduj: "Satara",
  vai: "Satara",
  wai: "Satara",

  // Sindhudurg — 1 APMC
  sindhudurg: "Sindhudurg",

  // Solapur — 11 APMCs
  akkalkot: "Solapur",
  akluj: "Solapur",
  barshi: "Solapur",
  dudhani: "Solapur",
  karmala: "Solapur",
  kurdwadi: "Solapur",
  kurduwadi: "Solapur",
  mangalwedha: "Solapur",
  mangalvedha: "Solapur",
  mohol: "Solapur",
  pandharpur: "Solapur",
  sangola: "Solapur",
  solapur: "Solapur",
  sholapur: "Solapur",

  // Thane — 5 APMCs + Vashi
  bhivandi: "Thane",
  bhiwandi: "Thane",
  kalyan: "Thane",
  murbad: "Thane",
  shahapur: "Thane",
  ulhasnagar: "Thane",
  vashi: "Thane",
  thane: "Thane",

  // Wardha — 7 APMCs
  arvi: "Wardha",
  ashtiwardha: "Wardha",
  ashtikaranja: "Wardha",
  hinganghat: "Wardha",
  pulgaon: "Wardha",
  samudrapur: "Wardha",
  sindi: "Wardha",
  sindiselu: "Wardha",
  wardha: "Wardha",

  // Washim — 6 APMCs
  karanja: "Washim",
  malegaonwashim: "Washim",
  mangrulpeer: "Washim",
  mangrulpir: "Washim",
  manora: "Washim",
  risod: "Washim",
  washim: "Washim",

  // Yavatmal — 17 APMCs
  aarni: "Yavatmal",
  arni: "Yavatmal",
  babhulgaon: "Yavatmal",
  boriarab: "Yavatmal",
  darwha: "Yavatmal",
  digras: "Yavatmal",
  ghatanji: "Yavatmal",
  kalambyeotmal: "Yavatmal",
  kalambyavatmal: "Yavatmal",
  mahagaon: "Yavatmal",
  maregaon: "Yavatmal",
  nerparasopant: "Yavatmal",
  ner: "Yavatmal",
  pandharkawada: "Yavatmal",
  pusad: "Yavatmal",
  ralegaon: "Yavatmal",
  umarkhed: "Yavatmal",
  vani: "Yavatmal",
  wani: "Yavatmal",
  yeotmal: "Yavatmal",
  yavatmal: "Yavatmal",
  yewatmal: "Yavatmal",
  zarizamani: "Yavatmal",
  zarijamini: "Yavatmal",
  zarijamni: "Yavatmal",
};

function lookupExactDistrictMap(
  candidate: string,
  liveDirectory?: ReadonlyMap<string, string>,
): string | null {
  const key = normalizeToken(candidate);
  const fromLive = liveDirectory?.get(key);
  if (fromLive) return canonicalizeMaharashtraDistrict(fromLive);
  const fromStatic = MAHARASHTRA_APMC_DISTRICT_MAP[key];
  if (fromStatic) return fromStatic;
  return null;
}

function lookupDistrictMap(
  candidate: string,
  liveDirectory?: ReadonlyMap<string, string>,
): string | null {
  const exact = lookupExactDistrictMap(candidate, liveDirectory);
  if (exact) return exact;
  const marketKey = normalizeMarketName(candidate);
  const fromLive = liveDirectory?.get(marketKey);
  if (fromLive) return canonicalizeMaharashtraDistrict(fromLive);
  const fromStatic = MAHARASHTRA_APMC_DISTRICT_MAP[marketKey];
  if (fromStatic) return fromStatic;
  return null;
}

/**
 * Resolves any Maharashtra APMC or taluka sub-yard name (e.g. "PUNE-MOSHI",
 * "DOUND-KEDGAON", "KARJAT (Raigad)", "KARJAT (A- Nagar)", "MALEGAON (Washim)",
 * "NEWASA-GHODEGAON", "JALGAON JAMOD-AASALGAON", "SILLOD-BHARADI", "CHANDUR RLY.")
 * to its canonical Maharashtra district.
 *
 * Checks exact qualified names and explicit parenthetical district hints FIRST
 * so multi-district taluka names (Karjat, Malegaon, Ashti, Kalamb) never mis-map.
 */
export function resolveMaharashtraDistrict(
  apmcName: string,
  liveDirectory?: ReadonlyMap<string, string>,
): string | null {
  const trimmed = apmcName.trim();
  if (!trimmed) return null;

  // 1. Exact full-token lookup first (handles "MALEGAON (Washim)", "KARJAT (Raigad)",
  //    "KARJAT (A- Nagar)", "ASHTI (Wardha)", "ASHTI-KARANJA", "SINDI (SELU)", etc.)
  const exact = lookupExactDistrictMap(trimmed, liveDirectory);
  if (exact) return exact;

  // 2. Explicit parenthetical district hint BEFORE stripping district tags in normalizeMarketName
  //    (e.g. "Malegaon (Washim)" -> "Washim", "Karjat (Raigad)" -> "Raigad", "Karjat (A- Nagar)" -> "Ahilyanagar")
  for (const match of trimmed.matchAll(/\(([^)]+)\)/g)) {
    const inside = match[1]?.trim();
    if (!inside) continue;
    const canonicalHint = MAHARASHTRA_CANONICAL_DISTRICT[normalizeToken(inside)];
    if (canonicalHint) return canonicalHint;
  }

  // 3. Normalized market name lookup (handles "APMC Lasalgaon", "Lasalgaon Market", etc.)
  const normalizedHit = lookupDistrictMap(trimmed, liveDirectory);
  if (normalizedHit) return normalizedHit;

  // 3. Sub-yard hyphen prefix (e.g. "LATUR-MURUD" -> "LATUR" -> Latur,
  //    "VARORA-SHEGAON" -> "VARORA" -> Chandrapur, "DOUND-KEDGAON" -> "DOUND" -> Pune,
  //    "PIMPALGAON (B)-SAYKHEDA" -> "PIMPALGAON (B)" -> Nashik)
  const beforeHyphen = trimmed.split(/\s*-\s*/)[0]?.trim() ?? "";
  if (beforeHyphen && beforeHyphen !== trimmed) {
    const byPrefix = lookupDistrictMap(beforeHyphen, liveDirectory);
    if (byPrefix) return byPrefix;

    const prefixNoParens = beforeHyphen
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (prefixNoParens && prefixNoParens !== beforeHyphen) {
      const byPrefixNoParens = lookupDistrictMap(prefixNoParens, liveDirectory);
      if (byPrefixNoParens) return byPrefixNoParens;
    }
  }

  // 4. Parenthetical-stripped base name (e.g. "JUNNAR (ALEPHATA)" -> "JUNNAR" -> Pune,
  //    "AKOLA (Borgaon Manju)" -> "AKOLA" -> Akola, "NAIGAON (KUNTUR)" -> "NAIGAON" -> Nanded)
  const withoutParens = trimmed
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (withoutParens && withoutParens !== trimmed) {
    const byNoParens = lookupDistrictMap(withoutParens, liveDirectory);
    if (byNoParens) return byNoParens;
  }

  return null;
}

/** Checks if a state string refers to Maharashtra. */
export function isMaharashtraState(state: string): boolean {
  return normalizeToken(state) === "maharashtra";
}

/** Checks if an APMC/district matches a requested district filter across all spelling variants. */
export function matchesOptionalDistrict(recordDistrict: string, filterDistrict?: string): boolean {
  if (!filterDistrict) return true;
  return districtsMatch(recordDistrict, filterDistrict);
}
