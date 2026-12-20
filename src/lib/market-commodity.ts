import { crops, findCrop } from "./crops.ts";

const normalizeName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

const dedupeExactTrimmed = (candidates: string[]): string[] => {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const trimmed = candidate.trim();
    if (!trimmed) return false;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Resolves flexible normalized AGMARKNET/MSAMB/e-NAM commodity spellings to a catalog crop
 * when brackets, punctuation, or variant suffixes differ, without ever cross-matching
 * distinct crops (e.g. Sweet Potato != Potato, Cherry Tomato != Tomato, Cotton Seed != Cotton).
 */
function flexibleCropIdForNormalized(normalized: string): string | null {
  if (!normalized) return null;
  if (normalized.startsWith("paddydhan") || normalized.startsWith("paddycommon") || normalized.startsWith("paddybasmati") || normalized.startsWith("paddyfine")) {
    return "paddy";
  }
  if (normalized.startsWith("soyabean") || normalized.startsWith("soybean")) {
    return "soyabean";
  }
  if (normalized.startsWith("bajra")) return "bajra";
  if (normalized.startsWith("jowar") || normalized.startsWith("sorghum")) return "jowar";
  if (
    normalized.includes("arhar") ||
    normalized.includes("redgram") ||
    normalized === "tur" ||
    normalized.startsWith("turwhole") ||
    normalized.startsWith("turdal")
  ) {
    return "tur";
  }
  if (
    normalized.startsWith("bengalgram") ||
    normalized.startsWith("kabulichana") ||
    normalized.startsWith("gramraw") ||
    normalized === "chana" ||
    normalized === "chanawhole" ||
    normalized === "desichana"
  ) {
    return "gram";
  }
  if (normalized.startsWith("groundnut") && !normalized.includes("oil") && !normalized.includes("cake")) {
    return "groundnut";
  }
  if (normalized.startsWith("turmeric")) return "turmeric";
  if (
    normalized.startsWith("greenchill") ||
    normalized === "chillired" ||
    normalized === "chillies" ||
    normalized === "drychillies" ||
    normalized === "chilli"
  ) {
    return "chilli";
  }
  if (normalized === "sugarcane") return "sugarcane";
  if (normalized === "grapes" || normalized === "grape") return "grapes";
  if (normalized === "banana" || normalized === "bananagreen" || normalized === "bananaraw" || normalized === "bananaripe") {
    return "banana";
  }
  if (
    normalized === "cotton" ||
    normalized === "cottonraw" ||
    normalized === "cottonunhulled" ||
    normalized === "cottonunginned"
  ) {
    return "cotton";
  }
  return null;
}

export function cropForCommodity(commodity: string) {
  if (!commodity) return undefined;
  const normalized = normalizeName(commodity);
  const byFind = findCrop(commodity);
  if (byFind) return byFind;
  const exact = crops.find(
    (crop) =>
      crop.id.toLowerCase() === normalized ||
      normalizeName(crop.commodity) === normalized ||
      crop.agmarknetCommodities?.some((alias) => normalizeName(alias) === normalized) ||
      crop.agmarknetFallbacks?.some((alias) => normalizeName(alias) === normalized) ||
      crop.commodityAliases?.some((alias) => normalizeName(alias) === normalized) ||
      normalizeName(crop.name.en) === normalized ||
      normalizeName(crop.name.mr) === normalized ||
      normalizeName(crop.name.hi) === normalized,
  );
  if (exact) return exact;
  const flexId = flexibleCropIdForNormalized(normalized);
  return flexId ? crops.find((crop) => crop.id === flexId) : undefined;
}

/** Official names and known source spellings for the selected catalog crop (preserves exact spacing variants for DB/API filters). */
export function marketCommodityVariants(commodity: string): string[] {
  const crop = cropForCommodity(commodity);
  const candidates = crop
    ? [
        crop.commodity,
        commodity,
        ...(crop.agmarknetCommodities ?? []),
        ...(crop.agmarknetFallbacks ?? []),
        ...(crop.commodityAliases ?? []),
      ]
    : [commodity];
  return dedupeExactTrimmed(candidates);
}

/**
 * Returns the live AGMARKNET query plan for a commodity:
 * - `active`: live upstream AGMARKNET commodity strings to query together (never early-break across co-active names).
 * - `fallback`: legacy / alternate spellings queried only when `active` returns zero rows.
 */
export function agmarknetCommodityPlan(commodity: string): {
  active: string[];
  fallback: string[];
} {
  const crop = cropForCommodity(commodity);
  if (!crop) {
    const trimmed = commodity.trim();
    return { active: trimmed ? [trimmed] : [], fallback: [] };
  }
  const active = dedupeExactTrimmed(
    crop.agmarknetCommodities?.length ? crop.agmarknetCommodities : [crop.commodity],
  );
  const activeExact = new Set(active.map((name) => name.toLowerCase()));
  const fallback = dedupeExactTrimmed(crop.agmarknetFallbacks ?? []).filter(
    (name) => !activeExact.has(name.toLowerCase()),
  );
  return { active, fallback };
}

/** Matches only the same catalog commodity, including its explicit & flexible normalized aliases. */
export function marketCommodityMatches(left: string, right: string): boolean {
  const leftCrop = cropForCommodity(left);
  const rightCrop = cropForCommodity(right);
  if (leftCrop && rightCrop) {
    return leftCrop.id === rightCrop.id;
  }
  const rightName = normalizeName(right);
  return marketCommodityVariants(left).some((candidate) => normalizeName(candidate) === rightName);
}

/** Preserve source spelling, but reject a reported commodity from another crop. */
export function normalizeMarketCommodity(
  sourceCommodity: string,
  requestedCommodity: string,
): string | null {
  const sourceName = sourceCommodity.trim();
  if (!sourceName) return requestedCommodity;
  return marketCommodityMatches(requestedCommodity, sourceName) ? sourceName : null;
}
