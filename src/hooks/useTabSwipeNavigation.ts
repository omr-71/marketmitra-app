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
const SCROLL_FALLBACK_DEBOUNCE_MS = 120;
const PROGRAMMATIC_SCROLL_LOCK_MS = 580;

export function getExactMainTabIndex(pathname: string): number {
  return (MAIN_PAGER_TABS as readonly string[]).indexOf(pathname);
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
 * - Zero JS `touchstart` / `touchmove` / `touchend` handlers — native scroll-snap
 *   handles 1:1 finger tracking and momentum physics at 60-120fps.
 * - Keeps active + adjacent/visited tabs mounted (Keep-Alive) so swiping shows
 *   both pages side-by-side with zero blank gaps and preserves each tab's vertical scroll.
 * - Syncs URL & BottomNav ONLY after snap settles (`scrollend` + 120ms debounced fallback).
 */
export function useNativeTabPager() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const routeTabIndex = getExactMainTabIndex(pathname);
  const isMainTabRoute = routeTabIndex !== -1;

  const pagerRef = useRef<HTMLDivElement | null>(null);
  const activeIndexRef = useRef<number>(isMainTabRoute ? routeTabIndex : 0);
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

  // Immediately mount active tab + its left/right neighbors so swiping never hits a blank screen
  useEffect(() => {
    if (routeTabIndex < 0) return;
    setMountedTabs((prev) => markTabAndNeighbors(prev, routeTabIndex));
  }, [routeTabIndex]);

  // Mount any remaining tabs once during idle time so all 5 stay Keep-Alive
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

  const clearProgrammaticLock = useCallback(() => {
    if (programmaticTimerRef.current) {
      window.clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = 0;
    }
    programmaticTargetRef.current = null;
  }, []);

  const setProgrammaticLock = useCallback(
    (targetIndex: number) => {
      clearProgrammaticLock();
      programmaticTargetRef.current = targetIndex;
      programmaticTimerRef.current = window.setTimeout(() => {
        programmaticTargetRef.current = null;
        programmaticTimerRef.current = 0;
      }, PROGRAMMATIC_SCROLL_LOCK_MS);
    },
    [clearProgrammaticLock],
  );

  // Sync pager scroll position on initial load, sub-route return, or external route change
  useIsomorphicLayoutEffect(() => {
    if (!isMainTabRoute) {
      wasMainTabRouteRef.current = false;
      return;
    }

    const el = pagerRef.current;
    const returningFromSubRoute = !wasMainTabRouteRef.current;
    wasMainTabRouteRef.current = true;
    activeIndexRef.current = routeTabIndex;

    if (!el || el.clientWidth <= 0) return;

    const targetLeft = routeTabIndex * el.clientWidth;
    const currentSnapped = Math.round(el.scrollLeft / el.clientWidth);

    if (!hasInitializedScrollRef.current || returningFromSubRoute) {
      hasInitializedScrollRef.current = true;
      clearProgrammaticLock();
      el.scrollTo({ left: targetLeft, behavior: "instant" });
      return;
    }

    if (currentSnapped !== routeTabIndex) {
      const instant = prefersReducedMotion();
      if (!instant) {
        setProgrammaticLock(routeTabIndex);
      } else {
        clearProgrammaticLock();
      }
      el.scrollTo({
        left: targetLeft,
        behavior: instant ? "instant" : "smooth",
      });
    }
  }, [isMainTabRoute, routeTabIndex, clearProgrammaticLock, setProgrammaticLock]);

  // Listen ONLY for settled snaps (`scrollend` + 120ms debounced `scroll` fallback) — zero per-pixel setState
  useEffect(() => {
    const el = pagerRef.current;
    if (!el) return;

    let debounceTimer = 0;

    const onSnapSettled = () => {
      if (debounceTimer) {
        window.clearTimeout(debounceTimer);
        debounceTimer = 0;
      }
      if (!isMainTabRouteRef.current) return;
      const width = el.clientWidth;
      if (width <= 0) return;

      const snapped = Math.max(0, Math.min(TAB_COUNT - 1, Math.round(el.scrollLeft / width)));

      if (programmaticTargetRef.current !== null) {
        if (snapped === programmaticTargetRef.current) {
          clearProgrammaticLock();
        }
        return;
      }

      if (snapped !== activeIndexRef.current) {
        activeIndexRef.current = snapped;
        setMountedTabs((prev) => markTabAndNeighbors(prev, snapped));
        const targetRoute = MAIN_PAGER_TABS[snapped];
        if (targetRoute) {
          void router.navigate({ to: targetRoute, replace: true });
        }
      }
    };

    const onScroll = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(onSnapSettled, SCROLL_FALLBACK_DEBOUNCE_MS);
    };

    el.addEventListener("scrollend", onSnapSettled, { passive: true });
    el.addEventListener("scroll", onScroll, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (!isMainTabRouteRef.current) return;
        const width = el.clientWidth;
        if (width <= 0) return;
        el.scrollTo({
          left: activeIndexRef.current * width,
          behavior: "instant",
        });
      });
      resizeObserver.observe(el);
    }

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      clearProgrammaticLock();
      el.removeEventListener("scrollend", onSnapSettled);
      el.removeEventListener("scroll", onScroll);
      resizeObserver?.disconnect();
    };
  }, [router, clearProgrammaticLock]);

  /**
   * Smoothly scrolls the native pager when a BottomNav tab is tapped.
   * Returns `true` if handled in-place by the pager, or `false` if on a sub-route.
   */
  const scrollToMainTab = useCallback(
    (targetIndex: number): boolean => {
      if (!isMainTabRouteRef.current) return false;
      const targetRoute = MAIN_PAGER_TABS[targetIndex];
      const el = pagerRef.current;
      if (!targetRoute || !el || el.clientWidth <= 0) return false;

      if (targetIndex === activeIndexRef.current) {
        return true;
      }

      setMountedTabs((prev) => markTabAndNeighbors(prev, targetIndex));
      activeIndexRef.current = targetIndex;

      const instant = prefersReducedMotion();
      if (!instant) {
        setProgrammaticLock(targetIndex);
      } else {
        clearProgrammaticLock();
      }

      el.scrollTo({
        left: targetIndex * el.clientWidth,
        behavior: instant ? "instant" : "smooth",
      });

      void router.navigate({ to: targetRoute });
      return true;
    },
    [router, setProgrammaticLock, clearProgrammaticLock],
  );

  return {
    pagerRef,
    isMainTabRoute,
    routeTabIndex,
    mountedTabs,
    scrollToMainTab,
  };
}
