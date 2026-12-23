import type { EquipmentResourceKey } from "@/lib/equipment-assets";
import type { LinkCategory } from "@/lib/link-types";

export type DetectedPricingUnit = "per_hour" | "per_acre" | "per_day" | "negotiable";

export type SmartDetectionResult = {
  category: LinkCategory;
  resourceType: EquipmentResourceKey;
  isCustom: boolean;
  customLabel: string | null;
  customCode: string | null;
  confidence: "high" | "medium" | "low";
  pricingModel: DetectedPricingUnit | null;
  rate: number | null;
  specs: string[];
  terms: string[];
  matchedKeywords: string[];
};

type CustomEquipmentPattern = {
  pattern: RegExp;
  category: LinkCategory;
  resourceType: EquipmentResourceKey;
  label: string;
  code: string;
  keywords: string[];
};

/**
 * Specialized / non-standard equipment recognized locally (0ms, 0 API tokens)
 * and cleanly mapped to `other_machine` / `other_resource` with crisp custom labels.
 */
const CUSTOM_EQUIPMENT_PATTERNS: readonly CustomEquipmentPattern[] = [
  {
    pattern: /\b(drone|agri\s*drone|uav)\b|ड्रोन/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Drone Sprayer",
    code: "DS",
    keywords: ["drone", "drone sprayer", "sprayer", "ड्रोन", "फवारणी"],
  },
  {
    pattern: /\b(mini\s*jcb|mini\s*excavator|jcb|excavator|poclain|backhoe|loader)\b|जेसीबी/i,
    category: "machine",
    resourceType: "other_machine",
    label: "JCB Excavator",
    code: "JC",
    keywords: ["jcb", "excavator", "backhoe", "earthmover", "जेसीबी"],
  },
  {
    pattern: /\b(chaff\s*cutter|kadba|kutti|fodder\s*cutter)\b|कडबा\s*कुट्टी|कुट्टी/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Chaff Cutter",
    code: "CC",
    keywords: ["chaff cutter", "kadba", "kutti", "कडबा कुट्टी"],
  },
  {
    pattern:
      /\b(solar\s*(?:onion\s*)?dryer|crop\s*dryer|onion\s*dryer|grain\s*dryer)\b|सोलर\s*ड्रायर/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Solar Dryer",
    code: "DY",
    keywords: ["solar dryer", "onion dryer", "dryer", "सोलर ड्रायर"],
  },
  {
    pattern: /\b(mulcher|shredder|wood\s*chipper|stubble\s*shredder)\b|मल्चर|श्रेडर/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Mulcher",
    code: "ML",
    keywords: ["mulcher", "shredder", "मल्चर"],
  },
  {
    pattern: /\b(power\s*tiller|power\s*weeder|mini\s*tiller|weeder)\b|पॉवर\s*टिलर|वीडर/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Power Tiller",
    code: "PT",
    keywords: ["power tiller", "weeder", "tiller", "पॉवर टिलर"],
  },
  {
    pattern: /\b(brush\s*cutter|grass\s*cutter)\b|ब्रश\s*कटर/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Brush Cutter",
    code: "BC",
    keywords: ["brush cutter", "grass cutter", "ब्रश कटर"],
  },
  {
    pattern: /\b(earth\s*auger|post\s*hole\s*digger|hole\s*digger)\b|अर्थ\s*ऑगर/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Earth Auger",
    code: "EA",
    keywords: ["earth auger", "hole digger", "auger"],
  },
  {
    pattern: /\b(baler|hay\s*baler|straw\s*baler)\b|बेलर/i,
    category: "machine",
    resourceType: "other_machine",
    label: "Baler",
    code: "BL",
    keywords: ["baler", "hay baler", "बेलर"],
  },
  {
    pattern: /\b(cold\s*storage|chiller|reefer|cooling\s*chamber)\b|कोल्ड\s*स्टोरेज/i,
    category: "resource",
    resourceType: "other_resource",
    label: "Cold Storage",
    code: "CS",
    keywords: ["cold storage", "storage", "कोल्ड स्टोरेज"],
  },
];

type StandardCategoryRule = {
  category: LinkCategory;
  resourceType: EquipmentResourceKey;
  pattern: RegExp;
  keywords: string[];
};

/**
 * Fuzzy EN + Hinglish + Marathi + Hindi dictionary for all 20 Mitra Link categories.
 * Order matters: specific attachments/vehicles checked before generic tractor brands.
 */
const STANDARD_RULES: readonly StandardCategoryRule[] = [
  {
    category: "resource",
    resourceType: "mandi_ride",
    pattern:
      /\b(mandi\s*ride|market\s*ride|apmc\s*ride|share\s*tempo|share\s*pickup|pool\s*transport)\b|मंडी\s*(राइड|शेअर|वाहतूक)/i,
    keywords: ["mandi ride", "apmc", "market ride", "मंडी राइड"],
  },
  {
    category: "resource",
    resourceType: "transport",
    pattern:
      /\b(trolley|troli|trali|traly|trailer|tempo|pickup|pick\s*up|bolero|chhota\s*hathi|chota\s*hathi|tata\s*ace|truck|eicher\s*tempo|haulage|transport|bhada|bhadyane)\b|ट्रॉली|ट्राली|टेम्पो|पिकअप|छोटा\s*हाथी|वाहतूक/i,
    keywords: ["transport", "trolley", "pickup", "tempo", "ट्रॉली", "वाहतूक"],
  },
  {
    category: "machine",
    resourceType: "rotavator",
    pattern:
      /\b(rotavator|rotavater|rotavetor|rotavtr|rotary\s*tiller|rotar|shaktiman\s*rota)\b|रोटाव्हेटर|रोटावेटर/i,
    keywords: ["rotavator", "rotary tiller", "रोटाव्हेटर", "रोटावेटर"],
  },
  {
    category: "machine",
    resourceType: "harvester",
    pattern: /\b(harvester|harvestr|combine|reaper|kapni\s*yantra)\b|हार्वेस्टर|कंबाईन|कंबाइन/i,
    keywords: ["harvester", "combine", "हार्वेस्टर"],
  },
  {
    category: "machine",
    resourceType: "sprayer",
    pattern:
      /\b(sprayer|sprayers|spray\s*pump|spray|sprey|fawarni|favarni|fawara|favara|dawai|dava|boom\s*spray|htp|orchard\s*spray|blower|knapsack)\b|फवारणी|स्प्रेयर|स्प्रे|दवाई/i,
    keywords: ["sprayer", "fawarni", "dawai", "फवारणी", "स्प्रेयर"],
  },
  {
    category: "machine",
    resourceType: "seed_drill",
    pattern:
      /\b(seed\s*drill|seedrill|perni|buwai|sowing\s*machine|planter)\b|पेरणी|सीड\s*ड्रिल|बुवाई/i,
    keywords: ["seed drill", "perni", "sowing", "पेरणी"],
  },
  {
    category: "machine",
    resourceType: "thresher",
    pattern: /\b(thresher|threshar|malani|malni|hadamba|tokri)\b|मळणी|थ्रेशर|हडंबा/i,
    keywords: ["thresher", "malani", "मळणी", "थ्रेशर"],
  },
  {
    category: "machine",
    resourceType: "plough",
    pattern:
      /\b(plough|plow|nangar|nangarni|cultivator|cultivater|harrow|panji|mb\s*plough|reversible\s*plough|subsoiler)\b|नांगर|नांगरणी|कल्टिव्हेटर|कल्टीवेटर|हल/i,
    keywords: ["plough", "cultivator", "nangar", "नांगर", "हल"],
  },
  {
    category: "machine",
    resourceType: "water_pump",
    pattern:
      /\b(water\s*pump|submersible|monoblock|motor\s*pump|paani\s*pump|pani\s*pump|dewatering|diesel\s*engine\s*pump|pump\s*set|pumps?|motor)\b|पाण्याचा\s*पंप|पानी\s*का\s*पंप|मोटर\s*पंप|पंप/i,
    keywords: ["water pump", "motor pump", "pump", "पाण्याचा पंप"],
  },
  {
    category: "resource",
    resourceType: "labour",
    pattern:
      /\b(labour|labor|majur|majdoor|majuri|kamgar|worker|workers|toli|crew|helper|helpers|harvest\s*team|sowing\s*team|weeding\s*team)\b|मजूर|मजुरी|मजदूर|कामगार|टोळी/i,
    keywords: ["labour", "majur", "kamgar", "workers", "मजूर", "कामगार"],
  },
  {
    category: "resource",
    resourceType: "crates",
    pattern: /\b(crates?|krets?|plastic\s*crate|tomato\s*crate|fruit\s*crate)\b|क्रेट|क्रेट्स/i,
    keywords: ["crates", "क्रेट्स"],
  },
  {
    category: "resource",
    resourceType: "tarpaulin",
    pattern:
      /\b(tarpaulin|tarp|tadpatri|tadpatari|tirpal|talpatri|plastic\s*sheet)\b|ताडपत्री|तिरपाल/i,
    keywords: ["tarpaulin", "tadpatri", "tirpal", "ताडपत्री", "तिरपाल"],
  },
  {
    category: "resource",
    resourceType: "irrigation_pipes",
    pattern:
      /\b(irrigation\s*pipe|drip\s*pipe|sprinkler\s*pipe|hdpe\s*pipe|delivery\s*pipe|thibak|lapeta\s*pipe|pipes?)\b|सिंचन\s*पाईप|ठिबक|पाईप|पाइप/i,
    keywords: ["irrigation pipes", "drip", "pipe", "पाईप", "ठिबक"],
  },
  {
    category: "resource",
    resourceType: "weighing_equipment",
    pattern:
      /\b(weighing|weigh\s*scale|digital\s*scale|kanta|kata|taraju)\b|वजन\s*काटा|तौल\s*काँटा|काटा/i,
    keywords: ["weighing equipment", "scale", "kanta", "वजन काटा"],
  },
  {
    category: "resource",
    resourceType: "storage_bags",
    pattern:
      /\b(storage\s*bags?|gunny|bardan|bardana|sacks?|bori|boriya|pishvi|jute\s*bag|onion\s*bag)\b|बारदान|पोती|बोरी|पिशव्या/i,
    keywords: ["storage bags", "bardan", "gunny", "पोती", "बोरियाँ"],
  },
  {
    category: "resource",
    resourceType: "hand_tools",
    pattern:
      /\b(hand\s*tools?|sickle|spade|shovel|pruner|khurpe|vila|kudal|phauda|phawda)\b|खुरपे|विळा|कुदळ|हाताची\s*अवजारे/i,
    keywords: ["hand tools", "खुरपे", "औज़ार"],
  },
  {
    category: "resource",
    resourceType: "implements",
    pattern:
      /\b(implements?|laser\s*leveler|laser\s*leveller|leveller|leveler|ridger|bund\s*maker|blade)\b|शेतीची\s*साधने|अवजारे/i,
    keywords: ["implements", "leveller", "अवजारे"],
  },
  {
    category: "machine",
    resourceType: "tractor",
    pattern:
      /\b(tractor|traktor|tractr|tracter|mahindra|swaraj|sonalika|john\s*deere|kubota|massey|ferguson|eicher|new\s*holland|farmtrac|powertrac|arjun|yuvo|sarpanch)\b|ट्रॅक्टर|ट्रैक्टर|महिंद्रा|स्वराज|सोनलिका|सोनालिका|आयशर/i,
    keywords: ["tractor", "traktor", "ट्रॅक्टर", "ट्रैक्टर"],
  },
];

const BRAND_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\bmahindra\b|महिंद्रा/i, label: "Mahindra" },
  { pattern: /\bsonalika\b|सोनलिका|सोनालिका/i, label: "Sonalika" },
  { pattern: /\bswaraj\b|स्वराज/i, label: "Swaraj" },
  { pattern: /\bjohn\s*deere\b|जॉन\s*डीअर/i, label: "John Deere" },
  { pattern: /\bkubota\b|कुबोटा/i, label: "Kubota" },
  { pattern: /\bmassey(?:\s*ferguson)?\b/i, label: "Massey" },
  { pattern: /\beicher\b|आयशर/i, label: "Eicher" },
  { pattern: /\bnew\s*holland\b/i, label: "New Holland" },
  { pattern: /\bfarmtrac\b/i, label: "Farmtrac" },
  { pattern: /\bpowertrac\b/i, label: "Powertrac" },
  { pattern: /\bshaktiman\b/i, label: "Shaktiman" },
];

const CROP_HINTS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\b(onion|kanda|kande|pyaz)\b|कांदा|प्याज/i, label: "Onion" },
  { pattern: /\b(tomato|tamatar)\b|टोमॅटो|टमाटर/i, label: "Tomato" },
  { pattern: /\b(soybean|soya)\b|सोयाबीन/i, label: "Soybean" },
  { pattern: /\b(cotton|kapus|kapas)\b|कापूस|कपास/i, label: "Cotton" },
  { pattern: /\b(sugarcane|ganna|oos)\b|ऊस|गन्ना/i, label: "Sugarcane" },
  { pattern: /\b(grapes?|draksh)\b|द्राक्ष|अंगूर/i, label: "Grapes" },
  { pattern: /\b(pomegranate|dalimb|anar)\b|डाळिंब|अनार/i, label: "Pomegranate" },
  { pattern: /\b(wheat|gahu|gehu)\b|गहू|गेहूँ/i, label: "Wheat" },
];

function extractRateAndUnit(text: string): {
  rate: number | null;
  pricingModel: DetectedPricingUnit | null;
} {
  const normalized = text.replace(/,/g, "");

  // Check explicit rate + unit pairs like ₹850/hr, 1200 per acre, rs 2500 day, 800/तास
  const unitRegex =
    /(?:₹|rs\.?|inr)?\s*(\d{2,6})\s*(?:\/|\s*per\s*|\s*प्रति\s*|\s+)(hr|hrs|hour|hours|taas|tas|ghanta|तास|घंटा|acre|acres|ekar|एकर|एकड़|day|days|divas|diwas|din|दिवस|दिन)\b/i;
  const m = unitRegex.exec(normalized);
  if (m?.[1] && m[2]) {
    const val = Number(m[1]);
    const u = m[2].toLowerCase();
    const rate = Number.isFinite(val) && val >= 20 && val <= 500_000 ? val : null;
    if (/^(hr|hrs|hour|hours|taas|tas|ghanta|तास|घंटा)$/.test(u)) {
      return { rate, pricingModel: "per_hour" };
    }
    if (/^(acre|acres|ekar|एकर|एकड़)$/.test(u)) {
      return { rate, pricingModel: "per_acre" };
    }
    if (/^(day|days|divas|diwas|din|दिवस|दिन)$/.test(u)) {
      return { rate, pricingModel: "per_day" };
    }
  }

  // Standalone ₹ / Rs price without unit
  const standaloneRate = /(?:₹|rs\.?)\s*(\d{2,6})\b/i.exec(normalized);
  let rate: number | null = null;
  if (standaloneRate?.[1]) {
    const val = Number(standaloneRate[1]);
    if (Number.isFinite(val) && val >= 20 && val <= 500_000) rate = val;
  }

  // Standalone unit hint without price
  if (/\b(negotiable|bolni|baatchit)\b|बोलणी|बातचीत/i.test(normalized)) {
    return { rate: null, pricingModel: "negotiable" };
  }
  if (/\b(per\s*hour|hourly|\/hr|\/hour)\b|प्रति\s*तास|प्रति\s*घंटा/i.test(normalized)) {
    return { rate, pricingModel: "per_hour" };
  }
  if (/\b(per\s*acre|\/acre)\b|प्रति\s*एकर|प्रति\s*एकड़/i.test(normalized)) {
    return { rate, pricingModel: "per_acre" };
  }
  if (/\b(per\s*day|daily|\/day)\b|प्रति\s*दिवस|प्रति\s*दिन/i.test(normalized)) {
    return { rate, pricingModel: "per_day" };
  }

  return { rate, pricingModel: null };
}

function extractSpecsAndTerms(text: string): { specs: string[]; terms: string[] } {
  const specs: string[] = [];
  const terms: string[] = [];
  const pushUnique = (arr: string[], item: string) => {
    const clean = item.trim();
    if (!clean) return;
    if (!arr.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      arr.push(clean);
    }
  };

  // Horsepower (e.g. 45HP, 50 hp)
  const hp = /\b(\d{2,3})\s*hp\b/i.exec(text);
  if (hp?.[1]) pushUnique(specs, `${hp[1]} HP`);

  // Model number like 575 DI, 744 FE, 855, 5050D
  const model = /\b(\d{3,4}\s*(?:DI|FE|XT|XP|WD|D))\b/i.exec(text);
  if (model?.[1]) pushUnique(specs, model[1].replace(/\s+/g, " ").toUpperCase());

  // 4WD / 2WD
  const drive = /\b([24]wd)\b/i.exec(text);
  if (drive?.[1]) pushUnique(specs, drive[1].toUpperCase());

  // Tank / capacity in litres (e.g. 10L, 16 litre, 500L)
  const litre = /\b(\d{1,4})\s*(?:l|ltr|litre|liter|litres|liters)\b/i.exec(text);
  if (litre?.[1]) pushUnique(specs, `${litre[1]}L`);

  // Length / width in feet (e.g. 6 ft, 200ft, 7 feet)
  const feet = /\b(\d{1,4})\s*(?:ft|feet|foot)\b/i.exec(text);
  if (feet?.[1]) pushUnique(specs, `${feet[1]} ft`);

  // Team / worker count (e.g. 6 onion sowing labour, 5 workers)
  const workers =
    /\b(\d{1,2})\s*(?:[a-z]+\s+){0,2}(?:workers?|labour|labor|majur|majdoor|kamgar|helpers?|मजूर|कामगार)/i.exec(
      text,
    );
  if (workers?.[1]) pushUnique(specs, `${workers[1]} Workers`);

  // Brand hint
  for (const b of BRAND_PATTERNS) {
    if (b.pattern.test(text)) {
      pushUnique(specs, b.label);
      break;
    }
  }

  // Crop context hint
  for (const c of CROP_HINTS) {
    if (c.pattern.test(text)) {
      pushUnique(specs, c.label);
      break;
    }
  }

  // Terms extraction
  if (/\b(diesel\s*extra|fuel\s*extra|without\s*diesel)\b|डिझेल\s*वेगळे|डीजल\s*अलग/i.test(text)) {
    pushUnique(terms, "Diesel Extra");
  } else if (/\b(diesel\s*included|fuel\s*included|with\s*diesel)\b|डिझेलसह/i.test(text)) {
    pushUnique(terms, "Fuel Included");
  }

  if (/\b(with\s*driver|driver\s*included|with\s*operator)\b|ड्रायव्हरसह/i.test(text)) {
    pushUnique(terms, "With Driver");
  }
  if (/\b(home\s*delivery|farm\s*delivery|doorstep|delivery)\b/i.test(text)) {
    pushUnique(terms, "Farm Delivery");
  }
  if (/\bwith\s*rotavator\b/i.test(text)) {
    pushUnique(terms, "With Rotavator");
  }
  if (/\b(with\s*trolley|with\s*troli)\b|ट्रॉलीसह/i.test(text)) {
    pushUnique(terms, "With Trolley");
  }

  return { specs: specs.slice(0, 4), terms: terms.slice(0, 3) };
}

function makeMonogramCode(label: string): string {
  const words = label
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
  }
  const single = words[0] ?? "EQ";
  return single.slice(0, 2).toUpperCase();
}

/**
 * Cleanly capitalizes user-entered equipment titles (e.g. "sprayer" -> "Sprayer",
 * "sprayer pump" -> "Sprayer Pump") while preserving acronyms/specs ("45HP", "DI", "10L")
 * and non-Latin scripts (Marathi/Hindi).
 */
export function capitalizeEquipmentTitle(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  // If entire input is lowercase ASCII (e.g. "sprayer", "tractor trolley"), title-case words
  if (/^[a-z0-9\s/-]+$/.test(trimmed)) {
    return trimmed
      .split(" ")
      .map((word) => {
        if (!word) return "";
        if (/^\d+(hp|ft|l|wd)$/i.test(word)) return word.toUpperCase();
        if (["for", "with", "and", "to", "in", "on", "of", "per"].includes(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(" ")
      .replace(/^[a-z]/, (c) => c.toUpperCase());
  }
  // Otherwise ensure first character is capitalized
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Tier 1 — Instant 0ms offline local detector (EN + Hinglish + Marathi + Hindi).
 * Never blocks typing, uses 0 API tokens, works offline.
 */
export function detectEquipmentLocally(rawInput: string): SmartDetectionResult {
  const text = rawInput.replace(/\s+/g, " ").trim();
  if (!text) {
    return {
      category: "machine",
      resourceType: "tractor",
      isCustom: false,
      customLabel: null,
      customCode: null,
      confidence: "low",
      pricingModel: null,
      rate: null,
      specs: [],
      terms: [],
      matchedKeywords: [],
    };
  }

  const { rate, pricingModel } = extractRateAndUnit(text);
  const { specs, terms } = extractSpecsAndTerms(text);

  // 1. Check genuinely custom / specialized equipment FIRST (e.g. Drone sprayer, Mini JCB, Chaff cutter)
  for (const custom of CUSTOM_EQUIPMENT_PATTERNS) {
    if (custom.pattern.test(text)) {
      let label = custom.label;
      if (custom.code === "JC" && /\bmini\b/i.test(text)) {
        label = "Mini Excavator";
      } else if (custom.code === "DY" && /\bonion\b|कांदा|प्याज/i.test(text)) {
        label = "Solar Onion Dryer";
      }
      return {
        category: custom.category,
        resourceType: custom.resourceType,
        isCustom: true,
        customLabel: label,
        customCode: custom.code,
        confidence: "high",
        pricingModel,
        rate,
        specs,
        terms,
        matchedKeywords: [...custom.keywords, label.toLowerCase()],
      };
    }
  }

  // 2. Special handling: "Mahindra 575 DI 45HP with rotavator" -> primary item is Tractor, attachment is Rotavator
  const hasTractorBrandOrWord =
    /\b(tractor|traktor|tractr|mahindra|swaraj|sonalika|john\s*deere|kubota|massey|eicher|new\s*holland|farmtrac|powertrac)\b|ट्रॅक्टर|ट्रैक्टर|महिंद्रा|स्वराज|सोनलिका|सोनालिका/i.test(
      text,
    );
  const hasTrolley = /\b(trolley|troli|trali|traly|trailer)\b|ट्रॉली|ट्राली/i.test(text);
  const hasWithAttachment = /\bwith\s+(rotavator|plough|cultivator|seed\s*drill|trolley)\b/i.test(
    text,
  );

  // Sonalika/Tractor + Trolley without "with trolley" -> Transport / Tractor Trolley
  if (hasTrolley && !hasWithAttachment) {
    const brandSpec = specs.find((s) => BRAND_PATTERNS.some((b) => b.label === s));
    const trolleySpecs = specs.includes("Trolley") ? specs : [...specs, "Trolley"].slice(0, 4);
    return {
      category: "resource",
      resourceType: "transport",
      isCustom: false,
      customLabel: brandSpec ? `${brandSpec} Trolley` : "Tractor Trolley",
      customCode: null,
      confidence: "high",
      pricingModel,
      rate,
      specs: trolleySpecs,
      terms,
      matchedKeywords: ["transport", "trolley", "tractor trolley", "ट्रॉली", "वाहतूक"],
    };
  }

  // Tractor with attachment (e.g. "Mahindra 575 DI 45HP with rotavator") -> Tractor!
  if (hasTractorBrandOrWord && hasWithAttachment) {
    return {
      category: "machine",
      resourceType: "tractor",
      isCustom: false,
      customLabel: null,
      customCode: null,
      confidence: "high",
      pricingModel,
      rate,
      specs,
      terms,
      matchedKeywords: ["tractor", "traktor", "ट्रॅक्टर", "ट्रैक्टर"],
    };
  }

  // 3. Standard 20-category fuzzy dictionary
  for (const rule of STANDARD_RULES) {
    if (rule.pattern.test(text)) {
      return {
        category: rule.category,
        resourceType: rule.resourceType,
        isCustom: false,
        customLabel: null,
        customCode: null,
        confidence: "high",
        pricingModel,
        rate,
        specs,
        terms,
        matchedKeywords: rule.keywords,
      };
    }
  }

  // 4. Unrecognized custom item -> clean fallback (`low` confidence so Tier 2 can quietly refine if >= 6 chars)
  const cleanCustomLabel = text
    .replace(/(?:₹|rs\.?)\s*[\d,]+(?:\s*\/\s*[^\s,]+)?/gi, "")
    .replace(/\b(per\s*hour|per\s*acre|per\s*day|diesel\s*extra|with\s*driver)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 38);

  return {
    category: "machine",
    resourceType: "other_machine",
    isCustom: true,
    customLabel: cleanCustomLabel || null,
    customCode: cleanCustomLabel ? makeMonogramCode(cleanCustomLabel) : "MC",
    confidence: "low",
    pricingModel,
    rate,
    specs,
    terms,
    matchedKeywords: cleanCustomLabel
      ? cleanCustomLabel
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 2)
          .slice(0, 6)
      : [],
  };
}

/**
 * Re-usable smart typo + Hinglish/Marathi matcher for the top Mitra Link search pill.
 */
export function matchesSmartEquipmentQuery(
  rawQuery: string,
  item: {
    resource_type: string;
    name: string;
    description?: string | null;
    service_area?: string | null;
    district?: string | null;
    localizedTypeLabel?: string;
  },
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const haystack = [
    item.name,
    item.resource_type,
    item.localizedTypeLabel,
    item.description,
    item.service_area,
    item.district,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (haystack.includes(q)) return true;

  // Run fuzzy local detector on the search query (e.g. "traktor" -> tractor, "tadpatri" -> tarpaulin, "dawai" -> sprayer)
  const detected = detectEquipmentLocally(q);
  if (detected.confidence === "high") {
    if (!detected.isCustom && item.resource_type === detected.resourceType) {
      return true;
    }
    if (detected.customLabel && haystack.includes(detected.customLabel.toLowerCase())) {
      return true;
    }
    if (detected.matchedKeywords.some((kw) => kw.length >= 3 && haystack.includes(kw))) {
      return true;
    }
  }

  // Multi-word token fallback
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length > 1 && tokens.every((t) => haystack.includes(t))) {
    return true;
  }

  return false;
}

/* --------------------- Tier 2 silent client cache + fetch ----------------- */

const remoteDetectCache = new Map<string, SmartDetectionResult>();

export async function fetchSilentRemoteDetect(
  rawInput: string,
  signal: AbortSignal,
  accessToken?: string | null,
): Promise<SmartDetectionResult | null> {
  const key = rawInput.trim().toLowerCase();
  if (key.length < 6) return null;

  const cached = remoteDetectCache.get(key);
  if (cached) return cached;

  try {
    const res = await fetch("/api/link-detect", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ text: rawInput.trim().slice(0, 200) }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      result?: {
        category?: LinkCategory;
        resourceType?: EquipmentResourceKey;
        customLabel?: string | null;
        unit?: DetectedPricingUnit | null;
        rate?: number | null;
        specs?: string[];
        tags?: string[];
      };
    };
    if (!data?.ok || !data.result) return null;

    const r = data.result;
    const resourceType = r.resourceType;
    if (!resourceType) return null;
    const isCustom = resourceType === "other_machine" || resourceType === "other_resource";
    const customLabel = r.customLabel?.trim() || null;

    const merged: SmartDetectionResult = {
      category: r.category === "resource" ? "resource" : "machine",
      resourceType,
      isCustom,
      customLabel,
      customCode: customLabel ? makeMonogramCode(customLabel) : null,
      confidence: "high",
      pricingModel: r.unit ?? null,
      rate: typeof r.rate === "number" && Number.isFinite(r.rate) ? r.rate : null,
      specs: Array.isArray(r.specs) ? r.specs.slice(0, 4) : [],
      terms: Array.isArray(r.tags) ? r.tags.slice(0, 3) : [],
      matchedKeywords: customLabel ? [customLabel.toLowerCase()] : [resourceType],
    };

    if (remoteDetectCache.size > 60) {
      const oldest = remoteDetectCache.keys().next().value;
      if (oldest !== undefined) remoteDetectCache.delete(oldest);
    }
    remoteDetectCache.set(key, merged);
    return merged;
  } catch {
    // Always fail silently so typing is never blocked or slowed
    return null;
  }
}
