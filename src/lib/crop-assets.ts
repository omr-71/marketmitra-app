import { findDiagnoseCropOption } from "@/lib/diagnose-assets";

const EXTRA_ALIASES: Record<string, string> = {
  rice: "paddy",
  arhar: "tur",
  "tur / arhar": "tur",
  chana: "gram",
  chickpea: "gram",
  peanut: "groundnut",
  corn: "maize",
  sorghum: "jowar",
  "pearl millet": "bajra",
  soyabean: "soybean",
};

/** Resolve any crop id / English / Marathi / Hindi name to a studio asset slug (or null). */
export function resolveCropStudioSlug(idOrName: string | null | undefined): string | null {
  if (!idOrName) return null;
  const key = idOrName.trim().toLowerCase();
  const alias = EXTRA_ALIASES[key];
  const opt = findDiagnoseCropOption(alias && alias !== "soybean" ? alias : key);
  if (opt) return opt.slug;
  if (alias === "soybean") return "crop-soybean";
  return null;
}
