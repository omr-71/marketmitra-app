import type { Lang } from "@/lib/crops";
import type { LinkCategory, MachineType, ResourceType } from "@/lib/link-types";

export type EquipmentResourceKey = MachineType | ResourceType;

export type EquipmentAssetEntry = {
  /** Exact Mitra Link `resource_type` key from `link-types.ts`. */
  type: EquipmentResourceKey;
  /** File slug inside `public/assets/equipment/<slug>.webp`. */
  slug: string;
  /** Public URL path served from `public/assets/equipment/<slug>.webp`. */
  src: string;
  /** Clean 2-letter studio fallback code (zero cartoon SVG / emoji fallback). */
  code: string;
  category: LinkCategory;
  label: Record<Lang, string>;
  specHint: Record<Lang, string>;
};

export const EQUIPMENT_HERO_BANNER_SRC = "/assets/equipment/hero-banner.webp";

declare const __MM_AVAILABLE_EQUIPMENT_ASSETS__: readonly string[] | undefined;

/**
 * Build-time set of `.webp` slugs physically present inside `public/assets/equipment/`.
 * Prevents browser 404 floods before studio renders are added; newly added `.webp`
 * files activate automatically on next dev/build with zero code changes.
 */
export const AVAILABLE_EQUIPMENT_ASSETS: ReadonlySet<string> = new Set(
  typeof __MM_AVAILABLE_EQUIPMENT_ASSETS__ !== "undefined" &&
    Array.isArray(__MM_AVAILABLE_EQUIPMENT_ASSETS__)
    ? __MM_AVAILABLE_EQUIPMENT_ASSETS__.map((s) => String(s).toLowerCase())
    : [],
);

export function isEquipmentAssetAvailable(slug: string): boolean {
  return AVAILABLE_EQUIPMENT_ASSETS.has(slug.trim().toLowerCase());
}

/**
 * Strict manifest mapping EVERY real Mitra Link `MACHINE_TYPES` and `RESOURCE_TYPES`
 * category to its dedicated transparent studio WebP cutout in `public/assets/equipment/`.
 * Recommended asset spec: 512x512 transparent WebP, 3/4 isometric studio lighting.
 */
export const EQUIPMENT_ASSET_MANIFEST: readonly EquipmentAssetEntry[] = [
  // Machines (`MACHINE_TYPES`)
  {
    type: "tractor",
    slug: "tractor",
    src: "/assets/equipment/tractor.webp",
    code: "TR",
    category: "machine",
    label: { en: "Tractor", mr: "ट्रॅक्टर", hi: "ट्रैक्टर" },
    specHint: {
      en: "Tillage, haulage & PTO implements",
      mr: "नांगरणी, वाहतूक आणि PTO अवजारे",
      hi: "जुताई, ढुलाई और PTO उपकरण",
    },
  },
  {
    type: "rotavator",
    slug: "rotavator",
    src: "/assets/equipment/rotavator.webp",
    code: "RT",
    category: "machine",
    label: { en: "Rotavator", mr: "रोटाव्हेटर", hi: "रोटावेटर" },
    specHint: {
      en: "Seedbed preparation & residue mixing",
      mr: "मशागत आणि माती भुसभुशीत करण्यासाठी",
      hi: "खेत तैयारी और मिट्टी भुरभुरी करने के लिए",
    },
  },
  {
    type: "harvester",
    slug: "harvester",
    src: "/assets/equipment/harvester.webp",
    code: "HV",
    category: "machine",
    label: { en: "Harvester", mr: "हार्वेस्टर", hi: "हार्वेस्टर" },
    specHint: {
      en: "Combine & multi-crop harvesting",
      mr: "कापणी आणि मळणी एकत्र",
      hi: "कटाई और थ्रेशिंग साथ",
    },
  },
  {
    type: "sprayer",
    slug: "sprayer",
    src: "/assets/equipment/sprayer.webp",
    code: "SP",
    category: "machine",
    label: { en: "Sprayer", mr: "फवारणी", hi: "स्प्रेयर" },
    specHint: {
      en: "Boom, orchard & tractor-mounted spray",
      mr: "बूम, बागायत आणि ट्रॅक्टर फवारणी",
      hi: "बूम, बागवानी और ट्रैक्टर स्प्रेयर",
    },
  },
  {
    type: "seed_drill",
    slug: "seed-drill",
    src: "/assets/equipment/seed-drill.webp",
    code: "SD",
    category: "machine",
    label: { en: "Seed Drill", mr: "पेरणी यंत्र", hi: "सीड ड्रिल" },
    specHint: {
      en: "Precision row sowing & fertilizer drill",
      mr: "ओळीत अचूक पेरणी आणि खत पेरणी",
      hi: "कतार में सटीक बुवाई और खाद ड्रिल",
    },
  },
  {
    type: "plough",
    slug: "plough",
    src: "/assets/equipment/plough.webp",
    code: "PL",
    category: "machine",
    label: { en: "Plough", mr: "नांगर", hi: "हल" },
    specHint: {
      en: "Deep ploughing & soil turning",
      mr: "खोल नांगरणी आणि माती पलटणी",
      hi: "गहरी जुताई और मिट्टी पलटना",
    },
  },
  {
    type: "thresher",
    slug: "thresher",
    src: "/assets/equipment/thresher.webp",
    code: "TH",
    category: "machine",
    label: { en: "Thresher", mr: "मळणी यंत्र", hi: "थ्रेशर" },
    specHint: {
      en: "Grain separation & winnowing",
      mr: "धान्य मळणी आणि स्वच्छता",
      hi: "अनाज मड़ाई और सफाई",
    },
  },
  {
    type: "water_pump",
    slug: "water-pump",
    src: "/assets/equipment/water-pump.webp",
    code: "WP",
    category: "machine",
    label: { en: "Water Pump", mr: "पाण्याचा पंप", hi: "पानी का पंप" },
    specHint: {
      en: "Irrigation pumping & dewatering",
      mr: "सिंचन पंपिंग आणि पाणी उपसा",
      hi: "सिंचाई पंपिंग और जल निकासी",
    },
  },
  {
    type: "other_machine",
    slug: "other-machine",
    src: "/assets/equipment/other-machine.webp",
    code: "MC",
    category: "machine",
    label: { en: "Other Machine", mr: "इतर यंत्र", hi: "अन्य मशीन" },
    specHint: {
      en: "Specialty farm machinery",
      mr: "इतर शेती यंत्रसामग्री",
      hi: "अन्य कृषि मशीनरी",
    },
  },

  // Farm Resources (`RESOURCE_TYPES`)
  {
    type: "transport",
    slug: "transport",
    src: "/assets/equipment/transport.webp",
    code: "TP",
    category: "resource",
    label: { en: "Transport", mr: "वाहतूक", hi: "ट्रांसपोर्ट" },
    specHint: {
      en: "Trolleys, pickups & tempo haulage",
      mr: "ट्रॉली, पिकअप आणि टेम्पो वाहतूक",
      hi: "ट्रॉली, पिकअप और टेम्पो ढुलाई",
    },
  },
  {
    type: "mandi_ride",
    slug: "mandi-ride",
    src: "/assets/equipment/mandi-ride.webp",
    code: "MR",
    category: "resource",
    label: { en: "Mandi Ride", mr: "मंडी राइड", hi: "मंडी राइड" },
    specHint: {
      en: "Shared APMC produce transport",
      mr: "APMC बाजारासाठी एकत्र वाहतूक",
      hi: "APMC मंडी के लिए साझा वाहन",
    },
  },
  {
    type: "labour",
    slug: "labour",
    src: "/assets/equipment/labour.webp",
    code: "LB",
    category: "resource",
    label: { en: "Labour", mr: "मजुरी", hi: "मज़दूरी" },
    specHint: {
      en: "Harvest, weeding & field crew",
      mr: "कापणी, खुरपणी आणि शेतमजूर",
      hi: "कटाई, निराई और खेत श्रमिक",
    },
  },
  {
    type: "crates",
    slug: "crates",
    src: "/assets/equipment/crates.webp",
    code: "CR",
    category: "resource",
    label: { en: "Crates", mr: "क्रेट्स", hi: "क्रेट्स" },
    specHint: {
      en: "Harvest & market produce crates",
      mr: "भाजीपाला व फळांसाठी क्रेट्स",
      hi: "सब्ज़ी व फलों के लिए क्रेट्स",
    },
  },
  {
    type: "tarpaulin",
    slug: "tarpaulin",
    src: "/assets/equipment/tarpaulin.webp",
    code: "TL",
    category: "resource",
    label: { en: "Tarpaulin", mr: "ताडपत्री", hi: "तिरपाल" },
    specHint: {
      en: "Rain cover & grain drying sheets",
      mr: "पाऊस संरक्षण आणि धान्य वाळवणी",
      hi: "बारिश से बचाव व अनाज सुखाने हेतु",
    },
  },
  {
    type: "hand_tools",
    slug: "hand-tools",
    src: "/assets/equipment/hand-tools.webp",
    code: "HT",
    category: "resource",
    label: { en: "Hand Tools", mr: "हाताची अवजारे", hi: "औज़ार" },
    specHint: {
      en: "Pruning, digging & manual tools",
      mr: "छाटणी व दैनंदिन शेती अवजारे",
      hi: "छंटाई व खेती के मैनुअल औज़ार",
    },
  },
  {
    type: "implements",
    slug: "implements",
    src: "/assets/equipment/implements.webp",
    code: "IM",
    category: "resource",
    label: { en: "Implements", mr: "अवजारे", hi: "उपकरण" },
    specHint: {
      en: "Cultivator, harrow & tractor attachments",
      mr: "कल्टिव्हेटर, हॅरो व जोड अवजारे",
      hi: "कल्टीवेटर, हैरो व ट्रैक्टर अटैचमेंट",
    },
  },
  {
    type: "weighing_equipment",
    slug: "weighing-equipment",
    src: "/assets/equipment/weighing-equipment.webp",
    code: "WE",
    category: "resource",
    label: { en: "Weighing", mr: "वजन काटा", hi: "तौल काँटा" },
    specHint: {
      en: "Digital & platform farm scales",
      mr: "डिजिटल व प्लॅटफॉर्म वजन काटा",
      hi: "डिजिटल व प्लेटफ़ॉर्म तौल काँटा",
    },
  },
  {
    type: "irrigation_pipes",
    slug: "irrigation-pipes",
    src: "/assets/equipment/irrigation-pipes.webp",
    code: "IP",
    category: "resource",
    label: { en: "Pipes", mr: "सिंचन पाईप", hi: "सिंचाई पाइप" },
    specHint: {
      en: "Sprinkler, HDPE & delivery pipes",
      mr: "स्प्रिंकलर व पाणी वितरण पाईप",
      hi: "स्प्रिंकलर व सिंचाई पाइप",
    },
  },
  {
    type: "storage_bags",
    slug: "storage-bags",
    src: "/assets/equipment/storage-bags.webp",
    code: "SB",
    category: "resource",
    label: { en: "Storage Bags", mr: "पोती / पिशव्या", hi: "बोरियाँ" },
    specHint: {
      en: "Gunny, mesh & grain storage sacks",
      mr: "बारदान, जाळीदार पोती व साठवण",
      hi: "बारदाना, जालीदार बोरी व भंडारण",
    },
  },
  {
    type: "other_resource",
    slug: "other-resource",
    src: "/assets/equipment/other-resource.webp",
    code: "OT",
    category: "resource",
    label: { en: "Other", mr: "इतर", hi: "अन्य" },
    specHint: {
      en: "Other local farm resources",
      mr: "इतर शेती संसाधने",
      hi: "अन्य स्थानीय कृषि संसाधन",
    },
  },
] as const;

const MANIFEST_BY_TYPE: Record<string, EquipmentAssetEntry> = Object.fromEntries(
  EQUIPMENT_ASSET_MANIFEST.map((entry) => [entry.type, entry]),
);

/**
 * Primary 7 circular studio object tiles shown in the 4-column grid
 * alongside the 8th `See all` 3x3 grid trigger.
 */
export const PRIMARY_EQUIPMENT_TYPES: readonly EquipmentResourceKey[] = [
  "tractor",
  "rotavator",
  "harvester",
  "sprayer",
  "seed_drill",
  "transport",
  "plough",
] as const;

export function getEquipmentAsset(resourceType: string): EquipmentAssetEntry {
  const key = resourceType.trim().toLowerCase();
  return MANIFEST_BY_TYPE[key] ?? MANIFEST_BY_TYPE["other_machine"]!;
}

export function getPrimaryEquipmentAssets(): EquipmentAssetEntry[] {
  return PRIMARY_EQUIPMENT_TYPES.map((type) => getEquipmentAsset(type));
}
