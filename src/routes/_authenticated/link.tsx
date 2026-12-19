import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  BellRing,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Cog,
  Droplets,
  Handshake,
  LayoutGrid,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Package,
  Pause,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Tractor,
  Trash2,
  Truck,
  Upload,
  Users,
  Waves,
  Wheat,
  Wind,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { LinkNetworkSkeleton, MatchCandidatesSkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { useAuth } from "@/lib/auth";
import { useLang, type Lang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { useSession } from "@/lib/session";
import { validateIndianMobileNumber } from "@/lib/phone-validation";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/format";
import { dedupedFetch, readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import {
  approxDistance,
  MACHINE_TYPES,
  shareCost,
  typeLabel,
  unpackSmartText,
  type BudgetMode,
  type LinkCategory,
  type LinkRequest,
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
  type LinkOverview,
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

/* ------------------------------- copy & labels ---------------------------- */

const LINK_COPY = {
  iNeed: { en: "I Need", mr: "मला हवे आहे", hi: "मुझे चाहिए" },
  iNeedSub: {
    en: "Book tractor, sprayer or transport",
    mr: "ट्रॅक्टर, फवारणी किंवा वाहतूक बुक करा",
    hi: "ट्रैक्टर, स्प्रेयर या ट्रांसपोर्ट बुक करें",
  },
  iHave: { en: "I Have", mr: "माझ्याकडे आहे", hi: "मेरे पास है" },
  iHaveSub: {
    en: "Rent out your machine & earn",
    mr: "तुमचे यंत्र भाड्याने द्या आणि कमवा",
    hi: "अपनी मशीन किराए पर दें और कमाएँ",
  },
  tabNearby: { en: "Nearby", mr: "जवळचे", hi: "आसपास" },
  tabActivity: { en: "My Activity", mr: "माझे अपडेट्स", hi: "मेरी गतिविधि" },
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
  nearbyListingsTitle: {
    en: "Available nearby",
    mr: "जवळ उपलब्ध साधने",
    hi: "आसपास उपलब्ध",
  },
  nearbyRequestsTitle: {
    en: "Farmers looking nearby",
    mr: "जवळच्या शेतकऱ्यांच्या मागण्या",
    hi: "आसपास किसानों की माँग",
  },
  emptyNearbyTitle: {
    en: "No listings nearby yet",
    mr: "सध्या जवळ कोणतेही साधन नाही",
    hi: "अभी आसपास कोई लिस्टिंग नहीं है",
  },
  emptyNearbySub: {
    en: "Post what you need or invite nearby tractor & machine owners to join.",
    mr: "तुम्हाला काय हवे ते पोस्ट करा किंवा जवळच्या यंत्रमालकांना आमंत्रित करा.",
    hi: "अपनी ज़रूरत पोस्ट करें या पास के मशीन मालिकों को जोड़ें।",
  },
  postRequestCta: {
    en: "Post a Request",
    mr: "विनंती पोस्ट करा",
    hi: "अनुरोध पोस्ट करें",
  },
  shareWhatsappCta: {
    en: "Share on WhatsApp",
    mr: "WhatsApp वर शेअर करा",
    hi: "WhatsApp पर शेयर करें",
  },
  showAll: { en: "Show All", mr: "सर्व दाखवा", hi: "सभी दिखाएँ" },
  matchesTitle: { en: "Matches", mr: "जुळलेले व्यवहार", hi: "मिलान" },
  myRequests: { en: "My Requests", mr: "माझ्या विनंत्या", hi: "मेरे अनुरोध" },
  mySharedResources: {
    en: "My Shared Resources",
    mr: "माझी शेअर केलेली साधने",
    hi: "मेरे साझा संसाधन",
  },
  noRequestsYet: {
    en: "No active requests yet.",
    mr: "अजून कोणतीही विनंती नाही.",
    hi: "अभी कोई अनुरोध नहीं है।",
  },
  noResourcesYet: {
    en: "You haven't listed a machine or resource yet.",
    mr: "तुम्ही अजून कोणतेही यंत्र किंवा साधन शेअर केलेले नाही.",
    hi: "आपने अभी कोई मशीन या संसाधन साझा नहीं किया है।",
  },
  olderRequest: { en: "Older request", mr: "जुनी विनंती", hi: "पुराना अनुरोध" },
  markDone: { en: "Mark Done", mr: "पूर्ण झाले", hi: "पूरा हुआ" },
  delete: { en: "Delete", mr: "काढा", hi: "हटाएँ" },
  renew: { en: "Renew", mr: "पुन्हा सुरू करा", hi: "नवीनीकरण" },
  remove: { en: "Remove", mr: "काढा", hi: "हटाएँ" },
  viewMatches: { en: "Matches", mr: "पर्याय पहा", hi: "विकल्प देखें" },
  call: { en: "Call", mr: "कॉल करा", hi: "कॉल करें" },
  bookNow: { en: "Request", mr: "बुक करा", hi: "बुक करें" },
  whatsapp: { en: "WhatsApp", mr: "WhatsApp", hi: "WhatsApp" },
  locationNotSet: { en: "Location not set", mr: "ठिकाण निवडलेले नाही", hi: "लोकेशन नहीं चुनी" },
  free: { en: "Free", mr: "मोफत", hi: "मुफ़्त" },
  negotiable: { en: "Negotiable", mr: "बोलणी करून", hi: "बातचीत से" },
  priceNotStated: { en: "Rate on call", mr: "दर कॉलवर", hi: "भाड़ा कॉल पर" },
  manage: { en: "Manage", mr: "व्यवस्थापन", hi: "मैनेज करें" },
  machine: { en: "Machine", mr: "यंत्र", hi: "मशीन" },
  farmResource: { en: "Farm resource", mr: "शेती साहित्य", hi: "खेती सामान" },
  verified: { en: "Verified", mr: "पडताळलेले", hi: "वेरिफाइड" },
  verifiedFarmer: { en: "Verified farmer", mr: "पडताळलेले शेतकरी", hi: "वेरिफाइड किसान" },
  verifiedProvider: { en: "Verified owner", mr: "पडताळलेले मालक", hi: "वेरिफाइड मालिक" },
  conditionLabel: { en: "Condition", mr: "स्थिती", hi: "हालत" },
  resourceManagement: { en: "Manage resource", mr: "साधन व्यवस्थापन", hi: "संसाधन प्रबंधन" },
  availability: { en: "Availability", mr: "उपलब्धता", hi: "उपलब्धता" },
  description: { en: "Description", mr: "माहिती", hi: "विवरण" },
  serviceArea: { en: "Service area", mr: "सेवा भाग", hi: "सेवा क्षेत्र" },
  quickActions: { en: "Quick actions", mr: "झटपट पर्याय", hi: "झटपट विकल्प" },
  pauseListing: { en: "Pause listing", mr: "साधन थांबवा", hi: "लिस्टिंग रोकें" },
  pauseHint: {
    en: "Temporarily stop new requests without deleting",
    mr: "साधन न काढता नवीन विनंत्या थांबवा",
    hi: "संसाधन हटाए बिना नए अनुरोध रोकें",
  },
  resumeListing: { en: "Resume listing", mr: "पुन्हा सुरू करा", hi: "फिर से चालू करें" },
  resumeHint: {
    en: "Make this resource visible to nearby farmers again",
    mr: "हे साधन पुन्हा जवळच्या शेतकऱ्यांना दिसेल",
    hi: "यह संसाधन फिर से आसपास के किसानों को दिखेगा",
  },
  extendAvailability: { en: "Extend availability", mr: "तारीख वाढवा", hi: "तारीख बढ़ाएँ" },
  extendHint: { en: "Choose a new end date", mr: "नवीन शेवटची तारीख निवडा", hi: "नई आखिरी तारीख चुनें" },
  extendCta: { en: "Extend", mr: "वाढवा", hi: "बढ़ाएँ" },
  removeListing: { en: "Remove listing", mr: "साधन काढा", hi: "लिस्टिंग हटाएँ" },
  removeHint: {
    en: "Hide this resource from Mitra Link permanently",
    mr: "हे साधन Mitra Link वरून कायमचे काढा",
    hi: "यह संसाधन Mitra Link से हमेशा के लिए हटाएँ",
  },
  removeConfirmTitle: { en: "Remove this resource?", mr: "हे साधन काढायचे का?", hi: "यह संसाधन हटाएँ?" },
  removeConfirmBody: {
    en: "It will no longer appear nearby. Past match records remain saved.",
    mr: "हे साधन पुढे उपलब्ध दिसणार नाही. जुन्या नोंदी सुरक्षित राहतील.",
    hi: "यह आगे उपलब्ध नहीं दिखेगा। पुराने रिकॉर्ड सुरक्षित रहेंगे।",
  },
  keepListing: { en: "Keep", mr: "राहू द्या", hi: "रहने दें" },
  removeCta: { en: "Remove", mr: "काढा", hi: "हटाएँ" },
  updatingResource: { en: "Updating…", mr: "अपडेट होत आहे…", hi: "अपडेट हो रहा है…" },
  toastPaused: { en: "Listing paused.", mr: "साधन थांबवले आहे.", hi: "लिस्टिंग रोक दी गई।" },
  toastResumed: { en: "Listing is live again.", mr: "साधन पुन्हा सुरू झाले.", hi: "लिस्टिंग फिर से चालू हो गई।" },
  toastExtended: { en: "Availability extended.", mr: "तारीख वाढवली आहे.", hi: "तारीख बढ़ा दी गई।" },
  toastRemoved: { en: "Listing removed.", mr: "साधन काढले.", hi: "लिस्टिंग हटा दी गई।" },
  toastReqDone: { en: "Request marked done.", mr: "विनंती पूर्ण झाली.", hi: "अनुरोध पूरा हुआ।" },
  toastReqDeleted: { en: "Request deleted.", mr: "विनंती काढली.", hi: "अनुरोध हटा दिया गया।" },
  toastReqRenewed: {
    en: "Request renewed for today.",
    mr: "विनंती आजसाठी पुन्हा सुरू केली.",
    hi: "अनुरोध आज के लिए नवीनीकृत किया गया।",
  },
  needSubtitle: {
    en: "Tell nearby owners what you need and when.",
    mr: "काय आणि कधी हवे ते जवळच्या मालकांना कळवा.",
    hi: "आसपास के मालिकों को बताएँ क्या और कब चाहिए।",
  },
  haveSubtitle: {
    en: "Set your own rate and availability window.",
    mr: "भाडे आणि तारीख तुम्हीच ठरवा.",
    hi: "भाड़ा और तारीख आप खुद तय करें।",
  },
  category: { en: "Category", mr: "प्रकार", hi: "श्रेणी" },
  type: { en: "Type", mr: "साधन निवडा", hi: "साधन चुनें" },
  requiredDate: { en: "Required date", mr: "कधी हवे (तारीख)", hi: "कब चाहिए (तारीख)" },
  fromOpt: { en: "From (optional)", mr: "पासून (ऐच्छिक)", hi: "से (वैकल्पिक)" },
  toOpt: { en: "To (optional)", mr: "पर्यंत (ऐच्छिक)", hi: "तक (वैकल्पिक)" },
  qtyOpt: { en: "Quantity (optional)", mr: "संख्या (ऐच्छिक)", hi: "मात्रा (वैकल्पिक)" },
  approxLocation: { en: "Your location", mr: "तुमचा भाग", hi: "आपका इलाका" },
  setLocationFirst: { en: "Set your location first", mr: "आधी तुमचे ठिकाण निवडा", hi: "पहले लोकेशन चुनें" },
  budget: { en: "Budget", mr: "बजेट", hi: "बजट" },
  noBudget: { en: "No fixed budget", mr: "ठरलेले बजेट नाही", hi: "कोई तय बजट नहीं" },
  maxBudget: { en: "Max budget", mr: "कमाल बजेट", hi: "ज़्यादा से ज़्यादा" },
  budgetRange: { en: "Budget range", mr: "अंदाजे रेंज", hi: "बजट रेंज" },
  minRs: { en: "Minimum ₹", mr: "किमान ₹", hi: "कम से कम ₹" },
  maxRs: { en: "Maximum ₹", mr: "कमाल ₹", hi: "ज़्यादा से ज़्यादा ₹" },
  noteOpt: { en: "Note (optional)", mr: "टीप (ऐच्छिक)", hi: "नोट (वैकल्पिक)" },
  createRequest: { en: "Post request", mr: "विनंती पाठवा", hi: "अनुरोध भेजें" },
  toastRequestCreated: {
    en: "Request posted — checking nearby matches.",
    mr: "विनंती तयार झाली — जवळचे पर्याय शोधत आहोत.",
    hi: "अनुरोध बन गया — आसपास के विकल्प खोज रहे हैं।",
  },
  verifyPhoneWarn: {
    en: "Add your mobile number in Profile before listing a machine or resource.",
    mr: "साधन शेअर करण्याआधी प्रोफाइलमध्ये तुमचा मोबाइल नंबर जोडा.",
    hi: "मशीन या संसाधन साझा करने से पहले प्रोफ़ाइल में अपना मोबाइल नंबर जोड़ें।",
  },
  verifyPhoneLink: {
    en: "Add in Profile",
    mr: "प्रोफाइलमध्ये जोडा",
    hi: "प्रोफ़ाइल में जोड़ें",
  },
  nameLabel: { en: "Title / Machine name", mr: "यंत्राचे नाव", hi: "मशीन का नाम" },
  conditionOpt: { en: "Condition (optional)", mr: "स्थिती (ऐच्छिक)", hi: "हालत (वैकल्पिक)" },
  descriptionOpt: { en: "Details (optional)", mr: "अधिक माहिती (ऐच्छिक)", hi: "विवरण (वैकल्पिक)" },
  availableFrom: { en: "Available from", mr: "कधीपासून उपलब्ध", hi: "कब से उपलब्ध" },
  availableTo: { en: "Available to", mr: "कधीपर्यंत उपलब्ध", hi: "कब तक उपलब्ध" },
  serviceAreaOpt: { en: "Village / Service area", mr: "गाव / सेवा भाग", hi: "गाँव / सेवा क्षेत्र" },
  serviceAreaPlaceholder: {
    en: "Villages or talukas you serve",
    mr: "कोणत्या गावात किंवा तालुक्यात येऊ शकता",
    hi: "किन गाँव या तालुका तक जा सकते हैं",
  },
  pricingModel: { en: "Rate type", mr: "भाड्याचा प्रकार", hi: "भाड़े का तरीका" },
  priceRs: { en: "Rate ₹", mr: "दर ₹", hi: "भाड़ा ₹" },
  openToNegotiation: { en: "Negotiable", mr: "बोलणी करता येईल", hi: "बातचीत संभव" },
  fixedAsStated: { en: "Fixed rate", mr: "ठरलेला दर", hi: "तय भाड़ा" },
  unitOpt: { en: "Unit (optional)", mr: "एकक (ऐच्छिक)", hi: "इकाई (वैकल्पिक)" },
  unitPlaceholder: { en: "crates, pipes…", mr: "क्रेट्स, पाईप…", hi: "क्रेट्स, पाइप…" },
  photosLabel: { en: "Photos (up to 5)", mr: "फोटो (जास्तीत जास्त 5)", hi: "फ़ोटो (अधिकतम 5)" },
  uploading: { en: "Uploading", mr: "अपलोड…", hi: "अपलोड…" },
  addPhoto: { en: "Add photo", mr: "फोटो जोडा", hi: "फ़ोटो जोड़ें" },
  termsOpt: { en: "Terms (optional)", mr: "अटी (ऐच्छिक)", hi: "शर्तें (वैकल्पिक)" },
  shareResourceCta: { en: "List resource", mr: "साधन शेअर करा", hi: "संसाधन लिस्ट करें" },
  toastResourceLive: {
    en: "Your listing is now live for nearby farmers.",
    mr: "तुमचे साधन जवळच्या शेतकऱ्यांना दिसू लागले आहे.",
    hi: "आपकी लिस्टिंग आसपास के किसानों के लिए लाइव हो गई।",
  },
  matchSuggestions: { en: "Nearby matches", mr: "जुळणारे पर्याय", hi: "मिलते-जुलते विकल्प" },
  yourBudget: { en: "Budget", mr: "बजेट", hi: "बजट" },
  distanceUnknown: { en: "Nearby", mr: "जवळ", hi: "पास में" },
  availableForDate: { en: "Available for your date", mr: "तुमच्या तारखेला उपलब्ध", hi: "आपकी तारीख पर उपलब्ध" },
  needsConfirmation: { en: "Needs owner confirmation", mr: "मालकाचा होकार गरजेचा", hi: "मालिक की पुष्टि ज़रूरी" },
  withinBudget: { en: "Within your budget", mr: "तुमच्या बजेटमध्ये", hi: "आपके बजट में" },
  aboveBudget: { en: "Above budget", mr: "बजेटपेक्षा जास्त", hi: "बजट से ज़्यादा" },
  unpriced: { en: "Rate on call", mr: "दर कॉलवर", hi: "भाड़ा कॉल पर" },
  noBudgetSet: { en: "No budget set", mr: "बजेट ठरवलेले नाही", hi: "बजट नहीं डाला" },
  whyThisMatch: { en: "Why this fits", mr: "हा पर्याय का जुळतो", hi: "यह क्यों सही है" },
  requestMatch: { en: "Send booking request", mr: "विनंती पाठवा", hi: "बुकिंग अनुरोध भेजें" },
  toastMatchSent: { en: "Booking request sent.", mr: "मालकाला विनंती पाठवली.", hi: "मालिक को अनुरोध भेज दिया।" },
  noMatchesFound: {
    en: "No verified machines match this request yet.",
    mr: "या विनंतीसाठी सध्या कोणतेही साधन जुळलेले नाही.",
    hi: "इस अनुरोध के लिए अभी कोई वेरिफाइड मशीन नहीं मिली।",
  },
  youAreProvider: { en: "Your listing", mr: "तुमचे साधन", hi: "आपकी लिस्टिंग" },
  youRequestedThis: { en: "You requested", mr: "तुमची विनंती", hi: "आपका अनुरोध" },
  accept: { en: "Accept", mr: "मान्य करा", hi: "मंज़ूर करें" },
  decline: { en: "Decline", mr: "नकार द्या", hi: "मना करें" },
  contactProvider: { en: "Show Phone", mr: "नंबर पहा", hi: "नंबर देखें" },
  markCompleted: { en: "Mark Done", mr: "पूर्ण झाले", hi: "पूरा हुआ" },
  toastMatchUpdated: { en: "Match updated", mr: "स्थिती अपडेट झाली", hi: "स्थिति अपडेट हुई" },
  noPhoneYet: {
    en: "Verified phone number is not available yet.",
    mr: "पडताळलेला नंबर अजून उपलब्ध नाही.",
    hi: "वेरिफाइड नंबर अभी उपलब्ध नहीं है।",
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
  completed: { en: "Done", mr: "पूर्ण", hi: "पूरा" },
  cancelled: { en: "Cancelled", mr: "रद्द", hi: "रद्द" },
  expired: { en: "Expired", mr: "मुदत संपली", hi: "समय खत्म" },
  available: { en: "Available", mr: "उपलब्ध", hi: "उपलब्ध" },
  active: { en: "Active", mr: "सुरू", hi: "सक्रिय" },
  reserved: { en: "Reserved", mr: "बुक", hi: "बुक" },
  unavailable: { en: "Paused", mr: "थांबवलेले", hi: "रुका हुआ" },
  paused: { en: "Paused", mr: "थांबवलेले", hi: "रुका हुआ" },
  needs_confirmation: { en: "Confirm", mr: "होकार बाकी", hi: "पुष्टि बाकी" },
  under_review: { en: "In review", mr: "तपासणीत", hi: "जाँच में" },
  removed: { en: "Removed", mr: "काढलेले", hi: "हटाया गया" },
  requested: { en: "Requested", mr: "विनंती", hi: "अनुरोध" },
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

/* ----------------------------- quick categories --------------------------- */

type QuickCategoryId =
  | "all"
  | "tractor"
  | "rotavator"
  | "sprayer"
  | "harvester"
  | "transport"
  | "mandi_ride"
  | "labour";

const QUICK_CATEGORIES: readonly {
  id: QuickCategoryId;
  label: Record<Lang, string>;
  icon: typeof Tractor;
  defaultCategory: LinkCategory;
  defaultResourceType: string;
}[] = [
  {
    id: "all",
    label: { en: "All", mr: "सर्व", hi: "सभी" },
    icon: LayoutGrid,
    defaultCategory: "machine",
    defaultResourceType: "tractor",
  },
  {
    id: "tractor",
    label: { en: "Tractor", mr: "ट्रॅक्टर", hi: "ट्रैक्टर" },
    icon: Tractor,
    defaultCategory: "machine",
    defaultResourceType: "tractor",
  },
  {
    id: "rotavator",
    label: { en: "Rotavator", mr: "रोटाव्हेटर", hi: "रोटावेटर" },
    icon: Cog,
    defaultCategory: "machine",
    defaultResourceType: "rotavator",
  },
  {
    id: "sprayer",
    label: { en: "Sprayer", mr: "फवारणी", hi: "स्प्रेयर" },
    icon: Droplets,
    defaultCategory: "machine",
    defaultResourceType: "sprayer",
  },
  {
    id: "harvester",
    label: { en: "Harvester", mr: "हार्वेस्टर", hi: "हार्वेस्टर" },
    icon: Wheat,
    defaultCategory: "machine",
    defaultResourceType: "harvester",
  },
  {
    id: "transport",
    label: { en: "Transport", mr: "वाहतूक", hi: "ट्रांसपोर्ट" },
    icon: Truck,
    defaultCategory: "resource",
    defaultResourceType: "transport",
  },
  {
    id: "mandi_ride",
    label: { en: "Mandi Ride", mr: "मंडी राइड", hi: "मंडी राइड" },
    icon: Truck,
    defaultCategory: "resource",
    defaultResourceType: "mandi_ride",
  },
  {
    id: "labour",
    label: { en: "Labour", mr: "मजुरी", hi: "मज़दूरी" },
    icon: Users,
    defaultCategory: "resource",
    defaultResourceType: "labour",
  },
];

function matchesQuickCategory(
  chip: QuickCategoryId,
  resourceType: string,
  textParts: (string | null | undefined)[] = [],
): boolean {
  if (chip === "all") return true;
  const rt = resourceType.toLowerCase();
  const text = textParts.filter(Boolean).join(" ").toLowerCase();

  switch (chip) {
    case "tractor":
      return rt === "tractor" || text.includes("tractor") || text.includes("ट्रॅक्टर");
    case "rotavator":
      return rt === "rotavator" || text.includes("rotavator") || text.includes("plough");
    case "sprayer":
      return (
        rt === "sprayer" ||
        rt === "water_pump" ||
        text.includes("spray") ||
        text.includes("pump")
      );
    case "harvester":
      return (
        rt === "harvester" ||
        rt === "thresher" ||
        text.includes("harvest") ||
        text.includes("thresh")
      );
    case "transport":
      return (
        rt === "transport" ||
        rt === "mandi_ride" ||
        rt === "crates" ||
        rt === "tarpaulin" ||
        text.includes("transport") ||
        text.includes("pickup") ||
        text.includes("tempo") ||
        text.includes("trolley") ||
        text.includes("truck")
      );
    case "mandi_ride":
      return (
        rt === "mandi_ride" ||
        text.includes("mandi ride") ||
        text.includes("apmc") ||
        text.includes("मंडी")
      );
    case "labour":
      return (
        rt === "labour" ||
        text.includes("labour") ||
        text.includes("labor") ||
        text.includes("worker") ||
        text.includes("मजूर") ||
        text.includes("मजदूर")
      );
    default:
      return true;
  }
}

function categoryIconFor(resourceType: string, category?: LinkCategory) {
  switch (resourceType) {
    case "tractor":
      return Tractor;
    case "rotavator":
    case "plough":
    case "seed_drill":
      return Cog;
    case "sprayer":
      return Droplets;
    case "water_pump":
      return Waves;
    case "harvester":
      return Wheat;
    case "thresher":
      return Wind;
    case "transport":
    case "mandi_ride":
    case "crates":
    case "tarpaulin":
    case "storage_bags":
      return Truck;
    case "labour":
      return Users;
    case "hand_tools":
    case "implements":
    case "other_resource":
    case "other_machine":
      return Wrench;
    default:
      return category === "machine" ? Tractor : Package;
  }
}

/* ------------------------------- helpers ---------------------------------- */

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysIsoDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

type PickerItemId =
  | "tractor"
  | "rotavator"
  | "sprayer"
  | "harvester"
  | "thresher"
  | "transport"
  | "water_pump"
  | "labour"
  | "other";

type FormTypeItem = {
  id: PickerItemId;
  label: Record<Lang, string>;
  icon: typeof Tractor;
  category: LinkCategory;
  resourceType: string;
};

const DEFAULT_FORM_TYPE_ITEM: FormTypeItem = {
  id: "tractor",
  label: { en: "Tractor", mr: "ट्रॅक्टर", hi: "ट्रैक्टर" },
  icon: Tractor,
  category: "machine",
  resourceType: "tractor",
};

const FORM_TYPE_GRID: readonly FormTypeItem[] = [
  DEFAULT_FORM_TYPE_ITEM,
  {
    id: "rotavator",
    label: { en: "Rotavator", mr: "रोटाव्हेटर", hi: "रोटावेटर" },
    icon: Cog,
    category: "machine",
    resourceType: "rotavator",
  },
  {
    id: "sprayer",
    label: { en: "Sprayer", mr: "फवारणी", hi: "स्प्रेयर" },
    icon: Droplets,
    category: "machine",
    resourceType: "sprayer",
  },
  {
    id: "harvester",
    label: { en: "Harvester", mr: "हार्वेस्टर", hi: "हार्वेस्टर" },
    icon: Wheat,
    category: "machine",
    resourceType: "harvester",
  },
  {
    id: "thresher",
    label: { en: "Thresher", mr: "मळणी यंत्र", hi: "थ्रेशर" },
    icon: Wind,
    category: "machine",
    resourceType: "thresher",
  },
  {
    id: "transport",
    label: { en: "Transport", mr: "वाहतूक", hi: "ट्रांसपोर्ट" },
    icon: Truck,
    category: "resource",
    resourceType: "transport",
  },
  {
    id: "water_pump",
    label: { en: "Water Pump", mr: "पाण्याचा पंप", hi: "पानी का पंप" },
    icon: Waves,
    category: "machine",
    resourceType: "water_pump",
  },
  {
    id: "labour",
    label: { en: "Labour", mr: "मजुरी", hi: "मज़दूरी" },
    icon: Users,
    category: "resource",
    resourceType: "labour",
  },
  {
    id: "other",
    label: { en: "Other", mr: "इतर", hi: "अन्य" },
    icon: Wrench,
    category: "resource",
    resourceType: "other_resource",
  },
];

function resolvePickerItem(resourceType?: string): FormTypeItem {
  if (!resourceType) return DEFAULT_FORM_TYPE_ITEM;
  if (resourceType === "mandi_ride") {
    return FORM_TYPE_GRID.find((item) => item.id === "transport") ?? DEFAULT_FORM_TYPE_ITEM;
  }
  const exact = FORM_TYPE_GRID.find(
    (item) => item.resourceType === resourceType || item.id === resourceType,
  );
  if (exact) return exact;
  if (resourceType === "crates" || resourceType === "tarpaulin" || resourceType === "storage_bags") {
    return FORM_TYPE_GRID.find((item) => item.id === "transport") ?? DEFAULT_FORM_TYPE_ITEM;
  }
  if (
    resourceType === "other_resource" ||
    resourceType === "other_machine" ||
    resourceType === "implements" ||
    resourceType === "irrigation_pipes"
  ) {
    return FORM_TYPE_GRID.find((item) => item.id === "other") ?? DEFAULT_FORM_TYPE_ITEM;
  }
  return DEFAULT_FORM_TYPE_ITEM;
}

/** Browser Web Speech API dictation helper with graceful fallback. */
function useVoiceDictation(lang: Lang, onTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const toggleListening = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: { 0?: { 0?: { transcript?: string } } } }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: { 0?: { 0?: { transcript?: string } } } }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      toast.info(
        lang === "mr"
          ? "या ब्राउझरवर बोलून टाइप करणे उपलब्ध नाही — कृपया टाइप करा."
          : lang === "hi"
            ? "इस ब्राउज़र में बोलकर लिखना उपलब्ध नहीं है — कृपया टाइप करें।"
            : "Voice typing isn't supported on this browser — please type below.",
      );
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) onTranscript(transcript);
      };
      recognition.onerror = () => {
        setListening(false);
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      toast.info("Could not start microphone — please type below.");
    }
  };

  return { listening, toggleListening };
}

function ResourceTypeGrid({
  selectedId,
  onSelect,
  lang,
}: {
  selectedId: PickerItemId;
  onSelect: (item: FormTypeItem) => void;
  lang: Lang;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {FORM_TYPE_GRID.map((item) => {
        const Icon = item.icon;
        const active = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(item)}
            className={`press flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition-all ${
              active
                ? "border-emerald-500/60 bg-emerald-500/12 text-emerald-800 shadow-2xs dark:border-emerald-400/55 dark:bg-emerald-500/18 dark:text-emerald-200"
                : "border-slate-200/80 bg-slate-50/75 text-foreground hover:border-emerald-500/35 hover:bg-emerald-500/[0.04] dark:border-white/10 dark:bg-white/[0.04]"
            }`}
          >
            <Icon
              className={`size-4.5 shrink-0 ${
                active ? "text-emerald-600 dark:text-emerald-300" : "text-muted-foreground"
              }`}
            />
            <span className="w-full truncate font-sans text-[11px] font-semibold leading-tight">
              {item.label[lang]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function isRequestOlderThan14Days(request: Pick<LinkRequest, "needed_date" | "created_at" | "status">) {
  if (request.status === "completed" || request.status === "cancelled") {
    return false;
  }
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const neededMs = request.needed_date ? new Date(`${request.needed_date}T00:00:00`).getTime() : NaN;
  const createdMs = request.created_at ? new Date(request.created_at).getTime() : NaN;

  if (Number.isFinite(neededMs) && now - neededMs > FOURTEEN_DAYS_MS) return true;
  if (Number.isFinite(createdMs) && now - createdMs > FOURTEEN_DAYS_MS) return true;
  return false;
}

function formatShortDate(value: string) {
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function formatRequestDate(value: string) {
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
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
          : "/hr"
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

function whatsappInviteUrl(district: string | null, lang: Lang) {
  const area = district || (lang === "mr" ? "आपल्या भागात" : lang === "hi" ? "हमारे इलाके में" : "our area");
  const text =
    lang === "mr"
      ? `नमस्कार! ${area} मध्ये ट्रॅक्टर, रोटाव्हेटर, फवारणी पंप किंवा शेतीची यंत्रे भाड्याने देण्यासाठी किंवा बुक करण्यासाठी MarketMitra च्या Mitra Link वर जोडा.`
      : lang === "hi"
        ? `नमस्ते! ${area} में ट्रैक्टर, रोटावेटर, स्प्रेयर या खेती की मशीनें किराए पर देने या बुक करने के लिए MarketMitra के Mitra Link से जुड़ें।`
        : `Hi! Looking to rent or share a tractor, rotavator, sprayer, or farm transport in ${area}? Connect with nearby farmers on MarketMitra Mitra Link.`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function whatsappDirectUrl(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

/* ----------------------------- shared primitives -------------------------- */

const CARD_SURFACE =
  "rounded-3xl border border-slate-200/80 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_28px_rgba(0,0,0,0.3)] md:bg-white/85 md:backdrop-blur-xl dark:md:bg-card/85";

const inputClass =
  "h-11 w-full rounded-2xl border border-border bg-card px-3 font-sans text-sm font-semibold outline-none transition-colors focus:border-emerald-500";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="font-sans text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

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
          className={`press rounded-xl border px-3 py-2 font-sans text-xs font-semibold transition-colors ${
            value === option
              ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-200"
              : "border-border bg-card text-foreground hover:border-emerald-500/30"
          }`}
        >
          {labelFor ? labelFor(option) : typeLabel(option, lang)}
        </button>
      ))}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const { lang } = useLang();
  const normalized = status.toLowerCase();

  const tone =
    normalized === "active" ||
    normalized === "available" ||
    normalized === "accepted" ||
    normalized === "confirmed" ||
    normalized === "completed"
      ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
      : normalized === "paused" ||
          normalized === "unavailable" ||
          normalized === "needs_confirmation" ||
          normalized === "requested"
        ? "bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
        : normalized === "removed" ||
            normalized === "rejected" ||
            normalized === "cancelled" ||
            normalized === "expired"
          ? "bg-destructive/12 text-destructive"
          : "bg-muted text-muted-foreground";

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-sans text-[11px] font-semibold ${tone}`}
    >
      {statusLabel(normalized, lang)}
    </span>
  );
}

/** Portaled bottom sheet / modal rendered cleanly above the floating bottom nav (`z-[90]`). */
function ModalSheet({
  open,
  onClose,
  title,
  subtitle,
  paddedBody = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  paddedBody?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[2rem] border border-slate-200/80 bg-white shadow-2xl dark:border-white/10 dark:bg-card sm:rounded-[2rem] md:bg-white/95 md:backdrop-blur-xl dark:md:bg-card/95"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 border-b border-border/60 px-5 pb-3.5 pt-3 sm:px-6 sm:pt-5">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-extrabold tracking-tight text-foreground">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 font-sans text-xs text-muted-foreground">{subtitle}</p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="press grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {paddedBody ? (
          <div className="flex-1 overflow-y-auto px-5 py-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
            {children}
          </div>
        ) : (
          children
        )}
      </div>
    </div>,
    document.body,
  );
}

/* --------------------------------- page ---------------------------------- */

function LinkPage() {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { profile: sessionProfile } = useSession();
  const { location } = useLocationContext();

  const [activeTab, setActiveTab] = useState<"nearby" | "activity">("nearby");
  const [selectedChip, setSelectedChip] = useState<QuickCategoryId>("all");
  const [sheet, setSheet] = useState<
    | null
    | {
        mode: "need";
        category?: LinkCategory;
        resourceType?: string;
        targetListingId?: string;
        targetListingName?: string;
      }
    | { mode: "have"; category?: LinkCategory; resourceType?: string }
  >(null);
  const [openRequest, setOpenRequest] = useState<string | null>(null);
  const [manageListing, setManageListing] = useState<string | null>(null);

  const overviewCacheKey = user?.id ? `link-overview:${user.id}` : null;
  const cachedOverview = useMemo(
    () =>
      overviewCacheKey
        ? readSwrCache<LinkOverview>(overviewCacheKey, 30 * 60 * 1000)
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
    staleTime: 15 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchInterval: 15 * 1000,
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

  // Live Realtime updates when incoming requests arrive or match statuses change
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`link-matches-live-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "link_matches",
          filter: `provider_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["link-overview", user.id] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "link_matches",
          filter: `requester_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["link-overview", user.id] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  const data = overview.data;
  const savedPhone = sessionProfile.phone || data?.profile?.phone || null;
  const verified = Boolean(
    sessionProfile.phone_verified ||
      data?.profile?.phone_verified ||
      (savedPhone && validateIndianMobileNumber(savedPhone).valid),
  );

  const districtLabel =
    location?.district ||
    location?.city ||
    data?.profile?.district ||
    location?.state ||
    data?.profile?.state ||
    null;

  const filteredDiscoverListings = useMemo(() => {
    const items = data?.discoverListings ?? [];
    return items.filter((item) =>
      matchesQuickCategory(selectedChip, item.resource_type, [
        item.name,
        item.description,
      ]),
    );
  }, [data?.discoverListings, selectedChip]);

  const filteredClusters = useMemo(() => {
    const items = data?.clusters ?? [];
    return items.filter((cluster) =>
      matchesQuickCategory(selectedChip, cluster.resource_type, [cluster.district]),
    );
  }, [data?.clusters, selectedChip]);

  const myVisibleListings = useMemo(
    () => (data?.listings ?? []).filter((l) => l.status !== "removed"),
    [data?.listings],
  );

  const incomingRequests = useMemo(
    () =>
      (data?.matches ?? []).filter(
        (m) => m.role === "provider" && m.status === "requested",
      ),
    [data?.matches],
  );

  const otherMatches = useMemo(
    () =>
      (data?.matches ?? []).filter(
        (m) => !(m.role === "provider" && m.status === "requested"),
      ),
    [data?.matches],
  );

  const activeActivityCount = useMemo(() => {
    const activeRequests = (data?.requests ?? []).filter(
      (r) => r.status !== "completed" && r.status !== "cancelled",
    ).length;
    const activeMatches = (data?.matches ?? []).filter(
      (m) => m.status !== "completed" && m.status !== "rejected" && m.status !== "cancelled",
    ).length;
    return activeRequests + activeMatches;
  }, [data?.requests, data?.matches]);

  const nearbyCount = filteredDiscoverListings.length + filteredClusters.length;

  const openNeedForChip = (override?: {
    category?: LinkCategory;
    resourceType?: string;
    targetListingId?: string;
    targetListingName?: string;
  }) => {
    if (override) {
      setSheet({ mode: "need", ...override });
      return;
    }
    const chipConfig = QUICK_CATEGORIES.find((c) => c.id === selectedChip);
    setSheet({
      mode: "need",
      category: chipConfig?.defaultCategory ?? "machine",
      resourceType: chipConfig?.defaultResourceType ?? MACHINE_TYPES[0],
    });
  };

  const openHaveForChip = (override?: { category?: LinkCategory; resourceType?: string }) => {
    if (override) {
      setSheet({ mode: "have", ...override });
      return;
    }
    const chipConfig = QUICK_CATEGORIES.find((c) => c.id === selectedChip);
    setSheet({
      mode: "have",
      category: chipConfig?.defaultCategory ?? "machine",
      resourceType: chipConfig?.defaultResourceType ?? MACHINE_TYPES[0],
    });
  };

  const selectedChipLabel =
    QUICK_CATEGORIES.find((c) => c.id === selectedChip)?.label[lang] ?? "";

  return (
    <Screen>
      <div className="page-enter">
        {/* CRISP HEADER WITH DISTRICT PILL */}
        <TopBar
          title="Mitra Link"
          back="/home"
          action={
            districtLabel ? (
              <span className="inline-flex max-w-[148px] items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-sans text-[11px] font-semibold text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-200 sm:max-w-[210px]">
                <MapPin className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate">{districtLabel}</span>
              </span>
            ) : null
          }
        />

        <div className="mx-auto w-full max-w-4xl space-y-4 px-0 pb-28 pt-3 md:space-y-5 md:pb-12 md:pt-5">
          {/* TOP ACTION BAR — Side-by-Side I Need & I Have Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
            <button
              type="button"
              onClick={() => openNeedForChip()}
              className="press group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-emerald-500/30 bg-emerald-600 p-4 text-left text-white shadow-[0_10px_24px_rgba(5,150,105,0.22)] transition-all hover:bg-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-600 dark:shadow-[0_10px_26px_rgba(5,150,105,0.28)] sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/15 text-white">
                  <Search className="size-5" />
                </span>
                <Plus className="size-4 text-white/80 transition-transform group-hover:scale-110" />
              </div>

              <div className="mt-3.5">
                <p className="font-sans text-base font-extrabold leading-tight tracking-normal sm:text-lg">
                  {lk("iNeed", lang)}
                </p>
                <p className="mt-1 line-clamp-2 font-sans text-[11.5px] font-medium leading-snug text-white/85 sm:text-xs">
                  {lk("iNeedSub", lang)}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openHaveForChip()}
              className={`press group relative flex flex-col justify-between overflow-hidden p-4 text-left transition-all hover:border-emerald-500/40 sm:p-5 ${CARD_SURFACE}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
                  <Handshake className="size-5" />
                </span>
                <Plus className="size-4 text-muted-foreground transition-transform group-hover:scale-110 group-hover:text-emerald-600" />
              </div>

              <div className="mt-3.5">
                <p className="font-sans text-base font-extrabold leading-tight tracking-normal text-foreground sm:text-lg">
                  {lk("iHave", lang)}
                </p>
                <p className="mt-1 line-clamp-2 font-sans text-[11.5px] font-medium leading-snug text-muted-foreground sm:text-xs">
                  {lk("iHaveSub", lang)}
                </p>
              </div>
            </button>
          </div>

          {/* SEGMENTED 2-TAB SWITCHER — Nearby | My Activity */}
          <div
            className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/85 p-1 dark:border-white/10 dark:bg-white/[0.05]"
            role="tablist"
            aria-label="Mitra Link sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "nearby"}
              onClick={() => setActiveTab("nearby")}
              className={`press flex h-10 items-center justify-center gap-2 rounded-xl font-sans text-xs font-bold transition-all sm:text-sm ${
                activeTab === "nearby"
                  ? "bg-white text-foreground shadow-xs dark:bg-card dark:text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{lk("tabNearby", lang)}</span>
              {nearbyCount > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-500/12 px-1.5 py-0.5 font-sans text-[10px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
                  {nearbyCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "activity"}
              onClick={() => {
                setActiveTab("activity");
                void overview.refetch();
              }}
              className={`press flex h-10 items-center justify-center gap-2 rounded-xl font-sans text-xs font-bold transition-all sm:text-sm ${
                activeTab === "activity"
                  ? "bg-white text-foreground shadow-xs dark:bg-card dark:text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{lk("tabActivity", lang)}</span>
              {activeActivityCount > 0 && (
                <span
                  className={`inline-flex min-w-5 items-center justify-center gap-1 rounded-full px-1.5 py-0.5 font-sans text-[10px] font-bold text-white tabular-nums ${
                    incomingRequests.length > 0 ? "bg-amber-600" : "bg-emerald-600"
                  }`}
                >
                  {incomingRequests.length > 0 && (
                    <span className="size-1.5 animate-pulse rounded-full bg-white" />
                  )}
                  {activeActivityCount}
                </span>
              )}
            </button>
          </div>

          {/* QUICK CATEGORY CHIPS — Visible ONLY on Nearby Tab */}
          {activeTab === "nearby" && (
            <div
              className="no-scrollbar -mx-0.5 flex items-center gap-2 overflow-x-auto px-0.5 py-0.5"
              role="tablist"
              aria-label="Filter by category"
            >
              {QUICK_CATEGORIES.map((chip) => {
                const Icon = chip.icon;
                const active = selectedChip === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedChip(chip.id)}
                    className={`press inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 font-sans text-xs font-semibold transition-all ${
                      active
                        ? "border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-600"
                        : "border-slate-200/90 bg-white text-foreground hover:border-emerald-500/40 dark:border-white/10 dark:bg-card dark:hover:border-emerald-400/35"
                    }`}
                  >
                    <Icon
                      className={`size-3.5 shrink-0 ${
                        active ? "text-white" : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    />
                    <span>{chip.label[lang]}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* BODY CONTENT */}
          {overview.isPending ? (
            <LinkNetworkSkeleton />
          ) : overview.isError ? (
            <div
              role="alert"
              className="rounded-3xl border border-destructive/30 bg-destructive/5 p-5"
            >
              <p className="font-display text-sm font-bold text-destructive">
                {lk("loadErrorTitle", lang)}
              </p>
              <p className="mt-1 font-sans text-xs text-muted-foreground">
                {overview.error instanceof Error
                  ? overview.error.message
                  : lk("loadErrorBody", lang)}
              </p>
              <button
                type="button"
                onClick={() => void overview.refetch()}
                className="press mt-3 rounded-xl border border-border bg-card px-3.5 py-2 font-sans text-xs font-semibold"
              >
                {lk("tryAgain", lang)}
              </button>
            </div>
          ) : activeTab === "nearby" ? (
            <div className="space-y-4">
              {filteredDiscoverListings.length === 0 && filteredClusters.length === 0 ? (
                /* SMART EMPTY STATE */
                <div className={`${CARD_SURFACE} p-6 text-center sm:p-8`}>
                  <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
                    <Tractor className="size-6" />
                  </div>

                  <h2 className="mt-3.5 font-display text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                    {selectedChip === "all"
                      ? lk("emptyNearbyTitle", lang)
                      : lang === "mr"
                        ? `सध्या जवळ ${selectedChipLabel} उपलब्ध नाही`
                        : lang === "hi"
                          ? `अभी आसपास ${selectedChipLabel} उपलब्ध नहीं है`
                          : `No ${selectedChipLabel} nearby yet`}
                  </h2>

                  <p className="mx-auto mt-1.5 max-w-sm font-sans text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {lk("emptyNearbySub", lang)}
                  </p>

                  <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      onClick={() => openNeedForChip()}
                      className="press inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 font-sans text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 sm:text-sm"
                    >
                      <Plus className="size-4" />
                      <span>{lk("postRequestCta", lang)}</span>
                    </button>

                    <a
                      href={whatsappInviteUrl(districtLabel, lang)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-5 font-sans text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300 sm:text-sm"
                    >
                      <Share2 className="size-4" />
                      <span>{lk("shareWhatsappCta", lang)}</span>
                    </a>
                  </div>

                  {selectedChip !== "all" &&
                    ((data?.discoverListings.length ?? 0) > 0 ||
                      (data?.clusters.length ?? 0) > 0) && (
                      <button
                        type="button"
                        onClick={() => setSelectedChip("all")}
                        className="press mt-3 inline-flex items-center gap-1 font-sans text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {lk("showAll", lang)}
                      </button>
                    )}
                </div>
              ) : (
                <>
                  {/* AVAILABLE NEARBY MACHINES & RESOURCES */}
                  {filteredDiscoverListings.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="font-display text-sm font-bold text-foreground sm:text-base">
                          {lk("nearbyListingsTitle", lang)}
                        </h2>
                        <span className="font-sans text-xs font-medium text-muted-foreground tabular-nums">
                          {filteredDiscoverListings.length}
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {filteredDiscoverListings.map((listing) => (
                          <NearbyListingCard
                            key={listing.id}
                            listing={listing}
                            onRequestBook={() =>
                              openNeedForChip({
                                category: listing.category,
                                resourceType: listing.resource_type,
                                targetListingId: listing.id,
                                targetListingName: listing.name,
                              })
                            }
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* LIVE FARMER REQUESTS NEARBY */}
                  {filteredClusters.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="font-display text-sm font-bold text-foreground sm:text-base">
                          {lk("nearbyRequestsTitle", lang)}
                        </h2>
                        <span className="font-sans text-xs font-medium text-muted-foreground tabular-nums">
                          {filteredClusters.length}
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {filteredClusters.map((cluster) => (
                          <ClusterOpportunityCard
                            key={`${cluster.resource_type}-${cluster.window_date}-${cluster.district}`}
                            cluster={cluster}
                            onOfferMachine={() =>
                              openHaveForChip({
                                category: "machine",
                                resourceType: cluster.resource_type,
                              })
                            }
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          ) : (
            /* MY ACTIVITY TAB */
            <div className="space-y-5">
              {/* 1A. INCOMING REQUESTS FOR RESOURCE OWNER (Highlighted at very top) */}
              {incomingRequests.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="flex items-center gap-2 font-display text-sm font-bold text-foreground sm:text-base">
                      <BellRing className="size-4 text-amber-600 dark:text-amber-400" />
                      <span>
                        {lang === "mr"
                          ? "आलेल्या विनंत्या"
                          : lang === "hi"
                            ? "आए हुए अनुरोध"
                            : "Incoming Requests"}
                      </span>
                    </h2>
                    <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 font-sans text-xs font-bold text-amber-700 tabular-nums dark:bg-amber-500/20 dark:text-amber-300">
                      {incomingRequests.length}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {incomingRequests.map((match) => (
                      <MatchRow key={match.id} match={match} onChanged={refresh} />
                    ))}
                  </div>
                </section>
              )}

              {/* 1B. MATCHES (Accepted / Sent / Completed / Declined) */}
              {otherMatches.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="flex items-center gap-2 font-display text-sm font-bold text-foreground sm:text-base">
                      <Handshake className="size-4 text-emerald-600 dark:text-emerald-400" />
                      <span>{lk("matchesTitle", lang)}</span>
                    </h2>
                    <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2 py-0.5 font-sans text-xs font-semibold text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
                      {otherMatches.length}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {otherMatches.map((match) => (
                      <MatchRow key={match.id} match={match} onChanged={refresh} />
                    ))}
                  </div>
                </section>
              )}

              {/* 2. MY REQUESTS (With Mark Done, Delete, and >14d Older Request Renew/Remove) */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-sm font-bold text-foreground sm:text-base">
                    {lk("myRequests", lang)}
                  </h2>
                  <button
                    type="button"
                    onClick={() => openNeedForChip()}
                    className="press inline-flex items-center gap-1 font-sans text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <Plus className="size-3.5" />
                    <span>{lk("iNeed", lang)}</span>
                  </button>
                </div>

                {data?.requests.length ? (
                  <div className="space-y-2.5">
                    {data.requests.map((request) => (
                      <MyRequestCard
                        key={request.id}
                        request={request}
                        userId={user?.id ?? ""}
                        onOpenMatches={() => setOpenRequest(request.id)}
                        onChanged={refresh}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={`${CARD_SURFACE} flex items-center justify-between gap-3 p-4`}>
                    <p className="font-sans text-xs font-medium text-muted-foreground">
                      {lk("noRequestsYet", lang)}
                    </p>
                    <button
                      type="button"
                      onClick={() => openNeedForChip()}
                      className="press shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 font-sans text-xs font-semibold text-white"
                    >
                      {lk("postRequestCta", lang)}
                    </button>
                  </div>
                )}
              </section>

              {/* 3. MY SHARED RESOURCES */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-sm font-bold text-foreground sm:text-base">
                    {lk("mySharedResources", lang)}
                  </h2>
                  <button
                    type="button"
                    onClick={() => openHaveForChip()}
                    className="press inline-flex items-center gap-1 font-sans text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <Plus className="size-3.5" />
                    <span>{lk("iHave", lang)}</span>
                  </button>
                </div>

                {myVisibleListings.length > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {myVisibleListings.map((listing) => (
                      <MyResourceCard
                        key={listing.id}
                        listing={listing}
                        onManage={() => setManageListing(listing.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={`${CARD_SURFACE} flex items-center justify-between gap-3 p-4`}>
                    <p className="font-sans text-xs font-medium text-muted-foreground">
                      {lk("noResourcesYet", lang)}
                    </p>
                    <button
                      type="button"
                      onClick={() => openHaveForChip()}
                      className="press shrink-0 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                    >
                      {lk("iHave", lang)}
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* PORTALED SHEETS — Always above floating bottom nav (`z-[90]`) */}
        <ModalSheet
          open={sheet?.mode === "need"}
          onClose={() => setSheet(null)}
          title={lk("iNeed", lang)}
          subtitle={lk("needSubtitle", lang)}
          paddedBody={false}
        >
          {sheet?.mode === "need" && (
            <NeedForm
              initialCategory={sheet.category}
              initialResourceType={sheet.resourceType}
              targetListingId={sheet.targetListingId}
              targetListingName={sheet.targetListingName}
              onDone={(requestId, directBooked) => {
                setSheet(null);
                setActiveTab("activity");
                if (!directBooked) {
                  setOpenRequest(requestId);
                }
                refresh();
              }}
            />
          )}
        </ModalSheet>

        <ModalSheet
          open={sheet?.mode === "have"}
          onClose={() => setSheet(null)}
          title={lk("iHave", lang)}
          subtitle={lk("haveSubtitle", lang)}
          paddedBody={false}
        >
          {sheet?.mode === "have" && (
            <HaveForm
              verified={verified}
              initialCategory={sheet.category}
              initialResourceType={sheet.resourceType}
              onDone={() => {
                setSheet(null);
                setActiveTab("activity");
                refresh();
              }}
            />
          )}
        </ModalSheet>

        <ModalSheet
          open={Boolean(openRequest)}
          onClose={() => setOpenRequest(null)}
          title={lk("matchSuggestions", lang)}
        >
          {openRequest && (
            <MatchPanel requestId={openRequest} onChanged={refresh} />
          )}
        </ModalSheet>

        <ModalSheet
          open={Boolean(manageListing && data)}
          onClose={() => setManageListing(null)}
          title={lk("resourceManagement", lang)}
        >
          {manageListing && data && (
            <ListingManager
              listing={data.listings.find((l) => l.id === manageListing) ?? null}
              onClose={() => setManageListing(null)}
              onChanged={refresh}
            />
          )}
        </ModalSheet>
      </div>
    </Screen>
  );
}

/* -------------------------- nearby listing card --------------------------- */

function NearbyListingCard({
  listing,
  onRequestBook,
}: {
  listing: LinkOverview["discoverListings"][number];
  onRequestBook: () => void;
}) {
  const { lang } = useLang();
  const Icon = categoryIconFor(listing.resource_type, listing.category);
  const rateText = priceLine(listing.pricing_model, listing.price, lang);
  const areaText = listing.service_area || listing.district || lk("locationNotSet", lang);
  const availText = `${formatShortDate(listing.available_from)} – ${formatShortDate(listing.available_to)}`;

  const waShareMessage =
    lang === "mr"
      ? `MarketMitra Mitra Link वर ${listing.name} (${typeLabel(listing.resource_type, lang)}) उपलब्ध आहे · दर: ${rateText} · भाग: ${areaText} · उपलब्धता: ${availText}`
      : lang === "hi"
        ? `MarketMitra Mitra Link पर ${listing.name} (${typeLabel(listing.resource_type, lang)}) उपलब्ध है · दर: ${rateText} · क्षेत्र: ${areaText} · उपलब्धता: ${availText}`
        : `Available on MarketMitra Mitra Link: ${listing.name} (${typeLabel(listing.resource_type, lang)}) · Rate: ${rateText} · Area: ${areaText} · Dates: ${availText}`;

  return (
    <article className={`${CARD_SURFACE} flex flex-col justify-between overflow-hidden p-4`}>
      <div>
        {listing.photoUrls[0] && (
          <img
            src={listing.photoUrls[0]}
            alt={listing.name}
            loading="lazy"
            className="mb-3 h-36 w-full rounded-2xl object-cover"
          />
        )}

        {/* Header: Icon + Title + Verified */}
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
            <Icon className="size-5" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 break-words font-display text-sm font-extrabold leading-snug text-foreground">
                {listing.name}
              </h3>

              {listing.providerVerified && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-sans text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <BadgeCheck className="size-3" />
                  {lk("verified", lang)}
                </span>
              )}
            </div>

            <p className="mt-0.5 truncate font-sans text-xs text-muted-foreground">
              {typeLabel(listing.resource_type, lang)}
              {listing.providerName ? ` · ${listing.providerName}` : ""}
            </p>
          </div>
        </div>

        {/* Rate + Meta */}
        <div className="mt-3.5 flex items-baseline justify-between gap-2 border-t border-border/60 pt-3">
          <p className="font-display text-base font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
            {rateText}
            {listing.negotiable && listing.pricing_model !== "negotiable" && (
              <span className="ml-1.5 font-sans text-[11px] font-medium text-muted-foreground">
                · {lk("negotiable", lang)}
              </span>
            )}
          </p>

          <StatusPill status={listing.status} />
        </div>

        <div className="mt-2 space-y-1 font-sans text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5">
            <MapPin className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">{areaText}</span>
          </p>
          <p className="flex items-center gap-1.5 tabular-nums">
            <CalendarDays className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{availText}</span>
          </p>
        </div>

        {(() => {
          const cleanDesc = unpackSmartText(listing.description).visibleText;
          return cleanDesc ? (
            <p className="mt-2 line-clamp-2 font-sans text-xs leading-relaxed text-muted-foreground">
              {cleanDesc}
            </p>
          ) : null;
        })()}
      </div>

      {/* 1-Tap Call/Book + WhatsApp Actions */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onRequestBook}
          className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-sans text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
        >
          <Phone className="size-3.5" />
          <span>{lk("call", lang)} / {lk("bookNow", lang)}</span>
        </button>

        <a
          href={`https://wa.me/?text=${encodeURIComponent(waShareMessage)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 font-sans text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300"
        >
          <MessageCircle className="size-3.5" />
          <span>{lk("whatsapp", lang)}</span>
        </a>
      </div>
    </article>
  );
}

/* ------------------------- cluster opportunity card ----------------------- */

function ClusterOpportunityCard({
  cluster,
  onOfferMachine,
}: {
  cluster: LinkOverview["clusters"][number];
  onOfferMachine: () => void;
}) {
  const { lang } = useLang();
  const Icon = categoryIconFor(cluster.resource_type, "machine");
  const dateLabel = formatShortDate(cluster.window_date);

  return (
    <article className={`${CARD_SURFACE} p-4`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
          <Icon className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate font-display text-sm font-extrabold text-foreground">
              {typeLabel(cluster.resource_type, lang)}
            </h3>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-sans text-[11px] font-semibold text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
              <Users className="size-3" />
              {cluster.farmer_count}
            </span>
          </div>

          <p className="mt-1 flex items-center gap-1.5 font-sans text-xs text-muted-foreground">
            <CalendarDays className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              {dateLabel}
              {cluster.district ? ` · ${cluster.district}` : ""}
            </span>
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onOfferMachine}
        className="press mt-3.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 font-sans text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300"
      >
        <Handshake className="size-3.5" />
        <span>{lk("iHave", lang)}</span>
      </button>
    </article>
  );
}

/* ----------------------------- my request card ---------------------------- */

function MyRequestCard({
  request,
  userId,
  onOpenMatches,
  onChanged,
}: {
  request: LinkRequest;
  userId: string;
  onOpenMatches: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const Icon = categoryIconFor(request.resource_type, request.category);
  const parsedNote = unpackSmartText(request.note);
  const displayTitle = parsedNote.title ?? typeLabel(request.resource_type, lang);
  const older = isRequestOlderThan14Days(request);
  const isFinished = request.status === "completed" || request.status === "cancelled";

  const markDone = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("link_requests")
        .update({ status: "completed" } as never)
        .eq("id", request.id)
        .eq("requester_id", userId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(lk("toastReqDone", lang));
      onChanged();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const renew = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("link_requests")
        .update({
          needed_date: todayIsoDate(),
          status: "searching",
        } as never)
        .eq("id", request.id)
        .eq("requester_id", userId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(lk("toastReqRenewed", lang));
      onChanged();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("link_requests")
        .delete()
        .eq("id", request.id)
        .eq("requester_id", userId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(lk("toastReqDeleted", lang));
      onChanged();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const busy = markDone.isPending || renew.isPending || remove.isPending;

  return (
    <article className={`${CARD_SURFACE} p-4`}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onOpenMatches}
          className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400"
          aria-label={lk("viewMatches", lang)}
        >
          <Icon className="size-5" />
        </button>

        <button
          type="button"
          onClick={onOpenMatches}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-display text-sm font-extrabold text-foreground">
              {displayTitle}
            </span>

            {older && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 font-sans text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Clock3 className="size-2.5" />
                {lk("olderRequest", lang)}
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate font-sans text-xs text-muted-foreground tabular-nums">
            {formatRequestDate(request.needed_date)}
            {request.district ? ` · ${request.district}` : ""}
            {parsedNote.visibleText ? ` · ${parsedNote.visibleText}` : ""}
          </p>
        </button>

        <StatusPill status={request.status} />
      </div>

      {/* Quick Action Strip */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        {!isFinished && (
          <button
            type="button"
            onClick={onOpenMatches}
            className="press inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <Search className="size-3.5" />
            <span>{lk("viewMatches", lang)}</span>
          </button>
        )}

        {older && (
          <button
            type="button"
            disabled={busy}
            onClick={() => renew.mutate()}
            className="press inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-sans text-xs font-semibold text-white disabled:opacity-55"
          >
            {renew.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RotateCcw className="size-3.5" />
            )}
            <span>{lk("renew", lang)}</span>
          </button>
        )}

        {!isFinished && (
          <button
            type="button"
            disabled={busy}
            onClick={() => markDone.mutate()}
            className="press inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 disabled:opacity-55"
          >
            {markDone.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>{lk("markDone", lang)}</span>
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => remove.mutate()}
          className="press ml-auto inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 font-sans text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-55"
        >
          {remove.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Trash2 className="size-3.5" />
          )}
          <span>{older ? lk("remove", lang) : lk("delete", lang)}</span>
        </button>
      </div>
    </article>
  );
}

/* ----------------------------- my resource card --------------------------- */

function MyResourceCard({
  listing,
  onManage,
}: {
  listing: LinkOverview["listings"][number];
  onManage: () => void;
}) {
  const { lang } = useLang();
  const Icon = categoryIconFor(listing.resource_type, listing.category);
  const availText = `${formatShortDate(listing.available_from)} – ${formatShortDate(listing.available_to)}`;

  return (
    <article className={`${CARD_SURFACE} flex flex-col justify-between overflow-hidden p-4`}>
      <div>
        {listing.photoUrls[0] && (
          <img
            src={listing.photoUrls[0]}
            alt={listing.name}
            loading="lazy"
            className="mb-3 h-32 w-full rounded-2xl object-cover"
          />
        )}

        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
            <Icon className="size-5" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 break-words font-display text-sm font-extrabold leading-snug text-foreground">
                {listing.name}
              </h3>
              <StatusPill status={listing.status} />
            </div>

            <p className="mt-0.5 font-sans text-xs text-muted-foreground">
              {typeLabel(listing.resource_type, lang)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
          <p className="font-display text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
            {priceLine(listing.pricing_model, listing.price, lang)}
          </p>
          <span className="font-sans text-[11px] font-medium text-muted-foreground tabular-nums">
            {availText}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onManage}
        className="press mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35"
      >
        <SlidersHorizontal className="size-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{lk("manage", lang)}</span>
      </button>
    </article>
  );
}

/* --------------------------- listing management -------------------------- */

function ListingManager({
  listing,
  onClose,
  onChanged,
}: {
  listing: LinkOverview["listings"][number] | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const [newDate, setNewDate] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const pause = useMutation({
    mutationFn: () =>
      pauseLinkListing({ data: { listingId: listing?.id ?? "" } }),
    onSuccess: () => {
      toast.success(lk("toastPaused", lang));
      onChanged();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resume = useMutation({
    mutationFn: () =>
      resumeLinkListing({ data: { listingId: listing?.id ?? "" } }),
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
        data: { listingId: listing?.id ?? "", availableTo: newDate },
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
      removeLinkListing({ data: { listingId: listing?.id ?? "" } }),
    onSuccess: () => {
      toast.success(lk("toastRemoved", lang));
      onChanged();
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!listing) return null;

  const isBusy =
    pause.isPending || resume.isPending || extend.isPending || remove.isPending;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-muted/35 p-3.5">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-extrabold text-foreground">
            {listing.name}
          </p>
          <p className="mt-0.5 font-sans text-xs text-muted-foreground">
            {typeLabel(listing.resource_type, lang)} ·{" "}
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {priceLine(listing.pricing_model, listing.price, lang)}
            </span>
          </p>
          <p className="mt-1 font-sans text-[11px] text-muted-foreground tabular-nums">
            {formatShortDate(listing.available_from)} – {formatShortDate(listing.available_to)}
          </p>
        </div>

        <StatusPill status={listing.status} />
      </div>

      {listing.status === "available" && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => pause.mutate()}
          className="press flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left disabled:opacity-60"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-foreground">
            <Pause className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block font-sans text-xs font-bold text-foreground">
              {lk("pauseListing", lang)}
            </span>
            <span className="block font-sans text-[11px] text-muted-foreground">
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
          className="press flex w-full items-center gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-3.5 text-left disabled:opacity-60"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Play className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block font-sans text-xs font-bold text-foreground">
              {lk("resumeListing", lang)}
            </span>
            <span className="block font-sans text-[11px] text-muted-foreground">
              {lk("resumeHint", lang)}
            </span>
          </span>
        </button>
      )}

      <div className="rounded-2xl border border-border bg-card p-3.5">
        <div className="flex items-center gap-2.5">
          <Clock3 className="size-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <p className="font-sans text-xs font-bold text-foreground">
              {lk("extendAvailability", lang)}
            </p>
            <p className="font-sans text-[11px] text-muted-foreground">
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
            className="press rounded-2xl bg-emerald-600 px-4 font-sans text-xs font-semibold text-white disabled:opacity-50"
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
          className="press flex w-full items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-3.5 text-left disabled:opacity-60"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <Trash2 className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block font-sans text-xs font-bold text-destructive">
              {lk("removeListing", lang)}
            </span>
            <span className="block font-sans text-[11px] text-muted-foreground">
              {lk("removeHint", lang)}
            </span>
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="font-sans text-xs font-bold text-destructive">
            {lk("removeConfirmTitle", lang)}
          </p>
          <p className="mt-1 font-sans text-xs text-muted-foreground">
            {lk("removeConfirmBody", lang)}
          </p>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmRemove(false)}
              className="press flex-1 rounded-xl border border-border bg-background py-2.5 font-sans text-xs font-semibold"
            >
              {lk("keepListing", lang)}
            </button>
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
              className="press flex-1 rounded-xl bg-destructive py-2.5 font-sans text-xs font-semibold text-destructive-foreground disabled:opacity-60"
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

      {isBusy && (
        <p className="flex items-center justify-center gap-2 font-sans text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {lk("updatingResource", lang)}
        </p>
      )}
    </div>
  );
}

/* -------------------------------- I NEED --------------------------------- */

type DatePreset = "today" | "tomorrow" | "this_week" | "pick";

const DATE_PRESETS: readonly {
  id: DatePreset;
  label: Record<Lang, string>;
}[] = [
  { id: "today", label: { en: "Today", mr: "आज", hi: "आज" } },
  { id: "tomorrow", label: { en: "Tomorrow", mr: "उद्या", hi: "कल" } },
  { id: "this_week", label: { en: "This Week", mr: "या आठवड्यात", hi: "इस हफ़्ते" } },
  { id: "pick", label: { en: "Pick Date", mr: "तारीख निवडा", hi: "तारीख चुनें" } },
];

function NeedForm({
  initialResourceType,
  targetListingId,
  targetListingName,
  onDone,
}: {
  initialCategory?: LinkCategory | undefined;
  initialResourceType?: string | undefined;
  targetListingId?: string | undefined;
  targetListingName?: string | undefined;
  onDone: (requestId: string, directBooked?: boolean) => void;
}) {
  const { lang } = useLang();
  const { location } = useLocationContext();

  const initialItem = resolvePickerItem(initialResourceType);
  const [selectedItem, setSelectedItem] = useState(initialItem);
  const [customText, setCustomText] = useState("");
  const [mandiRideMode, setMandiRideMode] = useState(initialResourceType === "mandi_ride");
  const [targetMandi, setTargetMandi] = useState("");
  const [mandiQuintals, setMandiQuintals] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [neededDate, setNeededDate] = useState(todayIsoDate());
  const [showOptional, setShowOptional] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [budgetMode, setBudgetMode] = useState<BudgetMode>("none");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");

  const { listening, toggleListening } = useVoiceDictation(lang, (spoken) => {
    setCustomText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
  });

  const isOther = selectedItem.id === "other";
  const isTransport = selectedItem.id === "transport";
  const isMandiRide = isTransport && mandiRideMode;

  const selectDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === "today") setNeededDate(todayIsoDate());
    else if (preset === "tomorrow") setNeededDate(addDaysIsoDate(1));
    else if (preset === "this_week") setNeededDate(addDaysIsoDate(3));
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const effectiveResourceType = isMandiRide ? "mandi_ride" : selectedItem.resourceType;
      const effectiveQty = isMandiRide && mandiQuintals ? Number(mandiQuintals) : quantity ? Number(quantity) : null;
      const mandiSummary = isMandiRide
        ? [
            targetMandi.trim() ? `To ${targetMandi.trim()}` : null,
            mandiQuintals ? `${mandiQuintals} quintal` : null,
            note.trim() || null,
          ]
            .filter(Boolean)
            .join(" · ")
        : note.trim();

      const created = await createLinkRequest({
        data: {
          category: selectedItem.category,
          resource_type: effectiveResourceType,
          needed_date: neededDate,
          time_from: null,
          time_to: null,
          quantity: effectiveQty,
          note: mandiSummary || null,
          custom_text: isOther ? customText.trim() || null : null,
          state: location?.state ?? null,
          district: location?.district ?? null,
          latitude: location?.latitude ?? null,
          longitude: location?.longitude ?? null,
          budget_mode: budgetMode,
          budget_min: budgetMode === "range" && budgetMin ? Number(budgetMin) : null,
          budget_max:
            (budgetMode === "range" || budgetMode === "max") && budgetMax
              ? Number(budgetMax)
              : null,
          budget_unit: isMandiRide ? "quintal" : null,
        },
      });

      if (targetListingId) {
        await createMatchRequest({
          data: {
            requestId: created.id,
            listingId: targetListingId,
          },
        });
        return { id: created.id, directBooked: true };
      }

      return { id: created.id, directBooked: false };
    },
    onSuccess: (result) => {
      toast.success(
        result.directBooked ? lk("toastMatchSent", lang) : lk("toastRequestCreated", lang),
      );
      onDone(result.id, result.directBooked);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const locationSummary = location
    ? [location.city, location.district, location.state]
        .filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx)
        .slice(0, 2)
        .join(", ")
    : lk("setLocationFirst", lang);

  const canSubmit =
    Boolean(neededDate) &&
    (!isOther || customText.trim().length >= 2) &&
    !mutation.isPending;

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
        {targetListingName && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
            <Handshake className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="min-w-0 truncate font-sans text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              {lang === "mr"
                ? `थेट विनंती: ${targetListingName}`
                : lang === "hi"
                  ? `सीधा अनुरोध: ${targetListingName}`
                  : `Requesting: ${targetListingName}`}
            </p>
          </div>
        )}
        {/* 1. WHAT DO YOU NEED? — Clean 3-Column Icon Grid */}
        <div>
          <p className="mb-2 font-sans text-xs font-semibold text-foreground">
            {lang === "mr"
              ? "तुम्हाला काय हवे आहे?"
              : lang === "hi"
                ? "आपको क्या चाहिए?"
                : "What do you need?"}
          </p>
          <ResourceTypeGrid
            selectedId={selectedItem.id}
            onSelect={(item) => {
              setSelectedItem(item);
              if (item.id !== "transport") setMandiRideMode(false);
            }}
            lang={lang}
          />

          {/* OTHER FREE-TEXT + MIC INPUT */}
          {isOther && (
            <div className="mt-2.5">
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/45 bg-card pl-3.5 pr-1.5 shadow-2xs focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/15">
                <input
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  maxLength={240}
                  autoFocus
                  placeholder={
                    lang === "mr"
                      ? "काय हवे ते लिहा किंवा बोला (उदा. 5 कांदा मजूर, ठिबक पाईप, मंडी टेम्पो)"
                      : lang === "hi"
                        ? "क्या चाहिए लिखें या बोलें (जैसे: 5 प्याज मजदूर, ड्रिप पाइप, मंडी टेम्पो)"
                        : "Type what you need (e.g., 5 onion labour, drip pipes, mandi tempo)"
                  }
                  aria-label="Describe what you need"
                  className="h-11 w-full bg-transparent font-sans text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
                />
                <button
                  type="button"
                  onClick={toggleListening}
                  aria-label={listening ? "Stop voice input" : "Speak what you need"}
                  title={listening ? "Stop listening" : "Speak"}
                  className={`press grid size-8.5 shrink-0 place-items-center rounded-xl transition-colors ${
                    listening
                      ? "animate-pulse bg-destructive text-white"
                      : "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  }`}
                >
                  {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                </button>
              </div>
            </div>
          )}

          {/* SHARE MANDI RIDE QUICK OPTION INSIDE TRANSPORT */}
          {isTransport && (
            <div className="mt-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-sans text-xs font-bold text-foreground">
                    {lang === "mr"
                      ? "मंडी शेअर वाहतूक (खर्च वाटून घ्या)"
                      : lang === "hi"
                        ? "मंडी राइड शेयर करें (किराया बाँटें)"
                        : "Share Mandi Ride (split transport cost)"}
                  </p>
                  <p className="font-sans text-[11px] text-muted-foreground">
                    {lang === "mr"
                      ? "APMC ला जाणाऱ्या गाडीत क्विंटल जागा शेअर करा"
                      : lang === "hi"
                        ? "मंडी जाने वाले वाहन में क्विंटल जगह शेयर करें"
                        : "Share spare quintal space to an APMC mandi"}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={mandiRideMode}
                  onClick={() => setMandiRideMode((v) => !v)}
                  className={`press relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    mandiRideMode ? "bg-emerald-600" : "bg-slate-300 dark:bg-white/20"
                  }`}
                >
                  <span
                    className={`inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform ${
                      mandiRideMode ? "translate-x-5.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {mandiRideMode && (
                <div className="mt-2.5 grid grid-cols-[1fr_108px] gap-2">
                  <input
                    value={targetMandi}
                    onChange={(e) => setTargetMandi(e.target.value)}
                    placeholder={
                      lang === "mr"
                        ? "कोणती मंडी? (उदा. राहाता APMC)"
                        : lang === "hi"
                          ? "कौन सी मंडी? (जैसे: राहाता APMC)"
                          : "Target APMC (e.g. Rahata)"
                    }
                    className="h-10 rounded-xl border border-border bg-background px-3 font-sans text-xs font-semibold outline-none focus:border-emerald-500"
                  />
                  <input
                    inputMode="numeric"
                    value={mandiQuintals}
                    onChange={(e) => setMandiQuintals(e.target.value.replace(/\D/g, ""))}
                    placeholder="Quintals"
                    className="h-10 rounded-xl border border-border bg-background px-3 font-sans text-xs font-semibold tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. WHEN DO YOU NEED IT? — 1-Tap Quick Date Pills */}
        <div>
          <p className="mb-2 font-sans text-xs font-semibold text-foreground">
            {lang === "mr"
              ? "कधी हवे आहे?"
              : lang === "hi"
                ? "कब चाहिए?"
                : "When do you need it?"}
          </p>

          <div className="grid grid-cols-4 gap-1.5">
            {DATE_PRESETS.map((preset) => {
              const active = datePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectDatePreset(preset.id)}
                  className={`press flex h-10 items-center justify-center rounded-xl border px-1.5 font-sans text-[11px] font-semibold transition-all ${
                    active
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                      : "border-slate-200/80 bg-slate-50/75 text-foreground hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.04]"
                  }`}
                >
                  <span className="truncate">{preset.label[lang]}</span>
                </button>
              );
            })}
          </div>

          {datePreset === "pick" && (
            <input
              type="date"
              value={neededDate}
              min={todayIsoDate()}
              onChange={(e) => setNeededDate(e.target.value)}
              aria-label={lk("requiredDate", lang)}
              className={`${inputClass} mt-2.5`}
            />
          )}
        </div>

        {/* 3. LOCATION — Single Compact Auto-Filled Row */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          <span className="flex min-w-0 items-center gap-2 font-sans text-xs font-semibold text-foreground">
            <MapPin className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">{locationSummary}</span>
          </span>
          <span className="shrink-0 font-sans text-[11px] font-medium text-muted-foreground">
            {lk("approxLocation", lang)}
          </span>
        </div>

        {/* 4. COLLAPSIBLE OPTIONAL SECTION — Quantity, Budget, Note */}
        <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20">
          <button
            type="button"
            onClick={() => setShowOptional((v) => !v)}
            aria-expanded={showOptional}
            className="press flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <span>
              {lang === "mr"
                ? "+ बजेट किंवा टीप जोडा (ऐच्छिक)"
                : lang === "hi"
                  ? "+ बजट या नोट जोड़ें (वैकल्पिक)"
                  : "+ Add budget or note (optional)"}
            </span>
            <ChevronDown
              className={`size-4 shrink-0 transition-transform duration-200 ${
                showOptional ? "rotate-180" : ""
              }`}
            />
          </button>

          {showOptional && (
            <div className="space-y-3.5 border-t border-border/60 px-3.5 pb-3.5 pt-3">
              <Field label={lk("budget", lang)}>
                <Chips
                  options={["none", "max", "range", "negotiable"] as const}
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

              {(budgetMode === "max" || budgetMode === "range") && (
                <div className="grid grid-cols-2 gap-2.5">
                  {budgetMode === "range" && (
                    <Field label={lk("minRs", lang)}>
                      <input
                        inputMode="numeric"
                        value={budgetMin}
                        onChange={(e) => setBudgetMin(e.target.value.replace(/\D/g, ""))}
                        placeholder="500"
                        className={inputClass}
                      />
                    </Field>
                  )}
                  <Field label={lk("maxRs", lang)}>
                    <input
                      inputMode="numeric"
                      value={budgetMax}
                      onChange={(e) => setBudgetMax(e.target.value.replace(/\D/g, ""))}
                      placeholder="1500"
                      className={inputClass}
                    />
                  </Field>
                </div>
              )}

              {!isMandiRide && (
                <Field label={lk("qtyOpt", lang)}>
                  <input
                    inputMode="numeric"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 2 acres or 1 unit"
                    className={inputClass}
                  />
                </Field>
              )}

              <Field label={lk("noteOpt", lang)}>
                <textarea
                  value={note}
                  maxLength={400}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Any timing or crop details…"
                  className="min-h-16 w-full rounded-2xl border border-border bg-card p-3 font-sans text-sm font-medium outline-none focus:border-emerald-500"
                />
              </Field>
            </div>
          )}
        </div>
      </div>

      {/* STICKY FOOTER */}
      <div className="shrink-0 border-t border-border/60 bg-white/95 px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:bg-card/95 sm:px-6 sm:pb-4">
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={!canSubmit}
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-sans text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-55"
        >
          {mutation.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          <span>
            {targetListingId ? lk("requestMatch", lang) : lk("createRequest", lang)}
          </span>
        </button>
      </div>
    </>
  );
}

/* -------------------------------- I HAVE --------------------------------- */

type QuickRateUnit = "per_hour" | "per_acre" | "per_day" | "negotiable";

type RateUnitOption = {
  id: QuickRateUnit;
  label: Record<Lang, string>;
  suffix: Record<Lang, string>;
};

const DEFAULT_RATE_UNIT: RateUnitOption = {
  id: "per_hour",
  label: { en: "Per Hour", mr: "प्रति तास", hi: "प्रति घंटा" },
  suffix: { en: "/ hr", mr: "/ तास", hi: "/ घंटा" },
};

const RATE_UNIT_OPTIONS: readonly RateUnitOption[] = [
  DEFAULT_RATE_UNIT,
  { id: "per_acre", label: { en: "Per Acre", mr: "प्रति एकर", hi: "प्रति एकड़" }, suffix: { en: "/ acre", mr: "/ एकर", hi: "/ एकड़" } },
  { id: "per_day", label: { en: "Per Day", mr: "प्रति दिवस", hi: "प्रति दिन" }, suffix: { en: "/ day", mr: "/ दिवस", hi: "/ दिन" } },
  { id: "negotiable", label: { en: "Negotiable", mr: "बोलणी करून", hi: "बातचीत से" }, suffix: { en: "", mr: "", hi: "" } },
];

function HaveForm({
  verified,
  initialResourceType,
  onDone,
}: {
  verified: boolean;
  initialCategory?: LinkCategory | undefined;
  initialResourceType?: string | undefined;
  onDone: () => void;
}) {
  const { lang } = useLang();
  const { user } = useAuth();
  const { location } = useLocationContext();

  const initialItem = resolvePickerItem(initialResourceType);
  const defaultArea = location?.city || location?.district || "";

  const [selectedItem, setSelectedItem] = useState(initialItem);
  const [customText, setCustomText] = useState("");
  const [mandiRideMode, setMandiRideMode] = useState(initialResourceType === "mandi_ride");
  const [targetMandi, setTargetMandi] = useState("");
  const [spareQuintals, setSpareQuintals] = useState("");
  const [name, setName] = useState("");
  const [pricingModel, setPricingModel] = useState<QuickRateUnit>("per_hour");
  const [price, setPrice] = useState("");
  const [serviceArea, setServiceArea] = useState(defaultArea);
  const [showOptional, setShowOptional] = useState(false);

  // Sensible defaults for collapsed optional fields
  const [availableFrom, setAvailableFrom] = useState(todayIsoDate());
  const [availableTo, setAvailableTo] = useState(addDaysIsoDate(30));
  const [condition, setCondition] = useState("");
  const [description, setDescription] = useState("");
  const [terms, setTerms] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [photos, setPhotos] = useState<{ path: string; preview: string }[]>([]);
  const [uploading, setUploading] = useState(false);

  const { listening, toggleListening } = useVoiceDictation(lang, (spoken) => {
    setCustomText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
  });

  const isOther = selectedItem.id === "other";
  const isTransport = selectedItem.id === "transport";
  const isMandiRide = isTransport && mandiRideMode;
  const isNegotiable = pricingModel === "negotiable";
  const activeRateUnit =
    RATE_UNIT_OPTIONS.find((opt) => opt.id === pricingModel) ?? DEFAULT_RATE_UNIT;

  const upload = async (files: FileList | null) => {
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
        const { error } = await supabase.storage
          .from("link-photos")
          .upload(path, file, { contentType: file.type });
        if (error) throw new Error(error.message);

        setPhotos((prev) => [
          ...prev,
          { path, preview: URL.createObjectURL(file) },
        ]);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Photo upload failed");
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async (path: string) => {
    const { error } = await supabase.storage.from("link-photos").remove([path]);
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
    mutationFn: () => {
      const effectiveResourceType = isMandiRide ? "mandi_ride" : selectedItem.resourceType;
      const effectiveName = isOther
        ? (name.trim() || customText.trim()).slice(0, 90)
        : isMandiRide && !name.trim() && targetMandi.trim()
          ? `Mandi Ride to ${targetMandi.trim()}`.slice(0, 90)
          : name.trim();
      const effectiveDesc = isMandiRide
        ? [
            targetMandi.trim() ? `Mandi: ${targetMandi.trim()}` : null,
            spareQuintals ? `Spare space: ${spareQuintals} quintals` : null,
            description.trim() || null,
          ]
            .filter(Boolean)
            .join(" · ")
        : description.trim();

      return createLinkListing({
        data: {
          category: selectedItem.category,
          resource_type: effectiveResourceType,
          name: effectiveName,
          description: effectiveDesc || null,
          custom_text: isOther ? customText.trim() || null : null,
          condition: condition.trim() || null,
          pricing_model: pricingModel,
          price: isNegotiable ? null : price ? Number(price) : null,
          negotiable: isNegotiable,
          quantity: isMandiRide && spareQuintals ? Number(spareQuintals) : quantity ? Number(quantity) : null,
          unit: isMandiRide && spareQuintals ? "quintals" : unit.trim() || null,
          service_area: serviceArea.trim() || null,
          state: location?.state ?? null,
          district: location?.district ?? null,
          latitude: location?.latitude ?? null,
          longitude: location?.longitude ?? null,
          available_from: availableFrom || todayIsoDate(),
          available_to: availableTo || addDaysIsoDate(30),
          photos: photos.map((photo) => photo.path),
          terms: terms.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success(lk("toastResourceLive", lang));
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resolvedTitleLen = isOther
    ? (name.trim() || customText.trim()).length
    : isMandiRide && targetMandi.trim()
      ? Math.max(name.trim().length, targetMandi.trim().length)
      : name.trim().length;

  const canSubmit =
    verified &&
    resolvedTitleLen >= 2 &&
    Boolean(availableFrom) &&
    Boolean(availableTo) &&
    (isNegotiable || Boolean(price)) &&
    !uploading &&
    !mutation.isPending;

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
        {/* COMPACT VERIFY BANNER */}
        {!verified && (
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5">
            <p className="font-sans text-[11.5px] font-medium leading-snug text-amber-800 dark:text-amber-200">
              {lk("verifyPhoneWarn", lang)}
            </p>
            <Link
              to="/profile"
              className="press shrink-0 rounded-xl bg-amber-600 px-2.5 py-1.5 font-sans text-[11px] font-semibold text-white"
            >
              {lk("verifyPhoneLink", lang)}
            </Link>
          </div>
        )}

        {/* 1. WHAT ARE YOU SHARING? — Clean 3-Column Icon Grid */}
        <div>
          <p className="mb-2 font-sans text-xs font-semibold text-foreground">
            {lang === "mr"
              ? "तुम्ही काय शेअर करत आहात?"
              : lang === "hi"
                ? "आप क्या साझा कर रहे हैं?"
                : "What are you sharing?"}
          </p>
          <ResourceTypeGrid
            selectedId={selectedItem.id}
            onSelect={(item) => {
              setSelectedItem(item);
              if (item.id !== "transport") setMandiRideMode(false);
            }}
            lang={lang}
          />

          {/* OTHER FREE-TEXT + MIC INPUT */}
          {isOther && (
            <div className="mt-2.5">
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/45 bg-card pl-3.5 pr-1.5 shadow-2xs focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/15">
                <input
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  maxLength={240}
                  autoFocus
                  placeholder={
                    lang === "mr"
                      ? "काय शेअर करताय ते लिहा किंवा बोला (उदा. 5 कांदा मजूर, ठिबक पाईप, मंडी टेम्पो)"
                      : lang === "hi"
                        ? "क्या साझा कर रहे हैं लिखें या बोलें (जैसे: 5 प्याज मजदूर, ड्रिप पाइप, मंडी टेम्पो)"
                        : "Type what you need (e.g., 5 onion labour, drip pipes, mandi tempo)"
                  }
                  aria-label="Describe what you are sharing"
                  className="h-11 w-full bg-transparent font-sans text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
                />
                <button
                  type="button"
                  onClick={toggleListening}
                  aria-label={listening ? "Stop voice input" : "Speak what you are sharing"}
                  title={listening ? "Stop listening" : "Speak"}
                  className={`press grid size-8.5 shrink-0 place-items-center rounded-xl transition-colors ${
                    listening
                      ? "animate-pulse bg-destructive text-white"
                      : "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  }`}
                >
                  {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                </button>
              </div>
            </div>
          )}

          {/* SHARE MANDI RIDE QUICK OPTION INSIDE TRANSPORT */}
          {isTransport && (
            <div className="mt-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-sans text-xs font-bold text-foreground">
                    {lang === "mr"
                      ? "मंडी शेअर वाहतूक (जागा शेअर करा)"
                      : lang === "hi"
                        ? "मंडी राइड शेयर करें (जगह बाँटें)"
                        : "Share Mandi Ride (spare APMC space)"}
                  </p>
                  <p className="font-sans text-[11px] text-muted-foreground">
                    {lang === "mr"
                      ? "APMC ला जाताना रिकामी जागा शेअर करून भाडे वाचवा"
                      : lang === "hi"
                        ? "मंडी जाते समय खाली जगह बाँटकर भाड़ा बचाएँ"
                        : "Split transport cost with farmers heading to the same APMC"}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={mandiRideMode}
                  onClick={() => setMandiRideMode((v) => !v)}
                  className={`press relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    mandiRideMode ? "bg-emerald-600" : "bg-slate-300 dark:bg-white/20"
                  }`}
                >
                  <span
                    className={`inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform ${
                      mandiRideMode ? "translate-x-5.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {mandiRideMode && (
                <div className="mt-2.5 grid grid-cols-[1fr_108px] gap-2">
                  <input
                    value={targetMandi}
                    onChange={(e) => setTargetMandi(e.target.value)}
                    placeholder={
                      lang === "mr"
                        ? "कोणती मंडी? (उदा. राहाता APMC)"
                        : lang === "hi"
                          ? "कौन सी मंडी? (जैसे: राहाता APMC)"
                          : "Going to APMC (e.g. Rahata)"
                    }
                    className="h-10 rounded-xl border border-border bg-background px-3 font-sans text-xs font-semibold outline-none focus:border-emerald-500"
                  />
                  <input
                    inputMode="numeric"
                    value={spareQuintals}
                    onChange={(e) => setSpareQuintals(e.target.value.replace(/\D/g, ""))}
                    placeholder="Spare qtl"
                    className="h-10 rounded-xl border border-border bg-background px-3 font-sans text-xs font-semibold tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. MACHINE / RESOURCE NAME (hidden when Other already has the dedicated input) */}
        {!isOther && (
          <Field label={lk("nameLabel", lang)}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                isMandiRide
                  ? "e.g. Bolero Pickup to Rahata APMC"
                  : selectedItem.id === "labour"
                    ? "e.g. 5 Farm Workers (Onion / Harvest)"
                    : "e.g. Mahindra 575 Tractor"
              }
              className={inputClass}
            />
          </Field>
        )}

        {/* 3. CLEAN RATE SECTION — 4 Simple Unit Pills + Single ₹ Input */}
        <div>
          <p className="mb-1.5 font-sans text-xs font-medium text-muted-foreground">
            {lang === "mr" ? "भाडे (₹)" : lang === "hi" ? "भाड़ा (₹)" : "Rate (₹)"}
          </p>

          <div className="grid grid-cols-4 gap-1.5">
            {RATE_UNIT_OPTIONS.map((opt) => {
              const active = pricingModel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPricingModel(opt.id)}
                  className={`press flex h-9.5 items-center justify-center rounded-xl border px-1.5 font-sans text-[11px] font-semibold transition-all ${
                    active
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                      : "border-slate-200/80 bg-slate-50/75 text-foreground hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.04]"
                  }`}
                >
                  <span className="truncate">{opt.label[lang]}</span>
                </button>
              );
            })}
          </div>

          {!isNegotiable && (
            <div className="mt-2.5 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:border-emerald-500">
              <span className="font-sans text-sm font-bold text-muted-foreground">₹</span>
              <input
                inputMode="numeric"
                value={price}
                onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
                placeholder="800"
                aria-label={lk("priceRs", lang)}
                className="h-11 w-full bg-transparent font-sans text-sm font-bold tabular-nums outline-none"
              />
              <span className="shrink-0 font-sans text-xs font-medium text-muted-foreground">
                {activeRateUnit.suffix[lang]}
              </span>
            </div>
          )}
        </div>

        {/* 4. VILLAGE / SERVICE AREA — Auto-Filled from Profile */}
        <Field label={lk("serviceAreaOpt", lang)}>
          <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:border-emerald-500">
            <MapPin className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <input
              value={serviceArea}
              onChange={(e) => setServiceArea(e.target.value)}
              placeholder={lk("serviceAreaPlaceholder", lang)}
              className="h-11 w-full bg-transparent font-sans text-sm font-semibold outline-none"
            />
          </div>
        </Field>

        {/* 5. COLLAPSIBLE OPTIONAL SECTION — Photos, Dates, Condition, Details, Terms */}
        <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20">
          <button
            type="button"
            onClick={() => setShowOptional((v) => !v)}
            aria-expanded={showOptional}
            className="press flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <span>
              {lang === "mr"
                ? "+ फोटो, तारीख किंवा अधिक माहिती जोडा (ऐच्छिक)"
                : lang === "hi"
                  ? "+ फ़ोटो, तारीख या अन्य जानकारी जोड़ें (वैकल्पिक)"
                  : "+ Add photos, dates or details (optional)"}
            </span>
            <ChevronDown
              className={`size-4 shrink-0 transition-transform duration-200 ${
                showOptional ? "rotate-180" : ""
              }`}
            />
          </button>

          {showOptional && (
            <div className="space-y-3.5 border-t border-border/60 px-3.5 pb-3.5 pt-3">
              {/* Photos */}
              <Field label={lk("photosLabel", lang)}>
                <div className="flex flex-wrap items-center gap-2.5">
                  {photos.map((photo) => (
                    <div key={photo.path} className="relative">
                      <img
                        src={photo.preview}
                        alt="Uploaded resource"
                        className="size-16 rounded-2xl object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => void removePhoto(photo.path)}
                        aria-label="Remove photo"
                        className="press absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-destructive text-destructive-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}

                  {photos.length < 5 && (
                    <label className="press grid size-16 cursor-pointer place-items-center rounded-2xl border border-dashed border-border font-sans text-[10px] font-semibold text-muted-foreground">
                      {uploading ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Upload className="size-4" />
                      )}
                      <span>{uploading ? lk("uploading", lang) : lk("addPhoto", lang)}</span>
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

              {/* Availability window */}
              <div className="grid grid-cols-2 gap-2.5">
                <Field label={lk("availableFrom", lang)}>
                  <input
                    type="date"
                    value={availableFrom}
                    onChange={(e) => setAvailableFrom(e.target.value)}
                    className={inputClass}
                  />
                </Field>

                <Field label={lk("availableTo", lang)}>
                  <input
                    type="date"
                    value={availableTo}
                    min={availableFrom || undefined}
                    onChange={(e) => setAvailableTo(e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>

              <Field label={lk("conditionOpt", lang)}>
                <input
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  placeholder="e.g. Good, recently serviced"
                  className={inputClass}
                />
              </Field>

              {selectedItem.category === "resource" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <Field label={lk("qtyOpt", lang)}>
                    <input
                      inputMode="numeric"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
                      className={inputClass}
                    />
                  </Field>

                  <Field label={lk("unitOpt", lang)}>
                    <input
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder={lk("unitPlaceholder", lang)}
                      className={inputClass}
                    />
                  </Field>
                </div>
              )}

              <Field label={lk("descriptionOpt", lang)}>
                <textarea
                  value={description}
                  maxLength={600}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Extra details about machine or driver…"
                  className="min-h-16 w-full rounded-2xl border border-border bg-card p-3 font-sans text-sm font-medium outline-none focus:border-emerald-500"
                />
              </Field>

              <Field label={lk("termsOpt", lang)}>
                <textarea
                  value={terms}
                  maxLength={400}
                  onChange={(e) => setTerms(e.target.value)}
                  placeholder="e.g. Fuel included / advance notice…"
                  className="min-h-14 w-full rounded-2xl border border-border bg-card p-3 font-sans text-sm font-medium outline-none focus:border-emerald-500"
                />
              </Field>
            </div>
          )}
        </div>
      </div>

      {/* STICKY FOOTER */}
      <div className="shrink-0 border-t border-border/60 bg-white/95 px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:bg-card/95 sm:px-6 sm:pb-4">
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={!canSubmit}
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-sans text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-55"
        >
          {mutation.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          <span>{lk("shareResourceCta", lang)}</span>
        </button>
      </div>
    </>
  );
}

/* ------------------------------ match results ---------------------------- */

function MatchPanel({
  requestId,
  onChanged,
}: {
  requestId: string;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const { user } = useAuth();

  const matches = useQuery({
    queryKey: ["link-matches", requestId, user?.id],
    queryFn: () => getRequestMatches({ data: { requestId } }),
  });

  const send = useMutation({
    mutationFn: (listingId: string) =>
      createMatchRequest({ data: { requestId, listingId } }),
    onSuccess: () => {
      toast.success(lk("toastMatchSent", lang));
      void matches.refetch();
      onChanged();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const request = matches.data?.request;
  const parsedRequestNote = unpackSmartText(request?.note);
  const requestTitle = request
    ? parsedRequestNote.title ?? typeLabel(request.resource_type, lang)
    : "";

  const budgetLine = useMemo(() => {
    if (!request) return null;
    if (request.budget_mode === "max" && request.budget_max != null) {
      return `≤ ${inr(request.budget_max)}`;
    }
    if (
      request.budget_mode === "range" &&
      request.budget_min != null &&
      request.budget_max != null
    ) {
      return `${inr(request.budget_min)} – ${inr(request.budget_max)}`;
    }
    if (request.budget_mode === "negotiable") return lk("negotiable", lang);
    return lk("noBudget", lang);
  }, [request, lang]);

  const whatsappGroupMessage = useMemo(() => {
    if (!request) return "";
    const dateStr = formatRequestDate(request.needed_date);
    const areaStr = request.district || request.state || "our area";
    const extras = [
      request.quantity ? `Qty: ${request.quantity}${request.budget_unit ? ` ${request.budget_unit}` : ""}` : null,
      budgetLine && request.budget_mode !== "none" ? `Budget: ${budgetLine}` : null,
      parsedRequestNote.visibleText ? parsedRequestNote.visibleText : null,
    ]
      .filter(Boolean)
      .join(" · ");

    if (lang === "mr") {
      return `नमस्कार! मला ${areaStr} मध्ये ${dateStr} रोजी ${requestTitle} हवे आहे${extras ? ` (${extras})` : ""}. कोणाकडे उपलब्ध असल्यास कृपया कळवा (MarketMitra Mitra Link).`;
    }
    if (lang === "hi") {
      return `नमस्ते! मुझे ${areaStr} में ${dateStr} को ${requestTitle} चाहिए${extras ? ` (${extras})` : ""}। किसी के पास उपलब्ध हो तो कृपया संपर्क करें (MarketMitra Mitra Link)।`;
    }
    return `Hi! I need ${requestTitle} in ${areaStr} on ${dateStr}${extras ? ` (${extras})` : ""}. Please reply if available or share with someone nearby — posted on MarketMitra Mitra Link.`;
  }, [request, requestTitle, budgetLine, parsedRequestNote.visibleText, lang]);

  return (
    <div className="space-y-3.5">
      {request && (
        <p className="rounded-xl bg-muted/50 px-3 py-2 font-sans text-xs font-medium text-muted-foreground tabular-nums">
          {requestTitle} · {formatRequestDate(request.needed_date)} ·{" "}
          {lk("yourBudget", lang)}: {budgetLine}
        </p>
      )}

      {matches.isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
        >
          <p className="font-sans text-xs font-semibold text-destructive">
            {matches.error instanceof Error
              ? matches.error.message
              : lk("loadErrorTitle", lang)}
          </p>
          <button
            type="button"
            onClick={() => void matches.refetch()}
            className="press mt-3 rounded-xl border border-border bg-card px-3 py-2 font-sans text-xs font-semibold"
          >
            {lk("tryAgain", lang)}
          </button>
        </div>
      ) : matches.isPending ? (
        <MatchCandidatesSkeleton count={2} />
      ) : !matches.data?.candidates.length ? (
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-5 text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
            <BellRing className="size-5" />
          </div>

          <p className="mt-3 font-sans text-sm font-bold leading-snug text-foreground">
            {lang === "mr"
              ? "आम्ही जवळच्या गावांमध्ये शोध घेत आहोत — पर्याय येताच तुम्हाला कळवू"
              : lang === "hi"
                ? "हम आसपास के गाँवों में नज़र रख रहे हैं — विकल्प मिलते ही आपको सूचित करेंगे"
                : "We're watching nearby villages — we'll notify you as soon as a match posts"}
          </p>

          <p className="mt-1.5 font-sans text-xs text-muted-foreground">
            {lang === "mr"
              ? "दरम्यान, तुमच्या गावच्या WhatsApp ग्रुपवर विचारून पहा:"
              : lang === "hi"
                ? "तब तक अपने गाँव के WhatsApp ग्रुप में पूछें:"
                : "Need it faster? Share your request directly with your village group:"}
          </p>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappGroupMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="press mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 font-sans text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 sm:text-sm"
          >
            <MessageCircle className="size-4" />
            <span>
              {lang === "mr"
                ? "गावच्या WhatsApp ग्रुपवर विचारा"
                : lang === "hi"
                  ? "गाँव के WhatsApp ग्रुप में पूछें"
                  : "Ask Village WhatsApp Group"}
            </span>
          </a>
        </div>
      ) : (
        <div className="space-y-3">
          {matches.data.candidates.map((candidate) => {
            const { listing } = candidate;
            const clusterShare = shareCost(listing.price, 2);

            return (
              <div
                key={listing.id}
                className="rounded-2xl border border-border bg-card p-3.5"
              >
                <div className="flex gap-3">
                  {listing.photoUrls[0] && (
                    <img
                      src={listing.photoUrls[0]}
                      alt={listing.name}
                      className="size-20 shrink-0 rounded-xl object-cover"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-display text-sm font-extrabold text-foreground">
                        {listing.name}
                      </p>
                      {candidate.providerVerified && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-sans text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <BadgeCheck className="size-3" />
                          {lk("verified", lang)}
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                      {candidate.providerName || lk("verifiedFarmer", lang)} ·{" "}
                      {listing.service_area ??
                        approxDistance(candidate.distanceKm) ??
                        listing.district ??
                        lk("distanceUnknown", lang)}
                    </p>

                    <p className="mt-1.5 font-display text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {priceLine(listing.pricing_model, listing.price, lang)}
                    </p>

                    <p className="mt-0.5 font-sans text-[11px] text-muted-foreground">
                      {candidate.availability === "available"
                        ? lk("availableForDate", lang)
                        : lk("needsConfirmation", lang)}
                      {" · "}
                      {candidate.priceFit === "within_budget"
                        ? lk("withinBudget", lang)
                        : candidate.priceFit === "above_budget"
                          ? lk("aboveBudget", lang)
                          : candidate.priceFit === "unpriced"
                            ? lk("unpriced", lang)
                            : lk("noBudgetSet", lang)}
                    </p>

                    {clusterShare != null && (
                      <p className="mt-1 font-sans text-[11px] text-muted-foreground">
                        Split with 1 neighbor: {inr(clusterShare)} each
                      </p>
                    )}
                  </div>
                </div>

                {candidate.reasons.length > 0 && (
                  <p className="mt-2.5 font-sans text-[11px] text-muted-foreground">
                    {candidate.reasons.join(" · ")}
                  </p>
                )}

                <div className="mt-3">
                  {candidate.existingMatch ? (
                    <span className="block rounded-xl border border-border py-2.5 text-center font-sans text-xs font-semibold text-muted-foreground">
                      {statusLabel(candidate.existingMatch.status, lang)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => send.mutate(listing.id)}
                      disabled={send.isPending}
                      className="press flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-sans text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {send.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        lk("requestMatch", lang)
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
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
  match: LinkOverview["matches"][number];
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const [contact, setContact] = useState<{
    full_name: string | null;
    phone: string | null;
  } | null>(null);

  const update = useMutation({
    mutationFn: (status: "accepted" | "rejected" | "completed") =>
      updateMatchStatus({ data: { matchId: match.id, status } }),
    onSuccess: (_res, status) => {
      toast.success(
        status === "accepted"
          ? lang === "mr"
            ? "विनंती मान्य केली — आता संपर्क करू शकता."
            : lang === "hi"
              ? "अनुरोध स्वीकार किया गया — अब आप संपर्क कर सकते हैं।"
              : "Request accepted — you can now call or WhatsApp."
          : status === "rejected"
            ? lang === "mr"
              ? "विनंती नाकारली."
              : lang === "hi"
                ? "अनुरोध अस्वीकार किया गया।"
                : "Request declined."
            : lk("toastMatchUpdated", lang),
      );
      onChanged();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reveal = useMutation({
    mutationFn: () => getMatchContact({ data: { matchId: match.id } }),
    onSuccess: (result) => {
      if (!result?.phone) {
        toast.info(lk("noPhoneYet", lang));
        return;
      }
      setContact(result);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const isIncomingPending = match.role === "provider" && match.status === "requested";
  const canContact =
    match.status === "accepted" ||
    match.status === "scheduled" ||
    match.status === "in_progress";

  const Icon = categoryIconFor(match.resource_type, match.category);
  const title = match.listing_name ?? typeLabel(match.resource_type, lang);
  const parsedNote = unpackSmartText(match.request_note);
  const activePhone = contact?.phone ?? match.counterpart_phone ?? null;
  const activeCounterpartName =
    contact?.full_name ??
    match.counterpart_name ??
    (match.role === "provider" ? lk("verifiedFarmer", lang) : lk("verifiedProvider", lang));

  return (
    <article
      className={`${CARD_SURFACE} border-l-4 p-4 ${
        isIncomingPending
          ? "border-l-amber-500 bg-amber-500/[0.03] dark:bg-amber-500/[0.05]"
          : match.status === "rejected"
            ? "border-l-destructive/60"
            : "border-l-emerald-500"
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-2xl ${
            isIncomingPending
              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              : "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400"
          }`}
        >
          <Icon className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="truncate font-display text-sm font-extrabold text-foreground">
              {title}
            </p>

            {isIncomingPending ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-sans text-[11px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <BellRing className="size-3" />
                <span>
                  {lang === "mr"
                    ? "नवीन विनंती"
                    : lang === "hi"
                      ? "नया अनुरोध"
                      : "Incoming Request"}
                </span>
              </span>
            ) : (
              <StatusPill status={match.status} />
            )}
          </div>

          <p className="mt-1 font-sans text-xs font-semibold text-foreground/90">
            {activeCounterpartName}
            {match.counterpart_location ? (
              <span className="font-medium text-muted-foreground">
                {" "}
                · {match.counterpart_location}
              </span>
            ) : null}
          </p>

          <p className="mt-0.5 font-sans text-xs text-muted-foreground tabular-nums">
            {match.role === "provider"
              ? lk("youAreProvider", lang)
              : lk("youRequestedThis", lang)}
            {match.needed_date ? ` · ${formatRequestDate(match.needed_date)}` : ""}
          </p>

          {parsedNote.visibleText && (
            <p className="mt-1.5 line-clamp-2 font-sans text-xs text-muted-foreground">
              {parsedNote.visibleText}
            </p>
          )}
        </div>
      </div>

      {/* INCOMING REQUEST ACTIONS (Accept / Decline) */}
      {isIncomingPending && (
        <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
          <button
            type="button"
            onClick={() => update.mutate("accepted")}
            disabled={update.isPending}
            className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 font-sans text-xs font-bold text-white shadow-2xs transition-colors hover:bg-emerald-700 disabled:opacity-60"
          >
            {update.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
            <span>{lk("accept", lang)}</span>
          </button>

          <button
            type="button"
            onClick={() => update.mutate("rejected")}
            disabled={update.isPending}
            className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 font-sans text-xs font-bold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60"
          >
            <X className="size-4" />
            <span>{lk("decline", lang)}</span>
          </button>
        </div>
      )}

      {/* ACCEPTED / ACTIVE MATCH — Direct Call & WhatsApp for BOTH Parties */}
      {canContact && (
        <div className="mt-3.5 space-y-2.5 border-t border-border/60 pt-3">
          {activePhone ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3">
              <div className="min-w-0">
                <p className="truncate font-sans text-xs font-bold text-emerald-800 dark:text-emerald-200">
                  {activeCounterpartName}
                </p>
                <p className="font-sans text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {activePhone}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`tel:${activePhone}`}
                  className="press inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 font-sans text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <Phone className="size-3.5" />
                  <span>{lk("call", lang)}</span>
                </a>

                <a
                  href={whatsappDirectUrl(
                    activePhone,
                    `Hi, connecting regarding ${title} on MarketMitra Mitra Link.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-600/35 bg-white px-3.5 font-sans text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:bg-card dark:text-emerald-300"
                >
                  <MessageCircle className="size-3.5" />
                  <span>{lk("whatsapp", lang)}</span>
                </a>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => reveal.mutate()}
              disabled={reveal.isPending}
              className="press inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 font-sans text-xs font-semibold text-white disabled:opacity-60"
            >
              {reveal.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Phone className="size-3.5" />
              )}
              <span>{lk("contactProvider", lang)}</span>
            </button>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => update.mutate("completed")}
              disabled={update.isPending}
              className="press inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 font-sans text-xs font-semibold text-foreground disabled:opacity-60"
            >
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{lk("markCompleted", lang)}</span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
