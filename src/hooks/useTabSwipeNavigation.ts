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
const RELEASE_DURATION_MS = 260;
const RELEASE_TRANSITION = `transform ${RELEASE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
const EDGE_DEAD_ZONE_PX = 36;
const DIRECTION_SLOP_PX = 14;
const VERTICAL_LOCK_RATIO = 0.8;
const HORIZONTAL_LOCK_RATIO = 1.4;
const COMMIT_DISTANCE_RATIO = 0.3;
const COMMIT_VELOCITY_PX_MS = 0.55;
const COMMIT_MIN_FLICK_PX = 48;
const EDGE_DAMPING = 0.25;

/**
 * Direct-DOM driver registered by the bottom navigation pill so both the 5-tab
 * pager track and the active pill update inside the exact same requestAnimationFrame
 * with ZERO React setState calls during drag.
 */
export type BottomPillDriver = {
  setProgress: (floatTabIndex: number, animate: boolean) => void;
};

let activePagerPath: MainPagerRoute | null = null;
let activeGoToTabHandler: ((index: number) => boolean) | null = null;
let bottomPillDriver: BottomPillDriver | null = null;

export function registerBottomPillDriver(driver: BottomPillDriver | null): void {
  bottomPillDriver = driver;
}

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

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isInteractiveSwipeExclusion(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-no-page-swipe], [role="dialog"], [aria-modal="true"]',
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Checks if any ancestor between `target` and `boundary` is an independently
 * scrollable horizontal container (chips, charts, tables) that can still scroll
 * in the direction of `dx` (dx > 0 = finger moving right = scrolling left).
 */
function hasScrollableHorizontalAncestor(
  target: EventTarget | null,
  boundary: HTMLElement,
  dx: number,
): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== boundary) {
    if (node instanceof HTMLElement) {
      const overflowX = window.getComputedStyle(node).overflowX;
      if (
        (overflowX === "auto" || overflowX === "scroll") &&
        node.scrollWidth > node.clientWidth + 2
      ) {
        const canScrollLeft = node.scrollLeft > 1;
        const canScrollRight = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
        if ((dx > 0 && canScrollLeft) || (dx < 0 && canScrollRight)) {
          return true;
        }
      }
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Zero-re-render, GPU-composited 5-tab touch pager controller (WhatsApp physics).
 *
 * - All 5 panels sit side-by-side at `flex: 0 0 100%` (`gap: 0`) inside a single
 *   `translate3d` track (`will-change: transform`) with zero blank white gaps.
 * - During finger drag, BOTH `trackRef` and the bottom-nav pill transform directly
 *   inside the same `requestAnimationFrame` callback (ZERO React setState during drag).
 * - Medium-force WhatsApp commit physics (`|dx| >= 28%` or `|vx| >= 0.45 px/ms` with
 *   `>= 36px` drag), `0.25x` edge rubber-band damping, strict `±1` tab clamp, and
 *   `260ms cubic-bezier(0.22, 1, 0.36, 1)` settle curve.
 * - Bottom-nav icon taps (`goToTab`) jump instantaneously (`transition: none`) to
 *   the tapped tab and pill position without sliding through intermediate tabs.
 */
export function useNativeTabPager() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const routeTabIndex = getExactMainTabIndex(pathname);
  const isMainTabRoute = routeTabIndex !== -1;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [activeTabIndex, setActiveTabIndex] = useState<number>(() =>
    routeTabIndex >= 0 ? routeTabIndex : 0,
  );
  const activeTabIndexRef = useRef<number>(activeTabIndex);
  const isMainTabRouteRef = useRef<boolean>(isMainTabRoute);
  isMainTabRouteRef.current = isMainTabRoute;

  const wasMainTabRouteRef = useRef(isMainTabRoute);
  const settleTimerRef = useRef<number>(0);

  if (isMainTabRoute) {
    activePagerPath = MAIN_PAGER_TABS[activeTabIndexRef.current] ?? "/home";
  } else {
    activePagerPath = null;
  }

  // Mount the active tab immediately on frame 1 for fast cold boot, then mount all
  // remaining tabs right after first paint so neighboring tabs are ALWAYS painted
  // side-by-side with zero blank white gaps when dragging begins.
  const [mountedTabs, setMountedTabs] = useState<boolean[]>(() => {
    const initial = routeTabIndex >= 0 ? routeTabIndex : 0;
    return Array.from({ length: TAB_COUNT }, (_, idx) => idx === initial);
  });

  useEffect(() => {
    if (typeof window === "undefined" || !isMainTabRoute) return;
    let cancelled = false;
    let timerId = 0;

    const rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        setMountedTabs((prev) => (prev.every(Boolean) ? prev : prev.map(() => true)));
      }, 120);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [isMainTabRoute]);

  const applyTrackTransform = useCallback(
    (offsetPx: number, animate: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      track.style.transition = animate ? RELEASE_TRANSITION : "none";
      track.style.transform = `translate3d(${offsetPx}px, 0, 0)`;
    },
    [],
  );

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

  // Align track + bottom pill instantaneously on initial mount, return from sub-route, or external route nav
  useIsomorphicLayoutEffect(() => {
    if (!isMainTabRoute) {
      wasMainTabRouteRef.current = false;
      activePagerPath = null;
      return;
    }

    wasMainTabRouteRef.current = true;
    const actualBrowserIndex =
      typeof window !== "undefined"
        ? getExactMainTabIndex(window.location.pathname)
        : routeTabIndex;
    const resolvedIndex = actualBrowserIndex >= 0 ? actualBrowserIndex : routeTabIndex;

    activeTabIndexRef.current = resolvedIndex;
    activePagerPath = MAIN_PAGER_TABS[resolvedIndex] ?? "/home";
    setActiveTabIndex(resolvedIndex);
    setMountedTabs((prev) => {
      if (prev[resolvedIndex]) return prev;
      const next = [...prev];
      next[resolvedIndex] = true;
      return next;
    });

    const width = viewportRef.current?.clientWidth ?? 0;
    if (width > 0) {
      applyTrackTransform(-resolvedIndex * width, false);
    }
    bottomPillDriver?.setProgress(resolvedIndex, false);
  }, [isMainTabRoute, routeTabIndex, applyTrackTransform]);

  // Direct-DOM GPU touch swipe engine + ResizeObserver alignment
  useEffect(() => {
    const viewport = viewportRef.current;
    const trackEl = trackRef.current;
    if (!viewport || !trackEl) return;

    let rafId = 0;
    let pendingOffsetPx = 0;
    let pendingPillProgress = 0;

    let tracking = false;
    let lock: "undecided" | "horizontal" | "vertical" = "undecided";
    let startIndex = 0;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocityX = 0;
    let currentDx = 0;
    let containerWidth = viewport.clientWidth;
    let touchTarget: EventTarget | null = null;

    const clearSettleTimer = () => {
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = 0;
      }
    };

    const flushFrame = () => {
      rafId = 0;
      trackEl.style.transition = "none";
      trackEl.style.transform = `translate3d(${pendingOffsetPx}px, 0, 0)`;
      bottomPillDriver?.setProgress(pendingPillProgress, false);
    };

    const scheduleFrame = (offsetPx: number, pillProgress: number) => {
      pendingOffsetPx = offsetPx;
      pendingPillProgress = pillProgress;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flushFrame);
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (!isMainTabRouteRef.current) return;
      if (event.touches.length !== 1) {
        tracking = false;
        return;
      }
      if (isInteractiveSwipeExclusion(event.target)) {
        tracking = false;
        return;
      }

      const width = viewport.clientWidth;
      if (width <= 0) return;

      const touch = event.touches[0];
      if (!touch) return;

      // Edge gesture dead-zone: leave left/right 36px strictly to Android system back gesture
      const viewportWidth = window.innerWidth || width;
      if (
        touch.clientX <= EDGE_DEAD_ZONE_PX ||
        touch.clientX >= viewportWidth - EDGE_DEAD_ZONE_PX
      ) {
        tracking = false;
        return;
      }

      clearSettleTimer();

      tracking = true;
      lock = "undecided";
      startIndex = activeTabIndexRef.current;
      containerWidth = width;
      startX = touch.clientX;
      startY = touch.clientY;
      lastX = touch.clientX;
      lastTime = performance.now();
      velocityX = 0;
      currentDx = 0;
      touchTarget = event.target;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking || !isMainTabRouteRef.current) return;
      if (event.touches.length !== 1) {
        tracking = false;
        return;
      }

      const touch = event.touches[0];
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (lock === "undecided") {
        if (Math.max(absDx, absDy) < DIRECTION_SLOP_PX) {
          return;
        }
        if (absDy > absDx * VERTICAL_LOCK_RATIO) {
          lock = "vertical";
          tracking = false;
          return;
        }
        if (absDx > absDy * HORIZONTAL_LOCK_RATIO) {
          if (hasScrollableHorizontalAncestor(touchTarget, viewport, dx)) {
            lock = "vertical";
            tracking = false;
            return;
          }
          lock = "horizontal";
          // Cancel any in-progress transition cleanly when grabbing mid-animation
          trackEl.style.transition = "none";
        } else {
          return;
        }
      }

      if (lock !== "horizontal") return;

      // Prevent vertical scroll wobble once horizontal intent is locked
      if (event.cancelable) {
        event.preventDefault();
      }

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      const instantVx = (touch.clientX - lastX) / dt;
      // Exponentially smoothed flick velocity (px/ms)
      velocityX = velocityX * 0.45 + instantVx * 0.55;
      lastX = touch.clientX;
      lastTime = now;
      currentDx = dx;

      // Apply 0.25x rubber-band edge damping on tab 0 right-drag and tab 4 left-drag,
      // and strictly clamp single-gesture displacement to ±1 tab width.
      let effectiveDx: number;
      if ((startIndex === 0 && dx > 0) || (startIndex === TAB_COUNT - 1 && dx < 0)) {
        effectiveDx = clamp(dx * EDGE_DAMPING, -containerWidth * 0.35, containerWidth * 0.35);
      } else {
        effectiveDx = clamp(dx, -containerWidth, containerWidth);
      }

      const offsetPx = -startIndex * containerWidth + effectiveDx;
      const pillProgress = clamp(
        startIndex - effectiveDx / containerWidth,
        0,
        TAB_COUNT - 1,
      );

      scheduleFrame(offsetPx, pillProgress);
    };

    const finishSwipe = (cancelled: boolean) => {
      const wasHorizontal = lock === "horizontal";
      const wasTracking = tracking;
      tracking = false;
      lock = "undecided";

      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }

      const width = viewport.clientWidth || containerWidth;
      if (width <= 0) return;

      // On touchcancel (e.g. Android stealing the gesture for Back/Home), ALWAYS
      // reset drag state and snap both track and bottom pill cleanly back to activeIndex.
      if (cancelled) {
        currentDx = 0;
        velocityX = 0;
        if (wasHorizontal || wasTracking) {
          const resetIndex = activeTabIndexRef.current;
          applyTrackTransform(-resetIndex * width, true);
          bottomPillDriver?.setProgress(resetIndex, true);
          clearSettleTimer();
          settleTimerRef.current = window.setTimeout(() => {
            clearSettleTimer();
            trackEl.style.transition = "none";
            applyTrackTransform(-activeTabIndexRef.current * width, false);
            bottomPillDriver?.setProgress(activeTabIndexRef.current, false);
          }, RELEASE_DURATION_MS + 20);
        }
        return;
      }

      if (!wasTracking || !wasHorizontal) {
        currentDx = 0;
        velocityX = 0;
        return;
      }

      const absDx = Math.abs(currentDx);
      const absVx = Math.abs(velocityX);

      let targetIndex = startIndex;
      const shouldCommit =
        absDx >= width * COMMIT_DISTANCE_RATIO ||
        (absVx >= COMMIT_VELOCITY_PX_MS && absDx >= COMMIT_MIN_FLICK_PX);

      if (shouldCommit) {
        // Strict ±1 tab clamp: never allow a single flick to skip 2+ tabs
        if (currentDx < 0 && startIndex < TAB_COUNT - 1) {
          targetIndex = startIndex + 1;
        } else if (currentDx > 0 && startIndex > 0) {
          targetIndex = startIndex - 1;
        }
      }

      currentDx = 0;
      velocityX = 0;

      const targetOffsetPx = -targetIndex * width;
      applyTrackTransform(targetOffsetPx, true);
      bottomPillDriver?.setProgress(targetIndex, true);

      const commitSettled = () => {
        clearSettleTimer();
        trackEl.removeEventListener("transitionend", onTransitionEnd);
        trackEl.style.transition = "none";

        if (!isMainTabRouteRef.current) return;
        if (targetIndex !== activeTabIndexRef.current) {
          activeTabIndexRef.current = targetIndex;
          activePagerPath = MAIN_PAGER_TABS[targetIndex] ?? "/home";
          setActiveTabIndex(targetIndex);
          syncUrlToTab(targetIndex);
        }
      };

      const onTransitionEnd = (ev: TransitionEvent) => {
        if (ev.target === trackEl && ev.propertyName === "transform") {
          commitSettled();
        }
      };

      clearSettleTimer();
      trackEl.addEventListener("transitionend", onTransitionEnd);
      settleTimerRef.current = window.setTimeout(commitSettled, RELEASE_DURATION_MS + 20);
    };

    const onTouchEnd = () => finishSwipe(false);
    const onTouchCancel = () => finishSwipe(true);

    const realignToActive = () => {
      if (!isMainTabRouteRef.current) return;
      const width = viewport.clientWidth;
      if (width <= 0) return;
      containerWidth = width;
      applyTrackTransform(-activeTabIndexRef.current * width, false);
      bottomPillDriver?.setProgress(activeTabIndexRef.current, false);
    };

    viewport.addEventListener("touchstart", onTouchStart, { passive: true });
    viewport.addEventListener("touchmove", onTouchMove, { passive: false });
    viewport.addEventListener("touchend", onTouchEnd, { passive: true });
    viewport.addEventListener("touchcancel", onTouchCancel, { passive: true });
    window.addEventListener("resize", realignToActive, { passive: true });
    window.addEventListener("orientationchange", realignToActive, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(realignToActive);
      resizeObserver.observe(viewport);
    }

    return () => {
      clearSettleTimer();
      if (rafId) window.cancelAnimationFrame(rafId);
      viewport.removeEventListener("touchstart", onTouchStart);
      viewport.removeEventListener("touchmove", onTouchMove);
      viewport.removeEventListener("touchend", onTouchEnd);
      viewport.removeEventListener("touchcancel", onTouchCancel);
      window.removeEventListener("resize", realignToActive);
      window.removeEventListener("orientationchange", realignToActive);
      resizeObserver?.disconnect();
    };
  }, [applyTrackTransform, syncUrlToTab]);

  /**
   * Bottom-Nav / Side-Nav tap handler:
   * Instantaneous jump (`transition: none`) directly to the tapped tab's `translate3d`
   * position AND instant active pill jump (no sliding through intermediate tabs).
   */
  const goToTab = useCallback(
    (targetIndex: number): boolean => {
      if (!isMainTabRouteRef.current) return false;
      const clamped = clampTabIndex(targetIndex);
      const targetRoute = MAIN_PAGER_TABS[clamped];
      const width = viewportRef.current?.clientWidth ?? 0;
      if (!targetRoute || width <= 0) return false;

      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = 0;
      }

      applyTrackTransform(-clamped * width, false);
      bottomPillDriver?.setProgress(clamped, false);

      activeTabIndexRef.current = clamped;
      activePagerPath = targetRoute;
      setActiveTabIndex(clamped);
      setMountedTabs((prev) => {
        if (prev[clamped]) return prev;
        const next = [...prev];
        next[clamped] = true;
        return next;
      });
      syncUrlToTab(clamped);
      return true;
    },
    [applyTrackTransform, syncUrlToTab],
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
    viewportRef,
    trackRef,
    isMainTabRoute,
    activeTabIndex: isMainTabRoute ? activeTabIndex : null,
    mountedTabs,
    goToTab,
  };
}
