import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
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
import { formatIndianPhoneDisplay, validateIndianMobileNumber } from "@/lib/phone-validation";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/format";
import { dedupedFetch, readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import {
  MACHINE_TYPES,
  typeLabel,
  unpackSmartText,
  type BudgetMode,
  type LinkCategory,
  type LinkMatchCandidate,
  type LinkRequest,
  type PricingModel,
} from "@/lib/link-types";
import {
  createLinkListing,
  createLinkRequest,
  createMatchRequest,
  deleteLinkMatch,
  deleteLinkRequest,
  getLinkOverview,
  getRequestMatches,
  markAllLinkNotificationsRead,
  markLinkNotificationRead,
  pauseLinkListing,
  removeLinkListing,
  resumeLinkListing,
  sendDirectListingRequest,
  updateMatchStatus,
  type LinkNotification,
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
    en: "Available in your taluka",
    mr: "तुमच्या तालुक्यात उपलब्ध",
    hi: "आपके तालुका में उपलब्ध",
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
  incomingRequestsTitle: {
    en: "Incoming Requests",
    mr: "आलेल्या विनंत्या",
    hi: "आए हुए अनुरोध",
  },
  myRequests: { en: "My Requests", mr: "माझ्या विनंत्या", hi: "मेरे अनुरोध" },
  myListings: { en: "My Listings", mr: "माझी साधने", hi: "मेरी लिस्टिंग" },
  emptyActivityTitle: {
    en: "No activity yet",
    mr: "अजून कोणतीही नोंद नाही",
    hi: "अभी कोई गतिविधि नहीं है",
  },
  emptyActivitySub: {
    en: "Post what you need or list your machine to connect with farmers in your taluka.",
    mr: "तुमच्या तालुक्यातील शेतकऱ्यांशी जोडण्यासाठी विनंती करा किंवा तुमचे यंत्र लिस्ट करा.",
    hi: "अपने तालुका के किसानों से जुड़ने के लिए अनुरोध पोस्ट करें या अपनी मशीन लिस्ट करें।",
  },
  olderRequest: { en: "Older request", mr: "जुनी विनंती", hi: "पुराना अनुरोध" },
  delete: { en: "Delete", mr: "काढा", hi: "हटाएँ" },
  renew: { en: "Renew", mr: "पुन्हा सुरू करा", hi: "नवीनीकरण" },
  viewMatches: { en: "View Matches", mr: "पर्याय पहा", hi: "विकल्प देखें" },
  sendRequest: { en: "Send Request", mr: "विनंती पाठवा", hi: "अनुरोध भेजें" },
  requestedPending: {
    en: "Requested · Pending",
    mr: "विनंती पाठवली · प्रतीक्षेत",
    hi: "अनुरोध भेजा · प्रतीक्षित",
  },
  acceptedView: {
    en: "Accepted · View in Activity",
    mr: "मान्य · अपडेट्स पहा",
    hi: "स्वीकृत · गतिविधि देखें",
  },
  call: { en: "Call", mr: "कॉल करा", hi: "कॉल करें" },
  whatsapp: { en: "WhatsApp", mr: "WhatsApp", hi: "WhatsApp" },
  free: { en: "Free", mr: "मोफत", hi: "मुफ़्त" },
  negotiable: { en: "Negotiable", mr: "बोलणी करून", hi: "बातचीत से" },
  priceNotStated: { en: "Rate on call", mr: "दर कॉलवर", hi: "भाड़ा कॉल पर" },
  available: { en: "Available", mr: "उपलब्ध", hi: "उपलब्ध" },
  paused: { en: "Paused", mr: "थांबवलेले", hi: "रुका हुआ" },
  needSubtitle: {
    en: "Tell nearby owners what you need and when.",
    mr: "काय आणि कधी हवे ते जवळच्या मालकांना कळवा.",
    hi: "आसपास के मालिकों को बताएँ क्या और कब चाहिए।",
  },
  haveSubtitle: {
    en: "Set your own rate and availability.",
    mr: "भाडे आणि उपलब्धता तुम्हीच ठरवा.",
    hi: "भाड़ा और उपलब्धता आप खुद तय करें।",
  },
  requiredDate: { en: "Required date", mr: "कधी हवे (तारीख)", hi: "कब चाहिए (तारीख)" },
  qtyOpt: { en: "Quantity (optional)", mr: "संख्या (ऐच्छिक)", hi: "मात्रा (वैकल्पिक)" },
  budget: { en: "Budget", mr: "बजेट", hi: "बजट" },
  noBudget: { en: "No fixed budget", mr: "ठरलेले बजेट नाही", hi: "कोई तय बजट नहीं" },
  maxBudget: { en: "Max budget", mr: "कमाल बजेट", hi: "ज़्यादा से ज़्यादा" },
  budgetRange: { en: "Budget range", mr: "अंदाजे रेंज", hi: "बजट रेंज" },
  minRs: { en: "Minimum ₹", mr: "किमान ₹", hi: "कम से कम ₹" },
  maxRs: { en: "Maximum ₹", mr: "कमाल ₹", hi: "ज़्यादा से ज़्यादा ₹" },
  noteOpt: { en: "Note (optional)", mr: "टीप (ऐच्छिक)", hi: "नोट (वैकल्पिक)" },
  createRequest: { en: "Post Request", mr: "विनंती पाठवा", hi: "अनुरोध भेजें" },
  toastRequestCreated: {
    en: "Request posted — checking matches in your taluka.",
    mr: "विनंती तयार झाली — तुमच्या तालुक्यातील पर्याय शोधत आहोत.",
    hi: "अनुरोध पोस्ट हुआ — आपके तालुका में विकल्प खोज रहे हैं।",
  },
  toastMatchSent: {
    en: "Request sent to the owner.",
    mr: "मालकाला विनंती पाठवली.",
    hi: "मालिक को अनुरोध भेज दिया गया।",
  },
  toastAlreadyRequested: {
    en: "You already have a pending request for this listing.",
    mr: "या साधनासाठी तुमची विनंती आधीच पाठवलेली आहे.",
    hi: "इस लिस्टिंग के लिए आपका अनुरोध पहले से प्रतीक्षित है।",
  },
  toastPaused: { en: "Listing paused.", mr: "साधन थांबवले आहे.", hi: "लिस्टिंग रोक दी गई।" },
  toastResumed: { en: "Listing is available again.", mr: "साधन पुन्हा उपलब्ध झाले.", hi: "लिस्टिंग फिर से उपलब्ध हो गई।" },
  toastRemoved: { en: "Listing deleted.", mr: "साधन काढले.", hi: "लिस्टिंग हटा दी गई।" },
  toastReqDeleted: { en: "Request deleted.", mr: "विनंती काढली.", hi: "अनुरोध हटा दिया गया।" },
  toastReqRenewed: {
    en: "Request renewed for today.",
    mr: "विनंती आजसाठी पुन्हा सुरू केली.",
    hi: "अनुरोध आज के लिए नवीनीकृत किया गया।",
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
  nameLabel: { en: "Machine / Resource Name", mr: "यंत्राचे / साधनाचे नाव", hi: "मशीन / संसाधन का नाम" },
  conditionOpt: { en: "Condition (optional)", mr: "स्थिती (ऐच्छिक)", hi: "हालत (वैकल्पिक)" },
  descriptionOpt: { en: "Details (optional)", mr: "अधिक माहिती (ऐच्छिक)", hi: "विवरण (वैकल्पिक)" },
  availableFrom: { en: "Available from", mr: "कधीपासून उपलब्ध", hi: "कब से उपलब्ध" },
  availableTo: { en: "Available to", mr: "कधीपर्यंत उपलब्ध", hi: "कब तक उपलब्ध" },
  serviceAreaOpt: { en: "Taluka / Service area", mr: "तालुका / सेवा भाग", hi: "तालुका / सेवा क्षेत्र" },
  serviceAreaPlaceholder: {
    en: "Your taluka or nearby villages",
    mr: "तुमचा तालुका किंवा जवळची गावे",
    hi: "आपका तालुका या पास के गाँव",
  },
  priceRs: { en: "Rate ₹", mr: "दर ₹", hi: "भाड़ा ₹" },
  unitOpt: { en: "Unit (optional)", mr: "एकक (ऐच्छिक)", hi: "इकाई (वैकल्पिक)" },
  unitPlaceholder: { en: "crates, pipes…", mr: "क्रेट्स, पाईप…", hi: "क्रेट्स, पाइप…" },
  photosLabel: { en: "Photos (up to 5)", mr: "फोटो (जास्तीत जास्त 5)", hi: "फ़ोटो (अधिकतम 5)" },
  uploading: { en: "Uploading", mr: "अपलोड…", hi: "अपलोड…" },
  addPhoto: { en: "Add photo", mr: "फोटो जोडा", hi: "फ़ोटो जोड़ें" },
  termsOpt: { en: "Terms (optional)", mr: "अटी (ऐच्छिक)", hi: "शर्तें (वैकल्पिक)" },
  shareResourceCta: { en: "List Resource", mr: "साधन लिस्ट करा", hi: "संसाधन लिस्ट करें" },
  toastResourceLive: {
    en: "Your listing is live for farmers in your taluka.",
    mr: "तुमचे साधन तुमच्या तालुक्यातील शेतकऱ्यांसाठी लाइव्ह झाले आहे.",
    hi: "आपकी लिस्टिंग आपके तालुका के किसानों के लिए लाइव हो गई।",
  },
  matchSuggestions: { en: "Available Matches", mr: "उपलब्ध पर्याय", hi: "उपलब्ध विकल्प" },
  accept: { en: "Accept", mr: "मान्य करा", hi: "स्वीकार करें" },
  decline: { en: "Decline", mr: "नकार द्या", hi: "अस्वीकार करें" },
  markCompleted: { en: "Mark Completed", mr: "पूर्ण झाले", hi: "काम पूरा हुआ" },
  notificationsTitle: { en: "Notifications", mr: "सूचना", hi: "सूचनाएँ" },
  markAllRead: { en: "Mark all read", mr: "सर्व वाचले", hi: "सभी पढ़ा हुआ" },
  noNotifications: {
    en: "No notifications yet. You'll be alerted when someone requests or accepts.",
    mr: "अजून कोणतीही सूचना नाही. नवीन विनंती किंवा होकार आल्यास येथे दिसेल.",
    hi: "अभी कोई सूचना नहीं है। नया अनुरोध या स्वीकृति आते ही यहाँ दिखेगी।",
  },
} as const;

function lk<K extends keyof typeof LINK_COPY>(key: K, lang: Lang) {
  return LINK_COPY[key][lang];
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

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return "Just now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function isRequestOlderThan14Days(
  request: Pick<LinkRequest, "needed_date" | "created_at" | "status">,
) {
  if (request.status === "completed" || request.status === "cancelled") return false;
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const neededMs = request.needed_date
    ? new Date(`${request.needed_date}T00:00:00`).getTime()
    : NaN;
  const createdMs = request.created_at ? new Date(request.created_at).getTime() : NaN;
  if (Number.isFinite(neededMs) && now - neededMs > FOURTEEN_DAYS_MS) return true;
  if (Number.isFinite(createdMs) && now - createdMs > FOURTEEN_DAYS_MS) return true;
  return false;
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

function whatsappInviteUrl(lang: Lang) {
  const text =
    lang === "mr"
      ? "नमस्कार! आपल्या तालुक्यात ट्रॅक्टर, रोटाव्हेटर, फवारणी पंप किंवा शेतीची यंत्रे भाड्याने देण्यासाठी किंवा बुक करण्यासाठी MarketMitra च्या Mitra Link वर जोडा."
      : lang === "hi"
        ? "नमस्ते! हमारे तालुका में ट्रैक्टर, रोटावेटर, स्प्रेयर या खेती की मशीनें किराए पर देने या बुक करने के लिए MarketMitra के Mitra Link से जुड़ें।"
        : "Hi! Looking to rent or share a tractor, rotavator, sprayer, or farm transport in our taluka? Connect with nearby farmers on MarketMitra Mitra Link.";
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function whatsappDirectUrl(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

/* ----------------------------- 9-item picker grid ------------------------- */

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
      recognition.onerror = () => setListening(false);
      recognition.onend = () => setListening(false);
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

type MatchSheetState = {
  requestId: string;
  initialData?: { request: LinkRequest; candidates: LinkMatchCandidate[] } | null | undefined;
};

type CreateRequestPayload = {
  category: LinkCategory;
  resource_type: string;
  needed_date: string;
  time_from: string | null;
  time_to: string | null;
  quantity: number | null;
  note: string | null;
  custom_text: string | null;
  state: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  budget_mode: BudgetMode;
  budget_min: number | null;
  budget_max: number | null;
  budget_unit: string | null;
};

type CreateListingPayload = {
  category: LinkCategory;
  resource_type: string;
  name: string;
  description: string | null;
  custom_text: string | null;
  condition: string | null;
  pricing_model: PricingModel;
  price: number | null;
  negotiable: boolean;
  quantity: number | null;
  unit: string | null;
  service_area: string | null;
  state: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  available_from: string;
  available_to: string;
  photos: string[];
  terms: string | null;
};

function linkOverviewKey(userId: string | undefined) {
  return ["link-overview", userId] as const;
}

function linkOverviewCacheKey(userId: string | undefined) {
  return userId ? `link-overview-v2:${userId}` : null;
}

function patchLinkOverview(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string | undefined,
  updater: (prev: LinkOverview) => LinkOverview,
): LinkOverview | undefined {
  const qk = linkOverviewKey(userId);
  const previous = queryClient.getQueryData<LinkOverview>(qk);
  if (!previous) return undefined;
  const next = updater(previous);
  queryClient.setQueryData<LinkOverview>(qk, next);
  const ck = linkOverviewCacheKey(userId);
  if (ck) writeSwrCache(ck, next);
  return previous;
}

function restoreLinkOverview(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string | undefined,
  previous: LinkOverview | undefined,
) {
  if (!previous) return;
  queryClient.setQueryData<LinkOverview>(linkOverviewKey(userId), previous);
  const ck = linkOverviewCacheKey(userId);
  if (ck) writeSwrCache(ck, previous);
}

function isNestedHorizontalScroller(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.hasAttribute("data-link-swipe-root")) return false;
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === "auto" || style.overflowX === "scroll") &&
      el.scrollWidth > el.clientWidth + 2
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

function LinkPage() {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { profile: sessionProfile } = useSession();
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [activeTab, setActiveTab] = useState<"nearby" | "activity">("nearby");
  const [selectedChip, setSelectedChip] = useState<QuickCategoryId>("all");
  const [sheet, setSheet] = useState<
    | null
    | { mode: "need"; category?: LinkCategory; resourceType?: string }
    | { mode: "have"; category?: LinkCategory; resourceType?: string }
  >(null);
  const [directRequestListing, setDirectRequestListing] = useState<
    LinkOverview["discoverListings"][number] | null
  >(null);
  const [matchSheet, setMatchSheet] = useState<MatchSheetState | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const shownToastIdsRef = useRef<Set<string>>(new Set());

  // WhatsApp-style horizontal swipe state between Nearby (0) & My Activity (1)
  const swipeContainerRef = useRef<HTMLDivElement | null>(null);
  const swipeGestureRef = useRef<{
    active: boolean;
    axis: "pending" | "x" | "y";
    startX: number;
    startY: number;
    startTime: number;
    width: number;
    lastDx: number;
  }>({
    active: false,
    axis: "pending",
    startX: 0,
    startY: 0,
    startTime: 0,
    width: 360,
    lastDx: 0,
  });
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDraggingTab, setIsDraggingTab] = useState(false);
  const [isSlidingTab, setIsSlidingTab] = useState(false);
  const slideTimerRef = useRef<number | null>(null);

  const triggerTabTransition = useCallback(
    (nextTab: "nearby" | "activity") => {
      setActiveTab(nextTab);
      if (!reducedMotion) {
        setIsSlidingTab(true);
        if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
        slideTimerRef.current = window.setTimeout(() => {
          setIsSlidingTab(false);
        }, 260);
      }
    },
    [reducedMotion],
  );

  useEffect(() => {
    return () => {
      if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
    };
  }, []);

  const handleSwipeTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
    if (isNestedHorizontalScroller(e.target)) return;

    const width = swipeContainerRef.current?.clientWidth || window.innerWidth || 360;
    swipeGestureRef.current = {
      active: true,
      axis: "pending",
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: performance.now(),
      width,
      lastDx: 0,
    };
  };

  const handleSwipeTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const g = swipeGestureRef.current;
    if (!g.active || g.axis === "y" || e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;

    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (g.axis === "pending") {
      if (absDx <= 12 && absDy <= 12) return;
      if (absDx > absDy && absDx > 12) {
        g.axis = "x";
        setIsDraggingTab(true);
      } else {
        g.axis = "y";
        return;
      }
    }

    g.lastDx = dx;
    const pullingPastEdge =
      (activeTab === "nearby" && dx > 0) || (activeTab === "activity" && dx < 0);
    const damped = pullingPastEdge
      ? dx * 0.22
      : Math.max(-g.width, Math.min(g.width, dx));
    setDragOffsetPx(damped);
  };

  const finishSwipeGesture = () => {
    const g = swipeGestureRef.current;
    if (!g.active) return;
    const wasHorizontal = g.axis === "x";
    const dx = g.lastDx;
    const width = g.width;
    const elapsed = Math.max(performance.now() - g.startTime, 1);

    g.active = false;
    g.axis = "pending";
    g.lastDx = 0;
    setIsDraggingTab(false);
    setDragOffsetPx(0);

    if (!wasHorizontal) return;

    const velocity = dx / elapsed; // px/ms
    const threshold = width * 0.25;
    const fastFlickLeft = velocity < -0.35 && dx < -28;
    const fastFlickRight = velocity > 0.35 && dx > 28;

    if (activeTab === "nearby" && (dx < -threshold || fastFlickLeft)) {
      triggerTabTransition("activity");
      void overview.refetch();
    } else if (activeTab === "activity" && (dx > threshold || fastFlickRight)) {
      triggerTabTransition("nearby");
    } else if (!reducedMotion) {
      setIsSlidingTab(true);
      if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
      slideTimerRef.current = window.setTimeout(() => setIsSlidingTab(false), 260);
    }
  };

  const focusMatchCard = useCallback(
    (matchId: string) => {
      triggerTabTransition("activity");
      setHighlightedId(matchId);
      window.setTimeout(() => {
        const el = document.querySelector(`[data-match-id="${matchId}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 240);
      window.setTimeout(() => {
        setHighlightedId((curr) => (curr === matchId ? null : curr));
      }, 3200);
    },
    [triggerTabTransition],
  );

  // Honor deep-links from push notifications (e.g. /link?tab=activity&matchId=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const matchId = params.get("matchId");
    if (tab === "activity" || matchId) {
      setActiveTab("activity");
    }
    if (matchId) {
      focusMatchCard(matchId);
    }
  }, [focusMatchCard]);

  const overviewCacheKey = linkOverviewCacheKey(user?.id);
  const cachedOverview = useMemo(
    () =>
      overviewCacheKey
        ? readSwrCache<LinkOverview>(overviewCacheKey, 30 * 60 * 1000)
        : null,
    [overviewCacheKey],
  );

  const overview = useQuery({
    queryKey: linkOverviewKey(user?.id),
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
    placeholderData: (prev) => prev,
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

  const refresh = useCallback(
    () =>
      void queryClient.invalidateQueries({
        queryKey: linkOverviewKey(user?.id),
      }),
    [queryClient, user?.id],
  );

  // Hoisted Optimistic Mutations (survive instant sheet close!)
  const createRequestMutation = useMutation({
    mutationFn: (vars: {
      payload: CreateRequestPayload;
      optimisticRequest: LinkRequest;
    }) => createLinkRequest({ data: vars.payload }),
    onMutate: async ({ optimisticRequest }) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        requests: [optimisticRequest, ...prev.requests],
      }));
      setSheet(null);
      triggerTabTransition("activity");
      toast.success(lk("toastRequestCreated", lang));
      return { previous, tempId: optimisticRequest.id };
    },
    onSuccess: (result, _vars, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        requests: prev.requests.map((r) =>
          r.id === ctx?.tempId ? { ...r, id: result.id } : r,
        ),
      }));
      if (result.matches && result.matches.candidates.length > 0) {
        setMatchSheet({ requestId: result.id, initialData: result.matches });
      }
      refresh();
    },
    onError: (error: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, user?.id, ctx?.previous);
      toast.error(error.message);
    },
  });

  const createListingMutation = useMutation({
    mutationFn: (vars: {
      payload: CreateListingPayload;
      optimisticListing: LinkOverview["listings"][number];
    }) => createLinkListing({ data: vars.payload }),
    onMutate: async ({ optimisticListing }) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        listings: [optimisticListing, ...prev.listings],
      }));
      setSheet(null);
      triggerTabTransition("activity");
      toast.success(lk("toastResourceLive", lang));
      return { previous, tempId: optimisticListing.id };
    },
    onSuccess: (result, _vars, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        listings: prev.listings.map((l) =>
          l.id === ctx?.tempId ? { ...l, id: result.id } : l,
        ),
      }));
      refresh();
    },
    onError: (error: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, user?.id, ctx?.previous);
      toast.error(error.message);
    },
  });

  const directRequestMutation = useMutation({
    mutationFn: (vars: {
      listing: LinkOverview["discoverListings"][number];
      neededDate: string;
      note: string | null;
    }) =>
      sendDirectListingRequest({
        data: {
          listingId: vars.listing.id,
          neededDate: vars.neededDate,
          note: vars.note,
        },
      }),
    onMutate: async ({ listing, neededDate, note }) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const tempMatchId = `temp-match-${Date.now()}`;
      const tempRequestId = `temp-req-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const optimisticMatch: LinkOverview["matches"][number] = {
        id: tempMatchId,
        request_id: tempRequestId,
        listing_id: listing.id,
        status: "requested",
        role: "requester",
        listing_name: listing.name,
        category: listing.category,
        resource_type: listing.resource_type,
        needed_date: neededDate,
        request_note: note,
        counterpart_name: listing.providerName,
        counterpart_location: listing.service_area ?? listing.district ?? null,
        counterpart_phone: null,
        created_at: nowIso,
      };

      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        discoverListings: prev.discoverListings.map((item) =>
          item.id === listing.id
            ? { ...item, existingRequestStatus: "requested" as const }
            : item,
        ),
        matches: [optimisticMatch, ...prev.matches],
      }));

      setDirectRequestListing(null);
      toast.success(lk("toastMatchSent", lang));
      return { previous, tempMatchId };
    },
    onSuccess: (res, _vars, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === ctx?.tempMatchId
            ? { ...m, id: res.matchId, request_id: res.requestId }
            : m,
        ),
      }));
      refresh();
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, user?.id, ctx?.previous);
      toast.error(err.message);
    },
  });

  // Real-time subscriptions: live match updates, DELETE wipes, and instant notification toast banners
  useEffect(() => {
    if (!user?.id) return;
    const uid = user.id;
    const invalidate = () =>
      void queryClient.invalidateQueries({ queryKey: ["link-overview", uid] });

    const channel = supabase
      .channel(`link-live-${uid}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "link_matches",
          filter: `provider_id=eq.${uid}`,
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "link_matches",
          filter: `requester_id=eq.${uid}`,
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "link_matches",
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "link_listings",
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "link_requests",
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "link_notifications",
          filter: `user_id=eq.${uid}`,
        },
        (payload) => {
          invalidate();
          const row = payload.new as Partial<LinkNotification> | null;
          if (!row?.id || !row.title || shownToastIdsRef.current.has(row.id)) {
            return;
          }
          shownToastIdsRef.current.add(row.id);
          const matchId = row.request_id ?? null;
          toast(row.title, {
            ...(row.body ? { description: row.body } : {}),
            duration: 6000,
            action: {
              label: "View",
              onClick: () => {
                if (row.id) {
                  void markLinkNotificationRead({ data: { notificationId: row.id } }).then(invalidate);
                }
                if (matchId) {
                  focusMatchCard(matchId);
                } else {
                  setActiveTab("activity");
                }
                invalidate();
              },
            },
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "link_notifications",
        },
        invalidate,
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

  // Nearby listings (already strictly taluka-filtered & own-listing excluded on server)
  const filteredDiscoverListings = useMemo(() => {
    const items = data?.discoverListings ?? [];
    return items.filter((item) =>
      matchesQuickCategory(selectedChip, item.resource_type, [item.name, item.description]),
    );
  }, [data?.discoverListings, selectedChip]);

  // 1. Incoming Requests (for I Have owners: pending first, then accepted/active, then completed)
  const incomingRequests = useMemo(() => {
    const rank = (status: string) => {
      if (status === "requested") return 0;
      if (status === "accepted" || status === "scheduled" || status === "in_progress") return 1;
      return 2;
    };
    const ownerMatches = (data?.matches ?? []).filter(
      (m) =>
        m.role === "provider" &&
        (m.status === "requested" ||
          m.status === "accepted" ||
          m.status === "scheduled" ||
          m.status === "in_progress" ||
          m.status === "completed"),
    );
    return [...ownerMatches].sort((a, b) => {
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [data?.matches]);

  const pendingIncomingCount = useMemo(
    () => incomingRequests.filter((m) => m.status === "requested").length,
    [incomingRequests],
  );

  // 2. My Requests (for I Need users: sent listing handshakes + unmatched open I Need posts)
  const sentListingRequests = useMemo(
    () => (data?.matches ?? []).filter((m) => m.role === "requester"),
    [data?.matches],
  );

  const openUnmatchedRequests = useMemo(() => {
    const matchedRequestIds = new Set(sentListingRequests.map((m) => m.request_id));
    return (data?.requests ?? []).filter(
      (r) =>
        !matchedRequestIds.has(r.id) &&
        r.status !== "completed" &&
        r.status !== "cancelled",
    );
  }, [data?.requests, sentListingRequests]);

  // 3. My Listings (your I Have items, excluding deleted/removed)
  const myListings = useMemo(
    () => (data?.listings ?? []).filter((l) => l.status !== "removed"),
    [data?.listings],
  );

  const myActivityHasAnything =
    incomingRequests.length > 0 ||
    sentListingRequests.length > 0 ||
    openUnmatchedRequests.length > 0 ||
    myListings.length > 0;

  const activeActivityBadge = useMemo(() => {
    const activeSent = sentListingRequests.filter(
      (m) => m.status === "requested" || m.status === "accepted" || m.status === "scheduled" || m.status === "in_progress",
    ).length;
    return pendingIncomingCount + activeSent + openUnmatchedRequests.length;
  }, [pendingIncomingCount, sentListingRequests, openUnmatchedRequests.length]);

  const notifications = data?.notifications ?? [];
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  const openNeedForChip = (override?: { category?: LinkCategory; resourceType?: string }) => {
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

  const handleNotificationClick = async (notif: LinkNotification) => {
    if (!notif.is_read) {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notif.id ? { ...n, is_read: true } : n,
        ),
      }));
      void markLinkNotificationRead({ data: { notificationId: notif.id } }).then(() => refresh());
    }
    setNotifOpen(false);
    if (notif.request_id) {
      focusMatchCard(notif.request_id);
    } else {
      triggerTabTransition("activity");
    }
    void overview.refetch();
  };

  const selectedChipLabel =
    QUICK_CATEGORIES.find((c) => c.id === selectedChip)?.label[lang] ?? "";

  const activeTabIndex = activeTab === "activity" ? 1 : 0;
  const swipeWidth = swipeContainerRef.current?.clientWidth || 360;
  const pillShiftPct = Math.max(
    0,
    Math.min(100, activeTabIndex * 100 - (dragOffsetPx / Math.max(swipeWidth, 1)) * 100),
  );
  const trackTransition =
    isDraggingTab || reducedMotion
      ? "none"
      : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
  const showBothPanels = isDraggingTab || isSlidingTab;

  return (
    <Screen>
      <div className="page-enter">
        {/* CLEAN HEADER — No Location Clutter, Crisp Notification Bell */}
        <TopBar
          title="Mitra Link"
          back="/home"
          action={
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                void overview.refetch();
              }}
              aria-label={lk("notificationsTitle", lang)}
              className="press relative grid size-9 shrink-0 place-items-center rounded-full border border-emerald-950/10 bg-white/90 text-[#14532d] shadow-xs transition-colors hover:bg-white dark:border-white/10 dark:bg-white/10 dark:text-emerald-300 md:border-transparent md:bg-muted md:text-foreground md:shadow-none md:hover:bg-muted/80"
            >
              <Bell className="size-4.5" />
              {unreadNotifCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-4.5 items-center justify-center rounded-full bg-emerald-600 px-1 py-0.2 font-sans text-[10px] font-bold leading-4 text-white tabular-nums shadow-xs">
                  {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                </span>
              )}
            </button>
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

          {/* SEGMENTED 2-TAB SWITCHER — Smooth Synchronized Sliding Pill */}
          <div
            className="relative grid grid-cols-2 rounded-2xl border border-slate-200/80 bg-slate-100/85 p-1 dark:border-white/10 dark:bg-white/[0.05]"
            role="tablist"
            aria-label="Mitra Link sections"
          >
            {/* GPU-accelerated sliding indicator pill synced to swipe drag */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-white shadow-xs dark:bg-card"
              style={{
                transform: `translate3d(${pillShiftPct}%, 0, 0)`,
                transition: trackTransition,
                willChange: "transform",
              }}
            />

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "nearby"}
              onClick={() => triggerTabTransition("nearby")}
              className={`press relative z-10 flex h-10 items-center justify-center gap-2 rounded-xl font-sans text-xs font-bold transition-colors sm:text-sm ${
                activeTab === "nearby"
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{lk("tabNearby", lang)}</span>
              {filteredDiscoverListings.length > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-500/12 px-1.5 py-0.5 font-sans text-[10px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
                  {filteredDiscoverListings.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "activity"}
              onClick={() => {
                triggerTabTransition("activity");
                void overview.refetch();
              }}
              className={`press relative z-10 flex h-10 items-center justify-center gap-2 rounded-xl font-sans text-xs font-bold transition-colors sm:text-sm ${
                activeTab === "activity"
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{lk("tabActivity", lang)}</span>
              {activeActivityBadge > 0 && (
                <span
                  className={`inline-flex min-w-5 items-center justify-center gap-1 rounded-full px-1.5 py-0.5 font-sans text-[10px] font-bold text-white tabular-nums ${
                    pendingIncomingCount > 0 ? "bg-amber-600" : "bg-emerald-600"
                  }`}
                >
                  {pendingIncomingCount > 0 && (
                    <span className="size-1.5 animate-pulse rounded-full bg-white" />
                  )}
                  {activeActivityBadge}
                </span>
              )}
            </button>
          </div>

          {/* BODY CONTENT — Zero Skeleton Flicker Once Loaded */}
          {!data && overview.isPending ? (
            <LinkNetworkSkeleton />
          ) : !data && overview.isError ? (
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
          ) : (
            /* WHATSAPP-STYLE HORIZONTAL SWIPEABLE TABS (Nearby <-> My Activity) */
            <div
              ref={swipeContainerRef}
              data-no-tab-swipe
              data-link-swipe-root
              onTouchStart={handleSwipeTouchStart}
              onTouchMove={handleSwipeTouchMove}
              onTouchEnd={finishSwipeGesture}
              onTouchCancel={finishSwipeGesture}
              className="overflow-hidden touch-pan-y"
            >
              <div
                className="flex w-[200%] items-start"
                style={{
                  transform: `translate3d(calc(${activeTabIndex * -50}% + ${dragOffsetPx}px), 0, 0)`,
                  transition: trackTransition,
                  willChange: "transform",
                }}
              >
                {/* PANEL 0: NEARBY (Includes Quick Category Chips) */}
                <div
                  role="tabpanel"
                  aria-hidden={activeTab !== "nearby"}
                  className={`w-1/2 shrink-0 space-y-4 ${
                    activeTab !== "nearby" && !showBothPanels
                      ? "pointer-events-none max-h-0 overflow-hidden"
                      : ""
                  }`}
                >
                  {/* QUICK CATEGORY CHIPS — Slides cleanly with Nearby */}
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

                  {filteredDiscoverListings.length === 0 ? (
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
                          href={whatsappInviteUrl(lang)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-5 font-sans text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300 sm:text-sm"
                        >
                          <Share2 className="size-4" />
                          <span>{lk("shareWhatsappCta", lang)}</span>
                        </a>
                      </div>

                      {selectedChip !== "all" && (data?.discoverListings.length ?? 0) > 0 && (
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
                            onSendRequest={() => setDirectRequestListing(listing)}
                            onViewAccepted={() => {
                              triggerTabTransition("activity");
                              void overview.refetch();
                            }}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                {/* PANEL 1: MY ACTIVITY */}
                <div
                  role="tabpanel"
                  aria-hidden={activeTab !== "activity"}
                  className={`w-1/2 shrink-0 ${
                    activeTab !== "activity" && !showBothPanels
                      ? "pointer-events-none max-h-0 overflow-hidden"
                      : ""
                  }`}
                >
                  {!myActivityHasAnything ? (
                    /* CLEAN EMPTY STATE FOR MY ACTIVITY */
                    <div className={`${CARD_SURFACE} p-6 text-center sm:p-8`}>
                      <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
                        <Handshake className="size-6" />
                      </div>
                      <h2 className="mt-3.5 font-display text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                        {lk("emptyActivityTitle", lang)}
                      </h2>
                      <p className="mx-auto mt-1.5 max-w-sm font-sans text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {lk("emptyActivitySub", lang)}
                      </p>
                      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                        <button
                          type="button"
                          onClick={() => openNeedForChip()}
                          className="press inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 font-sans text-xs font-semibold text-white"
                        >
                          <Plus className="size-4" />
                          <span>{lk("iNeed", lang)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openHaveForChip()}
                          className="press inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-5 font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          <Plus className="size-4" />
                          <span>{lk("iHave", lang)}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* CLEAN 3-SECTION MY ACTIVITY (Zero "Matches" / Duplicate "Done" Clutter) */
                    <div className="space-y-5">
                      {/* 1. INCOMING REQUESTS (For I Have Owners) */}
                      {incomingRequests.length > 0 && (
                        <section className="space-y-2.5">
                          <div className="flex items-center justify-between px-1">
                            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-foreground sm:text-base">
                              <BellRing className="size-4 text-amber-600 dark:text-amber-400" />
                              <span>{lk("incomingRequestsTitle", lang)}</span>
                            </h2>
                            <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 font-sans text-xs font-bold text-amber-700 tabular-nums dark:bg-amber-500/20 dark:text-amber-300">
                              {incomingRequests.length}
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {incomingRequests.map((match) => (
                              <IncomingRequestCard
                                key={match.id}
                                match={match}
                                userId={user?.id}
                                highlighted={highlightedId === match.id}
                                onChanged={refresh}
                              />
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 2. MY REQUESTS (Sent Listing Requests + Open Unmatched I Need Posts) */}
                      {(sentListingRequests.length > 0 || openUnmatchedRequests.length > 0) && (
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

                          <div className="space-y-2.5">
                            {sentListingRequests.map((match) => (
                              <SentRequestCard
                                key={match.id}
                                match={match}
                                userId={user?.id}
                                highlighted={highlightedId === match.id}
                                onBrowseNearby={() => triggerTabTransition("nearby")}
                                onChanged={refresh}
                              />
                            ))}

                            {openUnmatchedRequests.map((request) => (
                              <OpenNeedRequestCard
                                key={request.id}
                                request={request}
                                userId={user?.id ?? ""}
                                onOpenMatches={() => setMatchSheet({ requestId: request.id })}
                                onChanged={refresh}
                              />
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 3. MY LISTINGS (Your I Have Items — Simple Available/Paused Toggle + Delete) */}
                      {myListings.length > 0 && (
                        <section className="space-y-2.5">
                          <div className="flex items-center justify-between px-1">
                            <h2 className="font-display text-sm font-bold text-foreground sm:text-base">
                              {lk("myListings", lang)}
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

                          <div className="grid gap-3 sm:grid-cols-2">
                            {myListings.map((listing) => (
                              <MyListingCard
                                key={listing.id}
                                listing={listing}
                                userId={user?.id}
                                onChanged={refresh}
                              />
                            ))}
                          </div>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              </div>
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
              onSubmitOptimistic={(payload, optimisticRequest) =>
                createRequestMutation.mutate({ payload, optimisticRequest })
              }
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
              onSubmitOptimistic={(payload, optimisticListing) =>
                createListingMutation.mutate({ payload, optimisticListing })
              }
            />
          )}
        </ModalSheet>

        {/* QUICK 1-TAP SEND REQUEST SHEET (From Nearby Card) */}
        <ModalSheet
          open={Boolean(directRequestListing)}
          onClose={() => setDirectRequestListing(null)}
          title={lk("sendRequest", lang)}
          {...(directRequestListing?.name ? { subtitle: directRequestListing.name } : {})}
          paddedBody={false}
        >
          {directRequestListing && (
            <QuickSendRequestForm
              listing={directRequestListing}
              onSubmitOptimistic={(neededDate, note) =>
                directRequestMutation.mutate({
                  listing: directRequestListing,
                  neededDate,
                  note,
                })
              }
            />
          )}
        </ModalSheet>

        {/* INSTANT MATCHES SHEET (After I Need or View Matches) */}
        <ModalSheet
          open={Boolean(matchSheet)}
          onClose={() => setMatchSheet(null)}
          title={lk("matchSuggestions", lang)}
        >
          {matchSheet && (
            <MatchPanel
              requestId={matchSheet.requestId}
              initialData={matchSheet.initialData}
              onChanged={refresh}
            />
          )}
        </ModalSheet>

        {/* NOTIFICATIONS DRAWER / SHEET */}
        <ModalSheet
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          title={lk("notificationsTitle", lang)}
        >
          <NotificationsSheetBody
            notifications={notifications}
            unreadCount={unreadNotifCount}
            onSelect={(notif) => void handleNotificationClick(notif)}
            onMarkAllRead={() => {
              patchLinkOverview(queryClient, user?.id, (prev) => ({
                ...prev,
                notifications: prev.notifications.map((n) => ({ ...n, is_read: true })),
              }));
              void markAllLinkNotificationsRead().then(() => refresh());
            }}
          />
        </ModalSheet>
      </div>
    </Screen>
  );
}

/* --------------------- privacy-first nearby listing card ------------------ */

function NearbyListingCard({
  listing,
  onSendRequest,
  onViewAccepted,
}: {
  listing: LinkOverview["discoverListings"][number];
  onSendRequest: () => void;
  onViewAccepted: () => void;
}) {
  const { lang } = useLang();
  const Icon = categoryIconFor(listing.resource_type, listing.category);
  const rateText = priceLine(listing.pricing_model, listing.price, lang);
  const availText = `${formatShortDate(listing.available_from)} – ${formatShortDate(listing.available_to)}`;
  const cleanDesc = unpackSmartText(listing.description).visibleText;

  const isPending = listing.existingRequestStatus === "requested";
  const isAccepted =
    listing.existingRequestStatus === "accepted" ||
    listing.existingRequestStatus === "scheduled" ||
    listing.existingRequestStatus === "in_progress";

  return (
    <article className={`${CARD_SURFACE} flex h-full flex-col justify-between overflow-hidden p-4`}>
      <div>
        {listing.photoUrls[0] && (
          <img
            src={listing.photoUrls[0]}
            alt={listing.name}
            loading="lazy"
            className="mb-3 h-36 w-full rounded-2xl object-cover"
          />
        )}

        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
            <Icon className="size-5" />
          </span>

          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 break-words font-display text-sm font-extrabold leading-snug text-foreground">
              {listing.name}
            </h3>
            <p className="mt-0.5 truncate font-sans text-xs text-muted-foreground">
              {typeLabel(listing.resource_type, lang)}
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex items-baseline justify-between gap-2 border-t border-border/60 pt-3">
          <p className="font-display text-base font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
            {rateText}
          </p>

          <p className="flex items-center gap-1 font-sans text-xs text-muted-foreground tabular-nums">
            <CalendarDays className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{availText}</span>
          </p>
        </div>

        {cleanDesc && (
          <p className="mt-2 line-clamp-2 font-sans text-xs leading-relaxed text-muted-foreground">
            {cleanDesc}
          </p>
        )}
      </div>

      {/* Single Privacy-First Primary Action (No Phone Exposed Before Acceptance) */}
      <div className="mt-4">
        {isPending ? (
          <button
            type="button"
            disabled
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 font-sans text-xs font-semibold text-amber-800 dark:text-amber-200"
          >
            <Clock3 className="size-3.5" />
            <span>{lk("requestedPending", lang)}</span>
          </button>
        ) : isAccepted ? (
          <button
            type="button"
            onClick={onViewAccepted}
            className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3 font-sans text-xs font-semibold text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="size-3.5" />
            <span>{lk("acceptedView", lang)}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSendRequest}
            className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-sans text-xs font-bold text-white shadow-2xs transition-colors hover:bg-emerald-700"
          >
            <Handshake className="size-3.5" />
            <span>{lk("sendRequest", lang)}</span>
          </button>
        )}
      </div>
    </article>
  );
}

/* --------------------- 1. incoming request card (owner) ------------------- */

function IncomingRequestCard({
  match,
  userId,
  highlighted,
  onChanged,
}: {
  match: LinkOverview["matches"][number];
  userId?: string | undefined;
  highlighted: boolean;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const Icon = categoryIconFor(match.resource_type, match.category);
  const title = match.listing_name ?? typeLabel(match.resource_type, lang);
  const requesterName = match.counterpart_name || "Farmer";
  const requesterPhone = match.counterpart_phone;
  const formattedPhone = requesterPhone ? formatIndianPhoneDisplay(requesterPhone) : null;
  const parsedNote = unpackSmartText(match.request_note);
  const isPending = match.status === "requested";
  const isAccepted =
    match.status === "accepted" ||
    match.status === "scheduled" ||
    match.status === "in_progress";
  const isCompleted = match.status === "completed";

  const update = useMutation({
    mutationFn: (status: "accepted" | "declined" | "completed") =>
      updateMatchStatus({ data: { matchId: match.id, status } }),
    onMutate: async (status) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const nextStatus = status === "declined" ? ("rejected" as const) : status;
      const previous = patchLinkOverview(queryClient, userId, (prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === match.id ? { ...m, status: nextStatus } : m,
        ),
      }));
      toast.success(
        status === "accepted"
          ? "Request accepted — contact unlocked!"
          : status === "declined"
            ? "Request declined."
            : "Marked completed.",
      );
      return { previous };
    },
    onError: (err: Error, _status, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  const remove = useMutation({
    mutationFn: () => deleteLinkMatch({ data: { matchId: match.id } }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const previous = patchLinkOverview(queryClient, userId, (prev) => ({
        ...prev,
        matches: prev.matches.filter((m) => m.id !== match.id),
        notifications: prev.notifications.filter((n) => n.request_id !== match.id),
      }));
      toast.success("Request removed from both sides.");
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  const busy = update.isPending || remove.isPending;

  const waText = `Hi ${requesterName}, I accepted your ${title} request${match.needed_date ? ` for ${formatShortDate(match.needed_date)}` : ""} on MarketMitra Mitra Link.`;

  return (
    <article
      data-match-id={match.id}
      className={`${CARD_SURFACE} border-l-4 p-4 transition-shadow ${
        isPending
          ? "border-l-amber-500 bg-amber-500/[0.03] dark:bg-amber-500/[0.05]"
          : isCompleted
            ? "border-l-border"
            : "border-l-emerald-500"
      } ${highlighted ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-background" : ""}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-2xl ${
            isPending
              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              : isCompleted
                ? "bg-muted text-muted-foreground"
                : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
          }`}
        >
          <Icon className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-display text-sm font-extrabold text-foreground">
              {title}
            </h3>

            <span
              className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-sans text-[11px] font-bold ${
                isPending
                  ? "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                  : isCompleted
                    ? "bg-muted text-muted-foreground"
                    : "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
              }`}
            >
              {isPending ? "Pending" : isCompleted ? "Completed" : "Accepted"}
            </span>
          </div>

          <p className="mt-1 font-sans text-xs font-semibold text-foreground">
            {requesterName}
            {formattedPhone && (
              <span className="ml-1.5 font-medium text-muted-foreground tabular-nums">
                · {formattedPhone}
              </span>
            )}
          </p>

          {match.needed_date && (
            <p className="mt-0.5 flex items-center gap-1.5 font-sans text-xs text-muted-foreground tabular-nums">
              <CalendarDays className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Needed {formatRequestDate(match.needed_date)}</span>
            </p>
          )}

          {parsedNote.visibleText && (
            <p className="mt-1.5 line-clamp-2 font-sans text-xs text-muted-foreground">
              {parsedNote.visibleText}
            </p>
          )}
        </div>
      </div>

      {/* Pending: Accept / Decline */}
      {isPending && (
        <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => update.mutate("accepted")}
            className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-sans text-xs font-bold text-white shadow-2xs transition-colors hover:bg-emerald-700 disabled:opacity-60"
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
            disabled={busy}
            onClick={() => update.mutate("declined")}
            className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:opacity-60"
          >
            <X className="size-4" />
            <span>{lk("decline", lang)}</span>
          </button>
        </div>
      )}

      {/* Accepted: Call + WhatsApp + Mark Completed + Remove */}
      {isAccepted && (
        <div className="mt-3.5 space-y-2 border-t border-border/60 pt-3">
          {requesterPhone && (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={`tel:${requesterPhone}`}
                className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-sans text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
              >
                <Phone className="size-3.5" />
                <span>{lk("call", lang)}</span>
              </a>

              <a
                href={whatsappDirectUrl(requesterPhone, waText)}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <MessageCircle className="size-3.5" />
                <span>{lk("whatsapp", lang)}</span>
              </a>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => update.mutate("completed")}
              className="press inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-background/70 px-3 font-sans text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-55"
            >
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{lk("markCompleted", lang)}</span>
            </button>

            {!confirmRemove ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
                aria-label={lk("delete", lang)}
                className="press inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-destructive/25 bg-destructive/5 px-3 font-sans text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-55"
              >
                <Trash2 className="size-3.5" />
                <span>{lk("delete", lang)}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => remove.mutate()}
                className="press inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-destructive px-3 font-sans text-xs font-bold text-destructive-foreground disabled:opacity-55"
              >
                {remove.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Confirm"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Completed: Clean Remove button (revokes contact visibility from both sides) */}
      {isCompleted && (
        <div className="mt-3 flex justify-end border-t border-border/60 pt-2.5">
          {!confirmRemove ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmRemove(true)}
              className="press inline-flex h-8.5 items-center justify-center gap-1.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 font-sans text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-55"
            >
              <Trash2 className="size-3.5" />
              <span>{lk("delete", lang)}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => remove.mutate()}
              className="press inline-flex h-8.5 items-center justify-center gap-1 rounded-xl bg-destructive px-3 font-sans text-xs font-bold text-destructive-foreground disabled:opacity-55"
            >
              {remove.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Confirm"}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

/* --------------------- 2A. sent listing request card ---------------------- */

function SentRequestCard({
  match,
  userId,
  highlighted,
  onBrowseNearby,
  onChanged,
}: {
  match: LinkOverview["matches"][number];
  userId?: string | undefined;
  highlighted: boolean;
  onBrowseNearby: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const Icon = categoryIconFor(match.resource_type, match.category);
  const title = match.listing_name ?? typeLabel(match.resource_type, lang);
  const isPending = match.status === "requested";
  const isAccepted =
    match.status === "accepted" ||
    match.status === "scheduled" ||
    match.status === "in_progress";
  const isDeclined = match.status === "rejected" || match.status === "cancelled";

  const remove = useMutation({
    mutationFn: () => deleteLinkMatch({ data: { matchId: match.id } }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const previous = patchLinkOverview(queryClient, userId, (prev) => ({
        ...prev,
        matches: prev.matches.filter((m) => m.id !== match.id),
        notifications: prev.notifications.filter((n) => n.request_id !== match.id),
        discoverListings: prev.discoverListings.map((item) =>
          item.id === match.listing_id ? { ...item, existingRequestStatus: null } : item,
        ),
      }));
      toast.success(lk("toastReqDeleted", lang));
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  const ownerPhone = isAccepted ? match.counterpart_phone : null;
  const formattedOwnerPhone = ownerPhone ? formatIndianPhoneDisplay(ownerPhone) : null;
  const ownerName = match.counterpart_name || "Machine Owner";
  const waText = `Hi ${ownerName}, connecting regarding my accepted ${title} request${match.needed_date ? ` for ${formatShortDate(match.needed_date)}` : ""} on MarketMitra Mitra Link.`;

  const pill = isPending
    ? {
        label: "Pending",
        cls: "bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
      }
    : isAccepted
      ? {
          label: "Accepted",
          cls: "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
        }
      : isDeclined
        ? {
            label: "Declined",
            cls: "bg-muted text-muted-foreground",
          }
        : {
            label: "Completed",
            cls: "bg-muted text-muted-foreground",
          };

  return (
    <article
      data-match-id={match.id}
      className={`${CARD_SURFACE} p-4 transition-shadow ${
        highlighted ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-background" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
          <Icon className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-display text-sm font-extrabold text-foreground">
              {title}
            </h3>

            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-sans text-[11px] font-semibold ${pill.cls}`}
              >
                {pill.label}
              </span>

              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => setConfirmDelete(true)}
                  aria-label={lk("delete", lang)}
                  title={lk("delete", lang)}
                  className="press grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-55"
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate()}
                  className="press inline-flex h-7 items-center rounded-lg bg-destructive px-2 font-sans text-[11px] font-bold text-destructive-foreground disabled:opacity-55"
                >
                  {remove.isPending ? <Loader2 className="size-3 animate-spin" /> : "Remove"}
                </button>
              )}
            </div>
          </div>

          {match.needed_date && (
            <p className="mt-0.5 font-sans text-xs text-muted-foreground tabular-nums">
              {formatRequestDate(match.needed_date)}
            </p>
          )}

          {isPending && (
            <p className="mt-1 font-sans text-xs text-muted-foreground">
              Waiting for owner to accept — phone unlocks automatically once accepted.
            </p>
          )}
        </div>
      </div>

      {/* ONLY WHEN ACCEPTED: Unlock Owner Name + Mobile Number + Call / WhatsApp */}
      {isAccepted && (
        <div className="mt-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-sans text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {ownerName}
              </p>
              {formattedOwnerPhone && (
                <p className="font-sans text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {formattedOwnerPhone}
                </p>
              )}
            </div>
          </div>

          {ownerPhone && (
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <a
                href={`tel:${ownerPhone}`}
                className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-sans text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
              >
                <Phone className="size-3.5" />
                <span>{lk("call", lang)}</span>
              </a>

              <a
                href={whatsappDirectUrl(ownerPhone, waText)}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl border border-emerald-600/35 bg-white px-3 font-sans text-xs font-semibold text-emerald-700 dark:bg-card dark:text-emerald-300"
              >
                <MessageCircle className="size-3.5" />
                <span>{lk("whatsapp", lang)}</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Declined: Let farmer easily pick another nearby listing */}
      {isDeclined && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
          <span className="font-sans text-xs text-muted-foreground">
            Try another available owner nearby.
          </span>
          <button
            type="button"
            onClick={onBrowseNearby}
            className="press shrink-0 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            Browse Nearby
          </button>
        </div>
      )}
    </article>
  );
}

/* --------------------- 2B. open unmatched I Need post --------------------- */

function OpenNeedRequestCard({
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
  const queryClient = useQueryClient();
  const Icon = categoryIconFor(request.resource_type, request.category);
  const parsedNote = unpackSmartText(request.note);
  const displayTitle = parsedNote.title ?? typeLabel(request.resource_type, lang);
  const older = isRequestOlderThan14Days(request);

  const renew = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("link_requests")
        .update({ needed_date: todayIsoDate(), status: "searching" } as never)
        .eq("id", request.id)
        .eq("requester_id", userId);
      if (error) throw new Error(error.message);
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const today = todayIsoDate();
      const previous = patchLinkOverview(queryClient, userId, (prev) => ({
        ...prev,
        requests: prev.requests.map((r) =>
          r.id === request.id ? { ...r, needed_date: today, status: "searching" as const } : r,
        ),
      }));
      toast.success(lk("toastReqRenewed", lang));
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  const remove = useMutation({
    mutationFn: () => deleteLinkRequest({ data: { requestId: request.id } }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const previous = patchLinkOverview(queryClient, userId, (prev) => ({
        ...prev,
        requests: prev.requests.filter((r) => r.id !== request.id),
      }));
      toast.success(lk("toastReqDeleted", lang));
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  return (
    <article className={`${CARD_SURFACE} p-4`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
          <Icon className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-display text-sm font-extrabold text-foreground">
              {displayTitle}
            </span>
            {older && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 font-sans text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                <Clock3 className="size-2.5" />
                {lk("olderRequest", lang)}
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate font-sans text-xs text-muted-foreground tabular-nums">
            {formatRequestDate(request.needed_date)}
            {parsedNote.visibleText ? ` · ${parsedNote.visibleText}` : ""}
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2.5 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground">
          Searching
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        <button
          type="button"
          onClick={onOpenMatches}
          className="press inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
        >
          <Search className="size-3.5" />
          <span>{lk("viewMatches", lang)}</span>
        </button>

        {older && (
          <button
            type="button"
            disabled={renew.isPending || remove.isPending}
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

        <button
          type="button"
          disabled={renew.isPending || remove.isPending}
          onClick={() => remove.mutate()}
          className="press ml-auto inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 font-sans text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-55"
        >
          {remove.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Trash2 className="size-3.5" />
          )}
          <span>{lk("delete", lang)}</span>
        </button>
      </div>
    </article>
  );
}

/* --------------------- 3. my listing card (simple toggle) ----------------- */

function MyListingCard({
  listing,
  userId,
  onChanged,
}: {
  listing: LinkOverview["listings"][number];
  userId?: string | undefined;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const Icon = categoryIconFor(listing.resource_type, listing.category);
  const isAvailable = listing.status === "available";
  const availText = `${formatShortDate(listing.available_from)} – ${formatShortDate(listing.available_to)}`;

  const toggleStatus = useMutation({
    mutationFn: async (
      nextAvailable: boolean,
    ): Promise<{ ok: true; id: string; status: "available" | "unavailable" }> =>
      nextAvailable
        ? resumeLinkListing({ data: { listingId: listing.id } })
        : pauseLinkListing({ data: { listingId: listing.id } }),
    onMutate: async (nextAvailable) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const nextStatus = nextAvailable ? ("available" as const) : ("unavailable" as const);
      const previous = patchLinkOverview(queryClient, userId, (prev) => ({
        ...prev,
        listings: prev.listings.map((item) =>
          item.id === listing.id ? { ...item, status: nextStatus } : item,
        ),
      }));
      toast.success(nextAvailable ? lk("toastResumed", lang) : lk("toastPaused", lang));
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  const remove = useMutation({
    mutationFn: () => removeLinkListing({ data: { listingId: listing.id } }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(userId) });
      const previous = patchLinkOverview(queryClient, userId, (prev) => {
        const droppedMatchIds = new Set(
          prev.matches.filter((m) => m.listing_id === listing.id).map((m) => m.id),
        );
        return {
          ...prev,
          listings: prev.listings.filter((item) => item.id !== listing.id),
          matches: prev.matches.filter((m) => m.listing_id !== listing.id),
          notifications: prev.notifications.filter(
            (n) => !n.request_id || !droppedMatchIds.has(n.request_id),
          ),
        };
      });
      toast.success(lk("toastRemoved", lang));
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, userId, ctx?.previous);
      toast.error(err.message);
    },
    onSettled: () => onChanged(),
  });

  const busy = toggleStatus.isPending || remove.isPending;

  return (
    <article className={`${CARD_SURFACE} flex h-full flex-col justify-between overflow-hidden p-4`}>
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

              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-sans text-[11px] font-semibold ${
                  isAvailable
                    ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                }`}
              >
                {isAvailable ? lk("available", lang) : lk("paused", lang)}
              </span>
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

      {/* Simple Available/Paused Toggle + Delete */}
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => toggleStatus.mutate(!isAvailable)}
          className={`press inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 font-sans text-xs font-semibold transition-colors disabled:opacity-55 ${
            isAvailable
              ? "border-border bg-background/80 text-foreground hover:border-amber-500/40"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {toggleStatus.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : isAvailable ? (
            <Pause className="size-3.5" />
          ) : (
            <Play className="size-3.5" />
          )}
          <span>{isAvailable ? "Pause" : "Make Available"}</span>
        </button>

        {!confirmDelete ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className="press inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-destructive/25 bg-destructive/5 px-3 font-sans text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-55"
          >
            <Trash2 className="size-3.5" />
            <span>{lk("delete", lang)}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => remove.mutate()}
            className="press inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-destructive px-3 font-sans text-xs font-bold text-destructive-foreground disabled:opacity-55"
          >
            {remove.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Confirm"}
          </button>
        )}
      </div>
    </article>
  );
}

/* ------------------ quick send request sheet (nearby card) ---------------- */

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

function QuickSendRequestForm({
  listing,
  onSubmitOptimistic,
}: {
  listing: LinkOverview["discoverListings"][number];
  onSubmitOptimistic: (neededDate: string, note: string | null) => void;
}) {
  const { lang } = useLang();
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [neededDate, setNeededDate] = useState(todayIsoDate());
  const [note, setNote] = useState("");

  const selectDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === "today") setNeededDate(todayIsoDate());
    else if (preset === "tomorrow") setNeededDate(addDaysIsoDate(1));
    else if (preset === "this_week") setNeededDate(addDaysIsoDate(3));
  };

  const handleSubmit = () => {
    if (!neededDate) return;
    onSubmitOptimistic(neededDate, note.trim() || null);
  };

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-extrabold text-foreground">
              {listing.name}
            </p>
            <p className="font-sans text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {priceLine(listing.pricing_model, listing.price, lang)}
            </p>
          </div>
          <span className="shrink-0 font-sans text-[11px] font-medium text-muted-foreground tabular-nums">
            {formatShortDate(listing.available_from)} – {formatShortDate(listing.available_to)}
          </span>
        </div>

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
              className={`${inputClass} mt-2.5`}
            />
          )}
        </div>

        <Field label={lk("noteOpt", lang)}>
          <input
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. 2 acres morning slot"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="shrink-0 border-t border-border/60 bg-white/95 px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:bg-card/95 sm:px-6 sm:pb-4">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!neededDate}
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-sans text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-55"
        >
          <Handshake className="size-4" />
          <span>{lk("sendRequest", lang)}</span>
        </button>
      </div>
    </>
  );
}

/* -------------------------------- I NEED --------------------------------- */

function NeedForm({
  initialResourceType,
  onSubmitOptimistic,
}: {
  initialCategory?: LinkCategory | undefined;
  initialResourceType?: string | undefined;
  onSubmitOptimistic: (
    payload: CreateRequestPayload,
    optimisticRequest: LinkRequest,
  ) => void;
}) {
  const { lang } = useLang();
  const { user } = useAuth();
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

  const handleSubmit = () => {
    const effectiveResourceType = isMandiRide ? "mandi_ride" : selectedItem.resourceType;
    const effectiveQty =
      isMandiRide && mandiQuintals
        ? Number(mandiQuintals)
        : quantity
          ? Number(quantity)
          : null;
    const mandiSummary = isMandiRide
      ? [
          targetMandi.trim() ? `To ${targetMandi.trim()}` : null,
          mandiQuintals ? `${mandiQuintals} quintal` : null,
          note.trim() || null,
        ]
          .filter(Boolean)
          .join(" · ")
      : note.trim();

    const payload: CreateRequestPayload = {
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
    };

    const nowIso = new Date().toISOString();
    const optimisticNote = isOther && customText.trim()
      ? [customText.trim(), mandiSummary || null].filter(Boolean).join(" · ")
      : mandiSummary || null;

    const optimisticRequest: LinkRequest = {
      id: `temp-req-${Date.now()}`,
      requester_id: user?.id ?? "",
      category: payload.category,
      resource_type: payload.resource_type,
      needed_date: payload.needed_date,
      time_from: null,
      time_to: null,
      quantity: payload.quantity ?? null,
      note: optimisticNote,
      state: payload.state ?? null,
      district: payload.district ?? null,
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      budget_mode: payload.budget_mode,
      budget_min: payload.budget_min ?? null,
      budget_max: payload.budget_max ?? null,
      budget_unit: payload.budget_unit ?? null,
      status: "searching",
      created_at: nowIso,
      updated_at: nowIso,
    };

    onSubmitOptimistic(payload, optimisticRequest);
  };

  const canSubmit =
    Boolean(neededDate) && (!isOther || customText.trim().length >= 2);

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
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

          {isOther && (
            <div className="mt-2.5 flex items-center gap-2 rounded-2xl border border-emerald-500/45 bg-card pl-3.5 pr-1.5 shadow-2xs focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/15">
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
                className={`press grid size-8.5 shrink-0 place-items-center rounded-xl transition-colors ${
                  listening
                    ? "animate-pulse bg-destructive text-white"
                    : "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                }`}
              >
                {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
            </div>
          )}

          {isTransport && (
            <div className="mt-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-sans text-xs font-bold text-foreground">
                    Share Mandi Ride (split transport cost)
                  </p>
                  <p className="font-sans text-[11px] text-muted-foreground">
                    Share spare quintal space to an APMC mandi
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
                    placeholder="Target APMC (e.g. Rahata)"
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

        <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20">
          <button
            type="button"
            onClick={() => setShowOptional((v) => !v)}
            aria-expanded={showOptional}
            className="press flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <span>+ Add budget or note (optional)</span>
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

      <div className="shrink-0 border-t border-border/60 bg-white/95 px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:bg-card/95 sm:px-6 sm:pb-4">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-sans text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-55"
        >
          <Plus className="size-4" />
          <span>{lk("createRequest", lang)}</span>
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
  {
    id: "per_acre",
    label: { en: "Per Acre", mr: "प्रति एकर", hi: "प्रति एकड़" },
    suffix: { en: "/ acre", mr: "/ एकर", hi: "/ एकड़" },
  },
  {
    id: "per_day",
    label: { en: "Per Day", mr: "प्रति दिवस", hi: "प्रति दिन" },
    suffix: { en: "/ day", mr: "/ दिवस", hi: "/ दिन" },
  },
  {
    id: "negotiable",
    label: { en: "Negotiable", mr: "बोलणी करून", hi: "बातचीत से" },
    suffix: { en: "", mr: "", hi: "" },
  },
];

function HaveForm({
  verified,
  initialResourceType,
  onSubmitOptimistic,
}: {
  verified: boolean;
  initialCategory?: LinkCategory | undefined;
  initialResourceType?: string | undefined;
  onSubmitOptimistic: (
    payload: CreateListingPayload,
    optimisticListing: LinkOverview["listings"][number],
  ) => void;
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

    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, remaining)) {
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

        setPhotos((prev) => [...prev, { path, preview: URL.createObjectURL(file) }]);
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
      toast.error(`Could not remove photo: ${error.message}`);
      return;
    }
    setPhotos((prev) => {
      const removed = prev.find((p) => p.path === path);
      if (removed) URL.revokeObjectURL(removed.preview);
      return prev.filter((p) => p.path !== path);
    });
  };

  const handleSubmit = () => {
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

    const payload: CreateListingPayload = {
      category: selectedItem.category,
      resource_type: effectiveResourceType,
      name: effectiveName,
      description: effectiveDesc || null,
      custom_text: isOther ? customText.trim() || null : null,
      condition: condition.trim() || null,
      pricing_model: pricingModel,
      price: isNegotiable ? null : price ? Number(price) : null,
      negotiable: isNegotiable,
      quantity:
        isMandiRide && spareQuintals
          ? Number(spareQuintals)
          : quantity
            ? Number(quantity)
            : null,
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
    };

    const nowIso = new Date().toISOString();
    const optimisticListing: LinkOverview["listings"][number] = {
      id: `temp-listing-${Date.now()}`,
      owner_id: user?.id ?? "",
      category: payload.category,
      resource_type: payload.resource_type,
      name: payload.name,
      description: payload.description ?? null,
      condition: payload.condition ?? null,
      pricing_model: payload.pricing_model,
      price: payload.price ?? null,
      negotiable: payload.negotiable,
      quantity: payload.quantity ?? null,
      unit: payload.unit ?? null,
      service_area: payload.service_area ?? null,
      state: payload.state ?? null,
      district: payload.district ?? null,
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      available_from: payload.available_from,
      available_to: payload.available_to,
      terms: payload.terms ?? null,
      status: "available",
      last_confirmed_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      photoUrls: photos.map((photo) => photo.preview),
    };

    onSubmitOptimistic(payload, optimisticListing);
  };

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
    !uploading;

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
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

          {isOther && (
            <div className="mt-2.5 flex items-center gap-2 rounded-2xl border border-emerald-500/45 bg-card pl-3.5 pr-1.5 shadow-2xs focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/15">
              <input
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                maxLength={240}
                autoFocus
                placeholder="Type what you are sharing (e.g., 5 onion labour, drip pipes, mandi tempo)"
                aria-label="Describe what you are sharing"
                className="h-11 w-full bg-transparent font-sans text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
              />
              <button
                type="button"
                onClick={toggleListening}
                aria-label={listening ? "Stop voice input" : "Speak what you are sharing"}
                className={`press grid size-8.5 shrink-0 place-items-center rounded-xl transition-colors ${
                  listening
                    ? "animate-pulse bg-destructive text-white"
                    : "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                }`}
              >
                {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
            </div>
          )}

          {isTransport && (
            <div className="mt-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-sans text-xs font-bold text-foreground">
                    Share Mandi Ride (spare APMC space)
                  </p>
                  <p className="font-sans text-[11px] text-muted-foreground">
                    Split transport cost with farmers heading to the same APMC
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
                    placeholder="Going to APMC (e.g. Rahata)"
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

        <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20">
          <button
            type="button"
            onClick={() => setShowOptional((v) => !v)}
            aria-expanded={showOptional}
            className="press flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left font-sans text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <span>+ Add photos, dates or details (optional)</span>
            <ChevronDown
              className={`size-4 shrink-0 transition-transform duration-200 ${
                showOptional ? "rotate-180" : ""
              }`}
            />
          </button>

          {showOptional && (
            <div className="space-y-3.5 border-t border-border/60 px-3.5 pb-3.5 pt-3">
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

      <div className="shrink-0 border-t border-border/60 bg-white/95 px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:bg-card/95 sm:px-6 sm:pb-4">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-sans text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-55"
        >
          <Plus className="size-4" />
          <span>{lk("shareResourceCta", lang)}</span>
        </button>
      </div>
    </>
  );
}

/* --------------------- instant match results sheet ------------------------ */

function MatchPanel({
  requestId,
  initialData,
  onChanged,
}: {
  requestId: string;
  initialData?: { request: LinkRequest; candidates: LinkMatchCandidate[] } | null | undefined;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  const matches = useQuery({
    queryKey: ["link-matches", requestId, user?.id],
    queryFn: () => getRequestMatches({ data: { requestId } }),
    ...(initialData ? { initialData } : {}),
  });

  const send = useMutation({
    mutationFn: (candidate: LinkMatchCandidate) =>
      createMatchRequest({ data: { requestId, listingId: candidate.listing.id } }),
    onMutate: async (candidate) => {
      const listingId = candidate.listing.id;
      setSentIds((prev) => ({ ...prev, [listingId]: true }));
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const tempMatchId = `temp-match-${Date.now()}`;
      const optimisticMatch: LinkOverview["matches"][number] = {
        id: tempMatchId,
        request_id: requestId,
        listing_id: listingId,
        status: "requested",
        role: "requester",
        listing_name: candidate.listing.name,
        category: candidate.listing.category,
        resource_type: candidate.listing.resource_type,
        needed_date: matches.data?.request?.needed_date ?? todayIsoDate(),
        request_note: matches.data?.request?.note ?? null,
        counterpart_name: candidate.providerName,
        counterpart_location: candidate.listing.service_area ?? candidate.listing.district ?? null,
        counterpart_phone: null,
        created_at: new Date().toISOString(),
      };
      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        discoverListings: prev.discoverListings.map((item) =>
          item.id === listingId
            ? { ...item, existingRequestStatus: "requested" as const }
            : item,
        ),
        matches: [optimisticMatch, ...prev.matches],
      }));
      toast.success(lk("toastMatchSent", lang));
      return { previous, listingId, tempMatchId };
    },
    onSuccess: (res, _candidate, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === ctx?.tempMatchId ? { ...m, id: res.id } : m,
        ),
      }));
      void matches.refetch();
      onChanged();
    },
    onError: (error: Error, _candidate, ctx) => {
      if (ctx?.listingId) {
        setSentIds((prev) => {
          const next = { ...prev };
          delete next[ctx.listingId];
          return next;
        });
      }
      restoreLinkOverview(queryClient, user?.id, ctx?.previous);
      toast.error(error.message);
    },
  });

  const request = matches.data?.request;
  const parsedNote = unpackSmartText(request?.note);
  const requestTitle = request
    ? parsedNote.title ?? typeLabel(request.resource_type, lang)
    : "";

  const whatsappGroupMessage = useMemo(() => {
    if (!request) return "";
    const dateStr = formatRequestDate(request.needed_date);
    return `Hi! I need ${requestTitle} on ${dateStr}${parsedNote.visibleText ? ` (${parsedNote.visibleText})` : ""}. Please reply if available in our taluka — posted on MarketMitra Mitra Link.`;
  }, [request, requestTitle, parsedNote.visibleText]);

  return (
    <div className="space-y-3.5">
      {request && (
        <p className="rounded-xl bg-muted/50 px-3 py-2 font-sans text-xs font-medium text-muted-foreground tabular-nums">
          {requestTitle} · {formatRequestDate(request.needed_date)}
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
            We&apos;re watching your taluka — we&apos;ll notify you as soon as a match posts
          </p>

          <p className="mt-1.5 font-sans text-xs text-muted-foreground">
            Your request stays active. Need it faster? Ask your village WhatsApp group:
          </p>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappGroupMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="press mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 font-sans text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 sm:text-sm"
          >
            <MessageCircle className="size-4" />
            <span>Ask Village WhatsApp Group</span>
          </a>
        </div>
      ) : (
        <div className="space-y-3">
          {matches.data.candidates.map((candidate) => {
            const { listing } = candidate;
            const Icon = categoryIconFor(listing.resource_type, listing.category);
            const alreadyRequested =
              Boolean(sentIds[listing.id]) ||
              candidate.existingMatch?.status === "requested";
            const alreadyAccepted =
              candidate.existingMatch?.status === "accepted" ||
              candidate.existingMatch?.status === "scheduled" ||
              candidate.existingMatch?.status === "in_progress";

            return (
              <div
                key={listing.id}
                className="rounded-2xl border border-border bg-card p-3.5"
              >
                <div className="flex items-start gap-3">
                  {listing.photoUrls[0] ? (
                    <img
                      src={listing.photoUrls[0]}
                      alt={listing.name}
                      className="size-16 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <Icon className="size-5" />
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-extrabold text-foreground">
                      {listing.name}
                    </p>
                    <p className="mt-0.5 font-display text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {priceLine(listing.pricing_model, listing.price, lang)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 font-sans text-[11px] text-muted-foreground tabular-nums">
                      <CalendarDays className="size-3 shrink-0" />
                      <span>
                        {formatShortDate(listing.available_from)} –{" "}
                        {formatShortDate(listing.available_to)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  {alreadyRequested ? (
                    <span className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 font-sans text-xs font-semibold text-amber-800 dark:text-amber-200">
                      <Clock3 className="size-3.5" />
                      <span>{lk("requestedPending", lang)}</span>
                    </span>
                  ) : alreadyAccepted ? (
                    <span className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 font-sans text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                      <CheckCircle2 className="size-3.5" />
                      <span>Accepted</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => send.mutate(candidate)}
                      disabled={send.isPending}
                      className="press flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-sans text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {send.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Handshake className="size-3.5" />
                      )}
                      <span>{lk("sendRequest", lang)}</span>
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

/* -------------------------- notifications drawer -------------------------- */

function NotificationsSheetBody({
  notifications,
  unreadCount,
  onSelect,
  onMarkAllRead,
}: {
  notifications: LinkNotification[];
  unreadCount: number;
  onSelect: (notif: LinkNotification) => void;
  onMarkAllRead: () => void;
}) {
  const { lang } = useLang();

  if (!notifications.length) {
    return (
      <div className="py-8 text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
          <Bell className="size-5" />
        </div>
        <p className="mx-auto mt-3 max-w-xs font-sans text-xs leading-relaxed text-muted-foreground">
          {lk("noNotifications", lang)}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {unreadCount > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="press font-sans text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {lk("markAllRead", lang)}
          </button>
        </div>
      )}

      <div className="space-y-2">
        {notifications.map((notif) => (
          <button
            key={notif.id}
            type="button"
            onClick={() => onSelect(notif)}
            className={`press flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
              notif.is_read
                ? "border-border/70 bg-card/70 hover:bg-muted/40"
                : "border-emerald-500/30 bg-emerald-500/[0.06] hover:bg-emerald-500/10"
            }`}
          >
            <span
              className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl ${
                notif.type === "new_request"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : notif.type === "request_accepted"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              {notif.type === "new_request" ? (
                <BellRing className="size-4" />
              ) : notif.type === "request_accepted" ? (
                <CheckCircle2 className="size-4" />
              ) : (
                <X className="size-4" />
              )}
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-sans text-xs font-bold text-foreground">
                  {notif.title}
                </span>
                <span className="shrink-0 font-sans text-[10px] font-medium text-muted-foreground tabular-nums">
                  {formatRelativeTime(notif.created_at)}
                </span>
              </span>
              <span className="mt-0.5 block font-sans text-xs leading-snug text-muted-foreground">
                {notif.body}
              </span>
            </span>

            {!notif.is_read && (
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-600" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
