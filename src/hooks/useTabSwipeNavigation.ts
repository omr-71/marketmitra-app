import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { track } from "@/lib/analytics";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export const MAIN_PAGER_TABS = [
  "/home",
  "/crops",
  "/diagnose",
  "/link",
  "/profile",
] as const;

export type MainPagerRoute = (typeof MAIN_PAGER_TABS)[number];

const TAB_COUNT = MAIN_PAGER_TABS.length;
const SCROLL_SETTLE_DEBOUNCE_MS = 120;
const ADJACENT_PREMOUNT_DELAY_MS = 1500;

/**
 * Zero-rerender module-level tracker so Keep-Alive inactive tabs can pause
 * background polling/prefetching without subscribing to activeTabIndex state.
 */
let activePagerPath: MainPagerRoute | null = null;
let activeGoToTabHandler: ((index: number) => boolean) | null = null;

export function isPagerTabActive(path: MainPagerRoute): boolean {
  return activePagerPath === null || activePagerPath === path;
}

export function triggerPagerGoHome(): boolean {
  return activeGoToTabHandler ? activeGoToTabHandler(0) : false;
}

export function getExactMainTabIndex(pathname: string): number {
  return (MAIN_PAGER_TABS as readonly string[]).indexOf(pathname);
}

function clampTabIndex(index: number): number {
  return Math.max(0, Math.min(TAB_COUNT - 1, index));
}

function markTabMounted(prev: readonly boolean[], index: number): boolean[] {
  if (index < 0 || index >= TAB_COUNT || prev[index]) return prev as boolean[];
  const next = [...prev];
  next[index] = true;
  return next;
}

function markNeighborsMounted(prev: readonly boolean[], centerIndex: number): boolean[] {
  let changed = false;
  const next = [...prev];
  for (let delta = -1; delta <= 1; delta += 1) {
    const idx = centerIndex + delta;
    if (idx >= 0 && idx < TAB_COUNT && !next[idx]) {
      next[idx] = true;
      changed = true;
    }
  }
  return changed ? next : (prev as boolean[]);
}

/**
 * Native GPU-compositor 5-tab horizontal scroll-snap pager controller.
 *
 * - Strict Lazy-Mount-On-Demand: cold start mounts ONLY the active tab (zero
 *   downloads or mounts for the other 4 tabs). Immediately adjacent tabs pre-mount
 *   only AFTER the initial page is interactive (`1500ms` + idle) so finger swiping
 *   never shows a blank screen while cold startup stays <1s.
 * - Bottom-Nav Tap (`goToTab`): instant direct jump (`el.scrollLeft = targetLeft`),
 *   NO slide animation across intermediate pages (exact WhatsApp/Instagram behavior).
 * - Finger Swipe: smooth 1-page-per-swipe native `scroll-snap` (`scroll-behavior: auto`,
 *   `scroll-snap-stop: always`), instant rAF BottomNav sync, and `history.replaceState`
 *   URL sync once settled (zero router remounts).
 */
export function useNativeTabPager() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const routeTabIndex = getExactMainTabIndex(pathname);
  const isMainTabRoute = routeTabIndex !== -1;

  const pagerRef = useRef<HTMLDivElement | null>(null);
  const [activeTabIndex, setActiveTabIndex] = useState<number>(() =>
    routeTabIndex >= 0 ? routeTabIndex : 0,
  );
  const activeTabIndexRef = useRef<number>(activeTabIndex);
  const isMainTabRouteRef = useRef<boolean>(isMainTabRoute);
  isMainTabRouteRef.current = isMainTabRoute;

  const hasInitializedScrollRef = useRef(false);
  const wasMainTabRouteRef = useRef(isMainTabRoute);
  const ignoreNextScrollSyncRef = useRef(false);

  // Keep module-level active path synced for zero-rerender inactive-tab guards
  if (isMainTabRoute) {
    activePagerPath = MAIN_PAGER_TABS[activeTabIndexRef.current] ?? "/home";
  } else {
    activePagerPath = null;
  }

  // Strict Lazy-Mount-On-Demand: ONLY mount the initial active tab on cold startup
  const [mountedTabs, setMountedTabs] = useState<boolean[]>(() => {
    const initial = routeTabIndex >= 0 ? routeTabIndex : 0;
    return Array.from({ length: TAB_COUNT }, (_, idx) => idx === initial);
  });

  // Pre-mount ONLY immediately adjacent tabs (`active - 1`, `active + 1`) AFTER page is interactive
  useEffect(() => {
    if (typeof window === "undefined" || !isMainTabRoute) return;
    let cancelled = false;
    let idleId = 0;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const mountAdjacent = () => {
      if (cancelled) return;
      setMountedTabs((prev) => markNeighborsMounted(prev, activeTabIndex));
    };

    const delayTimer = window.setTimeout(() => {
      if (cancelled) return;
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(mountAdjacent, { timeout: 1000 });
      } else {
        mountAdjacent();
      }
    }, ADJACENT_PREMOUNT_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(delayTimer);
      if (idleId) win.cancelIdleCallback?.(idleId);
    };
  }, [activeTabIndex, isMainTabRoute]);

  /**
   * Updates the browser URL cleanly via `window.history.replaceState` with ZERO
   * router re-match, ZERO remount, and ZERO scroll-snap interruption.
   */
  const syncUrlToTab = useCallback((index: number) => {
    if (typeof window === "undefined") return;
    const targetRoute = MAIN_PAGER_TABS[index];
    if (!targetRoute) return;
    activePagerPath = targetRoute;
    if (window.location.pathname !== targetRoute) {
      window.history.replaceState(window.history.state, "", targetRoute);
      track("page_view", { page: targetRoute });
    }
  }, []);

  // Align pager instantaneously on initial load, returning from a sub-route, or external route change
  useIsomorphicLayoutEffect(() => {
    if (!isMainTabRoute) {
      wasMainTabRouteRef.current = false;
      activePagerPath = null;
      return;
    }

    const el = pagerRef.current;
    const returningFromSubRoute = !wasMainTabRouteRef.current;
    wasMainTabRouteRef.current = true;

    const actualBrowserIndex =
      typeof window !== "undefined"
        ? getExactMainTabIndex(window.location.pathname)
        : routeTabIndex;
    const resolvedIndex = actualBrowserIndex >= 0 ? actualBrowserIndex : routeTabIndex;

    activeTabIndexRef.current = resolvedIndex;
    activePagerPath = MAIN_PAGER_TABS[resolvedIndex] ?? "/home";
    setActiveTabIndex(resolvedIndex);
    setMountedTabs((prev) => markTabMounted(prev, resolvedIndex));

    if (!el || el.clientWidth <= 0) return;

    const targetLeft = resolvedIndex * el.clientWidth;
    if (!hasInitializedScrollRef.current || returningFromSubRoute || Math.abs(el.scrollLeft - targetLeft) > 2) {
      hasInitializedScrollRef.current = true;
      ignoreNextScrollSyncRef.current = true;
      el.scrollLeft = targetLeft;
      window.requestAnimationFrame(() => {
        ignoreNextScrollSyncRef.current = false;
      });
    }
  }, [isMainTabRoute, routeTabIndex]);

  // Instant rAF-throttled activeTabIndex sync during swipe + settled replaceState URL sync + resize alignment
  useEffect(() => {
    const el = pagerRef.current;
    if (!el) return;

    let rafId = 0;
    let settleTimer = 0;

    const onSnapSettled = () => {
      if (settleTimer) {
        window.clearTimeout(settleTimer);
        settleTimer = 0;
      }
      if (!isMainTabRouteRef.current || ignoreNextScrollSyncRef.current) return;
      const width = el.clientWidth;
      if (width <= 0) return;

      const snapped = clampTabIndex(Math.round(el.scrollLeft / width));
      if (snapped !== activeTabIndexRef.current) {
        activeTabIndexRef.current = snapped;
        activePagerPath = MAIN_PAGER_TABS[snapped] ?? "/home";
        setActiveTabIndex(snapped);
        setMountedTabs((prev) => markTabMounted(prev, snapped));
      }
      syncUrlToTab(snapped);
    };

    const onScroll = () => {
      if (!isMainTabRouteRef.current || ignoreNextScrollSyncRef.current) return;

      // 1. Instant visual activeTabIndex update via rAF (at most 1 setState per tab crossed)
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (!isMainTabRouteRef.current || ignoreNextScrollSyncRef.current) return;
          const width = el.clientWidth;
          if (width <= 0) return;

          const nextIndex = clampTabIndex(Math.round(el.scrollLeft / width));
          if (nextIndex !== activeTabIndexRef.current) {
            activeTabIndexRef.current = nextIndex;
            activePagerPath = MAIN_PAGER_TABS[nextIndex] ?? "/home";
            setActiveTabIndex(nextIndex);
            setMountedTabs((prev) => markTabMounted(prev, nextIndex));
          }
        });
      }

      // 2. Debounced fallback for WebViews/Safari without native scrollend
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(onSnapSettled, SCROLL_SETTLE_DEBOUNCE_MS);
    };

    const realignToActive = () => {
      if (!isMainTabRouteRef.current) return;
      const width = el.clientWidth;
      if (width <= 0) return;
      ignoreNextScrollSyncRef.current = true;
      el.scrollLeft = activeTabIndexRef.current * width;
      window.requestAnimationFrame(() => {
        ignoreNextScrollSyncRef.current = false;
      });
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("scrollend", onSnapSettled, { passive: true });
    window.addEventListener("resize", realignToActive, { passive: true });
    window.addEventListener("orientationchange", realignToActive, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(realignToActive);
      resizeObserver.observe(el);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (settleTimer) window.clearTimeout(settleTimer);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("scrollend", onSnapSettled);
      window.removeEventListener("resize", realignToActive);
      window.removeEventListener("orientationchange", realignToActive);
      resizeObserver?.disconnect();
    };
  }, [syncUrlToTab]);

  /**
   * Bottom-Nav / Side-Nav tap handler (Exact WhatsApp / Instagram behavior):
   * Instant direct jump (`scrollLeft = targetLeft`) with ZERO slide animation,
   * mounts the target tab on demand if not yet mounted, and syncs URL via replaceState.
   */
  const goToTab = useCallback(
    (targetIndex: number): boolean => {
      if (!isMainTabRouteRef.current) return false;
      const targetRoute = MAIN_PAGER_TABS[targetIndex];
      const el = pagerRef.current;
      if (!targetRoute || !el || el.clientWidth <= 0) return false;

      setMountedTabs((prev) => markTabMounted(prev, targetIndex));
      activeTabIndexRef.current = targetIndex;
      activePagerPath = targetRoute;
      setActiveTabIndex(targetIndex);

      const targetLeft = targetIndex * el.clientWidth;
      ignoreNextScrollSyncRef.current = true;
      el.scrollLeft = targetLeft;
      window.requestAnimationFrame(() => {
        ignoreNextScrollSyncRef.current = false;
      });

      syncUrlToTab(targetIndex);
      return true;
    },
    [syncUrlToTab],
  );

  useEffect(() => {
    activeGoToTabHandler = goToTab;
    return () => {
      if (activeGoToTabHandler === goToTab) {
        activeGoToTabHandler = null;
      }
    };
  }, [goToTab]);

  return {
    pagerRef,
    isMainTabRoute,
    activeTabIndex: isMainTabRoute ? activeTabIndex : null,
    mountedTabs,
    goToTab,
  };
}
