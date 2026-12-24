import type { Lang } from "@/lib/crops";

declare const __MM_AVAILABLE_DIAGNOSE_ASSETS__: readonly string[] | undefined;

/**
 * Build-time set of `.webp` slugs physically present inside `public/assets/diagnose/`.
 * Guarantees strictly ZERO 404 console errors even before every studio render is present.
 */
export const AVAILABLE_DIAGNOSE_ASSETS: ReadonlySet<string> = new Set(
  typeof __MM_AVAILABLE_DIAGNOSE_ASSETS__ !== "undefined" &&
    Array.isArray(__MM_AVAILABLE_DIAGNOSE_ASSETS__)
    ? __MM_AVAILABLE_DIAGNOSE_ASSETS__.map((s) => String(s).toLowerCase())
    : [],
);

export function isDiagnoseAssetAvailable(slug: string): boolean {
  return AVAILABLE_DIAGNOSE_ASSETS.has(slug.trim().toLowerCase());
}

export const DIAGNOSE_SPRAY_BOTTLE_SRC = "/assets/diagnose/spray-bottle.webp";

export type DiagnoseCropOption = {
  id: string;
  slug: string;
  src: string;
  promptCropName: string;
  label: Record<Lang, string>;
};

/**
 * Complete studio-mapped crop options for `/diagnose` (includes all core
 * Maharashtra / India crops from `src/lib/crops.ts` plus Pomegranate).
 */
export const DIAGNOSE_CROP_OPTIONS: readonly DiagnoseCropOption[] = [
  {
    id: "onion",
    slug: "crop-onion",
    src: "/assets/diagnose/crop-onion.webp",
    promptCropName: "Onion",
    label: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
  },
  {
    id: "tomato",
    slug: "crop-tomato",
    src: "/assets/diagnose/crop-tomato.webp",
    promptCropName: "Tomato",
    label: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
  },
  {
    id: "grapes",
    slug: "crop-grapes",
    src: "/assets/diagnose/crop-grapes.webp",
    promptCropName: "Grapes",
    label: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
  },
  {
    id: "wheat",
    slug: "crop-wheat",
    src: "/assets/diagnose/crop-wheat.webp",
    promptCropName: "Wheat",
    label: { en: "Wheat", mr: "गहू", hi: "गेहूँ" },
  },
  {
    id: "cotton",
    slug: "crop-cotton",
    src: "/assets/diagnose/crop-cotton.webp",
    promptCropName: "Cotton",
    label: { en: "Cotton", mr: "कापूस", hi: "कपास" },
  },
  {
    id: "soyabean",
    slug: "crop-soybean",
    src: "/assets/diagnose/crop-soybean.webp",
    promptCropName: "Soybean",
    label: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
  },
  {
    id: "potato",
    slug: "crop-potato",
    src: "/assets/diagnose/crop-potato.webp",
    promptCropName: "Potato",
    label: { en: "Potato", mr: "बटाटा", hi: "आलू" },
  },
  {
    id: "chilli",
    slug: "crop-chilli",
    src: "/assets/diagnose/crop-chilli.webp",
    promptCropName: "Chilli",
    label: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
  },
  {
    id: "pomegranate",
    slug: "crop-pomegranate",
    src: "/assets/diagnose/crop-pomegranate.webp",
    promptCropName: "Pomegranate",
    label: { en: "Pomegranate", mr: "डाळिंब", hi: "अनार" },
  },
  {
    id: "paddy",
    slug: "crop-paddy",
    src: "/assets/diagnose/crop-paddy.webp",
    promptCropName: "Paddy",
    label: { en: "Paddy", mr: "भात", hi: "धान" },
  },
  {
    id: "maize",
    slug: "crop-maize",
    src: "/assets/diagnose/crop-maize.webp",
    promptCropName: "Maize",
    label: { en: "Maize", mr: "मका", hi: "मक्का" },
  },
  {
    id: "sugarcane",
    slug: "crop-sugarcane",
    src: "/assets/diagnose/crop-sugarcane.webp",
    promptCropName: "Sugarcane",
    label: { en: "Sugarcane", mr: "ऊस", hi: "गन्ना" },
  },
  {
    id: "banana",
    slug: "crop-banana",
    src: "/assets/diagnose/crop-banana.webp",
    promptCropName: "Banana",
    label: { en: "Banana", mr: "केळी", hi: "केला" },
  },
  {
    id: "groundnut",
    slug: "crop-groundnut",
    src: "/assets/diagnose/crop-groundnut.webp",
    promptCropName: "Groundnut",
    label: { en: "Groundnut", mr: "भुईमूग", hi: "मूंगफली" },
  },
  {
    id: "turmeric",
    slug: "crop-turmeric",
    src: "/assets/diagnose/crop-turmeric.webp",
    promptCropName: "Turmeric",
    label: { en: "Turmeric", mr: "हळद", hi: "हल्दी" },
  },
  {
    id: "gram",
    slug: "crop-gram",
    src: "/assets/diagnose/crop-gram.webp",
    promptCropName: "Gram",
    label: { en: "Gram", mr: "हरभरा", hi: "चना" },
  },
  {
    id: "tur",
    slug: "crop-tur",
    src: "/assets/diagnose/crop-tur.webp",
    promptCropName: "Tur / Arhar",
    label: { en: "Tur", mr: "तूर", hi: "अरहर" },
  },
  {
    id: "jowar",
    slug: "crop-jowar",
    src: "/assets/diagnose/crop-jowar.webp",
    promptCropName: "Jowar",
    label: { en: "Jowar", mr: "ज्वारी", hi: "ज्वार" },
  },
  {
    id: "bajra",
    slug: "crop-bajra",
    src: "/assets/diagnose/crop-bajra.webp",
    promptCropName: "Bajra",
    label: { en: "Bajra", mr: "बाजरी", hi: "बाजरा" },
  },
] as const;

const BY_ID = new Map(DIAGNOSE_CROP_OPTIONS.map((c) => [c.id, c]));

export function findDiagnoseCropOption(
  idOrName: string | null | undefined,
): DiagnoseCropOption | null {
  if (!idOrName) return null;
  const key = idOrName.trim().toLowerCase();
  if (BY_ID.has(key)) return BY_ID.get(key) ?? null;
  if (key === "soybean" || key === "soyabean") return BY_ID.get("soyabean") ?? null;
  if (key === "grape" || key === "grapes") return BY_ID.get("grapes") ?? null;
  if (key === "green chilli" || key === "chilli" || key === "chillies")
    return BY_ID.get("chilli") ?? null;
  return (
    DIAGNOSE_CROP_OPTIONS.find(
      (c) =>
        c.promptCropName.toLowerCase() === key ||
        c.label.en.toLowerCase() === key ||
        c.label.mr === idOrName.trim() ||
        c.label.hi === idOrName.trim(),
    ) ?? null
  );
}
