import type { Lang } from "@/lib/crops";

export type SeasonalGuideItem = {
  id: string;
  cropId: string;
  cropLabel: Record<Lang, string>;
  issue: Record<Lang, string>;
  shortHint: Record<Lang, string>;
  lookFor: Record<Lang, string[]>;
  dotTone: "amber" | "rose" | "emerald";
};

/**
 * Static educational seasonal reference guide — NOT live outbreak alerts.
 * Helps farmers know what visual signs to check before snapping a leaf photo.
 */
export const COMMON_CROP_ISSUES: readonly SeasonalGuideItem[] = [
  {
    id: "onion-purple-blotch",
    cropId: "onion",
    cropLabel: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    issue: { en: "Purple Blotch", mr: "जांभळा करपा", hi: "बैंगनी धब्बा" },
    shortHint: { en: "Dark ring spots", mr: "काळसर डाग", hi: "गहरे गोल धब्बे" },
    lookFor: {
      en: [
        "Small sunken white spots turning purple-brown",
        "Yellow halo around older leaf lesions",
        "Faster spread after humid nights and dew",
      ],
      mr: [
        "पातीवर पांढरट ठिपके जांभळे-तपकिरी होतात",
        "डागांच्या कडेला पिवळी किनार दिसते",
        "दमट हवा व दवानंतर झपाट्याने वाढतो",
      ],
      hi: [
        "पत्तियों पर सफ़ेद दाग बैंगनी-भूरे हो जाते हैं",
        "पुराने धब्बों के किनारे पीला घेरा दिखता है",
        "उमस भरी रात और ओस के बाद तेज़ी से फैलता है",
      ],
    },
    dotTone: "amber",
  },
  {
    id: "tomato-early-blight",
    cropId: "tomato",
    cropLabel: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
    issue: { en: "Early Blight", mr: "लवकर येणारा करपा", hi: "अगेती झुलसा" },
    shortHint: { en: "Concentric rings", mr: "वर्तुळाकार डाग", hi: "गोल छल्लेदार धब्बे" },
    lookFor: {
      en: [
        "Target-like brown rings on lower older leaves",
        "Yellowing leaf edges that dry upward",
        "Can reach stems or fruit shoulders if ignored",
      ],
      mr: [
        "खालच्या जुन्या पानांवर वर्तुळाकार तपकिरी डाग",
        "पानांच्या कडा पिवळ्या पडून वाळतात",
        "दुर्लक्ष केल्यास खोड व फळांवर डाग येतात",
      ],
      hi: [
        "नीचे की पुरानी पत्तियों पर गोल भूरे छल्ले",
        "पत्तियों के किनारे पीले पड़कर सूखने लगते हैं",
        "अनदेखा करने पर तने व फल तक फैल सकता है",
      ],
    },
    dotTone: "rose",
  },
  {
    id: "grapes-downy-mildew",
    cropId: "grapes",
    cropLabel: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
    issue: { en: "Downy Mildew", mr: "केवडा (डाऊनी)", hi: "डाउनी मिल्ड्यू" },
    shortHint: { en: "Oil spots on leaf", mr: "पानांवर तेलकट डाग", hi: "पत्ते पर तैलीय धब्बे" },
    lookFor: {
      en: [
        "Pale yellow oil-like spots on upper leaf side",
        "White fuzzy growth directly underneath",
        "Common during cool, wet, or foggy mornings",
      ],
      mr: [
        "पानांच्या वरच्या बाजूला पिवळसर तेलकट डाग",
        "खालच्या बाजूला पांढरट बुरशीची वाढ",
        "थंड, ढगाळ किंवा धुक्याच्या सकाळी वाढतो",
      ],
      hi: [
        "पत्ते के ऊपर हल्के पीले तैलीय धब्बे",
        "निचली सतह पर सफ़ेद रुई जैसी फफूंद",
        "ठंडी, नम और कोहरे वाली सुबह में आम है",
      ],
    },
    dotTone: "amber",
  },
  {
    id: "wheat-yellow-rust",
    cropId: "wheat",
    cropLabel: { en: "Wheat", mr: "गहू", hi: "गेहूँ" },
    issue: { en: "Yellow Rust", mr: "पिवळा तांबेरा", hi: "पीला रतुआ" },
    shortHint: { en: "Yellow powder lines", mr: "पिवळ्या रेषा", hi: "पीली पाउडर धारियाँ" },
    lookFor: {
      en: [
        "Yellow-orange powdery stripes along leaf veins",
        "Powdery dust rubs off on fingers when touched",
        "Check shaded cooler patches first",
      ],
      mr: [
        "पानांच्या शिरांवर पिवळसर-नारंगी पावडरी रेषा",
        "बोट लावल्यास पिवळी भुकटी लागते",
        "सावलीच्या थंड भागात आधी तपासा",
      ],
      hi: [
        "पत्ती की नसों पर पीली-नारंगी पाउडर धारियाँ",
        "छूने पर उंगली पर पीला पाउडर लगता है",
        "पहले छाया वाले ठंडे हिस्से देखें",
      ],
    },
    dotTone: "amber",
  },
  {
    id: "soybean-yellow-mosaic",
    cropId: "soyabean",
    cropLabel: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
    issue: { en: "Yellow Mosaic", mr: "पिवळा मोझॅक", hi: "पीला मोज़ेक" },
    shortHint: { en: "Mottled yellow leaf", mr: "पिवळे-हिरवे ठिपके", hi: "पीले-हरे धब्बे" },
    lookFor: {
      en: [
        "Irregular green and bright yellow leaf patches",
        "Spread by whiteflies — check leaf underside",
        "Sprays do not cure virus; control vector early",
      ],
      mr: [
        "पानांवर हिरवे आणि चमकदार पिवळे पट्टे",
        "पांढऱ्या माशीमुळे पसरतो — पानाखाली पहा",
        "विषाणू फवारणीने बरा होत नाही; किड नियंत्रण करा",
      ],
      hi: [
        "पत्तियों पर अनियमित हरे और चमकीले पीले चकत्ते",
        "सफ़ेद मक्खी से फैलता है — पत्ते के नीचे देखें",
        "वायरस स्प्रे से ठीक नहीं होता; कीट नियंत्रित करें",
      ],
    },
    dotTone: "rose",
  },
  {
    id: "cotton-bollworm-damage",
    cropId: "cotton",
    cropLabel: { en: "Cotton", mr: "कापूस", hi: "कपास" },
    issue: { en: "Leaf Curl / Thrips", mr: "पाने गुंडाळणे / थ्रिप्स", hi: "पत्ता मोड़ / थ्रिप्स" },
    shortHint: { en: "Curled shiny edges", mr: "चमकदार वाकडी पाने", hi: "मुड़े चमकदार पत्ते" },
    lookFor: {
      en: [
        "Upward curling and silvery sheen on leaves",
        "Tiny pale insects under young top leaves",
        "Often worsens during dry warm spells",
      ],
      mr: [
        "पाने वरच्या बाजूला वाकडी व चकचकीत होतात",
        "कोवळ्या शेंड्याच्या पानाखाली बारीक किडी",
        "कोरड्या व उष्ण हवामानात जास्त वाढतो",
      ],
      hi: [
        "पत्तियाँ ऊपर मुड़कर चाँदी जैसी चमकती हैं",
        "ऊपर के कोमल पत्तों के नीचे बारीक कीट",
        "सूखे और गर्म मौसम में तेज़ बढ़ता है",
      ],
    },
    dotTone: "amber",
  },
  {
    id: "chilli-leaf-curl",
    cropId: "chilli",
    cropLabel: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
    issue: { en: "Leaf Curl", mr: "चुरडा मुरडा", hi: "पत्ती मरोड़" },
    shortHint: { en: "Boat-shaped leaves", mr: "चुरगळलेली पाने", hi: "मुड़ी छोटी पत्तियाँ" },
    lookFor: {
      en: [
        "Leaves curl sharply upward or downward",
        "Stunted shoots with fewer flowers",
        "Inspect underside for mites and whiteflies",
      ],
      mr: [
        "पाने वर किंवा खाली तीव्रपणे चुरगळतात",
        "वाढ खुंटते व फुले कमी येतात",
        "पानांच्या खाली कोळी व पांढरी माशी तपासा",
      ],
      hi: [
        "पत्तियाँ तेज़ी से ऊपर या नीचे मुड़ जाती हैं",
        "पौधे छोटे रह जाते हैं और फूल कम आते हैं",
        "निचली सतह पर माइट्स व सफ़ेद मक्खी जाँचें",
      ],
    },
    dotTone: "rose",
  },
  {
    id: "potato-late-blight",
    cropId: "potato",
    cropLabel: { en: "Potato", mr: "बटाटा", hi: "आलू" },
    issue: { en: "Late Blight", mr: "उशिरा येणारा करपा", hi: "पछेती झुलसा" },
    shortHint: { en: "Water-soaked edges", mr: "ओलसर काळसर कडा", hi: "गीले काले किनारे" },
    lookFor: {
      en: [
        "Dark water-soaked patches starting at leaf tips",
        "Faint white ring underneath in damp weather",
        "Spreads very fast during cool wet spells",
      ],
      mr: [
        "पानांच्या टोकापासून ओलसर काळसर डाग",
        "दमट हवेत पानाखाली पांढरट वलय दिसते",
        "थंड व पावसाळी हवामानात वेगाने पसरतो",
      ],
      hi: [
        "पत्ते की नोक से गीले काले धब्बे शुरू होते हैं",
        "नमी में नीचे हल्का सफ़ेद घेरा दिखता है",
        "ठंडे व गीले मौसम में बहुत तेज़ फैलता है",
      ],
    },
    dotTone: "rose",
  },
];

export function getPrioritizedGuideItems(selectedCropId: string | null): SeasonalGuideItem[] {
  if (!selectedCropId) return [...COMMON_CROP_ISSUES];
  const matched = COMMON_CROP_ISSUES.filter((item) => item.cropId === selectedCropId);
  const others = COMMON_CROP_ISSUES.filter((item) => item.cropId !== selectedCropId);
  return [...matched, ...others];
}
