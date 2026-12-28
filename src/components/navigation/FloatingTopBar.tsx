import { useQueryClient } from "@tanstack/react-query";
import { useCanGoBack, useRouter, useRouterState } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useTabNav } from "@/components/app-shell";
import { FestivalAccent } from "@/components/FestivalAccent";
import {
  IosBack,
  IosBell,
  IosBookmark,
  IosBookmarkFill,
  IosPlus,
  IosRefresh,
  IosSettings,
  IosShare,
  IosTrash,
} from "@/components/navigation/IosIcons";
import { navBridge, useNavBridge } from "@/components/navigation/NavContext";
import { showIosToast } from "@/components/ui/IosToast";
import { MAIN_PAGER_TABS } from "@/hooks/useTabSwipeNavigation";
import { resolveFallbackParentPath } from "@/lib/apk-back-navigation";
import type { Lang } from "@/lib/crops";
import { formatFestivalGreeting, useActiveFestival } from "@/lib/festivals";
import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";

function isDedicatedHeaderRoute(pathname: string): boolean {
  const norm = pathname.replace(/\/+$/, "") || "/";
  return (
    norm === "/schemes" ||
    norm.startsWith("/schemes/") ||
    norm === "/weather" ||
    norm.startsWith("/weather/")
  );
}

function computeFallbackGreeting(lang: Lang, fullName?: string | null): string {
  const hour24 = new Date().getHours();
  const firstName =
    fullName?.trim().split(/\s+/)[0] ||
    (lang === "mr" ? "शेतकरी" : lang === "hi" ? "किसान" : "Farmer");

  let prefix: string;
  if (lang === "mr") {
    prefix = hour24 < 12 ? "शुभ सकाळ" : hour24 < 17 ? "नमस्कार" : "शुभ संध्याकाळ";
  } else if (lang === "hi") {
    prefix = hour24 < 12 ? "सुप्रभात" : hour24 < 17 ? "नमस्ते" : "शुभ संध्या";
  } else {
    prefix = hour24 < 12 ? "Good morning" : hour24 < 17 ? "Good afternoon" : "Good evening";
  }
  return `${prefix}, ${firstName}`;
}

export const FloatingTopBar = memo(function FloatingTopBar() {
  const { t, lang } = useLang();
  const { profile } = useSession();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const queryClient = useQueryClient();
  const { activePagerTabIndex } = useTabNav();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navState = useNavBridge();
  const activeFestival = useActiveFestival();

  const [refreshSpinning, setRefreshSpinning] = useState(false);
  const spinTimerRef = useRef<number>(0);
  const headerRef = useRef<HTMLElement | null>(null);

  const normPath = pathname.replace(/\/+$/, "") || "/";
  const hidden = isDedicatedHeaderRoute(normPath);

  // Derive active route SYNCHRONOUSLY from `pathname` first so leaving /profile -> /settings
  // NEVER flashes "Profile" in the top bar for even a single frame.
  const isMainPath = (MAIN_PAGER_TABS as readonly string[]).includes(normPath);
  const isInPager = isMainPath && activePagerTabIndex !== null && activePagerTabIndex !== undefined;
  const activeTabPath = isInPager ? (MAIN_PAGER_TABS[activePagerTabIndex] ?? normPath) : normPath;

  const isHomeRoot = activeTabPath === "/home";
  const isMarketsRoot = activeTabPath === "/crops";
  const isDiagnoseRoot = activeTabPath === "/diagnose";
  const isLinkRoot = activeTabPath === "/link";
  const isProfileRoot = activeTabPath === "/profile";
  const isSubRoute =
    !isHomeRoot && !isMarketsRoot && !isDiagnoseRoot && !isLinkRoot && !isProfileRoot;

  const triggerSpin = useCallback(() => {
    setRefreshSpinning(false);
    window.requestAnimationFrame(() => {
      setRefreshSpinning(true);
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = window.setTimeout(() => {
        spinTimerRef.current = 0;
        setRefreshSpinning(false);
      }, 560);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const handleRefresh = useCallback(() => {
    triggerSpin();
    const customHandler = isMarketsRoot
      ? navBridge.getHandler("marketsRefresh")
      : navBridge.getHandler("homeRefresh");
    if (customHandler) {
      void customHandler();
    } else {
      void queryClient.invalidateQueries();
    }
    showIosToast(
      lang === "mr"
        ? "ताजे बाजारभाव अपडेट होत आहेत"
        : lang === "hi"
          ? "ताज़ा भाव अपडेट हो रहे हैं"
          : "Refreshing live rates…",
      { variant: "loading", durationMs: 1800 },
    );
  }, [isMarketsRoot, lang, queryClient, triggerSpin]);

  const handleBack = useCallback(() => {
    if (canGoBack) {
      router.history.back();
      return;
    }
    const fallback = resolveFallbackParentPath(normPath) ?? "/home";
    void router.navigate({ to: fallback });
  }, [canGoBack, normPath, router]);

  const scrollActiveToTop = useCallback(() => {
    if (isInPager && activePagerTabIndex !== null) {
      const panels = document.querySelectorAll<HTMLElement>(".mm-tab-panel");
      const panel = panels[activePagerTabIndex];
      if (panel && panel.scrollTop > 12) {
        panel.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    if (window.scrollY > 12) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [activePagerTabIndex, isInPager]);

  // Synchronous title resolution from pathname (zero flash during route transitions)
  const firstName =
    profile?.full_name?.trim().split(/\s+/)[0] ||
    (lang === "mr" ? "शेतकरी" : lang === "hi" ? "किसान" : "Farmer");
  const homeGreetingText = activeFestival
    ? formatFestivalGreeting(activeFestival, lang, firstName)
    : (navState.homeGreeting ?? computeFallbackGreeting(lang, profile?.full_name));

  let sectionTitle = "";
  if (isMarketsRoot) {
    sectionTitle = t("markets");
  } else if (isDiagnoseRoot) {
    sectionTitle = t("diagnose");
  } else if (isLinkRoot) {
    sectionTitle = t("mitraLink");
  } else if (isProfileRoot) {
    sectionTitle = t("profile");
  }

  let subRouteTitle = "MarketMitra";
  if (isSubRoute) {
    if (navState.detailNav && navState.detailNav.pathname === normPath) {
      subRouteTitle = navState.detailNav.title;
    } else if (normPath === "/markets" || normPath.startsWith("/markets/")) {
      subRouteTitle = t("compareMarkets");
    } else if (normPath.startsWith("/market/")) {
      const rawId = normPath.slice("/market/".length);
      try {
        subRouteTitle = decodeURIComponent(rawId) || t("markets");
      } catch {
        subRouteTitle = t("markets");
      }
    } else if (normPath === "/settings") {
      subRouteTitle = t("settings");
    } else if (normPath === "/notifications") {
      subRouteTitle = t("notificationsTitle");
    } else if (normPath === "/predict") {
      subRouteTitle = t("pricePrediction");
    } else if (normPath === "/feedback") {
      subRouteTitle = t("helpAndFeedback");
    }
  }

  // Toggle pinned opaque-on-scroll header backing cleanly via DOM ref inside rAF (ZERO setState!)
  useEffect(() => {
    if (hidden) return;

    let rafId = 0;

    const getScrollContainer = (): HTMLElement | Window => {
      if (isInPager && activePagerTabIndex !== null) {
        const panels = document.querySelectorAll<HTMLElement>(".mm-tab-panel");
        const panel = panels[activePagerTabIndex];
        if (panel) return panel;
      }
      return window;
    };

    const syncChrome = () => {
      rafId = 0;
      const container = getScrollContainer();
      const y = container instanceof Window ? container.scrollY : container.scrollTop;
      const isScrolled = y > 6;
      if (headerRef.current) {
        headerRef.current.classList.toggle("scrolled", isScrolled);
      }
    };

    const scheduleSync = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncChrome);
      }
    };

    const container = getScrollContainer();
    syncChrome();
    container.addEventListener("scroll", scheduleSync, { passive: true });

    return () => {
      container.removeEventListener("scroll", scheduleSync);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [activePagerTabIndex, hidden, isInPager, normPath]);

  if (hidden || typeof document === "undefined") {
    return null;
  }

  const detailActions =
    isSubRoute && navState.detailNav && navState.detailNav.pathname === normPath
      ? navState.detailNav
      : null;

  const listLabel = lang === "mr" ? "यादी" : lang === "hi" ? "लिस्ट" : "List";

  const isMarketSubRoute = normPath === "/markets" || normPath.startsWith("/market/");

  return createPortal(
    <header
      ref={headerRef}
      className={`mm-nav-top${isMarketSubRoute ? " mm-nav-top-market" : ""}`}
      data-no-tab-swipe="true"
    >
      {/* LEFT SLOT */}
      {isHomeRoot ? (
        <button
          type="button"
          onClick={scrollActiveToTop}
          aria-label={homeGreetingText}
          className={`mm-glass-pill mm-nav-glass${activeFestival ? " mm-festival-pill" : ""}`}
        >
          {activeFestival && <FestivalAccent badgeType={activeFestival.badgeType} />}
          <span className="mm-nav-pill-text">{homeGreetingText}</span>
        </button>
      ) : isSubRoute ? (
        <button
          type="button"
          onClick={handleBack}
          aria-label={t("backAction")}
          className="mm-glass-btn mm-nav-glass"
        >
          <IosBack />
        </button>
      ) : (
        <button type="button" onClick={scrollActiveToTop} className="mm-glass-pill mm-nav-glass">
          <span className="mm-nav-pill-text">{sectionTitle}</span>
        </button>
      )}

      {/* CENTER TITLE PILL (Feature & Sub-Pages — synchronous, never flashes wrong tab) */}
      {isSubRoute && (
        <div className="mm-nav-center-pill mm-nav-glass">
          <span>{subRouteTitle}</span>
        </div>
      )}

      {/* RIGHT SLOT */}
      {isHomeRoot ? (
        <button
          type="button"
          onPointerDown={() => {
            void router.preloadRoute({ to: "/notifications" }).catch(() => {});
          }}
          onClick={() => {
            void router.navigate({ to: "/notifications" });
          }}
          aria-label={t("notificationsTitle")}
          className="mm-glass-btn mm-nav-glass"
        >
          <IosBell />
          {navState.homeUnreadCount > 0 && (
            <span className="mm-badge-dot">
              {navState.homeUnreadCount > 9 ? "9+" : navState.homeUnreadCount}
            </span>
          )}
        </button>
      ) : isMarketsRoot ? (
        <button
          type="button"
          onClick={handleRefresh}
          aria-label="Refresh rates"
          className={`mm-glass-btn mm-nav-glass${refreshSpinning ? " mm-spinning" : ""}`}
        >
          <IosRefresh />
        </button>
      ) : isDiagnoseRoot ? (
        <button
          type="button"
          onClick={() => {
            const fn = navBridge.getHandler("diagnoseNewScan");
            if (fn) {
              fn();
            } else {
              showIosToast(
                lang === "mr"
                  ? "पानाचा फोटो निवडा"
                  : lang === "hi"
                    ? "पत्ते की फ़ोटो चुनें"
                    : "Select a leaf photo to scan",
                { variant: "info" },
              );
            }
          }}
          aria-label="New scan"
          className="mm-glass-btn mm-nav-glass"
        >
          <IosPlus />
        </button>
      ) : isLinkRoot ? (
        <div className="mm-nav-group mm-nav-glass">
          <button
            type="button"
            onClick={() => {
              navBridge.getHandler("linkCreateListing")?.();
            }}
            className="mm-ng-btn"
            aria-label="Create listing"
          >
            <IosPlus />
            <span>{listLabel}</span>
          </button>
          <span className="mm-ng-div" aria-hidden="true" />
          <button
            type="button"
            onClick={() => {
              navBridge.getHandler("linkOpenAlerts")?.();
            }}
            className="mm-ng-btn"
            aria-label="Notifications"
          >
            <IosBell />
            {navState.linkUnreadCount > 0 && (
              <span className="mm-badge-dot">
                {navState.linkUnreadCount > 9 ? "9+" : navState.linkUnreadCount}
              </span>
            )}
          </button>
        </div>
      ) : isProfileRoot ? (
        <button
          type="button"
          onPointerDown={() => {
            void router.preloadRoute({ to: "/settings" }).catch(() => {});
          }}
          onClick={() => {
            void router.navigate({ to: "/settings" });
          }}
          aria-label={t("settings")}
          className="mm-glass-btn mm-nav-glass"
        >
          <IosSettings />
        </button>
      ) : detailActions?.onClearAll ? (
        <button
          type="button"
          onClick={detailActions.onClearAll}
          aria-label="Clear all"
          className="mm-glass-btn mm-nav-glass destructive"
        >
          <IosTrash />
        </button>
      ) : detailActions?.onRefresh && !detailActions.onShare && !detailActions.onBookmark ? (
        <button
          type="button"
          onClick={() => {
            triggerSpin();
            detailActions.onRefresh?.();
          }}
          aria-label="Refresh"
          className={`mm-glass-btn mm-nav-glass${refreshSpinning ? " mm-spinning" : ""}`}
        >
          <IosRefresh />
        </button>
      ) : detailActions?.onShare && !detailActions.onBookmark ? (
        <button
          type="button"
          onClick={detailActions.onShare}
          aria-label="Share"
          className="mm-glass-btn mm-nav-glass"
        >
          <IosShare />
        </button>
      ) : detailActions && (detailActions.onShare || detailActions.onBookmark) ? (
        <div className="mm-nav-group mm-nav-glass">
          {detailActions.onShare && (
            <button
              type="button"
              onClick={detailActions.onShare}
              aria-label="Share"
              className="mm-ng-btn"
            >
              <IosShare />
            </button>
          )}
          {detailActions.onShare && detailActions.onBookmark && (
            <span className="mm-ng-div" aria-hidden="true" />
          )}
          {detailActions.onBookmark && (
            <button
              type="button"
              onClick={detailActions.onBookmark}
              aria-label="Bookmark"
              aria-pressed={Boolean(detailActions.bookmarked)}
              className={`mm-ng-btn${detailActions.bookmarked ? " saved" : ""}`}
            >
              {detailActions.bookmarked ? <IosBookmarkFill /> : <IosBookmark />}
            </button>
          )}
        </div>
      ) : (
        <span aria-hidden="true" style={{ width: 40, height: 40, pointerEvents: "none" }} />
      )}
    </header>,
    document.body,
  );
});
