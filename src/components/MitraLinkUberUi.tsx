import { AnimatePresence, motion, useDragControls, type PanInfo } from "motion/react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  LayoutGrid,
  MapPin,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  X,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  EquipmentHeroBannerVisual,
  EquipmentStudioImage,
} from "@/components/EquipmentStudioVisual";
import { vibrateLight } from "@/components/MitraChatControls";
import { MitraLinkSprayBanner } from "@/components/MitraLinkSprayBanner";
import type { Lang } from "@/lib/crops";
import {
  EQUIPMENT_ASSET_MANIFEST,
  getEquipmentAsset,
  getPrimaryEquipmentAssets,
  type EquipmentAssetEntry,
} from "@/lib/equipment-assets";
import { inr } from "@/lib/format";
import {
  addDaysIsoDate,
  buildStructuredWhatsappHref,
  daysBetween,
  formatListingAvailability,
  formatShortDate,
  formatUberPrice,
  todayIsoDate,
} from "@/lib/link-format";
import { capitalizeEquipmentTitle } from "@/lib/link-smart-detect";
import { typeLabel, unpackSmartText, type LinkCategory } from "@/lib/link-types";
import type { LinkOverview } from "@/lib/link.functions";
import { useReducedMotion } from "@/lib/motion";

export type DiscoverListing = LinkOverview["discoverListings"][number];
export type NearbyQuickFilter = "all" | "available" | "verified" | "under_600";

/* =========================================================================
   1. TOP FLOATING SEARCH PILL + RECENT PICKS BAR + SCROLL DEPTH
   ========================================================================= */

export const UberSearchPill = memo(function UberSearchPill({
  query,
  onQueryChange,
  onOpenSchedule,
  recentPicks,
  onSelectRecentPick,
  compact,
  lang,
}: {
  query: string;
  onQueryChange: (next: string) => void;
  onOpenSchedule: () => void;
  recentPicks: readonly string[];
  onSelectRecentPick: (resourceType: string) => void;
  compact: boolean;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);

  const placeholder =
    lang === "mr"
      ? "यंत्र शोधा… काय हवे?"
      : lang === "hi"
        ? "मशीन खोजें… क्या चाहिए?"
        : "What do you need?";
  const laterLabel = lang === "mr" ? "नंतर" : lang === "hi" ? "बाद में" : "Later";
  const showRecents = focused && query.trim().length === 0 && recentPicks.length > 0;

  return (
    <div
      className={`sticky top-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+3.5rem)] z-20 -mx-3.5 px-3.5 transition-all duration-200 ease-out sm:-mx-6 sm:px-6 md:top-16 lg:mx-0 lg:px-0 ${
        compact
          ? "border-b border-emerald-950/[0.06] bg-white/90 py-2 backdrop-blur-md dark:border-white/[0.08] dark:bg-black/85"
          : "py-0.5"
      }`}
    >
      <div
        className={`flex w-full items-center gap-2 rounded-full border border-emerald-950/[0.07] bg-[#F4F7F5] transition-all duration-200 ease-out focus-within:border-emerald-600/50 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 dark:border-white/[0.08] dark:bg-[#121614] dark:focus-within:border-emerald-400/50 dark:focus-within:bg-[#161D19] dark:focus-within:ring-emerald-400/20 ${
          compact
            ? "h-11 px-3.5 shadow-[0_6px_18px_-14px_rgba(5,150,105,0.28)] dark:shadow-none"
            : "h-[52px] pl-4 pr-2"
        }`}
      >
        <Search
          className={`shrink-0 text-emerald-700 dark:text-emerald-400 ${
            compact ? "size-4" : "size-[18px]"
          }`}
          strokeWidth={2.1}
        />

        <input
          type="search"
          value={query}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`h-full min-w-0 flex-1 bg-transparent font-sans font-medium text-neutral-950 outline-none placeholder:text-neutral-500 dark:text-white dark:placeholder:text-neutral-400 ${
            compact ? "text-[14px]" : "text-[15px]"
          }`}
        />

        {query.trim().length > 0 && (
          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              onQueryChange("");
            }}
            aria-label="Clear search"
            className="grid size-7 shrink-0 place-items-center rounded-full text-neutral-500 transition-colors hover:bg-black/[0.06] hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/[0.1] dark:hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        )}

        <span
          aria-hidden="true"
          className="h-5 w-px shrink-0 bg-emerald-950/[0.1] dark:bg-white/[0.1]"
        />

        <button
          type="button"
          onClick={() => {
            vibrateLight(6);
            onOpenSchedule();
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white font-sans font-semibold text-emerald-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-transform active:scale-[0.96] dark:bg-[#1B2420] dark:text-emerald-200 dark:shadow-none ${
            compact ? "h-8 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]"
          }`}
        >
          <CalendarDays className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{laterLabel}</span>
        </button>
      </div>

      {/* Recent Picks Bar — expands gently on search focus for 2-tap repeat booking */}
      <AnimatePresence initial={false}>
        {showRecents && (
          <motion.div
            key="recent-picks-bar"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div
              data-no-tab-swipe="true"
              className="no-scrollbar flex items-center gap-2 overflow-x-auto pt-2 pb-0.5"
            >
              <span className="inline-flex shrink-0 items-center gap-1 font-sans text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                <Clock3 className="size-3" />
                <span>{lang === "mr" ? "अलीकडील" : lang === "hi" ? "हालिया" : "Recent"}</span>
              </span>
              {recentPicks.slice(0, 3).map((typeKey) => {
                const entry = getEquipmentAsset(typeKey);
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      vibrateLight(6);
                      setFocused(false);
                      onSelectRecentPick(typeKey);
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-emerald-600/20 bg-emerald-50/70 px-3 font-sans text-[12px] font-semibold text-emerald-900 transition-transform active:scale-[0.96] dark:border-emerald-400/20 dark:bg-[#14201A] dark:text-emerald-200"
                  >
                    <span>{entry.label[lang]}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

/* =========================================================================
   2. HERO TRUST / VERIFIED BANNER CARD (Botanical Emerald Editorial Card)
   ========================================================================= */

export const UberHeroTrustBanner = memo(function UberHeroTrustBanner({
  verifiedCount,
  onBookNow,
  lang,
}: {
  verifiedCount: number;
  onBookNow: () => void;
  lang: Lang;
}) {
  const headline =
    lang === "mr"
      ? "पडताळलेले मालक आणि यंत्रे"
      : lang === "hi"
        ? "सत्यापित मालिक और मशीनें"
        : "Verified owners & machines";

  const subline =
    lang === "mr"
      ? "खात्रीशीर उपलब्धता, स्पष्ट ताशी दर आणि थेट शेती बुकिंग."
      : lang === "hi"
        ? "सुनिश्चित उपलब्धता, स्पष्ट प्रति-घंटा दर और सीधी खेत बुकिंग।"
        : "Checked availability, clear hourly rates, and direct farm booking.";

  const cta = lang === "mr" ? "बुक करा" : lang === "hi" ? "बुक करें" : "Book now";

  return (
    <section className="overflow-hidden rounded-[24px] border border-emerald-600/15 bg-[#ECFDF5] px-4.5 py-4 dark:border-emerald-500/15 dark:bg-gradient-to-br dark:from-[#071F16] dark:via-[#0D2E20] dark:to-[#091B14] sm:p-6">
      <div className="grid grid-cols-[1fr_132px] items-center gap-3 sm:grid-cols-[1fr_214px] sm:gap-6">
        <div className="min-w-0">
          {verifiedCount > 0 && (
            <div className="mb-1.5 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="tabular-nums">
                {verifiedCount}{" "}
                {lang === "mr" ? "जवळ उपलब्ध" : lang === "hi" ? "आसपास उपलब्ध" : "available nearby"}
              </span>
            </div>
          )}

          <h2 className="font-display text-[18.5px] font-bold leading-[1.22] text-emerald-950 dark:text-white sm:text-[22px]">
            {headline}
          </h2>
          <p className="mt-1 max-w-[32ch] font-sans text-[12.5px] leading-[1.48] text-emerald-900/75 dark:text-emerald-100/75 sm:text-[13.5px]">
            {subline}
          </p>

          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              onBookNow();
            }}
            className="mt-3.5 inline-flex h-9.5 items-center gap-1.5 rounded-full bg-emerald-600 px-4 font-sans text-[13px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(5,150,105,0.65)] transition-transform hover:bg-emerald-700 active:scale-[0.97] dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
          >
            <span>{cta}</span>
            <ChevronRight className="size-4" />
          </button>
        </div>

        <div className="-mr-1.5 h-[120px] w-[134px] sm:mr-0 sm:h-[164px] sm:w-[214px]">
          <EquipmentHeroBannerVisual />
        </div>
      </div>
    </section>
  );
});

/* =========================================================================
   3. "EQUIPMENT" 4-COLUMN CIRCULAR OBJECT GRID (Botanical Mint/Slate Wells)
   ========================================================================= */

type RealTagInfo = {
  text: string;
  tone: "emerald" | "neutral";
  fallbackPhotoUrl: string | null;
};

function computeRealCategoryTags(
  listings: readonly DiscoverListing[],
  lang: Lang,
): Map<string, RealTagInfo> {
  const map = new Map<string, RealTagInfo>();
  for (const item of listings) {
    const key = item.resource_type.toLowerCase();
    const existing = map.get(key);
    const hasPrice = item.price != null && item.pricing_model !== "negotiable";
    const rateLabel = hasPrice ? formatUberPrice(item.pricing_model, item.price, lang) : null;
    const photo = item.photoUrls[0] ?? null;

    if (!existing) {
      map.set(key, {
        text: rateLabel ?? (item.providerVerified ? "Verified" : "Nearby"),
        tone: rateLabel ? "neutral" : "emerald",
        fallbackPhotoUrl: photo,
      });
    } else if (!existing.fallbackPhotoUrl && photo) {
      map.set(key, { ...existing, fallbackPhotoUrl: photo });
    }
  }
  return map;
}

export const UberEquipmentCircleGrid = memo(function UberEquipmentCircleGrid({
  discoverListings,
  activeFilterType,
  highlightedTypes,
  onSelectEquipment,
  onOpenSeeAll,
  onClearFilter,
  lang,
}: {
  discoverListings: readonly DiscoverListing[];
  activeFilterType: string | null;
  highlightedTypes?: ReadonlySet<string> | null;
  onSelectEquipment: (entry: EquipmentAssetEntry) => void;
  onOpenSeeAll: () => void;
  onClearFilter: () => void;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();
  const primaryAssets = useMemo(() => getPrimaryEquipmentAssets(), []);
  const realTags = useMemo(
    () => computeRealCategoryTags(discoverListings, lang),
    [discoverListings, lang],
  );

  const heading =
    lang === "mr" ? "यंत्रे व साधने" : lang === "hi" ? "मशीनें और उपकरण" : "Equipment";
  const seeAllLabel = lang === "mr" ? "सर्व पहा" : lang === "hi" ? "सभी देखें" : "See all";
  const hasSearchHighlights = Boolean(highlightedTypes && highlightedTypes.size > 0);

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="font-display text-[17px] font-bold text-neutral-950 dark:text-white">
          {heading}
        </h2>
        {activeFilterType ? (
          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              onClearFilter();
            }}
            className="rounded-full bg-emerald-50 px-3 py-1 font-sans text-[12px] font-semibold text-emerald-700 transition-transform active:scale-[0.96] dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            {lang === "mr" ? "सर्व दाखवा" : lang === "hi" ? "सभी दिखाएँ" : "Clear filter"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              onOpenSeeAll();
            }}
            className="inline-flex items-center gap-0.5 font-sans text-[13px] font-semibold text-emerald-700 transition-colors hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
          >
            <span>{seeAllLabel}</span>
            <ChevronRight className="size-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-4 gap-x-3 gap-y-4 sm:gap-x-4 md:grid-cols-8 md:gap-x-3">
        {primaryAssets.map((entry, idx) => {
          const isSelected = activeFilterType === entry.type;
          const isSearchMatch = hasSearchHighlights && highlightedTypes!.has(entry.type);
          const isDimmed = hasSearchHighlights && !isSearchMatch;
          const tag = realTags.get(entry.type);

          return (
            <motion.button
              key={entry.type}
              type="button"
              initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: isDimmed ? 0.42 : 1, y: 0, scale: isSearchMatch ? 1.03 : 1 }}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : { type: "spring", stiffness: 400, damping: 28, delay: idx * 0.018 }
              }
              {...(!reducedMotion ? { whileTap: { scale: 0.97 } } : {})}
              onClick={() => {
                vibrateLight(6);
                onSelectEquipment(entry);
              }}
              className="group relative flex flex-col items-center text-center focus:outline-none"
            >
              {/* Cool Mint-Slate Circular Object Well */}
              <motion.div
                {...(!reducedMotion ? { layoutId: `equipment-hero-${entry.type}` } : {})}
                className={`relative flex aspect-square w-full items-center justify-center overflow-visible rounded-full transition-all ${
                  isSelected || isSearchMatch
                    ? "bg-emerald-50 shadow-[0_8px_20px_-10px_rgba(5,150,105,0.4)] ring-2 ring-emerald-600/65 dark:bg-[#13261C] dark:shadow-none dark:ring-emerald-400/65"
                    : "bg-[#F1F5F2] dark:bg-[#161D19]"
                }`}
              >
                {/* Minimal floating pill chip STRICTLY backed by real DB listings */}
                {tag && (
                  <span
                    className={`pointer-events-none absolute -top-1 -left-1 z-10 max-w-[96%] truncate rounded-full px-1.5 py-0.5 font-sans text-[9.5px] font-bold leading-none tabular-nums shadow-[0_2px_6px_rgba(0,0,0,0.12)] ${
                      tag.tone === "emerald"
                        ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                        : "bg-emerald-950 text-white dark:bg-emerald-100 dark:text-emerald-950"
                    }`}
                  >
                    {tag.text}
                  </span>
                )}

                <EquipmentStudioImage
                  resourceType={entry.type}
                  lang={lang}
                  fallbackPhotoUrl={tag?.fallbackPhotoUrl ?? null}
                  variant="circle"
                />
              </motion.div>

              <span
                className={`mt-2 line-clamp-1 w-full font-sans text-[12px] font-medium leading-snug ${
                  isSelected || isSearchMatch
                    ? "font-semibold text-emerald-700 dark:text-emerald-400"
                    : "text-neutral-800 dark:text-neutral-200"
                }`}
              >
                {entry.label[lang]}
              </span>
            </motion.button>
          );
        })}

        {/* 8th Tile: Crisp 3x3 Grid Icon Tile ("See all") */}
        <motion.button
          type="button"
          initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { type: "spring", stiffness: 400, damping: 28, delay: 7 * 0.018 }
          }
          {...(!reducedMotion ? { whileTap: { scale: 0.97 } } : {})}
          onClick={() => {
            vibrateLight(6);
            onOpenSeeAll();
          }}
          className="group flex flex-col items-center text-center focus:outline-none"
        >
          <div className="flex aspect-square w-full items-center justify-center rounded-full bg-[#F1F5F2] text-emerald-800 transition-colors group-hover:bg-emerald-50 dark:bg-[#161D19] dark:text-emerald-300 dark:group-hover:bg-[#1C2822]">
            <LayoutGrid
              className="size-6 transition-transform duration-200 group-hover:scale-105"
              strokeWidth={1.9}
            />
          </div>
          <span className="mt-2 line-clamp-1 w-full font-sans text-[12px] font-medium leading-snug text-neutral-800 dark:text-neutral-200">
            {seeAllLabel}
          </span>
        </motion.button>
      </div>
    </section>
  );
});

/* =========================================================================
   4. HORIZONTAL SNAP STRIPS ("Nearby right now" + Quick Filters & "Book ahead")
   ========================================================================= */

export const UberNearbySnapStrip = memo(function UberNearbySnapStrip({
  listings,
  totalNearbyCount,
  myActivityCount = 0,
  myListingsCount = 0,
  quickFilter,
  onQuickFilterChange,
  onSelectListing,
  onOpenNeed,
  onOpenHave,
  onViewActivity,
  whatsappInviteHref,
  lang,
}: {
  listings: readonly DiscoverListing[];
  totalNearbyCount: number;
  myActivityCount?: number;
  myListingsCount?: number;
  quickFilter: NearbyQuickFilter;
  onQuickFilterChange: (next: NearbyQuickFilter) => void;
  onSelectListing: (listing: DiscoverListing) => void;
  onOpenNeed: () => void;
  onOpenHave: () => void;
  onViewActivity?: () => void;
  whatsappInviteHref: string;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();
  const title =
    lang === "mr" ? "आत्ता जवळ उपलब्ध" : lang === "hi" ? "अभी आसपास उपलब्ध" : "Nearby right now";

  const quickFilters: readonly { id: NearbyQuickFilter; label: string }[] = [
    { id: "all", label: lang === "mr" ? "सर्व" : lang === "hi" ? "सभी" : "All" },
    {
      id: "available",
      label: lang === "mr" ? "आत्ता उपलब्ध" : lang === "hi" ? "अभी उपलब्ध" : "Available now",
    },
    {
      id: "verified",
      label: lang === "mr" ? "पडताळलेले" : lang === "hi" ? "सत्यापित" : "Verified",
    },
    {
      id: "under_600",
      label: lang === "mr" ? "₹600/तास खाली" : lang === "hi" ? "₹600/घंटा तक" : "Under ₹600/hr",
    },
  ];

  const renderFilterRow = () => {
    if (totalNearbyCount === 0) return null;
    return (
      <div
        data-no-tab-swipe="true"
        className="no-scrollbar -mx-3.5 flex items-center gap-2 overflow-x-auto px-3.5 pb-0.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
      >
        {quickFilters.map((f) => {
          const active = quickFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                vibrateLight(6);
                onQuickFilterChange(f.id);
              }}
              className={`h-8 shrink-0 rounded-full px-3 font-sans text-[12px] font-semibold transition-all active:scale-[0.96] ${
                active
                  ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                  : "border border-emerald-950/[0.08] bg-[#F4F7F5] text-neutral-700 hover:border-emerald-600/35 dark:border-white/[0.08] dark:bg-[#121614] dark:text-neutral-300"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>
    );
  };

  if (listings.length === 0) {
    const ownerSummaryLabel =
      myListingsCount > 0
        ? lang === "mr"
          ? `तुमची ${myListingsCount} लाइव्ह लिस्टिंग आहे · माझ्या पोस्ट पहा`
          : lang === "hi"
            ? `आपकी ${myListingsCount} लाइव लिस्टिंग है · मेरी पोस्ट देखें`
            : `You have ${myListingsCount} live ${myListingsCount === 1 ? "listing" : "listings"} · View Activity`
        : lang === "mr"
          ? `तुमच्या ${myActivityCount} सक्रिय नोंदी आहेत · माझ्या पोस्ट पहा`
          : lang === "hi"
            ? `आपकी ${myActivityCount} सक्रिय पोस्ट हैं · मेरी पोस्ट देखें`
            : `You have ${myActivityCount} active ${myActivityCount === 1 ? "post" : "posts"} · View Activity`;

    return (
      <section className="space-y-3">
        {renderFilterRow()}
        <div className="rounded-[24px] border border-emerald-950/[0.06] bg-[#F4F7F5] p-5 text-center dark:border-white/[0.07] dark:bg-[#121614] sm:p-6">
          <h3 className="font-display text-[16px] font-bold leading-snug text-neutral-950 dark:text-white">
            {lang === "mr"
              ? "सध्या तुमच्या तालुक्यात जुळणारे यंत्र नाही"
              : lang === "hi"
                ? "अभी आपके तालुका में मिलती मशीन नहीं है"
                : "No matching machines nearby yet"}
          </h3>
          <p className="mx-auto mt-1.5 max-w-sm font-sans text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-400">
            {lang === "mr"
              ? "तुम्हाला काय हवे ते पोस्ट करा — नवीन यंत्र येताच आम्ही कळवू."
              : lang === "hi"
                ? "अपनी ज़रूरत पोस्ट करें — पास में मशीन आते ही हम सूचना देंगे।"
                : "Post a request for your date — we’ll alert you the moment a nearby owner matches."}
          </p>

          <div className="mx-auto mt-4 flex max-w-xs flex-col items-center gap-2.5">
            <div className="grid w-full grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  vibrateLight(6);
                  onOpenNeed();
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-3.5 font-sans text-[13px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(5,150,105,0.6)] transition-transform hover:bg-emerald-700 active:scale-[0.97] dark:bg-emerald-500 dark:text-neutral-950"
              >
                <Plus className="size-4 shrink-0" />
                <span className="truncate">
                  {lang === "mr"
                    ? "विनंती पोस्ट"
                    : lang === "hi"
                      ? "अनुरोध पोस्ट"
                      : "Post Request"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  vibrateLight(6);
                  onOpenHave();
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-emerald-600/25 bg-white px-3.5 font-sans text-[13px] font-semibold text-emerald-800 transition-transform hover:border-emerald-600/45 active:scale-[0.97] dark:border-emerald-400/25 dark:bg-[#161D19] dark:text-emerald-300"
              >
                <span className="truncate">
                  {lang === "mr"
                    ? "यंत्र लिस्ट करा"
                    : lang === "hi"
                      ? "मशीन लिस्ट करें"
                      : "List machine"}
                </span>
              </button>
            </div>

            <a
              href={whatsappInviteHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => vibrateLight(6)}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-emerald-600/20 bg-white px-4 font-sans text-[12.5px] font-semibold text-emerald-800 transition-colors hover:border-emerald-600/40 hover:bg-emerald-50/60 active:scale-[0.98] dark:border-emerald-400/20 dark:bg-[#161D19] dark:text-emerald-300 dark:hover:bg-[#1B2520]"
            >
              <Share2 className="size-3.5 shrink-0" />
              <span>
                {lang === "mr"
                  ? "गावाच्या WhatsApp ग्रुपवर विचारा"
                  : lang === "hi"
                    ? "गाँव के WhatsApp ग्रुप में पूछें"
                    : "Ask Village WhatsApp Group"}
              </span>
            </a>

            {myActivityCount > 0 && onViewActivity && (
              <button
                type="button"
                onClick={() => {
                  vibrateLight(6);
                  onViewActivity();
                }}
                className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3.5 py-1.5 font-sans text-[12px] font-semibold text-emerald-800 transition-transform hover:bg-emerald-500/18 active:scale-[0.97] dark:bg-emerald-400/15 dark:text-emerald-300"
              >
                <span className="size-1.5 rounded-full bg-emerald-500" />
                <span>{ownerSummaryLabel}</span>
                <ChevronRight className="size-3.5 shrink-0" />
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="font-display text-[17px] font-bold text-neutral-950 dark:text-white">
          {title}
        </h2>
        <span className="font-sans text-[12px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
          {listings.length}
        </span>
      </div>

      {renderFilterRow()}

      <div
        data-no-tab-swipe="true"
        className="no-scrollbar -mx-3.5 flex snap-x snap-mandatory scroll-pl-3.5 gap-3 overflow-x-auto px-3.5 pb-1 sm:-mx-6 sm:scroll-pl-6 sm:px-6 lg:mx-0 lg:scroll-pl-0 lg:px-0"
      >
        {listings.map((listing) => {
          const parsed = unpackSmartText(listing.description);
          const displayName = capitalizeEquipmentTitle(listing.name);
          const subtitleLabel = parsed.title ?? typeLabel(listing.resource_type, lang);
          const rateText = formatUberPrice(listing.pricing_model, listing.price, lang);
          const areaLabel = listing.service_area || listing.district || null;
          const availLabel = formatListingAvailability(
            listing.available_from,
            listing.available_to,
            lang,
          );
          const isPending = listing.existingRequestStatus === "requested";
          const isAccepted =
            listing.existingRequestStatus === "accepted" ||
            listing.existingRequestStatus === "scheduled" ||
            listing.existingRequestStatus === "in_progress";

          return (
            <motion.button
              key={listing.id}
              type="button"
              {...(!reducedMotion ? { whileTap: { scale: 0.97 } } : {})}
              onClick={() => {
                vibrateLight(6);
                onSelectListing(listing);
              }}
              className="group w-[256px] shrink-0 snap-start overflow-hidden rounded-[22px] border border-emerald-950/[0.06] bg-[#F4F7F5] text-left transition-colors hover:bg-[#ECF2EE] focus:outline-none dark:border-white/[0.07] dark:bg-[#121614] dark:hover:bg-[#171F1B] sm:w-[274px]"
            >
              {/* Cover visual: Real listing photo if uploaded, else crisp object art */}
              <motion.div
                {...(!reducedMotion ? { layoutId: `listing-hero-${listing.id}` } : {})}
                className="relative flex h-[132px] w-full items-center justify-center overflow-hidden bg-[#EAF1EC] dark:bg-[#18211C]"
              >
                {listing.photoUrls[0] ? (
                  <img
                    src={listing.photoUrls[0]}
                    alt={displayName}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <EquipmentStudioImage
                    resourceType={listing.resource_type}
                    customLabel={parsed.title ?? listing.name}
                    lang={lang}
                    variant="card"
                  />
                )}

                {listing.providerVerified && (
                  <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 font-sans text-[10.5px] font-semibold text-emerald-950 shadow-2xs dark:bg-[#0D1612]/90 dark:text-emerald-200">
                    <ShieldCheck className="size-3 text-emerald-600 dark:text-emerald-400" />
                    <span>Verified</span>
                  </span>
                )}

                {(isPending || isAccepted) && (
                  <span
                    className={`absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-sans text-[10.5px] font-semibold ${
                      isAccepted
                        ? "bg-emerald-600 text-white"
                        : "bg-neutral-900/90 text-white dark:bg-white/90 dark:text-neutral-950"
                    }`}
                  >
                    {isAccepted ? (
                      <>
                        <Check className="size-2.5" strokeWidth={3} />
                        <span>Accepted</span>
                      </>
                    ) : (
                      <>
                        <Clock3 className="size-2.5" />
                        <span>Requested</span>
                      </>
                    )}
                  </span>
                )}
              </motion.div>

              <div className="p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="line-clamp-1 font-display text-[14.5px] font-bold leading-snug text-neutral-950 dark:text-white">
                    {displayName}
                  </h3>
                  <span className="shrink-0 font-display text-[13.5px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {rateText}
                  </span>
                </div>

                <p className="mt-1 flex items-center gap-1.5 truncate font-sans text-[12px] text-neutral-600 dark:text-neutral-400">
                  <span>{subtitleLabel}</span>
                  {areaLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{areaLabel}</span>
                    </>
                  )}
                </p>

                {parsed.specs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {parsed.specs.slice(0, 3).map((spec) => (
                      <span
                        key={spec}
                        className="rounded-full bg-white px-2 py-0.5 font-sans text-[10.5px] font-medium text-neutral-700 dark:bg-[#1E2722] dark:text-neutral-200"
                      >
                        {spec}
                      </span>
                    ))}
                  </div>
                )}

                <p className="mt-2 flex items-center gap-1.5 font-sans text-[11.5px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                  <CalendarDays className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{availLabel}</span>
                </p>
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
});

export const UberBookAheadStrip = memo(function UberBookAheadStrip({
  listings,
  onSelectListing,
  onScheduleWindow,
  lang,
}: {
  listings: readonly DiscoverListing[];
  onSelectListing: (listing: DiscoverListing) => void;
  onScheduleWindow: (targetDate: string, resourceType: string) => void;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();

  const multiDayListings = useMemo(
    () => listings.filter((item) => daysBetween(item.available_from, item.available_to) >= 3),
    [listings],
  );

  const scheduleWindows = useMemo(
    () => [
      {
        id: "tomorrow",
        title:
          lang === "mr"
            ? "उद्यासाठी बुक करा"
            : lang === "hi"
              ? "कल के लिए बुक करें"
              : "Reserve for tomorrow",
        subtitle:
          lang === "mr"
            ? "ट्रॅक्टर किंवा रोटाव्हेटर आधीच बुक करा"
            : lang === "hi"
              ? "ट्रैक्टर या रोटावेटर पहले बुक करें"
              : "Book a tractor or rotavator early",
        date: addDaysIsoDate(1),
        resourceType: "tractor",
      },
      {
        id: "spray-week",
        title:
          lang === "mr"
            ? "फवारणी स्लॉट राखीव ठेवा"
            : lang === "hi"
              ? "छिड़काव स्लॉट बुक करें"
              : "Schedule spray window",
        subtitle:
          lang === "mr"
            ? "शांत हवामानासाठी फवारणी पंप बुक करा"
            : lang === "hi"
              ? "शांत मौसम के लिए स्प्रेयर बुक करें"
              : "Reserve a sprayer for calm weather",
        date: addDaysIsoDate(2),
        resourceType: "sprayer",
      },
      {
        id: "harvest-plan",
        title:
          lang === "mr"
            ? "कापणी व वाहतूक नियोजन"
            : lang === "hi"
              ? "कटाई व वाहन योजना"
              : "Harvest & haulage",
        subtitle:
          lang === "mr"
            ? "हार्वेस्टर किंवा ट्रॉली आगाऊ बुक करा"
            : lang === "hi"
              ? "हार्वेस्टर या ट्रॉली पहले बुक करें"
              : "Plan harvesters & farm transport",
        date: addDaysIsoDate(4),
        resourceType: "harvester",
      },
    ],
    [lang],
  );

  const heading =
    lang === "mr" ? "आगाऊ बुक करा" : lang === "hi" ? "पहले से बुक करें" : "Book ahead";

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="font-display text-[17px] font-bold text-neutral-950 dark:text-white">
          {heading}
        </h2>
      </div>

      <div
        data-no-tab-swipe="true"
        className="no-scrollbar -mx-3.5 flex snap-x snap-mandatory scroll-pl-3.5 gap-3 overflow-x-auto px-3.5 pb-1 sm:-mx-6 sm:scroll-pl-6 sm:px-6 lg:mx-0 lg:scroll-pl-0 lg:px-0"
      >
        {multiDayListings.slice(0, 4).map((listing) => {
          const parsed = unpackSmartText(listing.description);
          const displayName = capitalizeEquipmentTitle(listing.name);

          return (
            <motion.button
              key={`ahead-${listing.id}`}
              type="button"
              {...(!reducedMotion ? { whileTap: { scale: 0.97 } } : {})}
              onClick={() => {
                vibrateLight(6);
                onSelectListing(listing);
              }}
              className="group flex w-[264px] shrink-0 snap-start items-center gap-3.5 rounded-[22px] border border-emerald-950/[0.06] bg-[#F4F7F5] p-3.5 text-left transition-colors hover:bg-[#ECF2EE] dark:border-white/[0.07] dark:bg-[#121614] dark:hover:bg-[#171F1B]"
            >
              <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#EAF1EC] dark:bg-[#18211C]">
                {listing.photoUrls[0] ? (
                  <img
                    src={listing.photoUrls[0]}
                    alt={displayName}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : (
                  <EquipmentStudioImage
                    resourceType={listing.resource_type}
                    customLabel={parsed.title ?? listing.name}
                    lang={lang}
                    variant="card"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-[14px] font-bold text-neutral-950 dark:text-white">
                  {displayName}
                </p>
                <p className="mt-0.5 font-sans text-[12px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUberPrice(listing.pricing_model, listing.price, lang)}
                </p>
                <p className="mt-1 truncate font-sans text-[11.5px] tabular-nums text-neutral-500 dark:text-neutral-400">
                  {formatListingAvailability(listing.available_from, listing.available_to, lang)}
                </p>
              </div>
            </motion.button>
          );
        })}

        {scheduleWindows.map((win) => (
          <motion.button
            key={win.id}
            type="button"
            {...(!reducedMotion ? { whileTap: { scale: 0.97 } } : {})}
            onClick={() => {
              vibrateLight(6);
              onScheduleWindow(win.date, win.resourceType);
            }}
            className="group flex w-[260px] shrink-0 snap-start items-center gap-3.5 rounded-[22px] border border-emerald-950/[0.06] bg-[#F4F7F5] p-3.5 text-left transition-colors hover:bg-[#ECF2EE] dark:border-white/[0.07] dark:bg-[#121614] dark:hover:bg-[#171F1B]"
          >
            <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#EAF1EC] dark:bg-[#18211C]">
              <EquipmentStudioImage resourceType={win.resourceType} lang={lang} variant="circle" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 font-display text-[14px] font-bold text-neutral-950 dark:text-white">
                {win.title}
              </p>
              <p className="mt-0.5 line-clamp-2 font-sans text-[12px] leading-snug text-neutral-600 dark:text-neutral-400">
                {win.subtitle}
              </p>
              <span className="mt-1.5 inline-flex items-center gap-1.5 font-sans text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CalendarDays className="size-3 shrink-0" />
                <span>{formatShortDate(win.date)}</span>
              </span>
            </div>
          </motion.button>
        ))}
      </div>
    </section>
  );
});

/* =========================================================================
   5. EMERALD-ACCENTED SCHEDULE PILL SELECTOR (Zero raw browser date bar)
   ========================================================================= */

type SchedulePresetId = "tomorrow_am" | "tomorrow_pm" | "in_2_days" | "pick";

function ScheduleLaterPresets({
  neededDate,
  slotPeriod,
  maxDate,
  onSelectDateAndPeriod,
  lang,
}: {
  neededDate: string;
  slotPeriod: "am" | "pm" | null;
  maxDate?: string | undefined;
  onSelectDateAndPeriod: (date: string, period: "am" | "pm" | null) => void;
  lang: Lang;
}) {
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const tomorrow = addDaysIsoDate(1);
  const in2Days = addDaysIsoDate(2);

  const activePreset: SchedulePresetId =
    neededDate === tomorrow && slotPeriod === "am"
      ? "tomorrow_am"
      : neededDate === tomorrow && slotPeriod === "pm"
        ? "tomorrow_pm"
        : neededDate === in2Days && slotPeriod === null
          ? "in_2_days"
          : "pick";

  const presets: { id: Exclude<SchedulePresetId, "pick">; label: string; apply: () => void }[] = [
    {
      id: "tomorrow_am",
      label: lang === "mr" ? "उद्या सकाळ" : lang === "hi" ? "कल सुबह" : "Tomorrow AM",
      apply: () => onSelectDateAndPeriod(tomorrow, "am"),
    },
    {
      id: "tomorrow_pm",
      label: lang === "mr" ? "उद्या दुपार" : lang === "hi" ? "कल शाम" : "Tomorrow PM",
      apply: () => onSelectDateAndPeriod(tomorrow, "pm"),
    },
    {
      id: "in_2_days",
      label: lang === "mr" ? "२ दिवसांत" : lang === "hi" ? "2 दिन बाद" : "In 2 Days",
      apply: () => onSelectDateAndPeriod(in2Days, null),
    },
  ];

  const pickLabel =
    activePreset === "pick" && neededDate
      ? formatShortDate(neededDate)
      : lang === "mr"
        ? "तारीख निवडा"
        : lang === "hi"
          ? "तारीख चुनें"
          : "Pick date";

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {presets.map((p) => {
        const active = activePreset === p.id;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              vibrateLight(6);
              p.apply();
            }}
            className={`flex h-10 items-center justify-center rounded-full px-2.5 font-sans text-[12px] font-semibold transition-all active:scale-[0.97] ${
              active
                ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                : "bg-white text-neutral-800 hover:bg-emerald-50/70 dark:bg-[#1B221E] dark:text-neutral-200 dark:hover:bg-[#232D28]"
            }`}
          >
            <span className="truncate">{p.label}</span>
          </button>
        );
      })}

      <label
        onClick={() => {
          vibrateLight(6);
          try {
            dateInputRef.current?.showPicker?.();
          } catch {
            // Native mobile browsers open picker directly via overlaid input
          }
        }}
        className={`relative flex h-10 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-full px-2.5 font-sans text-[12px] font-semibold transition-all active:scale-[0.97] ${
          activePreset === "pick"
            ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
            : "bg-white text-neutral-800 hover:bg-emerald-50/70 dark:bg-[#1B221E] dark:text-neutral-200 dark:hover:bg-[#232D28]"
        }`}
      >
        <CalendarDays className="size-3.5 shrink-0" />
        <span className="truncate">{pickLabel}</span>
        <input
          ref={dateInputRef}
          type="date"
          value={neededDate}
          min={todayIsoDate()}
          max={maxDate}
          onChange={(e) => {
            if (e.target.value) {
              onSelectDateAndPeriod(e.target.value, null);
            }
          }}
          aria-label="Pick booking date"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

/* =========================================================================
   6. SHARED-ELEMENT DRAGGABLE VELOCITY-SNAP DETAIL SHEET + LIVE COST ESTIMATOR
   ========================================================================= */

export type EquipmentSheetTarget =
  | { kind: "listing"; listing: DiscoverListing }
  | { kind: "category"; entry: EquipmentAssetEntry; initialDate?: string };

export function UberEquipmentDetailSheet({
  target,
  matchingListings,
  onClose,
  onSelectListing,
  onConfirmListingRequest,
  onConfirmCategoryRequest,
  onViewAccepted,
  lang,
}: {
  target: EquipmentSheetTarget | null;
  matchingListings: readonly DiscoverListing[];
  onClose: () => void;
  onSelectListing: (listing: DiscoverListing) => void;
  onConfirmListingRequest: (
    listing: DiscoverListing,
    neededDate: string,
    note: string | null,
  ) => void;
  onConfirmCategoryRequest: (input: {
    category: LinkCategory;
    resourceType: string;
    neededDate: string;
    note: string | null;
  }) => void;
  onViewAccepted: () => void;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();
  const dragControls = useDragControls();
  const [slotMode, setSlotMode] = useState<"now" | "later">("now");
  const [neededDate, setNeededDate] = useState(todayIsoDate());
  const [slotPeriod, setSlotPeriod] = useState<"am" | "pm" | null>(null);
  const [note, setNote] = useState("");
  const lastTargetKeyRef = useRef<string>("");

  useEffect(() => {
    if (!target) return;
    const key =
      target.kind === "listing"
        ? `l-${target.listing.id}`
        : `c-${target.entry.type}-${target.initialDate ?? ""}`;
    if (key === lastTargetKeyRef.current) return;
    lastTargetKeyRef.current = key;

    if (target.kind === "category" && target.initialDate && target.initialDate !== todayIsoDate()) {
      setSlotMode("later");
      setNeededDate(target.initialDate);
      setSlotPeriod(target.initialDate === addDaysIsoDate(1) ? "am" : null);
    } else if (target.kind === "listing") {
      const today = todayIsoDate();
      const start = target.listing.available_from > today ? target.listing.available_from : today;
      setSlotMode(start === today ? "now" : "later");
      setNeededDate(start);
      setSlotPeriod(start === addDaysIsoDate(1) ? "am" : null);
    } else {
      setSlotMode("now");
      setNeededDate(todayIsoDate());
      setSlotPeriod(null);
    }
    setNote("");
  }, [target]);

  useEffect(() => {
    if (!target || typeof document === "undefined") return;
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
  }, [target, onClose]);

  const composeFinalNote = (extraPrefix?: string | null): string | null => {
    const slotTag =
      slotMode === "later" && slotPeriod === "am"
        ? "Morning slot"
        : slotMode === "later" && slotPeriod === "pm"
          ? "Afternoon / Evening slot"
          : null;
    const combined = [extraPrefix || null, slotTag, note.trim() || null]
      .filter(Boolean)
      .join(" · ");
    return combined || null;
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 105 || info.velocity.y > 460) {
      vibrateLight(6);
      onClose();
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {target && (
        <motion.div
          key="uber-detail-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="mm-link-sheet fixed inset-0 z-[95] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <motion.div
            key="uber-detail-sheet"
            role="dialog"
            aria-modal="true"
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
            className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white text-neutral-950 shadow-[0_-18px_44px_rgba(0,0,0,0.22)] dark:bg-[#111513] dark:text-white sm:rounded-[28px]"
          >
            {/* Velocity drag handle bar */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="flex shrink-0 cursor-grab touch-none items-center justify-between px-5 pt-3 pb-2 active:cursor-grabbing"
            >
              <span className="w-8" />
              <span className="h-1.5 w-11 rounded-full bg-neutral-300/90 dark:bg-neutral-600" />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="grid size-8 place-items-center rounded-full bg-[#F1F5F2] text-neutral-700 transition-transform active:scale-[0.94] dark:bg-[#1B221E] dark:text-neutral-300"
              >
                <X className="size-4" />
              </button>
            </div>

            {target.kind === "listing" ? (
              <ListingDetailSheetBody
                listing={target.listing}
                slotMode={slotMode}
                neededDate={neededDate}
                slotPeriod={slotPeriod}
                note={note}
                onSlotModeChange={(mode) => {
                  vibrateLight(6);
                  setSlotMode(mode);
                  if (mode === "now") {
                    setNeededDate(todayIsoDate());
                    setSlotPeriod(null);
                  } else if (neededDate <= todayIsoDate()) {
                    setNeededDate(addDaysIsoDate(1));
                    setSlotPeriod("am");
                  }
                }}
                onSelectDateAndPeriod={(d, p) => {
                  setNeededDate(d);
                  setSlotPeriod(p);
                }}
                onNoteChange={setNote}
                onConfirm={(estSummary) => {
                  vibrateLight(6);
                  onConfirmListingRequest(target.listing, neededDate, composeFinalNote(estSummary));
                }}
                onViewAccepted={onViewAccepted}
                lang={lang}
                reducedMotion={reducedMotion}
              />
            ) : (
              <CategoryDetailSheetBody
                entry={target.entry}
                matchingListings={matchingListings}
                slotMode={slotMode}
                neededDate={neededDate}
                slotPeriod={slotPeriod}
                note={note}
                onSelectListing={onSelectListing}
                onSlotModeChange={(mode) => {
                  vibrateLight(6);
                  setSlotMode(mode);
                  if (mode === "now") {
                    setNeededDate(todayIsoDate());
                    setSlotPeriod(null);
                  } else if (neededDate <= todayIsoDate()) {
                    setNeededDate(addDaysIsoDate(1));
                    setSlotPeriod("am");
                  }
                }}
                onSelectDateAndPeriod={(d, p) => {
                  setNeededDate(d);
                  setSlotPeriod(p);
                }}
                onNoteChange={setNote}
                onConfirm={(durationPrefix) => {
                  vibrateLight(6);
                  onConfirmCategoryRequest({
                    category: target.entry.category,
                    resourceType: target.entry.type,
                    neededDate,
                    note: composeFinalNote(durationPrefix),
                  });
                }}
                lang={lang}
                reducedMotion={reducedMotion}
              />
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

const SNAPPY_SPRING = { type: "spring" as const, stiffness: 520, damping: 38, mass: 0.8 };

function quickTaskChipsFor(resourceType: string): readonly string[] {
  switch (resourceType) {
    case "tractor":
      return ["Ploughing", "Haulage", "With Driver", "Diesel Extra"];
    case "rotavator":
      return ["Seedbed Prep", "6ft Blade", "With Tractor", "Diesel Extra"];
    case "sprayer":
      return ["Foliar Spray", "Power Pump", "With Pipe", "Orchard Boom"];
    case "harvester":
      return ["Combine Cut", "Multi-Crop", "Full Field", "With Operator"];
    case "transport":
    case "mandi_ride":
      return ["APMC Haulage", "Crate Load", "Morning Trip", "Round Trip"];
    case "labour":
      return ["Harvest", "Weeding", "Sowing", "Loading"];
    case "seed_drill":
      return ["Onion Sowing", "Wheat Drill", "With Tractor", "Row Spacing"];
    case "plough":
      return ["Deep Plough", "3-Bottom", "With Driver", "Dry Soil"];
    case "water_pump":
      return ["Drip Feed", "With Pipe", "Diesel Pump", "Half Day"];
    default:
      return ["With Operator", "Full Day", "Morning Slot", "Flexible"];
  }
}

function toggleTaskChipInNote(current: string, chip: string): string {
  const parts = current
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const existsIdx = parts.findIndex((p) => p.toLowerCase() === chip.toLowerCase());
  if (existsIdx >= 0) {
    parts.splice(existsIdx, 1);
  } else {
    parts.push(chip);
  }
  return parts.join(", ");
}

function hasTaskChipInNote(current: string, chip: string): boolean {
  return current
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .includes(chip.toLowerCase());
}

function formatSlotCtaSuffix(
  slotMode: "now" | "later",
  neededDate: string,
  slotPeriod: "am" | "pm" | null,
  lang: Lang,
): string {
  if (slotMode === "now") {
    return lang === "mr" ? "आज" : lang === "hi" ? "आज" : "Today";
  }
  const tomorrow = addDaysIsoDate(1);
  const in2Days = addDaysIsoDate(2);
  if (neededDate === tomorrow && slotPeriod === "am") {
    return lang === "mr" ? "उद्या सकाळ" : lang === "hi" ? "कल सुबह" : "Tomorrow AM";
  }
  if (neededDate === tomorrow && slotPeriod === "pm") {
    return lang === "mr" ? "उद्या दुपार" : lang === "hi" ? "कल शाम" : "Tomorrow PM";
  }
  if (neededDate === in2Days && slotPeriod === null) {
    return lang === "mr" ? "२ दिवसांत" : lang === "hi" ? "2 दिन बाद" : "In 2 Days";
  }
  return formatShortDate(neededDate);
}

const CATEGORY_DURATION_OPTIONS = ["1h", "2h", "4h", "Full day"] as const;

function SlotModeSlidingPill({
  slotMode,
  onChange,
  layoutId,
  lang,
  reducedMotion,
}: {
  slotMode: "now" | "later";
  onChange: (mode: "now" | "later") => void;
  layoutId: string;
  lang: Lang;
  reducedMotion: boolean;
}) {
  return (
    <div className="relative grid grid-cols-2 rounded-full bg-emerald-950/[0.06] p-1 dark:bg-white/[0.07]">
      {(["now", "later"] as const).map((mode) => {
        const active = slotMode === mode;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => onChange(mode)}
            className={`relative z-10 flex h-9 items-center justify-center rounded-full font-sans text-[12.5px] font-semibold transition-colors ${
              active ? "text-white dark:text-neutral-950" : "text-neutral-600 dark:text-neutral-300"
            }`}
          >
            {active && (
              <motion.span
                {...(!reducedMotion ? { layoutId } : {})}
                transition={SNAPPY_SPRING}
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
  );
}

const ESTIMATOR_COUNTS = [1, 2, 4, 8] as const;

function ListingDetailSheetBody({
  listing,
  slotMode,
  neededDate,
  slotPeriod,
  note,
  onSlotModeChange,
  onSelectDateAndPeriod,
  onNoteChange,
  onConfirm,
  onViewAccepted,
  lang,
  reducedMotion,
}: {
  listing: DiscoverListing;
  slotMode: "now" | "later";
  neededDate: string;
  slotPeriod: "am" | "pm" | null;
  note: string;
  onSlotModeChange: (mode: "now" | "later") => void;
  onSelectDateAndPeriod: (date: string, period: "am" | "pm" | null) => void;
  onNoteChange: (val: string) => void;
  onConfirm: (estSummary?: string | null) => void;
  onViewAccepted: () => void;
  lang: Lang;
  reducedMotion: boolean;
}) {
  const [estQty, setEstQty] = useState<number>(2);
  const displayName = capitalizeEquipmentTitle(listing.name);
  const rateText = formatUberPrice(listing.pricing_model, listing.price, lang);
  const parsedDesc = unpackSmartText(listing.description);
  const areaLabel = listing.service_area || listing.district || null;
  const availLabel = formatListingAvailability(listing.available_from, listing.available_to, lang);
  const taskChips = useMemo(() => quickTaskChipsFor(listing.resource_type), [listing.resource_type]);
  const slotSuffix = formatSlotCtaSuffix(slotMode, neededDate, slotPeriod, lang);
  const isPending = listing.existingRequestStatus === "requested";
  const isAccepted =
    listing.existingRequestStatus === "accepted" ||
    listing.existingRequestStatus === "scheduled" ||
    listing.existingRequestStatus === "in_progress";

  const canEstimate =
    listing.price != null &&
    listing.price > 0 &&
    (listing.pricing_model === "per_hour" ||
      listing.pricing_model === "per_acre" ||
      listing.pricing_model === "per_day");

  const unitWord =
    listing.pricing_model === "per_hour"
      ? estQty === 1
        ? "hr"
        : "hrs"
      : listing.pricing_model === "per_acre"
        ? estQty === 1
          ? "acre"
          : "acres"
        : estQty === 1
          ? "day"
          : "days";

  const estimatedTotal = canEstimate && listing.price ? listing.price * estQty : null;

  const shareHref = buildStructuredWhatsappHref({
    equipmentName: displayName,
    specs: parsedDesc.specs,
    dateSlot: `${formatShortDate(neededDate)}${slotPeriod === "am" ? " (Morning)" : slotPeriod === "pm" ? " (Evening)" : ""}`,
    taluka: areaLabel,
    rate: rateText,
    mode: "share_listing",
  });

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5">
        {/* Shared-Element Hero Visual */}
        <motion.div
          {...(!reducedMotion ? { layoutId: `listing-hero-${listing.id}` } : {})}
          className="relative flex h-[172px] w-full items-center justify-center overflow-hidden rounded-[22px] bg-[#EAF1EC] dark:bg-[#18211C]"
        >
          {listing.photoUrls[0] ? (
            <img src={listing.photoUrls[0]} alt={displayName} className="size-full object-cover" />
          ) : (
            <EquipmentStudioImage
              resourceType={listing.resource_type}
              customLabel={parsedDesc.title ?? listing.name}
              lang={lang}
              variant="hero"
            />
          )}

          <a
            href={shareHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share on WhatsApp"
            className="absolute right-3 bottom-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-white/95 px-3 font-sans text-[11.5px] font-semibold text-emerald-900 shadow-2xs transition-transform active:scale-[0.96] dark:bg-[#0D1612]/90 dark:text-emerald-200"
          >
            <Share2 className="size-3.5" />
            <span>Share</span>
          </a>
        </motion.div>

        {/* Title + Real Rate */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[20px] font-bold leading-snug text-neutral-950 dark:text-white">
              {displayName}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-sans text-[13px] text-neutral-600 dark:text-neutral-400">
              <span>{parsedDesc.title ?? typeLabel(listing.resource_type, lang)}</span>
              {listing.providerVerified && (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="size-3.5" />
                  <span>{listing.providerName || "Verified owner"}</span>
                </span>
              )}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-display text-[19px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {rateText}
            </p>
          </div>
        </div>

        {/* Live Spray-Window Context (MarketMitra exclusive for Sprayers) */}
        <MitraLinkSprayBanner resourceType={listing.resource_type} lang={lang} />

        {/* Spec & Context Chips */}
        <div className="flex flex-wrap gap-2">
          {areaLabel && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F2] px-3 py-1.5 font-sans text-[12px] font-medium text-neutral-700 dark:bg-[#18201C] dark:text-neutral-300">
              <MapPin className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{areaLabel}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F2] px-3 py-1.5 font-sans text-[12px] font-medium tabular-nums text-neutral-700 dark:bg-[#18201C] dark:text-neutral-300">
            <CalendarDays className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{availLabel}</span>
          </span>
          {listing.condition && (
            <span className="inline-flex items-center rounded-full bg-[#F1F5F2] px-3 py-1.5 font-sans text-[12px] font-medium text-neutral-700 dark:bg-[#18201C] dark:text-neutral-300">
              {listing.condition}
            </span>
          )}
          {parsedDesc.specs.map((spec) => (
            <span
              key={spec}
              className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1.5 font-sans text-[12px] font-semibold text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              {spec}
            </span>
          ))}
        </div>

        {parsedDesc.visibleText && (
          <p className="font-sans text-[13.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
            {parsedDesc.visibleText}
          </p>
        )}

        {/* Live Total Cost Estimator (for fixed per_hour / per_acre / per_day rates) */}
        {!isPending && !isAccepted && canEstimate && estimatedTotal != null && (
          <div className="flex items-center justify-between gap-3 rounded-[18px] border border-emerald-600/15 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-400/15 dark:bg-emerald-500/[0.08]">
            <div className="flex items-center gap-1.5">
              {ESTIMATOR_COUNTS.map((cnt) => {
                const active = estQty === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => {
                      vibrateLight(6);
                      setEstQty(cnt);
                    }}
                    className={`h-8 min-w-8 rounded-full px-2 font-sans text-[12px] font-bold tabular-nums transition-all active:scale-[0.95] ${
                      active
                        ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                        : "bg-white text-neutral-700 dark:bg-[#1A241F] dark:text-neutral-300"
                    }`}
                  >
                    {cnt}
                  </button>
                );
              })}
              <span className="ml-1 font-sans text-[11.5px] font-medium text-neutral-600 dark:text-neutral-400">
                {unitWord}
              </span>
            </div>

            <div className="shrink-0 text-right">
              <p className="font-sans text-[10.5px] font-medium text-neutral-500 dark:text-neutral-400">
                Est. total
              </p>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={estimatedTotal}
                  initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className="font-display text-[15px] font-bold tabular-nums text-emerald-800 dark:text-emerald-300"
                >
                  {inr(estimatedTotal)}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>
        )}

        {/* Slot Picker: Now vs Later + Tailored 1-Tap Task Chips */}
        {!isPending && !isAccepted && (
          <div className="space-y-3 rounded-[20px] bg-[#F4F7F5] p-3.5 dark:bg-[#161D19]">
            <SlotModeSlidingPill
              slotMode={slotMode}
              onChange={onSlotModeChange}
              layoutId="listing-slot-pill"
              lang={lang}
              reducedMotion={reducedMotion}
            />

            <AnimatePresence initial={false}>
              {slotMode === "later" && (
                <motion.div
                  key="listing-later-presets"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden"
                >
                  <div className="pt-0.5">
                    <ScheduleLaterPresets
                      neededDate={neededDate}
                      slotPeriod={slotPeriod}
                      maxDate={listing.available_to || undefined}
                      onSelectDateAndPeriod={onSelectDateAndPeriod}
                      lang={lang}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-wrap gap-1.5">
              {taskChips.map((chip) => {
                const selected = hasTaskChipInNote(note, chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      vibrateLight(6);
                      onNoteChange(toggleTaskChipInNote(note, chip));
                    }}
                    className={`h-7 rounded-full px-2.5 font-sans text-[11.5px] font-semibold transition-all active:scale-[0.96] ${
                      selected
                        ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                        : "bg-white text-neutral-700 hover:bg-emerald-50 dark:bg-[#1E2622] dark:text-neutral-300"
                    }`}
                  >
                    {selected ? `✓ ${chip}` : `+ ${chip}`}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={note}
              maxLength={240}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder={
                lang === "mr"
                  ? "टीप: एकर किंवा वेळेचा तपशील (ऐच्छिक)"
                  : lang === "hi"
                    ? "नोट: एकड़ या समय का विवरण (वैकल्पिक)"
                    : "Optional note (acres, village, morning/evening…)"
              }
              className="h-11 w-full rounded-xl bg-white px-3.5 font-sans text-[13.5px] text-neutral-950 outline-none placeholder:text-neutral-400 focus:ring-2 focus:ring-emerald-600/35 dark:bg-[#1E2622] dark:text-white dark:placeholder:text-neutral-500"
            />
          </div>
        )}
      </div>

      {/* Fixed Footer CTA */}
      <div className="shrink-0 border-t border-black/[0.06] bg-white px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:border-white/[0.07] dark:bg-[#111513]">
        {isPending ? (
          <div className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F1F5F2] font-sans text-[13.5px] font-semibold text-neutral-600 dark:bg-[#1B221E] dark:text-neutral-300">
            <Clock3 className="size-4" />
            <span>Requested · Pending owner reply</span>
          </div>
        ) : isAccepted ? (
          <button
            type="button"
            onClick={onViewAccepted}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 font-sans text-[14px] font-bold text-white transition-transform active:scale-[0.97]"
          >
            <CheckCircle2 className="size-4" />
            <span>Accepted · View contact in Activity</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!neededDate}
            onClick={() =>
              onConfirm(
                canEstimate && estimatedTotal != null
                  ? `Est. ${estQty} ${unitWord} (${inr(estimatedTotal)})`
                  : null,
              )
            }
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 font-sans text-[14.5px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(5,150,105,0.65)] transition-transform hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-50 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
          >
            <span>
              {lang === "mr"
                ? `विनंती निश्चित करा · ${slotSuffix}`
                : lang === "hi"
                  ? `अनुरोध कन्फ़र्म करें · ${slotSuffix}`
                  : `Confirm Request · ${slotSuffix}`}
            </span>
          </button>
        )}
      </div>
    </>
  );
}

function CategoryDetailSheetBody({
  entry,
  matchingListings,
  slotMode,
  neededDate,
  slotPeriod,
  note,
  onSelectListing,
  onSlotModeChange,
  onSelectDateAndPeriod,
  onNoteChange,
  onConfirm,
  lang,
  reducedMotion,
}: {
  entry: EquipmentAssetEntry;
  matchingListings: readonly DiscoverListing[];
  slotMode: "now" | "later";
  neededDate: string;
  slotPeriod: "am" | "pm" | null;
  note: string;
  onSelectListing: (listing: DiscoverListing) => void;
  onSlotModeChange: (mode: "now" | "later") => void;
  onSelectDateAndPeriod: (date: string, period: "am" | "pm" | null) => void;
  onNoteChange: (val: string) => void;
  onConfirm: (durationPrefix?: string | null) => void;
  lang: Lang;
  reducedMotion: boolean;
}) {
  const [selectedDuration, setSelectedDuration] = useState<string | null>(null);
  const taskChips = useMemo(() => quickTaskChipsFor(entry.type), [entry.type]);
  const slotSuffix = formatSlotCtaSuffix(slotMode, neededDate, slotPeriod, lang);

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5">
        <div className="flex items-center gap-4">
          <motion.div
            {...(!reducedMotion ? { layoutId: `equipment-hero-${entry.type}` } : {})}
            className="flex size-20 shrink-0 items-center justify-center rounded-full bg-[#F1F5F2] dark:bg-[#161D19]"
          >
            <EquipmentStudioImage
              resourceType={entry.type}
              lang={lang}
              fallbackPhotoUrl={matchingListings[0]?.photoUrls[0] ?? null}
              variant="circle"
            />
          </motion.div>

          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[20px] font-bold text-neutral-950 dark:text-white">
              {entry.label[lang]}
            </h2>
            <p className="mt-0.5 font-sans text-[13px] leading-snug text-neutral-600 dark:text-neutral-400">
              {entry.specHint[lang]}
            </p>
          </div>
        </div>

        {/* Live Spray-Window Context (MarketMitra exclusive for Sprayers) */}
        <MitraLinkSprayBanner resourceType={entry.type} lang={lang} />

        {/* Real matching nearby listings if available in the user's taluka */}
        {matchingListings.length > 0 && (
          <div className="space-y-2">
            <p className="font-sans text-[11.5px] font-semibold uppercase tracking-[0.08em] text-emerald-700 dark:text-emerald-400">
              {lang === "mr"
                ? `तुमच्या तालुक्यात उपलब्ध (${matchingListings.length})`
                : lang === "hi"
                  ? `आपके तालुका में उपलब्ध (${matchingListings.length})`
                  : `Available nearby (${matchingListings.length})`}
            </p>
            <div className="space-y-2">
              {matchingListings.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    vibrateLight(6);
                    onSelectListing(item);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#F4F7F5] px-3.5 py-3 text-left transition-transform active:scale-[0.98] dark:bg-[#161D19]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-[14px] font-bold text-neutral-950 dark:text-white">
                      {capitalizeEquipmentTitle(item.name)}
                    </p>
                    <p className="mt-0.5 truncate font-sans text-[12px] text-neutral-500 dark:text-neutral-400">
                      {item.service_area || item.district || "Nearby"} ·{" "}
                      {formatListingAvailability(item.available_from, item.available_to, lang)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-display text-[13.5px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatUberPrice(item.pricing_model, item.price, lang)}
                    </span>
                    <ChevronRight className="size-4 text-neutral-400" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Request any owner in taluka */}
        <div className="space-y-3 rounded-[20px] bg-[#F4F7F5] p-3.5 dark:bg-[#161D19]">
          <p className="font-sans text-[12.5px] font-semibold text-neutral-700 dark:text-neutral-300">
            {lang === "mr"
              ? "जवळच्या मालकांना थेट विनंती पाठवा"
              : lang === "hi"
                ? "आसपास के मालिकों को सीधा अनुरोध भेजें"
                : "Request across nearby owners"}
          </p>

          <SlotModeSlidingPill
            slotMode={slotMode}
            onChange={onSlotModeChange}
            layoutId="category-slot-pill"
            lang={lang}
            reducedMotion={reducedMotion}
          />

          <AnimatePresence initial={false}>
            {slotMode === "later" && (
              <motion.div
                key="category-later-presets"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden"
              >
                <div className="pt-0.5">
                  <ScheduleLaterPresets
                    neededDate={neededDate}
                    slotPeriod={slotPeriod}
                    onSelectDateAndPeriod={onSelectDateAndPeriod}
                    lang={lang}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Duration Selector */}
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 font-sans text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              {lang === "mr" ? "कालावधी:" : lang === "hi" ? "अवधि:" : "Duration:"}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_DURATION_OPTIONS.map((dur) => {
                const active = selectedDuration === dur;
                return (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => {
                      vibrateLight(6);
                      setSelectedDuration((prev) => (prev === dur ? null : dur));
                    }}
                    className={`h-7 rounded-full px-2.5 font-sans text-[11.5px] font-semibold transition-all active:scale-[0.96] ${
                      active
                        ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                        : "bg-white text-neutral-700 hover:bg-emerald-50 dark:bg-[#1E2622] dark:text-neutral-300"
                    }`}
                  >
                    {dur}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1-Tap Quick Task Chips */}
          <div className="flex flex-wrap gap-1.5">
            {taskChips.map((chip) => {
              const selected = hasTaskChipInNote(note, chip);
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    vibrateLight(6);
                    onNoteChange(toggleTaskChipInNote(note, chip));
                  }}
                  className={`h-7 rounded-full px-2.5 font-sans text-[11.5px] font-semibold transition-all active:scale-[0.96] ${
                    selected
                      ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                      : "bg-white text-neutral-700 hover:bg-emerald-50 dark:bg-[#1E2622] dark:text-neutral-300"
                  }`}
                >
                  {selected ? `✓ ${chip}` : `+ ${chip}`}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={note}
            maxLength={240}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder={
              lang === "mr"
                ? "एकर, काम किंवा वेळेचा तपशील (ऐच्छिक)"
                : lang === "hi"
                  ? "एकड़, काम या समय का विवरण (वैकल्पिक)"
                  : "Acres, task or preferred time (optional)"
            }
            className="h-11 w-full rounded-xl bg-white px-3.5 font-sans text-[13.5px] text-neutral-950 outline-none placeholder:text-neutral-400 focus:ring-2 focus:ring-emerald-600/35 dark:bg-[#1E2622] dark:text-white dark:placeholder:text-neutral-500"
          />
        </div>
      </div>

      <div className="shrink-0 border-t border-black/[0.06] bg-white px-5 py-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:border-white/[0.07] dark:bg-[#111513]">
        <button
          type="button"
          disabled={!neededDate}
          onClick={() => onConfirm(selectedDuration ? `Duration: ${selectedDuration}` : null)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 font-sans text-[14.5px] font-bold text-white shadow-[0_8px_20px_-10px_rgba(5,150,105,0.65)] transition-transform hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-50 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
        >
          <span>
            {lang === "mr"
              ? `विनंती निश्चित करा · ${slotSuffix}`
              : lang === "hi"
                ? `अनुरोध कन्फ़र्म करें · ${slotSuffix}`
                : `Confirm Request · ${slotSuffix}`}
          </span>
        </button>
      </div>
    </>
  );
}

/* =========================================================================
   7. "ALL EQUIPMENT" SHEET (Includes Dynamic "Custom & Recent" Section)
   ========================================================================= */

export function UberAllEquipmentSheet({
  open,
  discoverListings,
  onClose,
  onSelectEquipment,
  onSelectListing,
  lang,
}: {
  open: boolean;
  discoverListings: readonly DiscoverListing[];
  onClose: () => void;
  onSelectEquipment: (entry: EquipmentAssetEntry) => void;
  onSelectListing?: (listing: DiscoverListing) => void;
  lang: Lang;
}) {
  const reducedMotion = useReducedMotion();
  const dragControls = useDragControls();
  const realTags = useMemo(
    () => computeRealCategoryTags(discoverListings, lang),
    [discoverListings, lang],
  );

  const customListings = useMemo(() => {
    return discoverListings.filter((item) => {
      if (item.resource_type === "other_machine" || item.resource_type === "other_resource") {
        return true;
      }
      const parsed = unpackSmartText(item.description);
      return Boolean(parsed.title);
    });
  }, [discoverListings]);

  const machines = useMemo(
    () => EQUIPMENT_ASSET_MANIFEST.filter((e) => e.category === "machine"),
    [],
  );
  const resources = useMemo(
    () => EQUIPMENT_ASSET_MANIFEST.filter((e) => e.category === "resource"),
    [],
  );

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

  const renderGroup = (title: string, items: readonly EquipmentAssetEntry[]) => (
    <div className="space-y-3">
      <p className="font-sans text-[11.5px] font-bold uppercase tracking-[0.09em] text-emerald-700 dark:text-emerald-400">
        {title}
      </p>
      <div className="grid grid-cols-4 gap-x-3 gap-y-4">
        {items.map((entry) => {
          const tag = realTags.get(entry.type);
          return (
            <button
              key={entry.type}
              type="button"
              onClick={() => {
                vibrateLight(6);
                onSelectEquipment(entry);
              }}
              className="group flex flex-col items-center text-center transition-transform active:scale-[0.96]"
            >
              <div className="relative flex aspect-square w-full items-center justify-center overflow-visible rounded-full bg-[#F1F5F2] dark:bg-[#161D19]">
                {tag && (
                  <span className="pointer-events-none absolute -top-1 -left-1 z-10 max-w-[96%] truncate rounded-full bg-emerald-600 px-1.5 py-0.5 font-sans text-[9.5px] font-bold leading-none text-white dark:bg-emerald-500 dark:text-neutral-950">
                    {tag.text}
                  </span>
                )}
                <EquipmentStudioImage
                  resourceType={entry.type}
                  lang={lang}
                  fallbackPhotoUrl={tag?.fallbackPhotoUrl ?? null}
                  variant="circle"
                />
              </div>
              <span className="mt-1.5 line-clamp-2 w-full font-sans text-[11.5px] font-medium leading-snug text-neutral-800 dark:text-neutral-200">
                {entry.label[lang]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="uber-see-all-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="mm-link-sheet fixed inset-0 z-[94] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <motion.div
            key="uber-see-all-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="All Equipment"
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
            className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white text-neutral-950 shadow-[0_-18px_44px_rgba(0,0,0,0.22)] dark:bg-[#111513] dark:text-white sm:rounded-[28px]"
          >
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="shrink-0 cursor-grab touch-none px-5 pt-3 pb-3 active:cursor-grabbing"
            >
              <div className="mx-auto mb-2.5 h-1.5 w-11 rounded-full bg-neutral-300/90 dark:bg-neutral-600 sm:hidden" />
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[18px] font-bold">
                  {lang === "mr"
                    ? "सर्व यंत्रे व साधने"
                    : lang === "hi"
                      ? "सभी मशीनें व संसाधन"
                      : "All Equipment"}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="grid size-8 place-items-center rounded-full bg-[#F1F5F2] text-neutral-700 transition-transform active:scale-[0.94] dark:bg-[#1B221E] dark:text-neutral-300"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))]">
              {/* Dynamic Custom & Recent Section (strictly real DB custom listings) */}
              {customListings.length > 0 && onSelectListing && (
                <div className="space-y-2.5">
                  <p className="font-sans text-[11.5px] font-bold uppercase tracking-[0.09em] text-emerald-700 dark:text-emerald-400">
                    {lang === "mr"
                      ? "विशेष व अलीकडील"
                      : lang === "hi"
                        ? "कस्टम व हालिया"
                        : "Custom & Recent"}
                  </p>
                  <div className="space-y-2">
                    {customListings.slice(0, 5).map((item) => {
                      const parsed = unpackSmartText(item.description);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            vibrateLight(6);
                            onSelectListing(item);
                          }}
                          className="flex w-full items-center gap-3 rounded-2xl bg-[#F4F7F5] p-3 text-left transition-transform active:scale-[0.98] dark:bg-[#161D19]"
                        >
                          <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#EAF1EC] dark:bg-[#1E2923]">
                            <EquipmentStudioImage
                              resourceType={item.resource_type}
                              customLabel={parsed.title ?? item.name}
                              fallbackPhotoUrl={item.photoUrls[0] ?? null}
                              lang={lang}
                              variant="circle"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-display text-[14px] font-bold text-neutral-950 dark:text-white">
                              {capitalizeEquipmentTitle(item.name)}
                            </p>
                            <p className="mt-0.5 truncate font-sans text-[12px] text-neutral-500 dark:text-neutral-400">
                              {parsed.title ?? typeLabel(item.resource_type, lang)}
                              {item.service_area ? ` · ${item.service_area}` : ""}
                            </p>
                          </div>
                          <span className="shrink-0 font-display text-[13px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatUberPrice(item.pricing_model, item.price, lang)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {renderGroup(
                lang === "mr" ? "शेती यंत्रे" : lang === "hi" ? "कृषि मशीनें" : "Machines",
                machines,
              )}
              {renderGroup(
                lang === "mr"
                  ? "वाहतूक आणि साधने"
                  : lang === "hi"
                    ? "परिवहन व संसाधन"
                    : "Transport & Resources",
                resources,
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
