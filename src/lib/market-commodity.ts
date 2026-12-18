import { crops, findCrop } from "./crops.ts";

const normalizeName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

const dedupeByNormalized = (candidates: string[]): string[] => {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const normalized = normalizeName(candidate);
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
};

export function cropForCommodity(commodity: string) {
  if (!commodity) return undefined;
  const normalized = normalizeName(commodity);
  const byFind = findCrop(commodity);
  if (byFind) return byFind;
  return crops.find(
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
}

/** Official names and known source spellings for the selected catalog crop. */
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
  return dedupeByNormalized(candidates);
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
  const active = dedupeByNormalized(
    crop.agmarknetCommodities?.length ? crop.agmarknetCommodities : [crop.commodity],
  );
  const activeNorms = new Set(active.map(normalizeName));
  const fallback = dedupeByNormalized(crop.agmarknetFallbacks ?? []).filter(
    (name) => !activeNorms.has(normalizeName(name)),
  );
  return { active, fallback };
}

/** Matches only the same catalog commodity, including its explicit aliases. */
export function marketCommodityMatches(left: string, right: string): boolean {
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
