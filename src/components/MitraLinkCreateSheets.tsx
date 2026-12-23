import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion, useDragControls, type PanInfo } from "motion/react";
import {
  CalendarDays,
  ChevronDown,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Phone,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { EquipmentStudioImage } from "@/components/EquipmentStudioVisual";
import { vibrateLight } from "@/components/MitraChatControls";
import { MitraLinkSprayBanner } from "@/components/MitraLinkSprayBanner";
import type { DiscoverListing } from "@/components/MitraLinkUberUi";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import type { Lang } from "@/lib/crops";
import { getEquipmentAsset, type EquipmentResourceKey } from "@/lib/equipment-assets";
import { inr } from "@/lib/format";
import { addDaysIsoDate, formatShortDate, formatUberPrice, todayIsoDate } from "@/lib/link-format";
import {
  capitalizeEquipmentTitle,
  detectEquipmentLocally,
  fetchSilentRemoteDetect,
  type DetectedPricingUnit,
  type SmartDetectionResult,
} from "@/lib/link-smart-detect";
import {
  packSmartText,
  typeLabel,
  unpackSmartText,
  type BudgetMode,
  type LinkCategory,
  type LinkRequest,
  type PricingModel,
} from "@/lib/link-types";
import type { LinkOverview } from "@/lib/link.functions";
import { useLocationContext } from "@/lib/location";
import { useReducedMotion } from "@/lib/motion";

export type CreateRequestPayload = {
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

export type CreateListingPayload = {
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

type ManualCategoryOverride = {
  category: LinkCategory;
  resourceType: EquipmentResourceKey;
  /** Input snapshot when the user tapped the chip; typing a different recognized item unlocks auto-detect. */
  lockedAtText: string;
};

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

/**
 * Silent two-tier auto-detector hook:
 * - Tier 1: instant 0ms offline local detector
 * - Tier 2: silent debounced `/api/link-detect` fallback ONLY when Tier 1 confidence is "low" & len >= 6
 */
function useSilentAutoDetect(rawInput: string, enabled: boolean): SmartDetectionResult | null {
  const localResult = useMemo(() => {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;
    return detectEquipmentLocally(trimmed);
  }, [rawInput]);

  const [remoteResult, setRemoteResult] = useState<{
    query: string;
    result: SmartDetectionResult;
  } | null>(null);

  useEffect(() => {
    const trimmed = rawInput.trim();
    if (!enabled || trimmed.length < 6 || !localResult || localResult.confidence !== "low") {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (controller.signal.aborted) return;
          const remote = await fetchSilentRemoteDetect(
            trimmed,
            controller.signal,
            session?.access_token ?? null,
          );
          if (!controller.signal.aborted && remote) {
            setRemoteResult({ query: trimmed, result: remote });
          }
        } catch {
          // Silent failure
        }
      })();
    }, 700);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, localResult, rawInput]);

  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (remoteResult && remoteResult.query === trimmed && localResult?.confidence === "low") {
    return remoteResult.result;
  }
  return localResult;
}

const OVERRIDE_CATEGORIES: readonly {
  type: EquipmentResourceKey;
  category: LinkCategory;
  label: Record<Lang, string>;
}[] = [
  {
    type: "tractor",
    category: "machine",
    label: { en: "Tractor", mr: "ट्रॅक्टर", hi: "ट्रैक्टर" },
  },
  {
    type: "rotavator",
    category: "machine",
    label: { en: "Rotavator", mr: "रोटाव्हेटर", hi: "रोटावेटर" },
  },
  { type: "sprayer", category: "machine", label: { en: "Sprayer", mr: "फवारणी", hi: "स्प्रेयर" } },
  {
    type: "harvester",
    category: "machine",
    label: { en: "Harvester", mr: "हार्वेस्टर", hi: "हार्वेस्टर" },
  },
  {
    type: "transport",
    category: "resource",
    label: { en: "Transport", mr: "वाहतूक", hi: "ट्रांसपोर्ट" },
  },
  {
    type: "seed_drill",
    category: "machine",
    label: { en: "Seed Drill", mr: "पेरणी यंत्र", hi: "सीड ड्रिल" },
  },
  {
    type: "plough",
    category: "machine",
    label: { en: "Cultivator", mr: "नांगर", hi: "कल्टीवेटर" },
  },
  {
    type: "water_pump",
    category: "machine",
    label: { en: "Water Pump", mr: "पंप", hi: "पंप" },
  },
  { type: "labour", category: "resource", label: { en: "Labour", mr: "मजुरी", hi: "मज़दूरी" } },
  {
    type: "other_machine",
    category: "machine",
    label: { en: "Custom", mr: "इतर", hi: "कस्टम" },
  },
];

const QUICK_FILL_PRESETS: readonly string[] = [
  "Tractor 45HP",
  "Sprayer Pump",
  "Rotavator 6ft",
  "Drone 10L",
  "Harvester",
  "Labour Team",
];

const SNAPPY_PILL_SPRING = { type: "spring" as const, stiffness: 520, damping: 38, mass: 0.8 };

function quickRatePresetsFor(
  resourceType: EquipmentResourceKey,
  unit: DetectedPricingUnit,
): readonly number[] {
  if (unit === "per_acre") {
    switch (resourceType) {
      case "tractor":
        return [900, 1200, 1500];
      case "rotavator":
        return [1100, 1400, 1800];
      case "sprayer":
        return [250, 400, 600];
      case "harvester":
        return [2000, 2500, 3200];
      case "seed_drill":
        return [800, 1000, 1300];
      case "plough":
        return [1000, 1300, 1600];
      case "labour":
        return [1500, 2000, 2800];
      default:
        return [700, 1000, 1400];
    }
  }

  if (unit === "per_day") {
    switch (resourceType) {
      case "tractor":
        return [3500, 4500, 5500];
      case "rotavator":
        return [4000, 5000, 6500];
      case "sprayer":
        return [1200, 1800, 2500];
      case "harvester":
        return [8000, 10000, 12500];
      case "labour":
        return [400, 500, 650];
      case "transport":
      case "mandi_ride":
        return [1800, 2500, 3500];
      case "water_pump":
        return [800, 1200, 1600];
      default:
        return [1500, 2500, 3500];
    }
  }

  // Default: per_hour
  switch (resourceType) {
    case "tractor":
      return [700, 850, 1000];
    case "sprayer":
      return [300, 500, 700];
    case "rotavator":
      return [900, 1100, 1300];
    case "harvester":
      return [1800, 2200, 2500];
    case "labour":
      return [350, 450, 600];
    case "transport":
    case "mandi_ride":
      return [500, 800, 1200];
    case "water_pump":
      return [250, 400, 600];
    default:
      return [500, 750, 1200];
  }
}

const RATE_UNIT_OPTIONS: readonly {
  id: DetectedPricingUnit;
  label: Record<Lang, string>;
  suffix: Record<Lang, string>;
}[] = [
  {
    id: "per_hour",
    label: { en: "Per Hour", mr: "ताशी", hi: "प्रति घंटा" },
    suffix: { en: "/hr", mr: "/तास", hi: "/घंटा" },
  },
  {
    id: "per_acre",
    label: { en: "Per Acre", mr: "एकरी", hi: "प्रति एकड़" },
    suffix: { en: "/acre", mr: "/एकर", hi: "/एकड़" },
  },
  {
    id: "per_day",
    label: { en: "Per Day", mr: "दिवस", hi: "प्रति दिन" },
    suffix: { en: "/day", mr: "/दिवस", hi: "/दिन" },
  },
  {
    id: "negotiable",
    label: { en: "Negotiable", mr: "बोलणी", hi: "बातचीत" },
    suffix: { en: "", mr: "", hi: "" },
  },
];

const FIELD_INPUT =
  "h-11 w-full rounded-2xl border border-emerald-950/[0.07] bg-[#F4F7F5] px-3.5 font-sans text-[14px] font-medium text-neutral-950 outline-none transition-colors placeholder:text-neutral-400 focus:border-emerald-600/50 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 dark:border-white/[0.08] dark:bg-[#161D19] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-emerald-400/50 dark:focus:bg-[#121614] dark:focus:ring-emerald-400/20";

/**
 * Determines whether a manual category tap should stay active or yield back
 * to silent high-confidence auto-detection.
 */
function shouldUseManualOverride(
  manual: ManualCategoryOverride | null,
  inputText: string,
  detected: SmartDetectionResult | null,
): boolean {
  if (!manual) return false;
  const normalized = inputText.trim().toLowerCase();
  if (!normalized) return true;
  // User explicitly tapped a category AFTER typing this exact text -> honor their choice
  if (manual.lockedAtText !== "" && manual.lockedAtText === normalized) {
    return true;
  }
  // If user tapped a category BEFORE typing (or tapped "Custom") and then typed a high-confidence match,
  // auto-detection wins so "Custom" + "Sprayer" or default "Tractor" + "Sprayer" always resolves to Sprayer!
  if (detected && detected.confidence === "high") {
    return false;
  }
  return true;
}

/** Draggable velocity-snap bottom sheet shell shared by I Have & I Need. */
function CreateSheetShell({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const dragControls = useDragControls();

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

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 105 || info.velocity.y > 460) {
      vibrateLight(6);
      onClose();
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="mm-create-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="mm-link-sheet fixed inset-0 z-[95] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <motion.div
            key="mm-create-sheet-panel"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reducedMotion ? { opacity: 0 } : { y: "100%" }}
            animate={reducedMotion ? { opacity: 1 } : { y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { y: "100%" }}
            transition={
              reducedMotion
                ? { duration: 0.12 }
                : { type: "spring", stiffness: 360, damping: 34, mass: 0.9 }
            }
            drag={reducedMotion ? false : "y"}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white text-neutral-950 shadow-[0_-18px_44px_rgba(0,0,0,0.22)] dark:bg-[#111513] dark:text-white sm:rounded-[28px]"
          >
            {/* Velocity drag header */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="shrink-0 cursor-grab touch-none border-b border-black/[0.06] px-5 pt-3 pb-3.5 active:cursor-grabbing dark:border-white/[0.07]"
            >
              <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-neutral-300/90 dark:bg-neutral-600 sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-[18px] font-bold leading-snug text-neutral-950 dark:text-white">
                    {title}
                  </h2>
                  <p className="mt-0.5 font-sans text-[12.5px] text-neutral-500 dark:text-neutral-400">
                    {subtitle}
                  </p>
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

            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Shared animated Success Receipt morph inside the sheet with SVG path draw checkmark. */
function SheetSuccessReceipt({
  title,
  subtitle,
  details,
  doneLabel,
  onDone,
}: {
  title: string;
  subtitle: string;
  details: readonly { label: string; value: string }[];
  doneLabel: string;
  onDone: () => void;
}) {
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const timer = window.setTimeout(onDone, 2200);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <motion.div
      key="sheet-receipt"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col items-center px-6 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-center"
    >
      <motion.div
        initial={reducedMotion ? false : { scale: 0.55, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={
          reducedMotion
            ? { duration: 0.01 }
            : { type: "spring", stiffness: 420, damping: 24, delay: 0.03 }
        }
        className="grid size-16 place-items-center rounded-full bg-emerald-600 text-white shadow-[0_12px_28px_-8px_rgba(5,150,105,0.55)] dark:bg-emerald-500 dark:text-neutral-950"
      >
        <svg viewBox="0 0 28 28" className="size-8" fill="none" aria-hidden="true">
          <motion.path
            d="M6.5 14.5L11.8 19.8L21.5 9.2"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.34, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
      </motion.div>

      <h3 className="mt-4 font-display text-[19px] font-bold text-neutral-950 dark:text-white">
        {title}
      </h3>
      <p className="mt-1 max-w-xs font-sans text-[13px] leading-relaxed text-neutral-500 dark:text-neutral-400">
        {subtitle}
      </p>

      {details.length > 0 && (
        <div className="mt-5 w-full space-y-2.5 rounded-[20px] border border-emerald-950/[0.06] bg-[#F4F7F5] p-4 text-left dark:border-white/[0.07] dark:bg-[#161D19]">
          {details.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3">
              <span className="font-sans text-[12px] text-neutral-500 dark:text-neutral-400">
                {row.label}
              </span>
              <span className="truncate font-sans text-[13px] font-semibold text-neutral-950 dark:text-white">
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          vibrateLight(6);
          onDone();
        }}
        className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-emerald-600 font-sans text-[14px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(5,150,105,0.6)] transition-transform hover:bg-emerald-700 active:scale-[0.97] dark:bg-emerald-500 dark:text-neutral-950"
      >
        {doneLabel}
      </button>
    </motion.div>
  );
}

/* =========================================================================
   1. UNIFIED "I HAVE · RENT OUT EQUIPMENT" SHEET
   ========================================================================= */

export type UpdateListingPayload = Omit<CreateListingPayload, "photos"> & {
  photos?: string[] | undefined;
};

export function UberHaveSheet({
  open,
  verified,
  initialResourceType,
  editingListing,
  discoverListings,
  lang,
  onClose,
  onSubmitOptimistic,
  onUpdateOptimistic,
}: {
  open: boolean;
  verified: boolean;
  initialResourceType?: string | undefined;
  editingListing?: LinkOverview["listings"][number] | null | undefined;
  discoverListings: readonly DiscoverListing[];
  lang: Lang;
  onClose: () => void;
  onSubmitOptimistic: (
    payload: CreateListingPayload,
    optimisticListing: LinkOverview["listings"][number],
  ) => void;
  onUpdateOptimistic?: (
    listingId: string,
    payload: UpdateListingPayload,
    optimisticPatch: Partial<LinkOverview["listings"][number]>,
  ) => void;
}) {
  const { user } = useAuth();
  const { location } = useLocationContext();
  const reducedMotion = useReducedMotion();
  const isEditing = Boolean(editingListing);

  const [inputText, setInputText] = useState("");
  // CRITICAL: starts null on open so silent auto-detection ALWAYS works immediately when typing!
  const [manualCategory, setManualCategory] = useState<ManualCategoryOverride | null>(null);
  const [pricingModel, setPricingModel] = useState<DetectedPricingUnit>("per_hour");
  const [price, setPrice] = useState("");
  const [serviceArea, setServiceArea] = useState(location?.district ?? "");
  const [mandiRideMode, setMandiRideMode] = useState(false);
  const [targetMandi, setTargetMandi] = useState("");
  const [spareQuintals, setSpareQuintals] = useState("");
  const [showOptional, setShowOptional] = useState(false);
  const [availableFrom, setAvailableFrom] = useState(todayIsoDate());
  const [availableTo, setAvailableTo] = useState(addDaysIsoDate(30));
  const [condition, setCondition] = useState("");
  const [extraNote, setExtraNote] = useState("");
  const [termsText, setTermsText] = useState("");
  const [photos, setPhotos] = useState<Array<{ path: string; preview: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [receipt, setReceipt] = useState<{
    name: string;
    rate: string;
    area: string;
    categoryLabel: string;
    updated?: boolean;
  } | null>(null);

  const unitTouchedRef = useRef(false);
  const rateTouchedRef = useRef(false);

  // Reset cleanly on open — or hydrate directly when editing an existing listing
  useEffect(() => {
    if (!open) return;
    setReceipt(null);
    setPhotos([]);
    if (editingListing) {
      const parsed = unpackSmartText(editingListing.description);
      const asset = getEquipmentAsset(editingListing.resource_type);
      const normalizedPricing: DetectedPricingUnit =
        editingListing.pricing_model === "per_hour" ||
        editingListing.pricing_model === "per_acre" ||
        editingListing.pricing_model === "per_day" ||
        editingListing.pricing_model === "negotiable"
          ? editingListing.pricing_model
          : "per_hour";

      setInputText(editingListing.name);
      setManualCategory({
        category: editingListing.category,
        resourceType: asset.type,
        lockedAtText: editingListing.name.trim().toLowerCase(),
      });
      setPricingModel(normalizedPricing);
      setPrice(editingListing.price != null ? String(editingListing.price) : "");
      setServiceArea(editingListing.service_area ?? editingListing.district ?? location?.district ?? "");
      setMandiRideMode(editingListing.resource_type === "mandi_ride");
      setTargetMandi("");
      setSpareQuintals(editingListing.quantity != null ? String(editingListing.quantity) : "");
      setShowOptional(Boolean(editingListing.condition || parsed.visibleText || editingListing.terms));
      setAvailableFrom(editingListing.available_from || todayIsoDate());
      setAvailableTo(editingListing.available_to || addDaysIsoDate(30));
      setCondition(editingListing.condition ?? "");
      setExtraNote(parsed.visibleText ?? "");
      setTermsText(editingListing.terms ?? "");
      unitTouchedRef.current = true;
      rateTouchedRef.current = true;
      return;
    }

    setInputText("");
    setManualCategory(null);
    setPricingModel("per_hour");
    setPrice("");
    setServiceArea(location?.district ?? "");
    setMandiRideMode(initialResourceType === "mandi_ride");
    setTargetMandi("");
    setSpareQuintals("");
    setShowOptional(false);
    setAvailableFrom(todayIsoDate());
    setAvailableTo(addDaysIsoDate(30));
    setCondition("");
    setExtraNote("");
    setTermsText("");
    unitTouchedRef.current = false;
    rateTouchedRef.current = false;
  }, [open, editingListing, initialResourceType, location?.district]);

  const { listening, toggleListening } = useVoiceDictation(lang, (spoken) => {
    setInputText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
  });

  // Silent two-tier auto-detection ALWAYS active while sheet is open
  const detected = useSilentAutoDetect(inputText, open);

  const useManual = shouldUseManualOverride(manualCategory, inputText, detected);

  // Auto-clear stale manual override once high-confidence detection takes over
  useEffect(() => {
    if (manualCategory && !useManual) {
      setManualCategory(null);
    }
  }, [manualCategory, useManual]);

  // Gently apply detected unit & rate ONLY if user hasn't manually edited them
  useEffect(() => {
    if (!detected) return;
    if (detected.pricingModel && !unitTouchedRef.current) {
      setPricingModel(detected.pricingModel);
    }
    if (detected.rate != null && !rateTouchedRef.current) {
      setPrice(String(detected.rate));
    }
  }, [detected]);

  const fallbackType: EquipmentResourceKey = initialResourceType
    ? getEquipmentAsset(initialResourceType).type
    : "tractor";

  const activeResourceType: EquipmentResourceKey = useManual
    ? manualCategory!.resourceType
    : (detected?.resourceType ?? fallbackType);

  const activeCategory: LinkCategory = useManual
    ? manualCategory!.category
    : (detected?.category ?? getEquipmentAsset(activeResourceType).category);

  const isCustomItem =
    activeResourceType === "other_machine" ||
    activeResourceType === "other_resource" ||
    Boolean(detected?.isCustom && !useManual);

  const displayCustomLabel = !useManual && detected?.customLabel ? detected.customLabel : null;

  const isAutoSelected = Boolean(inputText.trim().length >= 2 && detected && !useManual);

  const activeBadges = useMemo(() => {
    const items: string[] = [];
    if (detected?.specs) items.push(...detected.specs);
    if (detected?.terms) items.push(...detected.terms);
    return items.slice(0, 5);
  }, [detected]);

  const activeUnitOption =
    RATE_UNIT_OPTIONS.find((u) => u.id === pricingModel) ?? RATE_UNIT_OPTIONS[0]!;
  const isNegotiable = pricingModel === "negotiable";
  const numericPrice = !isNegotiable && price ? Number(price) : null;

  // Real Nearby Fair-Rate Hint (STRICT: shown ONLY when >= 2 real listings exist for same category + unit)
  const fairRateHint = useMemo(() => {
    if (isNegotiable) return null;
    const realPrices = discoverListings
      .filter(
        (item) =>
          item.resource_type === activeResourceType &&
          item.pricing_model === pricingModel &&
          item.price != null &&
          item.price > 0,
      )
      .map((item) => item.price as number);
    if (realPrices.length < 2) return null;
    return {
      min: Math.min(...realPrices),
      max: Math.max(...realPrices),
      suffix: activeUnitOption.suffix[lang],
    };
  }, [
    activeResourceType,
    activeUnitOption.suffix,
    discoverListings,
    isNegotiable,
    lang,
    pricingModel,
  ]);

  const quickRates = useMemo(
    () => quickRatePresetsFor(activeResourceType, pricingModel),
    [activeResourceType, pricingModel],
  );

  const isTransport = activeResourceType === "transport" || activeResourceType === "mandi_ride";
  const isMandiRide = isTransport && (mandiRideMode || activeResourceType === "mandi_ride");

  const previewTitle = inputText.trim()
    ? capitalizeEquipmentTitle(inputText)
    : (displayCustomLabel ?? getEquipmentAsset(activeResourceType).label[lang]);

  const previewCategoryLabel =
    displayCustomLabel ?? typeLabel(isMandiRide ? "mandi_ride" : activeResourceType, lang);

  const previewRateText = formatUberPrice(
    pricingModel,
    numericPrice && Number.isFinite(numericPrice) ? numericPrice : null,
    lang,
  );

  const uploadPhotos = async (files: FileList | null) => {
    if (!files || !user?.id) return;
    const room = Math.max(0, 5 - photos.length);
    const batch = Array.from(files).slice(0, room);
    if (!batch.length) return;
    setUploading(true);
    try {
      const added: Array<{ path: string; preview: string }> = [];
      for (const file of batch) {
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext || "jpg"}`;
        const { error } = await supabase.storage
          .from("link-photos")
          .upload(path, file, { contentType: file.type || "image/jpeg" });
        if (error) throw new Error(error.message);
        const { data: signed } = await supabase.storage
          .from("link-photos")
          .createSignedUrl(path, 3600);
        added.push({ path, preview: signed?.signedUrl ?? URL.createObjectURL(file) });
      }
      setPhotos((prev) => [...prev, ...added]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Photo upload failed");
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async (path: string) => {
    setPhotos((prev) => prev.filter((p) => p.path !== path));
    await supabase.storage.from("link-photos").remove([path]);
  };

  const canSubmit = verified && inputText.trim().length >= 2 && !uploading;
  const disabledHint = !verified
    ? lang === "mr"
      ? "लिस्ट करण्यासाठी प्रोफाइलमध्ये मोबाइल नंबर जोडा"
      : lang === "hi"
        ? "लिस्ट करने के लिए प्रोफ़ाइल में मोबाइल नंबर जोड़ें"
        : "Add your mobile number in Profile to publish"
    : uploading
      ? lang === "mr"
        ? "फोटो अपलोड होत आहेत…"
        : lang === "hi"
          ? "फ़ोटो अपलोड हो रही हैं…"
          : "Waiting for photo upload…"
      : inputText.trim().length < 2
        ? lang === "mr"
          ? "वरील पर्याय निवडा किंवा यंत्राचे नाव लिहा"
          : lang === "hi"
            ? "ऊपर से चुनें या मशीन का नाम लिखें"
            : "Pick a quick chip or enter what you're listing"
        : null;

  const handleSubmit = () => {
    if (!canSubmit) return;
    vibrateLight(8);

    const effectiveResourceType = isMandiRide ? "mandi_ride" : activeResourceType;
    const effectiveCategory: LinkCategory = isMandiRide ? "resource" : activeCategory;
    const cleanName = capitalizeEquipmentTitle(inputText.trim().slice(0, 120));

    const mandiDetail = isMandiRide
      ? [
          targetMandi.trim() ? `To ${targetMandi.trim()}` : null,
          spareQuintals ? `${spareQuintals} quintal spare` : null,
          extraNote.trim() || null,
        ]
          .filter(Boolean)
          .join(" · ")
      : extraNote.trim() || null;

    const mergedTerms = [...(detected?.terms ?? []), termsText.trim() || null]
      .filter(Boolean)
      .join(" · ");

    const packedDesc = packSmartText({
      title: isCustomItem ? (displayCustomLabel ?? cleanName) : displayCustomLabel,
      specs: activeBadges,
      visibleText: mandiDetail,
      keywords: [
        ...(detected?.matchedKeywords ?? []),
        ...(displayCustomLabel ? [displayCustomLabel.toLowerCase()] : []),
      ],
    });

    const basePayload = {
      category: effectiveCategory,
      resource_type: effectiveResourceType,
      name: cleanName,
      description: packedDesc,
      custom_text: null,
      condition: condition.trim() || null,
      pricing_model: pricingModel,
      price: isNegotiable ? null : numericPrice,
      negotiable: isNegotiable,
      quantity: isMandiRide && spareQuintals ? Number(spareQuintals) : null,
      unit: isMandiRide ? "quintal" : null,
      service_area: serviceArea.trim() || location?.district || null,
      state: location?.state ?? editingListing?.state ?? null,
      district: location?.district ?? editingListing?.district ?? null,
      latitude: location?.latitude ?? editingListing?.latitude ?? null,
      longitude: location?.longitude ?? editingListing?.longitude ?? null,
      available_from: availableFrom,
      available_to: availableTo,
      terms: mergedTerms || null,
    };

    if (editingListing && onUpdateOptimistic) {
      const updatePayload: UpdateListingPayload = {
        ...basePayload,
        ...(photos.length > 0 ? { photos: photos.map((p) => p.path) } : {}),
      };
      onUpdateOptimistic(editingListing.id, updatePayload, {
        category: basePayload.category,
        resource_type: basePayload.resource_type,
        name: basePayload.name,
        description: basePayload.description,
        condition: basePayload.condition,
        pricing_model: basePayload.pricing_model,
        price: basePayload.price,
        negotiable: basePayload.negotiable,
        quantity: basePayload.quantity,
        unit: basePayload.unit,
        service_area: basePayload.service_area,
        available_from: basePayload.available_from,
        available_to: basePayload.available_to,
        terms: basePayload.terms,
        ...(photos.length > 0 ? { photoUrls: photos.map((p) => p.preview) } : {}),
        updated_at: new Date().toISOString(),
      });
      setReceipt({
        name: cleanName,
        rate: previewRateText,
        area: basePayload.service_area ?? "Your taluka",
        categoryLabel: previewCategoryLabel,
        updated: true,
      });
      return;
    }

    const payload: CreateListingPayload = {
      ...basePayload,
      photos: photos.map((p) => p.path),
    };

    const nowIso = new Date().toISOString();
    const optimisticListing: LinkOverview["listings"][number] = {
      id: `temp-listing-${Date.now()}`,
      owner_id: user?.id ?? "",
      category: payload.category,
      resource_type: payload.resource_type,
      name: payload.name,
      description: payload.description,
      condition: payload.condition,
      pricing_model: payload.pricing_model,
      price: payload.price,
      negotiable: payload.negotiable,
      quantity: payload.quantity,
      unit: payload.unit,
      service_area: payload.service_area,
      state: payload.state,
      district: payload.district,
      latitude: payload.latitude,
      longitude: payload.longitude,
      available_from: payload.available_from,
      available_to: payload.available_to,
      photoUrls: photos.map((p) => p.preview),
      terms: payload.terms,
      status: "available",
      last_confirmed_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };

    onSubmitOptimistic(payload, optimisticListing);
    setReceipt({
      name: cleanName,
      rate: previewRateText,
      area: payload.service_area ?? "Your taluka",
      categoryLabel: previewCategoryLabel,
    });
  };

  return (
    <CreateSheetShell
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? lang === "mr"
            ? "लिस्टिंग संपादित करा"
            : lang === "hi"
              ? "लिस्टिंग एडिट करें"
              : "Edit Listing"
          : lang === "mr"
            ? "माझ्याकडे आहे · यंत्र भाड्याने द्या"
            : lang === "hi"
              ? "मेरे पास है · मशीन किराए पर दें"
              : "I Have · Rent Out Equipment"
      }
      subtitle={
        isEditing
          ? lang === "mr"
            ? "दर, तपशील किंवा उपलब्धता त्वरित बदला."
            : lang === "hi"
              ? "दर, विवरण या उपलब्धता तुरंत बदलें।"
              : "Update your rate, specs, or availability in one tap."
          : lang === "mr"
            ? "कोणतेही यंत्र, वाहन किंवा सेवा लिस्ट करा."
            : lang === "hi"
              ? "कोई भी मशीन, वाहन या सेवा लिस्ट करें।"
              : "List any machine, vehicle, tool, or farm service."
      }
    >
      <AnimatePresence mode="wait">
        {receipt ? (
          <SheetSuccessReceipt
            title={
              receipt.updated
                ? lang === "mr"
                  ? "लिस्टिंग अपडेट झाले"
                  : lang === "hi"
                    ? "लिस्टिंग अपडेट हो गई"
                    : "Listing updated"
                : lang === "mr"
                  ? "लिस्टिंग लाइव्ह झाले"
                  : lang === "hi"
                    ? "लिस्टिंग लाइव हो गई"
                    : "Listing is live"
            }
            subtitle={
              receipt.updated
                ? lang === "mr"
                  ? "तुमचे बदल जवळच्या शेतकऱ्यांना लगेच दिसतील."
                  : lang === "hi"
                    ? "आपके बदलाव आसपास के किसानों को तुरंत दिखेंगे।"
                    : "Your updated rate and details are now live nearby."
                : lang === "mr"
                  ? "तुमच्या तालुक्यातील शेतकऱ्यांना तुमचे यंत्र दिसेल."
                  : lang === "hi"
                    ? "आपके तालुका के किसानों को आपकी मशीन दिखेगी।"
                    : "Nearby farmers in your taluka can now request your availability."
            }
            details={[
              { label: "Listing", value: receipt.name },
              { label: "Category", value: receipt.categoryLabel },
              { label: "Rate", value: receipt.rate },
              { label: "Area", value: receipt.area },
            ]}
            doneLabel={lang === "mr" ? "पूर्ण" : lang === "hi" ? "ठीक है" : "Done"}
            onDone={onClose}
          />
        ) : (
          <motion.div
            key="have-form-step"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {!verified && (
                <div className="flex items-start gap-3 rounded-2xl bg-amber-500/10 p-3.5 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                  <Phone className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-sans text-[12.5px] font-medium leading-snug">
                      {lang === "mr"
                        ? "साधन लिस्ट करण्याआधी प्रोफाइलमध्ये मोबाइल नंबर जोडा."
                        : lang === "hi"
                          ? "मशीन लिस्ट करने से पहले प्रोफ़ाइल में मोबाइल नंबर जोड़ें।"
                          : "Add your mobile number in Profile before listing equipment."}
                    </p>
                    <Link
                      to="/profile"
                      className="mt-2 inline-flex h-8 items-center rounded-full bg-emerald-600 px-3 font-sans text-[12px] font-semibold text-white"
                    >
                      {lang === "mr"
                        ? "प्रोफाइलमध्ये जोडा"
                        : lang === "hi"
                          ? "प्रोफ़ाइल में जोड़ें"
                          : "Add in Profile"}
                    </Link>
                  </div>
                </div>
              )}

              {/* Primary Free-Text Input + 1-Tap Quick-Fill Chips */}
              <div className="space-y-2">
                <label className="block font-sans text-[12.5px] font-semibold text-neutral-700 dark:text-neutral-300">
                  {lang === "mr"
                    ? "तुमच्याकडे काय उपलब्ध आहे?"
                    : lang === "hi"
                      ? "आपके पास क्या उपलब्ध है?"
                      : "What are you listing?"}
                </label>
                <div className="relative flex items-center rounded-2xl border border-emerald-950/[0.08] bg-[#F4F7F5] pr-2 transition-colors focus-within:border-emerald-600/55 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 dark:border-white/[0.08] dark:bg-[#161D19] dark:focus-within:border-emerald-400/55 dark:focus-within:bg-[#121614] dark:focus-within:ring-emerald-400/20">
                  <input
                    type="text"
                    value={inputText}
                    maxLength={180}
                    onChange={(e) => {
                      setInputText(e.target.value);
                      if (!e.target.value.trim()) {
                        setManualCategory(null);
                        unitTouchedRef.current = false;
                        rateTouchedRef.current = false;
                      }
                    }}
                    placeholder={
                      lang === "mr"
                        ? "उदा. महिंद्रा 575 45HP ₹850/तास, फवारणी पंप, ड्रोन…"
                        : lang === "hi"
                          ? "उदा. महिंद्रा 575 45HP ₹850/घंटा, स्प्रेयर पंप, ड्रोन…"
                          : "e.g. Mahindra 575 DI 45HP ₹850/hr, Sprayer, Drone 10L…"
                    }
                    className="h-12 min-w-0 flex-1 bg-transparent px-3.5 font-sans text-[14px] font-medium text-neutral-950 outline-none placeholder:text-neutral-400 dark:text-white dark:placeholder:text-neutral-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      vibrateLight(6);
                      toggleListening();
                    }}
                    aria-label={listening ? "Stop voice input" : "Speak to type"}
                    className={`grid size-8 shrink-0 place-items-center rounded-full transition-colors ${
                      listening
                        ? "bg-rose-600 text-white"
                        : "bg-white text-emerald-700 shadow-2xs dark:bg-[#222C27] dark:text-emerald-300"
                    }`}
                  >
                    {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
                  </button>
                </div>

                {/* 1-Tap Quick-Fill Chips when input is empty */}
                {inputText.trim().length === 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {QUICK_FILL_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setManualCategory(null);
                          setInputText(preset);
                        }}
                        className="h-7 rounded-full border border-emerald-600/20 bg-emerald-50/70 px-2.5 font-sans text-[11.5px] font-semibold text-emerald-800 transition-transform active:scale-[0.96] dark:border-emerald-400/20 dark:bg-[#14201A] dark:text-emerald-300"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* LIVE MORPHING PREVIEW CARD */}
              <div className="rounded-[22px] border border-emerald-600/15 bg-[#F4F7F5] p-3.5 dark:border-emerald-400/15 dark:bg-[#151C18]">
                <div className="flex items-center gap-3.5">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`${activeResourceType}-${displayCustomLabel ?? ""}`}
                      initial={reducedMotion ? false : { scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
                      transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                      className={`flex size-14 shrink-0 items-center justify-center rounded-full bg-white dark:bg-[#1E2923] ${
                        isAutoSelected ? "ring-2 ring-emerald-500/45" : ""
                      }`}
                    >
                      <EquipmentStudioImage
                        resourceType={activeResourceType}
                        customLabel={displayCustomLabel ?? (inputText.trim() || null)}
                        lang={lang}
                        variant="circle"
                      />
                    </motion.div>
                  </AnimatePresence>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-display text-[15px] font-bold text-neutral-950 dark:text-white">
                        {previewTitle}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 font-display text-[12px] font-bold tabular-nums ${
                          isNegotiable || !numericPrice
                            ? "bg-emerald-950/[0.07] text-neutral-700 dark:bg-white/[0.09] dark:text-neutral-200"
                            : "bg-emerald-600/12 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300"
                        }`}
                      >
                        {previewRateText}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-sans text-[12px] text-neutral-600 dark:text-neutral-400">
                      {previewCategoryLabel}
                      {serviceArea.trim() ? ` · ${serviceArea.trim()}` : ""}
                    </p>

                    {/* Crystal-clear silent Auto-Selected indicator (zero AI buttons!) */}
                    {isAutoSelected && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/12 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        <span>Auto-selected: {previewCategoryLabel}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Extracted Spec & Term Pills */}
                <AnimatePresence initial={false}>
                  {activeBadges.length > 0 && (
                    <motion.div
                      key="have-preview-specs"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-emerald-950/[0.06] pt-2.5 dark:border-white/[0.07]">
                        {activeBadges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded-full bg-white px-2.5 py-1 font-sans text-[11px] font-semibold text-emerald-900 dark:bg-[#202B25] dark:text-emerald-200"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Live Spray-Window Context when Sprayer is active */}
              <MitraLinkSprayBanner resourceType={activeResourceType} lang={lang} />

              {/* Clean Wrapping 2-Row Category Override Chips (zero clipped labels!) */}
              <div className="flex flex-wrap gap-1.5">
                {OVERRIDE_CATEGORIES.map((cat) => {
                  const active = activeResourceType === cat.type;
                  return (
                    <button
                      key={cat.type}
                      type="button"
                      onClick={() => {
                        vibrateLight(6);
                        setManualCategory({
                          category: cat.category,
                          resourceType: cat.type,
                          lockedAtText: inputText.trim().toLowerCase(),
                        });
                        if (cat.type !== "transport") setMandiRideMode(false);
                      }}
                      className={`h-8 rounded-full px-3 font-sans text-[12px] font-semibold transition-all active:scale-[0.96] ${
                        active
                          ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                          : "border border-emerald-950/[0.08] bg-[#F4F7F5] text-neutral-700 hover:border-emerald-600/35 dark:border-white/[0.08] dark:bg-[#161D19] dark:text-neutral-300"
                      }`}
                    >
                      {cat.label[lang]}
                    </button>
                  );
                })}
              </div>

              {/* Mandi Ride option when Transport is active */}
              {isTransport && (
                <div className="rounded-2xl border border-emerald-950/[0.06] bg-[#F4F7F5] p-3.5 dark:border-white/[0.07] dark:bg-[#161D19]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-sans text-[13px] font-semibold text-neutral-950 dark:text-white">
                        {lang === "mr"
                          ? "मंडी राइड शेअर करा"
                          : lang === "hi"
                            ? "मंडी राइड शेयर करें"
                            : "Share space on a Mandi Ride"}
                      </p>
                      <p className="font-sans text-[11.5px] text-neutral-500 dark:text-neutral-400">
                        {lang === "mr"
                          ? "एपीएमसीला जाताना इतर शेतकऱ्यांचा माल न्या"
                          : lang === "hi"
                            ? "मंडी जाते समय पास के किसानों का माल ले जाएँ"
                            : "Split fuel cost with nearby farmers heading to the same APMC"}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={mandiRideMode}
                      onClick={() => {
                        vibrateLight(6);
                        setMandiRideMode((v) => !v);
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        mandiRideMode ? "bg-emerald-600" : "bg-neutral-300 dark:bg-neutral-700"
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
                    <div className="mt-3 grid grid-cols-[1fr_104px] gap-2">
                      <input
                        value={targetMandi}
                        onChange={(e) => setTargetMandi(e.target.value)}
                        placeholder="Target APMC (e.g. Lasalgaon)"
                        className="h-10 rounded-xl bg-white px-3 font-sans text-[12.5px] font-medium text-neutral-950 outline-none dark:bg-[#1E2622] dark:text-white"
                      />
                      <input
                        inputMode="numeric"
                        value={spareQuintals}
                        onChange={(e) => setSpareQuintals(e.target.value.replace(/\D/g, ""))}
                        placeholder="Spare qtl"
                        className="h-10 rounded-xl bg-white px-3 font-sans text-[12.5px] font-medium tabular-nums text-neutral-950 outline-none dark:bg-[#1E2622] dark:text-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Rate + Sliding Billing Unit Pill + Category & Unit-Aware Quick Rate Chips */}
              <div className="space-y-2.5">
                <span className="block font-sans text-[12.5px] font-semibold text-neutral-700 dark:text-neutral-300">
                  {lang === "mr" ? "भाडे (₹)" : lang === "hi" ? "भाड़ा (₹)" : "Rate"}
                </span>

                <div className="relative grid grid-cols-4 rounded-full bg-[#F1F5F2] p-1 dark:bg-[#161D19]">
                  {RATE_UNIT_OPTIONS.map((opt) => {
                    const active = pricingModel === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          unitTouchedRef.current = true;
                          setPricingModel(opt.id);
                        }}
                        className={`relative z-10 flex h-9 items-center justify-center rounded-full px-1 font-sans text-[11.5px] font-semibold transition-colors ${
                          active
                            ? "text-white dark:text-neutral-950"
                            : "text-neutral-600 dark:text-neutral-300"
                        }`}
                      >
                        {active && (
                          <motion.span
                            {...(!reducedMotion ? { layoutId: "have-rate-unit-pill" } : {})}
                            transition={SNAPPY_PILL_SPRING}
                            className="absolute inset-0 -z-10 rounded-full bg-emerald-600 shadow-[0_2px_8px_-3px_rgba(5,150,105,0.55)] dark:bg-emerald-500 dark:shadow-none"
                          />
                        )}
                        <span className="truncate">{opt.label[lang]}</span>
                      </button>
                    );
                  })}
                </div>

                {!isNegotiable && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 rounded-2xl border border-emerald-950/[0.08] bg-[#F4F7F5] px-3.5 transition-colors focus-within:border-emerald-600/55 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 dark:border-white/[0.08] dark:bg-[#161D19] dark:focus-within:border-emerald-400/55 dark:focus-within:bg-[#121614]">
                      <span className="font-sans text-[14px] font-bold text-emerald-700 dark:text-emerald-400">
                        ₹
                      </span>
                      <input
                        inputMode="numeric"
                        value={price}
                        onChange={(e) => {
                          rateTouchedRef.current = true;
                          setPrice(e.target.value.replace(/\D/g, ""));
                        }}
                        placeholder={String(quickRates[1] ?? 800)}
                        aria-label="Rate in rupees"
                        className="h-11 w-full bg-transparent font-sans text-[15px] font-bold tabular-nums text-neutral-950 outline-none placeholder:text-neutral-400 dark:text-white dark:placeholder:text-neutral-500"
                      />
                      <span className="shrink-0 font-sans text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
                        {activeUnitOption.suffix[lang]}
                      </span>
                    </div>

                    {/* Category + Billing Unit-Aware Quick-Fill Rate Helper Chips */}
                    <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                      <span className="font-sans text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                        Quick fill ({activeUnitOption.label[lang].toLowerCase()}):
                      </span>
                      {quickRates.map((amt) => {
                        const selected = price === String(amt);
                        return (
                          <button
                            key={`${pricingModel}-${amt}`}
                            type="button"
                            onClick={() => {
                              vibrateLight(6);
                              rateTouchedRef.current = true;
                              setPrice(String(amt));
                            }}
                            className={`h-7 rounded-full px-2.5 font-sans text-[11.5px] font-semibold tabular-nums transition-all active:scale-[0.96] ${
                              selected
                                ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                                : "bg-[#F1F5F2] text-neutral-700 hover:bg-emerald-50 dark:bg-[#1A231E] dark:text-neutral-300"
                            }`}
                          >
                            {inr(amt)}
                          </button>
                        );
                      })}
                    </div>

                    {/* Real Nearby Fair-Rate Hint — STRICTLY shown only when >= 2 real DB rows exist */}
                    {fairRateHint && (
                      <p className="px-1 font-sans text-[11.5px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                        {lang === "mr"
                          ? `जवळचा दर: ${inr(fairRateHint.min)}–${inr(fairRateHint.max)}${fairRateHint.suffix}`
                          : lang === "hi"
                            ? `आसपास का दर: ${inr(fairRateHint.min)}–${inr(fairRateHint.max)}${fairRateHint.suffix}`
                            : `Nearby range: ${inr(fairRateHint.min)}–${inr(fairRateHint.max)}${fairRateHint.suffix}`}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Service Area / Taluka */}
              <div>
                <label className="mb-1.5 block font-sans text-[12.5px] font-semibold text-neutral-700 dark:text-neutral-300">
                  {lang === "mr"
                    ? "तालुका / सेवा भाग"
                    : lang === "hi"
                      ? "तालुका / सेवा क्षेत्र"
                      : "Taluka / Service area"}
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-950/[0.08] bg-[#F4F7F5] px-3.5 transition-colors focus-within:border-emerald-600/55 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 dark:border-white/[0.08] dark:bg-[#161D19] dark:focus-within:border-emerald-400/55 dark:focus-within:bg-[#121614]">
                  <MapPin className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <input
                    value={serviceArea}
                    onChange={(e) => setServiceArea(e.target.value)}
                    placeholder={
                      lang === "mr"
                        ? "तुमचा तालुका किंवा जवळची गावे"
                        : lang === "hi"
                          ? "आपका तालुका या पास के गाँव"
                          : "Your taluka or nearby villages"
                    }
                    className="h-11 w-full bg-transparent font-sans text-[14px] font-medium text-neutral-950 outline-none placeholder:text-neutral-400 dark:text-white dark:placeholder:text-neutral-500"
                  />
                </div>
              </div>

              {/* Collapsible Optional Photos, Dates & Terms */}
              <div className="overflow-hidden rounded-2xl border border-emerald-950/[0.06] bg-[#F4F7F5] dark:border-white/[0.07] dark:bg-[#151C18]">
                <button
                  type="button"
                  onClick={() => {
                    vibrateLight(6);
                    setShowOptional((v) => !v);
                  }}
                  aria-expanded={showOptional}
                  className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left font-sans text-[12.5px] font-semibold text-emerald-800 dark:text-emerald-300"
                >
                  <span>
                    {lang === "mr"
                      ? "+ फोटो, तारखा किंवा अटी जोडा (ऐच्छिक)"
                      : lang === "hi"
                        ? "+ फ़ोटो, तारीख या शर्तें जोड़ें (वैकल्पिक)"
                        : "+ Add photos, dates or terms (optional)"}
                  </span>
                  <ChevronDown
                    className={`size-4 shrink-0 text-emerald-600 transition-transform duration-200 dark:text-emerald-400 ${
                      showOptional ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showOptional && (
                  <div className="space-y-3.5 border-t border-black/[0.06] px-4 pt-3.5 pb-4 dark:border-white/[0.07]">
                    <div>
                      <span className="mb-1.5 block font-sans text-[11.5px] font-semibold text-neutral-500 dark:text-neutral-400">
                        {lang === "mr"
                          ? "फोटो (जास्तीत जास्त 5)"
                          : lang === "hi"
                            ? "फ़ोटो (अधिकतम 5)"
                            : "Photos (up to 5)"}
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {photos.map((photo) => (
                          <div key={photo.path} className="relative">
                            <img
                              src={photo.preview}
                              alt="Uploaded equipment"
                              className="size-16 rounded-2xl object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => void removePhoto(photo.path)}
                              aria-label="Remove photo"
                              className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950"
                            >
                              <X className="size-3" />
                            </button>
                          </div>
                        ))}
                        {photos.length < 5 && (
                          <label className="grid size-16 cursor-pointer place-items-center rounded-2xl border border-dashed border-emerald-600/35 bg-white font-sans text-[10px] font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-[#1E2622] dark:text-emerald-300">
                            {uploading ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Upload className="size-4" />
                            )}
                            <span>{uploading ? "…" : "Photo"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={uploading || photos.length >= 5}
                              className="hidden"
                              onChange={(e) => {
                                void uploadPhotos(e.target.files);
                                e.currentTarget.value = "";
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="mb-1 block font-sans text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
                          Available from
                        </span>
                        <input
                          type="date"
                          value={availableFrom}
                          onChange={(e) => setAvailableFrom(e.target.value)}
                          className={FIELD_INPUT}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block font-sans text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
                          Available to
                        </span>
                        <input
                          type="date"
                          value={availableTo}
                          min={availableFrom || undefined}
                          onChange={(e) => setAvailableTo(e.target.value)}
                          className={FIELD_INPUT}
                        />
                      </label>
                    </div>

                    <input
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      placeholder="Condition (e.g. Recently serviced)"
                      className={FIELD_INPUT}
                    />

                    <textarea
                      value={extraNote}
                      maxLength={400}
                      onChange={(e) => setExtraNote(e.target.value)}
                      placeholder="Extra machine details or attachments…"
                      className="min-h-16 w-full rounded-2xl border border-emerald-950/[0.08] bg-white p-3 font-sans text-[13.5px] font-medium text-neutral-950 outline-none placeholder:text-neutral-400 focus:border-emerald-600/50 dark:border-white/[0.08] dark:bg-[#1E2622] dark:text-white dark:placeholder:text-neutral-500"
                    />

                    <input
                      value={termsText}
                      maxLength={240}
                      onChange={(e) => setTermsText(e.target.value)}
                      placeholder="Terms (e.g. Diesel extra, morning booking)"
                      className={FIELD_INPUT}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Footer CTA + Helpful Disabled Hint */}
            <div className="shrink-0 border-t border-black/[0.06] bg-white px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:border-white/[0.07] dark:bg-[#111513]">
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleSubmit}
                className="flex h-12 w-full items-center justify-center rounded-full bg-emerald-600 font-sans text-[14.5px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(5,150,105,0.65)] transition-transform hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-45 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
              >
                {isEditing
                  ? lang === "mr"
                    ? "बदल जतन करा"
                    : lang === "hi"
                      ? "बदलाव सेव करें"
                      : "Save Changes"
                  : lang === "mr"
                    ? "यंत्र लिस्ट करा"
                    : lang === "hi"
                      ? "मशीन लिस्ट करें"
                      : "Publish Listing"}
              </button>
              {!canSubmit && disabledHint && (
                <p className="mt-2 text-center font-sans text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
                  {disabledHint}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </CreateSheetShell>
  );
}

/* =========================================================================
   2. UNIFIED "I NEED · REQUEST EQUIPMENT" SHEET
   ========================================================================= */

export function UberNeedSheet({
  open,
  initialResourceType,
  lang,
  onClose,
  onSubmitOptimistic,
}: {
  open: boolean;
  initialResourceType?: string | undefined;
  lang: Lang;
  onClose: () => void;
  onSubmitOptimistic: (payload: CreateRequestPayload, optimisticRequest: LinkRequest) => void;
}) {
  const { user } = useAuth();
  const { location } = useLocationContext();
  const reducedMotion = useReducedMotion();
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const [inputText, setInputText] = useState("");
  const [manualCategory, setManualCategory] = useState<ManualCategoryOverride | null>(null);
  const [slotMode, setSlotMode] = useState<"now" | "later">("now");
  const [neededDate, setNeededDate] = useState(todayIsoDate());
  const [slotPeriod, setSlotPeriod] = useState<"am" | "pm" | null>(null);
  const [note, setNote] = useState("");
  const [farmPin, setFarmPin] = useState<{ lat: number; lng: number } | null>(null);
  const [pinningGps, setPinningGps] = useState(false);
  const [budgetMax, setBudgetMax] = useState("");
  const [showOptional, setShowOptional] = useState(false);
  const [receipt, setReceipt] = useState<{
    item: string;
    categoryLabel: string;
    when: string;
    area: string;
  } | null>(null);

  const budgetTouchedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setInputText("");
    setManualCategory(null);
    setSlotMode("now");
    setNeededDate(todayIsoDate());
    setSlotPeriod(null);
    setNote("");
    setBudgetMax("");
    setShowOptional(false);
    setReceipt(null);
    budgetTouchedRef.current = false;
    setFarmPin(null);
    setPinningGps(false);
  }, [open, initialResourceType]);

  const { listening, toggleListening } = useVoiceDictation(lang, (spoken) => {
    setInputText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
  });

  const detected = useSilentAutoDetect(inputText, open);
  const useManual = shouldUseManualOverride(manualCategory, inputText, detected);

  useEffect(() => {
    if (manualCategory && !useManual) {
      setManualCategory(null);
    }
  }, [manualCategory, useManual]);

  useEffect(() => {
    if (detected?.rate != null && !budgetTouchedRef.current) {
      setBudgetMax(String(detected.rate));
    }
  }, [detected]);

  const fallbackType: EquipmentResourceKey = initialResourceType
    ? getEquipmentAsset(initialResourceType).type
    : "tractor";

  const activeResourceType: EquipmentResourceKey = useManual
    ? manualCategory!.resourceType
    : (detected?.resourceType ?? fallbackType);

  const activeCategory: LinkCategory = useManual
    ? manualCategory!.category
    : (detected?.category ?? getEquipmentAsset(activeResourceType).category);

  const isCustomItem =
    activeResourceType === "other_machine" ||
    activeResourceType === "other_resource" ||
    Boolean(detected?.isCustom && !useManual);

  const displayCustomLabel = !useManual && detected?.customLabel ? detected.customLabel : null;

  const isAutoSelected = Boolean(inputText.trim().length >= 2 && detected && !useManual);

  const activeBadges = useMemo(() => {
    const items: string[] = [];
    if (detected?.specs) items.push(...detected.specs);
    if (detected?.terms) items.push(...detected.terms);
    return items.slice(0, 5);
  }, [detected]);

  const previewTitle = inputText.trim()
    ? capitalizeEquipmentTitle(inputText)
    : (displayCustomLabel ?? getEquipmentAsset(activeResourceType).label[lang]);

  const previewCategoryLabel = displayCustomLabel ?? typeLabel(activeResourceType, lang);

  const tomorrow = addDaysIsoDate(1);
  const in2Days = addDaysIsoDate(2);
  const activePreset =
    neededDate === tomorrow && slotPeriod === "am"
      ? "tomorrow_am"
      : neededDate === tomorrow && slotPeriod === "pm"
        ? "tomorrow_pm"
        : neededDate === in2Days && slotPeriod === null
          ? "in_2_days"
          : "pick";

  const canSubmit =
    Boolean(neededDate) &&
    (inputText.trim().length > 0 || Boolean(manualCategory) || Boolean(initialResourceType));

  const handleSubmit = () => {
    if (!canSubmit) return;
    vibrateLight(8);

    const slotLabel =
      slotMode === "later" && slotPeriod === "am"
        ? "Morning slot"
        : slotMode === "later" && slotPeriod === "pm"
          ? "Afternoon / Evening slot"
          : null;

    const visibleNote = [slotLabel, note.trim() || null].filter(Boolean).join(" · ") || null;
    const rawTitle = inputText.trim()
      ? capitalizeEquipmentTitle(inputText.trim().slice(0, 80))
      : null;
    const effectiveTitle = isCustomItem
      ? (displayCustomLabel ?? rawTitle)
      : (displayCustomLabel ?? rawTitle);

    const packedNote = packSmartText({
      title: effectiveTitle,
      specs: activeBadges,
      visibleText: visibleNote,
      keywords: [
        ...(detected?.matchedKeywords ?? []),
        ...(effectiveTitle ? [effectiveTitle.toLowerCase()] : []),
      ],
    });

    const parsedMax = budgetMax ? Number(budgetMax) : null;
    const hasBudget = parsedMax != null && Number.isFinite(parsedMax) && parsedMax > 0;

    const payload: CreateRequestPayload = {
      category: activeCategory,
      resource_type: activeResourceType,
      needed_date: neededDate,
      time_from: null,
      time_to: null,
      quantity: null,
      note: packedNote,
      custom_text: null,
      state: location?.state ?? null,
      district: location?.district ?? null,
      latitude: farmPin?.lat ?? location?.latitude ?? null,
      longitude: farmPin?.lng ?? location?.longitude ?? null,
      budget_mode: hasBudget ? "max" : "none",
      budget_min: null,
      budget_max: hasBudget ? parsedMax : null,
      budget_unit:
        detected?.pricingModel && detected.pricingModel !== "negotiable"
          ? detected.pricingModel
          : null,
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
      budget_mode: payload.budget_mode,
      budget_min: null,
      budget_max: payload.budget_max,
      budget_unit: payload.budget_unit,
      status: "searching",
      created_at: nowIso,
      updated_at: nowIso,
    };

    onSubmitOptimistic(payload, optimisticRequest);
    setReceipt({
      item: effectiveTitle ?? typeLabel(activeResourceType, lang),
      categoryLabel: previewCategoryLabel,
      when:
        slotMode === "now"
          ? "Today"
          : `${formatShortDate(neededDate)}${slotPeriod === "am" ? " · AM" : slotPeriod === "pm" ? " · PM" : ""}`,
      area: location?.district ?? "Your taluka",
    });
  };

  return (
    <CreateSheetShell
      open={open}
      onClose={onClose}
      title={
        lang === "mr"
          ? "मला हवे आहे · यंत्र बुक करा"
          : lang === "hi"
            ? "मुझे चाहिए · मशीन अनुरोध"
            : "I Need · Request Equipment"
      }
      subtitle={
        lang === "mr"
          ? "तुम्हाला काय आणि कधी हवे ते जवळच्या मालकांना कळवा."
          : lang === "hi"
            ? "आपको क्या और कब चाहिए, आसपास के मालिकों को बताएँ।"
            : "Tell nearby owners what you need and when."
      }
    >
      <AnimatePresence mode="wait">
        {receipt ? (
          <SheetSuccessReceipt
            title={
              lang === "mr"
                ? "विनंती पाठवली"
                : lang === "hi"
                  ? "अनुरोध पोस्ट हुआ"
                  : "Request posted"
            }
            subtitle={
              lang === "mr"
                ? "तुमच्या तालुक्यातील उपलब्ध मालक शोधत आहोत."
                : lang === "hi"
                  ? "आपके तालुका में उपलब्ध मालिकों से मिलान कर रहे हैं।"
                  : "Checking nearby owners in your taluka for a match."
            }
            details={[
              { label: "Equipment", value: receipt.item },
              { label: "Category", value: receipt.categoryLabel },
              { label: "Schedule", value: receipt.when },
              { label: "Area", value: receipt.area },
            ]}
            doneLabel={lang === "mr" ? "पूर्ण" : lang === "hi" ? "ठीक है" : "Done"}
            onDone={onClose}
          />
        ) : (
          <motion.div
            key="need-form-step"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Prominent Free-Text Input + Quick-Fill Chips */}
              <div className="space-y-2">
                <label className="block font-sans text-[12.5px] font-semibold text-neutral-700 dark:text-neutral-300">
                  {lang === "mr"
                    ? "तुम्हाला काय हवे आहे?"
                    : lang === "hi"
                      ? "आपको क्या चाहिए?"
                      : "What do you need?"}
                </label>
                <div className="relative flex items-center rounded-2xl border border-emerald-950/[0.08] bg-[#F4F7F5] pr-2 transition-colors focus-within:border-emerald-600/55 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 dark:border-white/[0.08] dark:bg-[#161D19] dark:focus-within:border-emerald-400/55 dark:focus-within:bg-[#121614] dark:focus-within:ring-emerald-400/20">
                  <input
                    type="text"
                    value={inputText}
                    maxLength={180}
                    onChange={(e) => {
                      setInputText(e.target.value);
                      if (!e.target.value.trim()) {
                        setManualCategory(null);
                        budgetTouchedRef.current = false;
                      }
                    }}
                    placeholder={
                      lang === "mr"
                        ? "उदा. फवारणी पंप, कांदा लागवड मजूर, ड्रोन…"
                        : lang === "hi"
                          ? "उदा. स्प्रेयर पंप, प्याज़ बुवाई मज़दूर, ड्रोन…"
                          : "e.g. Drone sprayer 10L, 6 onion sowing labour, tractor…"
                    }
                    className="h-12 min-w-0 flex-1 bg-transparent px-3.5 font-sans text-[14px] font-medium text-neutral-950 outline-none placeholder:text-neutral-400 dark:text-white dark:placeholder:text-neutral-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      vibrateLight(6);
                      toggleListening();
                    }}
                    aria-label={listening ? "Stop voice input" : "Speak to type"}
                    className={`grid size-8 shrink-0 place-items-center rounded-full transition-colors ${
                      listening
                        ? "bg-rose-600 text-white"
                        : "bg-white text-emerald-700 shadow-2xs dark:bg-[#222C27] dark:text-emerald-300"
                    }`}
                  >
                    {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
                  </button>
                </div>

                {inputText.trim().length === 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {QUICK_FILL_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setManualCategory(null);
                          setInputText(preset);
                        }}
                        className="h-7 rounded-full border border-emerald-600/20 bg-emerald-50/70 px-2.5 font-sans text-[11.5px] font-semibold text-emerald-800 transition-transform active:scale-[0.96] dark:border-emerald-400/20 dark:bg-[#14201A] dark:text-emerald-300"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* LIVE MORPHING PREVIEW CARD */}
              <div className="rounded-[22px] border border-emerald-600/15 bg-[#F4F7F5] p-3.5 dark:border-emerald-400/15 dark:bg-[#151C18]">
                <div className="flex items-center gap-3.5">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`need-${activeResourceType}-${displayCustomLabel ?? ""}`}
                      initial={reducedMotion ? false : { scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
                      transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                      className={`flex size-14 shrink-0 items-center justify-center rounded-full bg-white dark:bg-[#1E2923] ${
                        isAutoSelected ? "ring-2 ring-emerald-500/45" : ""
                      }`}
                    >
                      <EquipmentStudioImage
                        resourceType={activeResourceType}
                        customLabel={displayCustomLabel ?? (inputText.trim() || null)}
                        lang={lang}
                        variant="circle"
                      />
                    </motion.div>
                  </AnimatePresence>

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-[15px] font-bold text-neutral-950 dark:text-white">
                      {previewTitle}
                    </p>
                    <p className="mt-0.5 truncate font-sans text-[12px] text-neutral-600 dark:text-neutral-400">
                      {previewCategoryLabel} ·{" "}
                      {slotMode === "now"
                        ? lang === "mr"
                          ? "आज"
                          : lang === "hi"
                            ? "आज"
                            : "Today"
                        : `${formatShortDate(neededDate)}${
                            slotPeriod === "am"
                              ? " · AM"
                              : slotPeriod === "pm"
                                ? " · PM"
                                : ""
                          }`}
                    </p>

                    {isAutoSelected && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/12 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        <span>Auto-selected: {previewCategoryLabel}</span>
                      </div>
                    )}
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {activeBadges.length > 0 && (
                    <motion.div
                      key="need-preview-specs"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-emerald-950/[0.06] pt-2.5 dark:border-white/[0.07]">
                        {activeBadges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded-full bg-white px-2.5 py-1 font-sans text-[11px] font-semibold text-emerald-900 dark:bg-[#202B25] dark:text-emerald-200"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Live Spray-Window Context when Sprayer is active */}
              <MitraLinkSprayBanner resourceType={activeResourceType} lang={lang} />

              {/* Clean Wrapping Category Override Chips */}
              <div className="flex flex-wrap gap-1.5">
                {OVERRIDE_CATEGORIES.map((cat) => {
                  const active = activeResourceType === cat.type;
                  return (
                    <button
                      key={cat.type}
                      type="button"
                      onClick={() => {
                        vibrateLight(6);
                        setManualCategory({
                          category: cat.category,
                          resourceType: cat.type,
                          lockedAtText: inputText.trim().toLowerCase(),
                        });
                      }}
                      className={`h-8 rounded-full px-3 font-sans text-[12px] font-semibold transition-all active:scale-[0.96] ${
                        active
                          ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                          : "border border-emerald-950/[0.08] bg-[#F4F7F5] text-neutral-700 hover:border-emerald-600/35 dark:border-white/[0.08] dark:bg-[#161D19] dark:text-neutral-300"
                      }`}
                    >
                      {cat.label[lang]}
                    </button>
                  );
                })}
              </div>

              {/* Sliding Timing Picker: Now (Today) vs Later (Schedule) */}
              <div className="space-y-3 rounded-[20px] bg-[#F4F7F5] p-3.5 dark:bg-[#161D19]">
                <div className="relative grid grid-cols-2 rounded-full bg-emerald-950/[0.06] p-1 dark:bg-white/[0.07]">
                  {(["now", "later"] as const).map((mode) => {
                    const active = slotMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setSlotMode(mode);
                          if (mode === "now") {
                            setNeededDate(todayIsoDate());
                            setSlotPeriod(null);
                          } else if (neededDate <= todayIsoDate()) {
                            setNeededDate(tomorrow);
                            setSlotPeriod("am");
                          }
                        }}
                        className={`relative z-10 flex h-9 items-center justify-center rounded-full font-sans text-[12.5px] font-semibold transition-colors ${
                          active
                            ? "text-white dark:text-neutral-950"
                            : "text-neutral-600 dark:text-neutral-300"
                        }`}
                      >
                        {active && (
                          <motion.span
                            {...(!reducedMotion ? { layoutId: "need-sheet-slot-pill" } : {})}
                            transition={SNAPPY_PILL_SPRING}
                            className="absolute inset-0 -z-10 rounded-full bg-emerald-600 shadow-[0_2px_8px_-3px_rgba(5,150,105,0.55)] dark:bg-emerald-500 dark:shadow-none"
                          />
                        )}
                        <span>
                          {mode === "now"
                            ? lang === "mr"
                              ? "आज (आत्ता)"
                              : lang === "hi"
                                ? "आज (अभी)"
                                : "Now (Today)"
                            : lang === "mr"
                              ? "नंतर (तारीख)"
                              : lang === "hi"
                                ? "बाद में (तारीख)"
                                : "Later (Schedule)"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence initial={false}>
                  {slotMode === "later" && (
                    <motion.div
                      key="need-later-presets"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.16 }}
                      className="overflow-hidden"
                    >
                      <div className="grid grid-cols-2 gap-2 pt-0.5 sm:grid-cols-4">
                        {[
                          {
                            id: "tomorrow_am",
                            label:
                              lang === "mr"
                                ? "उद्या सकाळ"
                                : lang === "hi"
                                  ? "कल सुबह"
                                  : "Tomorrow AM",
                            onClick: () => {
                              setNeededDate(tomorrow);
                              setSlotPeriod("am");
                            },
                          },
                          {
                            id: "tomorrow_pm",
                            label:
                              lang === "mr"
                                ? "उद्या दुपार"
                                : lang === "hi"
                                  ? "कल शाम"
                                  : "Tomorrow PM",
                            onClick: () => {
                              setNeededDate(tomorrow);
                              setSlotPeriod("pm");
                            },
                          },
                          {
                            id: "in_2_days",
                            label:
                              lang === "mr"
                                ? "२ दिवसांत"
                                : lang === "hi"
                                  ? "2 दिन बाद"
                                  : "In 2 Days",
                            onClick: () => {
                              setNeededDate(in2Days);
                              setSlotPeriod(null);
                            },
                          },
                        ].map((preset) => {
                          const active = activePreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                vibrateLight(6);
                                preset.onClick();
                              }}
                              className={`flex h-10 items-center justify-center rounded-full px-2.5 font-sans text-[12px] font-semibold transition-all active:scale-[0.97] ${
                                active
                                  ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                                  : "bg-white text-neutral-800 hover:bg-emerald-50/70 dark:bg-[#1E2622] dark:text-neutral-200 dark:hover:bg-[#232D28]"
                              }`}
                            >
                              <span className="truncate">{preset.label}</span>
                            </button>
                          );
                        })}

                        <label
                          onClick={() => {
                            vibrateLight(6);
                            try {
                              dateInputRef.current?.showPicker?.();
                            } catch {
                              // Fallback to overlaid native input
                            }
                          }}
                          className={`relative flex h-10 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-full px-2.5 font-sans text-[12px] font-semibold transition-all active:scale-[0.97] ${
                            activePreset === "pick"
                              ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                              : "bg-white text-neutral-800 hover:bg-emerald-50/70 dark:bg-[#1E2622] dark:text-neutral-200 dark:hover:bg-[#232D28]"
                          }`}
                        >
                          <CalendarDays className="size-3.5 shrink-0" />
                          <span className="truncate">
                            {activePreset === "pick"
                              ? formatShortDate(neededDate)
                              : lang === "mr"
                                ? "तारीख निवडा"
                                : lang === "hi"
                                  ? "तारीख चुनें"
                                  : "Pick date"}
                          </span>
                          <input
                            ref={dateInputRef}
                            type="date"
                            value={neededDate}
                            min={todayIsoDate()}
                            onChange={(e) => {
                              if (e.target.value) {
                                setNeededDate(e.target.value);
                                setSlotPeriod(null);
                              }
                            }}
                            aria-label="Pick required date"
                            className="absolute inset-0 size-full cursor-pointer opacity-0"
                          />
                        </label>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <input
                  type="text"
                  value={note}
                  maxLength={240}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    lang === "mr"
                      ? "एकर, गाव किंवा वेळेचा तपशील (ऐच्छिक)"
                      : lang === "hi"
                        ? "एकड़, गाँव या समय का विवरण (वैकल्पिक)"
                        : "Acres, village, or timing note (optional)"
                  }
                  className="h-11 w-full rounded-xl bg-white px-3.5 font-sans text-[13.5px] text-neutral-950 outline-none placeholder:text-neutral-400 focus:ring-2 focus:ring-emerald-600/35 dark:bg-[#1E2622] dark:text-white dark:placeholder:text-neutral-500"
                />

                {/* Optional compact Set Farm Pin button */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={pinningGps}
                    onClick={() => {
                      vibrateLight(6);
                      if (farmPin) {
                        setFarmPin(null);
                        return;
                      }
                      if (typeof navigator === "undefined" || !navigator.geolocation) {
                        toast.error("GPS is unavailable on this device.");
                        return;
                      }
                      setPinningGps(true);
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          setFarmPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                          setPinningGps(false);
                          toast.success("Farm GPS pin attached.");
                        },
                        () => {
                          setPinningGps(false);
                          toast.error("Location permission off — you can also set the pin later.");
                        },
                        { enableHighAccuracy: true, timeout: 10_000 },
                      );
                    }}
                    className={`inline-flex h-8.5 items-center gap-1.5 rounded-full border px-3 font-sans text-[12px] font-semibold transition-colors active:scale-[0.97] ${
                      farmPin
                        ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-emerald-950/[0.08] bg-white text-neutral-700 hover:border-emerald-600/30 dark:border-white/[0.08] dark:bg-[#1E2622] dark:text-neutral-200"
                    }`}
                  >
                    {pinningGps ? (
                      <Loader2 className="size-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <MapPin className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span>
                      {farmPin
                        ? lang === "mr"
                          ? "शेत पिन जोडला ✓"
                          : lang === "hi"
                            ? "खेत पिन जोड़ा ✓"
                            : "Farm pin set ✓"
                        : lang === "mr"
                          ? "शेत पिन जोडा (ऐच्छिक)"
                          : lang === "hi"
                            ? "खेत पिन जोड़ें (वैकल्पिक)"
                            : "Set Farm Pin (optional)"}
                    </span>
                  </button>
                  {farmPin && (
                    <span className="truncate font-mono text-[10.5px] text-emerald-700 tabular-nums dark:text-emerald-400">
                      {farmPin.lat.toFixed(4)}, {farmPin.lng.toFixed(4)}
                    </span>
                  )}
                </div>
              </div>

              {/* Optional Budget Drawer */}
              <div className="overflow-hidden rounded-2xl border border-emerald-950/[0.06] bg-[#F4F7F5] dark:border-white/[0.07] dark:bg-[#151C18]">
                <button
                  type="button"
                  onClick={() => {
                    vibrateLight(6);
                    setShowOptional((v) => !v);
                  }}
                  aria-expanded={showOptional}
                  className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left font-sans text-[12.5px] font-semibold text-emerald-800 dark:text-emerald-300"
                >
                  <span>
                    {lang === "mr"
                      ? "+ अंदाजपत्रक जोडा (ऐच्छिक)"
                      : lang === "hi"
                        ? "+ बजट जोड़ें (वैकल्पिक)"
                        : "+ Add target budget (optional)"}
                  </span>
                  <ChevronDown
                    className={`size-4 shrink-0 text-emerald-600 transition-transform duration-200 dark:text-emerald-400 ${
                      showOptional ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {showOptional && (
                  <div className="border-t border-black/[0.06] px-4 pt-3 pb-4 dark:border-white/[0.07]">
                    <div className="flex items-center gap-2 rounded-2xl bg-white px-3.5 dark:bg-[#1E2622]">
                      <span className="font-sans text-[14px] font-bold text-emerald-700 dark:text-emerald-400">
                        ₹
                      </span>
                      <input
                        inputMode="numeric"
                        value={budgetMax}
                        onChange={(e) => {
                          budgetTouchedRef.current = true;
                          setBudgetMax(e.target.value.replace(/\D/g, ""));
                        }}
                        placeholder="Max budget (optional)"
                        className="h-11 w-full bg-transparent font-sans text-[14px] font-semibold tabular-nums text-neutral-950 outline-none placeholder:text-neutral-400 dark:text-white dark:placeholder:text-neutral-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Footer CTA + Helper Hint */}
            <div className="shrink-0 border-t border-black/[0.06] bg-white px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:border-white/[0.07] dark:bg-[#111513]">
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleSubmit}
                className="flex h-12 w-full items-center justify-center rounded-full bg-emerald-600 font-sans text-[14.5px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(5,150,105,0.65)] transition-transform hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-45 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
              >
                {lang === "mr"
                  ? "विनंती पोस्ट करा"
                  : lang === "hi"
                    ? "अनुरोध पोस्ट करें"
                    : "Post Request"}
              </button>
              {!canSubmit && (
                <p className="mt-2 text-center font-sans text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
                  {lang === "mr"
                    ? "वरील पर्याय निवडा किंवा तुम्हाला काय हवे ते लिहा"
                    : lang === "hi"
                      ? "ऊपर से चुनें या बताएँ आपको क्या चाहिए"
                      : "Pick a quick chip or tell us what you need"}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </CreateSheetShell>
  );
}
