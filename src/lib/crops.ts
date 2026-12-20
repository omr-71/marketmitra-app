export type Lang = "en" | "mr" | "hi";

export type DefaultCropPrice = {
  minPrice: number;
  modalPrice: number;
  maxPrice: number;
};

/**
 * Crop catalogue. `commodity` matches the commodity name used by the
 * Government of India Agmarknet dataset, so it can be sent straight to the API.
 */
export type Crop = {
  id: string;
  commodity: string;
  /** Co-active live AGMARKNET commodity names queried together so no active markets are dropped. */
  agmarknetCommodities?: string[];
  /** Legacy / alternate AGMARKNET spellings queried only if active names return zero rows. */
  agmarknetFallbacks?: string[];
  commodityAliases?: string[];
  name: Record<Lang, string>;
  unit: string;
  emoji: string;
  defaultPrice: DefaultCropPrice;
};

export const crops: Crop[] = [
  {
    id: "onion",
    commodity: "Onion",
    agmarknetCommodities: ["Onion"],
    commodityAliases: ["Onion", "Pyaj", "Kanda"],
    name: { en: "Onion", mr: "कांदा", hi: "प्याज" },
    unit: "quintal",
    emoji: "🧅",
    defaultPrice: { minPrice: 1500, modalPrice: 2400, maxPrice: 3200 },
  },
  {
    id: "tomato",
    commodity: "Tomato",
    agmarknetCommodities: ["Tomato"],
    commodityAliases: ["Tomato", "Tamatar"],
    name: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
    unit: "quintal",
    emoji: "🍅",
    defaultPrice: { minPrice: 1200, modalPrice: 1900, maxPrice: 2600 },
  },
  {
    id: "potato",
    commodity: "Potato",
    agmarknetCommodities: ["Potato"],
    commodityAliases: ["Potato", "Aloo", "Batata"],
    name: { en: "Potato", mr: "बटाटा", hi: "आलू" },
    unit: "quintal",
    emoji: "🥔",
    defaultPrice: { minPrice: 1000, modalPrice: 1450, maxPrice: 1950 },
  },
  {
    id: "wheat",
    commodity: "Wheat",
    agmarknetCommodities: ["Wheat"],
    commodityAliases: ["Wheat", "Gehun", "Gehu"],
    name: { en: "Wheat", mr: "गहू", hi: "गेहूं" },
    unit: "quintal",
    emoji: "🌾",
    defaultPrice: { minPrice: 2275, modalPrice: 2425, maxPrice: 2600 },
  },
  {
    id: "paddy",
    commodity: "Paddy(Dhan)(Common)",
    agmarknetCommodities: [
      "Paddy(Dhan)(Common)",
      "Paddy(Common)",
      "Paddy(Dhan)(Basmati)",
      "Paddy(Fine/Superfine/Grade A)",
      "Paddy(Basmati)",
      "Rice",
    ],
    agmarknetFallbacks: ["Paddy(Dhan)", "Paddy (Dhan)(Common)", "Paddy (Dhan)(Basmati)"],
    commodityAliases: [
      "Paddy(Dhan)(Common)",
      "Paddy(Common)",
      "Paddy(Fine/Superfine/Grade A)",
      "Paddy(Basmati)",
      "Paddy(Dhan)(Basmati)",
      "Paddy (Dhan)(Common)",
      "Paddy (Dhan)(Basmati)",
      "Paddy(Dhan)",
      "Paddy",
      "Dhan",
      "Paddy Dhan Common",
      "Paddy Dhan Basmati",
      "Rice",
    ],
    name: { en: "Paddy", mr: "भात", hi: "धान" },
    unit: "quintal",
    emoji: "🌾",
    defaultPrice: { minPrice: 2183, modalPrice: 2320, maxPrice: 2550 },
  },
  {
    id: "cotton",
    commodity: "Cotton",
    agmarknetCommodities: ["Cotton"],
    agmarknetFallbacks: ["Cotton(Raw)", "Cotton (Unhulled)", "Cotton (Unginned)"],
    commodityAliases: [
      "Cotton",
      "Cotton(Raw)",
      "Cotton (Raw)",
      "Kapas",
      "Cotton (Unhulled)",
      "Cotton(Unginned)",
      "Cotton (Unginned)",
    ],
    name: { en: "Cotton", mr: "कापूस", hi: "कपास" },
    unit: "quintal",
    emoji: "☁️",
    defaultPrice: { minPrice: 6900, modalPrice: 7521, maxPrice: 8100 },
  },
  {
    id: "soyabean",
    commodity: "Soyabean",
    agmarknetCommodities: ["Soyabean"],
    agmarknetFallbacks: ["Soybean"],
    commodityAliases: [
      "Soyabean",
      "Soybean",
      "Soya Bean",
      "Soya",
      "Soyabean (Yellow)",
      "Soybean (Yellow)",
    ],
    name: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
    unit: "quintal",
    emoji: "🫘",
    defaultPrice: { minPrice: 4300, modalPrice: 4892, maxPrice: 5350 },
  },
  {
    id: "maize",
    commodity: "Maize",
    agmarknetCommodities: ["Maize"],
    commodityAliases: ["Maize", "Makka", "Corn"],
    name: { en: "Maize", mr: "मका", hi: "मक्का" },
    unit: "quintal",
    emoji: "🌽",
    defaultPrice: { minPrice: 1950, modalPrice: 2225, maxPrice: 2500 },
  },
  {
    id: "bajra",
    commodity: "Bajra(Pearl Millet/Cumbu)",
    agmarknetCommodities: ["Bajra(Pearl Millet/Cumbu)"],
    agmarknetFallbacks: ["Bajra"],
    commodityAliases: ["Bajra(Pearl Millet/Cumbu)", "Bajra", "Pearl Millet", "Cumbu", "Bajri"],
    name: { en: "Bajra", mr: "बाजरी", hi: "बाजरा" },
    unit: "quintal",
    emoji: "🌾",
    defaultPrice: { minPrice: 2250, modalPrice: 2625, maxPrice: 2900 },
  },
  {
    id: "jowar",
    commodity: "Jowar(Sorghum)",
    agmarknetCommodities: ["Jowar(Sorghum)"],
    agmarknetFallbacks: ["Jowar"],
    commodityAliases: ["Jowar(Sorghum)", "Jowar", "Sorghum", "Jowari", "Jawar"],
    name: { en: "Jowar", mr: "ज्वारी", hi: "ज्वार" },
    unit: "quintal",
    emoji: "🌾",
    defaultPrice: { minPrice: 2950, modalPrice: 3371, maxPrice: 3650 },
  },
  {
    id: "tur",
    commodity: "Arhar (Tur/Red Gram)(Whole)",
    agmarknetCommodities: ["Arhar (Tur/Red Gram)(Whole)", "Red gram/Arhar/Tur(whole)"],
    agmarknetFallbacks: ["Arhar Dal(Tur Dal)", "Red Gram", "Tur(Arhar)"],
    commodityAliases: [
      "Arhar (Tur/Red Gram)(Whole)",
      "Red gram/Arhar/Tur(whole)",
      "Arhar Dal(Tur Dal)",
      "Arhar",
      "Tur",
      "Red Gram",
      "Pigeon Pea",
      "Arhar (Tur)",
      "Arhar(Tur)",
      "Tur(Arhar)",
      "Red Gram(Whole)",
    ],
    name: { en: "Tur / Arhar", mr: "तूर", hi: "अरहर/तुअर" },
    unit: "quintal",
    emoji: "🫛",
    defaultPrice: { minPrice: 6800, modalPrice: 7550, maxPrice: 8400 },
  },
  {
    id: "gram",
    commodity: "Bengal Gram(Gram)(Whole)",
    agmarknetCommodities: ["Bengal Gram(Gram)(Whole)"],
    agmarknetFallbacks: [
      "Kabuli Chana(Chickpeas-White)",
      "Gram Raw(Chholia)",
      "Bengal Gram Dal (Chana Dal)",
    ],
    commodityAliases: [
      "Bengal Gram(Gram)(Whole)",
      "Bengal Gram",
      "Gram",
      "Chickpea",
      "Chana",
      "Gram Raw(Whole)",
      "Gram Raw(Chholia)",
      "Kabuli Chana(Chickpeas-White)",
      "Kabuli Chana",
      "Bengal Gram Dal (Chana Dal)",
      "Chana (Whole)",
      "Desi Chana",
    ],
    name: { en: "Gram", mr: "हरभरा", hi: "चना" },
    unit: "quintal",
    emoji: "🫘",
    defaultPrice: { minPrice: 5150, modalPrice: 5650, maxPrice: 6150 },
  },
  {
    id: "groundnut",
    commodity: "Groundnut",
    agmarknetCommodities: [
      "Groundnut",
      "Ground Nut Seed",
      "Groundnut pods (raw)",
      "Groundnut (Split)",
    ],
    agmarknetFallbacks: ["Groundnut pods(raw)", "Groundnut(Split)"],
    commodityAliases: [
      "Groundnut",
      "Ground Nut Seed",
      "Groundnut pods (raw)",
      "Groundnut pods(raw)",
      "Groundnut (Split)",
      "Groundnut(Split)",
      "Groundnut (Whole)",
      "Peanut",
      "Ground Nut",
      "Moongfali",
    ],
    name: { en: "Groundnut", mr: "भुईमूग", hi: "मूंगफली" },
    unit: "quintal",
    emoji: "🥜",
    defaultPrice: { minPrice: 6100, modalPrice: 6783, maxPrice: 7400 },
  },
  {
    id: "sugarcane",
    commodity: "Sugarcane",
    agmarknetCommodities: ["Sugarcane"],
    agmarknetFallbacks: ["Sugar Cane"],
    commodityAliases: ["Sugarcane", "Sugar Cane", "Sugar-Cane", "Ganna"],
    name: { en: "Sugarcane", mr: "ऊस", hi: "गन्ना" },
    unit: "quintal",
    emoji: "🎍",
    defaultPrice: { minPrice: 315, modalPrice: 350, maxPrice: 385 },
  },
  {
    id: "grapes",
    commodity: "Grapes",
    agmarknetCommodities: ["Grapes"],
    agmarknetFallbacks: ["Grape"],
    commodityAliases: ["Grapes", "Grape", "Angoor"],
    name: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
    unit: "quintal",
    emoji: "🍇",
    defaultPrice: { minPrice: 4200, modalPrice: 5800, maxPrice: 7800 },
  },
  {
    id: "banana",
    commodity: "Banana",
    agmarknetCommodities: ["Banana", "Banana - Green"],
    commodityAliases: ["Banana", "Banana - Green", "Banana - Ripe", "Banana(Raw)", "Kela"],
    name: { en: "Banana", mr: "केळी", hi: "केला" },
    unit: "quintal",
    emoji: "🍌",
    defaultPrice: { minPrice: 1250, modalPrice: 1750, maxPrice: 2350 },
  },
  {
    id: "chilli",
    commodity: "Green Chilli",
    agmarknetCommodities: ["Green Chilli"],
    agmarknetFallbacks: ["Chillies", "Chilli Red", "Green Chilly", "Chillies(Green)"],
    commodityAliases: [
      "Green Chilli",
      "Green Chilly",
      "Green Chili",
      "Chilli Green",
      "Chili Green",
      "Chillies(Green)",
      "Chillies",
      "Chilli Red",
      "Dry Chillies",
      "Chilli",
    ],
    name: { en: "Green Chilli", mr: "हिरवी मिरची", hi: "हरी मिर्च" },
    unit: "quintal",
    emoji: "🌶️",
    defaultPrice: { minPrice: 2800, modalPrice: 3800, maxPrice: 5200 },
  },
  {
    id: "turmeric",
    commodity: "Turmeric",
    agmarknetCommodities: ["Turmeric", "Turmeric (raw)"],
    agmarknetFallbacks: ["Turmeric(raw)"],
    commodityAliases: [
      "Turmeric",
      "Turmeric (raw)",
      "Turmeric(raw)",
      "Turmeric (Bulb)",
      "Turmeric (Finger)",
      "Haldi",
    ],
    name: { en: "Turmeric", mr: "हळद", hi: "हल्दी" },
    unit: "quintal",
    emoji: "🟡",
    defaultPrice: { minPrice: 11500, modalPrice: 13500, maxPrice: 16000 },
  },
];

export const findCrop = (idOrCommodity: string) => {
  if (!idOrCommodity) return undefined;
  const target = idOrCommodity.trim().toLowerCase();
  return (
    crops.find((c) => c.id.toLowerCase() === target) ??
    crops.find((c) => c.commodity.toLowerCase() === target) ??
    crops.find((c) => c.commodityAliases?.some((a) => a.toLowerCase() === target)) ??
    crops.find((c) => c.name.en.toLowerCase() === target) ??
    crops.find((c) => c.name.mr === idOrCommodity.trim()) ??
    crops.find((c) => c.name.hi === idOrCommodity.trim())
  );
};

export const UNLISTED_CROP_DEFAULT_PRICE: DefaultCropPrice = {
  minPrice: 2000,
  modalPrice: 2500,
  maxPrice: 3200,
};

export function getDefaultCropPrice(idOrCommodity: string): DefaultCropPrice {
  const crop = findCrop(idOrCommodity);
  return crop?.defaultPrice ?? UNLISTED_CROP_DEFAULT_PRICE;
}

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "NCT of Delhi",
  "Odisha",
  "Pondicherry",
  "Punjab",
  "Rajasthan",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttrakhand",
  "West Bengal",
] as const;
