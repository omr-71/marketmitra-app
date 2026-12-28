import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LayoutGroup, motion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Handshake,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { navBridge } from "@/components/navigation/NavContext";
import { MitraLinkLiveTripCard } from "@/components/MitraLinkLiveTrip";
import { EquipmentStudioImage } from "@/components/EquipmentStudioVisual";
import { vibrateLight } from "@/components/MitraChatControls";
import { recordMitraActivity } from "@/lib/mitraActivity";
import {
  UberHaveSheet,
  UberNeedSheet,
  type CreateListingPayload,
  type CreateRequestPayload,
  type UpdateListingPayload,
} from "@/components/MitraLinkCreateSheets";
import {
  UberAllEquipmentSheet,
  UberBookAheadStrip,
  UberEquipmentCircleGrid,
  UberEquipmentDetailSheet,
  UberHeroTrustBanner,
  UberNearbySnapStrip,
  UberSearchPill,
  type EquipmentSheetTarget,
  type NearbyQuickFilter,
} from "@/components/MitraLinkUberUi";
import { LinkNetworkSkeleton, MatchCandidatesSkeleton } from "@/components/skeletons";
import { isPagerTabActive } from "@/hooks/useTabSwipeNavigation";
import { EQUIPMENT_ASSET_MANIFEST, getEquipmentAsset } from "@/lib/equipment-assets";
import {
  addDaysIsoDate,
  buildStructuredWhatsappHref,
  formatListingAvailability,
  formatShortDate,
  todayIsoDate,
} from "@/lib/link-format";
import {
  capitalizeEquipmentTitle,
  detectEquipmentLocally,
  matchesSmartEquipmentQuery,
} from "@/lib/link-smart-detect";
import { useAuth } from "@/lib/auth";
import { useLang, type Lang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { useReducedMotion } from "@/lib/motion";
import { useSession } from "@/lib/session";
import { formatIndianPhoneDisplay, validateIndianMobileNumber } from "@/lib/phone-validation";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/format";
import { dedupedFetch, readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import {
  typeLabel,
  unpackSmartText,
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
  updateLinkListing,
  updateMatchStatus,
  type LinkNotification,
  type LinkOverview,
} from "@/lib/link.functions";

/* ------------------------------- copy & labels ---------------------------- */

const LINK_COPY = {
  iNeed: { en: "I Need", mr: "मला हवे आहे", hi: "मुझे चाहिए" },
  iNeedSub: {
    en: "Book tractor, sprayer or transport",
    mr: "ट्रॅक्टर, फवारणी किंवा वाहतूक बुक करा",
    hi: "ट्रैक्टर, स्प्रेयर या ट्रांसपोर्ट बुक करें",
  },
  iHave: { en: "List", mr: "माझी यादी", hi: "लिस्ट करें" },
  iHaveSub: {
    en: "Rent out your machine & earn",
    mr: "तुमचे यंत्र भाड्याने द्या आणि कमवा",
    hi: "अपनी मशीन किराए पर दें और कमाएँ",
  },
  tabNearby: { en: "Nearby", mr: "जवळचे", hi: "आसपास" },
  tabActivity: { en: "My Activity", mr: "माझ्या पोस्ट", hi: "मेरी पोस्ट" },
  loadErrorTitle: {
    en: "Mitra Link could not load right now.",
    mr: "मित्र लिंक आत्ता उघडू शकले नाही.",
    hi: "मित्र लिंक अभी लोड नहीं हो सका।",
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
    mr: "मान्य · माझ्या पोस्ट पहा",
    hi: "स्वीकृत · मेरी पोस्ट देखें",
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
  toastResumed: {
    en: "Listing is available again.",
    mr: "साधन पुन्हा उपलब्ध झाले.",
    hi: "लिस्टिंग फिर से उपलब्ध हो गई।",
  },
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
  nameLabel: {
    en: "Machine / Resource Name",
    mr: "यंत्राचे / साधनाचे नाव",
    hi: "मशीन / संसाधन का नाम",
  },
  conditionOpt: { en: "Condition (optional)", mr: "स्थिती (ऐच्छिक)", hi: "हालत (वैकल्पिक)" },
  descriptionOpt: { en: "Details (optional)", mr: "अधिक माहिती (ऐच्छिक)", hi: "विवरण (वैकल्पिक)" },
  availableFrom: { en: "Available from", mr: "कधीपासून उपलब्ध", hi: "कब से उपलब्ध" },
  availableTo: { en: "Available to", mr: "कधीपर्यंत उपलब्ध", hi: "कब तक उपलब्ध" },
  serviceAreaOpt: {
    en: "Taluka / Service area",
    mr: "तालुका / सेवा भाग",
    hi: "तालुका / सेवा क्षेत्र",
  },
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

/* ------------------------------- helpers ---------------------------------- */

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

function whatsappDirectUrl(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

const RECENT_PICKS_STORAGE_KEY = "mm-link-recent-picks:v1";

function readRecentPicks(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_PICKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string" && v.length > 0).slice(0, 3);
  } catch {
    return [];
  }
}

function writeRecentPicks(next: readonly string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_PICKS_STORAGE_KEY, JSON.stringify(next.slice(0, 3)));
  } catch {
    // Ignore storage quota errors
  }
}

/* ----------------------------- shared primitives -------------------------- */

const CARD_SURFACE =
  "rounded-[24px] border border-emerald-950/[0.06] bg-[#F4F7F5] dark:border-white/[0.07] dark:bg-[#121614]";

/** Portaled emerald-clean bottom sheet rendered cleanly above the floating bottom nav (`z-[90]`). */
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
      className="mm-link-sheet fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white text-neutral-950 shadow-[0_-18px_44px_rgba(0,0,0,0.22)] dark:bg-[#111513] dark:text-white sm:rounded-[28px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="shrink-0 border-b border-black/[0.06] px-5 pb-3.5 pt-3 dark:border-white/[0.07] sm:px-6 sm:pt-5">
          <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-neutral-300/90 dark:bg-neutral-600 sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-[18px] font-bold text-neutral-950 dark:text-white">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 font-sans text-[12.5px] text-neutral-500 dark:text-neutral-400">
                  {subtitle}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-[#F1F5F2] text-neutral-700 transition-transform active:scale-[0.94] dark:bg-[#1B221E] dark:text-neutral-300"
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

export function LinkPage() {
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { profile: sessionProfile } = useSession();
  const reducedMotion = useReducedMotion();

  const { location } = useLocationContext();

  const [activeTab, setActiveTab] = useState<"nearby" | "activity">("nearby");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCompact, setSearchCompact] = useState(false);
  const [selectedEquipmentFilter, setSelectedEquipmentFilter] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedEquipmentFilter) return;
    recordMitraActivity({
      kind: "link",
      key: `link:${selectedEquipmentFilter}`,
      topic: selectedEquipmentFilter,
    });
  }, [selectedEquipmentFilter]);
  const [quickFilter, setQuickFilter] = useState<NearbyQuickFilter>("all");
  const [recentPicks, setRecentPicks] = useState<string[]>(() => readRecentPicks());
  const [seeAllOpen, setSeeAllOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<EquipmentSheetTarget | null>(null);
  const [sheet, setSheet] = useState<
    | null
    | { mode: "need"; category?: LinkCategory; resourceType?: string }
    | { mode: "have"; category?: LinkCategory; resourceType?: string }
  >(null);
  const [editingListing, setEditingListing] = useState<LinkOverview["listings"][number] | null>(
    null,
  );
  const [matchSheet, setMatchSheet] = useState<MatchSheetState | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const shownToastIdsRef = useRef<Set<string>>(new Set());
  const searchSentinelRef = useRef<HTMLDivElement | null>(null);
  const pendingActivitySwitchRef = useRef(false);

  const recordRecentPick = useCallback((resourceType: string) => {
    if (!resourceType) return;
    setRecentPicks((prev) => {
      const next = [resourceType, ...prev.filter((item) => item !== resourceType)].slice(0, 3);
      writeRecentPicks(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const sentinel = searchSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setSearchCompact(!entry.isIntersecting);
        }
      },
      { threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab]);

  const triggerTabTransition = useCallback((nextTab: "nearby" | "activity") => {
    setActiveTab(nextTab);
  }, []);

  const focusMatchCard = useCallback((matchId: string) => {
    setActiveTab("activity");
    setHighlightedId(matchId);
    window.setTimeout(() => {
      const el = document.querySelector(`[data-match-id="${matchId}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 180);
    window.setTimeout(() => {
      setHighlightedId((curr) => (curr === matchId ? null : curr));
    }, 3200);
  }, []);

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
    () => (overviewCacheKey ? readSwrCache<LinkOverview>(overviewCacheKey, 30 * 60 * 1000) : null),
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
    refetchOnWindowFocus: () => isPagerTabActive("/link"),
    refetchInterval: () => (isPagerTabActive("/link") ? 15 * 1000 : false),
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

  // Hoisted Optimistic Mutations (survive sheet receipt morph & close!)
  const createRequestMutation = useMutation({
    mutationFn: (vars: {
      payload: CreateRequestPayload;
      optimisticRequest: LinkRequest;
      fromCreateSheet?: boolean;
    }) => createLinkRequest({ data: vars.payload }),
    onMutate: async ({ optimisticRequest, fromCreateSheet }) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        requests: [optimisticRequest, ...prev.requests],
      }));
      recordRecentPick(optimisticRequest.resource_type);
      if (fromCreateSheet) {
        pendingActivitySwitchRef.current = true;
      } else {
        setSheet(null);
        triggerTabTransition("activity");
        toast.success(lk("toastRequestCreated", lang));
      }
      return { previous, tempId: optimisticRequest.id };
    },
    onSuccess: (result, _vars, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        requests: prev.requests.map((r) => (r.id === ctx?.tempId ? { ...r, id: result.id } : r)),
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
      fromCreateSheet?: boolean;
    }) => createLinkListing({ data: vars.payload }),
    onMutate: async ({ optimisticListing, fromCreateSheet }) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        listings: [optimisticListing, ...prev.listings],
      }));
      if (fromCreateSheet) {
        pendingActivitySwitchRef.current = true;
      } else {
        setSheet(null);
        triggerTabTransition("activity");
        toast.success(lk("toastResourceLive", lang));
      }
      return { previous, tempId: optimisticListing.id };
    },
    onSuccess: (result, _vars, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        listings: prev.listings.map((l) => (l.id === ctx?.tempId ? { ...l, id: result.id } : l)),
      }));
      refresh();
    },
    onError: (error: Error, _vars, ctx) => {
      restoreLinkOverview(queryClient, user?.id, ctx?.previous);
      toast.error(error.message);
    },
  });

  const updateListingMutation = useMutation({
    mutationFn: (vars: {
      listingId: string;
      payload: UpdateListingPayload;
      optimisticPatch: Partial<LinkOverview["listings"][number]>;
    }) =>
      updateLinkListing({
        data: {
          ...vars.payload,
          listingId: vars.listingId,
        },
      }),
    onMutate: async ({ listingId, optimisticPatch }) => {
      await queryClient.cancelQueries({ queryKey: linkOverviewKey(user?.id) });
      const previous = patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        listings: prev.listings.map((item) =>
          item.id === listingId ? { ...item, ...optimisticPatch } : item,
        ),
      }));
      return { previous };
    },
    onSuccess: () => {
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
          item.id === listing.id ? { ...item, existingRequestStatus: "requested" as const } : item,
        ),
        matches: [optimisticMatch, ...prev.matches],
      }));

      recordRecentPick(listing.resource_type);
      setDetailTarget(null);
      toast.success(lk("toastMatchSent", lang));
      return { previous, tempMatchId };
    },
    onSuccess: (res, _vars, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.id === ctx?.tempMatchId ? { ...m, id: res.matchId, request_id: res.requestId } : m,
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
                  void markLinkNotificationRead({ data: { notificationId: row.id } }).then(
                    invalidate,
                  );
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
  }, [user?.id, queryClient, focusMatchCard]);

  const data = overview.data;
  const savedPhone = sessionProfile.phone || data?.profile?.phone || null;
  const verified = Boolean(
    sessionProfile.phone_verified ||
    data?.profile?.phone_verified ||
    (savedPhone && validateIndianMobileNumber(savedPhone).valid),
  );

  // Nearby listings (already strictly taluka-filtered & own-listing excluded on server)
  // Uses smart typo + Hinglish/Marathi matcher + quick filter pills
  const filteredDiscoverListings = useMemo(() => {
    const items = data?.discoverListings ?? [];
    const today = todayIsoDate();
    return items.filter((item) => {
      if (selectedEquipmentFilter && item.resource_type !== selectedEquipmentFilter) {
        return false;
      }
      if (quickFilter === "verified" && !item.providerVerified) {
        return false;
      }
      if (quickFilter === "available" && item.available_from > today) {
        return false;
      }
      if (
        quickFilter === "under_600" &&
        !(item.pricing_model === "per_hour" && item.price != null && item.price <= 600)
      ) {
        return false;
      }
      return matchesSmartEquipmentQuery(searchQuery, {
        resource_type: item.resource_type,
        name: item.name,
        description: item.description,
        service_area: item.service_area,
        district: item.district,
        localizedTypeLabel: typeLabel(item.resource_type, lang),
      });
    });
  }, [data?.discoverListings, lang, quickFilter, searchQuery, selectedEquipmentFilter]);

  const highlightedEquipmentTypes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const set = new Set<string>();
    const detected = detectEquipmentLocally(q);
    if (detected.confidence === "high") {
      set.add(detected.resourceType);
    }
    for (const entry of EQUIPMENT_ASSET_MANIFEST) {
      if (
        entry.type.includes(q) ||
        entry.label.en.toLowerCase().includes(q) ||
        entry.label.mr.toLowerCase().includes(q) ||
        entry.label.hi.toLowerCase().includes(q)
      ) {
        set.add(entry.type);
      }
    }
    return set.size > 0 ? set : null;
  }, [searchQuery]);

  const structuredEmptyWhatsappHref = useMemo(() => {
    const activeLabel = selectedEquipmentFilter
      ? getEquipmentAsset(selectedEquipmentFilter).label[lang]
      : searchQuery.trim() || "Tractor / Farm equipment";
    return buildStructuredWhatsappHref({
      equipmentName: activeLabel,
      taluka: location?.district ?? null,
      dateSlot: "Flexible",
      mode: "request_help",
    });
  }, [lang, location?.district, searchQuery, selectedEquipmentFilter]);

  const matchingListingsForDetail = useMemo(() => {
    if (!detailTarget || detailTarget.kind !== "category") return [];
    const targetType = detailTarget.entry.type;
    return (data?.discoverListings ?? []).filter((item) => item.resource_type === targetType);
  }, [data?.discoverListings, detailTarget]);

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
      (r) => !matchedRequestIds.has(r.id) && r.status !== "completed" && r.status !== "cancelled",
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
      (m) =>
        m.status === "requested" ||
        m.status === "accepted" ||
        m.status === "scheduled" ||
        m.status === "in_progress",
    ).length;
    return pendingIncomingCount + activeSent + openUnmatchedRequests.length;
  }, [pendingIncomingCount, sentListingRequests, openUnmatchedRequests.length]);

  const notifications = useMemo(() => data?.notifications ?? [], [data?.notifications]);
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  // Sync Mitra Link's real unread count into the global FloatingTopBar
  useEffect(() => {
    navBridge.setLinkUnreadCount(unreadNotifCount);
  }, [unreadNotifCount]);

  const openNeedForChip = (override?: { category?: LinkCategory; resourceType?: string }) => {
    if (override) {
      setSheet({ mode: "need", ...override });
      return;
    }
    const asset = selectedEquipmentFilter ? getEquipmentAsset(selectedEquipmentFilter) : null;
    setSheet(
      asset
        ? { mode: "need", category: asset.category, resourceType: asset.type }
        : { mode: "need" },
    );
  };

  const openHaveForChip = useCallback(
    (override?: { category?: LinkCategory; resourceType?: string }) => {
      setEditingListing(null);
      if (override) {
        setSheet({ mode: "have", ...override });
        return;
      }
      const asset = selectedEquipmentFilter ? getEquipmentAsset(selectedEquipmentFilter) : null;
      setSheet(
        asset
          ? { mode: "have", category: asset.category, resourceType: asset.type }
          : { mode: "have" },
      );
    },
    [selectedEquipmentFilter],
  );

  const openHaveForChipRef = useRef(openHaveForChip);
  openHaveForChipRef.current = openHaveForChip;
  const overviewRefetchRef = useRef(overview.refetch);
  overviewRefetchRef.current = overview.refetch;

  useEffect(() => {
    navBridge.setHandler("linkCreateListing", () => {
      vibrateLight(6);
      openHaveForChipRef.current();
    });
    navBridge.setHandler("linkOpenAlerts", () => {
      vibrateLight(6);
      setNotifOpen(true);
      void overviewRefetchRef.current();
    });
    return () => {
      navBridge.setHandler("linkCreateListing", undefined);
      navBridge.setHandler("linkOpenAlerts", undefined);
    };
  }, []);

  const handleCategoryQuickConfirm = useCallback(
    (input: {
      category: LinkCategory;
      resourceType: string;
      neededDate: string;
      note: string | null;
    }) => {
      const payload: CreateRequestPayload = {
        category: input.category,
        resource_type: input.resourceType,
        needed_date: input.neededDate,
        time_from: null,
        time_to: null,
        quantity: null,
        note: input.note,
        custom_text: null,
        state: location?.state ?? null,
        district: location?.district ?? null,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        budget_mode: "none",
        budget_min: null,
        budget_max: null,
        budget_unit: null,
      };
      const nowIso = new Date().toISOString();
      const optimisticRequest: LinkRequest = {
        id: `temp-req-${Date.now()}`,
        requester_id: user?.id ?? "",
        category: payload.category,
        resource_type: payload.resource_type,
        needed_date: payload.needed_date,
        time_from: null,
        time_to: null,
        quantity: null,
        note: payload.note,
        state: payload.state,
        district: payload.district,
        latitude: payload.latitude,
        longitude: payload.longitude,
        budget_mode: "none",
        budget_min: null,
        budget_max: null,
        budget_unit: null,
        status: "searching",
        created_at: nowIso,
        updated_at: nowIso,
      };
      setDetailTarget(null);
      createRequestMutation.mutate({ payload, optimisticRequest });
    },
    [createRequestMutation, location, user?.id],
  );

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

  const closeCreateSheet = useCallback(() => {
    setSheet(null);
    setEditingListing(null);
    if (pendingActivitySwitchRef.current) {
      pendingActivitySwitchRef.current = false;
      triggerTabTransition("activity");
    }
  }, [triggerTabTransition]);

  return (
    <Screen>
      <LayoutGroup id="mitra-link-uber">
        <div className="mm-link-surface page-enter bg-white dark:bg-black lg:bg-transparent lg:dark:bg-transparent">
          {/* CLEAN BOTANICAL EMERALD HEADER */}
          <TopBar
            title={t("mitraLink")}
            back="/home"
            className="bg-white/95 dark:bg-black/95 [&_h1]:font-display [&_h1]:tracking-normal [&_h1]:text-neutral-950 dark:[&_h1]:text-white"
            action={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    vibrateLight(6);
                    openHaveForChip();
                  }}
                  className="press inline-flex h-8.5 items-center gap-1.5 rounded-full border border-emerald-600/20 bg-emerald-50 px-3 font-sans text-[12px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-400/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                >
                  <Plus className="size-3.5 shrink-0" />
                  <span>{lk("iHave", lang)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    vibrateLight(6);
                    setNotifOpen(true);
                    void overview.refetch();
                  }}
                  aria-label={lk("notificationsTitle", lang)}
                  className="press relative grid size-8.5 shrink-0 place-items-center rounded-full bg-[#F1F5F2] text-emerald-900 transition-colors hover:bg-emerald-50 dark:bg-[#161D19] dark:text-emerald-200 dark:hover:bg-[#1D2822]"
                >
                  <Bell className="size-4" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 font-sans text-[9.5px] font-bold leading-4 text-white tabular-nums">
                      {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                    </span>
                  )}
                </button>
              </div>
            }
          />

          <div className="mx-auto w-full max-w-4xl space-y-3.5 px-0 pb-28 pt-0 md:space-y-5 md:pb-12 lg:max-w-none lg:pb-12">
            {/* BOTANICAL EMERALD 2-TAB SWITCHER WITH SNAPPY SPRING layoutId INDICATOR */}
            <div
              className="relative grid grid-cols-2 rounded-full bg-[#F1F5F2] p-1 dark:bg-[#141A17]"
              role="tablist"
              aria-label="Mitra Link sections"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "nearby"}
                onClick={() => {
                  vibrateLight(6);
                  triggerTabTransition("nearby");
                }}
                className={`relative z-10 flex h-8.5 items-center justify-center gap-1.5 rounded-full font-sans text-[13px] font-semibold transition-colors ${
                  activeTab === "nearby"
                    ? "text-white dark:text-neutral-950"
                    : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white"
                }`}
              >
                {activeTab === "nearby" && (
                  <motion.span
                    {...(!reducedMotion ? { layoutId: "link-main-tab" } : {})}
                    transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.8 }}
                    className="absolute inset-0 -z-10 rounded-full bg-emerald-600 shadow-[0_2px_8px_-3px_rgba(5,150,105,0.55)] dark:bg-emerald-500 dark:shadow-none"
                  />
                )}
                <span>{lk("tabNearby", lang)}</span>
                {filteredDiscoverListings.length > 0 && (
                  <span
                    className={`inline-flex min-w-4.5 items-center justify-center rounded-full px-1.5 py-0.2 font-sans text-[10.5px] font-bold tabular-nums ${
                      activeTab === "nearby"
                        ? "bg-white/20 text-white dark:bg-black/15 dark:text-neutral-950"
                        : "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300"
                    }`}
                  >
                    {filteredDiscoverListings.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "activity"}
                onClick={() => {
                  vibrateLight(6);
                  triggerTabTransition("activity");
                  void overview.refetch();
                }}
                className={`relative z-10 flex h-8.5 items-center justify-center gap-1.5 rounded-full font-sans text-[13px] font-semibold transition-colors ${
                  activeTab === "activity"
                    ? "text-white dark:text-neutral-950"
                    : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white"
                }`}
              >
                {activeTab === "activity" && (
                  <motion.span
                    {...(!reducedMotion ? { layoutId: "link-main-tab" } : {})}
                    transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.8 }}
                    className="absolute inset-0 -z-10 rounded-full bg-emerald-600 shadow-[0_2px_8px_-3px_rgba(5,150,105,0.55)] dark:bg-emerald-500 dark:shadow-none"
                  />
                )}
                <span>{lk("tabActivity", lang)}</span>
                {activeActivityBadge > 0 && (
                  <span
                    className={`inline-flex min-w-4.5 items-center justify-center rounded-full px-1.5 py-0.2 font-sans text-[10.5px] font-bold tabular-nums ${
                      activeTab === "activity"
                        ? "bg-white/20 text-white dark:bg-black/15 dark:text-neutral-950"
                        : pendingIncomingCount > 0
                          ? "bg-emerald-600 text-white"
                          : "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300"
                    }`}
                  >
                    {activeActivityBadge}
                  </span>
                )}
              </button>
            </div>

            {/* BODY CONTENT — Zero Skeleton Flicker Once Loaded */}
            {!data && overview.isPending ? (
              <LinkNetworkSkeleton />
            ) : !data && overview.isError ? (
              <div role="alert" className="rounded-[24px] bg-[#F4F7F5] p-5 dark:bg-[#121614]">
                <p className="font-display text-sm font-bold text-rose-600 dark:text-rose-400">
                  {lk("loadErrorTitle", lang)}
                </p>
                <p className="mt-1 font-sans text-xs text-neutral-500 dark:text-neutral-400">
                  {overview.error instanceof Error
                    ? overview.error.message
                    : lk("loadErrorBody", lang)}
                </p>
                <button
                  type="button"
                  onClick={() => void overview.refetch()}
                  className="press mt-3 rounded-full bg-emerald-600 px-4 py-2 font-sans text-xs font-semibold text-white dark:bg-emerald-500 dark:text-neutral-950"
                >
                  {lk("tryAgain", lang)}
                </button>
              </div>
            ) : activeTab === "nearby" ? (
              <div role="tabpanel" className="space-y-4 sm:space-y-5">
                {/* 1. TOP FLOATING SEARCH PILL + RECENT PICKS + LATER SCHEDULE PILL */}
                <UberSearchPill
                  query={searchQuery}
                  onQueryChange={setSearchQuery}
                  recentPicks={recentPicks}
                  onSelectRecentPick={(resourceType) => {
                    const entry = getEquipmentAsset(resourceType);
                    recordRecentPick(entry.type);
                    setDetailTarget({ kind: "category", entry });
                  }}
                  onOpenSchedule={() =>
                    setDetailTarget({
                      kind: "category",
                      entry: getEquipmentAsset(selectedEquipmentFilter ?? "tractor"),
                      initialDate: addDaysIsoDate(1),
                    })
                  }
                  compact={searchCompact}
                  lang={lang}
                />

                {/* 2. HERO TRUST / VERIFIED BANNER CARD */}
                <UberHeroTrustBanner
                  verifiedCount={(data?.discoverListings ?? []).length}
                  onBookNow={() =>
                    setDetailTarget({
                      kind: "category",
                      entry: getEquipmentAsset(selectedEquipmentFilter ?? "tractor"),
                    })
                  }
                  lang={lang}
                />

                {/* Scroll sentinel placed directly below hero banner for clean scroll-linked depth */}
                <div ref={searchSentinelRef} aria-hidden="true" className="-mt-4 h-px w-full" />

                {/* 3. "EQUIPMENT" 4-COLUMN CIRCULAR OBJECT GRID */}
                <UberEquipmentCircleGrid
                  discoverListings={data?.discoverListings ?? []}
                  activeFilterType={selectedEquipmentFilter}
                  highlightedTypes={highlightedEquipmentTypes}
                  onSelectEquipment={(entry) => {
                    recordRecentPick(entry.type);
                    setDetailTarget({ kind: "category", entry });
                  }}
                  onOpenSeeAll={() => setSeeAllOpen(true)}
                  onClearFilter={() => setSelectedEquipmentFilter(null)}
                  lang={lang}
                />

                {/* 4. HORIZONTAL SNAP STRIP — "NEARBY RIGHT NOW" + QUICK FILTER PILLS */}
                <UberNearbySnapStrip
                  listings={filteredDiscoverListings}
                  totalNearbyCount={(data?.discoverListings ?? []).length}
                  quickFilter={quickFilter}
                  onQuickFilterChange={setQuickFilter}
                  onSelectListing={(listing) => {
                    recordRecentPick(listing.resource_type);
                    setDetailTarget({ kind: "listing", listing });
                  }}
                  onOpenNeed={() => openNeedForChip()}
                  onOpenHave={() => openHaveForChip()}
                  whatsappInviteHref={structuredEmptyWhatsappHref}
                  myActivityCount={
                    myListings.length +
                    openUnmatchedRequests.length +
                    sentListingRequests.length +
                    incomingRequests.length
                  }
                  myListingsCount={myListings.length}
                  onViewActivity={() => triggerTabTransition("activity")}
                  lang={lang}
                />

                {/* 5. HORIZONTAL SNAP STRIP — "BOOK AHEAD" */}
                <UberBookAheadStrip
                  listings={data?.discoverListings ?? []}
                  onSelectListing={(listing) => {
                    recordRecentPick(listing.resource_type);
                    setDetailTarget({ kind: "listing", listing });
                  }}
                  onScheduleWindow={(targetDate, resourceType) => {
                    recordRecentPick(resourceType);
                    setDetailTarget({
                      kind: "category",
                      entry: getEquipmentAsset(resourceType),
                      initialDate: targetDate,
                    });
                  }}
                  lang={lang}
                />
              </div>
            ) : (
              <div role="tabpanel">
                {!myActivityHasAnything ? (
                  /* CLEAN BOTANICAL EMERALD EMPTY STATE FOR MY ACTIVITY */
                  <div className={`${CARD_SURFACE} p-6 text-center sm:p-8`}>
                    <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <Handshake className="size-6" />
                    </div>
                    <h2 className="mt-3.5 font-display text-[17px] font-bold text-neutral-950 dark:text-white">
                      {lk("emptyActivityTitle", lang)}
                    </h2>
                    <p className="mx-auto mt-1.5 max-w-sm font-sans text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {lk("emptyActivitySub", lang)}
                    </p>
                    <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          openNeedForChip();
                        }}
                        className="press inline-flex h-11 items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 font-sans text-[13px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(5,150,105,0.6)] transition-transform active:scale-[0.97] dark:bg-emerald-500 dark:text-neutral-950"
                      >
                        <Plus className="size-4 shrink-0" />
                        <span>{lk("iNeed", lang)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          openHaveForChip();
                        }}
                        className="press inline-flex h-11 items-center justify-center gap-2 rounded-full border border-emerald-600/25 bg-white px-5 font-sans text-[13px] font-semibold text-emerald-800 transition-transform active:scale-[0.97] dark:border-emerald-400/25 dark:bg-[#161D19] dark:text-emerald-300"
                      >
                        <Plus className="size-4 shrink-0" />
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
                          <h2 className="flex items-center gap-2 font-display text-[15px] font-bold tracking-normal text-foreground sm:text-base">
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
                          <h2 className="font-display text-[15px] font-bold tracking-normal text-foreground sm:text-base">
                            {lk("myRequests", lang)}
                          </h2>
                          <button
                            type="button"
                            onClick={() => {
                              vibrateLight(6);
                              openNeedForChip();
                            }}
                            className="press inline-flex items-center gap-1 rounded-full bg-[#F2F3F5] px-3 py-1 font-sans text-[12px] font-semibold tracking-normal text-neutral-900 dark:bg-[#1E1E22] dark:text-white"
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

                    {/* 3. MY LISTINGS (Your I Have Items — 1-Tap Spring Availability Toggle + Delete) */}
                    {myListings.length > 0 && (
                      <section className="space-y-2.5">
                        <div className="flex items-center justify-between px-1">
                          <h2 className="font-display text-[15px] font-bold tracking-normal text-foreground sm:text-base">
                            {lk("myListings", lang)}
                          </h2>
                          <button
                            type="button"
                            onClick={() => {
                              vibrateLight(6);
                              openHaveForChip();
                            }}
                            className="press inline-flex items-center gap-1 rounded-full bg-[#F2F3F5] px-3 py-1 font-sans text-[12px] font-semibold tracking-normal text-neutral-900 dark:bg-[#1E1E22] dark:text-white"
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
                              onEdit={() => {
                                vibrateLight(6);
                                setEditingListing(listing);
                                setSheet({
                                  mode: "have",
                                  category: listing.category,
                                  resourceType: listing.resource_type,
                                });
                              }}
                              onChanged={refresh}
                            />
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* UNIFIED MONOCHROME DRAGGABLE "I NEED" & "I HAVE" SHEETS */}
          <UberNeedSheet
            open={sheet?.mode === "need"}
            initialResourceType={sheet?.mode === "need" ? sheet.resourceType : undefined}
            lang={lang}
            onClose={closeCreateSheet}
            onSubmitOptimistic={(payload, optimisticRequest) =>
              createRequestMutation.mutate({
                payload,
                optimisticRequest,
                fromCreateSheet: true,
              })
            }
          />

          <UberHaveSheet
            open={sheet?.mode === "have"}
            verified={verified}
            initialResourceType={sheet?.mode === "have" ? sheet.resourceType : undefined}
            editingListing={editingListing}
            discoverListings={data?.discoverListings ?? []}
            lang={lang}
            onClose={closeCreateSheet}
            onSubmitOptimistic={(payload, optimisticListing) =>
              createListingMutation.mutate({
                payload,
                optimisticListing,
                fromCreateSheet: true,
              })
            }
            onUpdateOptimistic={(listingId, payload, optimisticPatch) =>
              updateListingMutation.mutate({
                listingId,
                payload,
                optimisticPatch,
              })
            }
          />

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

          {/* UBER-STYLE SHARED-ELEMENT DRAGGABLE DETAIL SHEET */}
          <UberEquipmentDetailSheet
            target={detailTarget}
            matchingListings={matchingListingsForDetail}
            onClose={() => setDetailTarget(null)}
            onSelectListing={(listing) => {
              recordRecentPick(listing.resource_type);
              setDetailTarget({ kind: "listing", listing });
            }}
            onConfirmListingRequest={(listing, neededDate, note) =>
              directRequestMutation.mutate({ listing, neededDate, note })
            }
            onConfirmCategoryRequest={handleCategoryQuickConfirm}
            onViewAccepted={() => {
              setDetailTarget(null);
              triggerTabTransition("activity");
              void overview.refetch();
            }}
            lang={lang}
          />

          {/* "ALL EQUIPMENT" 20-CATEGORY + CUSTOM & RECENT SHEET */}
          <UberAllEquipmentSheet
            open={seeAllOpen}
            discoverListings={data?.discoverListings ?? []}
            onClose={() => setSeeAllOpen(false)}
            onSelectEquipment={(entry) => {
              setSeeAllOpen(false);
              recordRecentPick(entry.type);
              setSelectedEquipmentFilter(entry.type);
              setDetailTarget({ kind: "category", entry });
            }}
            onSelectListing={(listing) => {
              setSeeAllOpen(false);
              recordRecentPick(listing.resource_type);
              setDetailTarget({ kind: "listing", listing });
            }}
            lang={lang}
          />
        </div>
      </LayoutGroup>
    </Screen>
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
  const title = capitalizeEquipmentTitle(
    match.listing_name ?? typeLabel(match.resource_type, lang),
  );
  const requesterName = match.counterpart_name || "Farmer";
  const requesterPhone = match.counterpart_phone;
  const formattedPhone = requesterPhone ? formatIndianPhoneDisplay(requesterPhone) : null;
  const parsedNote = unpackSmartText(match.request_note);
  const isPending = match.status === "requested";
  const isAccepted =
    match.status === "accepted" || match.status === "scheduled" || match.status === "in_progress";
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
          m.id === match.id
            ? {
                ...m,
                status: nextStatus,
                ...(nextStatus === "completed" || nextStatus === "rejected" ? { trip: null } : {}),
              }
            : m,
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
            : "border-l-primary"
      } ${highlighted ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EEF6F1] p-1 dark:bg-[#19241E]">
          <EquipmentStudioImage
            resourceType={match.resource_type}
            customLabel={title}
            lang={lang}
            variant="circle"
          />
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
                    : "bg-primary/12 text-primary dark:bg-primary/18 dark:text-[#34D399]"
              }`}
            >
              {isPending
                ? lang === "mr"
                  ? "प्रलंबित"
                  : lang === "hi"
                    ? "लंबित"
                    : "Pending"
                : isCompleted
                  ? lang === "mr"
                    ? "पूर्ण"
                    : lang === "hi"
                      ? "पूर्ण"
                      : "Completed"
                  : lang === "mr"
                    ? "स्वीकारले"
                    : lang === "hi"
                      ? "स्वीकृत"
                      : "Accepted"}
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
              <CalendarDays className="size-3.5 shrink-0 text-primary dark:text-[#34D399]" />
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
            className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 font-sans text-xs font-bold text-primary-foreground shadow-2xs transition-colors hover:bg-primary/90 disabled:opacity-60"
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

      {/* Accepted: Live Trip & Safety Map (strictly mounted ONLY when accepted/active) + Call + WhatsApp + Complete */}
      {isAccepted && (
        <div className="mt-3.5 space-y-2 border-t border-border/60 pt-3">
          {match.trip && (
            <MitraLinkLiveTripCard match={match} currentUserId={userId} onChanged={onChanged} />
          )}

          {requesterPhone && (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={`tel:${requesterPhone}`}
                className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 font-sans text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Phone className="size-3.5" />
                <span>{lk("call", lang)}</span>
              </a>

              <a
                href={whatsappDirectUrl(requesterPhone, waText)}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 font-sans text-xs font-semibold text-primary transition-colors hover:bg-primary/15 dark:border-primary/35 dark:bg-primary/15 dark:text-[#34D399]"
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
              <CheckCircle2 className="size-3.5 text-primary dark:text-[#34D399]" />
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

/* --------------------- Uber-style 3-step request rail --------------------- */

function RequestProgressRail({ step, lang }: { step: 1 | 2 | 3; lang: Lang }) {
  const labels =
    lang === "mr"
      ? ["शोधत आहे", "जुळले", "बुक झाले"]
      : lang === "hi"
        ? ["खोज रहे हैं", "मिलान", "बुक हुआ"]
        : ["Searching", "Matched", "Booked"];

  return (
    <div className="mt-3 space-y-1.5" aria-label={`Request progress: ${labels[step - 1]}`}>
      <div className="grid grid-cols-3 gap-1.5">
        {[1, 2, 3].map((idx) => {
          const active = idx <= step;
          const isCurrent = idx === step;
          return (
            <div
              key={idx}
              className="relative h-1 overflow-hidden rounded-full bg-emerald-950/[0.08] dark:bg-white/[0.08]"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  active
                    ? isCurrent && step === 1
                      ? "w-full bg-emerald-500/85 dark:bg-emerald-400/85"
                      : "w-full bg-emerald-600 dark:bg-emerald-400"
                    : "w-0"
                }`}
              />
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 text-[10.5px] font-semibold">
        {labels.map((lbl, i) => {
          const idx = i + 1;
          const active = idx <= step;
          return (
            <span
              key={lbl}
              className={`${i === 1 ? "text-center" : i === 2 ? "text-right" : "text-left"} ${
                active
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-neutral-400 dark:text-neutral-500"
              }`}
            >
              {lbl}
            </span>
          );
        })}
      </div>
    </div>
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
  const title = capitalizeEquipmentTitle(
    match.listing_name ?? typeLabel(match.resource_type, lang),
  );
  const isPending = match.status === "requested";
  const isAccepted =
    match.status === "accepted" || match.status === "scheduled" || match.status === "in_progress";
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
        label: lang === "mr" ? "प्रलंबित" : lang === "hi" ? "लंबित" : "Pending",
        cls: "bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
      }
    : isAccepted
      ? {
          label: lang === "mr" ? "स्वीकारले" : lang === "hi" ? "स्वीकृत" : "Accepted",
          cls: "bg-primary/12 text-primary dark:bg-primary/18 dark:text-[#34D399]",
        }
      : isDeclined
        ? {
            label: lang === "mr" ? "नाकारले" : lang === "hi" ? "अस्वीकृत" : "Declined",
            cls: "bg-muted text-muted-foreground",
          }
        : {
            label: lang === "mr" ? "पूर्ण" : lang === "hi" ? "पूर्ण" : "Completed",
            cls: "bg-muted text-muted-foreground",
          };

  return (
    <article
      data-match-id={match.id}
      className={`${CARD_SURFACE} p-4 transition-shadow ${
        highlighted ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EEF6F1] p-1 dark:bg-[#19241E]">
          <EquipmentStudioImage
            resourceType={match.resource_type}
            customLabel={title}
            lang={lang}
            variant="circle"
          />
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

      {/* Uber-style 3-step request progress rail */}
      {!isDeclined && <RequestProgressRail step={isAccepted ? 3 : isPending ? 2 : 3} lang={lang} />}

      {/* ONLY WHEN ACCEPTED: Live Trip & Safety Map + Owner Contact Unlocked */}
      {isAccepted && (
        <div className="mt-3.5 space-y-2.5">
          {match.trip && (
            <MitraLinkLiveTripCard match={match} currentUserId={userId} onChanged={onChanged} />
          )}

          <div className="rounded-2xl border border-primary/25 bg-primary/[0.08] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-sans text-xs font-bold text-foreground dark:text-[#F2F5F3]">
                  {ownerName}
                </p>
                {formattedOwnerPhone && (
                  <p className="font-sans text-xs font-semibold text-primary tabular-nums dark:text-[#34D399]">
                    {formattedOwnerPhone}
                  </p>
                )}
              </div>
            </div>

            {ownerPhone && (
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <a
                  href={`tel:${ownerPhone}`}
                  className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 font-sans text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Phone className="size-3.5" />
                  <span>{lk("call", lang)}</span>
                </a>

                <a
                  href={whatsappDirectUrl(ownerPhone, waText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-white px-3 font-sans text-xs font-semibold text-primary dark:border-primary/35 dark:bg-[#1C2420] dark:text-[#34D399]"
                >
                  <MessageCircle className="size-3.5" />
                  <span>{lk("whatsapp", lang)}</span>
                </a>
              </div>
            )}
          </div>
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
            className="press shrink-0 rounded-xl border border-primary/35 bg-primary/10 px-3 py-1.5 font-sans text-xs font-semibold text-primary dark:border-primary/35 dark:bg-primary/15 dark:text-[#34D399]"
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
  const parsedNote = unpackSmartText(request.note);
  const displayTitle = capitalizeEquipmentTitle(
    parsedNote.title ?? typeLabel(request.resource_type, lang),
  );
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
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EEF6F1] p-1 dark:bg-[#19241E]">
          <EquipmentStudioImage
            resourceType={request.resource_type}
            customLabel={displayTitle}
            lang={lang}
            variant="circle"
          />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-display text-[14.5px] font-bold text-neutral-950 dark:text-white">
              {displayTitle}
            </span>
            {older && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 font-sans text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                <Clock3 className="size-2.5" />
                {lk("olderRequest", lang)}
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate font-sans text-[12px] text-neutral-500 tabular-nums dark:text-neutral-400">
            {formatRequestDate(request.needed_date)}
            {parsedNote.visibleText ? ` · ${parsedNote.visibleText}` : ""}
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500/12 px-2.5 py-1 font-sans text-[11px] font-semibold text-amber-800 dark:bg-emerald-400/15 dark:text-emerald-300">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/65 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
          <span>{lang === "mr" ? "शोधत आहे" : lang === "hi" ? "खोज रहे हैं" : "Searching"}</span>
        </span>
      </div>

      <RequestProgressRail step={1} lang={lang} />

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
        <button
          type="button"
          onClick={() => {
            vibrateLight(6);
            onOpenMatches();
          }}
          className="press inline-flex h-9 items-center gap-2 rounded-full border border-emerald-600/30 bg-emerald-50 px-3.5 font-sans text-[12px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300"
        >
          <Search className="size-3.5 shrink-0" />
          <span>{lk("viewMatches", lang)}</span>
        </button>

        {older && (
          <button
            type="button"
            disabled={renew.isPending || remove.isPending}
            onClick={() => renew.mutate()}
            className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 font-sans text-[12px] font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-55"
          >
            {renew.isPending ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin" />
            ) : (
              <RotateCcw className="size-3.5 shrink-0" />
            )}
            <span>{lk("renew", lang)}</span>
          </button>
        )}

        <button
          type="button"
          disabled={renew.isPending || remove.isPending}
          onClick={() => remove.mutate()}
          className="press ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/[0.06] px-3.5 font-sans text-[12px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/12 disabled:opacity-55 dark:text-rose-400"
        >
          {remove.isPending ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin" />
          ) : (
            <Trash2 className="size-3.5 shrink-0" />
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
  onEdit,
  onChanged,
}: {
  listing: LinkOverview["listings"][number];
  userId?: string | undefined;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const reducedMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const parsedDesc = unpackSmartText(listing.description);
  const displayName = capitalizeEquipmentTitle(listing.name);
  const isAvailable = listing.status === "available";
  const availText = formatListingAvailability(listing.available_from, listing.available_to, lang);
  const shareHref = buildStructuredWhatsappHref({
    equipmentName: displayName,
    specs: parsedDesc.specs,
    rate: priceLine(listing.pricing_model, listing.price, lang),
    taluka: listing.service_area || listing.district || null,
    dateSlot: availText,
    mode: "share_listing",
  });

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

  const statusText = isAvailable
    ? lang === "mr"
      ? "आत्ता उपलब्ध"
      : lang === "hi"
        ? "अभी उपलब्ध"
        : "Available now"
    : lang === "mr"
      ? "व्यस्त"
      : lang === "hi"
        ? "व्यस्त"
        : "Busy";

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
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EEF6F1] p-1 dark:bg-[#19241E]">
            <EquipmentStudioImage
              resourceType={listing.resource_type}
              customLabel={parsedDesc.title ?? displayName}
              lang={lang}
              variant="circle"
            />
          </span>

          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 break-words font-display text-[14.5px] font-bold leading-snug text-neutral-950 dark:text-white">
              {displayName}
            </h3>
            <p className="mt-0.5 font-sans text-[12px] text-neutral-500 dark:text-neutral-400">
              {parsedDesc.title ?? typeLabel(listing.resource_type, lang)}
            </p>
          </div>
        </div>

        {parsedDesc.specs.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {parsedDesc.specs.slice(0, 4).map((spec) => (
              <span
                key={spec}
                className="rounded-full bg-white px-2.5 py-0.5 font-sans text-[10.5px] font-semibold text-emerald-900 dark:bg-[#1E2923] dark:text-emerald-200"
              >
                {spec}
              </span>
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
          <p className="font-display text-[14px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {priceLine(listing.pricing_model, listing.price, lang)}
          </p>
          <span className="font-sans text-[11.5px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
            {availText}
          </span>
        </div>
      </div>

      {/* 1-Tap Tactile Spring Availability Switch + Edit + Share + Delete */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
        <button
          type="button"
          role="switch"
          aria-checked={isAvailable}
          disabled={busy}
          onClick={() => {
            vibrateLight(6);
            toggleStatus.mutate(!isAvailable);
          }}
          className="inline-flex min-w-0 flex-1 items-center gap-2 text-left transition-opacity disabled:opacity-55"
        >
          <span
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
              isAvailable ? "bg-emerald-600" : "bg-neutral-300 dark:bg-neutral-700"
            }`}
          >
            <motion.span
              {...(!reducedMotion
                ? {
                    layout: true,
                    transition: { type: "spring", stiffness: 520, damping: 32 },
                  }
                : {})}
              className={`block size-5 rounded-full bg-white shadow-xs ${
                isAvailable ? "ml-auto" : "mr-auto"
              }`}
            />
          </span>

          <span className="inline-flex min-w-0 items-center gap-1.5 font-sans text-[12px] font-semibold">
            <span
              className={`size-2 shrink-0 rounded-full ${
                isAvailable ? "bg-emerald-500" : "bg-neutral-400 dark:bg-neutral-500"
              }`}
            />
            <span
              className={`truncate ${
                isAvailable
                  ? "text-neutral-950 dark:text-white"
                  : "text-neutral-500 dark:text-neutral-400"
              }`}
            >
              {statusText}
            </span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={onEdit}
            aria-label={
              lang === "mr" ? "संपादित करा" : lang === "hi" ? "एडिट करें" : "Edit listing"
            }
            title={lang === "mr" ? "संपादित करा" : lang === "hi" ? "एडिट करें" : "Edit"}
            className="press inline-flex h-8.5 items-center justify-center gap-1 rounded-full border border-emerald-600/20 bg-white px-2.5 font-sans text-[11.5px] font-semibold text-neutral-800 transition-colors hover:border-emerald-600/40 hover:bg-emerald-50/70 disabled:opacity-55 dark:border-emerald-400/20 dark:bg-[#18211C] dark:text-neutral-200"
          >
            <Pencil className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>{lang === "mr" ? "बदला" : lang === "hi" ? "एडिट" : "Edit"}</span>
          </button>

          {isAvailable && (
            <a
              href={shareHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => vibrateLight(6)}
              aria-label="Share listing on WhatsApp"
              className="press inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full border border-emerald-600/25 bg-white px-2.5 font-sans text-[11.5px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-[#18211C] dark:text-emerald-300"
            >
              <Share2 className="size-3.5 shrink-0" />
              <span>Share</span>
            </a>
          )}

          {!confirmDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                vibrateLight(6);
                setConfirmDelete(true);
              }}
              className="press inline-flex h-8.5 shrink-0 items-center justify-center gap-1 rounded-full bg-black/[0.05] px-2.5 font-sans text-[11.5px] font-semibold text-neutral-600 transition-colors hover:bg-rose-500/12 hover:text-rose-600 disabled:opacity-55 dark:bg-white/[0.07] dark:text-neutral-300 dark:hover:bg-rose-500/20 dark:hover:text-rose-400"
            >
              <Trash2 className="size-3.5 shrink-0" />
              <span>{lk("delete", lang)}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                vibrateLight(6);
                remove.mutate();
              }}
              className="press inline-flex h-8.5 shrink-0 items-center justify-center gap-1 rounded-full bg-rose-600 px-3 font-sans text-[11.5px] font-bold text-white disabled:opacity-55"
            >
              {remove.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Confirm"}
            </button>
          )}
        </div>
      </div>
    </article>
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
          item.id === listingId ? { ...item, existingRequestStatus: "requested" as const } : item,
        ),
        matches: [optimisticMatch, ...prev.matches],
      }));
      toast.success(lk("toastMatchSent", lang));
      return { previous, listingId, tempMatchId };
    },
    onSuccess: (res, _candidate, ctx) => {
      patchLinkOverview(queryClient, user?.id, (prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === ctx?.tempMatchId ? { ...m, id: res.id } : m)),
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
    ? capitalizeEquipmentTitle(parsedNote.title ?? typeLabel(request.resource_type, lang))
    : "";
  const watchArea = request?.district || "your taluka";

  const whatsappGroupMessage = useMemo(() => {
    if (!request) return "";
    const dateStr = formatRequestDate(request.needed_date);
    return `Hi! I need ${requestTitle} on ${dateStr}${parsedNote.visibleText ? ` (${parsedNote.visibleText})` : ""}. Please reply if available in ${watchArea} — posted on MarketMitra Mitra Link.`;
  }, [request, requestTitle, parsedNote.visibleText, watchArea]);

  return (
    <div className="space-y-3.5">
      {request && (
        <p className="rounded-xl bg-[#F4F7F5] px-3.5 py-2.5 font-sans text-[12.5px] font-semibold text-neutral-700 tabular-nums dark:bg-[#161D19] dark:text-neutral-300">
          {requestTitle} · {formatRequestDate(request.needed_date)}
        </p>
      )}

      {matches.isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="font-sans text-xs font-semibold text-destructive">
            {matches.error instanceof Error ? matches.error.message : lk("loadErrorTitle", lang)}
          </p>
          <button
            type="button"
            onClick={() => void matches.refetch()}
            className="press mt-3 rounded-full border border-border bg-card px-4 py-2 font-sans text-xs font-semibold"
          >
            {lk("tryAgain", lang)}
          </button>
        </div>
      ) : matches.isPending ? (
        <MatchCandidatesSkeleton count={2} />
      ) : !matches.data?.candidates.length ? (
        <div className="rounded-[22px] border border-emerald-600/15 bg-emerald-50/75 p-5 text-center dark:border-emerald-400/15 dark:bg-[#13201A]">
          {/* Pure GPU Radar Pulse Ring */}
          <div className="relative mx-auto flex size-14 items-center justify-center">
            <span
              aria-hidden="true"
              className="mm-link-radar-ring pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-500/55"
            />
            <span className="relative z-10 grid size-11 place-items-center rounded-full bg-emerald-600 text-white shadow-[0_8px_18px_-8px_rgba(5,150,105,0.6)] dark:bg-emerald-500 dark:text-neutral-950">
              <BellRing className="size-5" />
            </span>
          </div>

          <p className="mt-3.5 font-display text-[15px] font-bold leading-snug text-emerald-950 dark:text-white">
            Watching {watchArea} — we&apos;ll alert you the moment a match posts
          </p>

          <p className="mt-1.5 font-sans text-[12.5px] leading-relaxed text-emerald-900/75 dark:text-emerald-100/70">
            Your request stays active. Need it faster? Share with your village WhatsApp group:
          </p>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappGroupMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="press mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 font-sans text-[13px] font-bold text-white shadow-[0_8px_18px_-10px_rgba(5,150,105,0.65)] transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-neutral-950 sm:text-sm"
          >
            <MessageCircle className="size-4 shrink-0" />
            <span>Ask Village WhatsApp Group</span>
          </a>
        </div>
      ) : (
        <div className="space-y-3">
          {matches.data.candidates.map((candidate) => {
            const { listing } = candidate;
            const listingTitle = capitalizeEquipmentTitle(listing.name);
            const alreadyRequested =
              Boolean(sentIds[listing.id]) || candidate.existingMatch?.status === "requested";
            const alreadyAccepted =
              candidate.existingMatch?.status === "accepted" ||
              candidate.existingMatch?.status === "scheduled" ||
              candidate.existingMatch?.status === "in_progress";

            return (
              <div
                key={listing.id}
                className="rounded-[20px] border border-emerald-950/[0.07] bg-[#F4F7F5] p-3.5 dark:border-white/[0.08] dark:bg-[#161D19]"
              >
                <div className="flex items-start gap-3">
                  {listing.photoUrls[0] ? (
                    <img
                      src={listing.photoUrls[0]}
                      alt={listingTitle}
                      className="size-16 shrink-0 rounded-2xl object-cover"
                    />
                  ) : (
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white dark:bg-[#1E2923]">
                      <EquipmentStudioImage
                        resourceType={listing.resource_type}
                        customLabel={listingTitle}
                        lang={lang}
                        variant="circle"
                      />
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-[14.5px] font-bold text-neutral-950 dark:text-white">
                      {listingTitle}
                    </p>
                    <p className="mt-0.5 font-display text-[13.5px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {priceLine(listing.pricing_model, listing.price, lang)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-sans text-[11.5px] text-neutral-500 tabular-nums dark:text-neutral-400">
                      <CalendarDays className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {formatListingAvailability(
                          listing.available_from,
                          listing.available_to,
                          lang,
                        )}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  {alreadyRequested ? (
                    <span className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 font-sans text-xs font-semibold text-amber-800 dark:text-amber-200">
                      <Clock3 className="size-3.5" />
                      <span>{lk("requestedPending", lang)}</span>
                    </span>
                  ) : alreadyAccepted ? (
                    <span className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-emerald-600/35 bg-emerald-600/12 font-sans text-xs font-semibold text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-400/15 dark:text-emerald-300">
                      <CheckCircle2 className="size-3.5" />
                      <span>Accepted</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => send.mutate(candidate)}
                      disabled={send.isPending}
                      className="press flex h-10 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 font-sans text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-neutral-950"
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
            className="press font-sans text-xs font-semibold text-primary hover:underline dark:text-[#34D399]"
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
                : "border-primary/30 bg-primary/[0.06] hover:bg-primary/10"
            }`}
          >
            <span
              className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl ${
                notif.type === "new_request"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : notif.type === "request_accepted"
                    ? "bg-primary/15 text-primary dark:bg-primary/20 dark:text-[#34D399]"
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

            {!notif.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
          </button>
        ))}
      </div>
    </div>
  );
}
