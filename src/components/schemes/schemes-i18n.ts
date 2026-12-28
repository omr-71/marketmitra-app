import type { Lang } from "@/lib/crops";

export function isSafeExternalUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "#") return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function openOfficialPortalUrl(url: string): boolean {
  if (!isSafeExternalUrl(url)) return false;
  if (typeof window === "undefined") return false;
  try {
    const win = window.open(url, "_blank", "noopener,noreferrer");
    if (!win) {
      window.location.assign(url);
    }
    return true;
  } catch {
    return false;
  }
}

export type SchemesGlassCopy = {
  title: string;
  subtitle: (stateName: string) => string;
  officialPortalsPill: string;
  updatedPrefix: (label: string) => string;
  heroBrand: string;
  heroTitle: string;
  heroDesc: (total: number) => string;
  heroMeta: (schemes: number, portals: number) => string;
  heroCta: string;
  allScope: string;
  centralScope: string;
  changeState: string;
  selectStateTitle: string;
  searchStatePlaceholder: string;
  statesHeading: string;
  utsHeading: string;
  allCat: string;
  savedCat: string;
  newWord: string;
  seasonalWord: string;
  saveAria: string;
  unsaveAria: string;
  searchPlaceholder: string;
  cancel: string;
  clearSearch: string;
  resetFilters: string;
  otherStatePortalsTitle: string;
  officialPortalBadge: string;
  kisanHelplineTitle: string;
  kisanHelplineSub: string;
  callBtn: string;
  noMatchesTitle: string;
  noMatchesBody: string;
  noSavedTitle: string;
  noSavedBody: string;
  filteredCount: (shown: number, total: number) => string;
  // Popover menu items
  menuAppearance: string;
  menuLight: string;
  menuDark: string;
  menuLanguage: string;
  menuCheckEligibility: string;
  menuResetSaved: string;
  // Toast notifications (real user actions only)
  toastSaved: string;
  toastRemoved: string;
  toastSavedReset: string;
  toastLinkCopied: string;
  toastDocChecked: (done: number, total: number) => string;
  // SchemeGuideSheet (4 tabs matching prototype)
  tabOverview: string;
  tabSteps: string;
  tabDocuments: string;
  tabFaqs: string;
  metaKeyBenefit: string;
  metaAgency: string;
  metaPortal: string;
  highlightsHeading: string;
  whoCanApplyHeading: string;
  keepInMindHeading: string;
  notEligibleHeading: string;
  stepByStepHeading: string;
  officialApp: string;
  helplineLabel: string;
  relatedSchemes: string;
  docsReadyCounter: (done: number, total: number) => string;
  allDocsReady: string;
  docsHint: string;
  shareMissing: string;
  shareReady: string;
  resetChecklist: string;
  noFaqsYet: string;
  saveBtn: string;
  savedBtn: string;
  shareBtn: string;
  applyOfficially: string;
  portalUnavailable: string;
  sourceNote: (src: string) => string;
  closeSheet: string;
  // EligibilityFinderSheet
  finderTitle: string;
  finderStep1Title: string;
  finderStep1Sub: string;
  finderStep2Title: string;
  finderStep2Sub: string;
  finderResultsTitle: (count: number) => string;
  finderYourState: string;
  finderOtherState: string;
  finderFarmerProfile: string;
  finderProfileAll: string;
  finderProfileLand: string;
  finderProfileSmall: string;
  finderProfileWomenFpo: string;
  finderNext: string;
  finderBack: string;
  finderStartOver: string;
  finderGoalAll: string;
  finderGoalIncome: string;
  finderGoalInsurance: string;
  finderGoalIrrigationSolar: string;
  finderGoalLoans: string;
  finderGoalEquipment: string;
  finderGoalOrganicStorage: string;
  finderZeroTitle: string;
  finderZeroBody: string;
};

export const SCHEMES_GLASS_COPY: Record<Lang, SchemesGlassCopy> = {
  en: {
    title: "Schemes",
    subtitle: (st) => `Verified Central & ${st} benefits`,
    officialPortalsPill: "Official Portals",
    updatedPrefix: (label) => `Updated ${label}`,
    heroBrand: "MARKETMITRA",
    heroTitle: "Check your eligibility",
    heroDesc: (total) => `${total} verified schemes matched to your state & landholding`,
    heroMeta: (s, p) => `${s} schemes · ${p} portals`,
    heroCta: "Check benefits",
    allScope: "All",
    centralScope: "Central",
    changeState: "Change state",
    selectStateTitle: "Choose State or UT",
    searchStatePlaceholder: "Search state or UT...",
    statesHeading: "States (28)",
    utsHeading: "Union Territories (8)",
    allCat: "All",
    savedCat: "Saved",
    newWord: "New",
    seasonalWord: "Seasonal",
    saveAria: "Save scheme",
    unsaveAria: "Remove from saved",
    searchPlaceholder: "Search PM-KISAN, PMFBY, KCC, subsidy...",
    cancel: "Cancel",
    clearSearch: "Clear search",
    resetFilters: "Reset filters",
    otherStatePortalsTitle: "Other State Portals",
    officialPortalBadge: "Official ↗",
    kisanHelplineTitle: "Kisan Helpline",
    kisanHelplineSub: "Toll-free · 1800-180-1551 · Daily 6 AM – 10 PM",
    callBtn: "Call",
    noMatchesTitle: "No matching schemes",
    noMatchesBody: "Try another keyword or reset your filters to view all official schemes.",
    noSavedTitle: "No saved schemes yet",
    noSavedBody:
      "Open any scheme and tap the bookmark button to keep it ready for CSC or bank visits.",
    filteredCount: (shown, total) => `${shown} of ${total} schemes`,
    menuAppearance: "Appearance",
    menuLight: "Light",
    menuDark: "Matte Black",
    menuLanguage: "Language",
    menuCheckEligibility: "Check Eligibility",
    menuResetSaved: "Reset Saved",
    toastSaved: "Saved to your list",
    toastRemoved: "Removed from saved",
    toastSavedReset: "Saved list cleared",
    toastLinkCopied: "Scheme link copied",
    toastDocChecked: (done, total) => `${done} of ${total} documents ready`,
    tabOverview: "Overview",
    tabSteps: "How to Apply",
    tabDocuments: "Documents",
    tabFaqs: "FAQs",
    metaKeyBenefit: "KEY BENEFIT",
    metaAgency: "OFFICIAL AGENCY",
    metaPortal: "PORTAL",
    highlightsHeading: "Key Highlights",
    whoCanApplyHeading: "Who Can Apply",
    keepInMindHeading: "Keep in Mind",
    notEligibleHeading: "Not Eligible",
    stepByStepHeading: "Step-by-step Application",
    officialApp: "App",
    helplineLabel: "Helpline",
    relatedSchemes: "Related Schemes",
    docsReadyCounter: (done, total) => `${done} of ${total} ready`,
    allDocsReady: "All documents ready",
    docsHint: "Tap each document as you gather it",
    shareMissing: "Share missing",
    shareReady: "Share ready",
    resetChecklist: "Reset",
    noFaqsYet: "Check the official portal circular for additional scheme FAQs.",
    saveBtn: "Save",
    savedBtn: "Saved",
    shareBtn: "Share",
    applyOfficially: "Apply Officially",
    portalUnavailable: "Portal unavailable",
    sourceNote: (src) => `Source: ${src} · Final approval follows the official portal circular.`,
    closeSheet: "Close",
    finderTitle: "Eligibility Finder",
    finderStep1Title: "Where do you farm?",
    finderStep1Sub: "Choose your state and farmer profile to narrow down official schemes.",
    finderStep2Title: "What support do you need?",
    finderStep2Sub: "Pick your primary goal to see matching Central and State schemes.",
    finderResultsTitle: (count) => `${count} matching ${count === 1 ? "scheme" : "schemes"}`,
    finderYourState: "Your State",
    finderOtherState: "Change State",
    finderFarmerProfile: "Farmer category",
    finderProfileAll: "All farmers",
    finderProfileLand: "Land-owning farmer",
    finderProfileSmall: "Small / Marginal / Tenant",
    finderProfileWomenFpo: "Women / SHG / FPO",
    finderNext: "Continue",
    finderBack: "Back",
    finderStartOver: "Start Over",
    finderGoalAll: "All benefits",
    finderGoalIncome: "Direct Income",
    finderGoalInsurance: "Crop Insurance",
    finderGoalIrrigationSolar: "Irrigation & Solar",
    finderGoalLoans: "Loan / Credit",
    finderGoalEquipment: "Equipment & Machinery",
    finderGoalOrganicStorage: "Organic, Livestock & Storage",
    finderZeroTitle: "No exact match found",
    finderZeroBody: "Try selecting All benefits or All farmers to broaden your matches.",
  },
  mr: {
    title: "शासकीय योजना",
    subtitle: (st) => `केंद्र व ${st} मधील प्रमाणित योजना`,
    officialPortalsPill: "अधिकृत पोर्टल्स",
    updatedPrefix: (label) => `अपडेट ${label}`,
    heroBrand: "MARKETMITRA",
    heroTitle: "पात्रता तपासा",
    heroDesc: (total) => `तुमचे राज्य व जमिनीनुसार ${total} प्रमाणित योजना`,
    heroMeta: (s, p) => `${s} योजना · ${p} पोर्टल्स`,
    heroCta: "लाभ पहा",
    allScope: "सर्व",
    centralScope: "केंद्र",
    changeState: "राज्य बदला",
    selectStateTitle: "राज्य किंवा केंद्रशासित प्रदेश निवडा",
    searchStatePlaceholder: "राज्य शोधा...",
    statesHeading: "राज्ये (28)",
    utsHeading: "केंद्रशासित प्रदेश (8)",
    allCat: "सर्व",
    savedCat: "जतन",
    newWord: "नवीन",
    seasonalWord: "हंगामी",
    saveAria: "योजना जतन करा",
    unsaveAria: "जतन मधून काढा",
    searchPlaceholder: "PM-KISAN, पीक विमा, KCC, अनुदान शोधा...",
    cancel: "रद्द करा",
    clearSearch: "शोध साफ करा",
    resetFilters: "फिल्टर काढा",
    otherStatePortalsTitle: "इतर राज्य पोर्टल्स",
    officialPortalBadge: "अधिकृत ↗",
    kisanHelplineTitle: "किसान हेल्पलाइन",
    kisanHelplineSub: "टोल-फ्री · 1800-180-1551 · रोज स. 6 – रा. 10",
    callBtn: "कॉल",
    noMatchesTitle: "कोणतीही योजना सापडली नाही",
    noMatchesBody: "दुसरा शब्द शोधा किंवा सर्व योजना पाहण्यासाठी फिल्टर काढा.",
    noSavedTitle: "जतन केलेल्या योजना नाहीत",
    noSavedBody: "कोणतीही योजना उघडून बुकमार्क दाबा म्हणजे CSC किंवा बँकेसाठी तयार राहील.",
    filteredCount: (shown, total) => `${total} पैकी ${shown} योजना`,
    menuAppearance: "थीम",
    menuLight: "लाइट",
    menuDark: "डार्क",
    menuLanguage: "भाषा",
    menuCheckEligibility: "पात्रता तपासा",
    menuResetSaved: "जतन रीसेट",
    toastSaved: "योजना जतन केली",
    toastRemoved: "जतन मधून काढले",
    toastSavedReset: "जतन यादी साफ केली",
    toastLinkCopied: "योजनेची लिंक कॉपी केली",
    toastDocChecked: (done, total) => `${total} पैकी ${done} कागदपत्रे तयार`,
    tabOverview: "माहिती",
    tabSteps: "अर्ज पद्धत",
    tabDocuments: "कागदपत्रे",
    tabFaqs: "प्रश्न",
    metaKeyBenefit: "मुख्य फायदा",
    metaAgency: "अधिकृत विभाग",
    metaPortal: "पोर्टल",
    highlightsHeading: "मुख्य वैशिष्ट्ये",
    whoCanApplyHeading: "कोण अर्ज करू शकते",
    keepInMindHeading: "लक्षात ठेवा",
    notEligibleHeading: "पात्र नाही",
    stepByStepHeading: "अर्ज करण्याची पद्धत",
    officialApp: "अ‍ॅप",
    helplineLabel: "हेल्पलाइन",
    relatedSchemes: "संबंधित योजना",
    docsReadyCounter: (done, total) => `${total} पैकी ${done} तयार`,
    allDocsReady: "सर्व कागदपत्रे तयार",
    docsHint: "तयार झालेल्या कागदपत्रांवर टॅप करा",
    shareMissing: "बाकी शेअर करा",
    shareReady: "तयार शेअर करा",
    resetChecklist: "रीसेट",
    noFaqsYet: "अधिक प्रश्नांसाठी अधिकृत पोर्टलवरील शासन निर्णय पहा.",
    saveBtn: "जतन",
    savedBtn: "जतन केले",
    shareBtn: "शेअर",
    applyOfficially: "अधिकृत अर्ज",
    portalUnavailable: "पोर्टल उपलब्ध नाही",
    sourceNote: (src) => `स्रोत: ${src} · अंतिम मंजुरी अधिकृत शासन निर्णयानुसार होते.`,
    closeSheet: "बंद करा",
    finderTitle: "पात्रता शोधक",
    finderStep1Title: "तुमची शेती कुठे आहे?",
    finderStep1Sub: "योग्य सरकारी योजना पाहण्यासाठी तुमचे राज्य व श्रेणी निवडा.",
    finderStep2Title: "तुम्हाला कोणती मदत हवी आहे?",
    finderStep2Sub: "केंद्र व राज्याच्या योग्य योजना पाहण्यासाठी मुख्य गरज निवडा.",
    finderResultsTitle: (count) => `${count} योग्य योजना सापडल्या`,
    finderYourState: "तुमचे राज्य",
    finderOtherState: "राज्य बदला",
    finderFarmerProfile: "शेतकरी श्रेणी",
    finderProfileAll: "सर्व शेतकरी",
    finderProfileLand: "जमीनधारक शेतकरी",
    finderProfileSmall: "अल्पभूधारक / भाडेकरू",
    finderProfileWomenFpo: "महिला / बचत गट / FPO",
    finderNext: "पुढे चला",
    finderBack: "मागे",
    finderStartOver: "पुन्हा सुरू करा",
    finderGoalAll: "सर्व फायदे",
    finderGoalIncome: "थेट आर्थिक मदत",
    finderGoalInsurance: "पीक विमा",
    finderGoalIrrigationSolar: "सिंचन व सौर पंप",
    finderGoalLoans: "कर्ज / पतपुरवठा",
    finderGoalEquipment: "अवजारे व यंत्रे",
    finderGoalOrganicStorage: "सेंद्रिय, पशुपालन व गोदाम",
    finderZeroTitle: "अचूक योजना सापडली नाही",
    finderZeroBody: "अधिक योजना पाहण्यासाठी 'सर्व फायदे' किंवा 'सर्व शेतकरी' निवडा.",
  },
  hi: {
    title: "सरकारी योजनाएँ",
    subtitle: (st) => `सत्यापित केंद्र व ${st} के लाभ`,
    officialPortalsPill: "आधिकारिक पोर्टल",
    updatedPrefix: (label) => `अपडेट ${label}`,
    heroBrand: "MARKETMITRA",
    heroTitle: "अपनी पात्रता जाँचें",
    heroDesc: (total) => `राज्य और भूमि के अनुसार ${total} सत्यापित योजनाएँ`,
    heroMeta: (s, p) => `${s} योजनाएँ · ${p} पोर्टल`,
    heroCta: "लाभ देखें",
    allScope: "सभी",
    centralScope: "केंद्र",
    changeState: "राज्य बदलें",
    selectStateTitle: "राज्य या केंद्रशासित प्रदेश चुनें",
    searchStatePlaceholder: "राज्य खोजें...",
    statesHeading: "राज्य (28)",
    utsHeading: "केंद्रशासित प्रदेश (8)",
    allCat: "सभी",
    savedCat: "सेव",
    newWord: "नई",
    seasonalWord: "मौसमी",
    saveAria: "योजना सेव करें",
    unsaveAria: "सेव से हटाएँ",
    searchPlaceholder: "PM-KISAN, फसल बीमा, KCC, सब्सिडी खोजें...",
    cancel: "रद्द करें",
    clearSearch: "खोज साफ़ करें",
    resetFilters: "फ़िल्टर हटाएँ",
    otherStatePortalsTitle: "अन्य राज्य पोर्टल",
    officialPortalBadge: "आधिकारिक ↗",
    kisanHelplineTitle: "किसान हेल्पलाइन",
    kisanHelplineSub: "टोल-फ्री · 1800-180-1551 · रोज़ सुबह 6 – रात 10",
    callBtn: "कॉल",
    noMatchesTitle: "कोई योजना नहीं मिली",
    noMatchesBody: "कोई और शब्द खोजें या सभी योजनाएँ देखने के लिए फ़िल्टर हटाएँ।",
    noSavedTitle: "कोई सेव योजना नहीं है",
    noSavedBody: "CSC या बैंक जाने के लिए किसी भी योजना को खोलकर बुकमार्क करें।",
    filteredCount: (shown, total) => `${total} में से ${shown} योजनाएँ`,
    menuAppearance: "दिखावट",
    menuLight: "लाइट",
    menuDark: "डार्क",
    menuLanguage: "भाषा",
    menuCheckEligibility: "पात्रता जाँचें",
    menuResetSaved: "सेव रीसेट",
    toastSaved: "योजना सेव हो गई",
    toastRemoved: "सेव से हटाया गया",
    toastSavedReset: "सेव सूची साफ़ हो गई",
    toastLinkCopied: "योजना लिंक कॉपी हो गया",
    toastDocChecked: (done, total) => `${total} में से ${done} कागज़ात तैयार`,
    tabOverview: "विवरण",
    tabSteps: "आवेदन विधि",
    tabDocuments: "कागज़ात",
    tabFaqs: "सवाल",
    metaKeyBenefit: "मुख्य लाभ",
    metaAgency: "आधिकारिक विभाग",
    metaPortal: "पोर्टल",
    highlightsHeading: "मुख्य बिंदु",
    whoCanApplyHeading: "कौन आवेदन कर सकता है",
    keepInMindHeading: "ध्यान रखें",
    notEligibleHeading: "पात्र नहीं",
    stepByStepHeading: "आवेदन की प्रक्रिया",
    officialApp: "ऐप",
    helplineLabel: "हेल्पलाइन",
    relatedSchemes: "मिलती-जुलती योजनाएँ",
    docsReadyCounter: (done, total) => `${total} में से ${done} तैयार`,
    allDocsReady: "सभी कागज़ात तैयार",
    docsHint: "तैयार कागज़ात पर टैप करें",
    shareMissing: "बाकी शेयर करें",
    shareReady: "तैयार शेयर करें",
    resetChecklist: "रीसेट",
    noFaqsYet: "अधिक सवालों के लिए आधिकारिक पोर्टल की सूचना देखें।",
    saveBtn: "सेव",
    savedBtn: "सेव है",
    shareBtn: "शेयर",
    applyOfficially: "आधिकारिक आवेदन",
    portalUnavailable: "पोर्टल उपलब्ध नहीं",
    sourceNote: (src) => `स्रोत: ${src} · अंतिम स्वीकृति आधिकारिक पोर्टल आदेश के अनुसार होती है।`,
    closeSheet: "बंद करें",
    finderTitle: "पात्रता खोजें",
    finderStep1Title: "आपकी खेती किस राज्य में है?",
    finderStep1Sub: "सही सरकारी योजनाएँ देखने के लिए राज्य और किसान श्रेणी चुनें।",
    finderStep2Title: "आपको किस सहायता की ज़रूरत है?",
    finderStep2Sub: "केंद्र और राज्य की उपयुक्त योजनाएँ देखने के लिए मुख्य लक्ष्य चुनें।",
    finderResultsTitle: (count) => `${count} उपयुक्त योजनाएँ मिलीं`,
    finderYourState: "आपका राज्य",
    finderOtherState: "राज्य बदलें",
    finderFarmerProfile: "किसान श्रेणी",
    finderProfileAll: "सभी किसान",
    finderProfileLand: "भूमिधारक किसान",
    finderProfileSmall: "लघु / सीमांत / बटाईदार",
    finderProfileWomenFpo: "महिला / स्वयं सहायता समूह / FPO",
    finderNext: "आगे बढ़ें",
    finderBack: "वापस",
    finderStartOver: "फिर से शुरू करें",
    finderGoalAll: "सभी लाभ",
    finderGoalIncome: "सीधी नकद सहायता",
    finderGoalInsurance: "फसल बीमा",
    finderGoalIrrigationSolar: "सिंचाई व सोलर पंप",
    finderGoalLoans: "कर्ज़ / क्रेडिट",
    finderGoalEquipment: "कृषि यंत्र व मशीनरी",
    finderGoalOrganicStorage: "जैविक, पशुपालन व भंडारण",
    finderZeroTitle: "कोई सटीक योजना नहीं मिली",
    finderZeroBody: "अधिक योजनाएँ देखने के लिए 'सभी लाभ' या 'सभी किसान' चुनें।",
  },
};
