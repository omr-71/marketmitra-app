import type { Lang } from "./crops";
import type { VehicleTypeId } from "./transport";

type LocalizedName = { en: string; mr: string; hi: string };

function normKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Canonical Indian states (mr & hi). */
const STATE_NAMES: Record<string, LocalizedName> = {
  maharashtra: { en: "Maharashtra", mr: "महाराष्ट्र", hi: "महाराष्ट्र" },
  gujarat: { en: "Gujarat", mr: "गुजरात", hi: "गुजरात" },
  "madhya pradesh": { en: "Madhya Pradesh", mr: "मध्य प्रदेश", hi: "मध्य प्रदेश" },
  rajasthan: { en: "Rajasthan", mr: "राजस्थान", hi: "राजस्थान" },
  karnataka: { en: "Karnataka", mr: "कर्नाटक", hi: "कर्नाटक" },
  "uttar pradesh": { en: "Uttar Pradesh", mr: "उत्तर प्रदेश", hi: "उत्तर प्रदेश" },
  punjab: { en: "Punjab", mr: "पंजाब", hi: "पंजाब" },
  haryana: { en: "Haryana", mr: "हरियाणा", hi: "हरियाणा" },
  bihar: { en: "Bihar", mr: "बिहार", hi: "बिहार" },
  telangana: { en: "Telangana", mr: "तेलंगणा", hi: "तेलंगाना" },
  "andhra pradesh": { en: "Andhra Pradesh", mr: "आंध्र प्रदेश", hi: "आंध्र प्रदेश" },
  "tamil nadu": { en: "Tamil Nadu", mr: "तामिळनाडू", hi: "तमिलनाडु" },
  "west bengal": { en: "West Bengal", mr: "पश्चिम बंगाल", hi: "पश्चिम बंगाल" },
  chhattisgarh: { en: "Chhattisgarh", mr: "छत्तीसगड", hi: "छत्तीसगढ़" },
  chattisgarh: { en: "Chhattisgarh", mr: "छत्तीसगड", hi: "छत्तीसगढ़" },
  odisha: { en: "Odisha", mr: "ओडिशा", hi: "ओडिशा" },
  kerala: { en: "Kerala", mr: "केरळ", hi: "केरल" },
  jharkhand: { en: "Jharkhand", mr: "झारखंड", hi: "झारखंड" },
  assam: { en: "Assam", mr: "आसाम", hi: "असम" },
  "himachal pradesh": { en: "Himachal Pradesh", mr: "हिमाचल प्रदेश", hi: "हिमाचल प्रदेश" },
  uttarakhand: { en: "Uttarakhand", mr: "उत्तराखंड", hi: "उत्तराखंड" },
  uttrakhand: { en: "Uttarakhand", mr: "उत्तराखंड", hi: "उत्तराखंड" },
  goa: { en: "Goa", mr: "गोवा", hi: "गोवा" },
  "nct of delhi": { en: "Delhi", mr: "दिल्ली", hi: "दिल्ली" },
  delhi: { en: "Delhi", mr: "दिल्ली", hi: "दिल्ली" },
};

/** Major Maharashtra + Indian districts in English, Marathi, and Hindi. */
const DISTRICT_NAMES: Record<string, LocalizedName> = {
  // Maharashtra (all 36 + aliases)
  nashik: { en: "Nashik", mr: "नाशिक", hi: "नासिक" },
  nasik: { en: "Nashik", mr: "नाशिक", hi: "नासिक" },
  ahilyanagar: { en: "Ahilyanagar", mr: "अहिल्यानगर", hi: "अहिल्यानगर" },
  ahmednagar: { en: "Ahilyanagar", mr: "अहिल्यानगर", hi: "अहिल्यानगर" },
  ahmadnagar: { en: "Ahilyanagar", mr: "अहिल्यानगर", hi: "अहिल्यानगर" },
  pune: { en: "Pune", mr: "पुणे", hi: "पुणे" },
  jalgaon: { en: "Jalgaon", mr: "जळगाव", hi: "जलगांव" },
  dhule: { en: "Dhule", mr: "धुळे", hi: "धुले" },
  nandurbar: { en: "Nandurbar", mr: "नंदुरबार", hi: "नंदुरबार" },
  "chhatrapati sambhajinagar": {
    en: "Chhatrapati Sambhajinagar",
    mr: "छत्रपती संभाजीनगर",
    hi: "छत्रपति संभाजीनगर",
  },
  sambhajinagar: { en: "Chhatrapati Sambhajinagar", mr: "छत्रपती संभाजीनगर", hi: "छत्रपति संभाजीनगर" },
  aurangabad: { en: "Chhatrapati Sambhajinagar", mr: "छत्रपती संभाजीनगर", hi: "छत्रपति संभाजीनगर" },
  solapur: { en: "Solapur", mr: "सोलापूर", hi: "सोलापुर" },
  satara: { en: "Satara", mr: "सातारा", hi: "सतारा" },
  sangli: { en: "Sangli", mr: "सांगली", hi: "सांगली" },
  kolhapur: { en: "Kolhapur", mr: "कोल्हापूर", hi: "कोल्हापुर" },
  beed: { en: "Beed", mr: "बीड", hi: "बीड" },
  bid: { en: "Beed", mr: "बीड", hi: "बीड" },
  latur: { en: "Latur", mr: "लातूर", hi: "लातूर" },
  dharashiv: { en: "Dharashiv", mr: "धाराशिव", hi: "धाराशिव" },
  osmanabad: { en: "Dharashiv", mr: "धाराशिव", hi: "धाराशिव" },
  nanded: { en: "Nanded", mr: "नांदेड", hi: "नांदेड़" },
  parbhani: { en: "Parbhani", mr: "परभणी", hi: "परभणी" },
  hingoli: { en: "Hingoli", mr: "हिंगोली", hi: "हिंगोली" },
  jalna: { en: "Jalna", mr: "जालना", hi: "जालना" },
  buldhana: { en: "Buldhana", mr: "बुलढाणा", hi: "बुलढाणा" },
  buldana: { en: "Buldhana", mr: "बुलढाणा", hi: "बुलढाणा" },
  akola: { en: "Akola", mr: "अकोला", hi: "अकोला" },
  washim: { en: "Washim", mr: "वाशिम", hi: "वाशिम" },
  amravati: { en: "Amravati", mr: "अमरावती", hi: "अमरावती" },
  yavatmal: { en: "Yavatmal", mr: "यवतमाळ", hi: "यवतमाल" },
  wardha: { en: "Wardha", mr: "वर्धा", hi: "वर्धा" },
  nagpur: { en: "Nagpur", mr: "नागपूर", hi: "नागपुर" },
  bhandara: { en: "Bhandara", mr: "भंडारा", hi: "भंडारा" },
  gondia: { en: "Gondia", mr: "गोंदिया", hi: "गोंदिया" },
  gondiya: { en: "Gondia", mr: "गोंदिया", hi: "गोंदिया" },
  chandrapur: { en: "Chandrapur", mr: "चंद्रपूर", hi: "चंद्रपुर" },
  gadchiroli: { en: "Gadchiroli", mr: "गडचिरोली", hi: "गडचिरोली" },
  thane: { en: "Thane", mr: "ठाणे", hi: "ठाणे" },
  palghar: { en: "Palghar", mr: "पालघर", hi: "पालघर" },
  raigad: { en: "Raigad", mr: "रायगड", hi: "रायगढ़" },
  ratnagiri: { en: "Ratnagiri", mr: "रत्नागिरी", hi: "रत्नागिरी" },
  sindhudurg: { en: "Sindhudurg", mr: "सिंधुदुर्ग", hi: "सिंधुदुर्ग" },
  mumbai: { en: "Mumbai", mr: "मुंबई", hi: "मुंबई" },
  // Major other-state mandi districts
  indore: { en: "Indore", mr: "इंदूर", hi: "इंदौर" },
  ujjain: { en: "Ujjain", mr: "उज्जैन", hi: "उज्जैन" },
  neemuch: { en: "Neemuch", mr: "नीमच", hi: "नीमच" },
  mandsaur: { en: "Mandsaur", mr: "मंदसौर", hi: "मंदसौर" },
  bhopal: { en: "Bhopal", mr: "भोपाळ", hi: "भोपाल" },
  dewas: { en: "Dewas", mr: "देवास", hi: "देवास" },
  ratlam: { en: "Ratlam", mr: "रतलाम", hi: "रतलाम" },
  shajapur: { en: "Shajapur", mr: "शाजापूर", hi: "शाजापुर" },
  rajkot: { en: "Rajkot", mr: "राजकोट", hi: "राजकोट" },
  bhavnagar: { en: "Bhavnagar", mr: "भावनगर", hi: "भावनगर" },
  ahmedabad: { en: "Ahmedabad", mr: "अहमदाबाद", hi: "अहमदाबाद" },
  surat: { en: "Surat", mr: "सुरत", hi: "सूरत" },
  vadodara: { en: "Vadodara", mr: "वडोदरा", hi: "वडोदरा" },
  mehsana: { en: "Mehsana", mr: "मेहसाणा", hi: "मेहसाणा" },
  jaipur: { en: "Jaipur", mr: "जयपूर", hi: "जयपुर" },
  kota: { en: "Kota", mr: "कोटा", hi: "कोटा" },
  alwar: { en: "Alwar", mr: "अलवर", hi: "अलवर" },
  jodhpur: { en: "Jodhpur", mr: "जोधपूर", hi: "जोधपुर" },
  sikar: { en: "Sikar", mr: "सीकर", hi: "सीकर" },
  agra: { en: "Agra", mr: "आग्रा", hi: "आगरा" },
  lucknow: { en: "Lucknow", mr: "लखनौ", hi: "लखनऊ" },
  kanpur: { en: "Kanpur", mr: "कानपूर", hi: "कानपुर" },
  varanasi: { en: "Varanasi", mr: "वाराणसी", hi: "वाराणसी" },
  prayagraj: { en: "Prayagraj", mr: "प्रयागराज", hi: "प्रयागराज" },
  bengaluru: { en: "Bengaluru", mr: "बेंगळुरू", hi: "बेंगलुरु" },
  belagavi: { en: "Belagavi", mr: "बेळगाव", hi: "बेलगावी" },
  vijayapura: { en: "Vijayapura", mr: "विजयपूर", hi: "विजयपुर" },
  dharwad: { en: "Dharwad", mr: "धारवाड", hi: "धारवाड़" },
  hyderabad: { en: "Hyderabad", mr: "हैदराबाद", hi: "हैदराबाद" },
  warangal: { en: "Warangal", mr: "वारंगल", hi: "वारंगल" },
  guntur: { en: "Guntur", mr: "गुंटूर", hi: "गुंटूर" },
  kurnool: { en: "Kurnool", mr: "कुर्नूल", hi: "कुर्नूल" },
  ludhiana: { en: "Ludhiana", mr: "लुधियाना", hi: "लुधियाना" },
  amritsar: { en: "Amritsar", mr: "अमृतसर", hi: "अमृतसर" },
  karnal: { en: "Karnal", mr: "कर्नाल", hi: "करनाल" },
  hisar: { en: "Hisar", mr: "हिसार", hi: "हिसार" },
};

/** Nashik, Ahilyanagar, Pune & major Maharashtra APMC mandis + talukas. */
const MANDI_PLACES: Record<string, LocalizedName> = {
  // Nashik district mandis & sub-yards
  lasalgaon: { en: "Lasalgaon", mr: "लासलगाव", hi: "लासलगांव" },
  vinchur: { en: "Vinchur", mr: "विंचूर", hi: "विंचूर" },
  "lasalgaon vinchur": { en: "Lasalgaon (Vinchur)", mr: "लासलगाव (विंचूर)", hi: "लासलगांव (विंचूर)" },
  "lasalgaon niphad": { en: "Lasalgaon (Niphad)", mr: "लासलगाव (निफाड)", hi: "लासलगांव (निफाड)" },
  niphad: { en: "Niphad", mr: "निफाड", hi: "निफाड" },
  pimpalgaon: { en: "Pimpalgaon Baswant", mr: "पिंपळगाव बसवंत", hi: "पिंपलगांव बसवंत" },
  "pimpalgaon baswant": {
    en: "Pimpalgaon Baswant",
    mr: "पिंपळगाव बसवंत",
    hi: "पिंपलगांव बसवंत",
  },
  "pimpalgaon basawant": {
    en: "Pimpalgaon Baswant",
    mr: "पिंपळगाव बसवंत",
    hi: "पिंपलगांव बसवंत",
  },
  "pimpalgaon b": { en: "Pimpalgaon Baswant", mr: "पिंपळगाव बसवंत", hi: "पिंपलगांव बसवंत" },
  "pimpalgaon baswant saykheda": {
    en: "Pimpalgaon (Saykheda)",
    mr: "पिंपळगाव (सायखेडा)",
    hi: "पिंपलगांव (सायखेड़ा)",
  },
  "pimpalgaon basawant saykheda": {
    en: "Pimpalgaon (Saykheda)",
    mr: "पिंपळगाव (सायखेडा)",
    hi: "पिंपलगांव (सायखेड़ा)",
  },
  "pimpalgaon b saykheda": {
    en: "Pimpalgaon (Saykheda)",
    mr: "पिंपळगाव (सायखेडा)",
    hi: "पिंपलगांव (सायखेड़ा)",
  },
  "pimpalgaon saykheda": {
    en: "Pimpalgaon (Saykheda)",
    mr: "पिंपळगाव (सायखेडा)",
    hi: "पिंपलगांव (सायखेड़ा)",
  },
  saykheda: { en: "Saykheda", mr: "सायखेडा", hi: "सायखेड़ा" },
  yeola: { en: "Yeola", mr: "येवला", hi: "येवला" },
  yevla: { en: "Yeola", mr: "येवला", hi: "येवला" },
  andarsul: { en: "Andarsul", mr: "अंदरसूल", hi: "अंदरसूल" },
  aandarsul: { en: "Andarsul", mr: "अंदरसूल", hi: "अंदरसूल" },
  "yeola aandarsul": { en: "Yeola-Andarsul", mr: "येवला-अंदरसूल", hi: "येवला-अंदरसूल" },
  "yeola andarsul": { en: "Yeola-Andarsul", mr: "येवला-अंदरसूल", hi: "येवला-अंदरसूल" },
  "yevla aandarsul": { en: "Yeola-Andarsul", mr: "येवला-अंदरसूल", hi: "येवला-अंदरसूल" },
  "yevla andarsul": { en: "Yeola-Andarsul", mr: "येवला-अंदरसूल", hi: "येवला-अंदरसूल" },
  sinnar: { en: "Sinnar", mr: "सिन्नर", hi: "सिन्नर" },
  sinner: { en: "Sinnar", mr: "सिन्नर", hi: "सिन्नर" },
  kalwan: { en: "Kalwan", mr: "कळवण", hi: "कलवण" },
  kalvan: { en: "Kalwan", mr: "कळवण", hi: "कलवण" },
  abhona: { en: "Abhona", mr: "अभोणा", hi: "अभोणा" },
  chandwad: { en: "Chandwad", mr: "चांदवड", hi: "चांदवड" },
  chandvad: { en: "Chandwad", mr: "चांदवड", hi: "चांदवड" },
  satana: { en: "Satana", mr: "सटाणा", hi: "सटाणा" },
  devala: { en: "Devala", mr: "देवळा", hi: "देवला" },
  deola: { en: "Devala", mr: "देवळा", hi: "देवला" },
  manmad: { en: "Manmad", mr: "मनमाड", hi: "मनमाड़" },
  dindori: { en: "Dindori", mr: "दिंडोरी", hi: "दिंडोरी" },
  vani: { en: "Vani", mr: "वणी", hi: "वणी" },
  "dindori vani": { en: "Dindori (Vani)", mr: "दिंडोरी (वणी)", hi: "दिंडोरी (वणी)" },
  malegaon: { en: "Malegaon", mr: "मालेगाव", hi: "मालेगांव" },
  mungse: { en: "Mungse", mr: "मुंगसे", hi: "मुंगसे" },
  "malegaon mungse": { en: "Malegaon-Mungse", mr: "मालेगाव-मुंगसे", hi: "मालेगांव-मुंगसे" },
  "malegaon umrane": { en: "Malegaon-Umrane", mr: "मालेगाव-उमराणे", hi: "मालेगांव-उमराणे" },
  umrane: { en: "Umrane", mr: "उमराणे", hi: "उमराणे" },
  nampur: { en: "Nampur", mr: "नामपूर", hi: "नामपुर" },
  nandgaon: { en: "Nandgaon", mr: "नांदगाव", hi: "नांदगांव" },
  ghoti: { en: "Ghoti", mr: "घोटी", hi: "घोटी" },
  igatpuri: { en: "Igatpuri", mr: "इगतपुरी", hi: "इगतपुरी" },
  surgana: { en: "Surgana", mr: "सुरगाणा", hi: "सुरगाणा" },
  peth: { en: "Peth", mr: "पेठ", hi: "पेठ" },
  peint: { en: "Peth", mr: "पेठ", hi: "पेठ" },
  trimbakeshwar: { en: "Trimbakeshwar", mr: "त्र्यंबकेश्वर", hi: "त्र्यंबकेश्वर" },
  ozar: { en: "Ozar", mr: "ओझर", hi: "ओझर" },
  bolthan: { en: "Bolthan", mr: "बोलठाण", hi: "बोलठाण" },
  // Ahilyanagar (Ahmednagar) mandis
  rahata: { en: "Rahata", mr: "राहाता", hi: "राहाता" },
  shrirampur: { en: "Shrirampur", mr: "श्रीरामपूर", hi: "श्रीरामपुर" },
  kopargaon: { en: "Kopargaon", mr: "कोपरगाव", hi: "कोपरगांव" },
  sangamner: { en: "Sangamner", mr: "संगमनेर", hi: "संगमनेर" },
  rahuri: { en: "Rahuri", mr: "राहुरी", hi: "राहुरी" },
  "rahuri vambori": { en: "Rahuri (Vambori)", mr: "राहुरी (वांबोरी)", hi: "राहुरी (वांबोरी)" },
  vambori: { en: "Vambori", mr: "वांबोरी", hi: "वांबोरी" },
  akole: { en: "Akole", mr: "अकोले", hi: "अकोले" },
  nevasa: { en: "Nevasa", mr: "नेवासा", hi: "नेवासा" },
  newasa: { en: "Nevasa", mr: "नेवासा", hi: "नेवासा" },
  ghodegaon: { en: "Ghodegaon", mr: "घोडेगाव", hi: "घोड़ेगांव" },
  "nevasa ghodegaon": { en: "Nevasa (Ghodegaon)", mr: "नेवासा (घोडेगाव)", hi: "नेवासा (घोड़ेगांव)" },
  shevgaon: { en: "Shevgaon", mr: "शेवगाव", hi: "शेवगांव" },
  pathardi: { en: "Pathardi", mr: "पाथर्डी", hi: "पाथर्डी" },
  karjat: { en: "Karjat", mr: "कर्जत", hi: "कर्जत" },
  jamkhed: { en: "Jamkhed", mr: "जामखेड", hi: "जामखेड़" },
  parner: { en: "Parner", mr: "पारनेर", hi: "पारनेर" },
  shrigonda: { en: "Shrigonda", mr: "श्रीगोंदा", hi: "श्रीगोंदा" },
  belapur: { en: "Belapur", mr: "बेलापूर", hi: "बेलापुर" },
  // Pune, Solapur, Satara, Sangli, Kolhapur, Jalgaon, Marathwada, Vidarbha mandis
  baramati: { en: "Baramati", mr: "बारामती", hi: "बारामती" },
  junnar: { en: "Junnar", mr: "जुन्नर", hi: "जुन्नर" },
  narayangaon: { en: "Narayangaon", mr: "नारायणगाव", hi: "नारायणगांव" },
  manchar: { en: "Manchar", mr: "मंचर", hi: "मंचर" },
  khed: { en: "Khed", mr: "खेड", hi: "खेड़" },
  chakan: { en: "Chakan", mr: "चाकण", hi: "चाकण" },
  "khed chakan": { en: "Khed (Chakan)", mr: "खेड (चाकण)", hi: "खेड़ (चाकण)" },
  daund: { en: "Daund", mr: "दौंड", hi: "दौंड" },
  indapur: { en: "Indapur", mr: "इंदापूर", hi: "इंदापुर" },
  shirur: { en: "Shirur", mr: "शिरूर", hi: "शिरूर" },
  moshi: { en: "Moshi", mr: "मोशी", hi: "मोशी" },
  "pune moshi": { en: "Pune (Moshi)", mr: "पुणे (मोशी)", hi: "पुणे (मोशी)" },
  pimpri: { en: "Pimpri", mr: "पिंपरी", hi: "पिंपरी" },
  "pune pimpri": { en: "Pune (Pimpri)", mr: "पुणे (पिंपरी)", hi: "पुणे (पिंपरी)" },
  pandharpur: { en: "Pandharpur", mr: "पंढरपूर", hi: "पंढरपुर" },
  barshi: { en: "Barshi", mr: "बार्शी", hi: "बार्शी" },
  akluj: { en: "Akluj", mr: "अकलूज", hi: "अकलूज" },
  sangola: { en: "Sangola", mr: "सांगोला", hi: "सांगोला" },
  karmala: { en: "Karmala", mr: "करमाळा", hi: "करमाला" },
  kurduwadi: { en: "Kurduwadi", mr: "कुर्डूवाडी", hi: "कुर्डूवाड़ी" },
  mangalwedha: { en: "Mangalwedha", mr: "मंगळवेढा", hi: "मंगलवेढा" },
  phaltan: { en: "Phaltan", mr: "फलटण", hi: "फलटण" },
  lonand: { en: "Lonand", mr: "लोणंद", hi: "लोणंद" },
  karad: { en: "Karad", mr: "कराड", hi: "कराड" },
  wai: { en: "Wai", mr: "वाई", hi: "वाई" },
  tasgaon: { en: "Tasgaon", mr: "तासगाव", hi: "तासगांव" },
  miraj: { en: "Miraj", mr: "मिरज", hi: "मिरज" },
  islampur: { en: "Islampur", mr: "इस्लामपूर", hi: "इस्लामपुर" },
  vita: { en: "Vita", mr: "विटा", hi: "विटा" },
  bhusawal: { en: "Bhusawal", mr: "भुसावळ", hi: "भुसावल" },
  chalisgaon: { en: "Chalisgaon", mr: "चाळीसगाव", hi: "चालीसगांव" },
  pachora: { en: "Pachora", mr: "पाचोरा", hi: "पाचोरा" },
  chopda: { en: "Chopda", mr: "चोपडा", hi: "चोपड़ा" },
  amalner: { en: "Amalner", mr: "अमळनेर", hi: "अमलनेर" },
  shirpur: { en: "Shirpur", mr: "शिरपूर", hi: "शिरपुर" },
  sakri: { en: "Sakri", mr: "साक्री", hi: "साक्री" },
  dondaicha: { en: "Dondaicha", mr: "दोंडाईचा", hi: "दोंडाईचा" },
  shahada: { en: "Shahada", mr: "शहादा", hi: "शहादा" },
  vaijapur: { en: "Vaijapur", mr: "वैजापूर", hi: "वैजापुर" },
  "lasur station": { en: "Lasur Station", mr: "लासूर स्टेशन", hi: "लासूर स्टेशन" },
  sillod: { en: "Sillod", mr: "सिल्लोड", hi: "सिल्लोड" },
  paithan: { en: "Paithan", mr: "पैठण", hi: "पैठण" },
  gangapur: { en: "Gangapur", mr: "गंगापूर", hi: "गंगापुर" },
  ambad: { en: "Ambad", mr: "अंबड", hi: "अंबड" },
  majalgaon: { en: "Majalgaon", mr: "माजलगाव", hi: "माजलगांव" },
  georai: { en: "Georai", mr: "गेवराई", hi: "गेवराई" },
  parli: { en: "Parli", mr: "परळी", hi: "परली" },
  udgir: { en: "Udgir", mr: "उदगीर", hi: "उदगीर" },
  khamgaon: { en: "Khamgaon", mr: "खामगाव", hi: "खामगांव" },
  malkapur: { en: "Malkapur", mr: "मलकापूर", hi: "मलकापुर" },
  hinganghat: { en: "Hinganghat", mr: "हिंगणघाट", hi: "हिंगणघाट" },
  kamptee: { en: "Kamptee", mr: "कामठी", hi: "कामठी" },
  kalmeshwar: { en: "Kalmeshwar", mr: "कळमेश्वर", hi: "कलमेश्वर" },
  vashi: { en: "Vashi (Mumbai)", mr: "वाशी (मुंबई)", hi: "वाशी (मुंबई)" },
  "mumbai vashi": { en: "Mumbai (Vashi)", mr: "मुंबई (वाशी)", hi: "मुंबई (वाशी)" },
  kalyan: { en: "Kalyan", mr: "कल्याण", hi: "कल्याण" },
  panvel: { en: "Panvel", mr: "पनवेल", hi: "पनवेल" },
  // Other major national mandis
  gondal: { en: "Gondal", mr: "गोंडल", hi: "गोंडल" },
  mahuva: { en: "Mahuva", mr: "महुवा", hi: "महुवा" },
  unjha: { en: "Unjha", mr: "उंझा", hi: "ऊंझा" },
  azadpur: { en: "Azadpur", mr: "आझादपूर", hi: "आज़ादपुर" },
  kolar: { en: "Kolar", mr: "कोलार", hi: "कोलार" },
  madanapalle: { en: "Madanapalle", mr: "मदनपल्ले", hi: "मदनपल्ले" },
  hubli: { en: "Hubballi", mr: "हुबळी", hi: "हुबली" },
  hubballi: { en: "Hubballi", mr: "हुबळी", hi: "हुबली" },
};

/** Crop varieties localized in authentic Marathi & Hindi mandi language. */
const VARIETY_NAMES: Record<string, LocalizedName> = {
  unhali: { en: "Unhali", mr: "उन्हाळी", hi: "उनालू" },
  unhal: { en: "Unhali", mr: "उन्हाळी", hi: "उनालू" },
  summer: { en: "Unhali", mr: "उन्हाळी", hi: "उनालू" },
  pole: { en: "Pole", mr: "पोळ", hi: "पोल (खरीफ)" },
  pol: { en: "Pole", mr: "पोळ", hi: "पोल (खरीफ)" },
  red: { en: "Red", mr: "लाल", hi: "लाल" },
  lal: { en: "Red", mr: "लाल", hi: "लाल" },
  "red onion": { en: "Red", mr: "लाल", hi: "लाल" },
  rangda: { en: "Rangda", mr: "रांगडा", hi: "रांगडा" },
  rangada: { en: "Rangda", mr: "रांगडा", hi: "रांगडा" },
  white: { en: "White", mr: "पांढरा", hi: "सफ़ेद" },
  safed: { en: "White", mr: "पांढरा", hi: "सफ़ेद" },
  pandhara: { en: "White", mr: "पांढरा", hi: "सफ़ेद" },
  yellow: { en: "Yellow", mr: "पिवळा", hi: "पीला" },
  green: { en: "Green", mr: "हिरवा", hi: "हरा" },
  local: { en: "Local", mr: "गावरान", hi: "देसी" },
  desi: { en: "Desi", mr: "गावरान", hi: "देसी" },
  deshi: { en: "Desi", mr: "गावरान", hi: "देसी" },
  gavras: { en: "Local", mr: "गावरान", hi: "देसी" },
  gavran: { en: "Local", mr: "गावरान", hi: "देसी" },
  hybrid: { en: "Hybrid", mr: "संकरित", hi: "हाइब्रिड" },
  other: { en: "Other", mr: "इतर", hi: "अन्य" },
  common: { en: "Common", mr: "साधारण", hi: "सामान्य" },
  faq: { en: "Standard", mr: "साधारण", hi: "सामान्य" },
  "faq standard": { en: "Standard", mr: "साधारण", hi: "सामान्य" },
  standard: { en: "Standard", mr: "साधारण", hi: "सामान्य" },
  medium: { en: "Medium", mr: "मध्यम", hi: "मध्यम" },
  bold: { en: "Bold", mr: "मोठा दाणा", hi: "मोटा दाना" },
  big: { en: "Big", mr: "मोठा", hi: "बड़ा" },
  small: { en: "Small", mr: "लहान", hi: "छोटा" },
  fine: { en: "Fine", mr: "बारीक", hi: "बारीक" },
  superfine: { en: "Superfine", mr: "अतिबारीक", hi: "सुपरफ़ाइन" },
  basmati: { en: "Basmati", mr: "बासमती", hi: "बासमती" },
  lokwan: { en: "Lokwan", mr: "लोकवन", hi: "लोकवन" },
  sharbati: { en: "Sharbati", mr: "शरबती", hi: "शरबती" },
  "147": { en: "147", mr: "147", hi: "147" },
  "147 average": { en: "147 Average", mr: "147 सरासरी", hi: "147 सामान्य" },
  puna: { en: "Pune", mr: "पुणे", hi: "पुणे" },
  nasik: { en: "Nashik", mr: "नाशिक", hi: "नासिक" },
  nashik: { en: "Nashik", mr: "नाशिक", hi: "नासिक" },
  golta: { en: "Golta", mr: "गोल्टा", hi: "गोल्टा" },
  golti: { en: "Golti", mr: "गोल्टी", hi: "गोल्टी" },
  "golta golti": { en: "Golta / Golti", mr: "गोल्टा / गोल्टी", hi: "गोल्टा / गोल्टी" },
  dry: { en: "Dry", mr: "सुका", hi: "सूखा" },
  raw: { en: "Raw", mr: "कच्चा", hi: "कच्चा" },
  ripe: { en: "Ripe", mr: "पिकलेला", hi: "पका हुआ" },
  unhulled: { en: "Raw", mr: "कच्चा", hi: "कच्चा" },
  whole: { en: "Whole", mr: "अख्खा", hi: "साबुत" },
  split: { en: "Split", mr: "डाळ", hi: "दाल" },
  seed: { en: "Seed", mr: "बियाणे", hi: "बीज" },
  "no 1": { en: "No. 1", mr: "नंबर 1", hi: "नंबर 1" },
  "no 2": { en: "No. 2", mr: "नंबर 2", hi: "नंबर 2" },
  "grade a": { en: "Grade A", mr: "दर्जा A", hi: "ग्रेड A" },
  "h 4": { en: "H-4", mr: "H-4", hi: "H-4" },
  "h 4 a 27mm": { en: "H-4", mr: "H-4", hi: "H-4" },
  "onion": { en: "Onion", mr: "कांदा", hi: "प्याज" },
  "tomato": { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
  "potato": { en: "Potato", mr: "बटाटा", hi: "आलू" },
};

const VEHICLE_LABELS: Record<VehicleTypeId, LocalizedName> = {
  two_wheeler: { en: "Bike", mr: "दुचाकी", hi: "बाइक" },
  pickup: { en: "Pickup", mr: "पिकअप", hi: "पिकअप" },
  tractor: { en: "Tractor", mr: "ट्रॅक्टर", hi: "ट्रैक्टर" },
  truck: { en: "Truck", mr: "ट्रक", hi: "ट्रक" },
};

/**
 * Lightweight phonetic Latin -> Devanagari fallback for unlisted Indian place/mandi names
 * so regional UIs never leak raw ASCII mandi tokens.
 */
function transliterateWordToDevanagari(raw: string): string {
  const word = raw.trim();
  if (!word || /[^\x00-\x7F]/.test(word) || /^\d+$/.test(word)) return word;
  const lower = word.toLowerCase();

  // Common Indian place suffix fixes before syllable mapping
  const s = lower
    .replace(/gaon$/g, "gav")
    .replace(/pur$/g, "pur")
    .replace(/wad$/g, "vad")
    .replace(/wadi$/g, "vadi")
    .replace(/nagar$/g, "nagar")
    .replace(/bad$/g, "bad");

  const consonants: Record<string, string> = {
    ksh: "क्ष",
    gny: "ज्ञ",
    dny: "ज्ञ",
    chh: "छ",
    kh: "ख",
    gh: "घ",
    ch: "च",
    jh: "झ",
    th: "थ",
    dh: "ध",
    ph: "फ",
    bh: "भ",
    sh: "श",
    ng: "ंग",
    k: "क",
    g: "ग",
    j: "ज",
    t: "त",
    d: "द",
    n: "न",
    p: "प",
    f: "फ",
    b: "ब",
    m: "म",
    y: "य",
    r: "र",
    l: "ल",
    v: "व",
    w: "व",
    s: "स",
    h: "ह",
    z: "झ",
    c: "क",
    q: "क",
  };
  const indepVowels: Record<string, string> = {
    aa: "आ",
    ee: "ई",
    oo: "ऊ",
    ai: "ऐ",
    au: "औ",
    a: "अ",
    i: "इ",
    u: "उ",
    e: "ए",
    o: "ओ",
  };
  const matras: Record<string, string> = {
    aa: "ा",
    ee: "ी",
    oo: "ू",
    ai: "ै",
    au: "ौ",
    a: "",
    i: "ि",
    u: "ु",
    e: "े",
    o: "ो",
  };

  let out = "";
  let i = 0;
  let prevWasConsonant = false;

  while (i < s.length) {
    const tri = s.slice(i, i + 3);
    const bi = s.slice(i, i + 2);
    const ch = s[i]!;

    if (tri in consonants) {
      if (prevWasConsonant) out += "्";
      out += consonants[tri];
      prevWasConsonant = true;
      i += 3;
      continue;
    }
    if (bi in consonants) {
      if (prevWasConsonant) out += "्";
      out += consonants[bi];
      prevWasConsonant = true;
      i += 2;
      continue;
    }
    if (bi in indepVowels) {
      out += prevWasConsonant ? matras[bi] : indepVowels[bi];
      prevWasConsonant = false;
      i += 2;
      continue;
    }
    if (ch in consonants) {
      if (prevWasConsonant && ch !== "n") out += "्";
      if (prevWasConsonant && ch === "n") {
        out += "ं";
        prevWasConsonant = false;
      } else {
        out += consonants[ch];
        prevWasConsonant = true;
      }
      i += 1;
      continue;
    }
    if (ch in indepVowels) {
      if (prevWasConsonant) {
        // Trailing 'a' at end of Indian place names like "Satana", "Devala" -> "ा"
        out += ch === "a" && i === s.length - 1 ? "ा" : matras[ch];
      } else {
        out += indepVowels[ch];
      }
      prevWasConsonant = false;
      i += 1;
      continue;
    }
    out += ch;
    prevWasConsonant = false;
    i += 1;
  }

  return out || word;
}

function lookupPlaceToken(raw: string, lang: Lang): string {
  const key = normKey(raw);
  if (!key) return raw.trim();
  const hit = MANDI_PLACES[key] ?? DISTRICT_NAMES[key] ?? STATE_NAMES[key];
  if (hit) return hit[lang];

  if (lang === "en") {
    return raw
      .trim()
      .replace(/(\S)\(/g, "$1 (")
      .replace(/\s+/g, " ")
      .replace(/\bYevla\b/gi, "Yeola")
      .replace(/\bSinner\b/gi, "Sinnar")
      .replace(/\bKalvan\b/gi, "Kalwan")
      .replace(/\bAandarsul\b/gi, "Andarsul");
  }

  // Split multi-word tokens cleanly (e.g. "Lasalgaon - Vinchur" or "Dindori (Vani)")
  return raw
    .trim()
    .replace(/(\S)\(/g, "$1 (")
    .split(/(\s+|-|\/|\(|\))/)
    .map((part) => {
      if (!part || /^[\s\-/()]+$/.test(part)) return part;
      const pk = normKey(part);
      if (pk === "apmc") return lang === "mr" ? "बाजार समिती" : "मंडी";
      if (pk === "market" || pk === "mandi") return lang === "mr" ? "बाजार" : "मंडी";
      if (pk === "sub" || pk === "yard") return lang === "mr" ? "उपबाजार" : "उपमंडी";
      const tokenHit = MANDI_PLACES[pk] ?? DISTRICT_NAMES[pk] ?? STATE_NAMES[pk];
      if (tokenHit) return tokenHit[lang];
      return transliterateWordToDevanagari(part);
    })
    .join("");
}

export function localizeState(state: string | null | undefined, lang: Lang): string {
  const raw = state?.trim() ?? "";
  if (!raw) return "";
  const hit = STATE_NAMES[normKey(raw)];
  if (hit) return hit[lang];
  return lookupPlaceToken(raw, lang);
}

export function localizeDistrict(district: string | null | undefined, lang: Lang): string {
  const raw = district?.trim() ?? "";
  if (!raw) return "";
  const hit = DISTRICT_NAMES[normKey(raw)];
  if (hit) return hit[lang];
  return lookupPlaceToken(raw, lang);
}

/**
 * Localizes an APMC market / mandi name cleanly into English (standardizing
 * Yevla->Yeola, Sinner->Sinnar, Kalvan->Kalwan, Pimpalgaon (B)->Pimpalgaon Baswant),
 * Marathi, or Hindi using one consistent format everywhere.
 */
export function localizeMarketName(
  market: string | null | undefined,
  lang: Lang,
  options?: { includeApmcSuffix?: boolean },
): string {
  const raw = market?.trim() ?? "";
  if (!raw) return "";

  const core = raw
    .replace(/^\s*apmc\s+/i, "")
    .replace(/\s+apmc\s*$/i, "")
    .replace(/\s*\(\s*apmc\s*\)\s*/gi, "")
    .replace(/\s*(?:कृषी\s+उत्पन्न\s+)?बाजार\s+समिती\s*$/u, "")
    .replace(/\s*(?:कृषि\s+उपज\s+)?मंडी\s*(?:समिति)?\s*$/u, "")
    .replace(/\bmarket\s+comm?itt?ee\b/gi, "")
    .replace(/पिंपळगाव\s*(?:\(\s*ब\.?\s*\)|[-/]\s*ब\.?|\s+ब\.?(?=\s|$|[-/(]))/gu, "Pimpalgaon Baswant")
    .replace(/पिंपलगांव\s*(?:\(\s*ब\.?\s*\)|[-/]\s*ब\.?|\s+ब\.?(?=\s|$|[-/(]))/gu, "Pimpalgaon Baswant")
    .replace(/\bpimpalgaon\s*(?:\(\s*b\.?\s*\)|[-/]\s*b\.?(?=\s|$|[-/(])|\s+b\.?(?=\s|$|[-/(]))/gi, "Pimpalgaon Baswant")
    .replace(/\bbasawant\b/gi, "Baswant")
    .replace(/(\S)\(/g, "$1 (")
    .replace(/\s+/g, " ")
    .trim();

  const key = normKey(core);
  let localizedCore: string;
  const directHit = MANDI_PLACES[key] ?? DISTRICT_NAMES[key];
  if (directHit) {
    localizedCore = directHit[lang];
  } else {
    localizedCore = lookupPlaceToken(core, lang);
  }

  const wantsSuffix = options?.includeApmcSuffix ?? false;
  if (!wantsSuffix) return localizedCore;

  if (lang === "mr") {
    return localizedCore.includes("बाजार समिती")
      ? localizedCore
      : `${localizedCore} बाजार समिती`;
  }
  if (lang === "hi") {
    return localizedCore.includes("मंडी") ? localizedCore : `${localizedCore} मंडी`;
  }
  return /\bapmc\b/i.test(localizedCore) ? localizedCore : `${localizedCore} APMC`;
}

export function localizeVariety(variety: string | null | undefined, lang: Lang): string {
  const raw = variety?.trim() ?? "";
  if (!raw) return "";
  const key = normKey(raw);
  const direct = VARIETY_NAMES[key];
  if (direct) return direct[lang];
  if (lang === "en") return raw;

  // Handle compound variety strings like "Red / Local" or "Unhali (Big)"
  const parts = raw.split(/(\s+|\/|-|\(|\)|,)/);
  return parts
    .map((part) => {
      if (!part || /^[\s/\-(),]+$/.test(part)) return part;
      const pk = normKey(part);
      const hit = VARIETY_NAMES[pk] ?? MANDI_PLACES[pk] ?? DISTRICT_NAMES[pk];
      if (hit) return hit[lang];
      if (/^\d+$/.test(part)) return part;
      return transliterateWordToDevanagari(part);
    })
    .join("");
}

export function localizeUnit(unit: string | null | undefined, lang: Lang): string {
  const key = normKey(unit ?? "quintal");
  if (key === "quintal" || key === "q" || key === "qtl" || !key) {
    return lang === "mr" || lang === "hi" ? "क्विंटल" : "quintal";
  }
  if (key === "kg") return lang === "mr" || lang === "hi" ? "किलो" : "kg";
  if (key === "ton" || key === "tonne") return lang === "mr" || lang === "hi" ? "टन" : "tonne";
  return unit ?? "";
}

export function localizeUnitShort(lang: Lang): string {
  return lang === "mr" || lang === "hi" ? "क्विंटल" : "q";
}

export function localizeVehicle(vehicleId: VehicleTypeId, lang: Lang): string {
  return VEHICLE_LABELS[vehicleId]?.[lang] ?? VEHICLE_LABELS.pickup[lang];
}

export function formatApmcCount(count: number, lang: Lang, compact = false): string {
  if (lang === "mr") {
    return compact
      ? `${count} बाजार ${count === 1 ? "समिती" : "समित्या"}`
      : `${count} बाजार ${count === 1 ? "समिती" : "समित्या"}`;
  }
  if (lang === "hi") {
    return `${count} ${count === 1 ? "मंडी" : "मंडियाँ"}`;
  }
  return compact
    ? `${count} ${count === 1 ? "APMC" : "APMCs"}`
    : `${count} ${count === 1 ? "APMC market" : "APMC markets"}`;
}

/** Clean farmer-friendly market count without "APMC" clutter ("13 markets" / "13 बाजार" / "13 मंडियां"). */
export function formatSimpleMarketCount(count: number, lang: Lang): string {
  if (lang === "mr") return `${count} बाजार`;
  if (lang === "hi") return `${count} ${count === 1 ? "मंडी" : "मंडियां"}`;
  return `${count} ${count === 1 ? "market" : "markets"}`;
}

/**
 * Concise, farmer-recognizable short mandi name for narrow 4-column bar labels.
 * Strips redundant parent prefix on sub-yards (e.g. "Lasalgaon (Vinchur)" -> "Vinchur")
 * and shortens long 2-word names ("Pimpalgaon Baswant" -> "Pimpalgaon") while preserving
 * full names on tap.
 */
export function shortMandiChartLabel(market: string | null | undefined, lang: Lang): string {
  const full = localizeMarketName(market, lang);
  if (!full) return "";

  // Extract concise sub-yard inside parentheses when full label is long (e.g. "Lasalgaon (Vinchur)" -> "Vinchur")
  const parenMatch = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(full);
  if (parenMatch && full.length > 11) {
    const subYard = parenMatch[2]?.trim();
    if (subYard) return subYard;
  }

  // Shorten well-known long two-word mandi names cleanly
  if (full === "Pimpalgaon Baswant") return "Pimpalgaon";
  if (full === "पिंपळगाव बसवंत") return "पिंपळगाव";
  if (full === "पिंपलगांव बसवंत") return "पिंपलगांव";

  // Allow clean 2-line wrap on hyphenated names like "Yeola-Andarsul" / "येवला-अंदरसूल"
  if (full.includes("-")) {
    return full.replace(/-/g, "-\u200B");
  }

  return full;
}

/**
 * Formats verbose Private / FPO / Producer Company APMC legal names into crisp,
 * 1–2 line comparison-card display names while preserving the full legal name on
 * Market Detail (`localizeMarketName`).
 *
 * Example:
 * "Shivsiddha Govind Producer Company Ltd Sanchalit Khagi Krushi Utpann Bajar Samati-Abhona-Kalwan"
 *   -> "Abhona-Kalwan (Shivsiddha FPO)"
 */
export function formatCompactMandiName(
  market: string | null | undefined,
  lang: Lang,
): string {
  const raw = market?.trim() ?? "";
  if (!raw) return "";

  const isFpoOrProducer =
    /\b(?:farmers?\s+)?producer\s+comp(?:any|ny)|fpo\b/i.test(raw);
  const isPrivateMandi =
    /\b(?:sanchalit|khajgi|khagi|khasgi|private\s+(?:market|mandi|apmc)|krushi\s+utpann\s+bajar\s+sam[ai]ti|krishi\s+upaj\s+mandi\s+samiti)\b/i.test(
      raw,
    );

  if (isFpoOrProducer || (isPrivateMandi && raw.length > 36)) {
    // 1. Extract trailing location after Samati/Samiti/Market/Committee + dash/comma/space
    const trailingMatch =
      /(?:sam[ai]ti|committee|mandi|market|bajar|bazar|sanchalit)\s*[-–—,:]+\s*(.+)$/i.exec(raw) ??
      /\s*[-–—]\s*([A-Za-z][A-Za-z\s-]{2,36})$/.exec(raw);

    const rawLocation = trailingMatch?.[1]
      ?.replace(/\b(?:apmc|market|mandi|yard|private|ltd\.?|limited)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    // 2. Extract short brand/org name before "Producer Company" / "Sanchalit" / "Khajgi"
    const orgPart = raw
      .split(/\b(?:farmers?\s+)?(?:producer\s+comp(?:any|ny)|sanchalit|khajgi|khagi|khasgi|private|krushi|krishi)\b/i)[0]
      ?.replace(/\b(?:shri|shree|m\/s\.?|messrs|the)\b/gi, "")
      .replace(/[^A-Za-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const orgFirstWord = orgPart ? orgPart.split(" ")[0] ?? "" : "";

    if (rawLocation && rawLocation.length >= 2) {
      const localizedLoc = localizeMarketName(rawLocation, lang);
      if (isFpoOrProducer) {
        const localizedOrg = orgFirstWord
          ? lang === "en"
            ? orgFirstWord
            : lookupPlaceToken(orgFirstWord, lang)
          : "";
        const suffix = localizedOrg ? `${localizedOrg} FPO` : "FPO";
        return `${localizedLoc} (${suffix})`;
      }
      const privateTag = lang === "mr" ? "खाजगी" : lang === "hi" ? "निजी" : "Private";
      return `${localizedLoc} (${privateTag})`;
    }

    // Fallback: strip bureaucratic filler words even when no trailing location delimiter exists
    const stripped = raw
      .replace(
        /\b(?:farmers?\s+)?producer\s+comp(?:any|ny)(?:\s+(?:ltd\.?|limited))?\b/gi,
        "FPO",
      )
      .replace(
        /\b(?:sanchalit|khajgi|khagi|khasgi|krushi\s+utpann\s+bajar\s+sam[ai]ti|krishi\s+upaj\s+mandi\s+samiti|agricultural\s+produce\s+market\s+comm?itt?ee)\b/gi,
        "",
      )
      .replace(/\s+/g, " ")
      .trim();
    if (stripped) {
      return localizeMarketName(stripped, lang);
    }
  }

  return localizeMarketName(raw, lang);
}

/**
 * Formats a verified mandi arrival date into a crisp localized freshness pill:
 * "Today" / "Yesterday" / "18 Dec" (Western digits 0-9).
 */
export function formatMandiDatePill(
  isoDate: string,
  todayIso: string,
  lang: Lang,
): { label: string; isToday: boolean; isYesterday: boolean } {
  if (isoDate === todayIso) {
    return {
      label: lang === "mr" ? "आज" : lang === "hi" ? "आज" : "Today",
      isToday: true,
      isYesterday: false,
    };
  }
  const a = Date.parse(`${isoDate}T00:00:00Z`);
  const b = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isFinite(a) && Number.isFinite(b) && Math.round((b - a) / 86_400_000) === 1) {
    return {
      label: lang === "mr" ? "काल" : lang === "hi" ? "कल" : "Yesterday",
      isToday: false,
      isYesterday: true,
    };
  }
  return {
    label: formatShortChartDate(isoDate, lang),
    isToday: false,
    isYesterday: false,
  };
}

const SHORT_MONTHS: Record<Lang, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  mr: ["जाने", "फेब्रु", "मार्च", "एप्रि", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुला", "अग", "सितं", "अक्टू", "नवं", "दिसं"],
};

/** Formats an ISO date ("2026-12-07") into a compact chart label with Western digits + localized month ("07 डिसें"). */
export function formatShortChartDate(isoDate: string, lang: Lang): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const monthIdx = Number(match[2]) - 1;
  const day = match[3]!;
  const monthLabel = SHORT_MONTHS[lang][monthIdx] ?? SHORT_MONTHS.en[monthIdx] ?? match[2]!;
  return `${day} ${monthLabel}`;
}

export function localizeLocationLine(
  parts: { place?: string | null; district?: string | null; state?: string | null },
  lang: Lang,
): { primary: string; secondary: string } {
  const primaryRaw = parts.place || parts.district || "";
  const primary = primaryRaw ? lookupPlaceToken(primaryRaw, lang) : "";
  const dist = localizeDistrict(parts.district, lang);
  const st = localizeState(parts.state, lang);
  const secondary =
    dist && st ? `${dist}, ${st}` : st || dist || "";
  return { primary, secondary };
}
