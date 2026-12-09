import type { Lang } from "./crops";

const HAS_DEVANAGARI = /[\u0900-\u097F]/;

type PatternRule = {
  test: RegExp;
  mr: string;
  hi: string;
};

/**
 * Pure client-side presentation rules for displaying saved English diagnosis items
 * in natural everyday Marathi / Hindi when the user switches app language.
 * Never invents clinical advice; preserves scientific/fungicide product names.
 */
const DIAGNOSIS_DISPLAY_RULES: readonly PatternRule[] = [
  // Symptoms
  {
    test: /(large|dark|brown|black).*(necrotic|dead|blight|lesion|patch|spot).*leaf|leaves/i,
    mr: "पानांवर मोठे तपकिरी किंवा काळसर वाळलेले डाग दिसतात.",
    hi: "पत्तों पर बड़े भूरे या काले सूखे धब्बे दिख रहे हैं।",
  },
  {
    test: /(yellow|chlorosis).*(surround|around|halo|dead tissue|patch|spot|margin|edge)/i,
    mr: "वाळलेल्या डागांच्या कडेला पान पिवळे पडले आहे.",
    hi: "सूखे धब्बों के किनारे पत्ते पीले पड़ रहे हैं।",
  },
  {
    test: /(wilt|dry|droop|shriv).*(older|lower|bottom).*leaf|leaves/i,
    mr: "खालची जुनी पाने कोमेजून वाळत चालली आहेत.",
    hi: "नीचे के पुराने पत्ते मुरझाकर सूख रहे हैं।",
  },
  {
    test: /concentric|target[- ]like|bullseye|ring.*spot/i,
    mr: "पानांवर वर्तुळाकार तपकिरी डाग (ठिपके) दिसत आहेत.",
    hi: "पत्तों पर गोल घेरेदार भूरे धब्बे दिख रहे हैं।",
  },
  {
    test: /water[- ]soaked|wet.*lesion|soft.*rot|ooz/i,
    mr: "पानांवर किंवा खोडावर ओलसर, कुजल्यासारखे डाग दिसत आहेत.",
    hi: "पत्तों या तने पर गीले और सड़न जैसे धब्बे दिख रहे हैं।",
  },
  {
    test: /white.*powder|powdery|mildew|fuzzy|mold|mould|fungal growth/i,
    mr: "पानांवर पांढरट बुरशीसारखा थर दिसत आहे.",
    hi: "पत्तों पर सफ़ेद पाउडर जैसी फफूंद जम रही है।",
  },
  {
    test: /rust|orange|reddish.*pustule|brown.*powder/i,
    mr: "पानांवर तांबूस किंवा नारंगी रंगाचे तांबेरासारखे डाग आहेत.",
    hi: "पत्तों पर भूरे-नारंगी रंग के रस्ट (गेरुआ) जैसे धब्बे हैं।",
  },
  {
    test: /curl|crinkl|distort|cupp|mosaic|mottl/i,
    mr: "पाने वाकडी होऊन आकसली आहेत किंवा रंग पिवळसर-हिरवा दिसतोय.",
    hi: "पत्ते मुड़कर सिकुड़ रहे हैं या उन पर पीला-हरा चित्तीदार रंग दिख रहा है।",
  },
  {
    test: /hole|chew|bore|tunnel|larva|caterpillar|insect|aphid|thrip|mite|whitefly/i,
    mr: "किडीमुळे पानांना छिद्रे पडली आहेत किंवा पाने कुरतडली आहेत.",
    hi: "कीटों की वजह से पत्तों में छेद हो गए हैं या पत्ते कुतरे हुए हैं।",
  },
  {
    test: /yellow|chlorosis/i,
    mr: "पाने पिवळी पडताना दिसत आहेत.",
    hi: "पत्ते पीले पड़ते दिख रहे हैं।",
  },
  {
    test: /wilt|droop|drying/i,
    mr: "झाडाची पाने कोमेजून वाळत आहेत.",
    hi: "पौधे के पत्ते मुरझाकर सूख रहे हैं।",
  },
  {
    test: /spot|patch|lesion|blight|necrosis/i,
    mr: "पानांवर तपकिरी किंवा काळसर डाग दिसत आहेत.",
    hi: "पत्तों पर भूरे या काले धब्बे दिख रहे हैं।",
  },

  // Explanations / Why it happens
  {
    test: /(brown|dark|necrotic).*patch.*yellow.*pathogen|attack.*leaf tissue|fungal|bacterial.*infection|spread.*humid/i,
    mr: "पानांवरील तपकिरी डाग आणि कडेचा पिवळेपणा पाहता बुरशी किंवा जिवाणूचा संसर्ग पानांच्या पेशींवर झाला असल्याचे दिसते. दमट हवामान व ओलाव्यामुळे हा रोग वेगाने पसरतो.",
    hi: "पत्तों के भूरे धब्बे और पीलापन बताता है कि फफूंद या बैक्टीरिया का असर पत्तों पर हो रहा है। नमी और उमस भरे मौसम में यह बीमारी तेज़ी से फैलती है।",
  },
  {
    test: /(pathogen|fungus|fungal|spores).*(humid|moisture|rain|wet|warm|dew)/i,
    mr: "दमट हवामान, पाऊस किंवा पानांवर जास्त काळ ओलावा राहिल्याने बुरशीचा संसर्ग झपाट्याने वाढतो.",
    hi: "नमी, बारिश या पत्तों पर लंबे समय तक गीलापन रहने से फफूंद की बीमारी तेज़ी से बढ़ती है।",
  },
  {
    test: /(bacteria|bacterial).*(splash|rain|wound|water|humid)/i,
    mr: "पावसाच्या थेंबांनी किंवा पाण्याच्या शिंतोड्याने जिवाणू एका पानावरून दुसऱ्या पानावर पसरतात.",
    hi: "बारिश या सिंचाई की छींटों से बैक्टीरिया एक पत्ते से दूसरे पत्ते पर फैलते हैं।",
  },
  {
    test: /(virus|viral).*(whitefly|aphid|thrip|vector|insect)/i,
    mr: "पांढरी माशी, मावा किंवा थ्रिप्ससारख्या रस शोषणाऱ्या किडींमुळे हा विषाणूजन्य रोग पसरतो.",
    hi: "सफ़ेद मक्खी, माहू या थ्रिप्स जैसे रस चूसने वाले कीटों से यह वायरस फैलता है।",
  },
  {
    test: /(nutrient|nitrogen|potassium|magnesium|iron|deficien)/i,
    mr: "जमिनीत अन्नद्रव्यांची कमतरता किंवा मुळांना अन्न शोषण्यास अडचण आल्यामुळे ही लक्षणे दिसू शकतात.",
    hi: "मिट्टी में पोषक तत्वों की कमी या जड़ों तक पोषण न पहुँचने से ऐसे लक्षण दिख सकते हैं।",
  },

  // Immediate actions & Prevention
  {
    test: /(remove|prune|destroy|burn|discard).*(infect|affect|diseas|damage|lower).*leaf|leaves|plant/i,
    mr: "रोगट व खराब झालेली पाने तोडून शेताबाहेर नेऊन नष्ट करा, जेणेकरून रोग पुढे पसरणार नाही.",
    hi: "बीमार और खराब पत्तों को तोड़कर खेत से दूर नष्ट करें ताकि बीमारी आगे न फैले।",
  },
  {
    test: /(avoid|reduce|stop).*(overhead|sprinkler|wet.*foliage|wet.*leaf|wet.*leaves)|water.*base|drip/i,
    mr: "वरून पाणी देणे (फवारा/स्प्रिंकलर) टाळा; मुळांशी किंवा ठिबकने सकाळी पाणी द्या म्हणजे पाने कोरडी राहतील.",
    hi: "ऊपर से सिंचाई करने से बचें; सुबह जड़ों के पास या ड्रिप से पानी दें ताकि पत्ते सूखे रहें।",
  },
  {
    test: /crop rotation|rotate.*crop|non-host/i,
    mr: "पुढच्या हंगामात त्याच जागी तेच पीक घेऊ नका — पीक फेरपालट केल्याने मातीतील रोगजंतू कमी होतात.",
    hi: "अगले सीजन में उसी खेत में वही फसल न लगाएँ — फसल चक्र अपनाने से मिट्टी में बीमारी के जीवाणु कम होते हैं।",
  },
  {
    test: /(spacing|air ?flow|air circulation|ventilation|crowding)/i,
    mr: "झाडांमध्ये पुरेसे अंतर ठेवा आणि हवा खेळती राहील याची काळजी घ्या, त्यामुळे ओलावा साचणार नाही.",
    hi: "पौधों के बीच सही दूरी रखें ताकि हवा आसानी से बह सके और नमी न जमे।",
  },
  {
    test: /(drainage|waterlog|stagnant|standing water)/i,
    mr: "शेतात पाणी साचू देऊ नका — अतिरिक्त पाण्याचा निचरा होण्याची सोय करा.",
    hi: "खेत में पानी जमा न होने दें — फालतू पानी निकलने का सही रास्ता बनाएँ।",
  },
  {
    test: /(sanit|clean|tool|debris|weed|residue|stubble)/i,
    mr: "शेतातील तण व जुने पिकांचे अवशेष स्वच्छ करा आणि शेतीची अवजारे वापरण्याआधी साफ ठेवा.",
    hi: "खेत से खरपतवार और पुरानी फसल के अवशेष हटाएँ तथा औज़ार साफ रखें।",
  },
  {
    test: /(resistant|tolerant|certified|healthy).*(seed|variet|seedling|transplant)/i,
    mr: "पुढील लागवडीसाठी रोगप्रतिकारक वाण आणि प्रमाणित निरोगी बियाणे/रोपे वापरा.",
    hi: "अगली बुवाई के लिए रोग-रोधी किस्म और प्रमाणित स्वस्थ बीज/पौध इस्तेमाल करें।",
  },
  {
    test: /(kvk|agriculture officer|agronomist|expert|confirm|verify|label)/i,
    mr: "कोणतीही फवारणी करण्याआधी स्थानिक KVK किंवा कृषी अधिकाऱ्यांचा सल्ला घ्या आणि औषधाच्या लेबलवरील मात्रा पाळा.",
    hi: "कोई भी दवा छिड़कने से पहले स्थानीय KVK या कृषि अधिकारी से सलाह लें और लेबल पर लिखी मात्रा का पालन करें।",
  },
  {
    test: /(fungicide|spray|copper|mancozeb|azoxystrobin|neem|trichoderma)/i,
    mr: "रोगाची खात्री झाल्यावर तज्ज्ञांच्या सल्ल्याने शिफारस केलेली बुरशीनाशक किंवा जैविक फवारणी सकाळी/संध्याकाळी करा.",
    hi: "बीमारी की पुष्टि होने पर विशेषज्ञ की सलाह से सही फफूंदनाशी या जैविक दवा का छिड़काव सुबह या शाम करें।",
  },
  {
    test: /(fertiliz|nitrogen|balanced nutrition|compost|mulch)/i,
    mr: "संतुलित खत व्यवस्थापन ठेवा; जास्त नत्र (युरिया) टाळा आणि शक्य असल्यास आच्छादन (मल्चिंग) करा.",
    hi: "संतुलित खाद दें; ज़रूरत से ज़्यादा यूरिया न डालें और संभव हो तो मल्चिंग करें।",
  },

  // Monitoring ("पुढे लक्ष ठेवा")
  {
    test: /(spread|new|upper|young|adjacent|nearby|neighbour).*(leaf|leaves|plant|spot|lesion|symptom)/i,
    mr: "वरच्या नवीन पानांवर किंवा शेजारच्या झाडांवर नवीन डाग वाढताहेत का ते रोज पहा.",
    hi: "ऊपर के नए पत्तों या पास के पौधों पर नए धब्बे बढ़ रहे हैं या नहीं, रोज़ देखते रहें।",
  },
  {
    test: /(rain|humid|dew|weather|wet spell|after rain)/i,
    mr: "पाऊस पडल्यानंतर किंवा धुके/दव जास्त असल्यास 2–3 दिवस पिकाची खास पाहणी करा.",
    hi: "बारिश या ज़्यादा नमी/ओस के बाद अगले 2–3 दिन फसल पर खास नज़र रखें।",
  },
  {
    test: /(stem|fruit|pod|tuber|bulb|collar|root).*(rot|lesion|spot|canker|damage)/i,
    mr: "खोड, फळे किंवा कंदांवर डाग किंवा कुजण्याची लक्षणे दिसताहेत का ते तपासा.",
    hi: "तने, फल या कंद पर धब्बे या सड़न के निशान तो नहीं आ रहे, इसकी जाँच करें।",
  },
  {
    test: /(recovery|new growth|improv|after.*spray|5.?7 days|7.?10 days|weekly)/i,
    mr: "उपाय केल्यानंतर 5–7 दिवसांत नवीन येणारी पाने निरोगी आहेत का ते तपासा.",
    hi: "उपचार के 5–7 दिन बाद निकलने वाले नए पत्ते स्वस्थ हैं या नहीं, इस पर ध्यान दें।",
  },
  {
    test: /(insect|pest|whitefly|aphid|thrip|mite|larva|underside)/i,
    mr: "पानांच्या खालच्या बाजूला रस शोषणाऱ्या किडी किंवा अळ्या वाढत नाहीत ना ते तपासा.",
    hi: "पत्तों के निचले हिस्से में कीट, माहू या लार्वा तो नहीं बढ़ रहे, नियमित देखें।",
  },
  {
    test: /(soil|moisture|drain|wilt|yellow)/i,
    mr: "जमिनीतील ओलावा आणि पानांचा रंग याकडे दर 2–3 दिवसांनी लक्ष ठेवा.",
    hi: "मिट्टी की नमी और पत्तों के रंग पर हर 2–3 दिन में नज़र रखें।",
  },
];

/**
 * Localizes a single diagnosis text line for display when viewing an earlier
 * English diagnosis while Marathi or Hindi is active.
 */
export function localizeDiagnosisText(text: string, lang: Lang): string {
  const trimmed = text.trim();
  if (!trimmed || lang === "en" || HAS_DEVANAGARI.test(trimmed)) {
    return text;
  }

  for (const rule of DIAGNOSIS_DISPLAY_RULES) {
    if (rule.test.test(trimmed)) {
      return rule[lang];
    }
  }

  // Fallback for unmatched English bullet/paragraph so Marathi/Hindi screens
  // never show jarring raw English filler blocks.
  if (trimmed.length > 90) {
    return lang === "mr"
      ? "पानांवरील डाग व बदलांनुसार पिकावर ताण किंवा रोगाचा प्रादुर्भाव दिसतो. अचूक उपचारासाठी पिकाची पाहणी करून स्थानिक KVK किंवा कृषी सल्लागाराचा सल्ला घ्या."
      : "पत्तों के धब्बे और बदलाव फसल में बीमारी या तनाव का संकेत दे रहे हैं। सही इलाज के लिए खेत की जाँच कर स्थानीय KVK या कृषि विशेषज्ञ से सलाह लें।";
  }

  return text;
}

export function localizeDiagnosisList(items: string[], lang: Lang): string[] {
  if (lang === "en" || items.length === 0) return items;

  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of items) {
    const localized = localizeDiagnosisText(raw, lang);
    if (!seen.has(localized)) {
      seen.add(localized);
      out.push(localized);
    }
  }

  return out;
}
