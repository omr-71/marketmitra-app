import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";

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
const PROGRAMMATIC_SETTLE_TIMEOUT_MS = 420;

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
 * - Updates visual `activeTabIndex` instantaneously during swipe via a lightweight
 *   `requestAnimationFrame`-throttled scroll listener (at most 1 setState per tab crossed).
 * - Defers URL router sync until snap settles (`scrollend` + 120ms debounce) so
 *   navigation never stutters mid-swipe or cancels smooth tap-scrolling.
 * - Exposes `goToTab(index)` for direct, reliable smooth scroll on BottomNav tap.
 */
export function useNativeTabPager() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const routeTabIndex = getExactMainTabIndex(pathname);
  const isMainTabRoute = routeTabIndex !== -1;

  const pagerRef = useRef<HTMLDivElement | null>(null);
  const [activeTabIndex, setActiveTabIndex] = useState<number>(() =>
    routeTabIndex >= 0 ? routeTabIndex : 0,
  );
  const activeTabIndexRef = useRef<number>(activeTabIndex);
  const pathnameRef = useRef<string>(pathname);
  pathnameRef.current = pathname;
  const isMainTabRouteRef = useRef<boolean>(isMainTabRoute);
  isMainTabRouteRef.current = isMainTabRoute;

  const hasInitializedScrollRef = useRef(false);
  const wasMainTabRouteRef = useRef(isMainTabRoute);
  const programmaticTargetRef = useRef<number | null>(null);
  const programmaticTimerRef = useRef<number>(0);

  // Lazy-mount-once (Keep-Alive): start with active tab mounted immediately
  const [mountedTabs, setMountedTabs] = useState<boolean[]>(() => {
    const initial = routeTabIndex >= 0 ? routeTabIndex : 0;
    return Array.from({ length: TAB_COUNT }, (_, idx) => idx === initial);
  });

  // Immediately mount active tab + adjacent neighbors so swiping never reveals blank gaps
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
      const idleId = win.requestIdleCallback(mountRemaining, { timeout: 900 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timer = window.setTimeout(mountRemaining, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const syncUrlToTab = useCallback(
    (index: number) => {
      const targetRoute = MAIN_PAGER_TABS[index];
      if (!targetRoute || pathnameRef.current === targetRoute) return;
      void router.navigate({ to: targetRoute, replace: true, resetScroll: false });
    },
    [router],
  );

  const finishProgrammaticScroll = useCallback(
    (targetIndex: number) => {
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = 0;
      }
      const el = pagerRef.current;
      if (el) {
        // Restore snap cleanly and ensure exact alignment at target slot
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

  // Sync scroll position on initial load, sub-route return, or external route change (browser Back/Forward, deep link)
  useIsomorphicLayoutEffect(() => {
    if (!isMainTabRoute) {
      wasMainTabRouteRef.current = false;
      return;
    }

    const el = pagerRef.current;
    const returningFromSubRoute = !wasMainTabRouteRef.current;
    wasMainTabRouteRef.current = true;

    if (programmaticTargetRef.current === routeTabIndex) {
      return;
    }

    activeTabIndexRef.current = routeTabIndex;
    setActiveTabIndex(routeTabIndex);

    if (!el || el.clientWidth <= 0) return;

    const targetLeft = routeTabIndex * el.clientWidth;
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

    if (currentSnapped !== routeTabIndex) {
      const instant = prefersReducedMotion();
      if (instant) {
        el.scrollTo({ left: targetLeft, behavior: "instant" });
      } else {
        programmaticTargetRef.current = routeTabIndex;
        if (Math.abs(routeTabIndex - currentSnapped) > 1) {
          el.style.scrollSnapType = "none";
        }
        if (programmaticTimerRef.current) {
          window.clearTimeout(programmaticTimerRef.current);
        }
        programmaticTimerRef.current = window.setTimeout(() => {
          finishProgrammaticScroll(routeTabIndex);
        }, PROGRAMMATIC_SETTLE_TIMEOUT_MS);
        el.scrollTo({ left: targetLeft, behavior: "smooth" });
      }
    }
  }, [isMainTabRoute, routeTabIndex, finishProgrammaticScroll]);

  // Instant rAF-throttled visual sync on scroll + settled URL sync on scrollend/120ms debounce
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
        setActiveTabIndex(snapped);
        setMountedTabs((prev) => markTabAndNeighbors(prev, snapped));
      }
      syncUrlToTab(snapped);
    };

    const onScroll = () => {
      if (!isMainTabRouteRef.current) return;

      // 1. Instant visual activeTabIndex update via rAF (at most once per tab crossed)
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (!isMainTabRouteRef.current) return;
          const width = el.clientWidth;
          if (width <= 0) return;

          const nextIndex = clampTabIndex(Math.round(el.scrollLeft / width));

          // While a programmatic tap scroll is gliding, keep pill locked on target without flickering
          if (programmaticTargetRef.current !== null) {
            if (Math.abs(el.scrollLeft - programmaticTargetRef.current * width) <= 2) {
              finishProgrammaticScroll(programmaticTargetRef.current);
            }
            return;
          }

          if (nextIndex !== activeTabIndexRef.current) {
            activeTabIndexRef.current = nextIndex;
            setActiveTabIndex(nextIndex);
            setMountedTabs((prev) => markTabAndNeighbors(prev, nextIndex));
          }
        });
      }

      // 2. Debounced fallback for WebViews/Safari without native scrollend
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(onSnapSettled, SCROLL_SETTLE_DEBOUNCE_MS);
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("scrollend", onSnapSettled, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (!isMainTabRouteRef.current || programmaticTargetRef.current !== null) return;
        const width = el.clientWidth;
        if (width <= 0) return;
        el.scrollTo({
          left: activeTabIndexRef.current * width,
          behavior: "instant",
        });
      });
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
      resizeObserver?.disconnect();
    };
  }, [finishProgrammaticScroll, syncUrlToTab]);

  /**
   * Shared tap handler for BottomNav / SideNav tabs.
   * Immediately updates the pill and smoothly scrolls the pager without triggering
   * a mid-scroll route commit that could cancel the scroll.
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
      setActiveTabIndex(targetIndex);

      const targetLeft = targetIndex * el.clientWidth;
      if (Math.abs(el.scrollLeft - targetLeft) <= 2) {
        finishProgrammaticScroll(targetIndex);
        return true;
      }

      const instant = prefersReducedMotion();
      if (instant) {
        el.scrollTo({ left: targetLeft, behavior: "instant" });
        finishProgrammaticScroll(targetIndex);
        return true;
      }

      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      programmaticTargetRef.current = targetIndex;

      // Temporarily relax snap during multi-tab programmatic glides so snap-always never traps scrollTo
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
