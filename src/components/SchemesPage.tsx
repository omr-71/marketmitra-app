import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Banknote,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Ellipsis,
  Globe,
  IndianRupee,
  Leaf,
  MapPin,
  PawPrint,
  Phone,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Store,
  Sun,
  Tractor,
  Warehouse,
  X,
} from "lucide-react";

import "@/styles/schemes-liquid-glass.css";
import { useShell } from "@/components/app-shell";
import { LogoMark } from "@/components/brand";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { track } from "@/lib/analytics";
import { ANDROID_BACK_EVENT } from "@/lib/apk-back-navigation";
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
import { EligibilityFinderSheet } from "./schemes/EligibilityFinderSheet";
import { SchemeEmblem } from "./schemes/SchemeEmblems";
import { SchemeGuideSheetStack } from "./schemes/SchemeGuideSheet";
import { StatePortalCrest } from "./schemes/StatePortalCrests";
import { SCHEMES_GLASS_COPY } from "./schemes/schemes-i18n";

type ScopeMode = "all" | "central" | "state";
type CategoryFilter = "all" | "saved" | SchemeCategoryId;

const MAX_SHEET_STACK = 3;
const SCOPE_ORDER: readonly ScopeMode[] = ["all", "central", "state"];
const SEARCH_SUGGESTIONS = ["PM-KISAN", "KCC", "Drip", "Solar", "Pension"] as const;
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function CategoryGlyph({ id, className }: { id: SchemeCategoryId; className?: string }) {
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

function isCentralScheme(s: FarmerScheme): boolean {
  return (
    String(s.level || "")
      .trim()
      .toLowerCase() === "central"
  );
}

function isStateSchemeFor(s: FarmerScheme, targetStateCode: string): boolean {
  if (isCentralScheme(s)) return false;
  return (
    String(s.stateCode || "")
      .trim()
      .toUpperCase() === targetStateCode
  );
}

function supportsFineHover(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
}

const SchemeListRow = memo(function SchemeListRow({
  scheme,
  lang,
  saved,
  onOpen,
  onToggleSave,
}: {
  scheme: FarmerScheme;
  lang: Lang;
  saved: boolean;
  onOpen: (scheme: FarmerScheme) => void;
  onToggleSave: (slug: string) => void;
}) {
  const copy = SCHEMES_GLASS_COPY[lang];
  const isNew = scheme.status === "new" || isRecentlyAddedScheme(scheme.publishedAt);
  const isSeasonal = !isNew && scheme.status === "seasonal";
  const displayTitle = formatCompactCardTitle(scheme, lang);
  const shortMetric = extractSchemeShortMetric(scheme, lang);
  const originLabel = isCentralScheme(scheme)
    ? copy.centralScope
    : getStateNameByCode(scheme.stateCode, lang);
  const subtitle = scheme.summary?.[lang] || scheme.benefitHeadline?.[lang] || "";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(scheme)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(scheme);
        }
      }}
      className="scheme-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
    >
      <div className="emblem-box">
        <SchemeEmblem slug={scheme.slug} category={scheme.category} size={44} />
      </div>

      <div className="row-main">
        <div className="row-title">{displayTitle}</div>
        <div className="row-meta-line">
          <span className="tiny-tag">{originLabel}</span>
          {isNew && <span className="tiny-tag new">{copy.newWord}</span>}
          {isSeasonal && <span className="tiny-tag seasonal">{copy.seasonalWord}</span>}
        </div>
        <div className="row-desc">{subtitle}</div>
      </div>

      <div className="row-tail">
        <span className="benefit-pill tabular">{shortMetric}</span>
        <div className="row-actions-inline">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(scheme.slug);
            }}
            aria-label={saved ? copy.unsaveAria : copy.saveAria}
            aria-pressed={saved}
            className={`bm-btn${saved ? " saved" : ""}`}
          >
            <Bookmark className={`size-4 ${saved ? "fill-current" : ""}`} />
          </button>
          <ChevronRight className="size-3.5" style={{ color: "var(--ink-tertiary)" }} />
        </div>
      </div>
    </div>
  );
});

export function SchemesPage() {
  const { lang } = useLang();
  const { profile } = useSession();
  const { location } = useLocationContext();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const { goToTab } = useShell();
  const copy = SCHEMES_GLASS_COPY[lang];

  const defaultStateCode = useMemo(() => {
    const raw = profile?.state || location?.state || "Maharashtra";
    const code = resolveStateCode(raw);
    return code === "IN" ? "MH" : code;
  }, [profile?.state, location?.state]);

  const schemesQuery = useQuery(publishedSchemesQueryOptions());

  const catalogSchemes = useMemo(() => {
    const rawList = Array.isArray(schemesQuery.data?.schemes)
      ? schemesQuery.data.schemes
      : ALL_SEED_SCHEMES;
    return rawList.filter((s): s is FarmerScheme => Boolean(s && s.slug && !isHelplineEntry(s)));
  }, [schemesQuery.data?.schemes]);

  const { savedSlugs, isSaved, toggleSaved } = useSavedSchemes();
  const { hasUnread, markSeen } = useUnreadSchemeUpdates(catalogSchemes);

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [scope, setScope] = useState<ScopeMode>("all");
  const [selectedStateCode, setSelectedStateCode] = useState<string>(defaultStateCode);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [showStatePortals, setShowStatePortals] = useState(false);
  const [stateDialogOpen, setStateDialogOpen] = useState(false);
  const [stateSearch, setStateSearch] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [sheetStack, setSheetStack] = useState<FarmerScheme[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [keyboardLiftPx, setKeyboardLiftPx] = useState(0);

  const scrollAreaRef = useRef<HTMLElement | null>(null);
  const topBarRef = useRef<HTMLElement | null>(null);
  const stickyScopeRef = useRef<HTMLDivElement | null>(null);
  const topTitleRef = useRef<HTMLDivElement | null>(null);
  const liveBadgeRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const portalsSectionRef = useRef<HTMLDivElement | null>(null);
  const helplineSectionRef = useRef<HTMLDivElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const segTrackRef = useRef<HTMLDivElement | null>(null);
  const segThumbRef = useRef<HTMLDivElement | null>(null);
  const segBtnRefs = useRef<(HTMLButtonElement | null)[]>([null, null, null]);
  const segThumbWidthRef = useRef<number>(96);
  const segDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    moved: false,
  });

  // Zero-re-render passive rAF scroll listener — updates DOM classes ONLY when threshold booleans flip
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    let rafId = 0;
    let prevScrolled = false;
    let prevHideBadge = false;
    let prevShowTitle = false;
    let prevStuck = false;

    const applyScroll = () => {
      rafId = 0;
      const y = el.scrollTop;
      const stuckThreshold = stickyScopeRef.current ? stickyScopeRef.current.offsetTop : 220;
      const nextStuck = y >= stuckThreshold && stuckThreshold > 0;
      const nextScrolled = y > 8 && !nextStuck;
      const nextHideBadge = y > 20;
      const nextShowTitle = y > 36;

      if (nextScrolled !== prevScrolled) {
        prevScrolled = nextScrolled;
        topBarRef.current?.classList.toggle("scrolled", nextScrolled);
      }
      if (nextStuck !== prevStuck) {
        prevStuck = nextStuck;
        stickyScopeRef.current?.classList.toggle("stuck", nextStuck);
      }
      if (nextHideBadge !== prevHideBadge) {
        prevHideBadge = nextHideBadge;
        liveBadgeRef.current?.classList.toggle("compact-hide", nextHideBadge);
      }
      if (nextShowTitle !== prevShowTitle) {
        prevShowTitle = nextShowTitle;
        topTitleRef.current?.classList.toggle("show", nextShowTitle);
      }
    };
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(applyScroll);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    if (!hasUnread) return;
    const timer = window.setTimeout(() => markSeen(), 2500);
    return () => window.clearTimeout(timer);
  }, [hasUnread, markSeen]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = 0;
      setToastMessage(null);
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Optional `?scheme=<slug>` deep-link hydration on mount
  useEffect(() => {
    if (typeof window === "undefined" || catalogSchemes.length === 0) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const initialSlug = params.get("scheme")?.trim().toLowerCase();
      if (!initialSlug) return;
      const match = catalogSchemes.find(
        (s) => s.slug.toLowerCase() === initialSlug || s.id.toLowerCase() === initialSlug,
      );
      if (match) {
        setSheetStack([match]);
      }
    } catch {
      // Ignore malformed query string
    }
  }, [catalogSchemes]);

  // Sync top sheet slug into `?scheme=`
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const top = sheetStack[sheetStack.length - 1];
      if (top) {
        url.searchParams.set("scheme", top.slug);
      } else {
        url.searchParams.delete("scheme");
      }
      window.history.replaceState(window.history.state, "", url.toString());
    } catch {
      // Ignore history errors
    }
  }, [sheetStack]);

  // Close `···` popover on outside tap
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [menuOpen]);

  // Mobile virtual keyboard awareness via visualViewport
  useEffect(() => {
    if (!searchExpanded || typeof window === "undefined" || !window.visualViewport) {
      setKeyboardLiftPx(0);
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      const diff = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardLiftPx(diff > 60 ? diff : 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      setKeyboardLiftPx(0);
    };
  }, [searchExpanded]);

  const hasBlockingSheet = sheetStack.length > 0 || finderOpen;
  useEffect(() => {
    if (!hasBlockingSheet || typeof document === "undefined") return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [hasBlockingSheet]);

  const popTopOverlay = useCallback((): boolean => {
    if (menuOpen) {
      setMenuOpen(false);
      return true;
    }
    if (stateDialogOpen) {
      setStateDialogOpen(false);
      return true;
    }
    if (finderOpen) {
      setFinderOpen(false);
      return true;
    }
    if (sheetStack.length > 0) {
      setSheetStack((prev) => prev.slice(0, -1));
      return true;
    }
    if (searchExpanded) {
      setSearchExpanded(false);
      return true;
    }
    return false;
  }, [finderOpen, menuOpen, searchExpanded, sheetStack.length, stateDialogOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && popTopOverlay()) {
        e.preventDefault();
      }
    };
    const onAndroidBack = (e: Event) => {
      if (popTopOverlay()) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(ANDROID_BACK_EVENT, onAndroidBack);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(ANDROID_BACK_EVENT, onAndroidBack);
    };
  }, [popTopOverlay]);

  const measureScopeThumb = useCallback(() => {
    const idx = SCOPE_ORDER.indexOf(scope);
    const btn = segBtnRefs.current[idx];
    const thumb = segThumbRef.current;
    if (!btn || !thumb) return;
    segThumbWidthRef.current = btn.offsetWidth;
    thumb.style.width = `${btn.offsetWidth}px`;
    thumb.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
  }, [scope]);

  useIsomorphicLayoutEffect(() => {
    measureScopeThumb();
    const trackEl = segTrackRef.current;
    if (!trackEl || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureScopeThumb);
    ro.observe(trackEl);
    return () => ro.disconnect();
  }, [measureScopeThumb, lang, selectedStateCode]);

  const handleSegmentPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    segDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      moved: false,
    };
  };

  const handleSegmentPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = segDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    if (!st.moved && Math.abs(e.clientX - st.startX) < 5) return;
    if (!st.moved) {
      st.moved = true;
      segThumbRef.current?.classList.add("dragging");
    }

    const trackEl = segTrackRef.current;
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const relX = e.clientX - rect.left;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < SCOPE_ORDER.length; i += 1) {
      const btn = segBtnRefs.current[i];
      if (!btn) continue;
      const dist = Math.abs(relX - (btn.offsetLeft + btn.offsetWidth / 2));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const nextScope = SCOPE_ORDER[bestIdx]!;
    if (nextScope !== scope) {
      setScope(nextScope);
    }
    const thumbW = segThumbWidthRef.current;
    const clampedX = Math.min(Math.max(4, relX - thumbW / 2), Math.max(4, rect.width - thumbW - 4));
    if (segThumbRef.current) {
      segThumbRef.current.style.transform = `translate3d(${clampedX}px, 0, 0)`;
    }
  };

  const handleSegmentPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = segDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    st.pointerId = -1;
    segThumbRef.current?.classList.remove("dragging");
    measureScopeThumb();
  };

  const handleSegmentKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const idx = SCOPE_ORDER.indexOf(scope);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setScope(SCOPE_ORDER[(idx + 1) % 3]!);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setScope(SCOPE_ORDER[(idx + 2) % 3]!);
    }
  };

  const handleSheenMove = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (!supportsFineHover()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
    e.currentTarget.style.setProperty("--so", "1");
  }, []);

  const handleSheenLeave = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty("--so", "0");
  }, []);

  const handleBack = () => {
    if (goToTab?.(0)) return;
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({ to: "/home" });
  };

  const handleOpenScheme = useCallback((scheme: FarmerScheme) => {
    track("scheme_viewed", { label: scheme.slug });
    setSheetStack([scheme]);
  }, []);

  const handlePushScheme = useCallback((next: FarmerScheme) => {
    setSheetStack((prev) => {
      if (prev.length >= MAX_SHEET_STACK) {
        return [...prev.slice(0, MAX_SHEET_STACK - 1), next];
      }
      return [...prev, next];
    });
  }, []);

  const handleToggleSave = useCallback(
    (slug: string) => {
      const wasSaved = isSaved(slug);
      toggleSaved(slug);
      showToast(wasSaved ? copy.toastRemoved : copy.toastSaved);
    },
    [copy.toastRemoved, copy.toastSaved, isSaved, showToast, toggleSaved],
  );

  const handleResetSaved = useCallback(() => {
    for (const slug of savedSlugs) {
      toggleSaved(slug);
    }
    showToast(copy.toastSavedReset);
  }, [copy.toastSavedReset, savedSlugs, showToast, toggleSaved]);

  const normalizedSelectedState = selectedStateCode.trim().toUpperCase();
  const selectedStateName = getStateNameByCode(normalizedSelectedState, lang);

  // Single canonical partition using the EXACT same predicates for BOTH pill badges & filtered list
  const canonicalPartition = useMemo(() => {
    const central = catalogSchemes.filter(isCentralScheme);
    const selectedState = catalogSchemes.filter((s) =>
      isStateSchemeFor(s, normalizedSelectedState),
    );
    const otherPortals = catalogSchemes.filter(
      (s) => !isCentralScheme(s) && !isStateSchemeFor(s, normalizedSelectedState),
    );
    return {
      central,
      selectedState,
      otherPortals,
      primaryTotal: central.length + selectedState.length,
    };
  }, [catalogSchemes, normalizedSelectedState]);

  const activeCategories = useMemo(() => {
    const present = new Set(catalogSchemes.map((s) => s.category));
    return SCHEME_CATEGORIES.filter((c) => present.has(c.id));
  }, [catalogSchemes]);

  const savedFilterSlugs = category === "saved" ? savedSlugs : null;

  const { primarySchemes, otherStatePortals } = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    const savedLookup = new Set(savedFilterSlugs ?? []);

    const matchesFilter = (scheme: FarmerScheme): boolean => {
      if (category === "saved" && !savedLookup.has(scheme.slug)) return false;
      if (category !== "all" && category !== "saved" && scheme.category !== category) return false;

      if (needle) {
        const hay = [
          scheme.slug,
          scheme.title?.en ?? "",
          scheme.title?.mr ?? "",
          scheme.title?.hi ?? "",
          scheme.shortTitle?.en ?? "",
          scheme.shortTitle?.mr ?? "",
          scheme.shortTitle?.hi ?? "",
          scheme.dept?.en ?? "",
          scheme.dept?.mr ?? "",
          scheme.dept?.hi ?? "",
          scheme.benefitHeadline?.en ?? "",
          scheme.benefitHeadline?.mr ?? "",
          scheme.benefitHeadline?.hi ?? "",
          scheme.summary?.en ?? "",
          scheme.summary?.mr ?? "",
          scheme.summary?.hi ?? "",
          getStateNameByCode(scheme.stateCode, "en"),
          getStateNameByCode(scheme.stateCode, lang),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    };

    const basePrimary =
      scope === "central"
        ? canonicalPartition.central
        : scope === "state"
          ? canonicalPartition.selectedState
          : [...canonicalPartition.central, ...canonicalPartition.selectedState];

    const primary = basePrimary.filter(matchesFilter);
    const portals =
      scope === "all"
        ? canonicalPartition.otherPortals.filter((s) => {
            if (isStubStateScheme(s) && !needle && category !== "saved") return true;
            return matchesFilter(s);
          })
        : [];

    const scoreScheme = (s: FarmerScheme) => {
      let score = 0;
      if (isStateSchemeFor(s, normalizedSelectedState)) score += 42;
      if (isCentralScheme(s)) score += 26;
      if (s.status === "new" || isRecentlyAddedScheme(s.publishedAt)) score += 16;
      if (
        s.slug === "pm-kisan" ||
        s.slug === "namo-shetkari-mahasanman" ||
        s.slug === "pmfby" ||
        s.slug === "kcc"
      ) {
        score += 32;
      }
      return score;
    };

    primary.sort((a, b) => scoreScheme(b) - scoreScheme(a) || a.slug.localeCompare(b.slug));
    portals.sort((a, b) => a.stateCode.localeCompare(b.stateCode) || a.slug.localeCompare(b.slug));

    return { primarySchemes: primary, otherStatePortals: portals };
  }, [
    canonicalPartition,
    category,
    deferredQuery,
    lang,
    normalizedSelectedState,
    savedFilterSlugs,
    scope,
  ]);

  const hasActiveFilter = scope !== "all" || category !== "all" || query.trim().length > 0;

  const handleResetFilters = () => {
    setQuery("");
    setScope("all");
    setCategory("all");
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

  // Deterministic top-right badge label (zero post-hydration text swap or layout jump)
  const statusPillText = copy.officialPortalsPill;

  return (
    <div className="mm-schemes-root" data-lang={lang}>
      <div className="app-viewport">
        <div className="edge-mask-bottom" aria-hidden="true" />

        {/* Solid Pinned Top Bar (outside scroll container — zero row bleed or overlap) */}
        <header ref={topBarRef} className="top-bar">
          <button
            type="button"
            onClick={handleBack}
            onMouseMove={handleSheenMove}
            onMouseLeave={handleSheenLeave}
            className="circle-btn lg sheen"
            aria-label="Back"
          >
            <ChevronLeft className="size-5" />
          </button>

          <div ref={topTitleRef} className="top-center-title">
            {copy.title}
          </div>

          <div className="top-right-group">
            <div ref={liveBadgeRef} className="live-badge lg tabular">
              <span className="live-pulse" aria-hidden="true" />
              <span>{statusPillText}</span>
            </div>

            <div ref={menuWrapRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                onMouseMove={handleSheenMove}
                onMouseLeave={handleSheenLeave}
                className="circle-btn lg sheen"
                aria-label="More options"
                aria-expanded={menuOpen}
              >
                <Ellipsis className="size-5" />
              </button>

              {/* Floating Context Popover (Scheme Utilities ONLY — ZERO Theme/Language Switchers) */}
              <div role="menu" className={`popover${menuOpen ? " open" : ""}`}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setFinderOpen(true);
                  }}
                  className="pop-item"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="size-4" style={{ color: "var(--emerald)" }} />
                    <span>{copy.menuCheckEligibility}</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setCategory("saved");
                    setScope("all");
                  }}
                  className="pop-item"
                >
                  <span className="flex items-center gap-2">
                    <Bookmark className="size-4" style={{ color: "var(--emerald)" }} />
                    <span>{copy.savedCat}</span>
                  </span>
                  {savedSlugs.length > 0 && (
                    <span className="tiny-tag new tabular">{savedSlugs.length}</span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setScope("all");
                    setShowStatePortals(true);
                    window.setTimeout(() => {
                      portalsSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                    }, 80);
                  }}
                  className="pop-item"
                >
                  <span className="flex items-center gap-2">
                    <Globe className="size-4" style={{ color: "var(--emerald)" }} />
                    <span>{copy.otherStatePortalsTitle}</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    helplineSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="pop-item"
                >
                  <span className="flex items-center gap-2">
                    <Phone className="size-4" style={{ color: "var(--emerald)" }} />
                    <span>{copy.kisanHelplineTitle}</span>
                  </span>
                </button>

                <div className="pop-div" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    handleResetSaved();
                  }}
                  className="pop-item"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <span className="flex items-center gap-2">
                    <RotateCcw className="size-4" />
                    <span>{copy.menuResetSaved}</span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Real Scrollable Viewport Container */}
        <main ref={scrollAreaRef} className="scroll-area no-scrollbar">
          <div className="scroll-inner">
            {/* Large Header (1 clean line subtitle, no side badge wrap) */}
            <div className="large-header">
              <h1 className="large-title">{copy.title}</h1>
              <p className="large-sub">{copy.subtitle(selectedStateName)}</p>
            </div>

            {/* Deep Forest Emerald Hero Wallet Card */}
            <section
              className="hero-card sheen"
              onMouseMove={handleSheenMove}
              onMouseLeave={handleSheenLeave}
              aria-label="Eligibility Finder"
            >
              <div className="hero-top">
                <div className="min-w-0">
                  <div className="hero-brand-line">
                    <LogoMark className="size-5 rounded-[5px]" priority />
                    <span>{copy.heroBrand}</span>
                  </div>
                  <h2 className="hero-title">{copy.heroTitle}</h2>
                  <p className="hero-desc">{copy.heroDesc(canonicalPartition.primaryTotal)}</p>
                </div>

                <div className="emblem-stack" aria-hidden="true">
                  <div>
                    <SchemeEmblem slug="pm-kisan" category="cash" size={36} />
                  </div>
                  <div>
                    <SchemeEmblem slug="namo-shetkari" category="cash" size={36} />
                  </div>
                  <div>
                    <SchemeEmblem slug="kcc" category="loans" size={36} />
                  </div>
                </div>
              </div>

              <div className="hero-footer">
                <span className="hero-meta tabular">
                  {copy.heroMeta(
                    canonicalPartition.primaryTotal,
                    canonicalPartition.otherPortals.length,
                  )}
                </span>
                <button type="button" onClick={() => setFinderOpen(true)} className="hero-cta">
                  <span>{copy.heroCta}</span>
                  <ArrowRight className="size-3.5 stroke-[2.5]" />
                </button>
              </div>
            </section>

            {/* Sticky Scope Segmented Control (solid backing plate flush under pinned top-bar) */}
            <div ref={stickyScopeRef} className="sticky-scope-wrap">
              <div className="flex items-center gap-2">
                <div
                  ref={segTrackRef}
                  role="tablist"
                  aria-label="Scheme scope"
                  onPointerDown={handleSegmentPointerDown}
                  onPointerMove={handleSegmentPointerMove}
                  onPointerUp={handleSegmentPointerEnd}
                  onPointerCancel={handleSegmentPointerEnd}
                  onKeyDown={handleSegmentKeyDown}
                  className="scope-pill flex-1"
                >
                  <div ref={segThumbRef} aria-hidden="true" className="seg-thumb" />
                  {(
                    [
                      {
                        id: "all" as const,
                        label: copy.allScope,
                        count: canonicalPartition.primaryTotal,
                      },
                      {
                        id: "central" as const,
                        label: copy.centralScope,
                        count: canonicalPartition.central.length,
                      },
                      {
                        id: "state" as const,
                        label: selectedStateName,
                        count: canonicalPartition.selectedState.length,
                      },
                    ] as const
                  ).map((item, idx) => (
                    <button
                      key={item.id}
                      ref={(el) => {
                        segBtnRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={scope === item.id}
                      onClick={() => setScope(item.id)}
                      className={`seg-btn${scope === item.id ? " active" : ""}`}
                    >
                      <span>{item.label}</span>
                      <span className="seg-count tabular">{item.count}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setStateDialogOpen(true)}
                  aria-label={copy.changeState}
                  title={copy.changeState}
                  className="circle-btn lg"
                  style={{ width: 44, height: 44, color: "var(--emerald)" }}
                >
                  <MapPin className="size-4" />
                </button>
              </div>
            </div>

            {/* Unstuck Horizontal Category Pill Strip */}
            <div className="cat-strip no-scrollbar" data-no-tab-swipe role="tablist">
              <button
                type="button"
                role="tab"
                onClick={() => setCategory("all")}
                className={`cat-pill${category === "all" ? " active" : ""}`}
              >
                {copy.allCat}
              </button>

              <button
                type="button"
                role="tab"
                onClick={() => setCategory("saved")}
                className={`cat-pill tabular${category === "saved" ? " active" : ""}`}
              >
                <Bookmark className={`size-3.5 ${category === "saved" ? "fill-current" : ""}`} />
                <span>
                  {savedSlugs.length > 0
                    ? `${copy.savedCat} (${savedSlugs.length})`
                    : copy.savedCat}
                </span>
              </button>

              {activeCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  onClick={() => setCategory(cat.id)}
                  className={`cat-pill${category === cat.id ? " active" : ""}`}
                >
                  <CategoryGlyph id={cat.id} />
                  <span>{cat.label[lang]}</span>
                </button>
              ))}
            </div>

            {/* Active Filter Count & Reset Bar */}
            {hasActiveFilter && (
              <div className="sec-head" style={{ paddingBottom: 10 }}>
                <span className="tabular">
                  {copy.filteredCount(primarySchemes.length, canonicalPartition.primaryTotal)}
                </span>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  style={{ color: "var(--emerald)", fontWeight: 700 }}
                >
                  {copy.resetFilters}
                </button>
              </div>
            )}

            {/* Dynamic Lists */}
            {primarySchemes.length === 0 && otherStatePortals.length === 0 ? (
              <div className="glass-group" style={{ padding: "32px 20px", textAlign: "center" }}>
                <div style={{ fontSize: 15.5, fontWeight: 700 }}>
                  {category === "saved" ? copy.noSavedTitle : copy.noMatchesTitle}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: "var(--ink-secondary)",
                    margin: "4px 0 14px",
                  }}
                >
                  {category === "saved" ? copy.noSavedBody : copy.noMatchesBody}
                </div>
                <button type="button" onClick={handleResetFilters} className="call-pill">
                  {copy.resetFilters}
                </button>
              </div>
            ) : (
              <>
                {primarySchemes.length > 0 && (
                  <>
                    <div className="sec-head">
                      <span>{category === "saved" ? copy.savedCat : copy.title}</span>
                      <span className="tabular">{primarySchemes.length}</span>
                    </div>
                    <div className="glass-group">
                      {primarySchemes.map((scheme) => (
                        <SchemeListRow
                          key={scheme.slug}
                          scheme={scheme}
                          lang={lang}
                          saved={isSaved(scheme.slug)}
                          onOpen={handleOpenScheme}
                          onToggleSave={handleToggleSave}
                        />
                      ))}
                    </div>
                  </>
                )}

                {/* Collapsible Other State Portals */}
                {otherStatePortals.length > 0 && (
                  <div ref={portalsSectionRef}>
                    <div className="sec-head">
                      <span>{copy.otherStatePortalsTitle}</span>
                      <span className="tabular">{otherStatePortals.length}</span>
                    </div>
                    <div className="glass-group">
                      <button
                        type="button"
                        aria-expanded={showStatePortals}
                        onClick={() => setShowStatePortals((v) => !v)}
                        className="flex w-full items-center justify-between gap-2.5 px-4 py-3.5 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex items-center" aria-hidden="true">
                            {[
                              { code: "OD", bg: "#0f766e" },
                              { code: "WB", bg: "#2563eb" },
                              { code: "KA", bg: "#d97706" },
                              { code: "TN", bg: "#0891b2" },
                            ].map((st, idx) => (
                              <span
                                key={st.code}
                                className="inline-flex size-6 items-center justify-center rounded-full text-[9px] font-extrabold text-white"
                                style={{
                                  background: st.bg,
                                  marginLeft: idx === 0 ? 0 : -6,
                                  border: "2px solid var(--bg-surface)",
                                }}
                              >
                                {st.code}
                              </span>
                            ))}
                          </div>
                          <span className="truncate text-[14.5px] font-bold">
                            {copy.otherStatePortalsTitle}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tiny-tag tabular">{otherStatePortals.length}</span>
                          <ChevronDown
                            className="size-4 transition-transform duration-200"
                            style={{
                              color: "var(--ink-tertiary)",
                              transform: showStatePortals ? "rotate(180deg)" : "rotate(0deg)",
                            }}
                          />
                        </div>
                      </button>

                      <div className={`acc-grid${showStatePortals ? " open" : ""}`}>
                        <div className="acc-inner">
                          {otherStatePortals.map((portal) => (
                            <button
                              key={portal.slug}
                              type="button"
                              onClick={() => handleOpenScheme(portal)}
                              className="portal-row"
                            >
                              <StatePortalCrest stateCode={portal.stateCode} size={36} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[14px] font-semibold">
                                  {formatCompactCardTitle(portal, lang)}
                                </div>
                              </div>
                              <span className="official-pill">{copy.officialPortalBadge}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Kisan Helpline Card */}
                <div ref={helplineSectionRef} className="glass-group helpline-card">
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-bold">{copy.kisanHelplineTitle}</div>
                    <div
                      className="tabular mt-0.5 text-[12px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {copy.kisanHelplineSub}
                    </div>
                  </div>
                  <a
                    href="tel:18001801551"
                    onClick={() =>
                      track("scheme_portal_clicked", { label: "kisan-helpline-18001801551" })
                    }
                    className="call-pill"
                  >
                    {copy.callBtn}
                  </a>
                </div>
              </>
            )}
          </div>
        </main>
      </div>

      {/* Portalled Floating Action Toast Pill */}
      {toastMessage &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="mm-schemes-portal" data-lang={lang}>
            <div role="status" aria-live="polite" className="mm-action-toast lg">
              <span
                className="flex size-4.5 items-center justify-center rounded-full"
                style={{ background: "var(--emerald)", color: "var(--emerald-ink)" }}
              >
                <Check className="size-3 stroke-[3]" />
              </span>
              <span>{toastMessage}</span>
            </div>
          </div>,
          document.body,
        )}

      {/* Portalled Floating Search Island + Morphing Search Bar (ABOVE real BottomNav!) */}
      {!hasBlockingSheet &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="mm-schemes-portal" data-lang={lang}>
            <button
              type="button"
              onClick={() => {
                setSearchExpanded(true);
                window.setTimeout(() => searchInputRef.current?.focus(), 80);
              }}
              aria-label={copy.searchPlaceholder}
              className={`search-island lg${searchExpanded ? " hidden-search" : ""}`}
            >
              <Search className="size-5" />
            </button>

            <div
              className={`search-bar-overlay${searchExpanded ? " open" : ""}`}
              aria-hidden={!searchExpanded}
              style={keyboardLiftPx > 0 ? { bottom: `${keyboardLiftPx + 12}px` } : undefined}
            >
              <div className="suggest-chips no-scrollbar">
                {SEARCH_SUGGESTIONS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setQuery(chip)}
                    className="suggest-chip lg"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="search-row">
                <div className="search-field lg">
                  <Search className="size-4.5 shrink-0" style={{ color: "var(--ink-tertiary)" }} />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    autoComplete="off"
                  />
                  {query.trim() && (
                    <span className="search-count tabular">{primarySchemes.length}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (query) {
                      setQuery("");
                    } else {
                      setSearchExpanded(false);
                    }
                  }}
                  aria-label={copy.cancel}
                  className="search-cancel lg"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Portalled Floating Multi-Sheet Scheme Guide Stack (ABOVE BottomNav!) */}
      <SchemeGuideSheetStack
        stack={sheetStack}
        allSchemes={catalogSchemes}
        userStateCode={normalizedSelectedState}
        lang={lang}
        isSaved={isSaved}
        onToggleSave={handleToggleSave}
        onPushScheme={handlePushScheme}
        onPop={() => setSheetStack((prev) => prev.slice(0, -1))}
        onCloseAll={() => setSheetStack([])}
        onToast={showToast}
      />

      {/* Portalled 2-Step Eligibility Finder Sheet (ABOVE BottomNav!) */}
      <EligibilityFinderSheet
        open={finderOpen}
        lang={lang}
        defaultStateCode={normalizedSelectedState}
        schemes={catalogSchemes}
        onClose={() => setFinderOpen(false)}
        onSelectScheme={handleOpenScheme}
      />

      {/* State & UT Picker Dialog */}
      <Dialog open={stateDialogOpen} onOpenChange={setStateDialogOpen}>
        <DialogContent className="max-h-[82vh] max-w-md overflow-hidden rounded-3xl p-0">
          <DialogHeader className="border-b border-border/70 px-4 py-3.5">
            <DialogTitle className="text-[16px] font-bold">{copy.selectStateTitle}</DialogTitle>
          </DialogHeader>
          <div className="p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={stateSearch}
                onChange={(e) => setStateSearch(e.target.value)}
                placeholder={copy.searchStatePlaceholder}
                className="h-10 w-full rounded-xl border border-border/80 bg-muted/35 pl-9 pr-3 text-[13.5px] focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="mt-3 max-h-[54vh] space-y-3 overflow-y-auto pr-1">
              {statesList.length > 0 && (
                <div>
                  <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {copy.statesHeading}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {statesList.map((st) => {
                      const active = normalizedSelectedState === st.code;
                      return (
                        <button
                          key={st.code}
                          type="button"
                          onClick={() => {
                            setSelectedStateCode(st.code);
                            setScope("state");
                            setStateDialogOpen(false);
                          }}
                          className={`flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium ${
                            active
                              ? "bg-emerald-600/15 font-semibold text-emerald-700 dark:text-emerald-300"
                              : "hover:bg-muted"
                          }`}
                        >
                          <span className="truncate">{st.name[lang]}</span>
                          {active && <Check className="size-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {utsList.length > 0 && (
                <div>
                  <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {copy.utsHeading}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {utsList.map((st) => {
                      const active = normalizedSelectedState === st.code;
                      return (
                        <button
                          key={st.code}
                          type="button"
                          onClick={() => {
                            setSelectedStateCode(st.code);
                            setScope("state");
                            setStateDialogOpen(false);
                          }}
                          className={`flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium ${
                            active
                              ? "bg-emerald-600/15 font-semibold text-emerald-700 dark:text-emerald-300"
                              : "hover:bg-muted"
                          }`}
                        >
                          <span className="truncate">{st.name[lang]}</span>
                          {active && <Check className="size-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
