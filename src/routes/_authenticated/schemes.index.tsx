import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Banknote,
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  Droplets,
  IndianRupee,
  Landmark,
  Leaf,
  MapPin,
  PawPrint,
  Search,
  Share2,
  Shield,
  Sparkles,
  Store,
  Sun,
  Tractor,
  Warehouse,
  X,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { track } from "@/lib/analytics";
import type { Lang } from "@/lib/crops";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { buildPageHead } from "@/lib/seo";
import { useSession } from "@/lib/session";
import {
  ALL_SEED_SCHEMES,
  INDIA_STATES_UTS,
  QUICK_NEEDS,
  SCHEME_CATEGORIES,
  buildSchemeWhatsAppUrl,
  formatSchemeCount,
  formatSchemeLevelBadge,
  formatSyncUpdatedLabel,
  getStateNameByCode,
  isRecentlyAddedScheme,
  resolveStateCode,
  type FarmerScheme,
  type SchemeCategoryId,
} from "@/lib/schemes";
import {
  publishedSchemesQueryOptions,
  useSavedSchemes,
  useUnreadSchemeUpdates,
} from "@/lib/schemes-client";

export const Route = createFileRoute("/_authenticated/schemes/")({
  head: () =>
    buildPageHead({
      title: "Government Schemes for Farmers | MarketMitra",
      description:
        "All-India Central and State government agriculture schemes for farmers — PM-KISAN, PMFBY, KCC, PM-KUSUM, drip irrigation, machinery subsidies, and AgriStack Farmer ID.",
      path: "/schemes",
    }),
  component: SchemesPage,
});

type ScopeMode = "all" | "central" | "state";
type CategoryFilter = "all" | "saved" | SchemeCategoryId;

const PAGE_SIZE = 12;

function CategoryIcon({ id, className }: { id: SchemeCategoryId; className?: string }) {
  const cls = className ?? "size-3.5";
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

const UI_COPY: Record<
  Lang,
  {
    title: string;
    searchPlaceholder: string;
    allIndia: string;
    central: string;
    changeState: string;
    selectStateTitle: string;
    searchStatePlaceholder: string;
    statesHeading: string;
    utsHeading: string;
    whatDoYouNeed: string;
    allCat: string;
    savedCat: string;
    showingOf: (shown: number, total: number) => string;
    newBadge: string;
    openBadge: string;
    seasonalBadge: string;
    whoCanGet: string;
    save: string;
    saved: string;
    whatsapp: string;
    viewDetails: string;
    loadMore: (remaining: number) => string;
    noMatchesTitle: string;
    noMatchesBody: string;
    noSavedTitle: string;
    noSavedBody: string;
    resetFilters: string;
    newUpdatesBanner: string;
    verifiedBadge: string;
  }
> = {
  en: {
    title: "Government Schemes",
    searchPlaceholder: "Search scheme, crop, subsidy, e.g. solar, loan, onion...",
    allIndia: "All India",
    central: "Central",
    changeState: "Switch state",
    selectStateTitle: "Choose State or UT",
    searchStatePlaceholder: "Search state or UT...",
    statesHeading: "States (28)",
    utsHeading: "Union Territories (8)",
    whatDoYouNeed: "What do you need?",
    allCat: "All",
    savedCat: "Saved",
    showingOf: (shown, total) =>
      shown === total
        ? `${formatSchemeCount(total, "en")}`
        : `Showing ${formatSchemeCount(shown, "en")} of ${total}`,
    newBadge: "NEW",
    openBadge: "OPEN",
    seasonalBadge: "SEASONAL",
    whoCanGet: "Who can get it",
    save: "Save",
    saved: "Saved",
    whatsapp: "WhatsApp",
    viewDetails: "View details",
    loadMore: (rem) => `Load more (${rem} remaining)`,
    noMatchesTitle: "No matching schemes found",
    noMatchesBody: "Try clearing a filter or switching to All India to see Central schemes too.",
    noSavedTitle: "No saved schemes yet",
    noSavedBody: "Tap Save on any scheme card to keep it handy for CSC or bank visits.",
    resetFilters: "Reset filters",
    newUpdatesBanner: "New verified schemes added",
    verifiedBadge: "verified schemes",
  },
  mr: {
    title: "सरकारी योजना",
    searchPlaceholder: "योजना, पीक किंवा अनुदान शोधा (उदा. सौर पंप, कर्ज, ठिबक)...",
    allIndia: "संपूर्ण भारत",
    central: "केंद्र",
    changeState: "राज्य बदला",
    selectStateTitle: "राज्य किंवा केंद्रशासित प्रदेश निवडा",
    searchStatePlaceholder: "राज्य शोधा...",
    statesHeading: "राज्ये (28)",
    utsHeading: "केंद्रशासित प्रदेश (8)",
    whatDoYouNeed: "तुम्हाला काय हवे आहे?",
    allCat: "सर्व",
    savedCat: "जतन",
    showingOf: (shown, total) =>
      shown === total
        ? `${formatSchemeCount(total, "mr")}`
        : `${total} पैकी ${formatSchemeCount(shown, "mr")}`,
    newBadge: "नवीन",
    openBadge: "सुरू",
    seasonalBadge: "हंगामी",
    whoCanGet: "कोणाला मिळेल",
    save: "जतन",
    saved: "जतन केले",
    whatsapp: "WhatsApp",
    viewDetails: "तपशील पहा",
    loadMore: (rem) => `आणखी पहा (${rem} बाकी)`,
    noMatchesTitle: "कोणतीही जुळणारी योजना सापडली नाही",
    noMatchesBody: "फिल्टर काढा किंवा संपूर्ण भारत निवडून केंद्राच्या योजना पहा.",
    noSavedTitle: "अजून कोणतीही योजना जतन केलेली नाही",
    noSavedBody: "CSC किंवा बँकेत जाण्यासाठी कोणत्याही योजनेवर 'जतन' दाबून ठेवा.",
    resetFilters: "फिल्टर काढा",
    newUpdatesBanner: "नवीन सत्यापित योजना जोडल्या आहेत",
    verifiedBadge: "सत्यापित योजना",
  },
  hi: {
    title: "सरकारी योजनाएँ",
    searchPlaceholder: "योजना, फसल या सब्सिडी खोजें (जैसे सोलर, कर्ज़, ड्रिप)...",
    allIndia: "अखिल भारत",
    central: "केंद्र",
    changeState: "राज्य बदलें",
    selectStateTitle: "राज्य या केंद्रशासित प्रदेश चुनें",
    searchStatePlaceholder: "राज्य खोजें...",
    statesHeading: "राज्य (28)",
    utsHeading: "केंद्रशासित प्रदेश (8)",
    whatDoYouNeed: "आपको क्या चाहिए?",
    allCat: "सभी",
    savedCat: "सेव की गई",
    showingOf: (shown, total) =>
      shown === total
        ? `${formatSchemeCount(total, "hi")}`
        : `${total} में से ${formatSchemeCount(shown, "hi")}`,
    newBadge: "नई",
    openBadge: "खुली",
    seasonalBadge: "मौसमी",
    whoCanGet: "किसे मिलेगा",
    save: "सेव",
    saved: "सेव है",
    whatsapp: "WhatsApp",
    viewDetails: "विवरण देखें",
    loadMore: (rem) => `और देखें (${rem} बाकी)`,
    noMatchesTitle: "कोई मिलती योजना नहीं मिली",
    noMatchesBody: "फ़िल्टर हटाएँ या अखिल भारत चुनकर केंद्रीय योजनाएँ देखें।",
    noSavedTitle: "अभी कोई योजना सेव नहीं है",
    noSavedBody: "CSC या बैंक जाने से पहले किसी भी योजना को 'सेव' कर रखें।",
    resetFilters: "फ़िल्टर हटाएँ",
    newUpdatesBanner: "नई सत्यापित योजनाएँ जुड़ी हैं",
    verifiedBadge: "सत्यापित योजनाएँ",
  },
};

function SchemesPage() {
  const { lang } = useLang();
  const { profile } = useSession();
  const { location } = useLocationContext();
  const copy = UI_COPY[lang];

  const defaultStateCode = useMemo(() => {
    const code = resolveStateCode(profile?.state || location?.state || "Maharashtra");
    return code === "IN" ? "MH" : code;
  }, [profile?.state, location?.state]);

  const schemesQuery = useQuery(publishedSchemesQueryOptions());
  const allSchemes = schemesQuery.data?.schemes ?? [...ALL_SEED_SCHEMES];
  const lastSyncedAt = schemesQuery.data?.lastSyncedAt ?? null;

  const { savedSlugs, isSaved, toggleSaved } = useSavedSchemes();
  const { hasUnread, markSeen } = useUnreadSchemeUpdates(allSchemes);

  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeMode>("all");
  const [selectedStateCode, setSelectedStateCode] = useState<string>(defaultStateCode);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [stateDialogOpen, setStateDialogOpen] = useState(false);
  const [stateSearch, setStateSearch] = useState("");

  useEffect(() => {
    if (!hasUnread) return;
    const timer = window.setTimeout(() => markSeen(), 2500);
    return () => window.clearTimeout(timer);
  }, [hasUnread, markSeen]);

  const selectedStateName = getStateNameByCode(selectedStateCode, lang);

  // Single source of truth for BOTH header counts and visible list
  const filteredSchemes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const savedLookup = new Set(savedSlugs);

    const list = allSchemes.filter((scheme) => {
      if (category === "saved" && !savedLookup.has(scheme.slug)) return false;
      if (category !== "all" && category !== "saved" && scheme.category !== category) return false;

      if (scope === "central" && scheme.level !== "central") return false;
      if (scope === "state" && !(scheme.level === "state" && scheme.stateCode === selectedStateCode)) {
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
          scheme.dept.en,
          getStateNameByCode(scheme.stateCode, "en"),
          getStateNameByCode(scheme.stateCode, lang),
          ...scheme.whoEligible.en,
          ...scheme.whoEligible[lang],
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }

      return true;
    });

    // Prioritize NEW schemes, then user's state schemes (when in All India), then Central flagship order
    return [...list].sort((a, b) => {
      const aNew = a.status === "new" || isRecentlyAddedScheme(a.publishedAt) ? 1 : 0;
      const bNew = b.status === "new" || isRecentlyAddedScheme(b.publishedAt) ? 1 : 0;
      if (aNew !== bNew) return bNew - aNew;
      if (scope === "all") {
        const aBoost = a.level === "central" ? 2 : a.stateCode === selectedStateCode ? 1 : 0;
        const bBoost = b.level === "central" ? 2 : b.stateCode === selectedStateCode ? 1 : 0;
        if (aBoost !== bBoost) return bBoost - aBoost;
      }
      return 0;
    });
  }, [allSchemes, category, lang, query, savedSlugs, scope, selectedStateCode]);

  const visibleSchemes = useMemo(
    () => filteredSchemes.slice(0, visibleCount),
    [filteredSchemes, visibleCount],
  );
  const remainingCount = Math.max(0, filteredSchemes.length - visibleSchemes.length);

  const handleResetFilters = useCallback(() => {
    setQuery("");
    setScope("all");
    setCategory("all");
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleQuickNeed = useCallback((cat: SchemeCategoryId) => {
    setCategory(cat);
    setScope("all");
    setVisibleCount(PAGE_SIZE);
  }, []);

  const filteredStatesAndUts = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    const list = INDIA_STATES_UTS.filter(
      (s) =>
        !q ||
        s.name.en.toLowerCase().includes(q) ||
        s.name.mr.toLowerCase().includes(q) ||
        s.name.hi.toLowerCase().includes(q) ||
        s.code.toLowerCase() === q,
    );
    return {
      states: list.filter((s) => !s.isUt),
      uts: list.filter((s) => s.isUt),
    };
  }, [stateSearch]);

  const stateSchemeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allSchemes) {
      if (s.level === "state") {
        counts.set(s.stateCode, (counts.get(s.stateCode) ?? 0) + 1);
      }
    }
    return counts;
  }, [allSchemes]);

  const syncLabel = formatSyncUpdatedLabel(lastSyncedAt, lang);
  const hasActiveFilter = Boolean(query.trim()) || scope !== "all" || category !== "all";

  return (
    <Screen>
      <TopBar title={copy.title} back="/home" settings={false} />
      <main className="select-none pb-12 pt-2 [-webkit-tap-highlight-color:transparent]">
        {/* Compact Crisp Header */}
        <header className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_14px_-6px_rgba(15,23,42,0.06)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl font-black tracking-tight text-foreground dark:text-[#F2F5F3] sm:text-2xl">
                  {copy.title}
                </h1>
                {hasUnread && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#15803D]/12 px-2 py-0.5 text-[10px] font-bold text-[#15803D] dark:bg-[#10B981]/20 dark:text-[#34D399]">
                    <span className="size-1.5 rounded-full bg-[#15803D] dark:bg-[#34D399]" />
                    {copy.newBadge}
                  </span>
                )}
              </div>
              <p className="mt-1 font-sans text-xs font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                {allSchemes.length} {copy.verifiedBadge} · {syncLabel}
              </p>
            </div>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]">
              <Landmark className="size-5" />
            </span>
          </div>

          {/* Search Input */}
          <div className="relative mt-3.5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground dark:text-[#9AA8A0]" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder={copy.searchPlaceholder}
              className="h-11 w-full rounded-xl border border-border bg-muted/35 pl-10 pr-9 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/80 focus:border-primary/50 focus:bg-background dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground dark:text-[#9AA8A0]"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Smart 3-Way Scope Switcher + State Picker */}
          <div className="mt-3 flex items-center gap-2">
            <div className="grid flex-1 grid-cols-3 rounded-xl border border-border/80 bg-muted/45 p-1 dark:border-white/10 dark:bg-[#1C2420]">
              <button
                type="button"
                onClick={() => {
                  setScope("all");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`h-8.5 rounded-lg px-2 text-xs font-bold transition-[transform,opacity] duration-150 active:scale-[0.98] ${
                  scope === "all"
                    ? "bg-white text-foreground shadow-xs dark:bg-[#10261B] dark:text-[#34D399] dark:ring-1 dark:ring-[#22C55E]/40"
                    : "text-muted-foreground hover:text-foreground dark:text-[#9AA8A0]"
                }`}
              >
                {copy.allIndia}
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope("central");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`h-8.5 rounded-lg px-2 text-xs font-bold transition-[transform,opacity] duration-150 active:scale-[0.98] ${
                  scope === "central"
                    ? "bg-white text-foreground shadow-xs dark:bg-[#10261B] dark:text-[#34D399] dark:ring-1 dark:ring-[#22C55E]/40"
                    : "text-muted-foreground hover:text-foreground dark:text-[#9AA8A0]"
                }`}
              >
                {copy.central}
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope("state");
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`flex h-8.5 items-center justify-center gap-1 truncate rounded-lg px-2 text-xs font-bold transition-[transform,opacity] duration-150 active:scale-[0.98] ${
                  scope === "state"
                    ? "bg-white text-foreground shadow-xs dark:bg-[#10261B] dark:text-[#34D399] dark:ring-1 dark:ring-[#22C55E]/40"
                    : "text-muted-foreground hover:text-foreground dark:text-[#9AA8A0]"
                }`}
              >
                <span className="truncate">{selectedStateName}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStateDialogOpen(true)}
              aria-label={copy.changeState}
              className="inline-flex h-10.5 shrink-0 items-center gap-1 rounded-xl border border-border/80 bg-white px-2.5 text-xs font-semibold text-foreground transition-transform duration-150 active:scale-[0.97] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
            >
              <MapPin className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </button>
          </div>
        </header>

        {/* Compact "What do you need?" Quick-Finder Row */}
        <section aria-label={copy.whatDoYouNeed} className="mt-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
            <Sparkles className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
            <span>{copy.whatDoYouNeed}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_NEEDS.map((need) => {
              const active = category === need.category;
              return (
                <button
                  key={need.id}
                  type="button"
                  onClick={() => handleQuickNeed(need.category)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-transform duration-150 active:scale-[0.97] ${
                    active
                      ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#34D399]"
                      : "border-slate-200/90 bg-white text-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#F2F5F3]"
                  }`}
                >
                  <CategoryIcon id={need.category} className="size-3.5 shrink-0" />
                  <span>{need.label[lang]}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Compact Wrapped Icon-Pill Category Bar (NO awkward long horizontal scroll drag!) */}
        <section aria-label="Categories" className="mt-3.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCategory("all");
                setVisibleCount(PAGE_SIZE);
              }}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-bold transition-transform duration-150 active:scale-[0.97] ${
                category === "all"
                  ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#34D399]"
                  : "border-border/80 bg-white text-muted-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0]"
              }`}
            >
              {copy.allCat}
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
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-bold transition-transform duration-150 active:scale-[0.97] ${
                    active
                      ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#34D399]"
                      : "border-border/80 bg-white text-muted-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0]"
                  }`}
                >
                  <CategoryIcon id={cat.id} className="size-3 shrink-0" />
                  <span>{cat.label[lang]}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setCategory("saved");
                setVisibleCount(PAGE_SIZE);
              }}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-bold transition-transform duration-150 active:scale-[0.97] ${
                category === "saved"
                  ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#34D399]"
                  : "border-border/80 bg-white text-muted-foreground dark:border-white/10 dark:bg-[#141A17] dark:text-[#9AA8A0]"
              }`}
            >
              <Bookmark className="size-3 shrink-0" />
              <span>
                {copy.savedCat}
                {savedSlugs.length > 0 ? ` (${savedSlugs.length})` : ""}
              </span>
            </button>
          </div>
        </section>

        {/* Synced Results Count + Quick Reset */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <p className="font-sans text-xs font-bold tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
            {copy.showingOf(filteredSchemes.length, allSchemes.length)}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-bold text-[#15803D] underline underline-offset-4 dark:text-[#34D399]"
            >
              {copy.resetFilters}
            </button>
          )}
        </div>

        {/* Schemes Grid */}
        {visibleSchemes.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-slate-200/80 bg-white px-5 py-10 text-center dark:border-white/[0.08] dark:bg-[#141A17]">
            <Building2 className="mx-auto size-9 text-muted-foreground/60 dark:text-[#9AA8A0]/60" />
            <h2 className="mt-3 font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
              {category === "saved" ? copy.noSavedTitle : copy.noMatchesTitle}
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground dark:text-[#9AA8A0]">
              {category === "saved" ? copy.noSavedBody : copy.noMatchesBody}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex h-9 items-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground transition-transform duration-150 active:scale-[0.98]"
            >
              {copy.resetFilters}
            </button>
          </div>
        ) : (
          <>
            <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visibleSchemes.map((scheme) => (
                <SchemeListCard
                  key={scheme.slug}
                  scheme={scheme}
                  lang={lang}
                  saved={isSaved(scheme.slug)}
                  onToggleSave={toggleSaved}
                  copy={copy}
                />
              ))}
            </div>

            {remainingCount > 0 && (
              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-white px-6 text-xs font-extrabold text-foreground shadow-xs transition-transform duration-150 active:scale-[0.98] dark:border-white/10 dark:bg-[#141A17] dark:text-[#F2F5F3] dark:shadow-none"
                >
                  {copy.loadMore(remainingCount)}
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Clean State / UT Selector Sheet (All 28 States + 8 UTs) */}
      <Dialog open={stateDialogOpen} onOpenChange={setStateDialogOpen}>
        <DialogContent
          data-no-tab-swipe="true"
          className="bottom-0 top-auto max-h-[82vh] translate-y-0 overflow-hidden rounded-t-[24px] border-x-0 border-b-0 bg-white p-0 dark:border-white/10 dark:bg-[#141A17] sm:bottom-auto sm:top-[50%] sm:max-w-md sm:translate-y-[-50%] sm:rounded-2xl sm:border"
        >
          <DialogHeader className="border-b border-border/70 px-5 py-4 text-left dark:border-white/[0.08]">
            <DialogTitle className="font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
              {copy.selectStateTitle}
            </DialogTitle>
            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={stateSearch}
                onChange={(e) => setStateSearch(e.target.value)}
                placeholder={copy.searchStatePlaceholder}
                className="h-9.5 w-full rounded-xl border border-border bg-muted/35 pl-8.5 pr-3 text-xs text-foreground outline-none dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
              />
            </div>
          </DialogHeader>

          <div className="max-h-[58vh] overflow-y-auto px-4 py-3">
            {filteredStatesAndUts.states.length > 0 && (
              <div>
                <p className="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                  {copy.statesHeading}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {filteredStatesAndUts.states.map((st) => {
                    const selected = selectedStateCode === st.code;
                    const count = stateSchemeCounts.get(st.code) ?? 0;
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
                        className={`flex items-center justify-between gap-1 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-transform duration-150 active:scale-[0.98] ${
                          selected
                            ? "border-[#22C55E] bg-[#15803D]/10 text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]"
                            : "border-border/70 bg-background text-foreground dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                        }`}
                      >
                        <span className="truncate">{st.name[lang]}</span>
                        <span className="flex shrink-0 items-center gap-1">
                          {count > 0 && (
                            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground dark:bg-white/10 dark:text-[#9AA8A0]">
                              {count}
                            </span>
                          )}
                          {selected && <Check className="size-3.5 shrink-0" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredStatesAndUts.uts.length > 0 && (
              <div className="mt-4">
                <p className="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                  {copy.utsHeading}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {filteredStatesAndUts.uts.map((ut) => {
                    const selected = selectedStateCode === ut.code;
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
                        className={`flex items-center justify-between gap-1 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-transform duration-150 active:scale-[0.98] ${
                          selected
                            ? "border-[#22C55E] bg-[#15803D]/10 text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]"
                            : "border-border/70 bg-background text-foreground dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                        }`}
                      >
                        <span className="truncate">{ut.name[lang]}</span>
                        {selected && <Check className="size-3.5 shrink-0" />}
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

const SchemeListCard = memo(function SchemeListCard({
  scheme,
  lang,
  saved,
  onToggleSave,
  copy,
}: {
  scheme: FarmerScheme;
  lang: Lang;
  saved: boolean;
  onToggleSave: (slug: string) => void;
  copy: (typeof UI_COPY)[Lang];
}) {
  const isNew = scheme.status === "new" || isRecentlyAddedScheme(scheme.publishedAt);
  const levelBadge = formatSchemeLevelBadge(scheme, lang);
  const primaryWho = scheme.whoEligible[lang][0] ?? "";
  const whatsappUrl = buildSchemeWhatsAppUrl(scheme, lang);

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_12px_-6px_rgba(15,23,42,0.06)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
      {/* Top badges row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]">
            <CategoryIcon id={scheme.category} className="size-3.5" />
          </span>
          <span className="rounded-full border border-border/80 bg-muted/50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]">
            {levelBadge}
          </span>
          {isNew && (
            <span className="rounded-full bg-[#15803D] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white dark:bg-[#10B981] dark:text-[#051A11]">
              {copy.newBadge}
            </span>
          )}
          {!isNew && scheme.status === "seasonal" && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
              {copy.seasonalBadge}
            </span>
          )}
        </div>
      </div>

      {/* Plain-name Title + Official Subtitle */}
      <Link
        to="/schemes/$schemeId"
        params={{ schemeId: scheme.slug }}
        onClick={() => track("scheme_viewed", { label: scheme.title.en })}
        className="group mt-2.5 block min-w-0"
      >
        <h2 className="font-display text-[16px] font-extrabold leading-snug tracking-tight text-foreground group-hover:text-[#15803D] dark:text-[#F2F5F3] dark:group-hover:text-[#34D399]">
          {scheme.shortTitle[lang]}
        </h2>
        {scheme.title[lang] !== scheme.shortTitle[lang] && (
          <p className="mt-0.5 line-clamp-1 text-[11px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
            {scheme.title[lang]}
          </p>
        )}

        {/* Highlighted Benefit Line — real ₹ first! */}
        <p className="mt-2.5 line-clamp-2 text-[13.5px] font-bold leading-snug text-[#15803D] dark:text-[#34D399]">
          {scheme.benefitHeadline[lang]}
        </p>

        {/* Short "Who can get it" line */}
        {primaryWho && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground dark:text-[#9AA8A0]">
            <span className="font-semibold text-foreground/80 dark:text-[#F2F5F3]/85">
              {copy.whoCanGet}:{" "}
            </span>
            {primaryWho}
          </p>
        )}
      </Link>

      {/* Bottom Action Row */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-3 mt-3.5 dark:border-white/[0.08]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleSave(scheme.slug)}
            aria-label={saved ? copy.saved : copy.save}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-transform duration-150 active:scale-[0.96] ${
              saved
                ? "border-[#22C55E] bg-[#15803D]/10 text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]"
                : "border-border/80 bg-muted/35 text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]"
            }`}
          >
            <Bookmark className={`size-3.5 ${saved ? "fill-current" : ""}`} />
            <span>{saved ? copy.saved : copy.save}</span>
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={copy.whatsapp}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-muted/35 px-2.5 text-[11px] font-bold text-muted-foreground transition-transform duration-150 hover:text-foreground active:scale-[0.96] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]"
          >
            <Share2 className="size-3.5" />
            <span className="hidden sm:inline">{copy.whatsapp}</span>
          </a>
        </div>

        <Link
          to="/schemes/$schemeId"
          params={{ schemeId: scheme.slug }}
          onClick={() => track("scheme_viewed", { label: scheme.title.en })}
          className="group inline-flex items-center gap-1 text-xs font-extrabold text-[#15803D] transition-transform duration-150 active:scale-[0.97] dark:text-[#34D399]"
        >
          <span>{copy.viewDetails}</span>
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </article>
  );
});
