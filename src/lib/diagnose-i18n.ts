import type { Lang } from "./crops";
import type { SprayDoseUnit } from "./diagnose-plan";

export interface DiagnoseCopy {
  // Header & Tips
  headerTitle: string;
  headerSubtitle: string;
  photoTipsTitle: string;
  tip1: string;
  tip2: string;
  tip3: string;
  back: string;
  close: string;

  // Hero card
  eyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  scanLeaf: string;
  gallery: string;

  // Crop grid & picker
  selectCrop: string;
  autoDetectActive: string;
  autoMore: string;
  allCrops: string;
  findCropPlaceholder: string;
  autoDetectNotSure: string;
  active: string;

  // Common guide & recent checks
  commonRightNow: string;
  regionalGuide: string;
  recentChecks: string;
  noChecksYet: string;
  pastScansHint: string;
  view: string;
  deleteCheck: string;
  today: string;
  yesterday: string;
  daysAgo: (n: number) => string;
  recheckInDays: (n: number) => string;
  recheckDueNow: string;

  // Camera & scan overlay
  leafCameraAria: string;
  cameraHint: string;
  cameraUnavailable: string;
  cameraBlocked: string;
  chooseLeafPhoto: string;
  tryCameraAgain: string;
  autoShort: string;
  retake: string;
  checkLeaf: string;
  flip: string;
  toggleFlash: string;
  capturePhotoAria: string;
  qualityBlurry: string;
  qualityDark: string;
  qualitySmall: string;
  scanStage1: string;
  scanStage2: string;
  scanStage3: string;
  scanStageSlow: string;
  cancel: string;

  // Errors
  authRequired: string;
  invalidImage: string;
  imageTooLarge: string;
  networkError: string;
  busyError: string;

  // Result view
  photoUnclear: string;
  notSureTitle: string;
  notSureBody: string;
  retakePhoto: string;
  leafIssueSub: string;
  rootBulbIssueSub: string;
  saveCheckAria: string;
  savedCheckAria: string;
  zoomLeafAria: string;
  closeZoomAria: string;
  wrongCropPrompt: string;
  compare: string;
  showingBefore: string;
  alsoCheck: string;
  listen: string;
  stop: string;

  // Severity
  sevLow: string;
  sevModerate: string;
  sevHigh: string;
  sevHealthy: string;

  // Tabs & cards
  tabTreatment: string;
  tabPrevention: string;
  chemical: string;
  organic: string;
  bestChoice: string;
  alternative: string;
  ifNotAvailable: string;
  dontMixBoth: string;
  useOption: string;
  resetOption: string;
  genericSaltSub: string;
  alsoSoldAs: string;
  noVerifiedOption: (mode: "chemical" | "organic") => string;
  healthyTitle: string;
  healthyFallbackBody: string;
  viralTitle: string;
  viralBody: string;

  // Calculator
  tankDoseTitle: string;
  pumpsLabel: string;
  acresLabel: string;
  oneAcreLabel: string;
  decrease: string;
  increase: string;
  perPumpLine: (amount: string, unit: string, liters: number) => string;
  in200LLine: (amount: string, unit: string) => string;
  buyPackLine: (packLabel: string) => string;
  totalLine: (count: number, isAcre: boolean, total: string, unit: string) => string;
  checkLabelDose: string;
  everyXDays: (days: number) => string;
  redrenchXDays: (days: number) => string;
  rainSafeXh: (hours: number) => string;
  waitXdHarvest: (days: number) => string;
  applyMoistSoil: string;

  // Spray steps & Prevention
  howToSpray: string;
  howToApplyDrench: string;
  addOnLabel: string;
  aboutIssue: string;
  whyHappened: string;
  stopSpreading: string;
  safetyLine: string;
  needSprayerNearby: string;
  mitraLink: string;

  // Bottom bar & Shop Slip
  showAtShop: string;
  askMitra: string;
  save: string;
  saved: string;
  shareOnWhatsApp: string;
  shopSlipTitle: string;
  firstChoice: string;
  backupIfUnavailable: string;
  harvestGapLabel: string;
  harvestGapValue: (days: number) => string;
  saveCard: string;
  copied: string;
  copyText: string;
  slipSameSaltNote: string;
  slipTitleWhatsapp: string;
}

export const DIAGNOSE_I18N: Readonly<Record<Lang, DiagnoseCopy>> = {
  en: {
    headerTitle: "Crop disease check",
    headerSubtitle: "Check leaf photo with AI",
    photoTipsTitle: "Photo tips",
    tip1: "Natural daylight",
    tip2: "One clear leaf close-up",
    tip3: "Hold steady — no blur",
    back: "Back",
    close: "Close",

    eyebrow: "Diagnose",
    heroTitle: "Spot disease early",
    heroSubtitle: "Clear leaf photo in daylight gives best accuracy.",
    scanLeaf: "Scan leaf",
    gallery: "Gallery",

    selectCrop: "Select crop",
    autoDetectActive: "Auto-detect active",
    autoMore: "Auto / More",
    allCrops: "All crops",
    findCropPlaceholder: "Find crop...",
    autoDetectNotSure: "Auto-detect / Not sure",
    active: "Active",

    commonRightNow: "Common right now",
    regionalGuide: "Regional guide",
    recentChecks: "Recent checks",
    noChecksYet: "No checks yet",
    pastScansHint: "Past scans appear here to compare after spraying.",
    view: "View",
    deleteCheck: "Delete check",
    today: "Today",
    yesterday: "1d ago",
    daysAgo: (n) => `${n}d ago`,
    recheckInDays: (n) => `Re-check in ${n}d`,
    recheckDueNow: "Time to re-check leaf",

    leafCameraAria: "Leaf camera",
    cameraHint: "1 leaf · Daylight · Hold steady",
    cameraUnavailable: "Camera unavailable — pick a leaf photo from your device.",
    cameraBlocked: "Camera blocked — pick a leaf photo from your device.",
    chooseLeafPhoto: "Choose Leaf Photo",
    tryCameraAgain: "Try Camera Again",
    autoShort: "Auto",
    retake: "Retake",
    checkLeaf: "Check Leaf",
    flip: "Flip",
    toggleFlash: "Toggle flash",
    capturePhotoAria: "Capture leaf photo",
    qualityBlurry: "Photo looks blurry — hold steady and retake.",
    qualityDark: "Photo looks dark — move to daylight.",
    qualitySmall: "Move closer to one clear leaf.",
    scanStage1: "Checking leaf shape...",
    scanStage2: "Comparing symptoms...",
    scanStage3: "Building spray guide...",
    scanStageSlow: "Still analyzing — almost done...",
    cancel: "Cancel",

    authRequired: "Sign in to check leaves and save history.",
    invalidImage: "Could not read that photo. Choose a JPG, PNG, or WebP image.",
    imageTooLarge: "Photo is too large. Take a new picture or pick a smaller one.",
    networkError: "Could not finish the check. Check connection and try again.",
    busyError: "Service is busy right now. Wait a few seconds and retry.",

    photoUnclear: "Photo unclear",
    notSureTitle: "Not sure yet — retake closer",
    notSureBody: "Take a sharp close-up of one leaf in daylight so no wrong spray is suggested.",
    retakePhoto: "Retake photo",
    leafIssueSub: "Leaf issue",
    rootBulbIssueSub: "Root / bulb issue",
    saveCheckAria: "Save check",
    savedCheckAria: "Saved",
    zoomLeafAria: "Zoom leaf photo",
    closeZoomAria: "Close zoom",
    wrongCropPrompt: "Wrong crop? Tap to re-check:",
    compare: "Compare",
    showingBefore: "Before",
    alsoCheck: "Also check:",
    listen: "Listen",
    stop: "Stop",

    sevLow: "Low",
    sevModerate: "Moderate",
    sevHigh: "High",
    sevHealthy: "Healthy",

    tabTreatment: "Treatment",
    tabPrevention: "Prevention",
    chemical: "Chemical",
    organic: "Organic",
    bestChoice: "BEST CHOICE",
    alternative: "ALTERNATIVE",
    ifNotAvailable: "IF NOT AVAILABLE",
    dontMixBoth: "Use instead — don't mix both.",
    useOption: "Use",
    resetOption: "Reset",
    genericSaltSub: "Active salt / ingredient",
    alsoSoldAs: "Also sold as:",
    noVerifiedOption: (mode) =>
      `No verified ${mode} option for this issue. Check the other tab or ask your Krishi Kendra.`,
    healthyTitle: "Healthy leaf — no spray needed",
    healthyFallbackBody: "Keep regular watering and check again after humid nights.",
    viralTitle: "No fungicide cures viral infection",
    viralBody:
      "Remove severely infected plants early and control whitefly or thrips to stop spread.",

    tankDoseTitle: "Tank Dose Calculator",
    pumpsLabel: "Pumps",
    acresLabel: "Acres",
    oneAcreLabel: "1 Acre",
    decrease: "Decrease",
    increase: "Increase",
    perPumpLine: (amount, unit, liters) => `${amount} ${unit} per ${liters}L pump`,
    in200LLine: (amount, unit) => `${amount} ${unit} in 200L water`,
    buyPackLine: (packLabel) => `Buy: ${packLabel}`,
    totalLine: (count, isAcre, total, unit) =>
      `Total (${count} ${isAcre ? (count === 1 ? "acre" : "acres") : count === 1 ? "pump" : "pumps"}): ${total} ${unit}`,
    checkLabelDose: "Check pack label dose before mixing",
    everyXDays: (days) => `Every ${days} days`,
    redrenchXDays: (days) => `Re-drench ${days} days`,
    rainSafeXh: (hours) => `Rain-safe ${hours}h`,
    waitXdHarvest: (days) => `Wait ${days}d to harvest`,
    applyMoistSoil: "Apply to moist soil",

    howToSpray: "How to spray",
    howToApplyDrench: "How to apply drench",
    addOnLabel: "Add-on:",
    aboutIssue: "About this issue",
    whyHappened: "Why it happened",
    stopSpreading: "Stop it spreading",
    safetyLine: "Wear gloves & mask · Check pack label before mixing.",
    needSprayerNearby: "Need a sprayer nearby?",
    mitraLink: "Mitra Link →",

    showAtShop: "Show at Shop",
    askMitra: "Ask Mitra",
    save: "Save",
    saved: "Saved ✓",
    shareOnWhatsApp: "Share on WhatsApp",
    shopSlipTitle: "Krishi Kendra Slip",
    firstChoice: "1st Choice",
    backupIfUnavailable: "Backup if unavailable",
    harvestGapLabel: "Harvest gap:",
    harvestGapValue: (days) => `Wait ${days}d before harvest`,
    saveCard: "Save Card",
    copied: "Copied ✓",
    copyText: "Copy",
    slipSameSaltNote: "Any standard brand with same salt & % works.",
    slipTitleWhatsapp: "MarketMitra Krishi Kendra Slip",
  },

  mr: {
    headerTitle: "पिकाची तपासणी",
    headerSubtitle: "पानाचा फोटो तपासा",
    photoTipsTitle: "फोटो टिप्स",
    tip1: "दिवसाच्या नैसर्गिक उजेडात फोटो घ्या",
    tip2: "एकाच खराब पानाचा जवळून स्वच्छ फोटो",
    tip3: "हात स्थिर ठेवा — फोटो धुसर नको",
    back: "मागे",
    close: "बंद करा",

    eyebrow: "तपासणी",
    heroTitle: "रोग लवकर ओळखा",
    heroSubtitle: "दिवसाच्या उजेडात एकाच पानाचा स्वच्छ फोटो घ्या.",
    scanLeaf: "पान स्कॅन करा",
    gallery: "गॅलरी",

    selectCrop: "पीक निवडा",
    autoDetectActive: "पीक आपोआप ओळखू",
    autoMore: "आपोआप / इतर",
    allCrops: "सर्व पिके",
    findCropPlaceholder: "पीक शोधा...",
    autoDetectNotSure: "पीक आपोआप ओळखा / माहित नाही",
    active: "निवडले",

    commonRightNow: "सध्याचे मुख्य रोग",
    regionalGuide: "माहिती पाहा",
    recentChecks: "आधीच्या तपासण्या",
    noChecksYet: "अजून तपासणी नाही",
    pastScansHint: "फवारणीनंतर फरक पाहायला आधीचे फोटो इथे दिसतील.",
    view: "पाहा",
    deleteCheck: "तपासणी काढा",
    today: "आज",
    yesterday: "काल",
    daysAgo: (n) => `${n} दिवसांपूर्वी`,
    recheckInDays: (n) => `${n} दिवसांनी पुन्हा तपासा`,
    recheckDueNow: "फवारणीनंतर पुन्हा तपासण्याची वेळ झाली",

    leafCameraAria: "पानाचा कॅमेरा",
    cameraHint: "1 पान · उजेड · हात स्थिर ठेवा",
    cameraUnavailable: "कॅमेरा चालू नाही — फोनमधून पानाचा फोटो निवडा.",
    cameraBlocked: "कॅमेरा बंद आहे — फोनमधून पानाचा फोटो निवडा.",
    chooseLeafPhoto: "पानाचा फोटो निवडा",
    tryCameraAgain: "कॅमेरा पुन्हा सुरू करा",
    autoShort: "आपोआप",
    retake: "पुन्हा फोटो",
    checkLeaf: "पान तपासा",
    flip: "कॅमेरा बदला",
    toggleFlash: "फ्लॅश",
    capturePhotoAria: "पानाचा फोटो घ्या",
    qualityBlurry: "फोटो थोडा अंधुक आहे — हात स्थिर ठेवून पुन्हा घ्या.",
    qualityDark: "फोटोत उजेड कमी आहे — दिवसाच्या उजेडात घ्या.",
    qualitySmall: "पानाच्या थोडे जवळून फोटो घ्या.",
    scanStage1: "पान तपासत आहे...",
    scanStage2: "रोगाची लक्षणे तपासत आहे...",
    scanStage3: "फवारणीची माहिती तयार होत आहे...",
    scanStageSlow: "तपासणी सुरू आहे — थोडा वेळ थांबा...",
    cancel: "रद्द करा",

    authRequired: "तपासणी करण्यासाठी व नोंद सेव्ह करायला साइन इन करा.",
    invalidImage: "हा फोटो वाचता आला नाही. JPG, PNG किंवा WebP फोटो निवडा.",
    imageTooLarge: "फोटो खूप मोठा आहे. नवीन किंवा लहान फोटो निवडा.",
    networkError: "तपासणी पूर्ण झाली नाही. इंटरनेट तपासून पुन्हा करा.",
    busyError: "सेवा सध्या व्यस्त आहे. थोड्या वेळाने पुन्हा करा.",

    photoUnclear: "फोटो स्पष्ट नाही",
    notSureTitle: "स्पष्ट दिसत नाही — जवळून फोटो घ्या",
    notSureBody:
      "दिवसाच्या उजेडात एकाच पानाचा जवळून स्वच्छ फोटो घ्या, म्हणजे चुकीची फवारणी सुचवली जाणार नाही.",
    retakePhoto: "पुन्हा फोटो घ्या",
    leafIssueSub: "पानाची समस्या",
    rootBulbIssueSub: "मूळ / कांद्याची समस्या",
    saveCheckAria: "नोंद सेव्ह करा",
    savedCheckAria: "सेव्ह झाले",
    zoomLeafAria: "फोटो मोठा करा",
    closeZoomAria: "झूम बंद करा",
    wrongCropPrompt: "पीक चुकले का? बदलायला टॅप करा:",
    compare: "तुलना",
    showingBefore: "आधीचा",
    alsoCheck: "हेही तपासा:",
    listen: "ऐका",
    stop: "थांबवा",

    sevLow: "सौम्य",
    sevModerate: "मध्यम",
    sevHigh: "गंभीर",
    sevHealthy: "निरोगी",

    tabTreatment: "उपाय व फवारणी",
    tabPrevention: "काळजी",
    chemical: "रासायनिक",
    organic: "सेंद्रिय",
    bestChoice: "सर्वात चांगला उपाय",
    alternative: "पर्याय",
    ifNotAvailable: "हे न मिळाल्यास (पर्याय)",
    dontMixBoth: "दोन्ही एकत्र मिसळू नका — यापैकी एकच वापरा.",
    useOption: "वापरा",
    resetOption: "मूळ उपाय",
    genericSaltSub: "मूळ घटक (Salt)",
    alsoSoldAs: "इतर नावे:",
    noVerifiedOption: (mode) =>
      `यासाठी खात्रीशीर ${mode === "organic" ? "सेंद्रिय" : "रासायनिक"} पर्याय सध्या उपलब्ध नाही. दुसरा टॅब पाहा किंवा कृषी केंद्रात विचारा.`,
    healthyTitle: "पीक निरोगी आहे — फवारणीची गरज नाही",
    healthyFallbackBody: "नेहमीप्रमाणे पाणी सुरू ठेवा आणि धुके किंवा पावसानंतर पुन्हा तपासा.",
    viralTitle: "व्हायरसवर बुरशीनाशक काम करत नाही",
    viralBody: "जास्त खराब झाडे लवकर काढून टाका आणि पांढरी माशी किंवा थ्रिप्सवर नियंत्रण ठेवा.",

    tankDoseTitle: "पंपाचे प्रमाण",
    pumpsLabel: "पंप",
    acresLabel: "एकर",
    oneAcreLabel: "1 एकर",
    decrease: "कमी करा",
    increase: "वाढवा",
    perPumpLine: (amount, unit, liters) =>
      `${liters} लि. पंपासाठी ${amount} ${unit === "ml" ? "मि.ली." : "ग्रॅम"}`,
    in200LLine: (amount, unit) => `200 लि. पाण्यात ${amount} ${unit === "ml" ? "मि.ली." : "ग्रॅम"}`,
    buyPackLine: (packLabel) => `घ्यायचे पॅक: ${packLabel}`,
    totalLine: (count, isAcre, total, unit) =>
      `एकूण (${count} ${isAcre ? "एकर" : "पंप"}): ${total} ${unit === "ml" ? "मि.ली." : "ग्रॅम"}`,
    checkLabelDose: "मिसळण्यापूर्वी पॅकवरील प्रमाण नक्की तपासा",
    everyXDays: (days) => `दर ${days} दिवसांनी`,
    redrenchXDays: (days) => `${days} दिवसांनी पुन्हा आळवणी`,
    rainSafeXh: (hours) => `${hours} तास पाऊस नको`,
    waitXdHarvest: (days) => `काढणीपूर्वी ${days} दिवस थांबा`,
    applyMoistSoil: "ओल्या जमिनीत आळवणी करा",

    howToSpray: "फवारणी कशी करावी",
    howToApplyDrench: "आळवणी कशी करावी",
    addOnLabel: "सोबत:",
    aboutIssue: "रोगाबद्दल माहिती",
    whyHappened: "हे का झाले",
    stopSpreading: "रोग पसरू नये म्हणून",
    safetyLine: "हातमोजे व मास्क वापरा · औषध मिसळण्यापूर्वी पॅक लेबल तपासा.",
    needSprayerNearby: "फवारणीसाठी पंप / मजूर हवा?",
    mitraLink: "मित्र लिंक →",

    showAtShop: "दुकानात दाखवा",
    askMitra: "मित्राला विचारा",
    save: "सेव्ह करा",
    saved: "सेव्ह झाले ✓",
    shareOnWhatsApp: "व्हॉट्सॲपवर पाठवा",
    shopSlipTitle: "कृषी सेवा केंद्रासाठी चिठ्ठी",
    firstChoice: "पहिली पसंती",
    backupIfUnavailable: "हे न मिळाल्यास पर्याय",
    harvestGapLabel: "काढणीपूर्वी अंतर:",
    harvestGapValue: (days) => `काढणीपूर्वी ${days} दिवस थांबा`,
    saveCard: "चिठ्ठी सेव्ह करा",
    copied: "कॉपी झाले ✓",
    copyText: "कॉपी",
    slipSameSaltNote: "हाच मूळ घटक (Salt) असलेले कोणतेही चांगले ब्रँड चालेल.",
    slipTitleWhatsapp: "MarketMitra — कृषी सेवा केंद्र चिठ्ठी",
  },

  hi: {
    headerTitle: "फसल की जांच",
    headerSubtitle: "पत्ते का फोटो जांचें",
    photoTipsTitle: "फोटो टिप्स",
    tip1: "दिन के उजाले में फोटो लें",
    tip2: "एक साफ पत्ते का पास से फोटो",
    tip3: "हाथ स्थिर रखें — धुंधला न हो",
    back: "पीछे",
    close: "बंद करें",

    eyebrow: "जांच",
    heroTitle: "रोग जल्दी पहचानें",
    heroSubtitle: "दिन के उजाले में एक साफ पत्ते का फोटो लें।",
    scanLeaf: "पत्ता स्कैन करें",
    gallery: "गैलरी",

    selectCrop: "फसल चुनें",
    autoDetectActive: "फसल अपने आप पहचानें",
    autoMore: "अपने आप / और",
    allCrops: "सभी फसलें",
    findCropPlaceholder: "फसल खोजें...",
    autoDetectNotSure: "अपने आप पहचानें / पता नहीं",
    active: "चुना हुआ",

    commonRightNow: "अभी के मुख्य रोग",
    regionalGuide: "गाइड देखें",
    recentChecks: "पुरानी जांच",
    noChecksYet: "अभी कोई जांच नहीं",
    pastScansHint: "छिड़काव के बाद फर्क देखने के लिए पुराने फोटो यहां दिखेंगे।",
    view: "देखें",
    deleteCheck: "जांच हटाएं",
    today: "आज",
    yesterday: "कल",
    daysAgo: (n) => `${n} दिन पहले`,
    recheckInDays: (n) => `${n} दिन में फिर जांचें`,
    recheckDueNow: "फिर से पत्ते जांचने का समय हो गया",

    leafCameraAria: "पत्ते का कैमरा",
    cameraHint: "1 पत्ता · रोशनी · हाथ स्थिर रखें",
    cameraUnavailable: "कैमरा चालू नहीं है — फ़ोन से पत्ते का फोटो चुनें।",
    cameraBlocked: "कैमरा बंद है — फ़ोन से पत्ते का फोटो चुनें।",
    chooseLeafPhoto: "पत्ते का फोटो चुनें",
    tryCameraAgain: "कैमरा फिर से चालू करें",
    autoShort: "ऑटो",
    retake: "फिर से लें",
    checkLeaf: "पत्ता जांचें",
    flip: "कैमरा बदलें",
    toggleFlash: "फ़्लैश",
    capturePhotoAria: "पत्ते का फोटो लें",
    qualityBlurry: "फोटो थोड़ा धुंधला है — हाथ स्थिर रखकर फिर से लें।",
    qualityDark: "फोटो में रोशनी कम है — दिन के उजाले में लें।",
    qualitySmall: "पत्ते के और पास से फोटो लें।",
    scanStage1: "पत्ता देख रहे हैं...",
    scanStage2: "बीमारी के लक्षण मिला रहे हैं...",
    scanStage3: "छिड़काव की जानकारी बन रही है...",
    scanStageSlow: "जांच चल रही है — थोड़ा रुकें...",
    cancel: "रद्द करें",

    authRequired: "जांच करने और सेव रखने के लिए साइन इन करें।",
    invalidImage: "यह फोटो पढ़ा नहीं जा सका। JPG, PNG या WebP फोटो चुनें।",
    imageTooLarge: "फोटो बहुत बड़ा है। नया या छोटा फोटो चुनें।",
    networkError: "जांच पूरी नहीं हुई। इंटरनेट देखकर फिर से करें।",
    busyError: "सेवा अभी व्यस्त है। कुछ सेकंड बाद फिर करें।",

    photoUnclear: "फोटो साफ नहीं है",
    notSureTitle: "साफ नहीं दिख रहा — पास से फोटो लें",
    notSureBody: "दिन के उजाले में एक साफ पत्ते का फोटो लें ताकि गलत दवा न बताई जाए।",
    retakePhoto: "फिर से फोटो लें",
    leafIssueSub: "पत्ते की दिक्कत",
    rootBulbIssueSub: "जड़ / कंद की दिक्कत",
    saveCheckAria: "सेव करें",
    savedCheckAria: "सेव हो गया",
    zoomLeafAria: "फोटो बड़ा करें",
    closeZoomAria: "ज़ूम बंद करें",
    wrongCropPrompt: "फसल गलत है? बदलने के लिए दबाएं:",
    compare: "तुलना",
    showingBefore: "पहले का",
    alsoCheck: "यह भी देखें:",
    listen: "सुनें",
    stop: "रोकें",

    sevLow: "हल्का",
    sevModerate: "मध्यम",
    sevHigh: "गंभीर",
    sevHealthy: "स्वस्थ",

    tabTreatment: "इलाज व छिड़काव",
    tabPrevention: "बचाव",
    chemical: "रासायनिक",
    organic: "जैविक",
    bestChoice: "सबसे अच्छा उपाय",
    alternative: "विकल्प",
    ifNotAvailable: "यह न मिले तो (विकल्प)",
    dontMixBoth: "दोनों मिलाकर न छिड़कें — कोई एक ही लें।",
    useOption: "इसे चुनें",
    resetOption: "पहला चुनें",
    genericSaltSub: "असली दवा तत्व (Salt)",
    alsoSoldAs: "अन्य नाम:",
    noVerifiedOption: (mode) =>
      `इसके लिए भरोसेमंद ${mode === "organic" ? "जैविक" : "रासायनिक"} विकल्प नहीं है। दूसरा टैब देखें या कृषि केंद्र से पूछें।`,
    healthyTitle: "फसल स्वस्थ है — छिड़काव की ज़रूरत नहीं",
    healthyFallbackBody: "नियमित सिंचाई जारी रखें और बारिश या कोहरे के बाद फिर देखें।",
    viralTitle: "वायरस पर फफूंदनाशक असर नहीं करता",
    viralBody: "अधिक रोगी पौधे हटा दें और सफ़ेद मक्खी या थ्रिप्स को रोकें।",

    tankDoseTitle: "टंकी / पंप की मात्रा",
    pumpsLabel: "पंप",
    acresLabel: "एकड़",
    oneAcreLabel: "1 एकड़",
    decrease: "कम करें",
    increase: "बढ़ाएं",
    perPumpLine: (amount, unit, liters) =>
      `${liters} लि. पंप में ${amount} ${unit === "ml" ? "मि.ली." : "ग्राम"}`,
    in200LLine: (amount, unit) =>
      `200 लि. पानी में ${amount} ${unit === "ml" ? "मि.ली." : "ग्राम"}`,
    buyPackLine: (packLabel) => `दुकान से लें: ${packLabel}`,
    totalLine: (count, isAcre, total, unit) =>
      `कुल (${count} ${isAcre ? "एकड़" : "पंप"}): ${total} ${unit === "ml" ? "मि.ली." : "ग्राम"}`,
    checkLabelDose: "मिलाने से पहले पैक का लेबल ज़रूर देखें",
    everyXDays: (days) => `हर ${days} दिन में`,
    redrenchXDays: (days) => `${days} दिन में फिर से डालें`,
    rainSafeXh: (hours) => `${hours} घंटे बारिश न हो`,
    waitXdHarvest: (days) => `कटाई से ${days} दिन पहले बंद`,
    applyMoistSoil: "नम मिट्टी में जड़ के पास डालें",

    howToSpray: "छिड़काव कैसे करें",
    howToApplyDrench: "जड़ में कैसे डालें",
    addOnLabel: "साथ में:",
    aboutIssue: "रोग के बारे में",
    whyHappened: "यह क्यों हुआ",
    stopSpreading: "फैलने से कैसे रोकें",
    safetyLine: "दस्ताने और मास्क पहनें · मिलाने से पहले पैक लेबल जाँचें।",
    needSprayerNearby: "छिड़काव के लिए स्प्रेयर चाहिए?",
    mitraLink: "मित्र लिंक →",

    showAtShop: "दुकान पर दिखाएं",
    askMitra: "मित्र से पूछें",
    save: "सेव करें",
    saved: "सेव हुआ ✓",
    shareOnWhatsApp: "व्हाट्सऐप पर भेजें",
    shopSlipTitle: "कृषि केंद्र की पर्ची",
    firstChoice: "पहली पसंद",
    backupIfUnavailable: "यह न मिले तो विकल्प",
    harvestGapLabel: "कटाई से अंतर:",
    harvestGapValue: (days) => `कटाई से ${days} दिन पहले बंद`,
    saveCard: "पर्ची सेव करें",
    copied: "कॉपी हुआ ✓",
    copyText: "कॉपी",
    slipSameSaltNote: "यही असली तत्व (Salt) वाला कोई भी अच्छा ब्रांड चलेगा।",
    slipTitleWhatsapp: "MarketMitra — कृषि केंद्र पर्ची",
  },
};

export const LOCALIZED_CROP_NAMES: Readonly<Record<string, Record<Lang, string>>> = {
  onion: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
  tomato: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
  potato: { en: "Potato", mr: "बटाटा", hi: "आलू" },
  wheat: { en: "Wheat", mr: "गहू", hi: "गेहूं" },
  paddy: { en: "Paddy", mr: "भात", hi: "धान" },
  cotton: { en: "Cotton", mr: "कापूस", hi: "कपास" },
  soybean: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
  soyabean: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
  maize: { en: "Maize", mr: "मका", hi: "मक्का" },
  bajra: { en: "Bajra", mr: "बाजरी", hi: "बाजरा" },
  jowar: { en: "Jowar", mr: "ज्वारी", hi: "ज्वार" },
  tur: { en: "Tur / Arhar", mr: "तूर", hi: "अरहर" },
  gram: { en: "Gram", mr: "हरभरा", hi: "चना" },
  groundnut: { en: "Groundnut", mr: "भुईमूग", hi: "मूंगफली" },
  sugarcane: { en: "Sugarcane", mr: "ऊस", hi: "गन्ना" },
  grapes: { en: "Grapes", mr: "द्राक्ष", hi: "अंगूर" },
  grape: { en: "Grapes", mr: "द्राक्ष", hi: "अंगूर" },
  banana: { en: "Banana", mr: "केळी", hi: "केला" },
  chilli: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
  turmeric: { en: "Turmeric", mr: "हळद", hi: "हल्दी" },
  pomegranate: { en: "Pomegranate", mr: "डाळिंब", hi: "अनार" },
};

export function localizeCropLabel(idOrName: string | null | undefined, lang: Lang): string {
  if (!idOrName) return lang === "mr" ? "पीक" : lang === "hi" ? "फसल" : "Crop";
  const key = idOrName.trim().toLowerCase();
  const direct = LOCALIZED_CROP_NAMES[key];
  if (direct) return direct[lang];
  for (const labels of Object.values(LOCALIZED_CROP_NAMES)) {
    if (
      labels.en.toLowerCase() === key ||
      labels.mr === idOrName.trim() ||
      labels.hi === idOrName.trim()
    ) {
      return labels[lang];
    }
  }
  return idOrName.trim();
}

export function localizeModeTag(raw: string | null | undefined, lang: Lang): string | undefined {
  if (!raw) return undefined;
  const k = raw.trim().toLowerCase();
  if (lang === "en") return raw;
  if (k.includes("systemic") && k.includes("contact")) {
    return lang === "mr" ? "आंतरप्रवाही + स्पर्शजन्य" : "अंतर्प्रवाही + स्पर्श";
  }
  if (k === "systemic") return lang === "mr" ? "आंतरप्रवाही" : "अंतर्प्रवाही";
  if (k === "contact") return lang === "mr" ? "स्पर्शजन्य" : "स्पर्शजन्य";
  if (k.includes("bio-drench")) return lang === "mr" ? "जैविक आळवणी" : "जैविक ड्रेन्च";
  if (k.includes("drench")) return lang === "mr" ? "आळवणी" : "ड्रेन्च";
  if (k.includes("bio-fungicide") || k.includes("bio-insecticide")) {
    return lang === "mr" ? "जैविक" : "जैविक";
  }
  if (k.includes("botanical")) return lang === "mr" ? "वनस्पतीजन्य" : "वानस्पतिक";
  return raw;
}

export function formatPackSizeLocalized(
  sizeInBaseUnit: number,
  unit: SprayDoseUnit,
  lang: Lang,
): string {
  const isKgOrL = sizeInBaseUnit >= 1000;
  const val = isKgOrL ? sizeInBaseUnit / 1000 : sizeInBaseUnit;
  const numStr = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
  if (lang === "mr") {
    const unitWord = isKgOrL ? (unit === "g" ? "किलो" : "लि.") : unit === "g" ? "ग्रॅम" : "मि.ली.";
    const container = unit === "g" ? "पुडी / पॅक" : "बाटली";
    return `${numStr} ${unitWord} ${container}`;
  }
  if (lang === "hi") {
    const unitWord = isKgOrL ? (unit === "g" ? "किलो" : "लि.") : unit === "g" ? "ग्राम" : "मि.ली.";
    const container = unit === "g" ? "पैक" : "बोतल";
    return `${numStr} ${unitWord} ${container}`;
  }
  const unitWord = isKgOrL ? (unit === "g" ? "kg" : "L") : unit;
  const container = unit === "g" ? "pack" : "bottle";
  return `${numStr} ${unitWord} ${container}`;
}
