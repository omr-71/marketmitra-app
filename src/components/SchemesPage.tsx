import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Droplets,
  IndianRupee,
  Leaf,
  MapPin,
  PawPrint,
  Phone,
  Search,
  Shield,
  Store,
  Sun,
  Tractor,
  Warehouse,
  X,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { track } from "@/lib/analytics";
import type { Lang } from "@/lib/crops";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { useSession } from "@/lib/session";
import {
  ALL_SEED_SCHEMES,
  INDIA_STATES_UTS,
  SCHEME_CATEGORIES,
  extractSchemeShortMetric,
  formatCompactCardTitle,
  formatCompactSyncLabel,
  getStateNameByCode,
  isHelplineEntry,
  isRecentlyAddedScheme,
  isStubStateScheme,
  resolveStateCode,
  type FarmerScheme,
  type SchemeCategoryId,
} from "@/lib/schemes";
import {
  publishedSchemesQueryOptions,
  useSavedSchemes,
  useUnreadSchemeUpdates,
} from "@/lib/schemes-client";

type ScopeMode = "all" | "central" | "state";
type CategoryFilter = "all" | "saved" | SchemeCategoryId;

const PAGE_SIZE = 14;

function CategoryIcon({ id, className }: { id: SchemeCategoryId; className?: string }) {
  const cls = className ?? "size-4";
  switch (id) {
    case "cash":
      return <IndianRupee className={cls} />;
    case "insurance":
      return <Shield className={cls} />;
    case "loans":
      return <Banknote className={cls} />;
    case "irrigation":
      return <Droplets className={cls} />;
    case "machinery":
      return <Tractor className={cls} />;
    case "solar":
      return <Sun className={cls} />;
    case "organic":
      return <Leaf className={cls} />;
    case "livestock":
      return <PawPrint className={cls} />;
    case "storage":
      return <Warehouse className={cls} />;
    case "market":
      return <Store className={cls} />;
  }
}

function getCategoryIconTint(id: SchemeCategoryId): string {
  switch (id) {
    case "cash":
      return "bg-[#15803D]/10 text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]";
    case "insurance":
      return "bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300";
    case "loans":
      return "bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300";
    case "solar":
      return "bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300";
    case "irrigation":
      return "bg-cyan-500/10 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300";
    case "machinery":
      return "bg-orange-500/10 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300";
    case "organic":
      return "bg-lime-600/10 text-lime-700 dark:bg-lime-400/15 dark:text-lime-300";
    case "livestock":
      return "bg-rose-500/10 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300";
    case "storage":
      return "bg-violet-500/10 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300";
    case "market":
      return "bg-teal-500/10 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300";
  }
}

const UI_COPY: Record<
  Lang,
  {
    title: string;
    liveMeta: (count: number, syncLabel: string) => string;
    searchPlaceholder: string;
    allScope: string;
    centralScope: string;
    changeStateLabel: string;
    selectStateTitle: string;
    searchStatePlaceholder: string;
    statesHeading: string;
    utsHeading: string;
    allCat: string;
    savedCat: string;
    centralMeta: string;
    newWord: string;
    seasonalWord: string;
    saveAria: string;
    unsaveAria: string;
    loadMore: (remaining: number) => string;
    moreStatePortals: (count: number) => string;
    noMatchesTitle: string;
    noMatchesBody: string;
    noSavedTitle: string;
    noSavedBody: string;
    resetFilters: string;
    helplinePrompt: string;
    helplineCta: string;
  }
> = {
  en: {
    title: "Schemes",
    liveMeta: (count, sync) => `${count} live · ${sync}`,
    searchPlaceholder: "Search scheme, crop, subsidy...",
    allScope: "All",
    centralScope: "Central",
    changeStateLabel: "Change state",
    selectStateTitle: "Choose State or UT",
    searchStatePlaceholder: "Search state or UT...",
    statesHeading: "States (28)",
    utsHeading: "Union Territories (8)",
    allCat: "All",
    savedCat: "Saved",
    centralMeta: "Central",
    newWord: "New",
    seasonalWord: "Seasonal",
    saveAria: "Save scheme",
    unsaveAria: "Remove from saved",
    loadMore: (rem) => `Show ${rem} more`,
    moreStatePortals: (count) => `More state portals (${count})`,
    noMatchesTitle: "No matching schemes",
    noMatchesBody: "Try another keyword or switch to All to see Central schemes too.",
    noSavedTitle: "No saved schemes yet",
    noSavedBody: "Tap the bookmark icon on any scheme to keep it ready for CSC or bank visits.",
    resetFilters: "Reset filters",
    helplinePrompt: "Kisan Helpline",
    helplineCta: "Call 1800-180-1551",
  },
  mr: {
    title: "सरकारी योजना",
    liveMeta: (count, sync) => `${count} योजना · ${sync}`,
    searchPlaceholder: "योजना, पीक किंवा अनुदान शोधा...",
    allScope: "सर्व",
    centralScope: "केंद्र",
    changeStateLabel: "राज्य बदला",
    selectStateTitle: "राज्य किंवा केंद्रशासित प्रदेश निवडा",
    searchStatePlaceholder: "राज्य शोधा...",
    statesHeading: "राज्ये (28)",
    utsHeading: "केंद्रशासित प्रदेश (8)",
    allCat: "सर्व",
    savedCat: "जतन",
    centralMeta: "केंद्र",
    newWord: "नवीन",
    seasonalWord: "हंगामी",
    saveAria: "योजना जतन करा",
    unsaveAria: "जतन मधून काढा",
    loadMore: (rem) => `आणखी ${rem} पहा`,
    moreStatePortals: (count) => `इतर राज्य पोर्टल्स (${count})`,
    noMatchesTitle: "कोणतीही योजना सापडली नाही",
    noMatchesBody: "दुसरा शब्द शोधा किंवा 'सर्व' निवडून केंद्राच्या योजना पहा.",
    noSavedTitle: "जतन केलेल्या योजना नाहीत",
    noSavedBody: "CSC किंवा बँकेसाठी कोणत्याही योजनेवर बुकमार्क चिन्ह दाबून ठेवा.",
    resetFilters: "फिल्टर काढा",
    helplinePrompt: "किसान हेल्पलाइन",
    helplineCta: "कॉल 1800-180-1551",
  },
  hi: {
    title: "सरकारी योजनाएँ",
    liveMeta: (count, sync) => `${count} लाइव · ${sync}`,
    searchPlaceholder: "योजना, फसल या सब्सिडी खोजें...",
    allScope: "सभी",
    centralScope: "केंद्र",
    changeStateLabel: "राज्य बदलें",
    selectStateTitle: "राज्य या केंद्रशासित प्रदेश चुनें",
    searchStatePlaceholder: "राज्य खोजें...",
    statesHeading: "राज्य (28)",
    utsHeading: "केंद्रशासित प्रदेश (8)",
    allCat: "सभी",
    savedCat: "सेव",
    centralMeta: "केंद्र",
    newWord: "नई",
    seasonalWord: "मौसमी",
    saveAria: "योजना सेव करें",
    unsaveAria: "सेव से हटाएँ",
    loadMore: (rem) => `${rem} और देखें`,
    moreStatePortals: (count) => `अन्य राज्य पोर्टल (${count})`,
    noMatchesTitle: "कोई योजना नहीं मिली",
    noMatchesBody: "कोई और शब्द खोजें या 'सभी' चुनकर केंद्र की योजनाएँ देखें।",
    noSavedTitle: "कोई सेव योजना नहीं है",
    noSavedBody: "CSC या बैंक जाने के लिए किसी भी योजना का बुकमार्क आइकन दबाएँ।",
    resetFilters: "फ़िल्टर हटाएँ",
    helplinePrompt: "किसान हेल्पलाइन",
    helplineCta: "कॉल 1800-180-1551",
  },
};

const CompactSchemeCard = memo(function CompactSchemeCard({
  scheme,
  lang,
  saved,
  highlighted,
  onToggleSave,
}: {
  scheme: FarmerScheme;
  lang: Lang;
  saved: boolean;
  highlighted?: boolean;
  onToggleSave: (slug: string) => void;
}) {
  const copy = UI_COPY[lang];
  const isNew = scheme.status === "new" || isRecentlyAddedScheme(scheme.publishedAt);
  const isSeasonal = !isNew && scheme.status === "seasonal";
  const displayTitle = formatCompactCardTitle(scheme, lang);
  const shortMetric = extractSchemeShortMetric(scheme, lang);
  const originLabel =
    scheme.level === "central" ? copy.centralMeta : getStateNameByCode(scheme.stateCode, lang);
  const plainLine = scheme.summary[lang] || scheme.benefitHeadline[lang];
  const emphasize = isNew || Boolean(highlighted);

  return (
    <div
      className={`group relative rounded-2xl border transition-transform duration-150 ease-out active:scale-[0.985] ${
        emphasize
          ? "border-[#15803D]/25 bg-[#15803D]/[0.025] dark:border-[#22C55E]/25 dark:bg-[#10261B]/45"
          : "border-border/75 bg-card dark:border-white/[0.08] dark:bg-[#141A17]"
      }`}
      style={{ WebkitTapHighlightColor: "transparent" }}
    >
      <Link
        to="/schemes/$schemeId"
        params={{ schemeId: scheme.slug }}
        onClick={() => track("scheme_viewed", { label: scheme.slug })}
        className="flex items-start gap-3 px-3.5 py-3 pr-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]/50 rounded-2xl"
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        {/* 36px tinted category icon */}
        <div
          className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl ${getCategoryIconTint(scheme.category)}`}
        >
          <CategoryIcon id={scheme.category} className="size-4" />
        </div>

        {/* Center content */}
        <div className="min-w-0 flex-1">
          {/* Top line: short title + crisp emerald metric badge */}
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-[15px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
              {displayTitle}
            </h3>
            <span className="shrink-0 whitespace-nowrap rounded-md bg-[#15803D]/10 px-2 py-0.5 text-[11.5px] font-bold tabular-nums text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]">
              {shortMetric}
            </span>
          </div>

          {/* Quiet meta line: Origin · Status */}
          <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
            <span className="truncate">{originLabel}</span>
            {isNew && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#34D399]">
                  <span className="size-1.5 rounded-full bg-[#15803D] dark:bg-[#34D399]" />
                  {copy.newWord}
                </span>
              </>
            )}
            {isSeasonal && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-300">{copy.seasonalWord}</span>
              </>
            )}
          </div>

          {/* One crisp summary line */}
          <p className="mt-1 line-clamp-1 text-[12.5px] leading-snug text-muted-foreground dark:text-[#9AA8A0]">
            {plainLine}
          </p>
        </div>
      </Link>

      {/* Right single-tap bookmark + subtle chevron */}
      <div className="pointer-events-none absolute right-2.5 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleSave(scheme.slug);
          }}
          aria-label={saved ? copy.unsaveAria : copy.saveAria}
          aria-pressed={saved}
          className={`pointer-events-auto flex size-8 items-center justify-center rounded-full transition-transform duration-150 active:scale-90 ${
            saved
              ? "bg-[#15803D]/12 text-[#15803D] dark:bg-emerald-500/18 dark:text-[#34D399]"
              : "text-muted-foreground/70 hover:bg-muted/70 dark:text-[#9AA8A0] dark:hover:bg-white/[0.06]"
          }`}
          style={{ WebkitTapHighlightColor: "transparent" }}
        >
          <Bookmark className={`size-4 ${saved ? "fill-current" : ""}`} />
        </button>
        <ChevronRight className="size-3.5 text-muted-foreground/45 dark:text-[#9AA8A0]/50" />
      </div>
    </div>
  );
});

export function SchemesPage() {
  const { lang } = useLang();
  const { profile } = useSession();
  const { location } = useLocationContext();
  const copy = UI_COPY[lang];

  const defaultStateCode = useMemo(() => {
    const raw = profile?.state || location?.state || "Maharashtra";
    const code = resolveStateCode(raw);
    return code === "IN" ? "MH" : code;
  }, [profile?.state, location?.state]);

  const schemesQuery = useQuery(publishedSchemesQueryOptions());
  const rawSchemes = schemesQuery.data?.schemes ?? [...ALL_SEED_SCHEMES];
  const lastSyncedAt = schemesQuery.data?.lastSyncedAt ?? null;

  // Exclude helpline-only entries from the scheme catalog (rendered as sleek 1-line call strip at bottom)
  const catalogSchemes = useMemo(() => rawSchemes.filter((s) => !isHelplineEntry(s)), [rawSchemes]);

  const { savedSlugs, isSaved, toggleSaved } = useSavedSchemes();
  const { hasUnread, markSeen } = useUnreadSchemeUpdates(catalogSchemes);

  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeMode>("all");
  const [selectedStateCode, setSelectedStateCode] = useState<string>(defaultStateCode);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showStubs, setShowStubs] = useState(false);
  const [stateDialogOpen, setStateDialogOpen] = useState(false);
  const [stateSearch, setStateSearch] = useState("");

  useEffect(() => {
    if (!hasUnread) return;
    const timer = window.setTimeout(() => markSeen(), 2500);
    return () => window.clearTimeout(timer);
  }, [hasUnread, markSeen]);

  const selectedStateName = getStateNameByCode(selectedStateCode, lang);

  // Single source of truth for filtered schemes + smart ranking (concrete & matching state first)
  const { primarySchemes, stubSchemes } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const savedLookup = new Set(savedSlugs);

    const matched = catalogSchemes.filter((scheme) => {
      if (category === "saved" && !savedLookup.has(scheme.slug)) return false;
      if (category !== "all" && category !== "saved" && scheme.category !== category) return false;

      if (scope === "central" && scheme.level !== "central") return false;
      if (
        scope === "state" &&
        !(scheme.level === "state" && scheme.stateCode === selectedStateCode)
      ) {
        return false;
      }

      if (needle) {
        const hay = [
          scheme.title.en,
          scheme.title.mr,
          scheme.title.hi,
          scheme.shortTitle.en,
          scheme.shortTitle.mr,
          scheme.shortTitle.hi,
          scheme.benefitHeadline.en,
          scheme.benefitHeadline.mr,
          scheme.benefitHeadline.hi,
          scheme.summary.en,
          scheme.summary.mr,
          scheme.summary.hi,
          getStateNameByCode(scheme.stateCode, "en"),
          getStateNameByCode(scheme.stateCode, lang),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const primary: FarmerScheme[] = [];
    const stubs: FarmerScheme[] = [];
    const showStubsInline = scope === "state" || Boolean(needle) || category === "saved";

    for (const s of matched) {
      const isOutOfStateStub =
        isStubStateScheme(s) && !showStubsInline && s.stateCode !== selectedStateCode;
      if (isOutOfStateStub) {
        stubs.push(s);
      } else {
        primary.push(s);
      }
    }

    const scoreScheme = (s: FarmerScheme) => {
      let score = 0;
      if (s.level === "state" && s.stateCode === selectedStateCode) score += 40;
      if (s.level === "central") score += 25;
      if (s.status === "new" || isRecentlyAddedScheme(s.publishedAt)) score += 18;
      if (
        s.slug === "pm-kisan" ||
        s.slug === "namo-shetkari-mahasanman" ||
        s.slug === "pmfby" ||
        s.slug === "kcc"
      ) {
        score += 30;
      }
      return score;
    };

    // Deterministic tie-breaker so bookmarking/unbookmarking NEVER reorders cards
    primary.sort((a, b) => {
      const diff = scoreScheme(b) - scoreScheme(a);
      if (diff !== 0) return diff;
      return a.slug.localeCompare(b.slug);
    });

    return { primarySchemes: primary, stubSchemes: stubs };
  }, [
    catalogSchemes,
    category,
    lang,
    query,
    scope,
    selectedStateCode,
    // Only re-filter when viewing Saved tab so bookmarking on other tabs keeps card order rock-solid
    category === "saved" ? savedSlugs : null,
  ]);

  const totalFilteredCount = primarySchemes.length + stubSchemes.length;
  const visiblePrimary = useMemo(
    () => primarySchemes.slice(0, visibleCount),
    [primarySchemes, visibleCount],
  );
  const remainingPrimary = Math.max(0, primarySchemes.length - visiblePrimary.length);

  const handleToggleSave = useCallback(
    (slug: string) => {
      toggleSaved(slug);
    },
    [toggleSaved],
  );

  const handleResetFilters = () => {
    setQuery("");
    setScope("all");
    setCategory("all");
    setVisibleCount(PAGE_SIZE);
  };

  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    return INDIA_STATES_UTS.filter((item) => {
      if (!q) return true;
      return (
        item.name.en.toLowerCase().includes(q) ||
        item.name.mr.toLowerCase().includes(q) ||
        item.name.hi.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.aliases?.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [stateSearch]);

  const statesList = filteredStates.filter((s) => !s.isUt);
  const utsList = filteredStates.filter((s) => Boolean(s.isUt));
  const compactSync = formatCompactSyncLabel(lastSyncedAt, lang);
  const hasActiveFilter = scope !== "all" || category !== "all" || query.trim().length > 0;

  return (
    <Screen className="bg-background dark:bg-[#0B0F0D]">
      <TopBar
        title={copy.title}
        back="/home"
        action={
          <span className="whitespace-nowrap text-[11.5px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
            {copy.liveMeta(catalogSchemes.length, compactSync)}
          </span>
        }
      />

      <div className="space-y-3 pb-6">
        {/* Compact Slim Control Block: Search + 3-Way Scope Toggle + Single-Row Category Strip */}
        <div className="space-y-2.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground dark:text-[#9AA8A0]" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder={copy.searchPlaceholder}
              className="h-10 w-full rounded-xl border border-border/80 bg-card pl-10 pr-9 text-[13.5px] text-foreground placeholder:text-muted-foreground/75 focus:border-[#15803D] focus:outline-none dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0] dark:focus:border-[#34D399]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted dark:text-[#9AA8A0]"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* 3-Way Scope Toggle + Unclipped State Picker Pill (fits cleanly on 320px–360px!) */}
          <div className="flex w-full items-center gap-1.5">
            <div
              role="tablist"
              aria-label="Scheme scope"
              className="flex min-w-0 flex-1 items-center gap-0.5 rounded-xl border border-border/75 bg-muted/55 p-0.5 dark:border-white/[0.08] dark:bg-[#141A17]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scope === "all"}
                onClick={() => {
                  setScope("all");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-semibold transition-transform duration-150 active:scale-[0.98] ${
                  scope === "all"
                    ? "bg-card text-foreground shadow-xs dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                    : "text-muted-foreground dark:text-[#9AA8A0]"
                }`}
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                {copy.allScope}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={scope === "central"}
                onClick={() => {
                  setScope("central");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-semibold transition-transform duration-150 active:scale-[0.98] ${
                  scope === "central"
                    ? "bg-card text-foreground shadow-xs dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                    : "text-muted-foreground dark:text-[#9AA8A0]"
                }`}
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                {copy.centralScope}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={scope === "state"}
                onClick={() => {
                  setScope("state");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`h-8 min-w-0 flex-1 truncate rounded-lg px-2 text-[12px] font-semibold transition-transform duration-150 active:scale-[0.98] ${
                  scope === "state"
                    ? "bg-[#15803D] text-white dark:bg-[#10B981] dark:text-[#04140B]"
                    : "text-muted-foreground dark:text-[#9AA8A0]"
                }`}
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                {selectedStateName}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStateDialogOpen(true)}
              aria-label={copy.changeStateLabel}
              title={copy.changeStateLabel}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-0.5 rounded-xl border border-border/80 bg-card px-2 text-muted-foreground transition-transform duration-150 active:scale-95 dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#9AA8A0]"
              style={{ WebkitTapHighlightColor: "transparent" }}
            >
              <MapPin className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
              <ChevronDown className="size-3" />
            </button>
          </div>

          {/* Single-Line Horizontal Scrollable Category Chip Strip with subtle right-edge fade */}
          <div className="relative -mx-4">
            <div
              data-no-tab-swipe
              className="flex items-center gap-1.5 overflow-x-auto px-4 pr-10 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                onClick={() => {
                  setCategory("all");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-[12px] font-semibold transition-transform duration-150 active:scale-95 ${
                  category === "all"
                    ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#04140B]"
                    : "border-border/75 bg-card text-foreground/85 dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3]"
                }`}
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                {copy.allCat}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCategory("saved");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[12px] font-semibold transition-transform duration-150 active:scale-95 ${
                  category === "saved"
                    ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#04140B]"
                    : "border-border/75 bg-card text-foreground/85 dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3]"
                }`}
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                <Bookmark className={`size-3 ${category === "saved" ? "fill-current" : ""}`} />
                <span>
                  {savedSlugs.length > 0
                    ? `${copy.savedCat} · ${savedSlugs.length}`
                    : copy.savedCat}
                </span>
              </button>

              {SCHEME_CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategory(cat.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12px] font-semibold transition-transform duration-150 active:scale-95 ${
                      active
                        ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#04140B]"
                        : "border-border/75 bg-card text-foreground/85 dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3]"
                    }`}
                    style={{ WebkitTapHighlightColor: "transparent" }}
                  >
                    <CategoryIcon id={cat.id} className="size-3.5" />
                    <span>{cat.label[lang]}</span>
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 bottom-0 w-9 bg-gradient-to-l from-background via-background/80 to-transparent dark:from-[#0B0F0D] dark:via-[#0B0F0D]/80"
            />
          </div>
        </div>

        {/* Filter count bar showing accurate "X of Y schemes" when filtered */}
        {hasActiveFilter && (
          <div className="flex items-center justify-between px-0.5 text-[12px]">
            <span className="font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
              {lang === "mr"
                ? `${catalogSchemes.length} पैकी ${totalFilteredCount} योजना`
                : lang === "hi"
                  ? `${catalogSchemes.length} में से ${totalFilteredCount} योजनाएँ`
                  : `${totalFilteredCount} of ${catalogSchemes.length} schemes`}
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="font-semibold text-[#15803D] dark:text-[#34D399]"
            >
              {copy.resetFilters}
            </button>
          </div>
        )}

        {/* Primary Scheme Feed (Immediately Above the Fold!) */}
        {primarySchemes.length === 0 && stubSchemes.length === 0 ? (
          <div className="rounded-2xl border border-border/75 bg-card px-5 py-9 text-center dark:border-white/[0.08] dark:bg-[#141A17]">
            <p className="text-[15px] font-semibold text-foreground dark:text-[#F2F5F3]">
              {category === "saved" ? copy.noSavedTitle : copy.noMatchesTitle}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground dark:text-[#9AA8A0]">
              {category === "saved" ? copy.noSavedBody : copy.noMatchesBody}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex h-9 items-center rounded-xl bg-[#15803D] px-4 text-[13px] font-semibold text-white transition-transform duration-150 active:scale-[0.98] dark:bg-[#10B981] dark:text-[#04140B]"
            >
              {copy.resetFilters}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {visiblePrimary.map((scheme) => (
              <CompactSchemeCard
                key={scheme.slug}
                scheme={scheme}
                lang={lang}
                saved={isSaved(scheme.slug)}
                highlighted={
                  scheme.slug === "pm-kisan" ||
                  (scheme.level === "state" &&
                    scheme.stateCode === selectedStateCode &&
                    scheme.slug === "namo-shetkari-mahasanman")
                }
                onToggleSave={handleToggleSave}
              />
            ))}

            {remainingPrimary > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="flex h-10 w-full items-center justify-center rounded-xl border border-border/80 bg-card text-[13px] font-semibold text-foreground transition-transform duration-150 active:scale-[0.985] dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3]"
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                {copy.loadMore(remainingPrimary)}
              </button>
            )}

            {/* Collapsible "More state portals (N)" section for stub/check-portal state rows */}
            {stubSchemes.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowStubs((prev) => !prev)}
                  className="flex h-10 w-full items-center justify-between rounded-xl border border-border/70 bg-muted/45 px-3.5 text-[12.5px] font-semibold text-muted-foreground dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#9AA8A0]"
                  style={{ WebkitTapHighlightColor: "transparent" }}
                >
                  <span>{copy.moreStatePortals(stubSchemes.length)}</span>
                  <ChevronDown
                    className={`size-4 transition-transform duration-150 ${showStubs ? "rotate-180" : ""}`}
                  />
                </button>
                {showStubs && (
                  <div className="mt-2 space-y-2">
                    {stubSchemes.map((scheme) => (
                      <CompactSchemeCard
                        key={scheme.slug}
                        scheme={scheme}
                        lang={lang}
                        saved={isSaved(scheme.slug)}
                        onToggleSave={handleToggleSave}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Sleek 1-Line Kisan Helpline Call Strip (Never disguised as a scheme card!) */}
        <a
          href="tel:18001801551"
          onClick={() => track("scheme_portal_clicked", { label: "kisan-helpline-18001801551" })}
          className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-card px-3.5 py-2.5 text-[12.5px] transition-transform duration-150 active:scale-[0.985] dark:border-white/[0.08] dark:bg-[#141A17]"
          style={{ WebkitTapHighlightColor: "transparent" }}
        >
          <span className="truncate text-muted-foreground dark:text-[#9AA8A0]">
            {copy.helplinePrompt}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums text-[#15803D] dark:text-[#34D399]">
            <Phone className="size-3.5" />
            {copy.helplineCta}
          </span>
        </a>
      </div>

      {/* All-India 28 States + 8 UTs Picker Sheet */}
      <Dialog open={stateDialogOpen} onOpenChange={setStateDialogOpen}>
        <DialogContent className="max-h-[82vh] max-w-md overflow-hidden rounded-2xl border-border/80 bg-card p-0 dark:border-white/[0.10] dark:bg-[#141A17]">
          <DialogHeader className="border-b border-border/70 px-4 py-3.5 dark:border-white/[0.08]">
            <DialogTitle className="text-left text-[15px] font-bold text-foreground dark:text-[#F2F5F3]">
              {copy.selectStateTitle}
            </DialogTitle>
            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={stateSearch}
                onChange={(e) => setStateSearch(e.target.value)}
                placeholder={copy.searchStatePlaceholder}
                className="h-9 w-full rounded-xl border border-border/80 bg-background pl-9 pr-3 text-[13px] text-foreground focus:border-[#15803D] focus:outline-none dark:border-white/[0.10] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
              />
            </div>
          </DialogHeader>

          <div className="max-h-[58vh] space-y-4 overflow-y-auto px-4 py-3">
            {statesList.length > 0 && (
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                  {copy.statesHeading}
                </p>
                <div className="grid grid-cols-1 gap-1">
                  {statesList.map((st) => {
                    const active = st.code === selectedStateCode;
                    return (
                      <button
                        key={st.code}
                        type="button"
                        onClick={() => {
                          setSelectedStateCode(st.code);
                          setScope("state");
                          setVisibleCount(PAGE_SIZE);
                          setStateDialogOpen(false);
                          setStateSearch("");
                        }}
                        className={`flex items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] font-medium transition-colors ${
                          active
                            ? "bg-[#15803D]/12 font-semibold text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]"
                            : "text-foreground hover:bg-muted/60 dark:text-[#F2F5F3] dark:hover:bg-[#1C2420]"
                        }`}
                      >
                        <span>{st.name[lang]}</span>
                        {active && <Check className="size-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {utsList.length > 0 && (
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                  {copy.utsHeading}
                </p>
                <div className="grid grid-cols-1 gap-1">
                  {utsList.map((ut) => {
                    const active = ut.code === selectedStateCode;
                    return (
                      <button
                        key={ut.code}
                        type="button"
                        onClick={() => {
                          setSelectedStateCode(ut.code);
                          setScope("state");
                          setVisibleCount(PAGE_SIZE);
                          setStateDialogOpen(false);
                          setStateSearch("");
                        }}
                        className={`flex items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] font-medium transition-colors ${
                          active
                            ? "bg-[#15803D]/12 font-semibold text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]"
                            : "text-foreground hover:bg-muted/60 dark:text-[#F2F5F3] dark:hover:bg-[#1C2420]"
                        }`}
                      >
                        <span>{ut.name[lang]}</span>
                        {active && <Check className="size-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Screen>
  );
}
