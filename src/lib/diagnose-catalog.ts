import type { Lang } from "./crops";
import { localizeCropLabel, localizeModeTag } from "./diagnose-i18n.ts";
import type {
  DiagnosisIssueType,
  StructuredDiagnosisPlan,
  StructuredSprayProduct,
} from "./diagnose-plan";

export type ApplicationType = "foliar_spray" | "soil_drench" | "cultural_only";

export type PlantPartVisible =
  "leaf_blade" | "leaf_tip" | "bulb_neck" | "fruit" | "stem" | "roots" | "whole_plant" | "unclear";

export type CanonicalIssueEntry = {
  id: string;
  cropId: string;
  cropLabel: Record<Lang, string>;
  issueName: Record<Lang, string>;
  issueType: DiagnosisIssueType;
  applicationType: ApplicationType;
  summaryDefault: Record<Lang, string>;
  whyThisHappened: Record<Lang, string>;
  nonSprayFix: Record<Lang, string[]>;
  chemicalProducts: StructuredSprayProduct[];
  organicProducts: StructuredSprayProduct[];
  companionNote: Record<Lang, string> | null;
  pestCheckNote: Record<Lang, string> | null;
  mixAndSpraySteps: Record<Lang, string[]>;
  safetyNote: Record<Lang, string>;
  requiresRootOrNeckVisible?: boolean;
};

const SAFETY_DEFAULT: Record<Lang, string> = {
  en: "Wear gloves & mask · Check pack label before mixing.",
  mr: "हातमोजे व मास्क वापरा · मिसळण्यापूर्वी पॅक लेबल तपासा.",
  hi: "दस्ताने और मास्क पहनें · मिलाने से पहले पैक लेबल जाँचें।",
};

const FOLIAR_ONION_STEPS: Record<Lang, string[]> = {
  en: [
    "Half-fill sprayer pump with clean water.",
    "Mix measured dose well, then fill remaining water.",
    "Cover leaf blades evenly using a fine mist nozzle.",
  ],
  mr: [
    "फवारणी पंप अर्धा स्वच्छ पाण्याने भरा.",
    "मोजलेली मात्रा नीट मिसळून उरलेले पाणी भरा.",
    "बारीक नोझलने पातींवर समप्रमाणात फवारणी करा.",
  ],
  hi: [
    "स्प्रे पंप में आधा साफ़ पानी भरें।",
    "मापी गई मात्रा अच्छी तरह घोलकर बाकी पानी भरें।",
    "बारीक नोज़ल से पत्तियों पर एकसमान छिड़काव करें।",
  ],
};

const FOLIAR_BROADLEAF_STEPS: Record<Lang, string[]> = {
  en: [
    "Half-fill sprayer pump with clean water.",
    "Mix measured dose well, then fill remaining water.",
    "Spray leaf surfaces evenly with a fine mist nozzle.",
  ],
  mr: [
    "फवारणी पंप अर्धा स्वच्छ पाण्याने भरा.",
    "मोजलेली मात्रा नीट मिसळून उरलेले पाणी भरा.",
    "बारीक नोझलने पानांवर समप्रमाणात फवारणी करा.",
  ],
  hi: [
    "स्प्रे पंप में आधा साफ़ पानी भरें।",
    "मापी गई मात्रा अच्छी तरह घोलकर बाकी पानी भरें।",
    "बारीक नोज़ल से पत्तियों पर एकसमान छिड़काव करें।",
  ],
};

const SOIL_DRENCH_STEPS: Record<Lang, string[]> = {
  en: [
    "Ensure soil around the root zone is lightly moist.",
    "Dissolve measured dose completely in clean water.",
    "Pour gently around the root and bulb neck zone.",
  ],
  mr: [
    "मुळांजवळील माती हलकी ओलसर असल्याची खात्री करा.",
    "मोजलेली मात्रा स्वच्छ पाण्यात पूर्णपणे विरघळवा.",
    "मुळ आणि कांद्याच्या मानेजवळ हळुवार आळवणी करा.",
  ],
  hi: [
    "जड़ क्षेत्र की मिट्टी हल्की नम रखें।",
    "मापी गई मात्रा साफ़ पानी में अच्छी तरह घोलें।",
    "जड़ और कंद की गर्दन के पास धीरे-धीरे ड्रेन्च करें।",
  ],
};

const WAXY_STICKER_NOTE: Record<Lang, string> = {
  en: "Sticker / Spreader (0.5 ml/L)",
  mr: "स्टिकर / स्प्रेडर (0.5 ml/L)",
  hi: "स्टिकर / स्प्रेडर (0.5 ml/L)",
};

const ONION_THRIPS_CHECK: Record<Lang, string> = {
  en: "Also check for thrips (silvery streaks) — thrips wounds let fungal blight enter.",
  mr: "थ्रिप्सचीही (चंदेरी रेषा) तपासणी करा — थ्रिप्सच्या जखमांमधून करपा वाढतो.",
  hi: "थ्रिप्स (चांदी जैसी धारियाँ) की भी जाँच करें — थ्रिप्स के घाव से झुलसा फैलता है।",
};

// Verified Indian CIB&RC-style standard products — brandExamples verified from manufacturer labels.
const P_AMISTAR_TOP: StructuredSprayProduct = {
  rank: "primary",
  name: "Amistar Top",
  activeIngredient: "Azoxystrobin 18.2% + Difenoconazole 11.4%",
  formulation: "SC",
  modeTag: "Systemic",
  brandExamples: ["Amistar Top"],
  doseValuePerLiter: 1,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 2,
  phiDays: 21,
  rainfastHours: 4,
  targetNote: "Dual-action control for active leaf spots and blights.",
};

const P_CUSTODIA: StructuredSprayProduct = {
  rank: "backup",
  name: "Custodia",
  activeIngredient: "Azoxystrobin 11% + Tebuconazole 18.3%",
  formulation: "SC",
  modeTag: "Systemic",
  brandExamples: ["Custodia"],
  doseValuePerLiter: 1.5,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 2,
  phiDays: 21,
  rainfastHours: 4,
  targetNote: "Stops spreading fungal blight across leaves.",
};

const P_MANCOZEB: StructuredSprayProduct = {
  rank: "backup",
  name: "Indofil M-45",
  activeIngredient: "Mancozeb",
  formulation: "75% WP",
  modeTag: "Contact",
  brandExamples: ["Indofil M-45"],
  doseValuePerLiter: 2.5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 7,
  maxSprays: 3,
  phiDays: 7,
  rainfastHours: 4,
  targetNote: "Affordable protective barrier against fungal spores.",
};

const P_KAVACH: StructuredSprayProduct = {
  rank: "backup",
  name: "Kavach",
  activeIngredient: "Chlorothalonil",
  formulation: "75% WP",
  modeTag: "Contact",
  brandExamples: ["Kavach"],
  doseValuePerLiter: 2,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 7,
  maxSprays: 3,
  phiDays: 14,
  rainfastHours: 4,
  targetNote: "Protective contact spray for leaf blight and mildew.",
};

const P_RIDOMIL_GOLD: StructuredSprayProduct = {
  rank: "primary",
  name: "Ridomil Gold",
  activeIngredient: "Metalaxyl-M 4% + Mancozeb 64%",
  formulation: "WP",
  modeTag: "Systemic + Contact",
  brandExamples: ["Ridomil Gold"],
  doseValuePerLiter: 2.5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 2,
  phiDays: 15,
  rainfastHours: 4,
  targetNote: "Targeted control for downy mildew and late blight.",
};

const P_BLITOX: StructuredSprayProduct = {
  rank: "primary",
  name: "Blitox-50",
  activeIngredient: "Copper Oxychloride",
  formulation: "50% WP",
  modeTag: "Contact",
  brandExamples: ["Blitox-50"],
  doseValuePerLiter: 2.5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 3,
  phiDays: 7,
  rainfastHours: 4,
  targetNote: "Protects against bacterial spots and rots.",
};

const P_BAVISTIN_DRENCH: StructuredSprayProduct = {
  rank: "primary",
  name: "Bavistin",
  activeIngredient: "Carbendazim",
  formulation: "50% WP",
  modeTag: "Drench",
  brandExamples: ["Bavistin"],
  doseValuePerLiter: 1,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 15,
  maxSprays: 2,
  phiDays: 15,
  rainfastHours: null,
  targetNote: "Soil drench protecting root and bulb neck zone.",
};

const P_SAAF_DRENCH: StructuredSprayProduct = {
  rank: "backup",
  name: "Saaf",
  activeIngredient: "Carbendazim 12% + Mancozeb 63%",
  formulation: "WP",
  modeTag: "Drench",
  brandExamples: ["Saaf"],
  doseValuePerLiter: 2,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 15,
  maxSprays: 2,
  phiDays: 15,
  rainfastHours: null,
  targetNote: "Dual-action collar and root rot drench.",
};

const P_TILT: StructuredSprayProduct = {
  rank: "primary",
  name: "Tilt",
  activeIngredient: "Propiconazole",
  formulation: "25% EC",
  modeTag: "Systemic",
  brandExamples: ["Tilt"],
  doseValuePerLiter: 1,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 12,
  maxSprays: 2,
  phiDays: 21,
  rainfastHours: 4,
  targetNote: "Systemic control for cereal rusts and sheath blight.",
};

const P_SCORE: StructuredSprayProduct = {
  rank: "primary",
  name: "Score",
  activeIngredient: "Difenoconazole",
  formulation: "25% EC",
  modeTag: "Systemic",
  brandExamples: ["Score"],
  doseValuePerLiter: 0.5,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 2,
  phiDays: 14,
  rainfastHours: 4,
  targetNote: "Curative systemic spray for anthracnose and leaf spots.",
};

const P_FOLICUR: StructuredSprayProduct = {
  rank: "backup",
  name: "Folicur",
  activeIngredient: "Tebuconazole",
  formulation: "25.9% EC",
  modeTag: "Systemic",
  brandExamples: ["Folicur"],
  doseValuePerLiter: 1,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 12,
  maxSprays: 2,
  phiDays: 21,
  rainfastHours: 4,
  targetNote: "Systemic protection against rust and powdery mildew.",
};

const P_CONFIDOR: StructuredSprayProduct = {
  rank: "primary",
  name: "Confidor",
  activeIngredient: "Imidacloprid",
  formulation: "17.8% SL",
  modeTag: "Systemic",
  brandExamples: ["Confidor"],
  doseValuePerLiter: 0.5,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 2,
  phiDays: 21,
  rainfastHours: 4,
  targetNote: "Controls sucking pests like thrips, aphids, and whitefly.",
};

const P_CORAGEN: StructuredSprayProduct = {
  rank: "primary",
  name: "Coragen",
  activeIngredient: "Chlorantraniliprole",
  formulation: "18.5% SC",
  modeTag: "Systemic",
  brandExamples: ["Coragen"],
  doseValuePerLiter: 0.3,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 12,
  maxSprays: 2,
  phiDays: 14,
  rainfastHours: 4,
  targetNote: "Effective against caterpillars, bollworms, and armyworm.",
};

const BIO_TRICHODERMA: StructuredSprayProduct = {
  rank: "primary",
  name: "Trichoderma viride",
  activeIngredient: "Trichoderma viride",
  formulation: "1.0% WP",
  modeTag: "Bio-fungicide",
  brandExamples: [],
  doseValuePerLiter: 5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 15,
  maxSprays: 3,
  phiDays: 0,
  rainfastHours: null,
  targetNote: "Beneficial fungus suppressing soil-borne root and bulb rots.",
};

const BIO_PSEUDOMONAS: StructuredSprayProduct = {
  rank: "backup",
  name: "Pseudomonas fluorescens",
  activeIngredient: "Pseudomonas fluorescens",
  formulation: "1.0% WP",
  modeTag: "Bio-fungicide",
  brandExamples: [],
  doseValuePerLiter: 5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 14,
  maxSprays: 3,
  phiDays: 0,
  rainfastHours: 6,
  targetNote: "Beneficial bacteria protecting roots and foliage naturally.",
};

const BIO_NEEM_OIL: StructuredSprayProduct = {
  rank: "primary",
  name: "Neem Oil (Azadirachtin)",
  activeIngredient: "Azadirachtin",
  formulation: "1500 ppm",
  modeTag: "Botanical",
  brandExamples: ["Neemark"],
  doseValuePerLiter: 3,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 7,
  maxSprays: 3,
  phiDays: 0,
  rainfastHours: 6,
  targetNote: "Organic repellent for sucking pests and mild fungal pressure.",
};

const BIO_BEAUVERIA: StructuredSprayProduct = {
  rank: "backup",
  name: "Beauveria bassiana",
  activeIngredient: "Beauveria bassiana",
  formulation: "1.15% WP",
  modeTag: "Bio-insecticide",
  brandExamples: [],
  doseValuePerLiter: 5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 3,
  phiDays: 0,
  rainfastHours: 6,
  targetNote: "Biological control against thrips, mites, and larvae.",
};

const BIO_BACILLUS: StructuredSprayProduct = {
  rank: "backup",
  name: "Bacillus subtilis",
  activeIngredient: "Bacillus subtilis",
  formulation: "1.5% WP",
  modeTag: "Bio-fungicide",
  brandExamples: [],
  doseValuePerLiter: 5,
  doseUnit: "g",
  doseNote: null,
  sprayIntervalDays: 10,
  maxSprays: 3,
  phiDays: 0,
  rainfastHours: 6,
  targetNote: "Bio-protectant limiting foliar fungal and bacterial spots.",
};

export const DIAGNOSE_CATALOG: Readonly<Record<string, CanonicalIssueEntry>> = {
  onion_purple_blotch: {
    id: "onion_purple_blotch",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issueName: { en: "Purple Blotch", mr: "जांभळा करपा", hi: "बैंगनी धब्बा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Fungal leaf spots that spread fast in humid dew.",
      mr: "दमट हवेत वेगाने वाढणारे बुरशीचे डाग.",
      hi: "नम हवा में तेज़ी से फैलने वाले फफूंद धब्बे।",
    },
    whyThisHappened: {
      en: "Humid nights, morning dew, and thrips feeding wounds.",
      mr: "दमट रात्री, सकाळचे दव आणि थ्रिप्सच्या जखमांमुळे.",
      hi: "उमस भरी रात, सुबह की ओस और थ्रिप्स के घाव।",
    },
    nonSprayFix: {
      en: [
        "Avoid overhead irrigation late in the evening.",
        "Improve drainage so soil stays airy between rows.",
        "Remove heavily blighted dried leaf tips early.",
      ],
      mr: [
        "संध्याकाळी पानांवर पाणी पडेल अशी सिंचन टाळा.",
        "सरींमध्ये निचरा सुधारून हवा खेळती ठेवा.",
        "खूप करपलेली वाळलेली पाती लवकर काढा.",
      ],
      hi: [
        "शाम को पत्तियों पर ऊपर से पानी देना बंद करें।",
        "क्यारियों में जल निकासी और हवा खुला रखें।",
        "अधिक झुलसे सूखे पत्ते समय पर हटा दें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_MANCOZEB, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: WAXY_STICKER_NOTE,
    pestCheckNote: ONION_THRIPS_CHECK,
    mixAndSpraySteps: FOLIAR_ONION_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  onion_stemphylium_blight: {
    id: "onion_stemphylium_blight",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issueName: { en: "Stemphylium Blight", mr: "स्टेम्फिलियम करपा", hi: "स्टेम्फिलियम झुलसा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Light tan fungal blight drying onion tips downward.",
      mr: "पातीच्या टोकाकडून खालपर्यंत पसरणारा करपा.",
      hi: "पत्ते की नोक से नीचे की ओर सूखने वाला झुलसा।",
    },
    whyThisHappened: {
      en: "Prolonged leaf wetness, fog, and dense planting.",
      mr: "पातीवरील जास्त ओलावा, धुके आणि दाट लागवड.",
      hi: "लंबे समय तक गीले पत्ते, कोहरा और घनी बुवाई।",
    },
    nonSprayFix: {
      en: [
        "Water in the morning so blades dry quickly.",
        "Keep balanced nitrogen — avoid excess urea.",
        "Clear crop debris after harvest to stop carryover.",
      ],
      mr: [
        "सकाळी पाणी द्या जेणेकरून पाती लवकर सुकतील.",
        "युरियाचा अतिवापर टाळा व संतुलित खत द्या.",
        "काढणीनंतर शेतातील पिकाचे अवशेष स्वच्छ करा.",
      ],
      hi: [
        "सिंचाई सुबह करें ताकि पत्ते जल्दी सूखें।",
        "अधिक यूरिया से बचें, संतुलित खाद दें।",
        "कटाई के बाद फसल अवशेष खेत से साफ़ करें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_CUSTODIA, rank: "backup" }],
    organicProducts: [
      { ...BIO_BACILLUS, rank: "primary" },
      { ...BIO_PSEUDOMONAS, rank: "backup", sprayIntervalDays: 10 },
    ],
    companionNote: WAXY_STICKER_NOTE,
    pestCheckNote: ONION_THRIPS_CHECK,
    mixAndSpraySteps: FOLIAR_ONION_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  onion_bulb_rot: {
    id: "onion_bulb_rot",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issueName: { en: "Bulb Rot", mr: "कांदा सड", hi: "कंद सड़न" },
    issueType: "fungal",
    applicationType: "soil_drench",
    requiresRootOrNeckVisible: true,
    summaryDefault: {
      en: "Soil fungus softening onion roots and bulb neck.",
      mr: "मुळांजवळ आणि मानेवर होणारी बुरशीजन्य सड.",
      hi: "मिट्टी की फफूंद से जड़ और कंद गर्दन में सड़न।",
    },
    whyThisHappened: {
      en: "Standing water around bulbs and warm damp soil.",
      mr: "कांद्याजवळ साचलेले पाणी व ओलसर गरम जमीन.",
      hi: "कंद के पास जमा पानी और गर्म नम मिट्टी।",
    },
    nonSprayFix: {
      en: [
        "Stop excess watering and drain standing water fast.",
        "Pull out and destroy severely rotted bulbs away from field.",
        "Rotate away from onion or garlic next season.",
      ],
      mr: [
        "अतिरिक्त पाणी थांबवा व साचलेले पाणी बाहेर काढा.",
        "सडलेले कांदे उपटून शेताबाहेर नष्ट करा.",
        "पुढच्या हंगामात कांदा किंवा लसूण सोडून पीक बदल करा.",
      ],
      hi: [
        "अधिक सिंचाई रोकें और जमा पानी तुरंत निकालें।",
        "गंभीर सड़े पौधे उखाड़कर खेत से दूर नष्ट करें।",
        "अगले सीज़न में प्याज़-लहसुन के बजाय फसल चक्र अपनाएँ।",
      ],
    },
    chemicalProducts: [P_BAVISTIN_DRENCH, P_SAAF_DRENCH],
    organicProducts: [
      BIO_TRICHODERMA,
      { ...BIO_PSEUDOMONAS, modeTag: "Bio-drench", sprayIntervalDays: 15, rainfastHours: null },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: SOIL_DRENCH_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  onion_fusarium_basal_rot: {
    id: "onion_fusarium_basal_rot",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issueName: { en: "Fusarium Basal Rot", mr: "फ्युजेरियम मूळकूज", hi: "फ्यूजेरियम जड़ सड़न" },
    issueType: "fungal",
    applicationType: "soil_drench",
    requiresRootOrNeckVisible: true,
    summaryDefault: {
      en: "Root-zone wilt yellowing leaves from the tip down.",
      mr: "मुळांच्या कुजण्यामुळे पाती टोकापासून पिवळ्या पडतात.",
      hi: "जड़ सड़न से पत्तियाँ नोक से पीली पड़ती हैं।",
    },
    whyThisHappened: {
      en: "Warm soil, poor drainage, and root wounds.",
      mr: "गरम माती, पाण्याचा निचरा नसणे आणि मुळांच्या जखमा.",
      hi: "गर्म मिट्टी, खराब जल निकासी और जड़ों के घाव।",
    },
    nonSprayFix: {
      en: [
        "Pause heavy flood irrigation until topsoil dries.",
        "Remove wilting clumps with attached soil.",
        "Use treated healthy seed bulbs next planting.",
      ],
      mr: [
        "वरची माती सुकेपर्यंत भरमसाट पाणी देणे थांबवा.",
        "कोमेजलेले कांदे मातीसह काढून टाका.",
        "पुढच्या वेळी बीजप्रक्रिया केलेले निरोगी रोप वापरा.",
      ],
      hi: [
        "ऊपरी मिट्टी सूखने तक भारी सिंचाई रोकें।",
        "मुरझाए पौधे मिट्टी सहित सावधानी से हटाएँ।",
        "अगली बुवाई में उपचारित स्वस्थ बीज उपयोग करें।",
      ],
    },
    chemicalProducts: [P_BAVISTIN_DRENCH, P_SAAF_DRENCH],
    organicProducts: [
      BIO_TRICHODERMA,
      { ...BIO_PSEUDOMONAS, modeTag: "Bio-drench", sprayIntervalDays: 15, rainfastHours: null },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: SOIL_DRENCH_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  onion_thrips: {
    id: "onion_thrips",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issueName: { en: "Thrips Damage", mr: "थ्रिप्स कीड", hi: "थ्रिप्स कीट" },
    issueType: "pest",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Tiny insects leaving silvery streaks and curling blades.",
      mr: "बारीक किडींमुळे पातीवर चंदेरी रेषा व वळण.",
      hi: "छोटे कीट पत्तियों पर चांदी जैसी धारियाँ बनाते हैं।",
    },
    whyThisHappened: {
      en: "Dry warm weather and water stress speed buildup.",
      mr: "कोरडे गरम हवामान आणि पाण्याचा ताण.",
      hi: "गर्म सूखा मौसम और पानी की कमी।",
    },
    nonSprayFix: {
      en: [
        "Place blue sticky traps around field borders.",
        "Avoid drought stress with light steady irrigation.",
        "Remove grassy weeds hosting thrips on bunds.",
      ],
      mr: [
        "शेताच्या कडेने निळे चिकट सापळे लावा.",
        "हलक्या नियमित पाण्याने पिकावरील ताण टाळा.",
        "बांधावरील गवत व तण काढून टाका.",
      ],
      hi: [
        "खेत के किनारों पर नीले चिपचिपे ट्रैप लगाएँ।",
        "हल्की नियमित सिंचाई से नमी बनाए रखें।",
        "मेड़ों से खरपतवार हटा दें।",
      ],
    },
    chemicalProducts: [P_CONFIDOR],
    organicProducts: [BIO_NEEM_OIL, BIO_BEAUVERIA],
    companionNote: WAXY_STICKER_NOTE,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_ONION_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  onion_tip_burn: {
    id: "onion_tip_burn",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issueName: { en: "Tip Burn", mr: "पाती शेंडा जळणे", hi: "पत्ती नोक सूखना" },
    issueType: "nutrient",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "Dry brown tips from heat, moisture, or salt stress.",
      mr: "ऊन, पाण्याचा ताण किंवा खत असंतुलनाने शेंडे वाळतात.",
      hi: "गर्मी, पानी की कमी या नमक तनाव से नोक सूखती है।",
    },
    whyThisHappened: {
      en: "Uneven soil moisture, hot winds, or excess fertilizer.",
      mr: "कमी-जास्त ओलावा, गरम वारा किंवा जास्त रासायनिक खत.",
      hi: "असमान नमी, गर्म हवा या अधिक उर्वरक।",
    },
    nonSprayFix: {
      en: [
        "Switch to steady light irrigation — avoid wet-dry swings.",
        "Check soil for salt buildup or root damage.",
        "Avoid heavy urea doses during hot afternoons.",
      ],
      mr: [
        "एकसारखे हलके पाणी द्या — ओला-कोरडा ताण टाळा.",
        "जमिनीत क्षार किंवा मुळांचे नुकसान तपासा.",
        "उष्ण दिवसात जास्त युरिया देणे टाळा.",
      ],
      hi: [
        "नियमित हल्की सिंचाई दें, सूखे-गीले का झटका रोकें।",
        "मिट्टी में लवण या जड़ क्षति जाँचें।",
        "तेज़ गर्मी में अधिक यूरिया न डालें।",
      ],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: ONION_THRIPS_CHECK,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },

  tomato_early_blight: {
    id: "tomato_early_blight",
    cropId: "tomato",
    cropLabel: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
    issueName: { en: "Early Blight", mr: "लवकर येणारा करपा", hi: "अगेती झुलसा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Brown bullseye spots starting on lower older leaves.",
      mr: "खालच्या जुन्या पानांवर वर्तुळाकार तपकिरी डाग.",
      hi: "नीचे की पुरानी पत्तियों पर गोल भूरे धब्बे।",
    },
    whyThisHappened: {
      en: "Warm humid weather and wet lower leaves.",
      mr: "दमट उबदार हवामान आणि खालची ओली पाने.",
      hi: "गर्म नम मौसम और नीचे की गीली पत्तियाँ।",
    },
    nonSprayFix: {
      en: [
        "Prune yellowing bottom leaves touching soil.",
        "Water at the root zone — keep foliage dry.",
        "Stake plants to improve airflow inside canopy.",
      ],
      mr: [
        "मातीला टेकणारी खालची पिवळी पाने काढा.",
        "पानांवर पाणी न पाडता मुळाशी सिंचन करा.",
        "हवा खेळती राहण्यासाठी झाडांना आधार द्या.",
      ],
      hi: [
        "मिट्टी से छूती निचली पीली पत्तियाँ हटाएँ।",
        "पत्तियाँ भिगोए बिना जड़ के पास सिंचाई करें।",
        "हवा के लिए पौधों को सहारा दें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_MANCOZEB, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  tomato_late_blight: {
    id: "tomato_late_blight",
    cropId: "tomato",
    cropLabel: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
    issueName: { en: "Late Blight", mr: "उशिरा येणारा करपा", hi: "पछेती झुलसा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Fast-spreading dark wet patches needing quick action.",
      mr: "झपाट्याने पसरणारे काळसर ओलसर डाग.",
      hi: "तेज़ी से फैलने वाले काले गीले धब्बे।",
    },
    whyThisHappened: {
      en: "Cool, cloudy, foggy, or rainy spells.",
      mr: "थंड, ढगाळ, धुके किंवा पावसाळी हवामान.",
      hi: "ठंडा, बादलों वाला, कोहरे या बारिश का मौसम।",
    },
    nonSprayFix: {
      en: [
        "Remove severely blackened shoots and bag them.",
        "Avoid evening watering during cool damp spells.",
        "Space rows well so morning dew dries fast.",
      ],
      mr: [
        "काळ्या पडलेल्या फांद्या काढून नष्ट करा.",
        "थंड दमट हवामानात संध्याकाळी पाणी देऊ नका.",
        "दव लवकर सुकण्यासाठी ओळींमध्ये अंतर ठेवा.",
      ],
      hi: [
        "अधिक काली हुई टहनियाँ काटकर नष्ट करें।",
        "ठंडे नम मौसम में शाम को पानी न दें।",
        "सुबह ओस जल्दी सूखने के लिए हवा खुली रखें।",
      ],
    },
    chemicalProducts: [P_RIDOMIL_GOLD, { ...P_KAVACH, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 7 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  tomato_leaf_curl_virus: {
    id: "tomato_leaf_curl_virus",
    cropId: "tomato",
    cropLabel: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
    issueName: { en: "Leaf Curl Virus", mr: "पाने गुंडाळणे विषाणू", hi: "पत्ता मरोड़ वायरस" },
    issueType: "viral",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "Viral leaf curl — sprays cannot cure it.",
      mr: "विषाणूजन्य रोग — फवारणीने बरा होत नाही.",
      hi: "वायरस रोग — किसी स्प्रे से ठीक नहीं होता।",
    },
    whyThisHappened: {
      en: "Spread by whiteflies feeding on young shoots.",
      mr: "पांढऱ्या माशीमुळे कोवळ्या शेंड्यावर पसरतो.",
      hi: "सफ़ेद मक्खी द्वारा नए पत्तों में फैलता है।",
    },
    nonSprayFix: {
      en: [
        "Uproot and destroy severely stunted curled plants.",
        "Install yellow sticky traps to reduce whiteflies.",
        "Use virus-free seedlings and clear host weeds.",
      ],
      mr: [
        "तीव्र रोगट झाडे उपटून नष्ट करा.",
        "पांढऱ्या माशीसाठी पिवळे चिकट सापळे लावा.",
        "बांधावरील तण काढा व निरोगी रोपे वापरा.",
      ],
      hi: [
        "अधिक मुड़े छोटे पौधे उखाड़कर नष्ट करें।",
        "सफ़ेद मक्खी रोकने हेतु पीले ट्रैप लगाएँ।",
        "मेड़ों के खरपतवार हटाएँ और स्वस्थ पौधे लगाएँ।",
      ],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },

  potato_early_blight: {
    id: "potato_early_blight",
    cropId: "potato",
    cropLabel: { en: "Potato", mr: "बटाटा", hi: "आलू" },
    issueName: { en: "Early Blight", mr: "लवकर येणारा करपा", hi: "अगेती झुलसा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Dry brown target rings on lower potato leaves.",
      mr: "खालच्या पानांवर वर्तुळाकार तपकिरी डाग.",
      hi: "नीचे की पत्तियों पर गोल भूरे धब्बे।",
    },
    whyThisHappened: {
      en: "Humid weather, weak plants, and older foliage.",
      mr: "दमट हवामान आणि कमकुवत जुनी पाने.",
      hi: "नम मौसम और कमज़ोर पुरानी पत्तियाँ।",
    },
    nonSprayFix: {
      en: [
        "Keep balanced moisture and avoid crop stress.",
        "Remove heavily infected lower leaves early.",
        "Follow 2-year rotation away from tomato or brinjal.",
      ],
      mr: [
        "योग्य ओलावा ठेवा आणि पिकावरील ताण टाळा.",
        "जास्त डागाळलेली खालची पाने काढून टाका.",
        "टोमॅटो-वांग्यानंतर पिकाची फेरपालट करा.",
      ],
      hi: [
        "संतुलित नमी बनाए रखें।",
        "अधिक प्रभावित निचली पत्तियाँ हटाएँ।",
        "टमाटर-बैंगन के साथ फसल चक्र बदलें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_MANCOZEB, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  potato_late_blight: {
    id: "potato_late_blight",
    cropId: "potato",
    cropLabel: { en: "Potato", mr: "बटाटा", hi: "आलू" },
    issueName: { en: "Late Blight", mr: "उशिरा येणारा करपा", hi: "पछेती झुलसा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Fast-moving dark wet lesions on potato foliage.",
      mr: "झपाट्याने पसरणारे काळसर ओले डाग.",
      hi: "तेज़ी से फैलने वाले काले गीले धब्बे।",
    },
    whyThisHappened: {
      en: "Cool, misty, or cloudy humid mornings.",
      mr: "थंड, धुक्याची किंवा ढगाळ दमट सकाळ.",
      hi: "ठंडी, कोहरे या बादलों वाली नम सुबह।",
    },
    nonSprayFix: {
      en: [
        "Earth up ridges well to protect tubers from spores.",
        "Stop overhead irrigation during wet cloudy spells.",
        "Clear blighted tops before harvest.",
      ],
      mr: [
        "बटाटे सुरक्षित ठेवण्यासाठी भरणी नीट करा.",
        "ढगाळ ओल्या हवामानात वरून पाणी देऊ नका.",
        "काढणीपूर्वी करपलेला पाला काढा.",
      ],
      hi: [
        "कंद बचाने के लिए अच्छी तरह मिट्टी चढ़ाएँ।",
        "गीले बादलों में ऊपर से सिंचाई रोकें।",
        "कटाई से पहले झुलसे ऊपरी हिस्से हटाएँ।",
      ],
    },
    chemicalProducts: [P_RIDOMIL_GOLD, { ...P_KAVACH, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 7 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  chilli_anthracnose: {
    id: "chilli_anthracnose",
    cropId: "chilli",
    cropLabel: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
    issueName: {
      en: "Anthracnose / Fruit Rot",
      mr: "फळ सड (अँथ्रॅकनोज)",
      hi: "फल सड़न (एन्थ्रेक्नोज़)",
    },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Sunken dark spots rotting chilli fruits or tips.",
      mr: "मिरचीवर काळसर खोलगट डाग व शेंडे मर.",
      hi: "मिर्च पर धँसे काले धब्बे और टहनी सूखना।",
    },
    whyThisHappened: {
      en: "Warm rain splashes and high canopy humidity.",
      mr: "गरम पावसाचे थेंब आणि दाट झाडातील दमटपणा.",
      hi: "बारिश की छींटें और अधिक उमस।",
    },
    nonSprayFix: {
      en: [
        "Pick and discard rotten chillies promptly.",
        "Avoid working inside field while leaves are wet.",
        "Improve airflow between rows.",
      ],
      mr: [
        "सडलेल्या मिरच्या वेळीच तोडून नष्ट करा.",
        "पाने ओली असताना शेतात काम टाळा.",
        "ओळींमध्ये हवा खेळती ठेवा.",
      ],
      hi: [
        "सड़ी मिर्च समय पर तोड़कर दूर फेंकें।",
        "पत्ते गीले होने पर खेत में काम न करें।",
        "कतारों के बीच हवा खुली रखें।",
      ],
    },
    chemicalProducts: [P_SCORE, { ...P_AMISTAR_TOP, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  chilli_leaf_curl_virus: {
    id: "chilli_leaf_curl_virus",
    cropId: "chilli",
    cropLabel: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
    issueName: { en: "Leaf Curl Virus", mr: "चुरडा मुरडा विषाणू", hi: "पत्ता मरोड़ वायरस" },
    issueType: "viral",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "Viral leaf curl — fungicides cannot cure it.",
      mr: "विषाणूजन्य चुरडा मुरडा — बुरशीनाशकाने बरा होत नाही.",
      hi: "वायरस रोग — फफूंदनाशक से ठीक नहीं होता।",
    },
    whyThisHappened: {
      en: "Spread by whiteflies, thrips, and mites.",
      mr: "पांढरी माशी, थ्रिप्स व कोळी यामुळे पसरतो.",
      hi: "सफ़ेद मक्खी, थ्रिप्स और माइट्स से फैलता है।",
    },
    nonSprayFix: {
      en: [
        "Remove heavily curled stunted plants early.",
        "Use yellow/blue sticky traps for flying vectors.",
        "Keep bunds free of weeds.",
      ],
      mr: [
        "खूप चुरडलेली झाडे लवकर उपटून टाका.",
        "पिवळे व निळे चिकट सापळे लावा.",
        "बांधावरील तण काढून टाका.",
      ],
      hi: [
        "अधिक मुड़े पौधे तुरंत उखाड़ दें।",
        "पीले/नीले चिपचिपे ट्रैप लगाएँ।",
        "मेड़ों से खरपतवार हटाएँ।",
      ],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },

  grape_downy_mildew: {
    id: "grape_downy_mildew",
    cropId: "grapes",
    cropLabel: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
    issueName: { en: "Downy Mildew", mr: "केवडा (डाऊनी)", hi: "डाउनी मिल्ड्यू" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Oily yellow leaf spots needing timely protection.",
      mr: "पानांवरील तेलकट पिवळे डाग — लवकर उपाय करा.",
      hi: "पत्तियों पर तैलीय पीले धब्बे।",
    },
    whyThisHappened: {
      en: "Morning dew, fog, and cool humid nights.",
      mr: "सकाळचे दव, धुके आणि थंड दमट रात्री.",
      hi: "सुबह की ओस, कोहरा और ठंडी नम रातें।",
    },
    nonSprayFix: {
      en: [
        "Open canopy slightly so dew dries faster.",
        "Avoid overhead irrigation late in the day.",
        "Clear fallen infected leaves from rows.",
      ],
      mr: [
        "दव लवकर सुकण्यासाठी वेलीतील पाने थोडी विरळ करा.",
        "संध्याकाळी पानांवर पाणी पडणार नाही याची काळजी घ्या.",
        "पडलेली रोगट पाने वेचून बाहेर टाका.",
      ],
      hi: [
        "ओस जल्दी सूखने हेतु बेलें हल्की खुली रखें।",
        "शाम को पत्तों पर सिंचाई न करें।",
        "गिरी रोगी पत्तियाँ हटाएँ।",
      ],
    },
    chemicalProducts: [P_RIDOMIL_GOLD, { ...P_MANCOZEB, rank: "backup" }],
    organicProducts: [
      { ...BIO_BACILLUS, rank: "primary", sprayIntervalDays: 7 },
      { ...BIO_PSEUDOMONAS, rank: "backup", sprayIntervalDays: 7 },
    ],
    companionNote: WAXY_STICKER_NOTE,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  grape_powdery_mildew: {
    id: "grape_powdery_mildew",
    cropId: "grapes",
    cropLabel: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
    issueName: { en: "Powdery Mildew", mr: "भुरी (पावडरी)", hi: "चूर्णी फफूंद (पाउडरी)" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "White dusty fungal coating on leaves or bunches.",
      mr: "पाने किंवा घडांवर पांढऱ्या भुकटीसारखा थर.",
      hi: "पत्तियों या गुच्छों पर सफ़ेद पाउडर जैसी फफूंद।",
    },
    whyThisHappened: {
      en: "Shaded dense canopy with warm dry days.",
      mr: "दाट सावली व उबदार दमट हवामान.",
      hi: "घनी छाया और हल्की उमस।",
    },
    nonSprayFix: {
      en: [
        "Thin shaded inner shoots for sunlight and airflow.",
        "Remove heavily coated shoots promptly.",
        "Avoid excess nitrogen fertilization.",
      ],
      mr: [
        "सूर्यप्रकाश व हवेसाठी आतील दाट फूट कमी करा.",
        "अधिक भुरी असलेले शेंडे काढून टाका.",
        "जास्त नत्रयुक्त खते देणे टाळा.",
      ],
      hi: [
        "धूप व हवा के लिए अंदरूनी घनी टहनियाँ हल्की करें।",
        "अधिक प्रभावित टहनियाँ हटाएँ।",
        "अधिक नाइट्रोजन खाद न डालें।",
      ],
    },
    chemicalProducts: [
      { ...P_AMISTAR_TOP, rank: "primary" },
      { ...P_FOLICUR, rank: "backup" },
    ],
    organicProducts: [
      { ...BIO_BACILLUS, rank: "primary" },
      { ...BIO_NEEM_OIL, rank: "backup" },
    ],
    companionNote: WAXY_STICKER_NOTE,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  pomegranate_bacterial_blight: {
    id: "pomegranate_bacterial_blight",
    cropId: "pomegranate",
    cropLabel: { en: "Pomegranate", mr: "डाळिंब", hi: "अनार" },
    issueName: { en: "Bacterial Blight (Telya)", mr: "तेल्या रोग", hi: "तेल्या (जीवाणु झुलसा)" },
    issueType: "bacterial",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Oily dark lesions spreading on leaves or fruit.",
      mr: "पाने व फळांवर तेलकट काळसर डाग.",
      hi: "पत्तियों व फलों पर तैलीय काले धब्बे।",
    },
    whyThisHappened: {
      en: "Warm rain splashes and pruning wounds.",
      mr: "पावसाचे थेंब आणि छाटणीच्या जखमा.",
      hi: "बारिश की छींटें और छँटाई के घाव।",
    },
    nonSprayFix: {
      en: [
        "Sanitize pruning shears between trees.",
        "Collect and burn fallen spotted leaves and fruits.",
        "Ensure good sunlight inside canopy.",
      ],
      mr: [
        "छाटणीची कात्री प्रत्येक झाडानंतर निर्जंतुक करा.",
        "पडलेली डागाळलेली पाने व फळे गोळा करून नष्ट करा.",
        "झाडात पुरेसा सूर्यप्रकाश येऊ द्या.",
      ],
      hi: [
        "छँटाई के औज़ार हर पेड़ के बाद साफ़ करें।",
        "गिरी रोगी पत्तियाँ और फल नष्ट करें।",
        "पौधों में पर्याप्त धूप आने दें।",
      ],
    },
    chemicalProducts: [P_BLITOX],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  wheat_yellow_rust: {
    id: "wheat_yellow_rust",
    cropId: "wheat",
    cropLabel: { en: "Wheat", mr: "गहू", hi: "गेहूँ" },
    issueName: { en: "Yellow Rust", mr: "पिवळा तांबेरा", hi: "पीला रतुआ" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Yellow powdery stripes spreading quickly in cool weather.",
      mr: "थंड हवेत वेगाने वाढणाऱ्या पिवळ्या पावडरी रेषा.",
      hi: "ठंड में तेज़ी से फैलती पीली पाउडर धारियाँ।",
    },
    whyThisHappened: {
      en: "Cool mornings, fog, and wind-blown rust spores.",
      mr: "थंड सकाळ, धुके आणि वाऱ्याने पसरणारे बीजाणू.",
      hi: "ठंडी सुबह, कोहरा और हवा से फैले बीजाणु।",
    },
    nonSprayFix: {
      en: [
        "Spot-treat shaded patches first to stop spread.",
        "Avoid excess nitrogen fertilization.",
        "Choose rust-resistant varieties next season.",
      ],
      mr: [
        "सावलीतील रोगट भागावर आधी लक्ष द्या.",
        "जास्त नत्रयुक्त खते देणे टाळा.",
        "पुढच्या हंगामात रोगप्रतिकारक वाण निवडा.",
      ],
      hi: [
        "पहले छाया वाले प्रभावित हिस्सों पर ध्यान दें।",
        "अधिक यूरिया से बचें।",
        "अगले सीज़न में प्रतिरोधी किस्म चुनें।",
      ],
    },
    chemicalProducts: [P_TILT, P_FOLICUR],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  paddy_blast: {
    id: "paddy_blast",
    cropId: "paddy",
    cropLabel: { en: "Paddy", mr: "भात", hi: "धान" },
    issueName: { en: "Blast Disease", mr: "करपा (ब्लास्ट)", hi: "ब्लास्ट रोग" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Spindle-shaped grey-brown spots drying rice leaves.",
      mr: "पानांवर डोळ्याच्या आकाराचे करडे-तपकिरी डाग.",
      hi: "पत्तियों पर आँख के आकार के भूरे धब्बे।",
    },
    whyThisHappened: {
      en: "Heavy dew, cool nights, and excess nitrogen.",
      mr: "जास्त दव, थंड रात्री आणि अतिरिक्त नत्र.",
      hi: "अधिक ओस, ठंडी रात और अधिक यूरिया।",
    },
    nonSprayFix: {
      en: [
        "Hold extra urea top-dressing until spots stop.",
        "Keep shallow standing water rather than dry soil.",
        "Clear grassy weeds on field bunds.",
      ],
      mr: [
        "रोग थांबेपर्यंत अतिरिक्त युरिया देऊ नका.",
        "शेतात हलका ओलावा टिकवून ठेवा.",
        "बांधावरील गवत स्वच्छ ठेवा.",
      ],
      hi: [
        "रोग रुकने तक अतिरिक्त यूरिया रोकें।",
        "खेत में हल्की नमी बनाए रखें।",
        "मेड़ों की घास साफ़ रखें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_TILT, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  cotton_thrips_whitefly: {
    id: "cotton_thrips_whitefly",
    cropId: "cotton",
    cropLabel: { en: "Cotton", mr: "कापूस", hi: "कपास" },
    issueName: { en: "Sucking Pests", mr: "रसशोषक कीड", hi: "रस चूसक कीट" },
    issueType: "pest",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Curling shiny leaves caused by thrips or whitefly.",
      mr: "थ्रिप्स किंवा पांढऱ्या माशीमुळे पाने वाकडी होतात.",
      hi: "थ्रिप्स या सफ़ेद मक्खी से पत्ते मुड़ रहे हैं।",
    },
    whyThisHappened: {
      en: "Warm dry weather boosting sucking pest buildup.",
      mr: "गरम कोरड्या हवेत रसशोषक किडी वाढतात.",
      hi: "गर्म सूखे मौसम में ये कीट तेज़ी से बढ़ते हैं।",
    },
    nonSprayFix: {
      en: [
        "Use yellow sticky traps at canopy height.",
        "Conserve ladybird beetles and lacewings.",
        "Avoid spraying broad-spectrum pyrethroids early.",
      ],
      mr: [
        "पिकाच्या उंचीवर पिवळे चिकट सापळे लावा.",
        "मित्रकीटकांचे संरक्षण करा.",
        "सुरुवातीला कडक कीटकनाशकांचा अतिवापर टाळा.",
      ],
      hi: [
        "फसल ऊँचाई पर पीले चिपचिपे ट्रैप लगाएँ।",
        "मित्र कीटों को बचाएँ।",
        "शुरुआत में तेज़ कीटनाशकों का अनावश्यक प्रयोग न करें।",
      ],
    },
    chemicalProducts: [P_CONFIDOR],
    organicProducts: [BIO_NEEM_OIL, BIO_BEAUVERIA],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  cotton_bollworm: {
    id: "cotton_bollworm",
    cropId: "cotton",
    cropLabel: { en: "Cotton", mr: "कापूस", hi: "कपास" },
    issueName: { en: "Bollworm / Caterpillar", mr: "बोंडअळी / अळी", hi: "गुलाबी/अमेरिकन सुंडी" },
    issueType: "pest",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Chewed holes and caterpillar feeding on squares/leaves.",
      mr: "पाने व पात्यांवर अळीने केलेली छिद्रे.",
      hi: "पत्तियों और टिंडों में सुंडी के छेद।",
    },
    whyThisHappened: {
      en: "Active moth egg-laying in flowering canopy.",
      mr: "फुलोऱ्यात पतंगांनी घातलेली अंडी.",
      hi: "फूल अवस्था में पतंगों द्वारा अंडे देना।",
    },
    nonSprayFix: {
      en: [
        "Install pheromone traps to track moth counts.",
        "Pick and destroy damaged dropped squares.",
        "Hand-pick early larvae clusters in small plots.",
      ],
      mr: [
        "पतंग नियंत्रणासाठी कामगंध सापळे लावा.",
        "गळालेल्या किडक्या पात्या गोळा करून नष्ट करा.",
        "लहान क्षेत्रात अळ्यांचे पुंजके हाताने नष्ट करा.",
      ],
      hi: [
        "पतंग निगरानी के लिए फेरोमोन ट्रैप लगाएँ।",
        "गिरी क्षतिग्रस्त कलियाँ नष्ट करें।",
        "छोटे खेत में अंडों के गुच्छे हाथ से हटाएँ।",
      ],
    },
    chemicalProducts: [P_CORAGEN],
    organicProducts: [BIO_NEEM_OIL, BIO_BEAUVERIA],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  maize_fall_armyworm: {
    id: "maize_fall_armyworm",
    cropId: "maize",
    cropLabel: { en: "Maize", mr: "मका", hi: "मक्का" },
    issueName: { en: "Fall Armyworm", mr: "लष्करी अळी", hi: "फ़ॉल आर्मीवर्म" },
    issueType: "pest",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Ragged leaf holes with frass inside whorl.",
      mr: "पोंग्यात विष्ठा व पानांवर मोठी छिद्रे.",
      hi: "पोंगले में विष्ठा और पत्तियों में बड़े छेद।",
    },
    whyThisHappened: {
      en: "Moths lay eggs inside tender young whorls.",
      mr: "कोवळ्या पोंग्यामध्ये पतंग अंडी घालतात.",
      hi: "कोमल पोंगल में पतंगे अंडे देते हैं।",
    },
    nonSprayFix: {
      en: [
        "Use pheromone traps to catch male moths.",
        "Direct spray gently into the central whorl.",
        "Destroy egg masses found on leaf undersides.",
      ],
      mr: [
        "कामगंध सापळे लावून पतंग पकडा.",
        "फवारणी मक्याच्या पोंग्यात जाईल अशी करा.",
        "पानांवरील अंड्यांचे पुंजके नष्ट करा.",
      ],
      hi: [
        "फेरोमोन ट्रैप से नर पतंग पकड़ें।",
        "छिड़काव सीधे केंद्रीय पोंगल में करें।",
        "पत्तों पर दिखे अंडों के गुच्छे नष्ट करें।",
      ],
    },
    chemicalProducts: [P_CORAGEN],
    organicProducts: [BIO_NEEM_OIL, BIO_BEAUVERIA],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  soybean_yellow_mosaic: {
    id: "soybean_yellow_mosaic",
    cropId: "soyabean",
    cropLabel: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
    issueName: { en: "Yellow Mosaic Virus", mr: "पिवळा मोझॅक विषाणू", hi: "पीला मोज़ेक वायरस" },
    issueType: "viral",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "Viral yellow patches — sprays cannot cure it.",
      mr: "विषाणूजन्य पिवळे ठिपके — फवारणीने बरा होत नाही.",
      hi: "वायरस रोग — स्प्रे से ठीक नहीं होता।",
    },
    whyThisHappened: {
      en: "Transmitted by whiteflies in warm weather.",
      mr: "उबदार हवामानात पांढऱ्या माशीमुळे पसरतो.",
      hi: "गर्म मौसम में सफ़ेद मक्खी से फैलता है।",
    },
    nonSprayFix: {
      en: [
        "Uproot infected plants early before spread.",
        "Use yellow sticky traps to monitor whiteflies.",
        "Sow resistant soybean varieties next season.",
      ],
      mr: [
        "रोगट झाडे सुरुवातीलाच उपटून नष्ट करा.",
        "पांढऱ्या माशीसाठी पिवळे चिकट सापळे लावा.",
        "पुढच्या हंगामात प्रतिकारक वाण वापरा.",
      ],
      hi: [
        "फैलाव रोकने हेतु रोगी पौधे उखाड़ दें।",
        "सफ़ेद मक्खी हेतु पीले ट्रैप लगाएँ।",
        "अगले सीज़न में प्रतिरोधी किस्म बोएँ।",
      ],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },

  groundnut_tikka_leaf_spot: {
    id: "groundnut_tikka_leaf_spot",
    cropId: "groundnut",
    cropLabel: { en: "Groundnut", mr: "भुईमूग", hi: "मूंगफली" },
    issueName: { en: "Tikka Leaf Spot", mr: "टिक्का रोग", hi: "टिक्का पत्ती धब्बा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Dark round fungal spots with yellow halos.",
      mr: "पिवळ्या कडेचे काळसर गोल टिक्का डाग.",
      hi: "पीले घेरे वाले गहरे गोल धब्बे।",
    },
    whyThisHappened: {
      en: "High humidity and lingering rain moisture.",
      mr: "जास्त दमटपणा व पावसाचा ओलावा.",
      hi: "अधिक उमस और बारिश की नमी।",
    },
    nonSprayFix: {
      en: [
        "Remove volunteer groundnut plants after harvest.",
        "Rotate crops with cereals next season.",
        "Keep balanced potash for stronger leaves.",
      ],
      mr: [
        "काढणीनंतर पडलेल्या बियाण्यांची रोपे काढा.",
        "पुढील हंगामात तृणधान्यांशी पीक फेरपालट करा.",
        "पानांच्या मजबुतीसाठी संतुलित पालाश द्या.",
      ],
      hi: [
        "कटाई के बाद स्वतः उगे पौधे हटाएँ।",
        "अगले सीज़न में अनाज फसल से चक्र बदलें।",
        "संतुलित पोटाश दें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_MANCOZEB, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  generic_fungal_leaf_spot: {
    id: "generic_fungal_leaf_spot",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Fungal Leaf Spot", mr: "बुरशीजन्य पानांवरील डाग", hi: "फफूंद पत्ती धब्बा" },
    issueType: "fungal",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Fungal spots spreading during humid weather.",
      mr: "दमट हवामानात वाढणारे बुरशीचे डाग.",
      hi: "नम मौसम में फैलने वाले फफूंद धब्बे।",
    },
    whyThisHappened: {
      en: "Wet foliage and humid overnight conditions.",
      mr: "ओली पाने आणि रात्रीचा दमटपणा.",
      hi: "गीली पत्तियाँ और रात की उमस।",
    },
    nonSprayFix: {
      en: [
        "Avoid overhead watering late in the day.",
        "Remove heavily spotted older leaves.",
        "Keep spacing airy so leaves dry fast.",
      ],
      mr: [
        "संध्याकाळी पानांवर पाणी पडणे टाळा.",
        "जास्त डागाळलेली जुनी पाने काढा.",
        "पाने सुकण्यासाठी हवा खेळती ठेवा.",
      ],
      hi: [
        "शाम को पत्तों पर पानी न डालें।",
        "अधिक धब्बों वाली पुरानी पत्तियाँ हटाएँ।",
        "हवा खुला रखें ताकि पत्ते सूखें।",
      ],
    },
    chemicalProducts: [P_AMISTAR_TOP, { ...P_MANCOZEB, rank: "backup" }],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  generic_bacterial_spot: {
    id: "generic_bacterial_spot",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Bacterial Leaf Spot", mr: "जिवाणूजन्य डाग", hi: "जीवाणु पत्ती धब्बा" },
    issueType: "bacterial",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Water-soaked dark spots spreading with rain splash.",
      mr: "पावसाने पसरणारे ओलसर काळसर डाग.",
      hi: "बारिश से फैलने वाले गहरे तैलीय धब्बे।",
    },
    whyThisHappened: {
      en: "Warm humid weather and leaf wounds.",
      mr: "दमट गरम हवामान आणि पानांवरील जखमा.",
      hi: "गर्म नम मौसम और पत्तों के घाव।",
    },
    nonSprayFix: {
      en: [
        "Avoid field work when foliage is wet.",
        "Remove badly affected leaves early.",
        "Use clean disease-free seed next season.",
      ],
      mr: [
        "पाने ओली असताना शेतात काम टाळा.",
        "जास्त रोगट पाने लवकर काढा.",
        "पुढच्या वेळी स्वच्छ बियाणे वापरा.",
      ],
      hi: ["पत्ते गीले होने पर काम न करें।", "अधिक रोगी पत्ते हटाएँ।", "अगली बार साफ़ बीज बोएँ।"],
    },
    chemicalProducts: [P_BLITOX],
    organicProducts: [
      { ...BIO_PSEUDOMONAS, rank: "primary", sprayIntervalDays: 10 },
      { ...BIO_BACILLUS, rank: "backup" },
    ],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  generic_sucking_pest: {
    id: "generic_sucking_pest",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Sucking Pest Damage", mr: "रसशोषक कीड", hi: "रस चूसक कीट" },
    issueType: "pest",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Curling or pale speckling from sucking insects.",
      mr: "रसशोषक किडींमुळे पाने वाकडी किंवा पिवळसर होतात.",
      hi: "रस चूसक कीटों से पत्ते मुड़ रहे हैं।",
    },
    whyThisHappened: {
      en: "Dry warm weather supporting rapid pest buildup.",
      mr: "कोरडे गरम हवामान किडी वाढण्यास पोषक ठरते.",
      hi: "गर्म सूखा मौसम कीट बढ़ाता है।",
    },
    nonSprayFix: {
      en: [
        "Use yellow or blue sticky traps.",
        "Keep bunds free of host weeds.",
        "Avoid excess nitrogen.",
      ],
      mr: [
        "पिवळे किंवा निळे चिकट सापळे लावा.",
        "बांधावरील तण स्वच्छ करा.",
        "जास्त नत्र देणे टाळा.",
      ],
      hi: ["पीले या नीले चिपचिपे ट्रैप लगाएँ।", "मेड़ों से खरपतवार हटाएँ।", "अधिक यूरिया न डालें।"],
    },
    chemicalProducts: [P_CONFIDOR],
    organicProducts: [BIO_NEEM_OIL, BIO_BEAUVERIA],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  generic_chewing_pest: {
    id: "generic_chewing_pest",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Caterpillar Damage", mr: "अळीचा प्रादुर्भाव", hi: "सुंडी / इल्ली क्षति" },
    issueType: "pest",
    applicationType: "foliar_spray",
    summaryDefault: {
      en: "Visible chewed holes from leaf-eating larvae.",
      mr: "अळ्यांनी खाल्ल्यामुळे पानांवर स्पष्ट छिद्रे.",
      hi: "पत्तियों पर सुंडी द्वारा खाए हुए छेद।",
    },
    whyThisHappened: {
      en: "Moths laying eggs on tender crop foliage.",
      mr: "कोवळ्या पानांवर पतंगांनी घातलेली अंडी.",
      hi: "नए पत्तों पर पतंगों के अंडे।",
    },
    nonSprayFix: {
      en: [
        "Place pheromone traps to monitor moths.",
        "Hand-pick visible larvae clusters early.",
        "Clear crop weeds hosting larvae.",
      ],
      mr: [
        "कामगंध सापळे लावा.",
        "दिसणारे अळ्यांचे पुंजके हाताने नष्ट करा.",
        "शेतातील तण स्वच्छ ठेवा.",
      ],
      hi: ["फेरोमोन ट्रैप लगाएँ।", "दिख रही सुंडियाँ हाथ से हटाएँ।", "खेत में खरपतवार साफ़ रखें।"],
    },
    chemicalProducts: [P_CORAGEN],
    organicProducts: [BIO_NEEM_OIL, BIO_BEAUVERIA],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: FOLIAR_BROADLEAF_STEPS,
    safetyNote: SAFETY_DEFAULT,
  },

  generic_nutrient_deficiency: {
    id: "generic_nutrient_deficiency",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Nutrient Stress", mr: "पोषकद्रव्य कमतरता", hi: "पोषक तत्व कमी" },
    issueType: "nutrient",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "Yellowing or tip burn from soil/nutrient imbalance.",
      mr: "जमिनीतील पोषकद्रव्य कमतरतेमुळे पिवळेपणा.",
      hi: "मिट्टी व पोषण असंतुलन से पीलापन।",
    },
    whyThisHappened: {
      en: "Uneven watering, soil pH, or low micronutrients.",
      mr: "कमी-जास्त पाणी किंवा सूक्ष्म अन्नद्रव्यांची कमतरता.",
      hi: "असमान पानी या सूक्ष्म पोषक तत्वों की कमी।",
    },
    nonSprayFix: {
      en: [
        "Check soil moisture and root health first.",
        "Get a quick soil test before adding heavy fertilizer.",
        "Add well-decomposed compost for root strength.",
      ],
      mr: [
        "आधी मातीतील ओलावा व मुळांचे आरोग्य तपासा.",
        "जास्त खताआधी माती परीक्षण करा.",
        "चांगले कुजलेले शेणखत वापरा.",
      ],
      hi: [
        "पहले मिट्टी की नमी और जड़ें जाँचें।",
        "भारी खाद से पहले मिट्टी जाँच कराएँ।",
        "अच्छी सड़ी गोबर खाद मिलाएँ।",
      ],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },

  generic_viral: {
    id: "generic_viral",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Viral Infection", mr: "विषाणूजन्य रोग", hi: "वायरस संक्रमण" },
    issueType: "viral",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "Likely viral — sprays do not cure viruses.",
      mr: "विषाणूजन्य लक्षणे — फवारणीने बरा होत नाही.",
      hi: "वायरस लक्षण — स्प्रे से ठीक नहीं होता।",
    },
    whyThisHappened: {
      en: "Spread by whiteflies, aphids, or thrips.",
      mr: "पांढरी माशी, मावा किंवा थ्रिप्समुळे पसरतो.",
      hi: "सफ़ेद मक्खी, माहू या थ्रिप्स से फैलता है।",
    },
    nonSprayFix: {
      en: [
        "Uproot severely affected plants early.",
        "Use yellow/blue sticky traps for vectors.",
        "Keep field bunds weed-free.",
      ],
      mr: [
        "तीव्र रोगट झाडे लवकर उपटून नष्ट करा.",
        "किडींसाठी पिवळे/निळे चिकट सापळे लावा.",
        "बांधावरील तण काढा.",
      ],
      hi: [
        "गंभीर रोगी पौधे उखाड़ दें।",
        "कीटों के लिए पीले/नीले ट्रैप लगाएँ।",
        "मेड़ों पर खरपतवार साफ़ रखें।",
      ],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },

  healthy: {
    id: "healthy",
    cropId: "generic",
    cropLabel: { en: "Crop", mr: "पीक", hi: "फ़सल" },
    issueName: { en: "Healthy Leaf", mr: "निरोगी पान", hi: "स्वस्थ पत्ता" },
    issueType: "healthy",
    applicationType: "cultural_only",
    summaryDefault: {
      en: "No disease found — keep regular care.",
      mr: "रोगाची लक्षणे नाहीत — नियमित काळजी घ्या.",
      hi: "कोई रोग नहीं मिला — नियमित देखभाल जारी रखें।",
    },
    whyThisHappened: {
      en: "Leaf shows normal color with no clear lesions.",
      mr: "पानाचा रंग व स्थिती सामान्य आहे.",
      hi: "पत्ते का रंग और बनावट स्वस्थ है।",
    },
    nonSprayFix: {
      en: ["Continue steady morning irrigation.", "Re-check leaves after foggy or rainy nights."],
      mr: ["सकाळी नियमित हलके पाणी देणे सुरू ठेवा.", "धुके किंवा पावसानंतर पुन्हा तपासणी करा."],
      hi: ["सुबह नियमित हल्की सिंचाई जारी रखें।", "कोहरे या बारिश के बाद फिर से जाँच करें।"],
    },
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
    pestCheckNote: null,
    mixAndSpraySteps: { en: [], mr: [], hi: [] },
    safetyNote: SAFETY_DEFAULT,
  },
};

export const CANONICAL_ISSUE_IDS = Object.keys(DIAGNOSE_CATALOG);

const WAXY_CROP_IDS = new Set(["onion", "garlic", "grapes", "grape", "cabbage", "banana"]);

export function resolveCatalogEntry(
  canonicalIssueId: string | null | undefined,
  cropDetected: string,
  issueName: string,
  issueType: DiagnosisIssueType,
): CanonicalIssueEntry | null {
  if (canonicalIssueId) {
    const key = canonicalIssueId.trim().toLowerCase();
    const direct = DIAGNOSE_CATALOG[key];
    if (direct) return direct;
  }

  // Deterministic keyword fallback matching before ever trusting raw LLM products
  const crop = cropDetected.toLowerCase();
  const issue = issueName.toLowerCase();

  if (issueType === "healthy") return DIAGNOSE_CATALOG["healthy"] ?? null;
  if (issueType === "viral") {
    if (crop.includes("tomato")) return DIAGNOSE_CATALOG["tomato_leaf_curl_virus"] ?? null;
    if (crop.includes("chilli") || crop.includes("chill"))
      return DIAGNOSE_CATALOG["chilli_leaf_curl_virus"] ?? null;
    if (crop.includes("soy")) return DIAGNOSE_CATALOG["soybean_yellow_mosaic"] ?? null;
    return DIAGNOSE_CATALOG["generic_viral"] ?? null;
  }

  if (crop.includes("onion") || crop.includes("कांदा") || crop.includes("प्या")) {
    if (/purple|blotch|जांभळ|बैंगनी/.test(issue))
      return DIAGNOSE_CATALOG["onion_purple_blotch"] ?? null;
    if (/stemphylium/.test(issue)) return DIAGNOSE_CATALOG["onion_stemphylium_blight"] ?? null;
    if (/fusarium|basal/.test(issue)) return DIAGNOSE_CATALOG["onion_fusarium_basal_rot"] ?? null;
    if (/bulb\s*rot|neck\s*rot|root\s*rot|सड/.test(issue))
      return DIAGNOSE_CATALOG["onion_bulb_rot"] ?? null;
    if (/thrip/.test(issue)) return DIAGNOSE_CATALOG["onion_thrips"] ?? null;
    if (/tip\s*burn|nutrient/.test(issue) || issueType === "nutrient")
      return DIAGNOSE_CATALOG["onion_tip_burn"] ?? null;
  }
  if (crop.includes("tomato") || crop.includes("टोमॅटो") || crop.includes("टमाटर")) {
    if (/late/.test(issue)) return DIAGNOSE_CATALOG["tomato_late_blight"] ?? null;
    if (/early|blight|spot/.test(issue)) return DIAGNOSE_CATALOG["tomato_early_blight"] ?? null;
  }
  if (crop.includes("potato") || crop.includes("बटाटा") || crop.includes("आलू")) {
    if (/late/.test(issue)) return DIAGNOSE_CATALOG["potato_late_blight"] ?? null;
    if (/early|blight/.test(issue)) return DIAGNOSE_CATALOG["potato_early_blight"] ?? null;
  }
  if (crop.includes("grape") || crop.includes("द्राक्ष") || crop.includes("अंगूर")) {
    if (/downy|केवडा/.test(issue)) return DIAGNOSE_CATALOG["grape_downy_mildew"] ?? null;
    if (/powdery|भुरी/.test(issue)) return DIAGNOSE_CATALOG["grape_powdery_mildew"] ?? null;
  }
  if (crop.includes("wheat") || crop.includes("गहू") || crop.includes("गेहूँ")) {
    if (/rust|तांबेरा|रतुआ/.test(issue)) return DIAGNOSE_CATALOG["wheat_yellow_rust"] ?? null;
  }
  if (
    crop.includes("paddy") ||
    crop.includes("rice") ||
    crop.includes("भात") ||
    crop.includes("धान")
  ) {
    if (/blast/.test(issue)) return DIAGNOSE_CATALOG["paddy_blast"] ?? null;
  }
  if (crop.includes("pomegranate") || crop.includes("डाळिंब") || crop.includes("अनार")) {
    if (/bacter|blight|telya|तेल्या/.test(issue))
      return DIAGNOSE_CATALOG["pomegranate_bacterial_blight"] ?? null;
  }
  if (crop.includes("chilli") || crop.includes("मिरची") || crop.includes("मिर्च")) {
    if (/anthrac|rot/.test(issue)) return DIAGNOSE_CATALOG["chilli_anthracnose"] ?? null;
  }
  if (crop.includes("cotton") || crop.includes("कापूस") || crop.includes("कपास")) {
    if (/bollworm|caterpillar|larva/.test(issue))
      return DIAGNOSE_CATALOG["cotton_bollworm"] ?? null;
    if (/thrip|whitefly|aphid|sucking/.test(issue))
      return DIAGNOSE_CATALOG["cotton_thrips_whitefly"] ?? null;
  }
  if (
    crop.includes("maize") ||
    crop.includes("corn") ||
    crop.includes("मका") ||
    crop.includes("मक्का")
  ) {
    if (/armyworm|borer|caterpillar/.test(issue))
      return DIAGNOSE_CATALOG["maize_fall_armyworm"] ?? null;
  }
  if (crop.includes("groundnut") || crop.includes("भुईमूग") || crop.includes("मूंगफली")) {
    if (/tikka|spot/.test(issue)) return DIAGNOSE_CATALOG["groundnut_tikka_leaf_spot"] ?? null;
  }

  return null;
}

/**
 * Deterministic Stage 2 builder:
 * Given the LLM's visual classification + verified catalog entry, builds the final
 * prescription payload strictly from the curated catalog (ZERO LLM-invented brands or % ratios).
 */
export function applyCatalogToPlan(params: {
  entry: CanonicalIssueEntry;
  lang: Lang;
  cropDetected: string;
  confidencePct: number;
  severity: StructuredDiagnosisPlan["severity"];
  plantPartVisible?: PlantPartVisible;
  visualEvidence?: string[];
  possibleMatches?: { issueId?: string; label: string }[];
  llmShortVerdict?: string | null;
}): StructuredDiagnosisPlan {
  const { entry, lang } = params;
  const part = params.plantPartVisible;

  // Anti-hallucination rule: NEVER diagnose soil/root/bulb rot with high confidence from leaf-only view!
  let adjustedConfidence = Math.max(0, Math.min(95, Math.round(params.confidencePct)));
  let adjustedEvidence = params.visualEvidence?.slice(0, 3) ?? [];
  const rootNeckHidden =
    Boolean(entry.requiresRootOrNeckVisible) &&
    (part === "leaf_blade" || part === "leaf_tip" || part === "whole_plant");

  if (rootNeckHidden && adjustedConfidence > 68) {
    adjustedConfidence = 66;
    if (!adjustedEvidence.some((e) => /neck|base|root/i.test(e))) {
      adjustedEvidence = [...adjustedEvidence.slice(0, 2), "Base/neck not visible in photo"];
    }
  }

  const isLow = adjustedConfidence < 60;
  const cropName = params.cropDetected.trim() || entry.cropLabel[lang];
  const isWaxyCrop = WAXY_CROP_IDS.has(entry.cropId.toLowerCase());
  const companionText =
    entry.applicationType === "foliar_spray"
      ? (entry.companionNote?.[lang] ?? (isWaxyCrop ? WAXY_STICKER_NOTE[lang] : null))
      : null;

  return {
    isValidPlantPhoto: true,
    canonicalIssueId: entry.id,
    applicationType: entry.applicationType,
    ...(part ? { plantPartVisible: part } : {}),
    visualEvidence: adjustedEvidence,
    possibleMatches: (params.possibleMatches ?? []).slice(0, 2),
    cropDetected: cropName,
    issueName: entry.issueName[lang],
    issueType: entry.issueType,
    confidencePct: adjustedConfidence,
    severity: entry.issueType === "healthy" ? "none" : params.severity,
    urgency:
      entry.issueType === "healthy"
        ? "monitor"
        : params.severity === "severe"
          ? "act_today"
          : "treat_soon",
    summarySimple:
      (params.llmShortVerdict && params.llmShortVerdict.trim().length > 0
        ? params.llmShortVerdict.trim()
        : entry.summaryDefault[lang]) || entry.summaryDefault[lang],
    whyThisHappened: entry.whyThisHappened[lang],
    nonSprayFix: entry.nonSprayFix[lang].slice(0, 3),
    chemicalProducts: isLow ? [] : entry.chemicalProducts.map((p) => ({ ...p })),
    organicProducts: isLow ? [] : entry.organicProducts.map((p) => ({ ...p })),
    companionNote: isLow ? null : companionText,
    pestCheckNote: isLow ? null : (entry.pestCheckNote?.[lang] ?? null),
    mixAndSpraySteps: isLow ? [] : entry.mixAndSpraySteps[lang].slice(0, 3),
    safetyTips: [entry.safetyNote[lang]],
  };
}

const TARGET_NOTE_I18N: Readonly<Record<string, Record<Lang, string>>> = {
  "Amistar Top": {
    en: "Dual-action control for active leaf spots and blights.",
    mr: "पानांवरील डाग व करप्यावर प्रभावी आंतरप्रवाही उपाय.",
    hi: "पत्तियों के धब्बों और झुलसा पर असरदार दवा।",
  },
  Custodia: {
    en: "Stops spreading fungal blight across leaves.",
    mr: "पानांवर पसरणारा करपा लवकर थांबवते.",
    hi: "पत्तियों पर फैलते झुलसा को रोकती है।",
  },
  "Indofil M-45": {
    en: "Affordable protective barrier against fungal spores.",
    mr: "बुरशी वाढू नये म्हणून किफायतशीर संरक्षक फवारणी.",
    hi: "फफूंद रोकने के लिए किफ़ायती सुरक्षात्मक छिड़काव।",
  },
  Kavach: {
    en: "Protective contact spray for leaf blight and mildew.",
    mr: "करपा व बुरशीसाठी संरक्षक स्पर्शजन्य फवारणी.",
    hi: "झुलसा और फफूंद के लिए स्पर्शजन्य छिड़काव।",
  },
  "Ridomil Gold": {
    en: "Targeted control for downy mildew and late blight.",
    mr: "केवडा व उशिराच्या करप्यावर अचूक उपाय.",
    hi: "डाउनी मिल्ड्यू और पछेती झुलसा पर असरदार दवा।",
  },
  "Blitox-50": {
    en: "Protects against bacterial spots and rots.",
    mr: "जिवाणूजन्य डाग व सड यापासून संरक्षण देते.",
    hi: "जीवाणु धब्बे और सड़न से बचाती है।",
  },
  Bavistin: {
    en: "Soil drench protecting root and bulb neck zone.",
    mr: "मुळ व कांद्याच्या मानेजवळ सड रोखणारी आळवणी.",
    hi: "जड़ और कंद गर्दन में सड़न रोकने की ड्रेन्च दवा।",
  },
  Saaf: {
    en: "Dual-action collar and root rot drench.",
    mr: "खोड व मूळकूज रोखण्यासाठी दुहेरी आळवणी.",
    hi: "तना और जड़ सड़न रोकने की दोहरी ड्रेन्च दवा।",
  },
  Tilt: {
    en: "Systemic control for cereal rusts and sheath blight.",
    mr: "तांबेरा व पानावरील करप्यावर प्रभावी उपाय.",
    hi: "रतुआ और झुलसा रोग पर असरदार दवा।",
  },
  Score: {
    en: "Curative systemic spray for anthracnose and leaf spots.",
    mr: "फळसड व पानांवरील डागांवर प्रभावी फवारणी.",
    hi: "फल सड़न और धब्बों पर असरदार छिड़काव।",
  },
  Folicur: {
    en: "Systemic protection against rust and powdery mildew.",
    mr: "तांबेरा व भुरीपासून संरक्षण देते.",
    hi: "रतुआ और पाउडरी मिल्ड्यू से बचाव।",
  },
  Confidor: {
    en: "Controls sucking pests like thrips, aphids, and whitefly.",
    mr: "थ्रिप्स, मावा व पांढऱ्या माशीवर नियंत्रण ठेवते.",
    hi: "थ्रिप्स, माहू और सफ़ेद मक्खी को रोकती है।",
  },
  Coragen: {
    en: "Effective against caterpillars, bollworms, and armyworm.",
    mr: "बोंडअळी व लष्करी अळीवर प्रभावी उपाय.",
    hi: "सुंडी और लश्करी इल्ली पर असरदार दवा।",
  },
  "Trichoderma viride": {
    en: "Beneficial fungus suppressing soil-borne root and bulb rots.",
    mr: "जमिनीतील मूळकूज व सड रोखणारी जैविक बुरशी.",
    hi: "मिट्टी की जड़ सड़न रोकने वाली जैविक फफूंद।",
  },
  "Pseudomonas fluorescens": {
    en: "Beneficial bacteria protecting roots and foliage naturally.",
    mr: "नैसर्गिक पद्धतीने मुळे व पानांचे रक्षण करते.",
    hi: "प्राकृतिक तरीके से जड़ व पत्तियों की रक्षा।",
  },
  "Neem Oil (Azadirachtin)": {
    en: "Organic repellent for sucking pests and mild fungal pressure.",
    mr: "रसशोषक कीड व सौम्य बुरशीसाठी सेंद्रिय उपाय.",
    hi: "रस चूसक कीट और हल्की फफूंद का जैविक उपाय।",
  },
  "Beauveria bassiana": {
    en: "Biological control against thrips, mites, and larvae.",
    mr: "थ्रिप्स, कोळी व अळ्यांसाठी जैविक नियंत्रण.",
    hi: "थ्रिप्स, माइट्स और सुंडी पर जैविक असर।",
  },
  "Bacillus subtilis": {
    en: "Bio-protectant limiting foliar fungal and bacterial spots.",
    mr: "बुरशी व जिवाणूंचे डाग रोखणारे जैविक रक्षण.",
    hi: "फफूंद व जीवाणु धब्बे रोकने वाला जैविक उपाय।",
  },
};

export function localizeProductForLang(
  product: StructuredSprayProduct,
  lang: Lang,
): StructuredSprayProduct {
  const modeTag = localizeModeTag(product.modeTag ?? null, lang) ?? product.modeTag ?? null;
  const targetNote =
    TARGET_NOTE_I18N[product.name]?.[lang] ??
    TARGET_NOTE_I18N[product.activeIngredient]?.[lang] ??
    product.targetNote;
  return {
    ...product,
    modeTag,
    targetNote,
  };
}

/**
 * Dynamically re-projects a cached or saved diagnosis plan into the user's CURRENT
 * live app language (`en` | `mr` | `hi`) in 0ms with ZERO extra API calls!
 */
export function reprojectPlanForLang(
  plan: StructuredDiagnosisPlan,
  lang: Lang,
): StructuredDiagnosisPlan {
  const entry = resolveCatalogEntry(
    plan.canonicalIssueId ?? null,
    plan.cropDetected,
    plan.issueName,
    plan.issueType,
  );
  if (!entry) {
    return {
      ...plan,
      cropDetected: localizeCropLabel(plan.cropDetected, lang),
      chemicalProducts: plan.chemicalProducts.map((p) => localizeProductForLang(p, lang)),
      organicProducts: plan.organicProducts.map((p) => localizeProductForLang(p, lang)),
    };
  }

  const isLow = plan.confidencePct < 60;
  const isWaxyCrop = WAXY_CROP_IDS.has(entry.cropId.toLowerCase());
  const companionText =
    entry.applicationType === "foliar_spray"
      ? (entry.companionNote?.[lang] ?? (isWaxyCrop ? WAXY_STICKER_NOTE[lang] : null))
      : null;

  return {
    ...plan,
    cropDetected: localizeCropLabel(plan.cropDetected || entry.cropId, lang),
    issueName: entry.issueName[lang],
    summarySimple: entry.summaryDefault[lang],
    whyThisHappened: entry.whyThisHappened[lang],
    nonSprayFix: entry.nonSprayFix[lang].slice(0, 3),
    chemicalProducts: isLow
      ? []
      : entry.chemicalProducts.map((p) => localizeProductForLang({ ...p }, lang)),
    organicProducts: isLow
      ? []
      : entry.organicProducts.map((p) => localizeProductForLang({ ...p }, lang)),
    companionNote: isLow ? null : companionText,
    pestCheckNote: isLow ? null : (entry.pestCheckNote?.[lang] ?? null),
    mixAndSpraySteps: isLow ? [] : entry.mixAndSpraySteps[lang].slice(0, 3),
    safetyTips: [entry.safetyNote[lang]],
  };
}
