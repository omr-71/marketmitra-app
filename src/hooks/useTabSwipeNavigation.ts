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
const PROGRAMMATIC_SETTLE_TIMEOUT_MS = 350;

/**
 * Zero-rerender module-level tracker so Keep-Alive inactive tabs can pause
 * background polling/prefetching without subscribing to activeTabIndex state.
 */
let activePagerPath: MainPagerRoute | null = null;

export function isPagerTabActive(path: MainPagerRoute): boolean {
  return activePagerPath === null || activePagerPath === path;
}

export function getExactMainTabIndex(pathname: string): number {
  return (MAIN_PAGER_TABS as readonly string[]).indexOf(pathname);
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clampTabIndex(index: number): number {
  return Math.max(0, Math.min(TAB_COUNT - 1, index));
}

function markTabAndNeighbors(prev: readonly boolean[], centerIndex: number): boolean[] {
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
 * - Zero JS `touchstart` / `touchmove` / `touchend` drag handlers.
 * - Strict `scroll-behavior: auto` during touch swipes; `behavior: 'smooth'` ONLY on tap.
 * - Instant visual `activeTabIndex` sync via rAF-throttled `scroll` listener
 *   (at most 1 setState per tab crossed — only BottomNav/SideNav re-render).
 * - URL updated via `window.history.replaceState` after snap settles so TanStack
 *   Router never stutters or remounts Keep-Alive panels.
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
  const programmaticTargetRef = useRef<number | null>(null);
  const programmaticTimerRef = useRef<number>(0);

  // Keep module-level active path synced for zero-rerender inactive-tab guards
  if (isMainTabRoute) {
    activePagerPath = MAIN_PAGER_TABS[activeTabIndexRef.current] ?? "/home";
  } else {
    activePagerPath = null;
  }

  // Lazy-mount-once (Keep-Alive): start with active tab mounted immediately
  const [mountedTabs, setMountedTabs] = useState<boolean[]>(() => {
    const initial = routeTabIndex >= 0 ? routeTabIndex : 0;
    return Array.from({ length: TAB_COUNT }, (_, idx) => idx === initial);
  });

  // Immediately mount active tab + adjacent neighbors so swiping never shows blank gaps
  useEffect(() => {
    if (routeTabIndex < 0) return;
    setMountedTabs((prev) => markTabAndNeighbors(prev, routeTabIndex));
  }, [routeTabIndex]);

  // Mount remaining tabs once during idle time so all 5 stay Keep-Alive
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const mountRemaining = () => {
      if (cancelled) return;
      setMountedTabs((prev) =>
        prev.every(Boolean) ? prev : Array.from({ length: TAB_COUNT }, () => true),
      );
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(mountRemaining, { timeout: 1000 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timer = window.setTimeout(mountRemaining, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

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

  const finishProgrammaticScroll = useCallback(
    (targetIndex: number) => {
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = 0;
      }
      const el = pagerRef.current;
      if (el) {
        if (el.clientWidth > 0) {
          const expectedLeft = targetIndex * el.clientWidth;
          if (Math.abs(el.scrollLeft - expectedLeft) > 2) {
            el.scrollTo({ left: expectedLeft, behavior: "instant" });
          }
        }
        el.style.scrollSnapType = "";
      }
      programmaticTargetRef.current = null;
      syncUrlToTab(targetIndex);
    },
    [syncUrlToTab],
  );

  // Align pager on initial load, returning from a sub-route, or external router navigation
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

    if (!el || el.clientWidth <= 0) return;

    const targetLeft = resolvedIndex * el.clientWidth;
    const currentSnapped = clampTabIndex(Math.round(el.scrollLeft / el.clientWidth));

    if (!hasInitializedScrollRef.current || returningFromSubRoute) {
      hasInitializedScrollRef.current = true;
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = 0;
      }
      programmaticTargetRef.current = null;
      el.style.scrollSnapType = "";
      el.scrollTo({ left: targetLeft, behavior: "instant" });
      return;
    }

    if (currentSnapped !== resolvedIndex && programmaticTargetRef.current === null) {
      el.scrollTo({
        left: targetLeft,
        behavior: prefersReducedMotion() ? "instant" : "smooth",
      });
    }
  }, [isMainTabRoute, routeTabIndex]);

  // Instant rAF-throttled activeTabIndex sync + settled replaceState URL sync + resize alignment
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
      if (!isMainTabRouteRef.current) return;
      const width = el.clientWidth;
      if (width <= 0) return;

      const snapped = clampTabIndex(Math.round(el.scrollLeft / width));

      if (programmaticTargetRef.current !== null) {
        const target = programmaticTargetRef.current;
        if (snapped === target) {
          finishProgrammaticScroll(target);
        }
        return;
      }

      if (snapped !== activeTabIndexRef.current) {
        activeTabIndexRef.current = snapped;
        activePagerPath = MAIN_PAGER_TABS[snapped] ?? "/home";
        setActiveTabIndex(snapped);
        setMountedTabs((prev) => markTabAndNeighbors(prev, snapped));
      }
      syncUrlToTab(snapped);
    };

    const onScroll = () => {
      if (!isMainTabRouteRef.current) return;

      // 1. Instant visual activeTabIndex update via rAF (at most 1 setState per tab crossed)
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (!isMainTabRouteRef.current) return;
          const width = el.clientWidth;
          if (width <= 0) return;

          if (programmaticTargetRef.current !== null) {
            const targetLeft = programmaticTargetRef.current * width;
            if (Math.abs(el.scrollLeft - targetLeft) <= 2) {
              finishProgrammaticScroll(programmaticTargetRef.current);
            }
            return;
          }

          const nextIndex = clampTabIndex(Math.round(el.scrollLeft / width));
          if (nextIndex !== activeTabIndexRef.current) {
            activeTabIndexRef.current = nextIndex;
            activePagerPath = MAIN_PAGER_TABS[nextIndex] ?? "/home";
            setActiveTabIndex(nextIndex);
            setMountedTabs((prev) => markTabAndNeighbors(prev, nextIndex));
          }
        });
      }

      // 2. Debounced fallback for WebViews/Safari without native scrollend
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(onSnapSettled, SCROLL_SETTLE_DEBOUNCE_MS);
    };

    const realignToActive = () => {
      if (!isMainTabRouteRef.current || programmaticTargetRef.current !== null) return;
      const width = el.clientWidth;
      if (width <= 0) return;
      el.scrollLeft = activeTabIndexRef.current * width;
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
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = 0;
      }
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("scrollend", onSnapSettled);
      window.removeEventListener("resize", realignToActive);
      window.removeEventListener("orientationchange", realignToActive);
      resizeObserver?.disconnect();
    };
  }, [finishProgrammaticScroll, syncUrlToTab]);

  /**
   * Shared tap handler for BottomNav / SideNav / TopBar Back.
   * Immediately updates the pill and smoothly scrolls `pagerRef.current` with ZERO
   * router remount or intermediate pill flicker.
   */
  const goToTab = useCallback(
    (targetIndex: number): boolean => {
      if (!isMainTabRouteRef.current) return false;
      const targetRoute = MAIN_PAGER_TABS[targetIndex];
      const el = pagerRef.current;
      if (!targetRoute || !el || el.clientWidth <= 0) return false;

      const currentSnapped = clampTabIndex(Math.round(el.scrollLeft / el.clientWidth));
      setMountedTabs((prev) => markTabAndNeighbors(prev, targetIndex));
      activeTabIndexRef.current = targetIndex;
      activePagerPath = targetRoute;
      setActiveTabIndex(targetIndex);

      const targetLeft = targetIndex * el.clientWidth;
      if (Math.abs(el.scrollLeft - targetLeft) <= 2) {
        finishProgrammaticScroll(targetIndex);
        return true;
      }

      if (prefersReducedMotion()) {
        el.scrollTo({ left: targetLeft, behavior: "instant" });
        finishProgrammaticScroll(targetIndex);
        return true;
      }

      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      programmaticTargetRef.current = targetIndex;

      // Temporarily relax snap during multi-tab glides so snap-always never blocks scrollTo
      if (Math.abs(targetIndex - currentSnapped) > 1) {
        el.style.scrollSnapType = "none";
      }

      el.scrollTo({
        left: targetLeft,
        behavior: "smooth",
      });

      programmaticTimerRef.current = window.setTimeout(() => {
        finishProgrammaticScroll(targetIndex);
      }, PROGRAMMATIC_SETTLE_TIMEOUT_MS);

      return true;
    },
    [finishProgrammaticScroll],
  );

  return {
    pagerRef,
    isMainTabRoute,
    activeTabIndex: isMainTabRoute ? activeTabIndex : null,
    mountedTabs,
    goToTab,
  };
}
