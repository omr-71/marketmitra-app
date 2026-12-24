import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Share2, Trash2 } from "lucide-react";
import { DiagnoseCameraModal } from "@/components/DiagnoseCameraModal";
import { findDiagnoseCropOption, isDiagnoseAssetAvailable } from "@/lib/diagnose-assets";
import {
  cleanIssueTitle,
  isSoilDrenchIssue,
  shortVerdictLine,
  suggestPackSize,
} from "@/lib/diagnose-plan";

export type DiagnoseSeverity = "low" | "moderate" | "high" | "none";
export type DiagnoseIssueType =
  "fungal" | "bacterial" | "viral" | "pest" | "nutrient" | "healthy" | "unclear";

export interface DiagnoseProduct {
  rank: "primary" | "backup";
  name: string;
  activeIngredient: string;
  formulation?: string;
  modeTag?: string;
  brandExamples?: string[];
  doseValuePerLiter: number | null;
  doseUnit: "g" | "ml";
  doseNote?: string;
  sprayIntervalDays?: number | null;
  maxSprays?: number | null;
  phiDays?: number | null;
  rainfastHours?: number | null;
  targetNote?: string;
}

export interface DiagnoseResultData {
  isValidPlantPhoto: boolean;
  cropDetected: string;
  issueName: string;
  latinName?: string;
  issueType: DiagnoseIssueType;
  confidencePct: number;
  severity: DiagnoseSeverity;
  summarySimple: string;
  whyThisHappened?: string;
  nonSprayFix?: string[];
  chemicalProducts: DiagnoseProduct[];
  organicProducts: DiagnoseProduct[];
  applicationType?: "foliar_spray" | "soil_drench" | "cultural_only";
  companionNote?: string | null;
  pestCheckNote?: string | null;
  possibleMatches?: { issueId?: string; label: string }[];
  mixAndSpraySteps?: string[];
  safetyTips?: string[];
  imageUrl?: string;
  beforeImageUrl?: string;
}

export interface RecentCheckItem {
  id: string;
  crop: string;
  issueName: string;
  dateLabel: string;
  severity: DiagnoseSeverity;
  thumbnailUrl?: string;
  result?: DiagnoseResultData;
}

export interface SpraySlotItem {
  label: string;
  dayTag?: string;
  status: "wait" | "good" | "caution";
}

export interface RegionalGuideItem {
  id: "purple" | "blight" | "mildew" | string;
  title: string;
  subtitle: string;
  dotColor: "amber" | "rose" | "emerald";
  lookFor: string[];
  cropId?: string;
}

export interface CropOption {
  id: string;
  label: string;
}

export interface DiagnoseExactViewProps {
  defaultCropId?: string | null;
  regionLabel?: string | null;
  allCrops?: CropOption[];
  regionalGuides?: RegionalGuideItem[];
  recentChecks: RecentCheckItem[];
  isLoadingHistory?: boolean;
  isScanning: boolean;
  scanStatusText?: string;
  scanningImageUrl?: string | null;
  onCancelScan?: () => void;
  errorMessage?: string | null;
  result: DiagnoseResultData | null;
  activeCheck?: RecentCheckItem | null;
  onCloseResult: () => void;
  onAnalyzePhoto: (file: File, cropId: string | null, previewUrl?: string) => void;
  onChangeCropAndRescan?: (cropId: string) => void;
  onCompareRetake?: (check: RecentCheckItem, file: File) => void;
  onOpenRecentCheck: (check: RecentCheckItem) => void;
  onDeleteRecentCheck?: (check: RecentCheckItem) => void;
  isSaved?: boolean;
  onSaveToFarm?: (result: DiagnoseResultData) => void;
  onAskMitraAI?: (result: DiagnoseResultData) => void;
  onOpenMitraLink?: () => void;
  onShareSlip?: (message: string) => void;
  photoWarning?: string | null;
}

const DEFAULT_PRIMARY_CROPS: CropOption[] = [
  { id: "onion", label: "Onion" },
  { id: "tomato", label: "Tomato" },
  { id: "grapes", label: "Grapes" },
  { id: "wheat", label: "Wheat" },
  { id: "cotton", label: "Cotton" },
  { id: "soybean", label: "Soybean" },
  { id: "chilli", label: "Chilli" },
];

const DEFAULT_EXTRA_CROPS: CropOption[] = [
  { id: "potato", label: "Potato" },
  { id: "pomegranate", label: "Pomegranate" },
  { id: "paddy", label: "Paddy" },
  { id: "maize", label: "Maize" },
  { id: "sugarcane", label: "Sugarcane" },
  { id: "banana", label: "Banana" },
  { id: "groundnut", label: "Groundnut" },
  { id: "turmeric", label: "Turmeric" },
  { id: "gram", label: "Gram" },
  { id: "tur", label: "Tur / Arhar" },
  { id: "jowar", label: "Jowar" },
  { id: "bajra", label: "Bajra" },
];

const DEFAULT_GUIDES: RegionalGuideItem[] = [
  {
    id: "purple",
    title: "Purple Blotch",
    subtitle: "Onion · Dark ring spots",
    dotColor: "amber",
    cropId: "onion",
    lookFor: [
      "Small white sunken flecks that turn purple-brown with concentric rings.",
      "Often spreads quickly after humid mornings and heavy dew on blades.",
      "Scan one spotted leaf in daylight to confirm before choosing a spray.",
    ],
  },
  {
    id: "blight",
    title: "Early Blight",
    subtitle: "Tomato · Concentric rings",
    dotColor: "rose",
    cropId: "tomato",
    lookFor: [
      "Dark brown bullseye-like rings starting on older lower leaves first.",
      "Yellow halo forms around spots before the leaf dries and drops.",
      "Clear lower affected leaves early and keep foliage dry when irrigating.",
    ],
  },
  {
    id: "mildew",
    title: "Powdery Mildew",
    subtitle: "Grapes · White dusty coat",
    dotColor: "emerald",
    cropId: "grapes",
    lookFor: [
      "White or grey chalky powder patches across upper leaves or tender shoots.",
      "Young leaves may curl slightly and berries can show russeting if untreated.",
      "Good canopy airflow helps reduce spread alongside timely targeted sprays.",
    ],
  },
];

const TANK_MODES = [
  { liters: 15, label: "15L", sub: "", unitMode: "pump" as const },
  { liters: 16, label: "16L", sub: "", unitMode: "pump" as const },
  { liters: 20, label: "20L", sub: "", unitMode: "pump" as const },
  { liters: 200, label: "1 Acre", sub: "200L", unitMode: "acre" as const },
] as const;

function productDisplay(product: DiagnoseProduct) {
  const fullSalt = [product.activeIngredient, product.formulation].filter(Boolean).join(" ");
  const hasRealBrand = Boolean(product.brandExamples && product.brandExamples.length > 0);
  const firstBrand = hasRealBrand ? product.brandExamples![0]! : null;
  const primaryTitle = firstBrand || product.name || fullSalt;
  const saltLine = fullSalt || product.name;
  const extraBrands =
    product.brandExamples && product.brandExamples.length > 1 ? product.brandExamples.slice(1) : [];
  const dosePerL =
    product.doseValuePerLiter !== null
      ? `${formatAmount(product.doseValuePerLiter)} ${product.doseUnit}/L`
      : null;
  return { primaryTitle, saltLine, fullSalt, hasRealBrand, extraBrands, dosePerL };
}

function splitCompanionNote(note: string | null | undefined): {
  mainNote: string | null;
  thripsHint: string | null;
} {
  if (!note || !note.trim()) return { mainNote: null, thripsHint: null };
  const cleaned = note.trim();
  const thripsMatch = cleaned.match(/also check for thrips[^.]*\.?/i);
  if (thripsMatch) {
    const main = cleaned.replace(thripsMatch[0], "").trim();
    return {
      mainNote: main || null,
      thripsHint: "Check for Thrips too (silvery streaks on leaves).",
    };
  }
  return { mainNote: cleaned, thripsHint: null };
}

/**
 * Distinct, unmistakable per-crop SVG fallback icons (used ONLY when a crop's
 * real 3D `.webp` studio cutout is not yet present in `public/assets/diagnose/`).
 */
function FallbackCropGlyph({ id }: { id: string }) {
  const key = id.trim().toLowerCase();
  if (key === "onion") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M20 4c0 6-3 8-3 11 0 0 3 1 3-3 1 3 3 3 3 3 0-3-3-5-3-11Z" fill="#059669" />
        <ellipse cx="20" cy="24" rx="10" ry="11" fill="#be123c" />
        <path
          d="M16 15c-2 5-2 13 0 18M24 15c2 5 2 13 0 18"
          stroke="#fda4af"
          strokeWidth="1.2"
          fill="none"
          opacity="0.6"
        />
      </svg>
    );
  }
  if (key === "tomato") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <circle cx="20" cy="23" r="11" fill="#dc2626" />
        <ellipse cx="16" cy="19" rx="3" ry="2" fill="#fca5a5" opacity="0.55" />
        <path
          d="M20 12c-3-4-7-3-8-1 3 1 5 2 8 1Zm0 0c3-4 7-3 8-1-3 1-5 2-8 1ZM20 12V8"
          stroke="#059669"
          strokeWidth="2.2"
          fill="#059669"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (key === "potato") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <ellipse cx="18" cy="23" rx="10" ry="8" transform="rotate(-15 18 23)" fill="#d4a373" />
        <ellipse cx="24" cy="25" rx="7" ry="6" transform="rotate(18 24 25)" fill="#b08968" />
        <circle cx="14" cy="21" r="1.2" fill="#7f5539" />
        <circle cx="21" cy="25" r="1.1" fill="#7f5539" />
      </svg>
    );
  }
  if (key === "grapes" || key === "grape") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M20 12V7" stroke="#065f46" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M20 8c3-3 7-2 8 1-3 1-6 1-8-1Z" fill="#059669" />
        <circle cx="15" cy="17" r="4.5" fill="#6d28d9" />
        <circle cx="25" cy="17" r="4.5" fill="#5b21b6" />
        <circle cx="20" cy="17" r="4.5" fill="#7c3aed" />
        <circle cx="17.5" cy="23" r="4.5" fill="#5b21b6" />
        <circle cx="22.5" cy="23" r="4.5" fill="#6d28d9" />
        <circle cx="20" cy="29" r="4.2" fill="#4c1d95" />
      </svg>
    );
  }
  if (key === "wheat") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M20 35V7" stroke="#b45309" strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="15" cy="14" rx="2.8" ry="4.8" transform="rotate(-30 15 14)" fill="#f59e0b" />
        <ellipse cx="25" cy="14" rx="2.8" ry="4.8" transform="rotate(30 25 14)" fill="#d97706" />
        <ellipse cx="15" cy="22" rx="2.8" ry="4.8" transform="rotate(-30 15 22)" fill="#d97706" />
        <ellipse cx="25" cy="22" rx="2.8" ry="4.8" transform="rotate(30 25 22)" fill="#f59e0b" />
      </svg>
    );
  }
  if (key === "paddy" || key === "rice") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path
          d="M12 34c2-12 7-22 18-24"
          stroke="#059669"
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
        <ellipse cx="21" cy="15" rx="2.6" ry="4.4" transform="rotate(28 21 15)" fill="#eab308" />
        <ellipse cx="26" cy="11" rx="2.6" ry="4.2" transform="rotate(55 26 11)" fill="#facc15" />
        <ellipse cx="27" cy="18" rx="2.4" ry="4.2" transform="rotate(68 27 18)" fill="#ca8a04" />
        <ellipse cx="17" cy="22" rx="2.4" ry="4.2" transform="rotate(15 17 22)" fill="#eab308" />
        <path
          d="M12 34c-3-5-3-11 0-16"
          stroke="#10b981"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (key === "cotton") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <circle cx="15" cy="21" r="6" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
        <circle cx="25" cy="21" r="6" fill="#e2e8f0" stroke="#cbd5e1" strokeWidth="1" />
        <circle cx="20" cy="15" r="6.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
        <path d="M12 24c3 3 13 3 16 0l-8 6-8-6Z" fill="#065f46" />
        <path d="M20 30v5" stroke="#065f46" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (key === "soybean" || key === "soyabean") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M10 29c1-12 10-19 20-18-1 12-10 19-20 18Z" fill="#16a34a" />
        <circle cx="16" cy="24" r="2.8" fill="#fef08a" />
        <circle cx="21.5" cy="19.5" r="2.8" fill="#fde047" />
        <circle cx="26" cy="14.5" r="2.2" fill="#fef08a" />
      </svg>
    );
  }
  if (key === "maize" || key === "corn") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <ellipse cx="20" cy="18" rx="6.5" ry="11.5" fill="#facc15" />
        <path d="M16 12h8M14.5 17h11M15 22h10" stroke="#ca8a04" strokeWidth="1.2" opacity="0.65" />
        <path d="M20 8v19" stroke="#ca8a04" strokeWidth="1.2" opacity="0.55" />
        <path d="M20 34c-6-2-10-8-10-16 4 2 7 7 10 16Z" fill="#16a34a" />
        <path d="M20 34c6-2 10-8 10-16-4 2-7 7-10 16Z" fill="#15803d" />
      </svg>
    );
  }
  if (key === "bajra" || key === "pearl millet") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M20 36V23" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="15.5" y="6" width="9" height="20" rx="4.5" fill="#9ca3af" />
        <path
          d="M17.5 10h5M17.5 14h5M17.5 18h5M17.5 22h5"
          stroke="#4b5563"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.65"
        />
        <path d="M20 31c-5-2-8-5-9-9 4 1 7 4 9 9Z" fill="#10b981" />
      </svg>
    );
  }
  if (key === "jowar" || key === "sorghum") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M20 36V22" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="20" cy="14" rx="7.5" ry="9" fill="#d97706" />
        <circle cx="17" cy="11" r="2.2" fill="#fde68a" />
        <circle cx="22.5" cy="11.5" r="2.2" fill="#fef3c7" />
        <circle cx="19.5" cy="16" r="2.3" fill="#fde68a" />
        <circle cx="16.5" cy="17.5" r="1.9" fill="#fef3c7" />
        <circle cx="23.5" cy="17.5" r="2" fill="#fcd34d" />
      </svg>
    );
  }
  if (key === "tur" || key === "tur / arhar" || key === "pigeon pea") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M12 28c2-9 9-16 18-16-2 10-9 16-18 16Z" fill="#65a30d" />
        <path d="M15 32c3-7 9-12 16-12-2 8-8 12-16 12Z" fill="#4d7c0f" />
        <circle cx="17.5" cy="23" r="2.2" fill="#fef08a" />
        <circle cx="22.5" cy="18.5" r="2.2" fill="#fef08a" />
        <circle cx="21" cy="27.5" r="2" fill="#fde047" />
      </svg>
    );
  }
  if (key === "gram" || key === "chickpea" || key === "chana") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <circle cx="16" cy="22" r="6.5" fill="#d4a373" />
        <circle cx="24.5" cy="24" r="6" fill="#c68b59" />
        <circle cx="20" cy="14" r="5.5" fill="#e6ccb2" />
        <path
          d="M14 20c1.5-2 3-2 4 0M22.5 22c1.5-2 3-2 4 0"
          stroke="#7f5539"
          strokeWidth="1.2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (key === "groundnut" || key === "peanut") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path
          d="M13 27c-3-3-2-8 2-11 2-1.5 3-3 5-5 3-3 8-3 10 0 3 3 2 8-2 10-2 1-3 3-5 5-3 3-7 4-10 1Z"
          fill="#c2956e"
          stroke="#8d6542"
          strokeWidth="1.4"
        />
        <path d="M16 21l6-6M19 24l6-6" stroke="#8d6542" strokeWidth="1.2" opacity="0.65" />
      </svg>
    );
  }
  if (key === "sugarcane") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <rect
          x="13"
          y="8"
          width="5.5"
          height="26"
          rx="2.5"
          transform="rotate(-8 15 21)"
          fill="#84cc16"
        />
        <rect
          x="21"
          y="10"
          width="5.5"
          height="25"
          rx="2.5"
          transform="rotate(8 23 22)"
          fill="#4d7c0f"
        />
        <path
          d="M12.5 16h5.5M13.5 24h5.5M21.5 18h5.5M20.5 26h5.5"
          stroke="#fef9c3"
          strokeWidth="1.5"
          opacity="0.85"
        />
        <path d="M16 10c-4-4-8-3-10-1 3 1 7 2 10 1Z" fill="#059669" />
      </svg>
    );
  }
  if (key === "banana") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M26 7c1 10-3 22-16 25 3-5 10-8 12-22 1-2 2-3 4-3Z" fill="#facc15" />
        <path d="M29 10c2 10-2 22-14 23 3-4 9-8 11-20 1-2 2-3 3-3Z" fill="#eab308" />
        <path d="M27 7l1.5 3" stroke="#78350f" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (key === "chilli" || key === "green chilli") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M24 9c-2 10-8 18-16 22 4-8 8-15 16-22Z" fill="#dc2626" />
        <path d="M30 13c-1 9-6 16-14 21 3-8 7-15 14-21Z" fill="#059669" />
        <path
          d="M24 9c1-2 2.5-3 4.5-3M30 13c1-2 2.5-2.5 4-2"
          stroke="#065f46"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (key === "turmeric") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M9 22c0-4 4-6 8-6h9c4 0 6 3 5 7s-5 6-10 6H14c-3 0-5-3-5-7Z" fill="#d97706" />
        <circle cx="29" cy="21" r="4.5" fill="#f59e0b" />
        <circle cx="28.5" cy="21" r="2.2" fill="#f97316" />
        <path d="M14 16v13M20 16v13" stroke="#92400e" strokeWidth="1.2" opacity="0.45" />
      </svg>
    );
  }
  if (key === "pomegranate") {
    return (
      <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
        <path d="M16 11l2-4 2 3 2-3 2 4H16Z" fill="#be123c" />
        <circle cx="20" cy="22" r="11.5" fill="#e11d48" />
        <ellipse cx="16" cy="18" rx="3" ry="2.2" fill="#fda4af" opacity="0.5" />
        <circle cx="23" cy="25" r="1.4" fill="#881337" opacity="0.35" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
      <path d="M22 6c-8 4-13 13-11 23 9 2 18-4 19-14-1-5-4-8-8-9Z" fill="#10b981" />
      <path
        d="M17 24c2-5 5-10 8-14"
        stroke="#065f46"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Renders the real 3D `.webp` studio cutout when present in `public/assets/diagnose/`
 * (guarded by `__MM_AVAILABLE_DIAGNOSE_ASSETS__` for ZERO 404s); otherwise renders
 * the unmistakable distinct botanical fallback icon for that exact crop.
 */
function CropVisual({ id, className = "w-11 h-11" }: { id: string; className?: string }) {
  const opt = findDiagnoseCropOption(id);
  if (opt && isDiagnoseAssetAvailable(opt.slug)) {
    return (
      <img
        src={opt.src}
        alt=""
        loading="lazy"
        decoding="async"
        className={`${className} object-contain scale-[1.08] drop-shadow-[0_3px_8px_rgba(0,0,0,0.16)] pointer-events-none select-none`}
      />
    );
  }
  return <FallbackCropGlyph id={id} />;
}

function guideCropId(guide: RegionalGuideItem): string {
  if (guide.cropId) return guide.cropId;
  if (guide.id === "blight") return "tomato";
  if (guide.id === "mildew") return "grapes";
  return "onion";
}

function HeroLeafArt() {
  return (
    <svg viewBox="0 0 110 120" className="w-full h-full" aria-hidden="true">
      <path
        d="M16 26V16h10M94 26V16H84M16 94v10h10M94 94v10H84"
        fill="none"
        stroke="#059669"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.55"
      />
      <path
        d="M56 102c-22-8-34-28-30-54 2-12 10-24 26-34 22 10 34 32 30 56-2 14-12 26-26 32Z"
        fill="#059669"
        fillOpacity="0.18"
      />
      <path
        d="M58 96c-16-6-26-22-23-42 2-10 8-20 20-28 16 8 25 25 22 44-2 12-9 21-19 26Z"
        fill="#10b981"
      />
      <path
        d="M55 28c0 24-1 48 1 68"
        fill="none"
        stroke="#065f46"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M55 48c-8-4-14-10-16-14M56 62c8-5 14-10 16-15M55 74c-8-4-13-9-15-13"
        fill="none"
        stroke="#d1fae5"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
      <circle cx="67" cy="53" r="4" fill="#065f46" fillOpacity="0.35" />
    </svg>
  );
}

function SegmentedBar<T extends string>({
  options,
  value,
  onChange,
  className = "",
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [thumbStyle, setThumbStyle] = useState<{ width: number; x: number }>({
    width: 0,
    x: 0,
  });

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const width = (el.clientWidth - 6) / options.length;
      if (width > 0) setThumbStyle({ width, x: activeIdx * width });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeIdx, options.length]);

  return (
    <div
      ref={trackRef}
      className={`mm-d-seg-track ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="tablist"
    >
      {thumbStyle.width > 0 && (
        <div
          className="mm-d-seg-thumb"
          style={{
            width: `${thumbStyle.width}px`,
            transform: `translateX(${thumbStyle.x}px)`,
          }}
        />
      )}
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          onClick={() => onChange(opt.value)}
          className={`relative z-10 py-2 text-[13px] font-semibold rounded-full transition-colors ${
            opt.value === value ? "" : "mm-d-muted"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function hapticTap(ms = 6) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore unsupported vibration
    }
  }
}

function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, "");
}

function severityMeta(sev: DiagnoseSeverity) {
  switch (sev) {
    case "high":
      return {
        label: "High",
        badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
      };
    case "moderate":
      return {
        label: "Moderate",
        badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
      };
    case "none":
      return {
        label: "Healthy",
        badgeClass: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
      };
    default:
      return {
        label: "Low",
        badgeClass: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
      };
  }
}

function Portal({ children }: { children: React.ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

export const DiagnoseExactView: React.FC<DiagnoseExactViewProps> = ({
  defaultCropId = null,
  regionLabel = null,
  allCrops,
  regionalGuides = DEFAULT_GUIDES,
  recentChecks,
  isLoadingHistory = false,
  isScanning,
  scanStatusText = "Checking leaf issue...",
  scanningImageUrl = null,
  onCancelScan,
  errorMessage = null,
  result,
  activeCheck = null,
  onCloseResult,
  onAnalyzePhoto,
  onChangeCropAndRescan,
  onCompareRetake,
  onOpenRecentCheck,
  onDeleteRecentCheck,
  isSaved = false,
  onSaveToFarm,
  onAskMitraAI,
  onOpenMitraLink,
  onShareSlip,
  photoWarning = null,
}) => {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const pendingCompareCheckRef = useRef<RecentCheckItem | null>(null);

  const [selectedCrop, setSelectedCrop] = useState<string | null>(defaultCropId ?? null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showAllCrops, setShowAllCrops] = useState(false);
  const [cropSearch, setCropSearch] = useState("");
  const [activeGuide, setActiveGuide] = useState<RegionalGuideItem | null>(null);
  const [showRegionalList, setShowRegionalList] = useState(false);
  const [showShopSlip, setShowShopSlip] = useState(false);
  const [showResultCropSwitcher, setShowResultCropSwitcher] = useState(false);

  const [resultTab, setResultTab] = useState<"treatment" | "prevention">("treatment");
  const [sprayMode, setSprayMode] = useState<"chemical" | "organic">("chemical");
  const [tankLiters, setTankLiters] = useState<number>(15);
  const [unitCount, setUnitCount] = useState<number>(1);
  const [selectedProductRank, setSelectedProductRank] = useState<"primary" | "backup">("primary");
  const [showBeforePhoto, setShowBeforePhoto] = useState(false);
  const [zoomedPhotoUrl, setZoomedPhotoUrl] = useState<string | null>(null);

  const isAcreMode = tankLiters === 200;

  useEffect(() => {
    setSelectedCrop(defaultCropId ?? null);
  }, [defaultCropId]);

  useEffect(() => {
    if (!result) return;
    setResultTab("treatment");
    setSelectedProductRank("primary");
    setShowBeforePhoto(false);
    setShowResultCropSwitcher(false);
    setZoomedPhotoUrl(null);
    if (result.chemicalProducts.length > 0) setSprayMode("chemical");
    else if (result.organicProducts.length > 0) setSprayMode("organic");
  }, [result]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (zoomedPhotoUrl) setZoomedPhotoUrl(null);
      else if (showShopSlip) setShowShopSlip(false);
      else if (activeGuide) setActiveGuide(null);
      else if (showRegionalList) setShowRegionalList(false);
      else if (showAllCrops) setShowAllCrops(false);
      else if (showResultCropSwitcher) setShowResultCropSwitcher(false);
      else if (result) onCloseResult();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    activeGuide,
    onCloseResult,
    result,
    showAllCrops,
    showRegionalList,
    showResultCropSwitcher,
    showShopSlip,
    zoomedPhotoUrl,
  ]);

  const fullCropCatalog = useMemo(() => {
    const merged =
      allCrops && allCrops.length > 0
        ? allCrops
        : [...DEFAULT_PRIMARY_CROPS, ...DEFAULT_EXTRA_CROPS];
    const map = new Map<string, CropOption>();
    merged.forEach((c) => map.set(c.id.toLowerCase(), c));
    return Array.from(map.values());
  }, [allCrops]);

  const gridCrops = useMemo(() => {
    const primaries = DEFAULT_PRIMARY_CROPS.slice(0, 7);
    const promoteId =
      selectedCrop && !primaries.some((c) => c.id === selectedCrop.toLowerCase())
        ? selectedCrop.toLowerCase()
        : (defaultCropId?.toLowerCase() ?? null);
    if (!promoteId) return primaries;
    const inTop = primaries.find((c) => c.id === promoteId);
    if (inTop) return [inTop, ...primaries.filter((c) => c.id !== promoteId)];
    const found = fullCropCatalog.find((c) => c.id.toLowerCase() === promoteId);
    if (!found) return primaries;
    return [found, ...primaries.slice(0, 6)];
  }, [defaultCropId, fullCropCatalog, selectedCrop]);

  const filteredAllCrops = useMemo(() => {
    const q = cropSearch.trim().toLowerCase();
    if (!q) return fullCropCatalog;
    return fullCropCatalog.filter((c) => c.label.toLowerCase().includes(q));
  }, [cropSearch, fullCropCatalog]);

  const selectedCropLabel = useMemo(() => {
    if (!selectedCrop) return "Auto-detect active";
    const found = fullCropCatalog.find((c) => c.id.toLowerCase() === selectedCrop.toLowerCase());
    const name = found ? found.label : selectedCrop;
    return regionLabel ? `${name} · ${regionLabel}` : name;
  }, [fullCropCatalog, regionLabel, selectedCrop]);

  const handleSelectTank = (liters: number) => {
    hapticTap();
    setTankLiters((prev) => {
      const switchingMode = (prev === 200) !== (liters === 200);
      if (switchingMode) {
        setUnitCount(1);
      }
      return liters;
    });
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    hapticTap();
    onAnalyzePhoto(file, selectedCrop);
  };

  const triggerCompareRetake = (check: RecentCheckItem) => {
    hapticTap();
    pendingCompareCheckRef.current = check;
    setCameraOpen(true);
  };

  const openCamera = () => {
    hapticTap();
    pendingCompareCheckRef.current = null;
    setCameraOpen(true);
  };

  const openGallery = () => {
    hapticTap();
    galleryInputRef.current?.click();
  };

  const activeProducts = result
    ? sprayMode === "chemical"
      ? result.chemicalProducts
      : result.organicProducts
    : [];
  const primaryProduct =
    activeProducts.find((p) => p.rank === "primary") ?? activeProducts[0] ?? null;
  const backupProduct =
    activeProducts.find((p) => p !== primaryProduct && p.rank === "backup") ??
    activeProducts.find((p) => p !== primaryProduct) ??
    null;

  const selectedProduct =
    selectedProductRank === "backup" && backupProduct ? backupProduct : primaryProduct;

  const dosePerUnit =
    selectedProduct && selectedProduct.doseValuePerLiter !== null
      ? selectedProduct.doseValuePerLiter * tankLiters
      : null;
  const doseTotal = dosePerUnit !== null ? dosePerUnit * unitCount : null;
  const suggestedPack = selectedProduct
    ? suggestPackSize(doseTotal, selectedProduct.doseUnit)
    : null;

  const orderedGuides = useMemo(() => {
    if (!selectedCrop) return regionalGuides;
    const key = selectedCrop.toLowerCase();
    const norm = key === "soyabean" ? "soybean" : key;
    const matching: RegionalGuideItem[] = [];
    const rest: RegionalGuideItem[] = [];
    for (const g of regionalGuides) {
      const gid = (g.cropId ?? guideCropId(g)).toLowerCase();
      if (gid === key || gid === norm) matching.push(g);
      else rest.push(g);
    }
    return matching.length > 0 ? [...matching, ...rest] : regionalGuides;
  }, [regionalGuides, selectedCrop]);

  const soilDrenchMode = result
    ? result.applicationType === "soil_drench" || isSoilDrenchIssue(result.issueName)
    : false;

  const cleanTitle = result ? cleanIssueTitle(result.issueName, result.cropDetected) : "";
  const conciseVerdict = result ? shortVerdictLine(result.summarySimple, 10) : "";

  const companionParts = useMemo(
    () => splitCompanionNote(result?.companionNote),
    [result?.companionNote],
  );

  const buildShopSlipText = () => {
    if (!result || !selectedProduct) return "";
    const disp = productDisplay(selectedProduct);
    const lines = [
      `MarketMitra Krishi Kendra Slip`,
      `${result.cropDetected} · ${cleanTitle}`,
      `Type: ${sprayMode === "chemical" ? "Chemical" : "Organic"}`,
      `1st Choice: ${disp.hasRealBrand ? `${disp.primaryTitle} (${disp.saltLine})` : disp.saltLine}`,
    ];
    if (dosePerUnit !== null && doseTotal !== null) {
      const unitLabel = isAcreMode ? "200L (1 acre)" : `${tankLiters}L pump`;
      lines.push(`Mix ${formatAmount(dosePerUnit)} ${selectedProduct.doseUnit} in ${unitLabel}`);
      if (unitCount > 1) {
        lines.push(
          `Total (${unitCount} ${isAcreMode ? "acres" : "pumps"}): ${formatAmount(doseTotal)} ${selectedProduct.doseUnit}`,
        );
      }
      if (suggestedPack) lines.push(`Buy: ${suggestedPack.label}`);
    }
    const backupOther = selectedProductRank === "primary" ? backupProduct : primaryProduct;
    if (backupOther) {
      const bDisp = productDisplay(backupOther);
      lines.push(
        `Backup: ${bDisp.hasRealBrand ? `${bDisp.primaryTitle} (${bDisp.saltLine})` : bDisp.saltLine}${bDisp.dosePerL ? ` · ${bDisp.dosePerL}` : ""}`,
      );
    }
    if (companionParts.mainNote) lines.push(`Add-on: ${companionParts.mainNote}`);
    if (companionParts.thripsHint) lines.push(companionParts.thripsHint);
    if (selectedProduct.phiDays != null) {
      lines.push(`Wait ${selectedProduct.phiDays}d before harvest`);
    }
    return lines.join("\n");
  };

  const handleShare = () => {
    hapticTap();
    const text = buildShopSlipText();
    if (!text) return;
    if (onShareSlip) {
      onShareSlip(text);
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      navigator.share({ title: "MarketMitra Spray Slip", text }).catch(() => {});
      return;
    }
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const isLowConfidenceOrInvalid =
    result !== null && (!result.isValidPlantPhoto || result.confidencePct < 60);
  const isHealthy = result !== null && result.isValidPlantPhoto && result.issueType === "healthy";
  const isViral = result !== null && result.isValidPlantPhoto && result.issueType === "viral";
  const sev = result ? severityMeta(result.severity) : severityMeta("low");

  const renderUnifiedActiveCard = () => {
    if (!selectedProduct) return null;
    const isPrimaryActive = selectedProduct === primaryProduct;
    const disp = productDisplay(selectedProduct);
    return (
      <div className="rounded-2xl border-2 border-[#059669] dark:border-[#10b981] bg-[var(--mm-d-surface)] p-3.5 space-y-3 shadow-xs">
        {/* Header line */}
        <div className="flex items-center justify-between gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide bg-[#059669] text-white dark:bg-[#10b981] dark:text-[#04130c]">
            {isPrimaryActive ? "Best choice" : "Alternative"}
          </span>
          {selectedProduct.modeTag && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold mm-d-well mm-d-muted">
              {selectedProduct.modeTag}
            </span>
          )}
        </div>

        {/* Bold 18px product name + separate Salt row with non-breaking dose chip */}
        <div className="space-y-1">
          <div className="text-[18px] font-bold leading-snug">{disp.primaryTitle}</div>
          <div className="flex items-start justify-between gap-2">
            <div className="text-[13px] leading-snug mm-d-muted min-w-0">
              {disp.hasRealBrand ? disp.saltLine : "Standard salt / active ingredient"}
            </div>
            {disp.dosePerL && (
              <span className="shrink-0 whitespace-nowrap rounded-lg bg-[#059669]/12 dark:bg-[#10b981]/18 px-2 py-0.5 text-[12px] font-bold mm-d-emerald tabular-nums">
                {disp.dosePerL}
              </span>
            )}
          </div>
          {disp.extraBrands.length > 0 && (
            <div className="text-[12px] mm-d-muted">
              Also sold as: {disp.extraBrands.join(", ")}
            </div>
          )}
        </div>

        {/* 4 clean equal tank pills */}
        <div className="grid grid-cols-4 gap-1.5">
          {TANK_MODES.map((t) => {
            const active = tankLiters === t.liters;
            return (
              <button
                key={t.liters}
                type="button"
                onClick={() => handleSelectTank(t.liters)}
                className={`py-2 px-1 rounded-xl text-[12px] font-semibold transition-colors whitespace-nowrap flex flex-col items-center justify-center leading-tight ${
                  active
                    ? "bg-[#059669] text-white dark:bg-[#10b981] dark:text-[#04130c]"
                    : "mm-d-well"
                }`}
              >
                <span>{t.label}</span>
                {t.sub && (
                  <span
                    className={`text-[10px] font-medium ${active ? "opacity-85" : "mm-d-muted"}`}
                  >
                    {t.sub}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Compact stepper row */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold">{isAcreMode ? "Acres" : "Pumps"}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUnitCount((c) => Math.max(1, c - 1))}
              className="w-8 h-8 rounded-full mm-d-well text-base font-bold flex items-center justify-center active:scale-95"
              aria-label="Decrease"
            >
              −
            </button>
            <span className="font-bold text-[15px] tabular-nums min-w-[28px] text-center">
              {unitCount}
            </span>
            <button
              type="button"
              onClick={() => setUnitCount((c) => Math.min(20, c + 1))}
              className="w-8 h-8 rounded-full mm-d-well text-base font-bold flex items-center justify-center active:scale-95"
              aria-label="Increase"
            >
              +
            </button>
          </div>
        </div>

        {/* Single bold emerald dose box */}
        <div className="rounded-xl mm-d-hero px-3.5 py-2.5 tabular-nums">
          {dosePerUnit !== null && doseTotal !== null ? (
            <>
              <div className="text-[20px] font-bold mm-d-emerald leading-tight">
                {isAcreMode
                  ? `${formatAmount(dosePerUnit)} ${selectedProduct.doseUnit} in 200L water`
                  : `${formatAmount(dosePerUnit)} ${selectedProduct.doseUnit} per ${tankLiters}L pump`}
              </div>
              <div className="text-[13px] font-medium mm-d-muted mt-0.5">
                {unitCount > 1
                  ? `Total (${unitCount} ${isAcreMode ? "acres" : "pumps"}): ${formatAmount(doseTotal)} ${selectedProduct.doseUnit}${suggestedPack ? ` · Buy: ${suggestedPack.label}` : ""}`
                  : suggestedPack
                    ? `Buy: ${suggestedPack.label}`
                    : "Verify dose on pack label"}
              </div>
            </>
          ) : (
            <div className="text-[14px] font-bold text-amber-800 dark:text-amber-300">
              Check pack label dose before mixing
            </div>
          )}
        </div>

        {/* Compact 3-chip footer strip inside Card 1 (application-type aware!) */}
        {(selectedProduct.sprayIntervalDays != null ||
          soilDrenchMode ||
          selectedProduct.rainfastHours != null ||
          selectedProduct.phiDays != null) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {selectedProduct.sprayIntervalDays != null && (
              <span className="rounded-lg mm-d-well px-2.5 py-1 text-[11.5px] font-semibold mm-d-muted whitespace-nowrap tabular-nums">
                {soilDrenchMode
                  ? `Re-drench ${selectedProduct.sprayIntervalDays} days`
                  : `Every ${selectedProduct.sprayIntervalDays} days`}
              </span>
            )}
            {soilDrenchMode ? (
              <span className="rounded-lg mm-d-well px-2.5 py-1 text-[11.5px] font-semibold mm-d-muted whitespace-nowrap">
                Apply to moist soil
              </span>
            ) : (
              selectedProduct.rainfastHours != null && (
                <span className="rounded-lg mm-d-well px-2.5 py-1 text-[11.5px] font-semibold mm-d-muted whitespace-nowrap tabular-nums">
                  Rain-safe {selectedProduct.rainfastHours}h
                </span>
              )
            )}
            {selectedProduct.phiDays != null && (
              <span className="rounded-lg mm-d-well px-2.5 py-1 text-[11.5px] font-semibold mm-d-muted whitespace-nowrap tabular-nums">
                Wait {selectedProduct.phiDays}d to harvest
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderAlternativeCard = (product: DiagnoseProduct) => {
    const disp = productDisplay(product);
    const isUsingThis = selectedProduct === product;
    return (
      <div
        key={`${product.rank}-${product.activeIngredient}`}
        className="w-full rounded-2xl p-3.5 mm-d-card flex items-center gap-3"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            If not available
          </div>
          <div className="text-[15px] font-bold leading-snug">{disp.primaryTitle}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {disp.hasRealBrand && (
              <span className="text-[12.5px] mm-d-muted leading-snug">{disp.saltLine}</span>
            )}
            {disp.dosePerL && (
              <span className="shrink-0 whitespace-nowrap rounded-md bg-[#059669]/12 dark:bg-[#10b981]/18 px-1.5 py-0.5 text-[11.5px] font-bold mm-d-emerald tabular-nums">
                {disp.dosePerL}
              </span>
            )}
          </div>
          <div className="text-[11.5px] mm-d-muted">Use instead — don&apos;t mix both</div>
        </div>
        <button
          type="button"
          onClick={() => {
            hapticTap();
            setSelectedProductRank(isUsingThis ? "primary" : "backup");
          }}
          className={`mm-d-tap shrink-0 px-4 py-2 rounded-full text-[12.5px] font-semibold ${
            isUsingThis ? "mm-d-btn-primary" : "mm-d-well mm-d-emerald"
          }`}
        >
          {isUsingThis ? "Reset" : "Use"}
        </button>
      </div>
    );
  };

  return (
    <div className="mm-diagnose-scope w-full px-4 pt-2 pb-28">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFilePicked}
        className="hidden"
      />

      {(photoWarning || errorMessage) && (
        <div className="mb-3 rounded-2xl px-3.5 py-2.5 text-[13px] font-medium bg-amber-500/10 text-amber-800 dark:text-amber-200 border border-amber-500/25">
          {errorMessage || photoWarning}
        </div>
      )}

      {/* 1. EMERALD HERO SCAN CARD */}
      <div className="mm-d-hero rounded-3xl p-4 flex items-center gap-2 mb-5 overflow-hidden">
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] mm-d-emerald mb-1">
            Diagnose
          </div>
          <h2 className="text-[20px] font-bold leading-tight mb-1.5">Spot disease early</h2>
          <p className="text-[13px] leading-snug mm-d-muted mb-3.5">
            Clear leaf photo in daylight gives best accuracy.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCamera}
              className="mm-d-tap mm-d-btn-primary px-4 py-2.5 rounded-full text-[13px] font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
              Scan leaf
            </button>
            <button
              type="button"
              onClick={openGallery}
              className="mm-d-tap px-3.5 py-2.5 rounded-full text-[13px] font-semibold mm-d-card whitespace-nowrap"
            >
              Gallery
            </button>
          </div>
        </div>
        <div className="w-[104px] h-[112px] shrink-0 flex items-center justify-center">
          <HeroLeafArt />
        </div>
      </div>

      {/* 2. 4-COLUMN CIRCULAR 3D CROP GRID */}
      <div className="flex items-baseline justify-between mb-2.5">
        <h3 className="text-[16px] font-bold">Select crop</h3>
        <span className="text-[12px] font-medium mm-d-muted truncate max-w-[180px]">
          {selectedCropLabel}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-y-3.5 gap-x-2 mb-6">
        {gridCrops.map((crop) => {
          const isSelected = selectedCrop?.toLowerCase() === crop.id.toLowerCase();
          return (
            <button
              key={crop.id}
              type="button"
              onClick={() => {
                hapticTap();
                setSelectedCrop((prev) =>
                  prev?.toLowerCase() === crop.id.toLowerCase() ? null : crop.id,
                );
              }}
              className="mm-d-tap flex flex-col items-center gap-1.5"
            >
              <div
                className={`w-14 h-14 rounded-full mm-d-well flex items-center justify-center overflow-hidden p-1.5 transition-all ${
                  isSelected
                    ? "ring-2 ring-[#059669] dark:ring-[#10b981] bg-[#ecfdf5] dark:bg-[#0b2a1e]"
                    : ""
                }`}
              >
                <CropVisual id={crop.id} className="w-11 h-11" />
              </div>
              <span
                className={`text-[12px] leading-none truncate max-w-full ${
                  isSelected ? "mm-d-emerald font-semibold" : "font-medium"
                }`}
              >
                {crop.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            hapticTap();
            setCropSearch("");
            setShowAllCrops(true);
          }}
          className="mm-d-tap flex flex-col items-center gap-1.5"
        >
          <div
            className={`w-14 h-14 rounded-full mm-d-well flex items-center justify-center ${
              selectedCrop === null ? "ring-2 ring-[#059669]/45" : ""
            }`}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="currentColor"
              opacity="0.75"
              aria-hidden="true"
            >
              <circle cx="5" cy="5" r="2" />
              <circle cx="12" cy="5" r="2" />
              <circle cx="19" cy="5" r="2" />
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
              <circle cx="5" cy="19" r="2" />
              <circle cx="12" cy="19" r="2" />
              <circle cx="19" cy="19" r="2" />
            </svg>
          </div>
          <span className="text-[12px] font-medium leading-none">Auto / More</span>
        </button>
      </div>

      {/* 3. COMMON RIGHT NOW HORIZONTAL STRIP (with right-edge fade mask) */}
      <div className="flex items-baseline justify-between mb-2.5">
        <h3 className="text-[16px] font-bold">Common right now</h3>
        <button
          type="button"
          onClick={() => {
            hapticTap();
            setShowRegionalList(true);
          }}
          className="text-[12px] font-semibold mm-d-emerald"
        >
          Regional guide
        </button>
      </div>
      <div
        className="flex gap-2.5 overflow-x-auto mm-d-no-scrollbar snap-x snap-mandatory -mx-4 px-4 pr-10 pb-1 mb-6"
        style={{
          WebkitMaskImage: "linear-gradient(to right, black 82%, transparent 100%)",
          maskImage: "linear-gradient(to right, black 82%, transparent 100%)",
        }}
      >
        {orderedGuides.map((g) => {
          const dotClass =
            g.dotColor === "rose"
              ? "bg-rose-500"
              : g.dotColor === "emerald"
                ? "bg-emerald-500"
                : "bg-amber-500";
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                hapticTap();
                setActiveGuide(g);
              }}
              className="mm-d-tap snap-start shrink-0 w-[184px] mm-d-card rounded-2xl p-2.5 text-left flex items-center gap-2.5"
            >
              <div className="relative w-12 h-12 rounded-xl mm-d-well shrink-0 flex items-center justify-center p-1">
                <CropVisual id={guideCropId(g)} className="w-10 h-10" />
                <span
                  className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ${dotClass} ring-2 ring-white dark:ring-[#121614]`}
                />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold truncate">{g.title}</div>
                <div className="text-[11.5px] mm-d-muted truncate">{g.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4. RECENT CHECKS */}
      <div className="flex items-baseline justify-between mb-2.5">
        <h3 className="text-[16px] font-bold">Recent checks</h3>
        {recentChecks.length > 0 && (
          <span className="text-[12px] font-medium mm-d-muted px-2 py-0.5 rounded-full mm-d-well tabular-nums">
            {recentChecks.length}
          </span>
        )}
      </div>

      {isLoadingHistory ? (
        <div className="mm-d-card rounded-2xl p-3 flex items-center gap-3 animate-pulse">
          <div className="w-12 h-12 rounded-xl mm-d-well shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-32 rounded mm-d-well" />
            <div className="h-3 w-44 rounded mm-d-well" />
          </div>
        </div>
      ) : recentChecks.length === 0 ? (
        <div className="mm-d-card rounded-2xl p-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl mm-d-well flex items-center justify-center shrink-0 mm-d-muted">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l4 2" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold">No checks yet</div>
            <div className="text-[12px] mm-d-muted">
              Past scans appear here to compare after spraying.
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {recentChecks.map((check) => {
            const meta = severityMeta(check.severity);
            return (
              <div
                key={check.id}
                className="w-full mm-d-card rounded-2xl p-3 flex items-center gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    onOpenRecentCheck(check);
                  }}
                  className="mm-d-tap flex-1 min-w-0 flex items-center gap-3 text-left"
                >
                  <div className="w-12 h-12 rounded-xl mm-d-well flex items-center justify-center shrink-0 overflow-hidden p-1">
                    {check.thumbnailUrl ? (
                      <img
                        src={check.thumbnailUrl}
                        alt={check.issueName}
                        className="w-full h-full object-cover rounded-lg"
                      />
                    ) : (
                      <CropVisual id={check.crop} className="w-10 h-10" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[14.5px] font-semibold truncate">
                      {cleanIssueTitle(check.issueName, check.crop)}
                    </div>
                    <div className="text-[12.5px] mm-d-muted tabular-nums truncate">
                      {check.crop} · {check.dateLabel} · {meta.label}
                    </div>
                  </div>
                  <span className="text-[13px] font-semibold mm-d-emerald flex items-center gap-0.5 shrink-0">
                    View
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      aria-hidden="true"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </span>
                </button>
                {onDeleteRecentCheck && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      onDeleteRecentCheck(check);
                    }}
                    aria-label="Delete check"
                    className="mm-d-tap w-8 h-8 rounded-full mm-d-well mm-d-muted flex items-center justify-center shrink-0 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="size-3.5" strokeWidth={2.2} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* FULL-SCREEN LIVE CAMERA POPUP (handles both new scan & Retake to compare!) */}
      <DiagnoseCameraModal
        open={cameraOpen}
        selectedCropId={selectedCrop}
        cropOptions={fullCropCatalog}
        onSelectCrop={setSelectedCrop}
        onClose={() => {
          pendingCompareCheckRef.current = null;
          setCameraOpen(false);
        }}
        renderCropIcon={(cid) => <CropVisual id={cid} className="w-5 h-5" />}
        onConfirmPhoto={(file, previewUrl, cropId) => {
          const compareTarget = pendingCompareCheckRef.current;
          pendingCompareCheckRef.current = null;
          setCameraOpen(false);
          setSelectedCrop(cropId);
          if (compareTarget && onCompareRetake) {
            onCompareRetake(compareTarget, file);
          } else {
            onAnalyzePhoto(file, cropId, previewUrl);
          }
        }}
      />

      {/* SCANNING OVERLAY (blurred real leaf photo behind emerald reticle + 3D flip) */}
      {isScanning && (
        <Portal>
          <div className="fixed inset-0 z-[115] bg-[#040d08]/80 backdrop-blur-md flex flex-col items-center justify-center text-white px-6 overflow-hidden">
            {scanningImageUrl && (
              <img
                src={scanningImageUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-35 pointer-events-none"
              />
            )}
            <div className="relative z-10 w-44 h-44 flex items-center justify-center mb-5 mm-d-reticle-breathe rounded-3xl overflow-hidden border border-white/15 bg-black/35">
              {scanningImageUrl && (
                <img
                  src={scanningImageUrl}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
              )}
              <span className="absolute top-2 left-2 w-6 h-6 border-t-2 border-l-2 border-[#34d399] rounded-tl-xl" />
              <span className="absolute top-2 right-2 w-6 h-6 border-t-2 border-r-2 border-[#34d399] rounded-tr-xl" />
              <span className="absolute bottom-2 left-2 w-6 h-6 border-b-2 border-l-2 border-[#34d399] rounded-bl-xl" />
              <span className="absolute bottom-2 right-2 w-6 h-6 border-b-2 border-r-2 border-[#34d399] rounded-br-xl" />
              <div className="mm-d-flip-card relative z-10">
                <div className="mm-d-flip-inner">
                  <div className="mm-d-flip-face mm-d-flip-front" />
                  <div className="mm-d-flip-face mm-d-flip-back" />
                </div>
              </div>
            </div>
            <div className="relative z-10 text-[15px] font-semibold tracking-tight text-center">
              {scanStatusText}
            </div>
            {onCancelScan && (
              <button
                type="button"
                onClick={onCancelScan}
                className="relative z-10 mt-6 px-5 py-2 rounded-full bg-white/12 border border-white/20 text-[13px] font-semibold text-white active:scale-95 transition-transform"
              >
                Cancel
              </button>
            )}
          </div>
        </Portal>
      )}

      {/* TRUE FULL-SCREEN RESULT VIEW (fixed inset-0 h-[100dvh], clean 2-tab layout) */}
      {result && (
        <Portal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={cleanTitle || "Diagnosis result"}
            className="mm-diagnose-scope fixed inset-0 z-[100] w-full h-[100dvh] rounded-none flex flex-col overflow-hidden"
            style={{ background: "var(--mm-d-bg)" }}
          >
            {/* Matching Detached Floating Rounded Emerald Pill Top Header */}
            <header className="fixed top-[calc(env(safe-area-inset-top)+10px)] inset-x-3 z-[105] max-w-[468px] mx-auto h-14 px-2 rounded-full bg-white/95 dark:bg-[#111714]/95 backdrop-blur-md border border-[#059669]/25 dark:border-[#10B981]/25 shadow-[0_6px_20px_rgba(5,150,105,0.10)] flex items-center gap-2.5">
              <button
                type="button"
                onClick={onCloseResult}
                aria-label="Back"
                className="mm-d-tap w-10 h-10 rounded-full mm-d-well flex items-center justify-center shrink-0 text-[#0b120e] dark:text-[#f4f7f5]"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <div className="flex-1 min-w-0">
                <h2 className="truncate text-[16px] font-bold leading-tight">
                  {isLowConfidenceOrInvalid ? "Photo unclear" : cleanTitle}
                </h2>
                {!isLowConfidenceOrInvalid && (
                  <p className="truncate text-[11px] font-medium mm-d-muted leading-tight">
                    {result.cropDetected} · {soilDrenchMode ? "Root/bulb issue" : "Leaf issue"}
                  </p>
                )}
              </div>
              {!isLowConfidenceOrInvalid && onSaveToFarm ? (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    onSaveToFarm(result);
                  }}
                  aria-label={isSaved ? "Saved" : "Save check"}
                  className={`mm-d-tap w-10 h-10 rounded-full mm-d-well flex items-center justify-center shrink-0 ${
                    isSaved ? "mm-d-emerald" : "text-[#0b120e] dark:text-[#f4f7f5]"
                  }`}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill={isSaved ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
                  </svg>
                </button>
              ) : (
                <span className="w-10 h-10 shrink-0" />
              )}
            </header>

            <div className="flex-1 overflow-y-auto mm-d-no-scrollbar">
              <div className="max-w-lg mx-auto w-full px-4 pt-[calc(env(safe-area-inset-top)+78px)] pb-28 space-y-4">
                {isLowConfidenceOrInvalid ? (
                  <div className="py-10 text-center space-y-3">
                    <div className="w-16 h-16 rounded-2xl mm-d-well mx-auto flex items-center justify-center mm-d-emerald">
                      <svg
                        width="28"
                        height="28"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                        <circle cx="12" cy="13" r="3" />
                      </svg>
                    </div>
                    <h3 className="text-lg font-bold">Not sure yet — retake closer</h3>
                    <p className="text-[13.5px] mm-d-muted max-w-xs mx-auto leading-relaxed">
                      {result.summarySimple ||
                        "Take a sharp close-up of a single affected leaf in natural daylight so no spray is recommended by mistake."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onCloseResult();
                        openCamera();
                      }}
                      className="mm-d-tap mm-d-btn-primary px-5 py-2.5 rounded-full text-[13.5px] font-semibold"
                    >
                      Retake photo
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Compact Verdict Card (Zero truncation, neat inline pills) */}
                    <div className="mm-d-card rounded-2xl p-3.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const src = showBeforePhoto ? result.beforeImageUrl : result.imageUrl;
                          if (src) setZoomedPhotoUrl(src);
                        }}
                        aria-label="Zoom leaf photo"
                        className="w-14 h-14 rounded-xl mm-d-well shrink-0 overflow-hidden p-0.5 active:scale-95 transition-transform"
                      >
                        {(showBeforePhoto ? result.beforeImageUrl : result.imageUrl) ? (
                          <img
                            src={showBeforePhoto ? result.beforeImageUrl : result.imageUrl}
                            alt={cleanTitle}
                            className="w-full h-full object-cover rounded-[10px]"
                          />
                        ) : (
                          <CropVisual id={result.cropDetected} className="w-12 h-12" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (onChangeCropAndRescan) {
                                hapticTap();
                                setShowResultCropSwitcher((v) => !v);
                              }
                            }}
                            className="px-2 py-0.5 rounded-full text-[11.5px] font-semibold mm-d-well inline-flex items-center gap-0.5"
                          >
                            <span>{result.cropDetected}</span>
                            {onChangeCropAndRescan && (
                              <svg
                                width="11"
                                height="11"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.6"
                                aria-hidden="true"
                              >
                                <path d="m6 9 6 6 6-6" />
                              </svg>
                            )}
                          </button>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11.5px] font-semibold ${sev.badgeClass}`}
                          >
                            {sev.label}
                          </span>
                          <span className="text-[11.5px] font-medium mm-d-muted tabular-nums">
                            {Math.round(result.confidencePct)}%
                          </span>
                          {result.beforeImageUrl && result.imageUrl && (
                            <button
                              type="button"
                              onClick={() => setShowBeforePhoto((p) => !p)}
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold mm-d-emerald bg-[#059669]/12 whitespace-nowrap"
                            >
                              {showBeforePhoto ? "Before" : "Compare"}
                            </button>
                          )}
                          {activeCheck && onCompareRetake && (
                            <button
                              type="button"
                              onClick={() => triggerCompareRetake(activeCheck)}
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold mm-d-well mm-d-emerald whitespace-nowrap"
                            >
                              Retake
                            </button>
                          )}
                        </div>
                        <p className="text-[13px] mm-d-muted leading-snug">{conciseVerdict}</p>
                        {result.confidencePct < 80 &&
                          result.possibleMatches &&
                          result.possibleMatches.length > 0 && (
                            <p className="text-[12px] font-medium mm-d-emerald">
                              Also check: {result.possibleMatches.map((m) => m.label).join(", ")}
                            </p>
                          )}
                      </div>
                    </div>

                    {/* Inline crop switcher */}
                    {showResultCropSwitcher && onChangeCropAndRescan && (
                      <div className="rounded-2xl mm-d-well p-2.5 space-y-1.5">
                        <div className="text-[11.5px] font-semibold mm-d-muted px-1">
                          Wrong crop? Tap to re-check:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {fullCropCatalog.slice(0, 12).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                hapticTap();
                                setShowResultCropSwitcher(false);
                                setSelectedCrop(c.id);
                                onChangeCropAndRescan(c.id);
                              }}
                              className="mm-d-tap px-2.5 py-1 rounded-full mm-d-card text-[12px] font-semibold"
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {isHealthy ? (
                      <div className="mm-d-hero rounded-2xl p-4 space-y-1.5">
                        <div className="text-[15px] font-bold mm-d-emerald">
                          Healthy leaf — no spray needed
                        </div>
                        <p className="text-[13.5px] mm-d-muted leading-relaxed">
                          {result.summarySimple ||
                            "Keep regular watering and check again if spots appear after humid nights."}
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Spacious 2-tab sliding segmented bar */}
                        <SegmentedBar
                          value={resultTab}
                          onChange={setResultTab}
                          options={[
                            { value: "treatment", label: "Treatment" },
                            { value: "prevention", label: "Prevention" },
                          ]}
                        />

                        {resultTab === "treatment" && (
                          <div className="space-y-4">
                            {isViral ? (
                              <div className="rounded-2xl mm-d-card p-4 space-y-2">
                                <div className="text-[15px] font-bold">
                                  No fungicide cures viral infection
                                </div>
                                <p className="text-[13.5px] mm-d-muted leading-relaxed">
                                  Remove severely infected plants early and manage sap-sucking
                                  insects (whitefly / thrips) to stop spread.
                                </p>
                              </div>
                            ) : (
                              <>
                                {/* Compact Chemical | Organic toggle */}
                                <div
                                  className="grid grid-cols-2 gap-1 rounded-full p-1 border"
                                  style={{
                                    background: "var(--mm-d-pill)",
                                    borderColor: "var(--mm-d-hairline)",
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      hapticTap();
                                      setSprayMode("chemical");
                                      setSelectedProductRank("primary");
                                    }}
                                    className={`h-8 rounded-full text-[13px] font-semibold transition-colors ${
                                      sprayMode === "chemical" ? "mm-d-btn-primary" : "mm-d-muted"
                                    }`}
                                  >
                                    Chemical
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      hapticTap();
                                      setSprayMode("organic");
                                      setSelectedProductRank("primary");
                                    }}
                                    className={`h-8 rounded-full text-[13px] font-semibold transition-colors ${
                                      sprayMode === "organic" ? "mm-d-btn-primary" : "mm-d-muted"
                                    }`}
                                  >
                                    Organic
                                  </button>
                                </div>

                                {/* Card 1 — Unified Best Choice + Tank Dose + 3-chip metadata */}
                                {selectedProduct ? (
                                  renderUnifiedActiveCard()
                                ) : (
                                  <div className="rounded-2xl mm-d-well p-4 text-[13.5px] mm-d-muted">
                                    No verified {sprayMode} option for this issue. Check the other
                                    tab or ask your Krishi Kendra.
                                  </div>
                                )}

                                {/* Card 2 — Alternative */}
                                {backupProduct &&
                                  selectedProduct === primaryProduct &&
                                  renderAlternativeCard(backupProduct)}
                                {primaryProduct &&
                                  selectedProduct === backupProduct &&
                                  renderAlternativeCard(primaryProduct)}

                                {/* Detached How to spray Card */}
                                {((result.mixAndSpraySteps && result.mixAndSpraySteps.length > 0) ||
                                  (!soilDrenchMode && companionParts.mainNote) ||
                                  result.pestCheckNote ||
                                  companionParts.thripsHint) && (
                                  <div className="rounded-2xl mm-d-card p-4 space-y-3">
                                    <h3 className="text-[15px] font-bold">
                                      {soilDrenchMode ? "How to apply drench" : "How to spray"}
                                    </h3>
                                    {result.mixAndSpraySteps &&
                                      result.mixAndSpraySteps.length > 0 && (
                                        <ol className="space-y-2.5 text-[13.5px] leading-snug">
                                          {result.mixAndSpraySteps.slice(0, 3).map((step, idx) => (
                                            <li key={idx} className="flex items-start gap-2.5">
                                              <span className="w-6 h-6 rounded-full bg-[#059669]/12 dark:bg-[#10b981]/18 text-[12px] font-bold mm-d-emerald flex items-center justify-center shrink-0 tabular-nums">
                                                {idx + 1}
                                              </span>
                                              <span className="pt-0.5">{step}</span>
                                            </li>
                                          ))}
                                        </ol>
                                      )}
                                    {!soilDrenchMode && companionParts.mainNote && (
                                      <div className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/10 dark:bg-[#10b981]/15 border border-[#059669]/20 px-3 py-1 text-[12px] font-medium">
                                        <span className="font-bold mm-d-emerald">Add-on:</span>
                                        <span>{companionParts.mainNote}</span>
                                      </div>
                                    )}
                                    {(result.pestCheckNote || companionParts.thripsHint) && (
                                      <div className="rounded-xl bg-[#ecfdf5] dark:bg-[#0b2a1e]/70 px-3 py-2 text-[12.5px] font-medium text-[#065f46] dark:text-[#6ee7b7]">
                                        {result.pestCheckNote || companionParts.thripsHint}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        {resultTab === "prevention" && (
                          <div className="space-y-3">
                            <div className="mm-d-card rounded-2xl p-4">
                              <div className="text-[12px] font-bold uppercase tracking-wide mm-d-muted mb-1">
                                About this issue
                              </div>
                              <p className="text-[14px] leading-relaxed">{result.summarySimple}</p>
                            </div>

                            {result.whyThisHappened && (
                              <div className="rounded-2xl border-l-4 border-amber-500 bg-amber-500/[0.08] p-4">
                                <div className="text-[12px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300 mb-1">
                                  Why it happened
                                </div>
                                <p className="text-[14px] leading-relaxed">
                                  {result.whyThisHappened}
                                </p>
                              </div>
                            )}

                            {result.nonSprayFix && result.nonSprayFix.length > 0 && (
                              <div className="mm-d-card rounded-2xl p-4 space-y-2">
                                <div className="text-[12px] font-bold uppercase tracking-wide mm-d-emerald">
                                  Stop it spreading
                                </div>
                                <ul className="space-y-2 text-[14px] leading-snug">
                                  {result.nonSprayFix.slice(0, 3).map((tip, idx) => (
                                    <li key={idx} className="flex gap-2.5">
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#059669] mt-2 shrink-0" />
                                      <span>{tip}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <div className="rounded-2xl mm-d-well px-4 py-3 text-[13px] mm-d-muted">
                              Wear gloves &amp; mask · Check pack label before mixing
                            </div>

                            {onOpenMitraLink &&
                              (result.severity === "moderate" || result.severity === "high") && (
                                <button
                                  type="button"
                                  onClick={onOpenMitraLink}
                                  className="mm-d-tap w-full mm-d-card rounded-2xl p-4 flex items-center justify-between text-left"
                                >
                                  <span className="text-[14px] font-semibold">
                                    Need a sprayer nearby?
                                  </span>
                                  <span className="text-[13.5px] font-semibold mm-d-emerald">
                                    Mitra Link →
                                  </span>
                                </button>
                              )}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Crisp Sticky Bottom Bar with subtle top fade so cards never clip awkwardly */}
            {!isLowConfidenceOrInvalid && (
              <div className="fixed inset-x-0 bottom-0 z-[105] pointer-events-none">
                <div
                  className="h-5 w-full"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent 0%, var(--mm-d-surface) 100%)",
                  }}
                />
                <div
                  className="pointer-events-auto border-t px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]"
                  style={{
                    background: "var(--mm-d-surface)",
                    borderColor: "var(--mm-d-hairline)",
                  }}
                >
                  <div className="max-w-lg mx-auto w-full flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap();
                        if (selectedProduct && !isViral && !isHealthy) setShowShopSlip(true);
                        else onSaveToFarm?.(result);
                      }}
                      className="mm-d-tap flex-1 min-w-0 h-11 rounded-full bg-[#059669] dark:bg-[#10B981] text-white dark:text-[#04130c] text-sm font-semibold px-4 truncate"
                    >
                      {selectedProduct && !isViral && !isHealthy
                        ? "Show at Shop"
                        : isSaved
                          ? "Saved ✓"
                          : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap();
                        onAskMitraAI?.(result);
                      }}
                      className="mm-d-tap shrink-0 h-11 px-4 rounded-full bg-[#EEF2EF] dark:bg-[#1C2621] text-[#0B120E] dark:text-[#F4F7F5] text-sm font-semibold border border-black/[0.06] dark:border-white/[0.08] whitespace-nowrap"
                    >
                      Ask Mitra
                    </button>
                    <button
                      type="button"
                      onClick={handleShare}
                      aria-label="Share on WhatsApp"
                      className="mm-d-tap shrink-0 w-11 h-11 rounded-full bg-[#EEF2EF] dark:bg-[#1C2621] text-[#0B120E] dark:text-[#F4F7F5] border border-black/[0.08] dark:border-white/[0.12] flex items-center justify-center"
                    >
                      <Share2 className="size-4.5" strokeWidth={2.2} />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Portal>
      )}

      {/* ZOOMED LEAF PHOTO LIGHTBOX */}
      {zoomedPhotoUrl && (
        <Portal>
          <div
            className="fixed inset-0 z-[130] bg-black/95 flex items-center justify-center p-4"
            onClick={() => setZoomedPhotoUrl(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Zoomed leaf photo"
          >
            <button
              type="button"
              onClick={() => setZoomedPhotoUrl(null)}
              aria-label="Close zoom"
              className="absolute top-[max(16px,env(safe-area-inset-top))] right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
            <img
              src={zoomedPhotoUrl}
              alt="Zoomed leaf"
              className="max-w-full max-h-[88dvh] rounded-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </Portal>
      )}

      {/* ALL CROPS PICKER SHEET */}
      {showAllCrops && (
        <Portal>
          <div
            className="fixed inset-0 z-[90] bg-black/50 backdrop-blur-[2px]"
            onClick={() => setShowAllCrops(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="All crops"
            className="mm-diagnose-scope fixed inset-x-0 bottom-0 max-h-[82dvh] max-w-[460px] mx-auto z-[100] rounded-t-[28px] border-t flex flex-col overflow-hidden"
            style={{
              background: "var(--mm-d-surface)",
              borderColor: "var(--mm-d-hairline)",
            }}
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/25" />
            </div>
            <div className="px-4 pb-3 flex items-center justify-between shrink-0">
              <h3 className="text-[17px] font-bold">All crops</h3>
              <button
                type="button"
                onClick={() => setShowAllCrops(false)}
                aria-label="Close"
                className="mm-d-tap w-8 h-8 rounded-full mm-d-well flex items-center justify-center"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-4 pb-3 shrink-0">
              <input
                type="search"
                value={cropSearch}
                onChange={(e) => setCropSearch(e.target.value)}
                placeholder="Find crop..."
                className="w-full rounded-2xl px-3.5 py-2.5 text-sm mm-d-well outline-none border"
                style={{ borderColor: "var(--mm-d-hairline)" }}
              />
            </div>
            <div className="flex-1 overflow-y-auto mm-d-no-scrollbar px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  setSelectedCrop(null);
                  setShowAllCrops(false);
                }}
                className={`w-full mb-3 rounded-2xl px-3.5 py-2.5 text-left text-[13px] font-semibold flex items-center justify-between ${
                  selectedCrop === null ? "mm-d-hero mm-d-emerald" : "mm-d-well"
                }`}
              >
                <span>Auto-detect / Not sure</span>
                {selectedCrop === null && <span>Active</span>}
              </button>
              <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                {filteredAllCrops.map((crop) => {
                  const active = selectedCrop?.toLowerCase() === crop.id.toLowerCase();
                  return (
                    <button
                      key={crop.id}
                      type="button"
                      onClick={() => {
                        hapticTap();
                        setSelectedCrop(crop.id);
                        setShowAllCrops(false);
                      }}
                      className="mm-d-tap flex flex-col items-center gap-1.5"
                    >
                      <div
                        className={`w-14 h-14 rounded-full mm-d-well flex items-center justify-center overflow-hidden p-1.5 ${
                          active ? "ring-2 ring-[#059669] bg-[#ecfdf5] dark:bg-[#0b2a1e]" : ""
                        }`}
                      >
                        <CropVisual id={crop.id} className="w-11 h-11" />
                      </div>
                      <span
                        className={`text-[12px] leading-tight text-center ${
                          active ? "mm-d-emerald font-semibold" : "font-medium"
                        }`}
                      >
                        {crop.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Portal>
      )}

      {/* REGIONAL GUIDE SHEET */}
      {(activeGuide || showRegionalList) && (
        <Portal>
          <div
            className="fixed inset-0 z-[90] bg-black/50 backdrop-blur-[2px]"
            onClick={() => {
              setActiveGuide(null);
              setShowRegionalList(false);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeGuide ? activeGuide.title : "Regional guide"}
            className="mm-diagnose-scope fixed inset-x-0 bottom-0 max-h-[75dvh] max-w-[460px] mx-auto z-[100] rounded-t-[28px] border-t p-4 pb-[max(24px,env(safe-area-inset-bottom))] overflow-y-auto"
            style={{
              background: "var(--mm-d-surface)",
              borderColor: "var(--mm-d-hairline)",
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[17px] font-bold">
                {activeGuide ? activeGuide.title : "Regional guide"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setActiveGuide(null);
                  setShowRegionalList(false);
                }}
                aria-label="Close"
                className="mm-d-tap w-8 h-8 rounded-full mm-d-well flex items-center justify-center"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            {activeGuide ? (
              <div className="space-y-3.5">
                <div className="flex items-center gap-3 mm-d-well rounded-2xl p-3">
                  <div className="w-12 h-12 rounded-xl bg-white/70 dark:bg-black/25 flex items-center justify-center p-1 shrink-0">
                    <CropVisual id={guideCropId(activeGuide)} className="w-10 h-10" />
                  </div>
                  <div className="text-[13px] font-medium mm-d-muted">{activeGuide.subtitle}</div>
                </div>
                <ul className="space-y-2 text-[13.5px] leading-relaxed pl-1">
                  {activeGuide.lookFor.map((line, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#059669] mt-2 shrink-0" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    if (activeGuide.cropId) setSelectedCrop(activeGuide.cropId);
                    setActiveGuide(null);
                    openCamera();
                  }}
                  className="mm-d-tap w-full mm-d-btn-primary py-3 rounded-full text-[14px] font-semibold"
                >
                  Scan a leaf
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {regionalGuides.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setShowRegionalList(false);
                      setActiveGuide(g);
                    }}
                    className="mm-d-tap w-full mm-d-well rounded-2xl p-3 flex items-center gap-3 text-left"
                  >
                    <div className="w-11 h-11 rounded-xl bg-white/70 dark:bg-black/25 flex items-center justify-center p-1 shrink-0">
                      <CropVisual id={guideCropId(g)} className="w-9 h-9" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] font-bold">{g.title}</div>
                      <div className="text-[12px] mm-d-muted">{g.subtitle}</div>
                    </div>
                    <span className="text-sm font-bold mm-d-emerald">›</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Portal>
      )}

      {/* TRUE FULL-SCREEN KRISHI KENDRA SHOP SLIP (clean white/dark ticket, zero When to Spray clutter) */}
      {showShopSlip &&
        result &&
        selectedProduct &&
        (() => {
          const activeDisp = productDisplay(selectedProduct);
          const backupOther = selectedProduct === primaryProduct ? backupProduct : primaryProduct;
          const backupDisp = backupOther ? productDisplay(backupOther) : null;
          return (
            <Portal>
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Krishi Kendra Shop Slip"
                className="mm-diagnose-scope fixed inset-0 z-[120] w-full h-[100dvh] flex flex-col overflow-hidden"
                style={{ background: "var(--mm-d-surface)" }}
              >
                <header
                  className="h-14 shrink-0 border-b px-3 flex items-center pt-[env(safe-area-inset-top)]"
                  style={{
                    background: "var(--mm-d-surface)",
                    borderColor: "var(--mm-d-hairline)",
                  }}
                >
                  <div className="max-w-lg mx-auto w-full flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowShopSlip(false)}
                      aria-label="Back"
                      className="mm-d-tap h-9 px-3 rounded-full mm-d-well text-[13px] font-semibold inline-flex items-center gap-1"
                    >
                      <svg
                        width="17"
                        height="17"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                      Back
                    </button>
                    <span className="text-[12px] font-bold uppercase tracking-[0.08em] mm-d-emerald">
                      Krishi Kendra Slip
                    </span>
                    <span className="w-16 shrink-0" />
                  </div>
                </header>

                <div className="flex-1 overflow-y-auto mm-d-no-scrollbar px-5 py-6">
                  <div className="max-w-lg mx-auto w-full space-y-5">
                    <div>
                      <div className="text-[13px] font-semibold mm-d-muted uppercase tracking-wide">
                        {result.cropDetected} · {cleanTitle} ·{" "}
                        {sprayMode === "chemical" ? "Chemical" : "Organic"}
                      </div>
                      <div className="text-[26px] font-bold leading-tight mt-2">
                        {activeDisp.primaryTitle}
                      </div>
                      {activeDisp.hasRealBrand && (
                        <div className="text-[16px] font-semibold mm-d-muted mt-1">
                          {activeDisp.saltLine}
                        </div>
                      )}
                      {!activeDisp.hasRealBrand && activeDisp.dosePerL && (
                        <div className="text-[15px] font-semibold mm-d-emerald mt-1 tabular-nums">
                          {activeDisp.dosePerL}
                        </div>
                      )}
                    </div>

                    {/* Highlighted green box */}
                    <div className="rounded-2xl mm-d-hero border-2 border-[#059669]/25 dark:border-[#10b981]/30 p-4 tabular-nums space-y-1.5">
                      {dosePerUnit !== null && doseTotal !== null ? (
                        <>
                          <div className="text-[22px] font-bold mm-d-emerald leading-tight">
                            {isAcreMode
                              ? `Mix ${formatAmount(dosePerUnit)} ${selectedProduct.doseUnit} in 200L water`
                              : `Mix ${formatAmount(dosePerUnit)} ${selectedProduct.doseUnit} in ${tankLiters}L pump`}
                          </div>
                          {suggestedPack && (
                            <div className="text-[17px] font-bold">Buy: {suggestedPack.label}</div>
                          )}
                          {unitCount > 1 && (
                            <div className="text-[14px] font-semibold mm-d-muted">
                              Total ({unitCount} {isAcreMode ? "acres" : "pumps"}):{" "}
                              {formatAmount(doseTotal)} {selectedProduct.doseUnit}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-[17px] font-bold">Check pack label for exact dose</div>
                      )}
                    </div>

                    {backupOther && backupDisp && (
                      <div className="rounded-2xl mm-d-well p-4 space-y-1">
                        <div className="text-[11.5px] font-bold uppercase tracking-wide mm-d-muted">
                          Backup if unavailable
                        </div>
                        <div className="text-[15px] font-bold leading-snug">
                          {backupDisp.hasRealBrand
                            ? `${backupDisp.saltLine} (${backupDisp.primaryTitle})`
                            : backupDisp.saltLine}
                          {backupDisp.dosePerL ? ` · ${backupDisp.dosePerL}` : ""}
                        </div>
                      </div>
                    )}

                    {(companionParts.mainNote || companionParts.thripsHint) && (
                      <div className="space-y-2">
                        {companionParts.mainNote && (
                          <div className="rounded-2xl mm-d-well px-4 py-3 text-[14px]">
                            <span className="font-bold mm-d-emerald">Add-on: </span>
                            {companionParts.mainNote}
                          </div>
                        )}
                        {companionParts.thripsHint && (
                          <div className="text-[13.5px] mm-d-muted px-1">
                            {companionParts.thripsHint}
                          </div>
                        )}
                      </div>
                    )}

                    {selectedProduct.phiDays != null && (
                      <div className="text-[14.5px] mm-d-muted px-1 tabular-nums">
                        <span className="font-bold text-[var(--mm-d-text)]">Harvest gap:</span> Wait{" "}
                        {selectedProduct.phiDays}d before harvest
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="border-t px-5 pt-3 pb-[max(14px,env(safe-area-inset-bottom))] shrink-0"
                  style={{
                    background: "var(--mm-d-surface)",
                    borderColor: "var(--mm-d-hairline)",
                  }}
                >
                  <div className="max-w-lg mx-auto w-full">
                    <button
                      type="button"
                      onClick={handleShare}
                      className="mm-d-tap w-full h-12 rounded-full bg-[#059669] dark:bg-[#10B981] text-white dark:text-[#04130c] text-[15px] font-bold"
                    >
                      Share on WhatsApp
                    </button>
                  </div>
                </div>
              </div>
            </Portal>
          );
        })()}
    </div>
  );
};
