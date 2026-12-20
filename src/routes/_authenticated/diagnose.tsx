import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Screen, TopBar } from "@/components/app-shell";
import { DiagnosisHistorySkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { useLang } from "@/lib/i18n";
import { localizeDiagnosisList, localizeDiagnosisText } from "@/lib/diagnose-display-i18n";
import { track } from "@/lib/analytics";
import { crops } from "@/lib/crops";
import { toCompactCropImageDataUrl } from "@/lib/crop-image";
import {
  deleteCropDiagnosis,
  diagnoseCropImage,
  getDiagnosisTreatmentGuidance,
  listCropDiagnoses,
  type DiagnosisOk,
  type DiagnosisResult,
  type SavedDiagnosis,
  type TreatmentRecommendation,
} from "@/lib/diagnose.functions";
import { buildDiagnosisManagementFallback } from "@/lib/treatments.presentation";
import { dedupedFetch, readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  FlaskConical,
  History as HistoryIcon,
  ImageIcon,
  Leaf,
  Loader2,
  RefreshCw,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/diagnose")({
  head: () =>
    buildPageHead({
      title: "Crop Disease Identifier | MarketMitra",
      description:
        "Photograph a crop leaf to identify visible crop conditions and review practical management guidance in English, Marathi, or Hindi.",
      path: "/diagnose",
    }),
  component: DiagnosePage,
});

const L = {
  title: { en: "Crop disease check", mr: "पीक रोग तपासणी", hi: "फसल रोग जाँच" },
  subtitle: {
    en: "Check leaf photo with AI",
    mr: "पानाच्या फोटोवरून पीक तपासणी",
    hi: "पत्ते की फ़ोटो से फसल जाँच",
  },
  deskSubtitle: {
    en: "Identify crop issues from a clear leaf photo",
    mr: "पानाच्या स्पष्ट फोटोवरून पीक रोग ओळखा",
    hi: "पत्ते की साफ़ फ़ोटो से फसल की समस्या पहचानें",
  },
  intro: {
    en: "Take a close-up of the affected leaf, fruit, or stem in daylight.",
    mr: "खराब झालेल्या पानाचा, फळाचा किंवा खोडाचा उजेडात जवळून फोटो घ्या.",
    hi: "खराब पत्ते, फल या तने की दिन के उजाले में पास से फ़ोटो लें।",
  },
  camera: { en: "Take photo", mr: "फोटो घ्या", hi: "फ़ोटो लें" },
  gallery: { en: "Upload from gallery", mr: "गॅलरीतून निवडा", hi: "गैलरी से चुनें" },
  cropHint: { en: "Crop (optional)", mr: "पीक (ऐच्छिक)", hi: "फसल (वैकल्पिक)" },
  notSure: { en: "Not sure", mr: "पीक माहीत नाही", hi: "फसल पता नहीं" },
  analyse: { en: "Analyze crop", mr: "पीक तपासा", hi: "फसल जाँचें" },
  analysing: { en: "Checking photo…", mr: "फोटो तपासत आहे…", hi: "फ़ोटो जाँच रहे हैं…" },
  remove: { en: "Remove photo", mr: "फोटो काढा", hi: "फ़ोटो हटाएँ" },
  change: { en: "Change photo", mr: "फोटो बदला", hi: "फ़ोटो बदलें" },
  again: { en: "New check", mr: "नवीन तपासणी", hi: "नई जाँच" },
  retry: { en: "Try again", mr: "पुन्हा प्रयत्न करा", hi: "फिर कोशिश करें" },
  aiAnalysis: { en: "AI Analysis", mr: "AI तपासणी", hi: "AI जाँच" },
  confidence: { en: "AI confidence", mr: "AI खात्री", hi: "AI भरोसा" },
  confidenceNote: {
    en: "AI estimate — confirm with a local expert",
    mr: "AI अंदाज — तज्ज्ञांची खात्री करून घ्या",
    hi: "AI अनुमान — विशेषज्ञ से पुष्टि ज़रूर करें",
  },
  cropDetected: { en: "Crop", mr: "पीक", hi: "फसल" },
  condition: {
    en: "Likely issue",
    mr: "संभाव्य रोग",
    hi: "संभावित समस्या",
  },
  likely: { en: "Likely", mr: "संभाव्य", hi: "संभावित" },
  severity: { en: "Severity", mr: "तीव्रता", hi: "गंभीरता" },
  symptoms: { en: "Symptoms", mr: "दिसणारी लक्षणे", hi: "दिखने वाले लक्षण" },
  causes: { en: "Causes", mr: "कारणे", hi: "वजह" },
  observed: { en: "What we observed", mr: "फोटोत काय दिसले", hi: "फ़ोटो में क्या दिखा" },
  evidence: { en: "Why this may fit", mr: "हा रोग का असू शकतो", hi: "यह समस्या क्यों हो सकती है" },
  otherPossibilities: {
    en: "Other possible causes",
    mr: "इतर शक्यता",
    hi: "अन्य संभावित कारण",
  },
  nextSteps: {
    en: "What should I do now?",
    mr: "आत्ता काय करावे?",
    hi: "अभी क्या करें?",
  },
  imageTooSmall: {
    en: "This image is too small or low resolution. Take a clearer close-up photo of the leaf.",
    mr: "हा फोटो खूप लहान आहे. कृपया पानाचा स्पष्ट व जवळून फोटो घ्या.",
    hi: "यह फ़ोटो बहुत छोटी है। कृपया पत्ते की साफ़ और पास से फ़ोटो लें।",
  },
  imageTooLarge: {
    en: "This photo is too large to process safely. Choose a smaller photo or take a new picture.",
    mr: "हा फोटो सुरक्षितपणे प्रक्रिया करण्यासाठी खूप मोठा आहे. लहान फोटो निवडा किंवा नवीन फोटो घ्या.",
    hi: "यह फ़ोटो सुरक्षित रूप से प्रोसेस करने के लिए बहुत बड़ी है। छोटी फ़ोटो चुनें या नई फ़ोटो लें।",
  },
  unsupportedImage: {
    en: "Choose a readable JPG, PNG, WebP or AVIF photo. HEIC is not supported by this browser.",
    mr: "वाचता येणारा JPG, PNG, WebP किंवा AVIF फोटो निवडा. या ब्राउझरमध्ये HEIC समर्थित नाही.",
    hi: "पढ़ने योग्य JPG, PNG, WebP या AVIF फ़ोटो चुनें। इस ब्राउज़र में HEIC समर्थित नहीं है।",
  },
  envConditions: {
    en: "Conditions that favour it",
    mr: "पोषक हवामान स्थिती",
    hi: "अनुकूल मौसम स्थितियाँ",
  },
  diagnosisTab: { en: "Diagnosis", mr: "निदान", hi: "निदान" },
  diseaseSection: {
    en: "Disease / problem",
    mr: "रोग / समस्या",
    hi: "रोग / समस्या",
  },
  organicSection: {
    en: "Treatment & sprays",
    mr: "उपचार व फवारणी",
    hi: "उपचार और छिड़काव",
  },
  spraySection: {
    en: "Prevention",
    mr: "प्रतिबंध",
    hi: "रोकथाम",
  },
  sourcesTab: { en: "Sources", mr: "स्रोत", hi: "स्रोत" },
  nonChemicalSteps: {
    en: "Non-chemical steps",
    mr: "विना-रासायनिक उपाय",
    hi: "बिना-रासायनिक उपाय",
  },
  treatmentNote: {
    en: "General AI guidance is not a confirmed diagnosis or a verified product recommendation. Confirm consequential decisions with your local KVK or agriculture officer.",
    mr: "सामान्य AI मार्गदर्शन हे निश्चित निदान किंवा पडताळलेली उत्पादन शिफारस नाही. महत्त्वाचे निर्णय स्थानिक KVK किंवा कृषी अधिकाऱ्यांकडून तपासा.",
    hi: "सामान्य AI मार्गदर्शन पुष्टि किया हुआ निदान या सत्यापित उत्पाद सुझाव नहीं है। महत्त्वपूर्ण निर्णय स्थानीय KVK या कृषि अधिकारी से जाँचें।",
  },
  sourcesUnavailable: {
    en: "No authoritative source page was returned for this scan. Product and crop-specific organic recommendations that need evidence are omitted.",
    mr: "या तपासणीसाठी अधिकृत स्रोत पृष्ठ मिळाले नाही. पुरावा आवश्यक असलेली उत्पादने व पीक-विशिष्ट सेंद्रिय सूचना दाखवलेल्या नाहीत.",
    hi: "इस जाँच के लिए कोई आधिकारिक स्रोत पृष्ठ नहीं मिला। प्रमाण की आवश्यकता वाले उत्पाद और फ़सल-विशिष्ट जैविक सुझाव शामिल नहीं किए गए हैं।",
  },
  whatItIs: { en: "What it is", mr: "हे काय आहे", hi: "यह क्या है" },
  whyItHappens: { en: "Why it happens", mr: "हे का होते", hi: "यह क्यों होता है" },
  whatToDo: { en: "Immediate action", mr: "तातडीची कृती", hi: "तत्काल कार्रवाई" },
  treatment: { en: "Treatment", mr: "उपचार", hi: "उपचार" },
  sprays: { en: "Sprays", mr: "फवारणी", hi: "स्प्रे" },
  prevention: { en: "Prevention", mr: "प्रतिबंध", hi: "रोकथाम" },
  expert: { en: "Expert guidance", mr: "तज्ज्ञ मार्गदर्शन", hi: "विशेषज्ञ मार्गदर्शन" },
  sources: { en: "Sources", mr: "स्रोत", hi: "स्रोत" },
  monitoring: { en: "Keep watching for", mr: "पुढे लक्ष ठेवा", hi: "आगे ध्यान रखें" },
  uncertain: { en: "Not conclusive", mr: "निश्चित नाही", hi: "निश्चित नहीं" },
  imageProblem: {
    en: "Photo is not clear enough",
    mr: "फोटो पुरेसा स्पष्ट नाही",
    hi: "फ़ोटो पर्याप्त स्पष्ट नहीं",
  },
  disclaimer: {
    en: "AI guidance only — never 100% accurate. Confirm with your local KVK or agriculture officer before spending on inputs. Use only products registered for this crop and disease, and follow the product label for dose and interval.",
    mr: "हे केवळ AI मार्गदर्शन आहे — 100% अचूक नाही. खर्च करण्याआधी स्थानिक KVK किंवा कृषी अधिकाऱ्याकडून खात्री करा. या पिकासाठी नोंदणीकृत औषधेच वापरा आणि लेबलवरील मात्रा पाळा.",
    hi: "यह केवल AI मार्गदर्शन है — 100% सटीक नहीं। खर्च करने से पहले स्थानीय KVK या कृषि अधिकारी से पक्का कर लें। इस फसल के लिए मंजूर दवा ही लें और लेबल के हिसाब से मात्रा रखें।",
  },
  pickFirst: {
    en: "Add a photo to start",
    mr: "सुरू करण्यासाठी फोटो जोडा",
    hi: "शुरू करने के लिए फ़ोटो जोड़ें",
  },
  emptyTitle: {
    en: "Upload a clear photo of your crop or affected plant part to begin AI-assisted identification.",
    mr: "AI-सहाय्यित ओळख सुरू करण्यासाठी तुमच्या पिकाचा किंवा प्रभावित भागाचा स्पष्ट फोटो अपलोड करा.",
    hi: "AI-सहायित पहचान शुरू करने के लिए अपनी फ़सल या प्रभावित भाग की स्पष्ट फ़ोटो अपलोड करें.",
  },
  dropHint: {
    en: "Drag and drop an image here, or use the buttons below",
    mr: "इथे इमेज ड्रॅग-ड्रॉप करा, किंवा खालील बटणे वापरा",
    hi: "यहाँ इमेज ड्रैग-ड्रॉप करें, या नीचे के बटन इस्तेमाल करें",
  },
  tips: { en: "Photo tips", mr: "फोटो टिप्स", hi: "फ़ोटो टिप्स" },
  tip1: {
    en: "Fill the frame with the affected leaf or fruit",
    mr: "प्रभावित पान किंवा फळ पूर्ण फ्रेममध्ये घ्या",
    hi: "प्रभावित पत्ते या फल से फ़्रेम भरें",
  },
  tip2: {
    en: "Shoot in daylight, avoid shadows and flash",
    mr: "दिवसाच्या उजेडात, सावली व फ्लॅश टाळा",
    hi: "दिन के उजाले में लें, छाया व फ़्लैश से बचें",
  },
  tip3: {
    en: "Hold steady so the photo is sharp",
    mr: "फोटो स्पष्ट येण्यासाठी हात स्थिर ठेवा",
    hi: "फ़ोटो साफ़ आने के लिए हाथ स्थिर रखें",
  },
  tip4: {
    en: "Include both healthy and damaged parts",
    mr: "निरोगी व खराब दोन्ही भाग दिसू द्या",
    hi: "स्वस्थ और खराब दोनों हिस्से शामिल करें",
  },
  loading1: {
    en: "Reading your crop photo…",
    mr: "पिकाचा फोटो तपासत आहे…",
    hi: "फ़सल की फ़ोटो जाँची जा रही है…",
  },
  loading2: {
    en: "Inspecting leaf & stem symptoms…",
    mr: "पाने व खोडावरील लक्षणे तपासत आहे…",
    hi: "पत्ती और तने के लक्षण जाँचे जा रहे हैं…",
  },
  loading3: {
    en: "Checking visible spots & discoloration…",
    mr: "दिसणारे डाग व रंगबदल तपासत आहे…",
    hi: "दिखने वाले धब्बे और रंग-बदलाव जाँच रहे हैं…",
  },
  loading4: {
    en: "Matching crop condition & care…",
    mr: "पीक स्थिती व योग्य काळजी जुळवत आहे…",
    hi: "फ़सल की स्थिति और सही देखभाल मिला रहे हैं…",
  },
  loading5: {
    en: "Preparing clear treatment steps…",
    mr: "स्पष्ट उपचार व उपाय तयार करत आहे…",
    hi: "स्पष्ट उपचार के कदम तैयार किए जा रहे हैं…",
  },
  noInfo: {
    en: "This information is not available for the current diagnosis.",
    mr: "सध्याच्या निदानासाठी ही माहिती उपलब्ध नाही.",
    hi: "वर्तमान निदान के लिए यह जानकारी उपलब्ध नहीं है.",
  },
  noSprayWhy: {
    en: "AI-generated suggestions are not verified label instructions. Never use a product unless its current official label covers this crop and condition; follow its safety directions and consult a local expert.",
    mr: "AI सूचना पडताळलेल्या लेबल सूचना नाहीत. सध्याच्या अधिकृत लेबलवर हे पीक व स्थिती नमूद नसल्यास उत्पादन वापरू नका; सुरक्षा सूचना पाळा आणि स्थानिक तज्ज्ञांचा सल्ला घ्या.",
    hi: "AI सुझाव सत्यापित लेबल निर्देश नहीं हैं। मौजूदा आधिकारिक लेबल में यह फ़सल और स्थिति शामिल न हो तो उत्पाद न इस्तेमाल करें; सुरक्षा निर्देशों का पालन करें और स्थानीय विशेषज्ञ से सलाह लें।",
  },
  treatmentLoading: {
    en: "Finding crop-specific candidates and checking available sources…",
    mr: "पीक-विशिष्ट पर्याय आणि उपलब्ध स्रोत तपासत आहे…",
    hi: "फ़सल-विशिष्ट विकल्प और उपलब्ध स्रोत खोजे जा रहे हैं…",
  },
  treatmentError: {
    en: "Treatment research could not be completed. Try again.",
    mr: "उपचार शोध पूर्ण होऊ शकला नाही. पुन्हा प्रयत्न करा.",
    hi: "उपचार जानकारी नहीं मिल सकी। फिर कोशिश करें।",
  },
  treatmentInvalidResponse: {
    en: "The spray recommendation service could not return data. Please try again.",
    mr: "फवारणी शिफारस सेवेकडून डेटा मिळू शकला नाही. कृपया पुन्हा प्रयत्न करा.",
    hi: "स्प्रे सुझाव सेवा से डेटा प्राप्त नहीं हो सका। कृपया पुनः प्रयास करें।",
  },
  dosageLabel: {
    en: "Dosage",
    mr: "मात्रा (डोस)",
    hi: "मात्रा (डोज़)",
  },
  noSpraysFound: {
    en: "No specific sprays listed for this category.",
    mr: "या श्रेणीसाठी कोणतीही विशिष्ट फवारणी आढळली नाही.",
    hi: "इस श्रेणी के लिए कोई विशिष्ट स्प्रे नहीं मिला।",
  },
  treatmentRateLimit: {
    en: "The spray research service is temporarily busy. Wait a moment and retry.",
    mr: "फवारणी संशोधन सेवा सध्या व्यस्त आहे. थोडा वेळ थांबून पुन्हा प्रयत्न करा.",
    hi: "स्प्रे शोध सेवा अभी व्यस्त है। थोड़ी देर बाद फिर कोशिश करें।",
  },
  treatmentUsageLimit: {
    en: "You have reached the spray research limit for now. Please try again later.",
    mr: "सध्या फवारणी संशोधनाची मर्यादा पूर्ण झाली आहे. कृपया नंतर पुन्हा प्रयत्न करा.",
    hi: "अभी स्प्रे शोध की अनुरोध सीमा पूरी हो गई है। कृपया बाद में फिर कोशिश करें।",
  },
  treatmentNotConfigured: {
    en: "Spray suggestions are temporarily unavailable. Please try again later.",
    mr: "फवारणी सूचना सध्या उपलब्ध नाहीत. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.",
    hi: "स्प्रे सुझाव अभी उपलब्ध नहीं हैं। कृपया बाद में फिर कोशिश करें।",
  },
  treatmentAuthorization: {
    en: "Your sign-in session needs attention. Sign in again before requesting treatment research.",
    mr: "उपचार संशोधनापूर्वी तुमच्या साइन-इन सत्राची पुन्हा पुष्टी करा.",
    hi: "उपचार शोधने से पहले अपने साइन-इन सत्र की पुष्टि करें।",
  },
  treatmentUnavailable: {
    en: "The spray research service is unavailable right now. Your diagnosis is saved; please retry.",
    mr: "फवारणी संशोधन सेवा सध्या उपलब्ध नाही. तुमचे निदान जतन केले आहे; पुन्हा प्रयत्न करा.",
    hi: "स्प्रे शोध सेवा अभी उपलब्ध नहीं है। आपका निदान सुरक्षित है; फिर कोशिश करें।",
  },
  treatmentEvidenceUnavailable: {
    en: "No supported product options were found. Use the diagnosis-based non-chemical guidance and confirm the cause with your local KVK.",
    mr: "स्रोत-समर्थित उत्पादन पर्याय मिळाले नाहीत. निदानावर आधारित विना-रासायनिक मार्गदर्शन वापरा आणि स्थानिक KVK कडून कारणाची खात्री करा.",
    hi: "स्रोत-समर्थित उत्पाद विकल्प नहीं मिले। निदान-आधारित गैर-रासायनिक सुझाव अपनाएँ और स्थानीय KVK से कारण की पुष्टि करें।",
  },
  treatmentRetry: { en: "Retry search", mr: "पुन्हा शोधा", hi: "फिर खोजें" },
  treatmentRetryWait: {
    en: "Retry in {seconds}s",
    mr: "{seconds} सेकंदांनी पुन्हा प्रयत्न करा",
    hi: "{seconds} सेकंड में फिर कोशिश करें",
  },
  treatmentNeedsSaved: {
    en: "Save the crop scan before requesting treatment research.",
    mr: "उपचार शोधण्यापूर्वी पीक तपासणी जतन करा.",
    hi: "उपचार जानकारी माँगने से पहले फ़सल जाँच सहेजें।",
  },
  treatmentGeneral: {
    en: "General AI care suggestions",
    mr: "सामान्य AI काळजी सूचना",
    hi: "सामान्य AI देखभाल सुझाव",
  },
  treatmentOrganicNatural: {
    en: "Organic & natural management",
    mr: "सेंद्रिय व नैसर्गिक व्यवस्थापन",
    hi: "जैविक और प्राकृतिक प्रबंधन",
  },
  treatmentOrganicFallback: {
    en: "No distinct crop- and condition-specific organic practice was verified. See Non-chemical steps above; ask your local KVK about locally suitable biological options.",
    mr: "पीक व स्थितीसाठी वेगळी सेंद्रिय पद्धत स्रोतावरून पडताळली नाही. वरील विना-रासायनिक उपाय पहा; स्थानिक जैविक पर्यायांसाठी KVK ला विचारा.",
    hi: "फ़सल और समस्या के लिए कोई अलग जैविक तरीका सत्यापित नहीं हुआ। ऊपर दिए गैर-रासायनिक कदम देखें; स्थानीय जैविक विकल्पों के लिए KVK से पूछें।",
  },
  treatmentSourceSupported: {
    en: "Source supports crop and problem; check the current label",
    mr: "स्रोत पीक व समस्येला समर्थन देतो; सध्याचे लेबल तपासा",
    hi: "स्रोत फ़सल और समस्या का समर्थन करता है; मौजूदा लेबल जाँचें",
  },
  treatmentPartial: {
    en: "Some guidance is available, but no crop-specific product or organic practice was supported by a suitable source.",
    mr: "काही मार्गदर्शन उपलब्ध आहे; परंतु योग्य स्रोताने पीक-विशिष्ट उत्पादन किंवा सेंद्रिय पद्धतीला समर्थन दिले नाही.",
    hi: "कुछ मार्गदर्शन उपलब्ध है, लेकिन उपयुक्त स्रोत से फ़सल-विशिष्ट उत्पाद या जैविक तरीके का समर्थन नहीं मिला।",
  },
  treatmentComplete: {
    en: "Each option shown has a relevant source link. Product sources are not a substitute for checking the current label.",
    mr: "दाखवलेल्या प्रत्येक पर्यायासाठी संबंधित स्रोत दुवा आहे. उत्पादनाचा स्रोत सध्याचे लेबल तपासण्याचा पर्याय नाही.",
    hi: "दिखाए गए हर विकल्प के साथ संबंधित स्रोत लिंक है। उत्पाद स्रोत मौजूदा लेबल जाँचने का विकल्प नहीं है।",
  },
  treatmentOrganic: {
    en: "Organic sprays",
    mr: "सेंद्रिय / जैविक पर्याय",
    hi: "जैविक विकल्प",
  },
  treatmentChemical: {
    en: "Inorganic (chemical) sprays",
    mr: "रासायनिक पर्याय",
    hi: "रासायनिक विकल्प",
  },
  treatmentOrganicTab: { en: "Organic", mr: "सेंद्रिय", hi: "जैविक" },
  treatmentInorganicTab: { en: "Inorganic", mr: "रासायनिक", hi: "अकार्बनिक" },
  treatmentMissingCategory: {
    en: "No crop- and condition-specific option in this category could be supported by an authoritative source. No product is being suggested.",
    mr: "या विभागातील पीक व स्थितीसाठीचा पर्याय अधिकृत स्रोताने समर्थित केला नाही. कोणतेही उत्पादन सुचवलेले नाही.",
    hi: "इस श्रेणी में फ़सल और समस्या के लिए किसी विकल्प को आधिकारिक स्रोत का समर्थन नहीं मिला। कोई उत्पाद सुझाया नहीं जा रहा है।",
  },
  treatmentCommercialType: {
    en: "Source-supported product candidate — check current India label and registration",
    mr: "स्रोत-समर्थित उत्पादन पर्याय — सध्याचे भारतीय लेबल व नोंदणी तपासा",
    hi: "स्रोत-समर्थित उत्पाद विकल्प — मौजूदा भारतीय लेबल और पंजीकरण जाँचें",
  },
  treatmentIngredientType: {
    en: "Active ingredient supported by agricultural guidance; no brand or product verified",
    mr: "कृषी मार्गदर्शनाने समर्थित सक्रिय घटक; ब्रँड किंवा उत्पादन पडताळलेले नाही",
    hi: "कृषि मार्गदर्शन से समर्थित सक्रिय तत्व; ब्रांड या उत्पाद सत्यापित नहीं",
  },
  treatmentBiologicalType: {
    en: "Source-supported biological control; not a certification claim",
    mr: "स्रोत-समर्थित जैविक नियंत्रण; प्रमाणपत्राचा दावा नाही",
    hi: "स्रोत-समर्थित जैविक नियंत्रण; प्रमाणन का दावा नहीं",
  },
  treatmentGeneralOrganicType: {
    en: "General organic treatment; confirm suitability locally",
    mr: "सामान्य सेंद्रिय उपचार; स्थानिक पातळीवर योग्यतेची खात्री करा",
    hi: "सामान्य जैविक उपचार; स्थानीय उपयुक्तता की पुष्टि करें",
  },
  treatmentNoOptions: {
    en: "No named commercial product was identified for this section. Do not substitute a generic spray; use the non-chemical guidance above and confirm with your local KVK or agriculture officer.",
    mr: "या विभागासाठी नावासह व्यावसायिक उत्पादन ओळखता आले नाही. सामान्य फवारणीचा पर्याय वापरू नका; वरील विना-रासायनिक मार्गदर्शन वापरा आणि स्थानिक KVK किंवा कृषी अधिकाऱ्यांकडून खात्री करा.",
    hi: "इस अनुभाग के लिए किसी नामित व्यावसायिक उत्पाद की पहचान नहीं हुई। सामान्य स्प्रे का विकल्प न लें; ऊपर दिए गैर-रासायनिक सुझाव अपनाएँ और स्थानीय KVK या कृषि अधिकारी से पुष्टि करें।",
  },
  treatmentNoDirections: {
    en: "Formulation, method, dose, water volume, interval, maximum applications, PPE, pre-harvest interval and re-entry interval are unverified. Do not apply based on this suggestion; follow a current official label and consult a local expert.",
    mr: "फॉर्म्युलेशन, पद्धत, मात्रा, पाण्याचे प्रमाण, अंतर, कमाल फवारण्या, PPE, काढणीपूर्व अंतर आणि पुनःप्रवेश अंतर पडताळलेले नाही. या सूचनेवरून फवारणी करू नका; सध्याचे अधिकृत लेबल पाळा आणि स्थानिक तज्ज्ञांचा सल्ला घ्या.",
    hi: "फ़ॉर्मुलेशन, तरीका, मात्रा, पानी की मात्रा, अंतराल, अधिकतम उपयोग, PPE, कटाई-पूर्व अंतर और पुनःप्रवेश अंतर सत्यापित नहीं हैं। इस सुझाव के आधार पर छिड़काव न करें; मौजूदा आधिकारिक लेबल मानें और स्थानीय विशेषज्ञ से सलाह लें।",
  },
  treatmentDetails: {
    en: "Evidence and safety details",
    mr: "पुरावा व सुरक्षा तपशील",
    hi: "साक्ष्य और सुरक्षा विवरण",
  },
  treatmentRetrievedAt: {
    en: "Search completed",
    mr: "शोध पूर्ण",
    hi: "खोज पूरी हुई",
  },
  activeIngredient: { en: "Active ingredient", mr: "सक्रिय घटक", hi: "सक्रिय तत्व" },
  productBrand: { en: "Brand", mr: "ब्रँड", hi: "ब्रांड" },
  productFormulation: {
    en: "Formulation (source-supported)",
    mr: "फॉर्म्युलेशन (स्रोत-समर्थित)",
    hi: "फॉर्मुलेशन (स्रोत-समर्थित)",
  },
  targetLabel: { en: "For", mr: "यासाठी", hi: "के लिए" },
  precautions: { en: "Precautions", mr: "सावधगिरी", hi: "सावधानियाँ" },
  sourceAi: {
    en: "AI-generated interpretation",
    mr: "AI-निर्मित विश्लेषण",
    hi: "AI-निर्मित व्याख्या",
  },
  sourceAiBody: {
    en: "The crop, likely condition, symptoms and confidence come from an AI reading of your photo. Treatment suggestions and their reference sources are checked separately and listed below when available.",
    mr: "पीक, संभाव्य स्थिती, लक्षणे व विश्वास हे तुमच्या फोटोचे AI विश्लेषण आहे. उपचार पर्याय व उपलब्ध स्रोत वेगळे तपासून खाली दिले आहेत.",
    hi: "फ़सल, संभावित स्थिति, लक्षण और विश्वास आपकी फ़ोटो का AI विश्लेषण हैं। उपचार सुझाव और उपलब्ध स्रोत अलग से जाँचकर नीचे दिए गए हैं।",
  },
  sourceVerified: {
    en: "Retrieved source references",
    mr: "मिळालेले स्रोत संदर्भ",
    hi: "प्राप्त स्रोत संदर्भ",
  },
  model: { en: "Model", mr: "मॉडेल", hi: "मॉडल" },
  analysedAt: { en: "Analysed at", mr: "तपासले", hi: "जाँचा गया" },
  language: { en: "Language", mr: "भाषा", hi: "भाषा" },
  askExpert: {
    en: "Confirm this reading with your local Krishi Vigyan Kendra (KVK) or the district agriculture officer before spending on any input. Carry the affected plant part with you if possible.",
    mr: "कोणताही खर्च करण्यापूर्वी हे निदान स्थानिक कृषी विज्ञान केंद्र (KVK) किंवा जिल्हा कृषी अधिकाऱ्याकडून तपासा. शक्य असल्यास प्रभावित भाग सोबत न्या.",
    hi: "कोई भी खर्च करने से पहले इस निदान की पुष्टि स्थानीय कृषि विज्ञान केंद्र (KVK) या ज़िला कृषि अधिकारी से करें. संभव हो तो प्रभावित हिस्सा साथ ले जाएँ.",
  },
  workspace: { en: "Diagnosis workspace", mr: "तपासणी कक्ष", hi: "जाँच कक्ष" },
  invalidImage: {
    en: "That photo could not be read. Choose a clear JPG, PNG, WebP or AVIF image.",
    mr: "हा फोटो वाचता आला नाही. स्पष्ट JPG, PNG, WebP किंवा AVIF फोटो निवडा.",
    hi: "यह फ़ोटो पढ़ी नहीं जा सकी। साफ़ JPG, PNG, WebP या AVIF इमेज चुनें।",
  },
  networkError: {
    en: "Analysis could not be completed. Please check your connection and try again.",
    mr: "विश्लेषण पूर्ण होऊ शकले नाही. कृपया इंटरनेट तपासून पुन्हा प्रयत्न करा.",
    hi: "विश्लेषण पूरा नहीं हो सका. कृपया कनेक्शन जाँचकर फिर कोशिश करें.",
  },
  failureBusy: {
    en: "Analysis is temporarily busy. Wait a moment, then retry with the same photo.",
    mr: "विश्लेषण सेवा सध्या व्यस्त आहे. थोडा वेळ थांबून त्याच फोटोसह पुन्हा प्रयत्न करा.",
    hi: "विश्लेषण सेवा अभी व्यस्त है। थोड़ी देर बाद उसी फ़ोटो से फिर कोशिश करें।",
  },
  failureCredits: {
    en: "Analysis is temporarily unavailable. Please try again later.",
    mr: "विश्लेषण सध्या उपलब्ध नाही. कृपया नंतर पुन्हा प्रयत्न करा.",
    hi: "विश्लेषण अभी उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें।",
  },
  failureSetup: {
    en: "Photo check is temporarily unavailable. Please try again later.",
    mr: "फोटो तपासणी सध्या उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.",
    hi: "फ़ोटो जाँच अभी उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें।",
  },
  failureAuth: {
    en: "Your sign-in session needs attention. Sign in again before analysing this photo.",
    mr: "तुमच्या साइन-इन सत्राची पुन्हा पुष्टी आवश्यक आहे. फोटो तपासण्यापूर्वी पुन्हा साइन इन करा.",
    hi: "आपके साइन-इन सत्र की पुष्टि ज़रूरी है। इस फ़ोटो का विश्लेषण करने से पहले फिर साइन इन करें।",
  },
  failureTimeout: {
    en: "Analysis took too long. Your photo is still here; please retry.",
    mr: "विश्लेषणाला जास्त वेळ लागला. तुमचा फोटो येथेच आहे; कृपया पुन्हा प्रयत्न करा.",
    hi: "विश्लेषण में अधिक समय लगा। आपकी फ़ोटो यहीं है; कृपया फिर कोशिश करें।",
  },
  failureInvalidResponse: {
    en: "The analysis service returned an unreadable result. Your photo is safe; please retry.",
    mr: "विश्लेषण सेवेकडून वाचता न येणारा निकाल मिळाला. तुमचा फोटो सुरक्षित आहे; पुन्हा प्रयत्न करा.",
    hi: "विश्लेषण सेवा से पढ़ने योग्य नतीजा नहीं मिला। आपकी फ़ोटो सुरक्षित है; फिर कोशिश करें।",
  },
  failureGeneric: {
    en: "Analysis is temporarily unavailable. Your photo is safe; please check your connection and retry.",
    mr: "विश्लेषण सध्या उपलब्ध नाही. तुमचा फोटो सुरक्षित आहे; इंटरनेट तपासून पुन्हा प्रयत्न करा.",
    hi: "विश्लेषण अभी उपलब्ध नहीं है। आपकी फ़ोटो सुरक्षित है; कनेक्शन जाँचकर फिर कोशिश करें।",
  },
  unusableQuality: {
    en: "The photo quality is not clear enough",
    mr: "फोटोची गुणवत्ता पुरेशी स्पष्ट नाही",
    hi: "फ़ोटो की गुणवत्ता पर्याप्त साफ़ नहीं है",
  },
  unusableNotCrop: {
    en: "A crop plant is not clearly visible",
    mr: "पीक स्पष्टपणे दिसत नाही",
    hi: "फ़सल का पौधा स्पष्ट दिखाई नहीं दे रहा",
  },
  unusableInconclusive: {
    en: "The plant is visible, but the cause is uncertain",
    mr: "पीक दिसत आहे, पण कारण निश्चित नाही",
    hi: "पौधा दिखाई दे रहा है, लेकिन कारण स्पष्ट नहीं है",
  },
  saveError: {
    en: "The analysis could not be saved with its private photo. Please try again; no saved diagnosis was created.",
    mr: "विश्लेषणाचा खाजगी फोटोसह साठवण करता आली नाही. कृपया पुन्हा प्रयत्न करा; निदान इतिहासात साठवलेले नाही.",
    hi: "निजी फ़ोटो के साथ विश्लेषण सहेजा नहीं जा सका। कृपया फिर कोशिश करें; कोई निदान इतिहास में सहेजा नहीं गया।",
  },
  historyTitle: {
    en: "Your earlier checks",
    mr: "तुमच्या आधीच्या तपासण्या",
    hi: "आपकी पिछली जाँचें",
  },
  historyLoading: {
    en: "Loading your saved checks…",
    mr: "तुमच्या तपासण्या उघडत आहे…",
    hi: "आपकी जाँचें खुल रही हैं…",
  },
  historyError: {
    en: "Your saved checks could not be loaded. Please try again.",
    mr: "तुमच्या जतन केलेल्या तपासण्या लोड करता आल्या नाहीत. कृपया पुन्हा प्रयत्न करा.",
    hi: "आपकी सहेजी गई जाँचें लोड नहीं हो सकीं। कृपया फिर कोशिश करें।",
  },
  historyEmpty: {
    en: "Your successful crop checks are saved here privately, so you can compare them later.",
    mr: "तुमच्या यशस्वी तपासण्या येथे खासगीरित्या जतन होतात, नंतर तुलना करता येते.",
    hi: "आपकी सफल जाँचें यहाँ निजी रूप से सुरक्षित रहती हैं, बाद में तुलना कर सकते हैं.",
  },
  historyDelete: { en: "Delete this check", mr: "ही तपासणी हटवा", hi: "यह जाँच हटाएँ" },
  historyDeleteError: {
    en: "Could not delete this check. Please try again.",
    mr: "ही तपासणी हटवता आली नाही. कृपया पुन्हा प्रयत्न करा.",
    hi: "यह जाँच हटाई नहीं जा सकी। कृपया फिर कोशिश करें।",
  },
  clearHistory: { en: "Clear all", mr: "सर्व हटवा", hi: "सभी हटाएँ" },
  confirmClearHistory: { en: "Confirm clear", mr: "हटवण्याची खात्री", hi: "हटाने की पुष्टि" },
  clearingHistory: { en: "Clearing…", mr: "हटवत आहे…", hi: "हटा रहे हैं…" },
  cancel: { en: "Cancel", mr: "रद्द करा", hi: "रद्द करें" },
  historyPhotoUnavailable: {
    en: "This saved photo could not be reopened. Your diagnosis is still available below.",
    mr: "हा जतन केलेला फोटो पुन्हा उघडता आला नाही. तुमचे निदान खाली उपलब्ध आहे.",
    hi: "यह सहेजी गई फ़ोटो फिर नहीं खुल सकी। आपका निदान नीचे उपलब्ध है।",
  },
} as const;

const langLabel = { en: "English", mr: "मराठी", hi: "हिंदी" } as const;

type TabId = "overview" | "treatment" | "prevention";

function formatSprayName(raw: string): string {
  const cleaned = raw
    .replace(/\([^)]*?(?:cfu|spores?|×\s*10|x\s*10\^|10\^\d|\bha\b|\bacre\b)[^)]*\)/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*(?:x|×)\s*10(?:\^\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*(?:cfu\s*\/?\s*(?:ml|g|gm|l)?)?/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
  return cleaned || raw.trim();
}

function formatSprayDosage(raw: string): string {
  const cleaned = raw
    .replace(/\(\s*=\s*[^)]*\)/gi, "")
    .replace(/\([^)]*(?:\/\s*ha\b|per\s*ha\b|\/\s*acre\b|per\s*acre\b|hectare|cfu)[^)]*\)/gi, "")
    .replace(/,?\s*=\s*[\d.,–\- ]+\s*(?:ml|mL|l|L|g|gm|kg)\s*\/\s*(?:ha|acre)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[;,:\-–]\s*$/, "")
    .trim();
  return cleaned || raw.trim();
}

function LeafInsightMark({
  size = 18,
  color = "#14532D",
  className = "",
}: {
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M25.9 2C23.2 4.6 19.8 5.1 15.8 5.6C8 6.6 3.6 12.2 4.5 21.2C7.3 17 11.7 14.1 17.8 12.9C12.6 15.3 8.5 18.7 6.1 23C4.8 25.1 4.3 26.8 4.3 28.4C4.3 30.1 6.6 30.2 6.7 28.2C6.8 26.1 7.6 24.5 10.2 24.3C18.6 24.6 26.6 19.6 27.1 11C27.4 7.4 26.9 4.5 25.9 2ZM21.3 8.4A1.95 1.95 0 1 0 21.3 12.3A1.95 1.95 0 1 0 21.3 8.4Z"
        fill={color}
      />
    </svg>
  );
}

function Bullets({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0)
    return (
      <p className="mm-diagnose-body text-[14px] leading-[1.55] text-[#6B7280] dark:text-muted-foreground">
        {empty}
      </p>
    );
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item}
          className="mm-diagnose-body flex gap-2.5 text-[14px] leading-[1.55] text-[#1F2937] dark:text-foreground/90"
        >
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#14532D]/75 dark:bg-emerald-400/80" />
          <span className="mm-diagnose-body min-w-0 flex-1">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Block({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`diagnose-block mm-diagnose-card-3d rounded-2xl border border-[#E5E7EB] bg-white p-4 dark:border-white/10 dark:bg-card sm:p-5 ${className}`}
    >
      <h3 className="mm-diagnose-heading text-[15px] font-semibold tracking-[-0.015em] text-[#0F172A] dark:text-foreground sm:text-[15.5px]">
        {title}
      </h3>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** Compact circular AI-confidence indicator (SVG, no animation loops). */
function ConfidenceDial({ value, label }: { value: number; label: string }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative size-[52px] shrink-0 sm:size-[58px]">
        <svg viewBox="0 0 60 60" className="size-full -rotate-90">
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            strokeWidth="5.5"
            className="stroke-[#EEF0F2] dark:stroke-white/12"
          />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            strokeWidth="5.5"
            strokeLinecap="round"
            className="stroke-[#14532D] transition-[stroke-dashoffset] duration-700 ease-out dark:stroke-emerald-400"
            strokeDasharray={c}
            strokeDashoffset={c - (c * Math.max(0, Math.min(100, value))) / 100}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span className="mm-diagnose-mono text-[13px] font-semibold text-[#14532D] dark:text-emerald-400 sm:text-[14px]">
            {value}%
          </span>
        </div>
      </div>
      <div className="hidden min-w-0 sm:block">
        <p className="mm-diagnose-heading text-[12.5px] font-semibold text-[#374151] dark:text-slate-300">
          {label}
        </p>
      </div>
    </div>
  );
}

const cachedDiagnoseState = {
  preview: null as string | null,
  cropHint: "",
  result: null as DiagnosisResult | null,
  tab: "overview" as TabId,
  treatmentCategory: "organic" as "organic" | "inorganic",
};

export function DiagnosePage() {
  const { lang } = useLang();
  const s = <K extends keyof typeof L>(k: K) => L[k][lang];

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const scanRequestIdRef = useRef<string | null>(null);
  const analysisGenerationRef = useRef(0);
  const analysisInFlightRef = useRef(false);
  const refreshedPhotoIdsRef = useRef(new Set<string>());

  const [preview, setPreviewState] = useState<string | null>(() => cachedDiagnoseState.preview);
  const [cropHint, setCropHintState] = useState(() => cachedDiagnoseState.cropHint);
  const [busy, setBusy] = useState(false);
  const [result, setResultState] = useState<DiagnosisResult | null>(() => cachedDiagnoseState.result);
  const [error, setError] = useState<string | null>(null);
  const [historyActionError, setHistoryActionError] = useState<string | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [canRetry, setCanRetry] = useState(true);
  const [photoRefreshError, setPhotoRefreshError] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tab, setTabState] = useState<TabId>(() => cachedDiagnoseState.tab);
  const [treatmentCategory, setTreatmentCategoryState] = useState<"organic" | "inorganic">(
    () => cachedDiagnoseState.treatmentCategory,
  );

  const setPreview = (v: string | null | ((prev: string | null) => string | null)) => {
    setPreviewState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      cachedDiagnoseState.preview = next;
      return next;
    });
  };

  const setCropHint = (v: string | ((prev: string) => string)) => {
    setCropHintState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      cachedDiagnoseState.cropHint = next;
      return next;
    });
  };

  const setResult = (v: DiagnosisResult | null | ((prev: DiagnosisResult | null) => DiagnosisResult | null)) => {
    setResultState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      cachedDiagnoseState.result = next;
      return next;
    });
  };

  const setTab = (v: TabId | ((prev: TabId) => TabId)) => {
    setTabState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      cachedDiagnoseState.tab = next;
      return next;
    });
  };

  const setTreatmentCategory = (v: "organic" | "inorganic" | ((prev: "organic" | "inorganic") => "organic" | "inorganic")) => {
    setTreatmentCategoryState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      cachedDiagnoseState.treatmentCategory = next;
      return next;
    });
  };
  const [loadStep, setLoadStep] = useState(0);
  const diagnosis: DiagnosisOk | null = result?.ok && result.usable ? result : null;

  // Rotating status copy while the REAL request is in flight; no fake progress.
  useEffect(() => {
    if (!busy) {
      setLoadStep(0);
      return;
    }
    const id = setInterval(() => setLoadStep((n) => (n + 1) % 5), 950);
    return () => clearInterval(id);
  }, [busy]);

  const pick = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const generation = ++analysisGenerationRef.current;
      setBusy(false);
      setError(null);
      setCanRetry(true);
      setResult(null);
      setTab("treatment");
      setTreatmentCategory("organic");
      scanRequestIdRef.current = null;
      setPreview(null);
      setPhotoRefreshError(false);
      try {
        const image = await toCompactCropImageDataUrl(file);
        if (generation === analysisGenerationRef.current) setPreview(image);
      } catch (error) {
        if (generation === analysisGenerationRef.current) {
          const code = error instanceof Error ? error.message : "";
          setError(
            code === "IMAGE_TOO_LARGE"
              ? L.imageTooLarge[lang]
              : code === "IMAGE_TOO_SMALL"
                ? L.imageTooSmall[lang]
                : code === "UNSUPPORTED_IMAGE"
                  ? L.unsupportedImage[lang]
                  : L.invalidImage[lang],
          );
        }
      }
    },
    [lang],
  );

  /* -------------------------------------------------- saved history */
  const qc = useQueryClient();
  const listFn = useServerFn(listCropDiagnoses);
  const deleteFn = useServerFn(deleteCropDiagnosis);

  const cachedHistory = useMemo(
    () => readSwrCache<SavedDiagnosis[]>("crop-diagnoses", 30 * 60 * 1000),
    [],
  );

  const history = useQuery({
    queryKey: ["crop-diagnoses"],
    queryFn: ({ signal }) =>
      dedupedFetch(
        "crop-diagnoses",
        async () => {
          const rows = await listFn();
          writeSwrCache("crop-diagnoses", rows);
          return rows;
        },
        signal,
      ),
    retry: false,
    staleTime: 2 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    ...(cachedHistory
      ? {
          initialData: cachedHistory.data,
          initialDataUpdatedAt: cachedHistory.updatedAt,
        }
      : {}),
  });

  const treatmentFn = useServerFn(getDiagnosisTreatmentGuidance);
  const treatmentGuidance = useQuery({
    queryKey: ["diagnosis-treatment", diagnosis?.savedId, lang],
    queryFn: () => {
      if (!diagnosis?.savedId) throw new Error("TREATMENT_DIAGNOSIS_NOT_FOUND");
      return treatmentFn({ data: { diagnosisId: diagnosis.savedId, lang } });
    },
    enabled: Boolean(diagnosis?.savedId),
    retry: false,
    staleTime: 60 * 60_000,
    gcTime: 60 * 60_000,
  });
  const retryAfterMatch =
    treatmentGuidance.error instanceof Error
      ? treatmentGuidance.error.message.match(/(?:^|;)retry_after_ms=(\d+)/)
      : null;
  const retryAfterMs = retryAfterMatch ? Number(retryAfterMatch[1]) : 0;
  const [retryWaitSeconds, setRetryWaitSeconds] = useState(0);
  useEffect(() => {
    if (!Number.isSafeInteger(retryAfterMs) || retryAfterMs <= 0) {
      setRetryWaitSeconds(0);
      return;
    }
    const retryAt = Date.now() + retryAfterMs;
    let timer: number | undefined;
    const updateWait = () => {
      const remainingMs = Math.max(0, retryAt - Date.now());
      setRetryWaitSeconds(Math.ceil(remainingMs / 1000));
      if (remainingMs > 0) {
        timer = window.setTimeout(updateWait, remainingMs > 60_000 ? remainingMs - 60_000 : 1000);
      }
    };
    updateWait();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [retryAfterMs, treatmentGuidance.error]);
  const diagnosisManagementFallback = diagnosis ? buildDiagnosisManagementFallback(diagnosis) : [];

  const treatmentErrorText = () => {
    const message = treatmentGuidance.error instanceof Error ? treatmentGuidance.error.message : "";
    if (/unauthorized|invalid token|no user id/i.test(message)) {
      return s("treatmentAuthorization");
    }
    if (message.includes("TREATMENT_REQUEST_RATE_LIMITED")) return s("treatmentUsageLimit");
    if (message.includes("TREATMENT_PROVIDER_RATE_LIMITED")) return s("treatmentRateLimit");
    if (
      message.includes("TREATMENT_PROVIDER_INVALID_RESPONSE") ||
      message.includes("TREATMENT_PROVIDER_REQUEST_REJECTED")
    ) {
      return s("treatmentInvalidResponse");
    }
    if (message.includes("TREATMENT_PROVIDER_NOT_CONFIGURED")) return s("treatmentNotConfigured");
    if (message.includes("TREATMENT_PROVIDER_AUTH_FAILED")) return s("treatmentNotConfigured");
    if (
      message.includes("TREATMENT_PROVIDER_TIMEOUT") ||
      message.includes("TREATMENT_PROVIDER_UNAVAILABLE")
    ) {
      return s("treatmentUnavailable");
    }
    return s("treatmentError");
  };
  const treatmentCanRetry = () => {
    const message = treatmentGuidance.error instanceof Error ? treatmentGuidance.error.message : "";
    return !(
      message.includes("TREATMENT_PROVIDER_NOT_CONFIGURED") ||
      message.includes("TREATMENT_PROVIDER_AUTH_FAILED") ||
      message.includes("TREATMENT_PROVIDER_REQUEST_REJECTED") ||
      message.includes("TREATMENT_DIAGNOSIS_NOT_FOUND") ||
      /unauthorized|invalid token|no user id/i.test(message)
    );
  };

  const openSaved = (h: SavedDiagnosis) => {
    analysisGenerationRef.current += 1;
    setBusy(false);
    setError(null);
    setPreview(h.imageUrl);
    setPhotoRefreshError(false);
    setTab("overview");
    setResult({
      ok: true,
      usable: true,
      savedId: h.id,
      crop: h.crop ?? "",
      condition: h.condition ?? "",
      confidence: h.confidence,
      severity: h.severity,
      symptoms: h.symptoms,
      causes: h.causes,
      conditionsFavouring: [],
      sprayRecommendations: h.sprayRecommendations,
      whatItIs: h.whatItIs ?? "",
      whyItHappens: h.whyItHappens ?? "",
      whatToDoNow: h.whatToDoNow,
      prevention: h.prevention,
      monitoring: h.monitoring,
      uncertaintyNote: h.uncertaintyNote,
      analysedAt: h.createdAt,
      model: "saved",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const run = async () => {
    if (analysisInFlightRef.current || !preview || !preview.startsWith("data:")) {
      return;
    }
    analysisInFlightRef.current = true;
    const generation = analysisGenerationRef.current;
    const image = preview;
    const requestedCropHint = cropHint;
    const requestId = (scanRequestIdRef.current ??= crypto.randomUUID());
    setBusy(true);
    setError(null);
    setCanRetry(true);
    setResult(null);
    track("diagnose_started", { label: cropHint || null });
    try {
      const data = await diagnoseCropImage({
        data: {
          requestId,
          image,
          lang,
          ...(requestedCropHint ? { cropHint: requestedCropHint } : {}),
        },
      });
      if (generation !== analysisGenerationRef.current) return;
      setResult(data);
      setTab(data.ok && data.usable ? "treatment" : "overview");
      setTreatmentCategory("organic");
      track(data.ok ? "diagnose_completed" : "diagnose_failed", {
        label: requestedCropHint || null,
      });
      if (!data.ok) {
        setCanRetry(
          data.reason === "busy" ||
            data.reason === "timeout" ||
            data.reason === "unavailable" ||
            data.reason === "invalid_response",
        );
        setError(
          data.reason === "busy"
            ? L.failureBusy[lang]
            : data.reason === "no_credits"
              ? L.failureCredits[lang]
              : data.reason === "not_configured"
                ? L.failureSetup[lang]
                : data.reason === "timeout"
                  ? L.failureTimeout[lang]
                  : data.reason === "invalid_response"
                    ? L.failureInvalidResponse[lang]
                    : L.failureGeneric[lang],
        );
      } else {
        if (data.usable) scanRequestIdRef.current = null;
        void qc.invalidateQueries({ queryKey: ["crop-diagnoses"] });
      }
    } catch (error) {
      track("diagnose_failed");
      if (generation !== analysisGenerationRef.current) return;
      const message = error instanceof Error ? error.message : "";
      const needsAuthentication = /unauthorized|invalid token|no user id/i.test(message);
      const invalidImage = message === "INVALID_CROP_IMAGE";
      setCanRetry(!needsAuthentication && !invalidImage);
      setError(
        needsAuthentication
          ? L.failureAuth[lang]
          : error instanceof Error && error.message === "DIAGNOSIS_SAVE_FAILED"
            ? L.saveError[lang]
            : invalidImage
              ? L.invalidImage[lang]
              : L.networkError[lang],
      );
    } finally {
      analysisInFlightRef.current = false;
      if (generation === analysisGenerationRef.current) setBusy(false);
    }
  };

  const reset = () => {
    analysisGenerationRef.current += 1;
    setBusy(false);
    setPreview(null);
    setResult(null);
    setError(null);
    setPhotoRefreshError(false);
    setPhotoModalOpen(false);
    setCanRetry(true);
    scanRequestIdRef.current = null;
    setTab("overview");
    if (cameraRef.current) cameraRef.current.value = "";
    if (galleryRef.current) galleryRef.current.value = "";
  };

  const handleDeleteSaved = async (id: string) => {
    if (deletingIds.has(id) || clearingAll) return;
    setHistoryActionError(null);
    setConfirmClearAll(false);
    setDeletingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });

    const previous = qc.getQueryData<SavedDiagnosis[]>(["crop-diagnoses"]) ?? history.data ?? [];
    const optimistic = previous.filter((item) => item.id !== id);
    qc.setQueryData<SavedDiagnosis[]>(["crop-diagnoses"], optimistic);
    writeSwrCache("crop-diagnoses", optimistic);

    const wasViewingDeleted = diagnosis?.savedId === id;
    if (wasViewingDeleted) {
      reset();
    }

    try {
      await deleteFn({ data: { id } });
      void qc.invalidateQueries({ queryKey: ["crop-diagnoses"] });
    } catch {
      qc.setQueryData<SavedDiagnosis[]>(["crop-diagnoses"], previous);
      writeSwrCache("crop-diagnoses", previous);
      setHistoryActionError(L.historyDeleteError[lang]);
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleClearAllHistory = async () => {
    const items = qc.getQueryData<SavedDiagnosis[]>(["crop-diagnoses"]) ?? history.data ?? [];
    if (items.length === 0 || clearingAll) {
      setConfirmClearAll(false);
      return;
    }

    setHistoryActionError(null);
    setClearingAll(true);
    setConfirmClearAll(false);

    const results = await Promise.allSettled(
      items.map((item) => deleteFn({ data: { id: item.id } }).then(() => item.id)),
    );

    const deletedIds = new Set<string>();
    for (const outcome of results) {
      if (outcome.status === "fulfilled") {
        deletedIds.add(outcome.value);
      }
    }

    const remaining = items.filter((item) => !deletedIds.has(item.id));
    qc.setQueryData<SavedDiagnosis[]>(["crop-diagnoses"], remaining);
    writeSwrCache("crop-diagnoses", remaining);

    if (diagnosis?.savedId && deletedIds.has(diagnosis.savedId)) {
      reset();
    }

    if (remaining.length > 0) {
      setHistoryActionError(L.historyDeleteError[lang]);
    }

    setClearingAll(false);
    void qc.invalidateQueries({ queryKey: ["crop-diagnoses"] });
  };

  const tabs = [
    { id: "overview" as const, label: s("diagnosisTab"), icon: Stethoscope },
    { id: "treatment" as const, label: s("treatment"), icon: FlaskConical },
    { id: "prevention" as const, label: s("prevention"), icon: Leaf },
  ];

  const uploader = (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void pick(e.dataTransfer.files?.[0]);
      }}
      className={`diagnose-uploader rounded-2xl border bg-white p-4 transition-colors dark:bg-[#141A17] sm:p-6 ${
        dragging
          ? "border-[#14532D] bg-[#F7FBF8] ring-2 ring-[#14532D]/20 dark:border-[#22C55E] dark:bg-[#10261B]"
          : "border-[#E5E7EB] dark:border-white/[0.08]"
      }`}
    >
      <div className="flex items-center gap-2 text-[#14532D] dark:text-emerald-400">
        <LeafInsightMark size={18} color="currentColor" className="shrink-0" />
        <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-foreground">
          {s("aiAnalysis")}
        </h2>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
        {s("intro")}
      </p>

      {photoRefreshError && (
        <p className="mt-3 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200">
          {s("historyPhotoUnavailable")}
        </p>
      )}

      {preview && (
        <div className="diagnose-photo animate-scale-in relative mt-4 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] dark:border-white/10 dark:bg-muted/40">
          <img
            src={preview}
            alt="Crop photo selected for analysis"
            loading="lazy"
            decoding="async"
            className="aspect-[4/3] max-h-[260px] w-full object-cover sm:max-h-[300px]"
            onError={() => {
              const diagnosisId = diagnosis?.savedId;
              if (!diagnosisId || refreshedPhotoIdsRef.current.has(diagnosisId)) return;
              refreshedPhotoIdsRef.current.add(diagnosisId);
              void listFn()
                .then((saved) => {
                  qc.setQueryData(["crop-diagnoses"], saved);
                  const refreshed = saved.find((item) => item.id === diagnosisId);
                  if (refreshed?.imageUrl) setPreview(refreshed.imageUrl);
                  else {
                    setPreview(null);
                    setPhotoRefreshError(true);
                  }
                })
                .catch(() => {
                  setPreview(null);
                  setPhotoRefreshError(true);
                });
            }}
          />
          <div className="absolute right-2.5 top-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              className="press min-h-9 rounded-full border border-[#E5E7EB] bg-white/95 px-3 text-xs font-bold text-[#111827] shadow-xs backdrop-blur transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-white/15 dark:bg-card/95 dark:text-foreground dark:hover:bg-card"
            >
              {s("change")}
            </button>
            <button
              type="button"
              onClick={reset}
              aria-label={s("remove")}
              className="press grid size-9 place-items-center rounded-full border border-[#E5E7EB] bg-white/95 text-[#111827] shadow-xs backdrop-blur transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-white/15 dark:bg-card/95 dark:text-foreground dark:hover:bg-card"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      {/* Prominent Camera (clean surface + dynamic glow) & Gallery tiles */}
      <div className="mt-4 grid grid-cols-2 items-stretch gap-3.5">
        <div className="mm-diagnose-photo-glow flex h-full">
          <span aria-hidden="true" className="mm-diagnose-photo-glow-aura" />
          <span aria-hidden="true" className="mm-diagnose-photo-glow-ring" />
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className="press relative z-10 flex h-full min-h-[122px] w-full flex-col items-center justify-center gap-2.5 rounded-[15px] bg-white px-3 py-4 text-center text-[#0F172A] transition-[background-color,transform] duration-150 hover:bg-[#FAFDFB] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] focus-visible:ring-offset-2 dark:bg-[#141A17] dark:text-[#F2F5F3] dark:hover:bg-[#1C2420] sm:min-h-[128px] sm:px-4"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#14532D]/10 text-[#14532D] dark:bg-[#10261B] dark:text-[#34D399]">
              <Camera className="size-5" strokeWidth={2} />
            </span>
            <span className="mm-diagnose-heading flex min-h-[2.4em] items-center justify-center text-[14px] font-semibold leading-snug text-[#0F172A] dark:text-[#F2F5F3] sm:text-[15px]">
              {s("camera")}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="mm-diagnose-card-3d mm-diagnose-card-3d-interactive press flex h-full min-h-[122px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#E5E7EB] bg-white px-3 py-4 text-center text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] focus-visible:ring-offset-2 dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#F2F5F3] sm:min-h-[128px] sm:px-4"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#F3F4F6] text-[#374151] dark:bg-[#1C2420] dark:text-[#F2F5F3]">
            <ImageIcon className="size-5" strokeWidth={2} />
          </span>
          <span className="mm-diagnose-heading flex min-h-[2.4em] items-center justify-center text-[14px] font-semibold leading-snug text-[#111827] dark:text-[#F2F5F3] sm:text-[15px]">
            {s("gallery")}
          </span>
        </button>
      </div>

      <div className="mt-5 border-t border-[#EAECEF] pt-4 dark:border-white/[0.08]">
        <label
          htmlFor="crop-hint"
          className="block text-[11px] font-bold uppercase tracking-wide text-[#6B7280] dark:text-[#9AA8A0]"
        >
          {s("cropHint")}
        </label>
        <select
          id="crop-hint"
          value={cropHint}
          onChange={(e) => {
            setCropHint(e.target.value);
            scanRequestIdRef.current = null;
            if (busy) {
              analysisGenerationRef.current += 1;
              setBusy(false);
            }
          }}
          className="mt-1.5 min-h-12 w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#9CA3AF] focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:border-white/20 dark:focus:border-[#22C55E]"
        >
          <option value="">{s("notSure")}</option>
          {crops.map((c) => (
            <option key={c.id} value={c.commodity}>
              {c.name[lang]}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={!preview || busy || analysisInFlightRef.current}
          onClick={() => void run()}
          className={`mt-3.5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] focus-visible:ring-offset-2 ${
            preview
              ? "bg-[#14532D] text-white hover:bg-[#114425] disabled:cursor-wait disabled:bg-[#14532D]/85 dark:bg-[#10B981] dark:text-[#051A11]"
              : "cursor-not-allowed border border-[#E5E7EB] bg-[#F3F4F6] text-[#4B5563] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]"
          }`}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin text-current" />
          ) : (
            <LeafInsightMark
              size={16}
              color="currentColor"
              className={`shrink-0 ${preview ? "text-current" : "text-[#14532D] dark:text-emerald-400"}`}
            />
          )}
          <span>{busy ? s("analysing") : preview ? s("analyse") : s("pickFirst")}</span>
        </button>
      </div>

      {!preview && (
        <details className="group mt-4 border-t border-[#EAECEF] pt-3.5 dark:border-white/10">
          <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-xs font-bold text-[#374151] transition-colors hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-slate-200 dark:hover:text-white [&::-webkit-details-marker]:hidden">
            <span>{s("tips")}</span>
            <ChevronDown className="size-4 shrink-0 text-[#6B7280] transition-transform duration-200 group-open:rotate-180 dark:text-muted-foreground" />
          </summary>
          <ul className="mt-2.5 space-y-1.5 pb-1">
            {[s("tip1"), s("tip2"), s("tip3"), s("tip4")].map((tip) => (
              <li
                key={tip}
                className="flex gap-2 text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground"
              >
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#14532D]/70 dark:bg-emerald-400/80" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );

  const renderTreatmentOptions = (options: TreatmentRecommendation[]) =>
    options.length === 0 ? (
      <p className="text-sm leading-relaxed text-muted-foreground">{s("treatmentNoOptions")}</p>
    ) : (
      <div className="space-y-2.5 md:space-y-3">
        {options.map((recommendation, index) => (
          <article
            key={`${recommendation.sourceUrl}-${index}`}
            className="rounded-xl border border-border/70 p-3 md:rounded-2xl md:p-4"
          >
            <p className="inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              {recommendation.recommendationType === "commercial_product"
                ? s("treatmentCommercialType")
                : recommendation.recommendationType === "biological_control"
                  ? s("treatmentBiologicalType")
                  : recommendation.recommendationType === "general_organic_treatment"
                    ? s("treatmentGeneralOrganicType")
                    : s("treatmentIngredientType")}
            </p>
            <h3 className="mt-3 text-base font-bold">{recommendation.productName}</h3>
            {recommendation.brand && (
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{s("productBrand")}:</span>{" "}
                {recommendation.brand}
              </p>
            )}
            {recommendation.activeIngredient && (
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{s("activeIngredient")}:</span>{" "}
                {recommendation.activeIngredient}
              </p>
            )}
            {recommendation.formulation && (
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{s("productFormulation")}:</span>{" "}
                {recommendation.formulation}
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{s("targetLabel")}:</span>{" "}
              {recommendation.targetCrop} — {recommendation.targetCondition}
            </p>
            <p className="mt-3 text-sm leading-relaxed">{recommendation.rationale}</p>
            {recommendation.sourceUrl && recommendation.sourceName && (
              <a
                href={recommendation.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-sm font-semibold text-primary underline"
              >
                {recommendation.sourceName}
              </a>
            )}
            <details className="mt-3 rounded-xl border border-border/70 p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                {s("treatmentDetails")}
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {s("treatmentNoDirections")}
              </p>
              {recommendation.precautions.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-bold">{s("precautions")}</p>
                  <Bullets items={recommendation.precautions} empty={s("noInfo")} />
                </div>
              )}
            </details>
          </article>
        ))}
      </div>
    );

  const tabContent = (d: DiagnosisOk) => {
    const localizedSymptoms = localizeDiagnosisList(d.symptoms, lang);
    const localizedCauses = localizeDiagnosisList(d.causes, lang);
    const localizedEvidence = localizeDiagnosisText(d.whyItHappens || d.whatItIs || "", lang);
    const localizedNextSteps = localizeDiagnosisList(d.whatToDoNow, lang);
    const localizedPrevention = localizeDiagnosisList(d.prevention, lang);
    const localizedMonitoring = localizeDiagnosisList(d.monitoring, lang);

    switch (tab) {
      case "overview":
        return (
          <div className="space-y-4">
            <Block title={s("observed")}>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{s("symptoms")}</p>
                <div className="mt-2">
                  <Bullets items={localizedSymptoms} empty={s("noInfo")} />
                </div>
              </div>
              {localizedCauses.length > 0 && (
                <details className="mt-3.5 rounded-xl border border-border/80 bg-muted/20 p-3 shadow-xs">
                  <summary className="cursor-pointer text-xs sm:text-sm font-semibold">
                    {s("otherPossibilities")}
                  </summary>
                  <div className="mt-2.5">
                    <Bullets items={localizedCauses} empty={s("noInfo")} />
                  </div>
                </details>
              )}
            </Block>
            <Block title={s("evidence")}>
              <p className="text-sm leading-relaxed text-foreground/85">
                {localizedEvidence || s("noInfo")}
              </p>
            </Block>
            <Block title={s("nextSteps")}>
              {localizedNextSteps.length === 0 ? (
                <p className="text-sm leading-relaxed text-muted-foreground">{s("noInfo")}</p>
              ) : (
                <ol className="space-y-3">
                  {localizedNextSteps.map((step, index) => (
                    <li
                      key={`${index}-${step}`}
                      className="flex items-start gap-3 text-sm leading-relaxed"
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary shadow-xs">
                        {index + 1}
                      </span>
                      <span className="pt-0.5 text-foreground/85 font-medium">{step}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Block>
          </div>
        );
      case "treatment":
        return (
          <div className="space-y-3">
            {treatmentGuidance.isFetching && !treatmentGuidance.data && (
              <div
                role="status"
                aria-live="polite"
                aria-busy="true"
                className="mm-diagnose-card-3d flex items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3.5 dark:border-white/10 dark:bg-card"
              >
                <span className="mm-mitra-loader-orb shrink-0">
                  <span aria-hidden="true" className="mm-mitra-pulse-ring-1" />
                  <span aria-hidden="true" className="mm-mitra-aura-core" />
                  <span className="mm-mitra-loader-leaf text-[#14532D] dark:text-emerald-400">
                    <LeafInsightMark size={16} color="currentColor" />
                  </span>
                </span>
                <p className="mm-diagnose-heading text-[13.5px] font-medium text-[#374151] dark:text-foreground">
                  {s("treatmentLoading")}
                </p>
              </div>
            )}
            {treatmentGuidance.isError &&
              !treatmentGuidance.isFetching &&
              !treatmentGuidance.data && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
                  <p role="status" className="min-w-0 flex-1 leading-relaxed text-muted-foreground">
                    {treatmentErrorText()}
                  </p>
                  {diagnosis?.savedId && treatmentCanRetry() && (
                    <button
                      type="button"
                      disabled={treatmentGuidance.isFetching || retryWaitSeconds > 0}
                      onClick={() => void treatmentGuidance.refetch()}
                      className="press inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {treatmentGuidance.isFetching
                        ? s("treatmentLoading")
                        : retryWaitSeconds > 0
                          ? s("treatmentRetryWait").replace("{seconds}", String(retryWaitSeconds))
                          : s("treatmentRetry")}
                    </button>
                  )}
                </div>
              )}
            {!diagnosis?.savedId && (
              <p className="rounded-2xl border border-border/70 p-3 text-sm text-muted-foreground">
                {s("treatmentNeedsSaved")}
              </p>
            )}
            <div
              role="tablist"
              aria-label={s("organicSection")}
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-1 dark:border-white/10 dark:bg-muted/40"
            >
              {(
                [
                  ["organic", s("treatmentOrganicTab")],
                  ["inorganic", s("treatmentInorganicTab")],
                ] as const
              ).map(([category, label]) => (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-controls="treatment-category-panel"
                  aria-selected={treatmentCategory === category}
                  onClick={() => setTreatmentCategory(category)}
                  className={`mm-diagnose-heading h-10 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] sm:text-[13.5px] ${
                    treatmentCategory === category
                      ? "border border-[#E5E7EB] bg-white font-semibold text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:border-white/12 dark:bg-card dark:text-foreground"
                      : "text-[#6B7280] hover:text-[#111827] dark:text-muted-foreground dark:hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div id="treatment-category-panel" role="tabpanel" className="space-y-2.5">
              {treatmentCategory === "organic" ? (
                <section className="diagnose-block diagnose-organic mm-diagnose-card-3d rounded-2xl border border-[#DCEBE2] bg-white p-3.5 dark:border-emerald-400/25 dark:bg-card sm:p-4">
                  <h3 className="mm-diagnose-heading text-[15px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-foreground">
                    {s("treatmentOrganic")}
                  </h3>
                  <div className="mt-2.5">
                    {treatmentGuidance.data?.organic_sprays && treatmentGuidance.data.organic_sprays.length > 0 ? (
                      <div className="space-y-2">
                        {treatmentGuidance.data.organic_sprays.map((spray, idx) => {
                          const cleanName = formatSprayName(spray.name);
                          const cleanDosage = formatSprayDosage(spray.dosage);
                          return (
                            <article
                              key={`${idx}-${spray.name}`}
                              className="overflow-visible rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.08)] transition-[border-color,box-shadow] duration-150 hover:border-[#D1D5DB] hover:shadow-[0_4px_12px_-4px_rgba(15,23,42,0.12)] dark:border-white/10 dark:bg-background/60 dark:hover:border-white/20"
                            >
                              <div className="min-w-0 flex-1">
                                <h4 className="mm-diagnose-heading text-[14.5px] font-semibold leading-snug text-[#111827] break-words dark:text-foreground">
                                  {cleanName}
                                </h4>
                                {cleanDosage && (
                                  <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12.5px] leading-snug text-[#6B7280] dark:text-muted-foreground">
                                    <span className="mm-diagnose-body font-medium text-[#6B7280] dark:text-muted-foreground">
                                      {s("dosageLabel")}:
                                    </span>
                                    <span className="mm-diagnose-mono text-[13px] font-medium text-[#14532D] break-words dark:text-emerald-400">
                                      {cleanDosage}
                                    </span>
                                  </p>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : treatmentGuidance.data?.organicBiological?.length ? (
                      renderTreatmentOptions(treatmentGuidance.data.organicBiological)
                    ) : treatmentGuidance.isError ? (
                      <p className="mm-diagnose-body text-[14px] leading-[1.55] text-[#6B7280] dark:text-muted-foreground">
                        {s("noInfo")}
                      </p>
                    ) : treatmentGuidance.isFetching ? (
                      <p className="mm-diagnose-body text-[13.5px] text-[#6B7280] dark:text-muted-foreground">
                        {s("treatmentLoading")}
                      </p>
                    ) : (
                      <p className="mm-diagnose-body text-[14px] leading-[1.55] text-[#6B7280] dark:text-muted-foreground">
                        {s("noSpraysFound")}
                      </p>
                    )}
                  </div>
                </section>
              ) : (
                <section className="diagnose-block diagnose-chemical mm-diagnose-card-3d rounded-2xl border border-[#E5E7EB] bg-white p-3.5 dark:border-white/10 dark:bg-card sm:p-4">
                  <h3 className="mm-diagnose-heading text-[15px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-foreground">
                    {s("treatmentChemical")}
                  </h3>
                  <div className="mt-2.5">
                    {treatmentGuidance.data?.inorganic_sprays && treatmentGuidance.data.inorganic_sprays.length > 0 ? (
                      <div className="space-y-2">
                        {treatmentGuidance.data.inorganic_sprays.map((spray, idx) => {
                          const cleanName = formatSprayName(spray.name);
                          const cleanDosage = formatSprayDosage(spray.dosage);
                          return (
                            <article
                              key={`${idx}-${spray.name}`}
                              className="overflow-visible rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.08)] transition-[border-color,box-shadow] duration-150 hover:border-[#D1D5DB] hover:shadow-[0_4px_12px_-4px_rgba(15,23,42,0.12)] dark:border-white/10 dark:bg-background/60 dark:hover:border-white/20"
                            >
                              <div className="min-w-0 flex-1">
                                <h4 className="mm-diagnose-heading text-[14.5px] font-semibold leading-snug text-[#111827] break-words dark:text-foreground">
                                  {cleanName}
                                </h4>
                                {cleanDosage && (
                                  <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12.5px] leading-snug text-[#6B7280] dark:text-muted-foreground">
                                    <span className="mm-diagnose-body font-medium text-[#6B7280] dark:text-muted-foreground">
                                      {s("dosageLabel")}:
                                    </span>
                                    <span className="mm-diagnose-mono text-[13px] font-medium text-[#14532D] break-words dark:text-emerald-400">
                                      {cleanDosage}
                                    </span>
                                  </p>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : treatmentGuidance.data?.chemical?.length ? (
                      renderTreatmentOptions(treatmentGuidance.data.chemical)
                    ) : treatmentGuidance.isError ? (
                      <p className="mm-diagnose-body text-[14px] leading-[1.55] text-[#6B7280] dark:text-muted-foreground">
                        {s("noInfo")}
                      </p>
                    ) : treatmentGuidance.isFetching ? (
                      <p className="mm-diagnose-body text-[13.5px] text-[#6B7280] dark:text-muted-foreground">
                        {s("treatmentLoading")}
                      </p>
                    ) : (
                      <p className="mm-diagnose-body text-[14px] leading-[1.55] text-[#6B7280] dark:text-muted-foreground">
                        {s("noSpraysFound")}
                      </p>
                    )}
                  </div>
                </section>
              )}
            </div>
            <Block title={s("nonChemicalSteps")} className="diagnose-care">
              {treatmentGuidance.data?.non_chemical_steps && treatmentGuidance.data.non_chemical_steps.length > 0 ? (
                <Bullets
                  items={localizeDiagnosisList(treatmentGuidance.data.non_chemical_steps, lang)}
                  empty={s("noInfo")}
                />
              ) : treatmentGuidance.data?.generalCare && treatmentGuidance.data.generalCare.length > 0 ? (
                <Bullets
                  items={localizeDiagnosisList(treatmentGuidance.data.generalCare, lang)}
                  empty={s("noInfo")}
                />
              ) : !treatmentGuidance.isLoading && treatmentGuidance.isError ? (
                <Bullets items={localizeDiagnosisList(diagnosisManagementFallback, lang)} empty={s("noInfo")} />
              ) : (
                <Bullets items={[]} empty={s("noInfo")} />
              )}
            </Block>
          </div>
        );
      case "prevention":
        return (
          <div className="space-y-3">
            <Block title={s("prevention")} className="diagnose-care">
              <Bullets items={localizedPrevention} empty={s("noInfo")} />
            </Block>
            <Block title={s("monitoring")} className="diagnose-care">
              <Bullets items={localizedMonitoring} empty={s("noInfo")} />
            </Block>
          </div>
        );
    }
  };

  const showingDiagnosis = Boolean(!busy && diagnosis);

  return (
    <Screen className="sm:max-w-3xl">
      <TopBar
        title={s("title")}
        subtitle={s("subtitle")}
        back="/home"
        className="lg:hidden"
        action={
          preview || result ? (
            <button
              type="button"
              onClick={reset}
              aria-label={s("again")}
              className="press grid size-9 place-items-center rounded-full bg-muted"
            >
              <RefreshCw className="size-4" />
            </button>
          ) : undefined
        }
      />

      <div
        data-diagnose-page="true"
        className="diagnose-page mx-auto w-full max-w-xl px-0.5 pb-8 pt-3 sm:px-2 md:pt-4 lg:max-w-2xl lg:px-0 lg:pt-6"
      >
        {/* Always-mounted file inputs so camera & gallery triggers work from both upload & result views */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label={s("camera")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = "";
            void pick(file);
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={s("gallery")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = "";
            void pick(file);
          }}
        />

        {/* Desktop workspace header matching other MarketMitra screens */}
        <header className="mb-6 hidden items-end justify-between gap-6 border-b border-[#E5E7EB] pb-5 dark:border-white/10 lg:flex">
          <div className="min-w-0">
            <p className="mm-diagnose-heading text-[11px] font-bold uppercase tracking-[0.16em] text-[#14532D] dark:text-emerald-400">
              {s("workspace")}
            </p>
            <h1 className="mm-diagnose-heading mt-1 text-3xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-foreground">
              {s("title")}
            </h1>
            <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
              {s("deskSubtitle")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#6B7280] dark:border-white/10 dark:bg-card dark:text-muted-foreground">
              {langLabel[lang]}
            </span>
            {(preview || result) && (
              <button
                type="button"
                onClick={reset}
                className="press flex items-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F9FAFB] dark:border-white/12 dark:bg-card dark:text-foreground dark:hover:bg-muted"
              >
                <RefreshCw className="size-4" />
                {s("again")}
              </button>
            )}
          </div>
        </header>

        <div className="diagnose-workspace mx-auto w-full space-y-3.5">
          {!showingDiagnosis && <div className="min-w-0">{uploader}</div>}

          {busy && (
            <div
              role="status"
              aria-live="polite"
              className="mm-diagnose-card-3d animate-fade-in grid place-items-center rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center dark:border-white/10 dark:bg-card"
            >
              <div className="flex flex-col items-center gap-3.5">
                <span className="mm-mitra-loader-orb shrink-0">
                  <span aria-hidden="true" className="mm-mitra-pulse-ring-1" />
                  <span aria-hidden="true" className="mm-mitra-pulse-ring-2" />
                  <span aria-hidden="true" className="mm-mitra-aura-core" />
                  <span className="mm-mitra-loader-leaf text-[#14532D] dark:text-emerald-400">
                    <LeafInsightMark size={19} color="currentColor" />
                  </span>
                </span>
                <p
                  key={loadStep}
                  className="mm-diagnose-heading mm-mitra-status-shimmer mm-mitra-stage-text text-[14.5px] font-semibold tracking-[-0.01em] dark:text-foreground"
                >
                  {[s("loading1"), s("loading2"), s("loading3"), s("loading4"), s("loading5")][loadStep]}
                </p>
              </div>
            </div>
          )}

          {!busy && error && (
            <div className="mm-diagnose-card-3d animate-fade-in flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/70 p-4 text-sm font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-2">
                <p>{error}</p>
                {preview && canRetry && (
                  <button
                    type="button"
                    onClick={() => void run()}
                    className="font-semibold text-[#14532D] underline underline-offset-2 dark:text-emerald-400"
                  >
                    {s("retry")}
                  </button>
                )}
              </div>
            </div>
          )}

          {!busy && result?.ok && !result.usable && (
            <div className="mm-diagnose-card-3d animate-fade-in rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-950/35 sm:p-5">
              <p className="mm-diagnose-heading flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="size-4 shrink-0" />
                {result.issueType === "not_crop"
                  ? s("unusableNotCrop")
                  : result.issueType === "inconclusive"
                    ? s("unusableInconclusive")
                    : s("unusableQuality")}
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {result.imageIssues.map((issue) => (
                  <li
                    key={issue}
                    className="flex gap-2 text-sm leading-relaxed text-[#4B5563] dark:text-slate-300"
                  >
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-500" />
                    <span>{issue}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm leading-relaxed text-[#4B5563] dark:text-slate-300">
                {result.advice}
              </p>
              <button
                type="button"
                onClick={reset}
                className="press mt-3.5 inline-flex h-10 items-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F9FAFB] dark:border-white/15 dark:bg-card dark:text-foreground dark:hover:bg-muted"
              >
                <RefreshCw className="size-3.5" />
                {s("again")}
              </button>
            </div>
          )}

          {showingDiagnosis && diagnosis && (
            <div className="diagnose-results animate-fade-in space-y-3.5">
              {/* Compact single-row 3D Summary Card (zero severity clutter, immediate access to treatments) */}
              <div className="diagnose-summary mm-diagnose-card-3d rounded-2xl border border-[#E5E7EB] bg-white p-3.5 dark:border-white/10 dark:bg-card sm:p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {preview ? (
                      <button
                        type="button"
                        onClick={() => setPhotoModalOpen(true)}
                        aria-label="Preview crop photo"
                        className="group relative size-14 shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] shadow-xs transition-transform hover:scale-[1.03] active:scale-[0.98] dark:border-white/10 dark:bg-muted/40 sm:size-16"
                      >
                        <img
                          src={preview}
                          alt="Crop photo thumbnail"
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                          onError={() => {
                            const diagnosisId = diagnosis.savedId;
                            if (!diagnosisId || refreshedPhotoIdsRef.current.has(diagnosisId)) return;
                            refreshedPhotoIdsRef.current.add(diagnosisId);
                            void listFn()
                              .then((saved) => {
                                qc.setQueryData(["crop-diagnoses"], saved);
                                const refreshed = saved.find((item) => item.id === diagnosisId);
                                if (refreshed?.imageUrl) setPreview(refreshed.imageUrl);
                                else {
                                  setPreview(null);
                                  setPhotoRefreshError(true);
                                }
                              })
                              .catch(() => {
                                setPreview(null);
                                setPhotoRefreshError(true);
                              });
                          }}
                        />
                      </button>
                    ) : (
                      <span className="grid size-14 shrink-0 place-items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] text-[#14532D] dark:border-white/10 dark:bg-muted/40 dark:text-emerald-400 sm:size-16">
                        <LeafInsightMark size={22} color="currentColor" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-[#6B7280] dark:text-muted-foreground">
                        {diagnosis.crop}
                      </p>
                      <p className="mm-diagnose-heading mt-0.5 line-clamp-2 text-[16.5px] font-bold leading-snug tracking-[-0.015em] text-[#0F172A] dark:text-foreground sm:text-[18.5px]">
                        {diagnosis.condition}
                      </p>
                    </div>
                  </div>

                  {diagnosis.confidence !== null && (
                    <div className="shrink-0">
                      <ConfidenceDial value={diagnosis.confidence} label={s("confidence")} />
                    </div>
                  )}
                </div>

                {/* Compact quick-action bar inside summary card */}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F1F3F5] pt-2.5 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => galleryRef.current?.click()}
                    className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[12px] font-semibold text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-white/12 dark:bg-background/60 dark:text-foreground dark:hover:bg-muted"
                  >
                    <ImageIcon className="size-3.5 text-[#14532D] dark:text-emerald-400" />
                    <span>{s("change")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[12px] font-semibold text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-white/12 dark:bg-background/60 dark:text-foreground dark:hover:bg-muted"
                  >
                    <RefreshCw className="size-3.5 text-[#14532D] dark:text-emerald-400" />
                    <span>{s("again")}</span>
                  </button>
                </div>
              </div>

              <div
                role="tablist"
                aria-label={s("aiAnalysis")}
                onKeyDown={(event) => {
                  const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
                  if (!keys.includes(event.key)) return;
                  event.preventDefault();
                  const buttons = Array.from(
                    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
                  );
                  const currentIndex = buttons.findIndex(
                    (button) => button === event.currentTarget.ownerDocument.activeElement,
                  );
                  const nextIndex =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? buttons.length - 1
                        : (currentIndex +
                            (event.key === "ArrowRight" ? 1 : -1) +
                            buttons.length) %
                          buttons.length;
                  buttons[nextIndex]?.focus();
                  buttons[nextIndex]?.click();
                }}
                className="diagnose-tabs grid w-full grid-cols-3 gap-2 py-0.5"
              >
                {tabs.map(({ id, label, icon: Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      role="tab"
                      id={`diagnosis-tab-${id}`}
                      aria-controls="diagnosis-panel"
                      type="button"
                      aria-selected={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setTab(id)}
                      className={`mm-diagnose-heading flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-[13px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] focus-visible:ring-offset-2 sm:px-3.5 sm:text-[13.5px] ${
                        active
                          ? "border-[#14532D] bg-[#14532D] text-white shadow-[0_4px_12px_-4px_rgba(20,83,45,0.35)] dark:border-primary dark:bg-primary dark:text-primary-foreground"
                          : "border-[#E5E7EB] bg-white text-[#4B5563] shadow-[0_2px_6px_-2px_rgba(15,23,42,0.05)] hover:border-[#D1D5DB] hover:bg-[#F9FAFB] hover:text-[#111827] dark:border-white/10 dark:bg-card dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
                      }`}
                    >
                      <Icon className="size-3.5 shrink-0" strokeWidth={1.9} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div
                id="diagnosis-panel"
                role="tabpanel"
                aria-labelledby={`diagnosis-tab-${tab}`}
                tabIndex={0}
                className="diagnose-tab-panel space-y-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D]"
              >
                {tabContent(diagnosis)}
              </div>
            </div>
          )}
        </div>

        {/* ---------------------------------------------- saved history */}
        <section className="diagnose-history mx-auto mt-6 w-full border-t border-[#E5E7EB] pt-5 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HistoryIcon className="size-4 text-[#14532D] dark:text-[#34D399]" strokeWidth={2} />
              <h2 className="mm-diagnose-heading text-base font-bold text-[#0F172A] dark:text-[#F2F5F3]">
                {s("historyTitle")}
              </h2>
            </div>

            {(history.data?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2">
                {confirmClearAll ? (
                  <>
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => void handleClearAllHistory()}
                      className="press inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-2.5 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                    >
                      {clearingAll && <Loader2 className="size-3 animate-spin" />}
                      <span>{clearingAll ? s("clearingHistory") : s("confirmClearHistory")}</span>
                    </button>
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => setConfirmClearAll(false)}
                      className="press inline-flex h-8 items-center rounded-lg border border-[#D1D5DB] bg-white px-2.5 text-xs font-semibold text-[#374151] transition-colors hover:bg-[#F9FAFB] dark:border-white/15 dark:bg-card dark:text-foreground dark:hover:bg-muted"
                    >
                      {s("cancel")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={clearingAll}
                    onClick={() => setConfirmClearAll(true)}
                    className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-[#6B7280] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-white/12 dark:bg-card dark:text-muted-foreground dark:hover:border-red-500/40 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                  >
                    <Trash2 className="size-3.5" />
                    <span>{s("clearHistory")}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {historyActionError && (
            <p className="mt-2.5 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300">
              {historyActionError}
            </p>
          )}

          {history.isLoading ? (
            <DiagnosisHistorySkeleton count={3} />
          ) : history.isError ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
              <span>{s("historyError")}</span>
              <button
                type="button"
                onClick={() => void history.refetch()}
                className="font-bold text-[#14532D] underline underline-offset-2 dark:text-emerald-400"
              >
                {s("retry")}
              </button>
            </div>
          ) : (history.data?.length ?? 0) === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
              {s("historyEmpty")}
            </p>
          ) : (
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {history.data?.map((h) => {
                const isDeleting = deletingIds.has(h.id) || clearingAll;
                return (
                  <li
                    key={h.id}
                    className={`mm-diagnose-card-3d mm-diagnose-card-3d-interactive group flex min-w-0 items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 dark:border-white/10 dark:bg-card ${
                      isDeleting ? "opacity-50" : ""
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => openSaved(h)}
                      className="press flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {h.imageUrl ? (
                        <img
                          src={h.imageUrl}
                          alt={h.condition ?? s("historyTitle")}
                          loading="lazy"
                          decoding="async"
                          className="size-14 shrink-0 rounded-xl border border-[#E5E7EB] object-cover dark:border-white/10"
                        />
                      ) : (
                        <span className="grid size-14 shrink-0 place-items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] dark:border-white/10 dark:bg-muted/40">
                          <Leaf className="size-5 text-[#14532D]/70 dark:text-emerald-400/80" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="mm-diagnose-heading line-clamp-2 break-words text-[14px] font-semibold leading-snug text-[#111827] group-hover:text-[#14532D] dark:text-foreground dark:group-hover:text-emerald-400">
                          {h.condition || s("condition")}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-[#6B7280] dark:text-muted-foreground">
                          <span className="truncate font-medium text-[#4B5563] dark:text-slate-300">
                            {h.crop || s("notSure")}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="mm-diagnose-mono text-[11.5px] text-[#6B7280] dark:text-muted-foreground">
                            {new Date(h.createdAt).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                          {h.confidence ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="mm-diagnose-mono text-[11.5px] font-medium text-[#14532D] dark:text-emerald-400">
                                {h.confidence}%
                              </span>
                            </>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      aria-label={s("historyDelete")}
                      title={s("historyDelete")}
                      onClick={() => void handleDeleteSaved(h.id)}
                      className="press grid size-9 shrink-0 place-items-center rounded-xl text-[#6B7280] transition-colors hover:bg-red-50 hover:text-red-600 disabled:pointer-events-none dark:text-muted-foreground dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      {isDeleting ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <X className="size-4" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Lightweight tap-to-preview photo lightbox modal */}
        {photoModalOpen && preview && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Crop photo preview"
            onClick={() => setPhotoModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-2xl dark:border-white/12 dark:bg-card"
            >
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                aria-label="Close photo preview"
                className="press absolute right-4 top-4 z-10 grid size-9 place-items-center rounded-full border border-[#E5E7EB] bg-white/95 text-[#111827] shadow-sm hover:bg-white dark:border-white/15 dark:bg-card/95 dark:text-foreground dark:hover:bg-card"
              >
                <X className="size-4" />
              </button>
              <img
                src={preview}
                alt="Full crop photo"
                decoding="async"
                className="max-h-[75vh] w-full rounded-xl bg-[#F8FAFC] object-contain dark:bg-background"
              />
            </div>
          </div>
        )}
      </div>
    </Screen>
  );
}
