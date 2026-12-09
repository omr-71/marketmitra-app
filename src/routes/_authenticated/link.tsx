import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Handshake,
  ImageOff,
  Loader2,
  MapPin,
  Package,
  Pause,
  Phone,
  Play,
  Plus,
  Search,
  Sparkles,
  Tractor,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { LinkNetworkSkeleton, MatchCandidatesSkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { Reveal } from "@/components/reveal";
import { useAuth } from "@/lib/auth";
import { useLang, type Lang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/format";
import { dedupedFetch, readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import {
  approxDistance,
  MACHINE_TYPES,
  PRICING_MODELS,
  pricingLabel,
  RESOURCE_TYPES,
  shareCost,
  typeLabel,
  type BudgetMode,
  type LinkCategory,
  type PricingModel,
} from "@/lib/link-types";
import {
  createLinkListing,
  createLinkRequest,
  createMatchRequest,
  extendLinkListing,
  getLinkOverview,
  getMatchContact,
  getRequestMatches,
  pauseLinkListing,
  removeLinkListing,
  resumeLinkListing,
  updateMatchStatus,
} from "@/lib/link.functions";

export const Route = createFileRoute("/_authenticated/link")({
  head: () =>
    buildPageHead({
      title: "Mitra Link — Local Farm Resource Network | MarketMitra",
      description:
        "Coordinate tractors, harvesters, crates, and farm equipment with nearby farmers on Mitra Link.",
      path: "/link",
    }),
  component: LinkPage,
});

/* ------------------------------- link copy -------------------------------- */

const LINK_COPY = {
  subtitle: {
    en: "Your local farm resource network",
    mr: "जवळच्या शेतकऱ्यांशी यंत्रे व साधने शेअर करा",
    hi: "पास के किसानों से मशीनें और संसाधन साझा करें",
  },
  heroTitle: {
    en: "Share machines and farm resources with verified neighbours",
    mr: "जवळच्या शेतकऱ्यांसोबत यंत्रे आणि शेती साधने शेअर करा",
    hi: "पास के किसानों के साथ मशीनें और खेती के साधन साझा करें",
  },
  heroBody: {
    en: "Every listing, price and availability window here is entered by a real farmer. Nothing is estimated on your behalf.",
    mr: "येथील प्रत्येक साधनाची माहिती, भाडे आणि वेळ प्रत्यक्ष शेतकऱ्याने टाकली आहे. कोणताही अंदाज स्वतःहून लावलेला नाही.",
    hi: "यहाँ हर मशीन की जानकारी, भाड़ा और समय असली किसान ने खुद भरा है। कोई अंदाज़ा अपने आप नहीं जोड़ा गया।",
  },
  networkPulse: { en: "Network pulse", mr: "नेटवर्क स्थिती", hi: "नेटवर्क स्थिति" },
  yourActivity: { en: "Your Mitra Link activity", mr: "तुमचे Mitra Link अपडेट्स", hi: "आपकी Mitra Link गतिविधि" },
  liveBadge: { en: "Live", mr: "सुरू", hi: "चालू" },
  activeResources: { en: "Active resources", mr: "उपलब्ध साधने", hi: "उपलब्ध संसाधन" },
  opportunities: { en: "Opportunities", mr: "एकत्रित संधी", hi: "अवसर" },
  myRequests: { en: "My requests", mr: "माझ्या विनंत्या", hi: "मेरे अनुरोध" },
  myMatches: { en: "My matches", mr: "जुळलेले व्यवहार", hi: "मेरी मैचिंग" },
  providerMatches: { en: "Provider matches", mr: "मालक जुळणी", hi: "मालिक मिलान" },
  pausedResources: { en: "Paused resources", mr: "थांबवलेली साधने", hi: "रुके संसाधन" },
  iNeed: { en: "I NEED", mr: "मला हवे आहे", hi: "मुझे चाहिए" },
  iNeedSub: { en: "Find what you need nearby", mr: "जवळ यंत्र किंवा साहित्य शोधा", hi: "पास में मशीन या सामान खोजें" },
  iHave: { en: "I HAVE", mr: "माझ्याकडे आहे", hi: "मेरे पास है" },
  iHaveSub: { en: "Share a resource", mr: "तुमचे यंत्र किंवा साहित्य शेअर करा", hi: "अपनी मशीन या सामान साझा करें" },
  loadErrorTitle: {
    en: "Mitra Link could not load right now.",
    mr: "Mitra Link आत्ता उघडू शकले नाही.",
    hi: "Mitra Link अभी लोड नहीं हो सका।",
  },
  loadErrorBody: {
    en: "Please check your connection and try again.",
    mr: "कृपया इंटरनेट तपासून पुन्हा प्रयत्न करा.",
    hi: "कृपया इंटरनेट जाँचकर फिर कोशिश करें।",
  },
  tryAgain: { en: "Try again", mr: "पुन्हा प्रयत्न करा", hi: "फिर कोशिश करें" },
  liveOpportunities: { en: "Live opportunities", mr: "जवळच्या एकत्रित संधी", hi: "पास के साझा अवसर" },
  noOpportunities: {
    en: "No verified opportunities nearby right now.",
    mr: "सध्या जवळ कोणतीही एकत्रित संधी उपलब्ध नाही.",
    hi: "अभी आसपास कोई साझा अवसर नहीं है।",
  },
  resourcesNearby: { en: "Resources shared nearby", mr: "जवळ उपलब्ध साधने", hi: "पास में उपलब्ध संसाधन" },
  noResourcesNearby: {
    en: "No resources shared nearby yet.",
    mr: "अजून जवळ कोणीही साधन शेअर केलेले नाही.",
    hi: "अभी आसपास किसी ने संसाधन साझा नहीं किया है।",
  },
  locationNotSet: { en: "Location not set", mr: "ठिकाण निवडलेले नाही", hi: "लोकेशन नहीं चुनी है" },
  noRequestsYet: {
    en: "You have not created a request yet.",
    mr: "तुम्ही अजून कोणतीही विनंती केलेली नाही.",
    hi: "आपने अभी तक कोई अनुरोध नहीं किया है।",
  },
  myResources: { en: "My resources", mr: "माझी साधने", hi: "मेरे संसाधन" },
  noResourcesYet: {
    en: "You have not shared a machine or resource yet.",
    mr: "तुम्ही अजून कोणतेही यंत्र किंवा साहित्य शेअर केलेले नाही.",
    hi: "आपने अभी तक कोई मशीन या सामान साझा नहीं किया है।",
  },
  noMatchesYet: {
    en: "No matches yet. Create a request to start.",
    mr: "अजून कोणतीही जुळणी झालेली नाही. सुरू करण्यासाठी विनंती करा.",
    hi: "अभी कोई मिलान नहीं हुआ है। शुरू करने के लिए अनुरोध करें।",
  },
  photoMissing: { en: "No photo", mr: "फोटो नाही", hi: "फ़ोटो नहीं" },
  free: { en: "Free", mr: "मोफत", hi: "मुफ़्त" },
  negotiable: { en: "Negotiable", mr: "बोलणी करून", hi: "बातचीत से" },
  priceNotStated: { en: "Price not set", mr: "दर दिलेला नाही", hi: "भाड़ा नहीं दिया" },
  manage: { en: "Manage", mr: "व्यवस्थापन", hi: "मैनेज करें" },
  machine: { en: "Machine", mr: "यंत्र", hi: "मशीन" },
  farmResource: { en: "Farm resource", mr: "शेती साहित्य", hi: "खेती सामान" },
  verified: { en: "Verified", mr: "पडताळलेले", hi: "वेरिफाइड" },
  verifiedFarmer: { en: "Verified farmer", mr: "पडताळलेले शेतकरी", hi: "वेरिफाइड किसान" },
  verifiedProvider: { en: "Verified provider", mr: "पडताळलेले मालक", hi: "वेरिफाइड मालिक" },
  conditionLabel: { en: "Condition", mr: "स्थिती", hi: "हालत" },
  resourceManagement: { en: "Resource management", mr: "साधन व्यवस्थापन", hi: "संसाधन प्रबंधन" },
  availability: { en: "Availability", mr: "उपलब्धता", hi: "उपलब्धता" },
  description: { en: "Description", mr: "माहिती", hi: "विवरण" },
  serviceArea: { en: "Service area", mr: "सेवा भाग", hi: "सेवा क्षेत्र" },
  quickActions: { en: "Quick actions", mr: "झटपट पर्याय", hi: "झटपट विकल्प" },
  pauseListing: { en: "Pause listing", mr: "साधन थांबवा", hi: "लिस्टिंग रोकें" },
  pauseHint: {
    en: "Temporarily stop new matches without deleting your resource",
    mr: "साधन न काढता तात्पुरत्या नवीन विनंत्या थांबवा",
    hi: "संसाधन हटाए बिना नए अनुरोध कुछ समय के लिए रोकें",
  },
  resumeListing: { en: "Resume listing", mr: "पुन्हा सुरू करा", hi: "फिर से चालू करें" },
  resumeHint: {
    en: "Make this resource available for matching again",
    mr: "हे साधन पुन्हा शेतकऱ्यांना उपलब्ध करा",
    hi: "यह संसाधन फिर से किसानों के लिए उपलब्ध करें",
  },
  extendAvailability: { en: "Extend availability", mr: "तारीख वाढवा", hi: "तारीख बढ़ाएँ" },
  extendHint: { en: "Choose a new end date", mr: "नवीन शेवटची तारीख निवडा", hi: "नई आखिरी तारीख चुनें" },
  extendCta: { en: "Extend", mr: "वाढवा", hi: "बढ़ाएँ" },
  removeListing: { en: "Remove listing", mr: "साधन काढा", hi: "लिस्टिंग हटाएँ" },
  removeHint: {
    en: "Hide this resource from Mitra Link permanently",
    mr: "हे साधन Mitra Link वरून कायमचे काढून टाका",
    hi: "यह संसाधन Mitra Link से हमेशा के लिए हटाएँ",
  },
  removeConfirmTitle: { en: "Remove this resource?", mr: "हे साधन काढायचे का?", hi: "यह संसाधन हटाएँ?" },
  removeConfirmBody: {
    en: "The listing will no longer appear as available. Past match history stays saved.",
    mr: "हे साधन पुढे उपलब्ध दिसणार नाही. जुन्या व्यवहारांची नोंद सुरक्षित राहील.",
    hi: "यह आगे उपलब्ध नहीं दिखेगा। पुराने रिकॉर्ड सुरक्षित रहेंगे।",
  },
  keepListing: { en: "Keep listing", mr: "राहू द्या", hi: "रहने दें" },
  removeCta: { en: "Remove", mr: "काढा", hi: "हटाएँ" },
  updatingResource: { en: "Updating…", mr: "अपडेट होत आहे…", hi: "अपडेट हो रहा है…" },
  toastPaused: {
    en: "Listing paused.",
    mr: "साधन तात्पुरते थांबवले आहे.",
    hi: "लिस्टिंग रोक दी गई है।",
  },
  toastResumed: {
    en: "Listing is live again.",
    mr: "साधन पुन्हा सुरू झाले आहे.",
    hi: "लिस्टिंग फिर से चालू हो गई है।",
  },
  toastExtended: {
    en: "Availability extended.",
    mr: "उपलब्धतेची तारीख वाढवली आहे.",
    hi: "उपलब्धता की तारीख बढ़ा दी गई है।",
  },
  toastRemoved: {
    en: "Resource removed from Mitra Link.",
    mr: "साधन Mitra Link वरून काढले.",
    hi: "संसाधन Mitra Link से हटा दिया गया।",
  },
  clusterFound: { en: "Shared opportunity", mr: "एकत्रित संधी", hi: "साझा अवसर" },
  clusterNote: {
    en: "If a provider states a price, the cost can be split equally between farmers who confirm.",
    mr: "मालकाने दर सांगितल्यास, एकत्र येणाऱ्या शेतकऱ्यांमध्ये खर्च समसमान वाटता येतो.",
    hi: "मालिक द्वारा बताए गए भाड़े को साथ आने वाले किसान आपस में बराबर बाँट सकते हैं।",
  },
  needSubtitle: { en: "Tell us what you need and when.", mr: "काय आणि कधी हवे ते सांगा.", hi: "बताएँ क्या और कब चाहिए।" },
  haveSubtitle: { en: "You decide the price and availability.", mr: "भाडे आणि तारीख तुम्हीच ठरवा.", hi: "भाड़ा और तारीख आप खुद तय करें।" },
  category: { en: "Category", mr: "प्रकार", hi: "श्रेणी" },
  type: { en: "Type", mr: "साधन निवडा", hi: "क्या चाहिए / है" },
  requiredDate: { en: "Required date", mr: "कधी हवे (तारीख)", hi: "कब चाहिए (तारीख)" },
  fromOpt: { en: "From (optional)", mr: "पासून (ऐच्छिक)", hi: "से (वैकल्पिक)" },
  toOpt: { en: "To (optional)", mr: "पर्यंत (ऐच्छिक)", hi: "तक (वैकल्पिक)" },
  qtyOpt: { en: "Quantity (optional)", mr: "संख्या (ऐच्छिक)", hi: "मात्रा (वैकल्पिक)" },
  approxLocation: { en: "Approximate location", mr: "तुमचा भाग", hi: "आपका इलाका" },
  setLocationFirst: { en: "Set your location first", mr: "आधी तुमचे ठिकाण निवडा", hi: "पहले लोकेशन चुनें" },
  budget: { en: "Budget", mr: "बजेट", hi: "बजट" },
  noBudget: { en: "No fixed budget", mr: "ठरलेले बजेट नाही", hi: "कोई तय बजट नहीं" },
  maxBudget: { en: "Max budget", mr: "कमाल बजेट", hi: "ज़्यादा से ज़्यादा" },
  budgetRange: { en: "Budget range", mr: "अंदाजे रेंज", hi: "बजट रेंज" },
  minRs: { en: "Minimum ₹", mr: "किमान ₹", hi: "कम से कम ₹" },
  maxRs: { en: "Maximum ₹", mr: "कमाल ₹", hi: "ज़्यादा से ज़्यादा ₹" },
  noteOpt: { en: "Note (optional)", mr: "टीप (ऐच्छिक)", hi: "नोट (वैकल्पिक)" },
  createRequest: { en: "Create request", mr: "विनंती पाठवा", hi: "अनुरोध भेजें" },
  toastRequestCreated: {
    en: "Request created — looking for nearby matches.",
    mr: "विनंती तयार झाली — जवळचे पर्याय शोधत आहोत.",
    hi: "अनुरोध बन गया — आसपास के विकल्प खोज रहे हैं।",
  },
  verifyPhoneWarn: {
    en: "Verify your mobile number in Settings before sharing a machine or resource.",
    mr: "साधन शेअर करण्याआधी सेटिंग्जमध्ये मोबाइल नंबर पडताळून घ्या.",
    hi: "साधन साझा करने से पहले सेटिंग्स में मोबाइल नंबर वेरिफाई करें।",
  },
  nameLabel: { en: "Name", mr: "नाव", hi: "नाम" },
  conditionOpt: { en: "Condition (optional)", mr: "स्थिती (ऐच्छिक)", hi: "हालत (वैकल्पिक)" },
  descriptionOpt: { en: "Description (optional)", mr: "अधिक माहिती (ऐच्छिक)", hi: "विवरण (वैकल्पिक)" },
  availableFrom: { en: "Available from", mr: "कधीपासून उपलब्ध", hi: "कब से उपलब्ध" },
  availableTo: { en: "Available to", mr: "कधीपर्यंत उपलब्ध", hi: "कब तक उपलब्ध" },
  serviceAreaOpt: { en: "Service area (optional)", mr: "कोणत्या भागात उपलब्ध (ऐच्छिक)", hi: "सेवा क्षेत्र (वैकल्पिक)" },
  serviceAreaPlaceholder: {
    en: "Villages or talukas you can reach",
    mr: "कोणत्या गावात किंवा तालुक्यात येऊ शकता",
    hi: "किन गाँव या तालुका तक जा सकते हैं",
  },
  pricingModel: { en: "Pricing model", mr: "भाड्याचा प्रकार", hi: "भाड़े का तरीका" },
  priceRs: { en: "Price ₹", mr: "दर ₹", hi: "भाड़ा ₹" },
  openToNegotiation: { en: "Open to negotiation", mr: "भाडे बोलणी करून ठरवता येईल", hi: "भाड़े में बातचीत हो सकती है" },
  fixedAsStated: { en: "Fixed as stated", mr: "ठरलेला दर", hi: "तय भाड़ा" },
  unitOpt: { en: "Unit (optional)", mr: "एकक (ऐच्छिक)", hi: "इकाई (वैकल्पिक)" },
  unitPlaceholder: { en: "crates, pipes…", mr: "क्रेट्स, पाईप…", hi: "क्रेट्स, पाइप…" },
  photosLabel: { en: "Photos (up to 5)", mr: "फोटो (जास्तीत जास्त 5)", hi: "फ़ोटो (अधिकतम 5)" },
  uploading: { en: "Uploading", mr: "अपलोड होत आहे", hi: "अपलोड हो रहा है" },
  addPhoto: { en: "Add photo", mr: "फोटो जोडा", hi: "फ़ोटो जोड़ें" },
  termsOpt: { en: "Terms (optional)", mr: "अटी (ऐच्छिक)", hi: "शर्तें (वैकल्पिक)" },
  shareResourceCta: { en: "Share this resource", mr: "साधन शेअर करा", hi: "संसाधन साझा करें" },
  toastResourceLive: {
    en: "Your resource is live for nearby farmers.",
    mr: "तुमचे साधन जवळच्या शेतकऱ्यांना दिसू लागले आहे.",
    hi: "आपका संसाधन आसपास के किसानों के लिए लाइव हो गया है।",
  },
  matchSuggestions: { en: "Match suggestions", mr: "जुळणारे पर्याय", hi: "मिलते-जुलते विकल्प" },
  yourBudget: { en: "Budget", mr: "बजेट", hi: "बजट" },
  matchFound: { en: "Match found", mr: "योग्य पर्याय सापडला", hi: "विकल्प मिल गया" },
  distanceUnknown: { en: "Distance unknown", mr: "अंतर माहिती नाही", hi: "दूरी उपलब्ध नहीं" },
  availableForDate: { en: "Available for your date", mr: "तुमच्या तारखेला उपलब्ध", hi: "आपकी तारीख पर उपलब्ध" },
  needsConfirmation: { en: "Needs owner confirmation", mr: "मालकाची होकार गरजेचा", hi: "मालिक की पुष्टि ज़रूरी" },
  priceMatch: { en: "Price details", mr: "भाड्याची माहिती", hi: "भाड़े की जानकारी" },
  withinBudget: { en: "Within your budget", mr: "तुमच्या बजेटमध्ये आहे", hi: "आपके बजट में है" },
  aboveBudget: { en: "Above your budget", mr: "बजेटपेक्षा जास्त आहे", hi: "बजट से ज़्यादा है" },
  unpriced: { en: "Price not stated", mr: "मालकाने दर दिलेला नाही", hi: "मालिक ने भाड़ा नहीं बताया" },
  noBudgetSet: { en: "No budget set", mr: "बजेट ठरवलेले नाही", hi: "बजट नहीं डाला है" },
  whyThisMatch: { en: "Why this fits", mr: "हा पर्याय का जुळतो", hi: "यह क्यों सही है" },
  requestMatch: { en: "Request match", mr: "विनंती पाठवा", hi: "अनुरोध भेजें" },
  toastMatchSent: { en: "Match request sent.", mr: "मालकाला विनंती पाठवली.", hi: "मालिक को अनुरोध भेज दिया।" },
  youAreProvider: { en: "You are sharing this", mr: "तुम्ही हे साधन देत आहात", hi: "आप यह साझा कर रहे हैं" },
  youRequestedThis: { en: "You requested this", mr: "तुम्ही ही विनंती केली आहे", hi: "आपने यह माँगा है" },
  accept: { en: "Accept", mr: "मान्य करा", hi: "मंज़ूर करें" },
  decline: { en: "Decline", mr: "नकार द्या", hi: "मना करें" },
  contactProvider: { en: "Contact provider", mr: "मालकाशी संपर्क करा", hi: "मालिक से संपर्क करें" },
  markCompleted: { en: "Mark completed", mr: "काम पूर्ण झाले", hi: "काम पूरा हुआ" },
  toastMatchUpdated: { en: "Match updated", mr: "स्थिती अपडेट झाली", hi: "स्थिति अपडेट हो गई" },
  noPhoneYet: {
    en: "The provider's verified number is not available yet.",
    mr: "मालकाचा पडताळलेला नंबर अजून उपलब्ध नाही.",
    hi: "मालिक का वेरिफाइड नंबर अभी उपलब्ध नहीं है।",
  },
} as const;

function lk<K extends keyof typeof LINK_COPY>(key: K, lang: Lang) {
  return LINK_COPY[key][lang];
}

const STATUS_LABELS = {
  searching: { en: "Searching", mr: "शोधत आहे", hi: "खोज रहे हैं" },
  match_found: { en: "Match found", mr: "पर्याय सापडला", hi: "विकल्प मिला" },
  provider_contacted: { en: "Contacted", mr: "संपर्क केला", hi: "संपर्क किया" },
  confirmed: { en: "Confirmed", mr: "पक्के झाले", hi: "पक्का हुआ" },
  in_progress: { en: "In progress", mr: "सुरू आहे", hi: "चल रहा है" },
  completed: { en: "Completed", mr: "पूर्ण झाले", hi: "पूरा हुआ" },
  cancelled: { en: "Cancelled", mr: "रद्द", hi: "रद्द" },
  expired: { en: "Expired", mr: "मुदत संपली", hi: "समय खत्म" },
  available: { en: "Available", mr: "उपलब्ध", hi: "उपलब्ध" },
  active: { en: "Active", mr: "सुरू", hi: "सक्रिय" },
  reserved: { en: "Reserved", mr: "बुक झालेले", hi: "बुक किया हुआ" },
  unavailable: { en: "Paused", mr: "थांबवलेले", hi: "रुका हुआ" },
  paused: { en: "Paused", mr: "थांबवलेले", hi: "रुका हुआ" },
  needs_confirmation: { en: "Confirm needed", mr: "होकार बाकी", hi: "पुष्टि बाकी" },
  under_review: { en: "In review", mr: "तपासणीत", hi: "जाँच में" },
  removed: { en: "Removed", mr: "काढलेले", hi: "हटाया गया" },
  requested: { en: "Requested", mr: "विनंती केली", hi: "अनुरोध किया" },
  accepted: { en: "Accepted", mr: "मान्य", hi: "मंज़ूर" },
  rejected: { en: "Declined", mr: "नाकारले", hi: "अस्वीकृत" },
  scheduled: { en: "Scheduled", mr: "ठरलेले", hi: "तय हुआ" },
} as const satisfies Record<string, Record<Lang, string>>;

function statusLabel(status: string, lang: Lang) {
  const key = status.toLowerCase();
  if (key in STATUS_LABELS) {
    return STATUS_LABELS[key as keyof typeof STATUS_LABELS][lang];
  }
  return status.replace(/_/g, " ");
}

/* ------------------------------- small parts ------------------------------ */

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

const inputClass =
  "h-12 w-full rounded-2xl border border-border bg-card px-3 text-sm font-semibold outline-none focus:border-primary";

function Chips<T extends string>({
  options,
  value,
  onChange,
  labelFor,
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  labelFor?: (v: T) => string;
}) {
  const { lang } = useLang();
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={`press rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition-colors ${
            value === option
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-card"
          }`}
        >
          {labelFor ? labelFor(option) : typeLabel(option, lang)}
        </button>
      ))}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-border px-3.5 py-4 text-center text-xs font-semibold text-muted-foreground md:px-4 md:py-6">
      {text}
    </p>
  );
}

function Photo({
  url,
  className = "",
}: {
  url?: string | undefined;
  className?: string;
}) {
  const { lang } = useLang();
  if (!url) {
    return (
      <div
        className={`grid place-items-center rounded-2xl bg-muted text-[10px] font-bold text-muted-foreground ${className}`}
      >
        <ImageOff className="size-4" />
        {lk("photoMissing", lang)}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt="Listed farm resource"
      loading="lazy"
      className={`rounded-2xl object-cover ${className}`}
    />
  );
}

function priceLine(pricing: PricingModel, price: number | null, lang: Lang = "en") {
  if (pricing === "free") return lk("free", lang);

  if (price == null) {
    return pricing === "negotiable" ? lk("negotiable", lang) : lk("priceNotStated", lang);
  }

  const suffix =
    pricing === "per_hour"
      ? lang === "mr"
        ? "/तास"
        : lang === "hi"
          ? "/घंटा"
          : "/hour"
      : pricing === "per_day"
        ? lang === "mr"
          ? "/दिवस"
          : lang === "hi"
            ? "/दिन"
            : "/day"
        : pricing === "per_acre"
          ? lang === "mr"
            ? "/एकर"
            : lang === "hi"
              ? "/एकड़"
              : "/acre"
          : pricing === "per_unit"
            ? lang === "mr"
              ? "/नग"
              : lang === "hi"
                ? "/पीस"
                : "/unit"
            : "";

  return `${inr(price)}${suffix}`;
}

/* --------------------------------- page ---------------------------------- */

function LinkPage() {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [sheet, setSheet] = useState<null | "need" | "have">(null);
  const [openRequest, setOpenRequest] = useState<string | null>(null);
  const [manageListing, setManageListing] = useState<string | null>(null);

  const overviewCacheKey = user?.id ? `link-overview:${user.id}` : null;
  const cachedOverview = useMemo(
    () =>
      overviewCacheKey
        ? readSwrCache<Awaited<ReturnType<typeof getLinkOverview>>>(
            overviewCacheKey,
            30 * 60 * 1000,
          )
        : null,
    [overviewCacheKey],
  );

  const overview = useQuery({
    queryKey: ["link-overview", user?.id],
    queryFn: ({ signal }) => {
      if (!overviewCacheKey) return getLinkOverview();
      return dedupedFetch(
        overviewCacheKey,
        async () => {
          const result = await getLinkOverview();
          writeSwrCache(overviewCacheKey, result);
          return result;
        },
        signal,
      );
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnMount: true,
    ...(cachedOverview
      ? {
          initialData: cachedOverview.data,
          initialDataUpdatedAt: cachedOverview.updatedAt,
        }
      : {}),
  });

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: ["link-overview", user?.id],
    });

  const data = overview.data;
  const verified = Boolean(data?.profile?.phone_verified);

  const activeListings =
    data?.listings.filter((listing) => listing.status === "available").length ?? 0;

  const pausedListings =
    data?.listings.filter((listing) => listing.status === "unavailable").length ?? 0;

  const providerMatches =
    data?.matches.filter((match) => match.role === "provider").length ?? 0;

  const activeClusters = data?.clusters?.length ?? 0;

  return (
    <Screen>
      <TopBar
        title="Mitra Link"
        subtitle={lk("subtitle", lang)}
        back="/home"
      />

      <div className="space-y-3.5 px-0 pb-6 pt-2.5 md:space-y-7 md:px-5 md:pb-12 md:pt-5 lg:mx-auto lg:max-w-4xl">
        {/* HERO */}
        <Reveal>
          <div className="card-surface relative overflow-hidden p-3.5 md:p-5">
            <span className="absolute -right-10 -top-10 size-32 rounded-full bg-primary/10 blur-2xl" />

            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-widest text-primary md:text-[11px]">
                    Mitra Link
                  </p>

                  <h2 className="mt-1 font-display text-lg font-extrabold leading-tight md:text-xl lg:text-2xl">
                    {lk("heroTitle", lang)}
                  </h2>
                </div>

                <div className="hidden size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:flex">
                  <Activity className="size-6" />
                </div>
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground md:mt-2">
                {lk("heroBody", lang)}
              </p>
            </div>
          </div>
        </Reveal>

        {/* LIVE NETWORK */}
        {!overview.isPending && !overview.isError && data && (
          <Reveal>
            <LiveNetwork
              activeClusters={activeClusters}
              activeListings={activeListings}
              pausedListings={pausedListings}
              myRequests={data.requests.length}
              myMatches={data.matches.length}
              providerMatches={providerMatches}
              farmerCount={data.clusters.reduce(
                (sum, cluster) => sum + cluster.farmer_count,
                0,
              )}
            />
          </Reveal>
        )}

        {/* PRIMARY ACTIONS */}
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => setSheet(sheet === "need" ? null : "need")}
            className="press card-surface hover-lift flex items-center gap-3 p-4 text-left"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary">
              <Search className="size-5" />
            </span>

            <span className="min-w-0">
              <span className="block text-sm font-extrabold">{lk("iNeed", lang)}</span>
              <span className="block text-[11px] text-muted-foreground">
                {lk("iNeedSub", lang)}
              </span>
            </span>
          </button>

          <button
            onClick={() => setSheet(sheet === "have" ? null : "have")}
            className="press card-surface hover-lift flex items-center gap-3 p-4 text-left"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary">
              <Handshake className="size-5" />
            </span>

            <span className="min-w-0">
              <span className="block text-sm font-extrabold">{lk("iHave", lang)}</span>
              <span className="block text-[11px] text-muted-foreground">
                {lk("iHaveSub", lang)}
              </span>
            </span>
          </button>
        </div>

        {/* FORMS */}
        {sheet === "need" && (
          <NeedForm
            onDone={(requestId) => {
              setSheet(null);
              setOpenRequest(requestId);
              refresh();
            }}
            onClose={() => setSheet(null)}
          />
        )}

        {sheet === "have" && (
          <HaveForm
            verified={verified}
            onDone={() => {
              setSheet(null);
              refresh();
            }}
            onClose={() => setSheet(null)}
          />
        )}

        {/* MATCH PANEL */}
        {openRequest && (
          <MatchPanel
            requestId={openRequest}
            onClose={() => setOpenRequest(null)}
            onChanged={refresh}
          />
        )}

        {/* MANAGEMENT PANEL */}
        {manageListing && data && (
          <ListingManager
            listing={
              data.listings.find(
                (listing) => listing.id === manageListing,
              ) ?? null
            }
            onClose={() => setManageListing(null)}
            onChanged={refresh}
          />
        )}

        {overview.isPending ? (
          <LinkNetworkSkeleton />
        ) : overview.isError ? (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
          >
            <p className="text-sm font-bold text-destructive">
              {lk("loadErrorTitle", lang)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {overview.error instanceof Error
                ? overview.error.message
                : lk("loadErrorBody", lang)}
            </p>
            <button
              type="button"
              onClick={() => void overview.refetch()}
              className="press mt-3 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
            >
              {lk("tryAgain", lang)}
            </button>
          </div>
        ) : (
          <>
            {/* LIVE OPPORTUNITIES */}
            <Section title={lk("liveOpportunities", lang)} icon={Users}>
              {data?.clusters?.length ? (
                <div className="space-y-3">
                  {data.clusters.map((cluster) => (
                    <ClusterCard
                      key={`${cluster.resource_type}-${cluster.window_date}-${cluster.district}`}
                      cluster={cluster}
                    />
                  ))}
                </div>
              ) : (
                <Empty text={lk("noOpportunities", lang)} />
              )}
            </Section>

            <Section title={lk("resourcesNearby", lang)} icon={Handshake}>
              {data?.discoverListings.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.discoverListings.map((listing) => (
                    <SharedResourceCard key={listing.id} listing={listing} />
                  ))}
                </div>
              ) : (
                <Empty text={lk("noResourcesNearby", lang)} />
              )}
            </Section>

            {/* MY REQUESTS */}
            <Section title={lk("myRequests", lang)} icon={Search}>
              {data?.requests.length ? (
                <div className="space-y-2.5">
                  {data.requests.map((request) => (
                    <button
                      key={request.id}
                      onClick={() => setOpenRequest(request.id)}
                      className="press card-surface hover-lift flex w-full items-center gap-3 p-4 text-left"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-muted text-primary">
                        {request.category === "machine" ? (
                          <Tractor className="size-5" />
                        ) : (
                          <Package className="size-5" />
                        )}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">
                          {typeLabel(request.resource_type, lang)}
                        </span>

                        <span className="block truncate text-[11px] text-muted-foreground">
                          {request.needed_date} ·{" "}
                          {request.district ?? lk("locationNotSet", lang)}
                        </span>
                      </span>

                      <StatusPill status={request.status} />
                    </button>
                  ))}
                </div>
              ) : (
                <Empty text={lk("noRequestsYet", lang)} />
              )}
            </Section>

            {/* MY RESOURCES */}
            <Section title={lk("myResources", lang)} icon={Handshake}>
              {data?.listings.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.listings.map((listing) => (
                    <ResourceCard
                      key={listing.id}
                      listing={listing}
                      onManage={() => setManageListing(listing.id)}
                    />
                  ))}
                </div>
              ) : (
                <Empty text={lk("noResourcesYet", lang)} />
              )}
            </Section>

            {/* MY MATCHES */}
            <Section title={lk("myMatches", lang)} icon={Sparkles}>
              {data?.matches.length ? (
                <div className="space-y-2.5">
                  {data.matches.map((match) => (
                    <MatchRow
                      key={match.id}
                      match={match}
                      onChanged={refresh}
                    />
                  ))}
                </div>
              ) : (
                <Empty text={lk("noMatchesYet", lang)} />
              )}
            </Section>
          </>
        )}
      </div>
    </Screen>
  );
}

/* --------------------------- live network panel --------------------------- */

function LiveNetwork({
  activeClusters,
  activeListings,
  pausedListings,
  myRequests,
  myMatches,
  providerMatches,
  farmerCount,
}: {
  activeClusters: number;
  activeListings: number;
  pausedListings: number;
  myRequests: number;
  myMatches: number;
  providerMatches: number;
  farmerCount: number;
}) {
  const { lang } = useLang();
  return (
    <div className="card-surface relative overflow-hidden p-3.5 md:p-5">
      <div className="absolute -right-12 -top-12 size-40 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
              {lk("networkPulse", lang)}
            </p>

            <h3 className="mt-0.5 text-sm font-extrabold md:mt-1">
              {lk("yourActivity", lang)}
            </h3>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" />
            {lk("liveBadge", lang)}
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-[150px_1fr] md:mt-5 md:gap-4">
          <div className="relative hidden min-h-36 place-items-center overflow-hidden rounded-3xl border border-border bg-muted/30 sm:grid">
            <span className="absolute size-28 animate-pulse rounded-full border border-primary/10" />
            <span className="absolute size-20 rounded-full border border-primary/20" />
            <span className="absolute size-12 rounded-full border border-primary/30" />

            <span className="relative grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
              <Activity className="size-5" />
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 md:gap-2.5">
            <NetworkStat label={lk("activeResources", lang)} value={activeListings} />

            <NetworkStat label={lk("opportunities", lang)} value={activeClusters} />

            <NetworkStat label={lk("myRequests", lang)} value={myRequests} />

            <NetworkStat label={lk("myMatches", lang)} value={myMatches} />

            <NetworkStat label={lk("providerMatches", lang)} value={providerMatches} />

            <NetworkStat label={lk("pausedResources", lang)} value={pausedListings} />
          </div>
        </div>

        {farmerCount > 0 && (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 md:mt-3 md:rounded-2xl md:py-2.5">
            <Users className="size-4 shrink-0 text-primary" />

            <p className="text-[11px] font-semibold text-muted-foreground">
              {lang === "mr" ? (
                <>
                  सध्याच्या संधींमध्ये{" "}
                  <span className="font-extrabold text-foreground">{farmerCount}</span> शेतकऱ्यांच्या
                  विनंत्या आहेत.
                </>
              ) : lang === "hi" ? (
                <>
                  मौजूदा अवसरों में{" "}
                  <span className="font-extrabold text-foreground">{farmerCount}</span> किसानों के
                  अनुरोध शामिल हैं।
                </>
              ) : (
                <>
                  Current opportunity clusters represent{" "}
                  <span className="font-extrabold text-foreground">{farmerCount}</span> farmer
                  requests.
                </>
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function NetworkStat({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-2.5 md:rounded-2xl md:p-3">
      <p className="text-base font-extrabold leading-none md:text-lg">{value}</p>
      <p className="mt-1 text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
    </div>
  );
}

/* ----------------------------- resource card ------------------------------ */

function ResourceCard({
  listing,
  onManage,
}: {
  listing: {
    id: string;
    name: string;
    resource_type: string;
    pricing_model: PricingModel;
    price: number | null;
    status: string;
    available_from: string;
    available_to: string;
    photoUrls: string[];
  };
  onManage: () => void;
}) {
  const { lang } = useLang();
  const availability = getAvailabilityState(
    listing.available_from,
    listing.available_to,
    listing.status,
    lang,
  );

  return (
    <div className="card-surface hover-lift overflow-hidden p-4">
      <div className="relative">
        <Photo
          url={listing.photoUrls[0]}
          className="h-36 w-full"
        />

        <div className="absolute left-2.5 top-2.5">
          <StatusPill status={listing.status} />
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 break-words text-sm font-extrabold leading-snug">
              {listing.name}
            </p>

            <p className="text-[11px] text-muted-foreground">
              {typeLabel(listing.resource_type, lang)}
            </p>
          </div>

          <button
            type="button"
            onClick={onManage}
            className="press grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-primary"
            aria-label={`${lk("manage", lang)} ${listing.name}`}
          >
            <Activity className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <p className="text-sm font-extrabold text-primary">
            {priceLine(listing.pricing_model, listing.price, lang)}
          </p>

          <span className="text-[10px] font-bold text-muted-foreground">
            {availability.label}
          </span>
        </div>

        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all ${
              availability.progress === 100
                ? "bg-muted-foreground"
                : "bg-primary"
            }`}
            style={{ width: `${availability.progress}%` }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[10px] text-muted-foreground">
            {new Date(listing.available_from).toLocaleDateString("en-IN")} –{" "}
            {new Date(listing.available_to).toLocaleDateString("en-IN")}
          </p>

          <button
            type="button"
            onClick={onManage}
            className="press text-[10px] font-extrabold text-primary"
          >
            {lk("manage", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}

function SharedResourceCard({
  listing,
}: {
  listing: {
    id: string;
    name: string;
    category: LinkCategory;
    resource_type: string;
    description: string | null;
    condition: string | null;
    pricing_model: PricingModel;
    price: number | null;
    negotiable: boolean;
    service_area: string | null;
    district: string | null;
    available_from: string;
    available_to: string;
    status: string;
    providerName: string | null;
    providerVerified: true;
    photoUrls: string[];
  };
}) {
  const { lang } = useLang();
  return (
    <article className="card-surface hover-lift overflow-hidden p-4">
      <Photo url={listing.photoUrls[0]} className="h-36 w-full" />
      <div className="mt-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h4 className="line-clamp-2 break-words text-sm font-extrabold leading-snug">
              {listing.name}
            </h4>
            <p className="text-[11px] text-muted-foreground">
              {listing.category === "machine" ? lk("machine", lang) : lk("farmResource", lang)} ·{" "}
              {typeLabel(listing.resource_type, lang)}
            </p>
          </div>
          {listing.providerVerified && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary">
              <BadgeCheck className="size-3" />
              {lk("verified", lang)}
            </span>
          )}
        </div>
        <p className="text-xs font-semibold">
          {listing.providerName || lk("verifiedFarmer", lang)}
        </p>
        {listing.condition && (
          <p className="text-[11px] text-muted-foreground">
            {lk("conditionLabel", lang)}: {listing.condition}
          </p>
        )}
        {(listing.service_area || listing.district) && (
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <MapPin className="size-3.5" />
            {listing.service_area || listing.district}
          </p>
        )}
        <p className="text-sm font-extrabold text-primary">
          {priceLine(listing.pricing_model, listing.price, lang)}
          {listing.negotiable ? ` · ${lk("negotiable", lang)}` : ""}
        </p>
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <CalendarDays className="size-3.5" />
          {new Date(listing.available_from).toLocaleDateString("en-IN")} –{" "}
          {new Date(listing.available_to).toLocaleDateString("en-IN")}
        </p>
        {listing.description && (
          <p className="line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">
            {listing.description}
          </p>
        )}
      </div>
    </article>
  );
}

function getAvailabilityState(
  from: string,
  to: string,
  status: string,
  lang: Lang = "en",
) {
  const now = Date.now();
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();

  if (status === "removed") {
    return {
      label: STATUS_LABELS.removed[lang],
      progress: 100,
    };
  }

  if (status === "unavailable" || status === "paused") {
    return {
      label: STATUS_LABELS.paused[lang],
      progress: 50,
    };
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return {
      label: lang === "mr" ? "तारीख ठरलेली" : lang === "hi" ? "तारीख तय" : "Availability set",
      progress: 0,
    };
  }

  if (now < start) {
    const days = Math.ceil(
      (start - now) / (1000 * 60 * 60 * 24),
    );

    return {
      label:
        days <= 1
          ? lang === "mr"
            ? "उद्यापासून सुरू"
            : lang === "hi"
              ? "कल से शुरू"
              : "Starts tomorrow"
          : lang === "mr"
            ? `${days} दिवसांनी सुरू`
            : lang === "hi"
              ? `${days} दिन में शुरू`
              : `Starts in ${days}d`,
      progress: 0,
    };
  }

  if (now >= end) {
    return {
      label: STATUS_LABELS.expired[lang],
      progress: 100,
    };
  }

  const progress = Math.min(
    100,
    Math.max(
      0,
      ((now - start) / (end - start)) * 100,
    ),
  );

  const daysLeft = Math.max(
    1,
    Math.ceil((end - now) / (1000 * 60 * 60 * 24)),
  );

  return {
    label:
      lang === "mr"
        ? `${daysLeft} दिवस बाकी`
        : lang === "hi"
          ? `${daysLeft} दिन बाकी`
          : `${daysLeft}d remaining`,
    progress,
  };
}

/* --------------------------- listing management -------------------------- */

function ListingManager({
  listing,
  onClose,
  onChanged,
}: {
  listing: {
    id: string;
    name: string;
    resource_type: string;
    pricing_model: PricingModel;
    price: number | null;
    status: string;
    available_from: string;
    available_to: string;
    photoUrls: string[];
    description?: string | null;
    condition?: string | null;
    service_area?: string | null;
  } | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const [newDate, setNewDate] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const pause = useMutation({
    mutationFn: () =>
      pauseLinkListing({
        data: {
          listingId: listing?.id ?? "",
        },
      }),
    onSuccess: () => {
      toast.success(lk("toastPaused", lang));
      onChanged();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resume = useMutation({
    mutationFn: () =>
      resumeLinkListing({
        data: {
          listingId: listing?.id ?? "",
        },
      }),
    onSuccess: () => {
      toast.success(lk("toastResumed", lang));
      onChanged();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const extend = useMutation({
    mutationFn: () =>
      extendLinkListing({
        data: {
          listingId: listing?.id ?? "",
          availableTo: newDate,
        },
      }),
    onSuccess: () => {
      toast.success(lk("toastExtended", lang));
      onChanged();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: () =>
      removeLinkListing({
        data: {
          listingId: listing?.id ?? "",
        },
      }),
    onSuccess: () => {
      toast.success(lk("toastRemoved", lang));
      onChanged();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!listing) {
    return null;
  }

  const availability = getAvailabilityState(
    listing.available_from,
    listing.available_to,
    listing.status,
    lang,
  );

  const isBusy =
    pause.isPending ||
    resume.isPending ||
    extend.isPending ||
    remove.isPending;

  return (
    <div className="card-surface animate-page space-y-3.5 border-t-4 border-t-primary p-3.5 md:space-y-5 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
            {lk("resourceManagement", lang)}
          </p>

          <h3 className="mt-1 truncate text-lg font-extrabold">
            {listing.name}
          </h3>

          <p className="text-[11px] text-muted-foreground">
            {typeLabel(listing.resource_type, lang)}
          </p>
        </div>

        <button
          onClick={onClose}
          aria-label="Close"
          className="press grid size-8 shrink-0 place-items-center rounded-full bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
        <Photo
          url={listing.photoUrls[0]}
          className="h-28 w-full sm:h-28"
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">
              {priceLine(listing.pricing_model, listing.price, lang)}
            </span>

            <StatusPill status={listing.status} />
          </div>

          <div className="rounded-2xl bg-muted/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
                <CalendarDays className="size-3.5 text-primary" />
                {lk("availability", lang)}
              </span>

              <span className="text-[10px] font-extrabold text-primary">
                {availability.label}
              </span>
            </div>

            <div className="mt-2 h-2 overflow-hidden rounded-full bg-background">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{
                  width: `${availability.progress}%`,
                }}
              />
            </div>

            <p className="mt-2 text-[10px] text-muted-foreground">
              {new Date(listing.available_from).toLocaleDateString("en-IN")}{" "}
              →{" "}
              {new Date(listing.available_to).toLocaleDateString("en-IN")}
            </p>
          </div>
        </div>
      </div>

      {listing.description && (
        <div className="rounded-2xl border border-border bg-card p-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            {lk("description", lang)}
          </p>

          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {listing.description}
          </p>
        </div>
      )}

      {listing.service_area && (
        <div className="flex items-center gap-2 rounded-2xl bg-muted/40 p-3">
          <MapPin className="size-4 text-primary" />

          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              {lk("serviceArea", lang)}
            </p>

            <p className="text-xs font-semibold">
              {listing.service_area}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          {lk("quickActions", lang)}
        </p>

        {listing.status === "available" && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => pause.mutate()}
            className="press flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left disabled:opacity-60"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-muted text-primary">
              <Pause className="size-4" />
            </span>

            <span>
              <span className="block text-xs font-extrabold">
                {lk("pauseListing", lang)}
              </span>

              <span className="block text-[10px] text-muted-foreground">
                {lk("pauseHint", lang)}
              </span>
            </span>
          </button>
        )}

        {listing.status === "unavailable" && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => resume.mutate()}
            className="press flex w-full items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3 text-left disabled:opacity-60"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <Play className="size-4" />
            </span>

            <span>
              <span className="block text-xs font-extrabold">
                {lk("resumeListing", lang)}
              </span>

              <span className="block text-[10px] text-muted-foreground">
                {lk("resumeHint", lang)}
              </span>
            </span>
          </button>
        )}

        <div className="rounded-2xl border border-border bg-card p-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-muted text-primary">
              <Clock3 className="size-4" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold">
                {lk("extendAvailability", lang)}
              </p>

              <p className="text-[10px] text-muted-foreground">
                {lk("extendHint", lang)}
              </p>
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="date"
              value={newDate}
              min={listing.available_to.slice(0, 10)}
              onChange={(event) => setNewDate(event.target.value)}
              className={`${inputClass} flex-1`}
            />

            <button
              type="button"
              disabled={!newDate || isBusy || listing.status === "removed"}
              onClick={() => extend.mutate()}
              className="press rounded-2xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {lk("extendCta", lang)}
            </button>
          </div>
        </div>

        {!confirmRemove ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmRemove(true)}
            className="press flex w-full items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-left disabled:opacity-60"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 className="size-4" />
            </span>

            <span>
              <span className="block text-xs font-extrabold text-destructive">
                {lk("removeListing", lang)}
              </span>

              <span className="block text-[10px] text-muted-foreground">
                {lk("removeHint", lang)}
              </span>
            </span>
          </button>
        ) : (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive">
                <Trash2 className="size-4" />
              </span>

              <div className="min-w-0">
                <p className="text-xs font-extrabold text-destructive">
                  {lk("removeConfirmTitle", lang)}
                </p>

                <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                  {lk("removeConfirmBody", lang)}
                </p>
              </div>
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                className="press flex-1 rounded-2xl border border-border py-2.5 text-xs font-bold"
              >
                {lk("keepListing", lang)}
              </button>

              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
                className="press flex-1 rounded-2xl bg-destructive py-2.5 text-xs font-bold text-destructive-foreground disabled:opacity-60"
              >
                {remove.isPending ? (
                  <Loader2 className="mx-auto size-4 animate-spin" />
                ) : (
                  lk("removeCta", lang)
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {isBusy && (
        <p className="flex items-center justify-center gap-2 text-[10px] font-semibold text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {lk("updatingResource", lang)}
        </p>
      )}
    </div>
  );
}

/* -------------------------------- sections -------------------------------- */

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Users;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <Icon className="size-4 text-primary" />
        {title}
      </h3>

      {children}
    </section>
  );
}

function StatusPill({ status }: { status: string }) {
  const { lang } = useLang();
  const normalized = status.toLowerCase();

  const tone =
    normalized === "active" || normalized === "available" || normalized === "accepted"
      ? "bg-primary/10 text-primary"
      : normalized === "paused" || normalized === "unavailable"
        ? "bg-earthy/10 text-earthy"
        : normalized === "removed" ||
            normalized === "rejected" ||
            normalized === "cancelled"
          ? "bg-destructive/10 text-destructive"
          : "bg-muted text-muted-foreground";

  const label = statusLabel(normalized, lang);

  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${tone}`}
    >
      {label}
    </span>
  );
}

/* ------------------------------ cluster card ----------------------------- */

function ClusterCard({
  cluster,
}: {
  cluster: {
    resource_type: string;
    district: string | null;
    window_date: string;
    farmer_count: number;
  };
}) {
  const { lang } = useLang();
  return (
    <div className="card-surface hover-lift relative overflow-hidden p-4">
      <span className="absolute -right-6 -top-6 size-20 rounded-full bg-primary/5 blur-xl" />

      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              {lk("clusterFound", lang)}
            </p>

            <p className="mt-1 text-sm font-extrabold">
              {typeLabel(cluster.resource_type, lang)}
            </p>
          </div>

          <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
            <Users className="size-4" />
          </span>
        </div>

        <p className="mt-2 text-[11px] text-muted-foreground">
          {lang === "mr"
            ? `${cluster.window_date} रोजी ${cluster.farmer_count} शेतकऱ्यांना हे हवे आहे${cluster.district ? ` · ${cluster.district}` : ""}`
            : lang === "hi"
              ? `${cluster.window_date} को ${cluster.farmer_count} किसानों को यह चाहिए${cluster.district ? ` · ${cluster.district}` : ""}`
              : `${cluster.farmer_count} farmers need this on ${cluster.window_date}${cluster.district ? ` · ${cluster.district}` : ""}`}
        </p>

        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          {lk("clusterNote", lang)}
        </p>
      </div>
    </div>
  );
}

/* -------------------------------- I NEED --------------------------------- */

function NeedForm({
  onDone,
  onClose,
}: {
  onDone: (requestId: string) => void;
  onClose: () => void;
}) {
  const { lang } = useLang();
  const { location } = useLocationContext();

  const [category, setCategory] =
    useState<LinkCategory>("machine");

  const [resourceType, setResourceType] = useState<string>(
    MACHINE_TYPES[0],
  );

  const [neededDate, setNeededDate] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");

  const [budgetMode, setBudgetMode] =
    useState<BudgetMode>("none");

  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");

  const types =
    category === "machine"
      ? MACHINE_TYPES
      : RESOURCE_TYPES;

  const mutation = useMutation({
    mutationFn: () =>
      createLinkRequest({
        data: {
          category,
          resource_type: resourceType,
          needed_date: neededDate,
          time_from: timeFrom || null,
          time_to: timeTo || null,
          quantity: quantity ? Number(quantity) : null,
          note: note.trim() || null,
          state: location?.state ?? null,
          district: location?.district ?? null,
          latitude: location?.latitude ?? null,
          longitude: location?.longitude ?? null,
          budget_mode: budgetMode,
          budget_min:
            budgetMode === "range" && budgetMin
              ? Number(budgetMin)
              : null,
          budget_max:
            (budgetMode === "range" ||
              budgetMode === "max") &&
            budgetMax
              ? Number(budgetMax)
              : null,
          budget_unit: null,
        },
      }),

    onSuccess: (result) => {
      toast.success(lk("toastRequestCreated", lang));

      onDone(result.id);
    },

    onError: (error: Error) =>
      toast.error(error.message),
  });

  return (
    <div className="card-surface animate-page space-y-3 border-t-4 border-t-earthy p-3.5 md:space-y-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold">{lk("iNeed", lang)}</p>

          <p className="text-[11px] text-muted-foreground">
            {lk("needSubtitle", lang)}
          </p>
        </div>

        <button
          onClick={onClose}
          aria-label="Close"
          className="press grid size-8 place-items-center rounded-full bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>

      <Field label={lk("category", lang)}>
        <Chips
          options={["machine", "resource"] as const}
          value={category}
          onChange={(next) => {
            setCategory(next);
            setResourceType(
              next === "machine"
                ? MACHINE_TYPES[0]
                : RESOURCE_TYPES[0],
            );
          }}
          labelFor={(v) => (v === "machine" ? lk("machine", lang) : lk("farmResource", lang))}
        />
      </Field>

      <Field label={lk("type", lang)}>
        <Chips
          options={types}
          value={resourceType as never}
          onChange={(next) =>
            setResourceType(next)
          }
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={lk("requiredDate", lang)}>
          <input
            type="date"
            value={neededDate}
            onChange={(e) =>
              setNeededDate(e.target.value)
            }
            className={inputClass}
          />
        </Field>

        <Field label={lk("fromOpt", lang)}>
          <input
            type="time"
            value={timeFrom}
            onChange={(e) =>
              setTimeFrom(e.target.value)
            }
            className={inputClass}
          />
        </Field>

        <Field label={lk("toOpt", lang)}>
          <input
            type="time"
            value={timeTo}
            onChange={(e) =>
              setTimeTo(e.target.value)
            }
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={lk("qtyOpt", lang)}>
          <input
            inputMode="numeric"
            value={quantity}
            onChange={(e) =>
              setQuantity(
                e.target.value.replace(/\D/g, ""),
              )
            }
            className={inputClass}
          />
        </Field>

        <Field label={lk("approxLocation", lang)}>
          <p className="flex h-12 items-center gap-2 rounded-2xl border border-border bg-card px-3 text-xs font-semibold">
            <MapPin className="size-4 text-primary" />

            {location
              ? `${location.district || location.city}, ${location.state}`
              : lk("setLocationFirst", lang)}
          </p>
        </Field>
      </div>

      <Field label={lk("budget", lang)}>
        <Chips
          options={
            [
              "none",
              "max",
              "range",
              "negotiable",
            ] as const
          }
          value={budgetMode}
          onChange={setBudgetMode}
          labelFor={(v) =>
            v === "none"
              ? lk("noBudget", lang)
              : v === "max"
                ? lk("maxBudget", lang)
                : v === "range"
                  ? lk("budgetRange", lang)
                  : lk("negotiable", lang)
          }
        />
      </Field>

      {(budgetMode === "max" ||
        budgetMode === "range") && (
        <div className="grid gap-3 sm:grid-cols-2">
          {budgetMode === "range" && (
            <Field label={lk("minRs", lang)}>
              <input
                inputMode="numeric"
                value={budgetMin}
                onChange={(e) =>
                  setBudgetMin(
                    e.target.value.replace(
                      /\D/g,
                      "",
                    ),
                  )
                }
                className={inputClass}
              />
            </Field>
          )}

          <Field label={lk("maxRs", lang)}>
            <input
              inputMode="numeric"
              value={budgetMax}
              onChange={(e) =>
                setBudgetMax(
                  e.target.value.replace(
                    /\D/g,
                    "",
                  ),
                )
              }
              className={inputClass}
            />
          </Field>
        </div>
      )}

      <Field label={lk("noteOpt", lang)}>
        <textarea
          value={note}
          maxLength={400}
          onChange={(e) =>
            setNote(e.target.value)
          }
          className="min-h-20 w-full rounded-2xl border border-border bg-card p-3 text-sm font-semibold outline-none focus:border-primary"
        />
      </Field>

      <button
        onClick={() => mutation.mutate()}
        disabled={
          !neededDate ||
          mutation.isPending
        }
        className="press grad-primary flex h-13 w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        {mutation.isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Plus className="size-4" />
        )}

        {lk("createRequest", lang)}
      </button>
    </div>
  );
}

/* -------------------------------- I HAVE --------------------------------- */

function HaveForm({
  verified,
  onDone,
  onClose,
}: {
  verified: boolean;
  onDone: () => void;
  onClose: () => void;
}) {
  const { lang } = useLang();
  const { user } = useAuth();
  const { location } = useLocationContext();

  const [category, setCategory] =
    useState<LinkCategory>("machine");

  const [resourceType, setResourceType] =
    useState<string>(MACHINE_TYPES[0]);

  const [name, setName] = useState("");
  const [description, setDescription] =
    useState("");

  const [condition, setCondition] =
    useState("");

  const [pricingModel, setPricingModel] =
    useState<PricingModel>("per_hour");

  const [price, setPrice] = useState("");
  const [negotiable, setNegotiable] =
    useState(false);

  const [quantity, setQuantity] =
    useState("");

  const [unit, setUnit] = useState("");
  const [serviceArea, setServiceArea] =
    useState("");

  const [availableFrom, setAvailableFrom] =
    useState("");

  const [availableTo, setAvailableTo] =
    useState("");

  const [terms, setTerms] = useState("");

  const [photos, setPhotos] = useState<
    { path: string; preview: string }[]
  >([]);

  const [uploading, setUploading] =
    useState(false);

  const types =
    category === "machine"
      ? MACHINE_TYPES
      : RESOURCE_TYPES;

  const upload = async (
    files: FileList | null,
  ) => {
    if (!files?.length || !user) return;

    const remaining = 5 - photos.length;
    if (remaining <= 0) {
      toast.error("You can add up to 5 photos.");
      return;
    }

    const selectedFiles = Array.from(files);
    if (selectedFiles.length > remaining) {
      toast.info(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} can be added.`);
    }

    setUploading(true);

    try {
      for (const file of selectedFiles.slice(0, remaining)) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          toast.error("Use a JPEG, PNG, or WebP photo.");
          continue;
        }
        if (file.size > 5 * 1024 * 1024) {
          toast.error("Each photo must be 5 MB or smaller.");
          continue;
        }

        const ext = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];

        const path = `${user.id}/${crypto.randomUUID()}.${ext}`;

        const { error } =
          await supabase.storage
            .from("link-photos")
            .upload(path, file, {
              contentType: file.type,
            });

        if (error) {
          throw new Error(error.message);
        }

        setPhotos((prev) => [
          ...prev,
          {
            path,
            preview:
              URL.createObjectURL(file),
          },
        ]);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Photo upload failed",
      );
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async (
    path: string,
  ) => {
    const { error } = await supabase.storage
      .from("link-photos")
      .remove([path]);
    if (error) {
      toast.error(`Could not remove the photo: ${error.message}`);
      return;
    }

    setPhotos((prev) => {
      const removed = prev.find((photo) => photo.path === path);
      if (removed) URL.revokeObjectURL(removed.preview);
      return prev.filter((photo) => photo.path !== path);
    });
  };

  const mutation = useMutation({
    mutationFn: () =>
      createLinkListing({
        data: {
          category,
          resource_type: resourceType,
          name: name.trim(),
          description:
            description.trim() || null,
          condition:
            condition.trim() || null,
          pricing_model: pricingModel,
          price: price
            ? Number(price)
            : null,
          negotiable,
          quantity: quantity
            ? Number(quantity)
            : null,
          unit:
            unit.trim() || null,
          service_area:
            serviceArea.trim() || null,
          state:
            location?.state ?? null,
          district:
            location?.district ?? null,
          latitude:
            location?.latitude ?? null,
          longitude:
            location?.longitude ?? null,
          available_from:
            availableFrom,
          available_to:
            availableTo,
          photos: photos.map(
            (photo) => photo.path,
          ),
          terms:
            terms.trim() || null,
        },
      }),

    onSuccess: () => {
      toast.success(lk("toastResourceLive", lang));

      onDone();
    },

    onError: (error: Error) =>
      toast.error(error.message),
  });

  return (
    <div className="card-surface animate-page space-y-3 border-t-4 border-t-primary p-3.5 md:space-y-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold">
            {lk("iHave", lang)}
          </p>

          <p className="text-[11px] text-muted-foreground">
            {lk("haveSubtitle", lang)}
          </p>
        </div>

        <button
          onClick={onClose}
          aria-label="Close"
          className="press grid size-8 place-items-center rounded-full bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>

      {!verified && (
        <p className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-[11px] font-semibold text-destructive">
          {lk("verifyPhoneWarn", lang)}
        </p>
      )}

      <Field label={lk("category", lang)}>
        <Chips
          options={
            ["machine", "resource"] as const
          }
          value={category}
          onChange={(next) => {
            setCategory(next);

            setResourceType(
              next === "machine"
                ? MACHINE_TYPES[0]
                : RESOURCE_TYPES[0],
            );
          }}
          labelFor={(v) => (v === "machine" ? lk("machine", lang) : lk("farmResource", lang))}
        />
      </Field>

      <Field label={lk("type", lang)}>
        <Chips
          options={types}
          value={resourceType as never}
          onChange={(next) =>
            setResourceType(next)
          }
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={lk("nameLabel", lang)}>
          <input
            value={name}
            onChange={(e) =>
              setName(e.target.value)
            }
            className={inputClass}
          />
        </Field>

        <Field label={lk("conditionOpt", lang)}>
          <input
            value={condition}
            onChange={(e) =>
              setCondition(e.target.value)
            }
            className={inputClass}
          />
        </Field>
      </div>

      <Field label={lk("descriptionOpt", lang)}>
        <textarea
          value={description}
          maxLength={600}
          onChange={(e) =>
            setDescription(
              e.target.value,
            )
          }
          className="min-h-20 w-full rounded-2xl border border-border bg-card p-3 text-sm font-semibold outline-none focus:border-primary"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={lk("availableFrom", lang)}>
          <input
            type="date"
            value={availableFrom}
            onChange={(e) =>
              setAvailableFrom(
                e.target.value,
              )
            }
            className={inputClass}
          />
        </Field>

        <Field label={lk("availableTo", lang)}>
          <input
            type="date"
            value={availableTo}
            min={availableFrom || undefined}
            onChange={(e) =>
              setAvailableTo(
                e.target.value,
              )
            }
            className={inputClass}
          />
        </Field>
      </div>

      <Field label={lk("serviceAreaOpt", lang)}>
        <input
          value={serviceArea}
          onChange={(e) =>
            setServiceArea(
              e.target.value,
            )
          }
          placeholder={lk("serviceAreaPlaceholder", lang)}
          className={inputClass}
        />
      </Field>

      <Field label={lk("pricingModel", lang)}>
        <Chips
          options={PRICING_MODELS}
          value={pricingModel}
          onChange={setPricingModel}
          labelFor={(v) => pricingLabel(v, lang)}
        />
      </Field>

      {pricingModel !== "free" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={lk("priceRs", lang)}>
            <input
              inputMode="numeric"
              value={price}
              onChange={(e) =>
                setPrice(
                  e.target.value.replace(
                    /\D/g,
                    "",
                  ),
                )
              }
              className={inputClass}
            />
          </Field>

          <Field label={lk("negotiable", lang)}>
            <button
              type="button"
              onClick={() =>
                setNegotiable(
                  (v) => !v,
                )
              }
              className={`press h-12 w-full rounded-2xl border text-xs font-bold ${
                negotiable
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card"
              }`}
            >
              {negotiable
                ? lk("openToNegotiation", lang)
                : lk("fixedAsStated", lang)}
            </button>
          </Field>
        </div>
      )}

      {category === "resource" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={lk("qtyOpt", lang)}>
            <input
              inputMode="numeric"
              value={quantity}
              onChange={(e) =>
                setQuantity(
                  e.target.value.replace(
                    /\D/g,
                    "",
                  ),
                )
              }
              className={inputClass}
            />
          </Field>

          <Field label={lk("unitOpt", lang)}>
            <input
              value={unit}
              onChange={(e) =>
                setUnit(
                  e.target.value,
                )
              }
              placeholder={lk("unitPlaceholder", lang)}
              className={inputClass}
            />
          </Field>
        </div>
      )}

      <Field label={lk("photosLabel", lang)}>
        <div className="flex flex-wrap items-center gap-3">
          {photos.map((photo) => (
            <div
              key={photo.path}
              className="relative"
            >
              <img
                src={photo.preview}
                alt="Uploaded resource"
                className="size-20 rounded-2xl object-cover"
              />

              <button
                type="button"
                onClick={() =>
                  void removePhoto(
                    photo.path,
                  )
                }
                aria-label="Remove photo"
                className="press absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-destructive text-destructive-foreground"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}

          {photos.length < 5 && (
            <label className="press grid size-20 cursor-pointer place-items-center rounded-2xl border border-dashed border-border text-[10px] font-bold text-muted-foreground">
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}

              {uploading
                ? lk("uploading", lang)
                : lk("addPhoto", lang)}

              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploading || photos.length >= 5}
                className="hidden"
                onChange={(e) => {
                  void upload(e.target.files);
                  e.currentTarget.value = "";
                }}
              />
            </label>
          )}
        </div>
      </Field>

      <Field label={lk("termsOpt", lang)}>
        <textarea
          value={terms}
          maxLength={400}
          onChange={(e) =>
            setTerms(e.target.value)
          }
          className="min-h-16 w-full rounded-2xl border border-border bg-card p-3 text-sm font-semibold outline-none focus:border-primary"
        />
      </Field>

      <button
        onClick={() =>
          mutation.mutate()
        }
        disabled={
          !verified ||
          !name.trim() ||
          !availableFrom ||
          !availableTo ||
          (pricingModel !== "free" &&
            pricingModel !== "negotiable" &&
            !price) ||
          uploading ||
          mutation.isPending
        }
        className="press grad-primary flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        {mutation.isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Plus className="size-4" />
        )}

        {lk("shareResourceCta", lang)}
      </button>
    </div>
  );
}

/* ------------------------------ match results ---------------------------- */

function MatchPanel({
  requestId,
  onClose,
  onChanged,
}: {
  requestId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const { user } = useAuth();
  const matches = useQuery({
    queryKey: ["link-matches", requestId, user?.id],
    queryFn: () =>
      getRequestMatches({
        data: { requestId },
      }),
  });

  const send = useMutation({
    mutationFn: (listingId: string) =>
      createMatchRequest({
        data: {
          requestId,
          listingId,
        },
      }),

    onSuccess: () => {
      toast.success(lk("toastMatchSent", lang));

      void matches.refetch();
      onChanged();
    },

    onError: (error: Error) =>
      toast.error(error.message),
  });

  const request = matches.data?.request;

  const budgetLine = useMemo(() => {
    if (!request) return null;

    if (
      request.budget_mode === "max" &&
      request.budget_max != null
    ) {
      return lang === "mr"
        ? `${inr(request.budget_max)} पर्यंत`
        : lang === "hi"
          ? `${inr(request.budget_max)} तक`
          : `Up to ${inr(request.budget_max)}`;
    }

    if (
      request.budget_mode === "range" &&
      request.budget_min != null &&
      request.budget_max != null
    ) {
      return `${inr(
        request.budget_min,
      )} – ${inr(
        request.budget_max,
      )}`;
    }

    if (
      request.budget_mode ===
      "negotiable"
    ) {
      return lk("negotiable", lang);
    }

    return lk("noBudget", lang);
  }, [request, lang]);

  return (
    <div className="card-surface animate-page space-y-3 p-3.5 md:space-y-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold">
            {lk("matchSuggestions", lang)}
          </p>

          {request && (
            <p className="text-[11px] text-muted-foreground">
              {typeLabel(request.resource_type, lang)} · {request.needed_date} ·{" "}
              {lk("yourBudget", lang)}: {budgetLine}
            </p>
          )}
        </div>

        <button
          onClick={onClose}
          aria-label="Close"
          className="press grid size-8 place-items-center rounded-full bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>

      {matches.isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-xs font-semibold text-destructive">
            {matches.error instanceof Error
              ? matches.error.message
              : lk("loadErrorTitle", lang)}
          </p>
          <button
            type="button"
            onClick={() => void matches.refetch()}
            className="press mt-3 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
          >
            {lk("tryAgain", lang)}
          </button>
        </div>
      ) : matches.isPending ? (
        <MatchCandidatesSkeleton count={2} />
      ) : !matches.data?.candidates.length ? (
        <Empty text={lk("noOpportunities", lang)} />
      ) : (
        <div className="space-y-3">
          {matches.data.candidates.map(
            (candidate) => {
              const { listing } =
                candidate;

              const clusterShare =
                shareCost(
                  listing.price,
                  2,
                );

              return (
                <div
                  key={listing.id}
                  className="rounded-xl border border-border bg-muted/20 p-4"
                >
                  <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
                    {lk("matchFound", lang)}
                  </p>

                  <div className="mt-3 flex gap-3">
                    <Photo
                      url={
                        listing
                          .photoUrls[0]
                      }
                      className="size-24 shrink-0"
                    />

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-extrabold">
                        {listing.name}
                      </p>

                      <p className="text-[11px] text-muted-foreground">
                        {typeLabel(listing.resource_type, lang)}
                      </p>

                      <p className="mt-1 text-[11px] font-semibold">
                        {candidate.providerName || lk("verifiedFarmer", lang)}
                      </p>

                      {candidate.providerVerified && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-primary">
                          <BadgeCheck className="size-3.5" />
                          {lk("verifiedProvider", lang)}
                        </p>
                      )}

                      <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <MapPin className="size-3.5" />

                        {listing.service_area ??
                          approxDistance(candidate.distanceKm) ??
                          listing.district ??
                          lk("distanceUnknown", lang)}
                      </p>

                      {listing.condition && (
                        <p className="text-[11px] text-muted-foreground">
                          {lk("conditionLabel", lang)}: {listing.condition}
                        </p>
                      )}

                      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <CalendarDays className="size-3.5" />

                        {candidate.availability === "available"
                          ? lk("availableForDate", lang)
                          : lk("needsConfirmation", lang)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 rounded-2xl bg-muted/60 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                      {lk("priceMatch", lang)}
                    </p>

                    <p className="text-sm font-extrabold">
                      {priceLine(listing.pricing_model, listing.price, lang)}
                    </p>

                    <p className="text-[11px] text-muted-foreground">
                      {candidate.priceFit === "within_budget"
                        ? lk("withinBudget", lang)
                        : candidate.priceFit === "above_budget"
                          ? lk("aboveBudget", lang)
                          : candidate.priceFit === "unpriced"
                            ? lk("unpriced", lang)
                            : lk("noBudgetSet", lang)}

                      {listing.negotiable ? ` · ${lk("openToNegotiation", lang)}` : ""}
                    </p>

                    {clusterShare != null && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {lang === "mr"
                          ? `आणखी एका शेतकऱ्यासोबत वाटून घेतल्यास प्रत्येकी ${inr(clusterShare)}.`
                          : lang === "hi"
                            ? `एक और किसान के साथ बाँटने पर हर किसान को ${inr(clusterShare)} पड़ेगा।`
                            : `Split with one more farmer: ${inr(clusterShare)} each at the provider's stated price.`}
                      </p>
                    )}
                  </div>

                  <div className="mt-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                      {lk("whyThisMatch", lang)}
                    </p>

                    <ul className="mt-1 space-y-1">
                      {candidate.reasons.map(
                        (reason) => (
                          <li
                            key={reason}
                            className="text-[11px] text-muted-foreground"
                          >
                            · {reason}
                          </li>
                        ),
                      )}
                    </ul>
                  </div>

                  {listing.description && (
                    <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                      {listing.description}
                    </p>
                  )}

                  <div className="mt-3 flex gap-2">
                    {candidate.existingMatch ? (
                      <span className="flex-1 rounded-2xl border border-border py-3 text-center text-xs font-bold text-muted-foreground">
                        {statusLabel(candidate.existingMatch.status, lang)}
                      </span>
                    ) : (
                      <button
                        onClick={() =>
                          send.mutate(
                            listing.id,
                          )
                        }
                        disabled={
                          send.isPending
                        }
                        className="press grad-primary flex-1 rounded-2xl py-3 text-xs font-bold text-primary-foreground disabled:opacity-60"
                      >
                        {send.isPending ? (
                          <Loader2 className="mx-auto size-4 animate-spin" />
                        ) : (
                          lk("requestMatch", lang)
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            },
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------- matches -------------------------------- */

function MatchRow({
  match,
  onChanged,
}: {
  match: {
    id: string;
    status: string;
    role: "requester" | "provider";
    listing_name: string | null;
    resource_type: string;
    needed_date: string | null;
  };
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const [contact, setContact] =
    useState<{
      full_name: string | null;
      phone: string | null;
    } | null>(null);

  const update = useMutation({
    mutationFn: (
      status:
        | "accepted"
        | "rejected"
        | "completed",
    ) =>
      updateMatchStatus({
        data: {
          matchId: match.id,
          status,
        },
      }),

    onSuccess: () => {
      toast.success(lk("toastMatchUpdated", lang));
      onChanged();
    },

    onError: (error: Error) =>
      toast.error(error.message),
  });

  const reveal = useMutation({
    mutationFn: () =>
      getMatchContact({
        data: {
          matchId: match.id,
        },
      }),

    onSuccess: (result) => {
      if (!result?.phone) {
        toast.info(lk("noPhoneYet", lang));
        return;
      }

      setContact(result);
    },

    onError: (error: Error) =>
      toast.error(error.message),
  });

  const canContact =
    match.status === "accepted" ||
    match.status === "scheduled" ||
    match.status === "in_progress";

  return (
    <div className="card-surface hover-lift min-w-0 border-l-4 border-l-earthy p-3.5 md:p-4">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">
            {match.listing_name ?? typeLabel(match.resource_type, lang)}
          </span>

          <span className="block text-[11px] text-muted-foreground">
            {match.role === "provider"
              ? lk("youAreProvider", lang)
              : lk("youRequestedThis", lang)}

            {match.needed_date
              ? ` · ${match.needed_date}`
              : ""}
          </span>
        </span>

        <StatusPill
          status={match.status}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {match.role === "provider" &&
          match.status === "requested" && (
            <>
              <button
                onClick={() =>
                  update.mutate(
                    "accepted",
                  )
                }
                disabled={
                  update.isPending
                }
                className="press grad-primary rounded-2xl px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-60"
              >
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5" />
                  {lk("accept", lang)}
                </span>
              </button>

              <button
                onClick={() =>
                  update.mutate(
                    "rejected",
                  )
                }
                disabled={
                  update.isPending
                }
                className="press rounded-2xl border border-border px-4 py-2.5 text-xs font-bold disabled:opacity-60"
              >
                {lk("decline", lang)}
              </button>
            </>
          )}

        {canContact &&
          !contact && (
            <button
              onClick={() =>
                reveal.mutate()
              }
              disabled={
                reveal.isPending
              }
              className="press inline-flex items-center gap-2 rounded-2xl border border-border px-4 py-2.5 text-xs font-bold disabled:opacity-60"
            >
              {reveal.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Phone className="size-3.5 text-primary" />
              )}

              {lk("contactProvider", lang)}
            </button>
          )}

        {canContact && (
          <button
            onClick={() =>
              update.mutate(
                "completed",
              )
            }
            disabled={
              update.isPending
            }
            className="press rounded-2xl border border-border px-4 py-2.5 text-xs font-bold disabled:opacity-60"
          >
            {lk("markCompleted", lang)}
          </button>
        )}
      </div>

      {contact?.phone && (
        <p className="mt-3 rounded-2xl bg-primary/10 p-3 text-xs font-bold text-primary">
          {contact.full_name ?? lk("verifiedProvider", lang)} ·{" "}
          <a
            href={`tel:${contact.phone}`}
            className="underline"
          >
            {contact.phone}
          </a>
        </p>
      )}
    </div>
  );
}