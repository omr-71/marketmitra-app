/**
 * Canonical spelling normalizer for Indian town, taluka, and district names
 * returned by reverse-geocoders (BigDataCloud, Nominatim, Open-Meteo).
 */
const PLACE_SPELLING_FIXES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bYeovla\b/gi, "Yeola"],
  [/\bYevla\b/gi, "Yeola"],
  [/\bYeovala\b/gi, "Yeola"],
  [/\bNasik\b/gi, "Nashik"],
  [/\bLasalgaun\b/gi, "Lasalgaon"],
  [/\bPimpalgaun\b/gi, "Pimpalgaon"],
  [/\bAhmednager\b/gi, "Ahilyanagar"],
];

export function normalizeIndianPlaceName(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "";
  let out = raw.trim();
  if (!out) return "";
  for (const [pattern, replacement] of PLACE_SPELLING_FIXES) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, " ").trim();
}
