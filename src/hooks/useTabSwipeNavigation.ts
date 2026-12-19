import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
const RELEASE_DURATION_MS = 165;
const RELEASE_EASING = "cubic-bezier(0.2, 0.9, 0.25, 1)";
const EDGE_DEAD_ZONE_PX = 36;
const DIRECTION_SLOP_PX = 12;
const VERTICAL_LOCK_RATIO = 0.85;
const HORIZONTAL_LOCK_RATIO = 1.25;
const COMMIT_DISTANCE_RATIO = 0.24;
const COMMIT_VELOCITY_PX_MS = 0.38;
const COMMIT_MIN_FLICK_PX = 28;
const VELOCITY_WINDOW_MS = 100;
const EDGE_DAMPING = 0.25;

/**
 * Direct-DOM driver registered by the bottom navigation pill so both the 5-tab
 * pager track and the active pill ALWAYS transform from the exact same normalized
 * progress value inside one helper (`applyPagerOffset`).
 */
export type BottomPillDriver = {
  setProgress: (floatTabIndex: number, animate: boolean, durationMs?: number) => void;
};

let activePagerPath: MainPagerRoute | null = null;
let authoritativeTabIndex = 0;
let activeGoToTabHandler: ((index: number) => boolean) | null = null;
let bottomPillDriver: BottomPillDriver | null = null;

export function registerBottomPillDriver(driver: BottomPillDriver | null): void {
  bottomPillDriver = driver;
}

export function getCurrentPagerIndex(): number {
  return authoritativeTabIndex;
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
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-no-page-swipe], [role="dialog"], [aria-modal="true"]',
    ),
  );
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

function readLiveTranslateX(el: HTMLElement, fallback: number): number {
  try {
    const raw = window.getComputedStyle(el).transform;
    if (!raw || raw === "none") return fallback;
    if (typeof DOMMatrix !== "undefined") {
      const m = new DOMMatrix(raw);
      if (Number.isFinite(m.m41)) return m.m41;
    }
    const match2d = /^matrix\(([^)]+)\)$/.exec(raw);
    if (match2d?.[1]) {
      const parts = match2d[1].split(",");
      const tx = Number.parseFloat(parts[4] ?? "");
      if (Number.isFinite(tx)) return tx;
    }
    const match3d = /^matrix3d\(([^)]+)\)$/.exec(raw);
    if (match3d?.[1]) {
      const parts = match3d[1].split(",");
      const tx = Number.parseFloat(parts[12] ?? "");
      if (Number.isFinite(tx)) return tx;
    }
  } catch {
    // Fall back to expected offset
  }
  return fallback;
}

/**
 * Interruptible, chainable, zero-re-render GPU-composited 5-tab touch pager.
 *
 * - Single authoritative mutable index (`currentIndexRef`) updated IMMEDIATELY on
 *   commit (never waiting for `transitionend`), so rapid multi-swipes chain seamlessly
 *   from the committed destination without bouncing back.
 * - Generation counter (`transitionGenRef`) cancels stale `transitionend`/timeout
 *   callbacks whenever a new touch or tap interrupts an active settle animation.
 * - Unified `applyPagerOffset` transforms BOTH `trackRef` and the bottom-nav pill
 *   from the exact same normalized progress `clamp(-offsetPx / width, 0, TAB_COUNT - 1)`.
 * - Fast native ViewPager2/WhatsApp settle (`165ms cubic-bezier(0.2, 0.9, 0.25, 1)`),
 *   last-100ms touch velocity window, 36px Android edge back dead-zone, strict `±1`
 *   clamp, and instant `transition: none` jumps on bottom-nav tap.
 */
export function useNativeTabPager() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const routeTabIndex = getExactMainTabIndex(pathname);
  const isMainTabRoute = routeTabIndex !== -1;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const initialTabIndex = routeTabIndex >= 0 ? routeTabIndex : 0;
  const [activeTabIndex, setActiveTabIndex] = useState<number>(initialTabIndex);

  // Single authoritative mutable index for all gesture math & rapid chaining
  const currentIndexRef = useRef<number>(initialTabIndex);
  const isMainTabRouteRef = useRef<boolean>(isMainTabRoute);
  isMainTabRouteRef.current = isMainTabRoute;

  const settleTimerRef = useRef<number>(0);
  const transitionGenRef = useRef<number>(0);
  const activeTransitionEndRef = useRef<((ev: TransitionEvent) => void) | null>(null);
  const isAnimatingRef = useRef<boolean>(false);

  if (isMainTabRoute) {
    authoritativeTabIndex = currentIndexRef.current;
    activePagerPath = MAIN_PAGER_TABS[currentIndexRef.current] ?? "/home";
  } else {
    activePagerPath = null;
  }

  // Mount active tab on frame 1 for instant cold boot, then mount remaining panels
  // right after first paint so neighboring tabs are already painted before any swipe.
  const [mountedTabs, setMountedTabs] = useState<boolean[]>(() =>
    Array.from({ length: TAB_COUNT }, (_, idx) => idx === initialTabIndex),
  );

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

  const cancelPendingSettle = useCallback(() => {
    transitionGenRef.current += 1;
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = 0;
    }
    const track = trackRef.current;
    if (track && activeTransitionEndRef.current) {
      track.removeEventListener("transitionend", activeTransitionEndRef.current);
      activeTransitionEndRef.current = null;
    }
    isAnimatingRef.current = false;
  }, []);

  /**
   * Unified transform helper — sets BOTH pager track and bottom active pill from
   * the exact same normalized float progress so they can NEVER desync.
   */
  const applyPagerOffset = useCallback(
    (offsetPx: number, animate: boolean, durationMs: number = RELEASE_DURATION_MS) => {
      const track = trackRef.current;
      const width = viewportRef.current?.clientWidth ?? 0;
      if (!track || width <= 0) return;

      track.style.transition = animate
        ? `transform ${durationMs}ms ${RELEASE_EASING}`
        : "none";
      track.style.transform = `translate3d(${offsetPx}px, 0, 0)`;

      const progress = clamp(-offsetPx / width, 0, TAB_COUNT - 1);
      bottomPillDriver?.setProgress(progress, animate, durationMs);
    },
    [],
  );

  const syncUrlToTab = useCallback((index: number) => {
    if (typeof window === "undefined") return;
    const targetRoute = MAIN_PAGER_TABS[index];
    if (!targetRoute) return;
    authoritativeTabIndex = index;
    activePagerPath = targetRoute;
    if (window.location.pathname !== targetRoute) {
      window.history.replaceState(window.history.state, "", targetRoute);
      track("page_view", { page: targetRoute });
    }
  }, []);

  // Align track + bottom pill instantaneously on initial mount, return from sub-route, or external route change
  useIsomorphicLayoutEffect(() => {
    if (!isMainTabRoute) {
      activePagerPath = null;
      return;
    }

    const actualBrowserIndex =
      typeof window !== "undefined"
        ? getExactMainTabIndex(window.location.pathname)
        : routeTabIndex;
    const resolvedIndex = actualBrowserIndex >= 0 ? actualBrowserIndex : routeTabIndex;

    cancelPendingSettle();
    currentIndexRef.current = resolvedIndex;
    authoritativeTabIndex = resolvedIndex;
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
      applyPagerOffset(-resolvedIndex * width, false);
    } else {
      bottomPillDriver?.setProgress(resolvedIndex, false);
    }
  }, [isMainTabRoute, routeTabIndex, applyPagerOffset, cancelPendingSettle]);

  // Direct-DOM GPU touch swipe engine + ResizeObserver alignment
  useEffect(() => {
    const viewport = viewportRef.current;
    const trackEl = trackRef.current;
    if (!viewport || !trackEl) return;

    let rafId = 0;
    let pendingOffsetPx = 0;

    let tracking = false;
    let lock: "undecided" | "horizontal" | "vertical" = "undecided";
    let startIndex = 0;
    let baseOffsetPx = 0;
    let startX = 0;
    let startY = 0;
    let currentDx = 0;
    let containerWidth = viewport.clientWidth;
    let touchTarget: EventTarget | null = null;
    // Last ~100ms touch history samples for accurate flick velocity
    let samples: Array<{ x: number; t: number }> = [];

    const flushFrame = () => {
      rafId = 0;
      applyPagerOffset(pendingOffsetPx, false);
    };

    const scheduleFrame = (offsetPx: number) => {
      pendingOffsetPx = offsetPx;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flushFrame);
      }
    };

    const computeRecentVelocity = (): number => {
      if (samples.length < 2) return 0;
      const newest = samples[samples.length - 1]!;
      const oldest = samples[0]!;
      const dt = newest.t - oldest.t;
      if (dt < 4) return 0;
      return (newest.x - oldest.x) / dt;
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

      const wasAnimating = isAnimatingRef.current;
      // Immediately invalidate any running settle timer / stale transitionend listener
      cancelPendingSettle();

      const committedIndex = currentIndexRef.current;
      const committedOffset = -committedIndex * width;

      // If interrupting an in-flight settle animation, read live DOMMatrix m41 and
      // freeze smoothly (or snap if already within 12px of committed destination) so
      // rapid chained swipes ALWAYS start from the committed destination tab.
      if (wasAnimating) {
        const liveX = readLiveTranslateX(trackEl, committedOffset);
        const startOffset =
          Math.abs(liveX - committedOffset) <= 12
            ? committedOffset
            : clamp(liveX, -(TAB_COUNT - 1) * width, 0);
        applyPagerOffset(startOffset, false);
        baseOffsetPx = startOffset;
      } else {
        baseOffsetPx = committedOffset;
      }

      tracking = true;
      lock = "undecided";
      startIndex = committedIndex;
      containerWidth = width;
      startX = touch.clientX;
      startY = touch.clientY;
      currentDx = 0;
      touchTarget = event.target;
      samples = [{ x: touch.clientX, t: performance.now() }];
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
          // If user interrupted a settle animation to scroll vertically, finish snapping cleanly
          const committedOffset = -currentIndexRef.current * containerWidth;
          if (Math.abs(baseOffsetPx - committedOffset) > 1) {
            applyPagerOffset(committedOffset, true, 120);
          }
          return;
        }
        if (absDx > absDy * HORIZONTAL_LOCK_RATIO) {
          if (hasScrollableHorizontalAncestor(touchTarget, viewport, dx)) {
            lock = "vertical";
            tracking = false;
            return;
          }
          lock = "horizontal";
          trackEl.style.transition = "none";
        } else {
          return;
        }
      }

      if (lock !== "horizontal") return;

      if (event.cancelable) {
        event.preventDefault();
      }

      const now = performance.now();
      samples.push({ x: touch.clientX, t: now });
      // Prune samples older than VELOCITY_WINDOW_MS (100ms) for accurate flick detection
      while (samples.length > 2 && now - samples[0]!.t > VELOCITY_WINDOW_MS) {
        samples.shift();
      }

      currentDx = dx;

      // Clamp total drag strictly to ±1 tab around startIndex with 0.25x edge resistance
      const minOffset = -clampTabIndex(startIndex + 1) * containerWidth;
      const maxOffset = -clampTabIndex(startIndex - 1) * containerWidth;
      let rawOffset = baseOffsetPx + dx;

      if (startIndex === 0 && rawOffset > 0) {
        rawOffset = clamp(rawOffset * EDGE_DAMPING, 0, containerWidth * 0.3);
      } else if (startIndex === TAB_COUNT - 1 && rawOffset < -(TAB_COUNT - 1) * containerWidth) {
        const overflow = rawOffset + (TAB_COUNT - 1) * containerWidth;
        rawOffset =
          -(TAB_COUNT - 1) * containerWidth +
          clamp(overflow * EDGE_DAMPING, -containerWidth * 0.3, 0);
      } else {
        rawOffset = clamp(rawOffset, minOffset, maxOffset);
      }

      scheduleFrame(rawOffset);
    };

    const scheduleSettleCommit = (targetIndex: number, width: number, durationMs: number) => {
      const gen = ++transitionGenRef.current;
      isAnimatingRef.current = true;

      const commitSettled = () => {
        if (gen !== transitionGenRef.current) return;
        if (settleTimerRef.current) {
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = 0;
        }
        if (activeTransitionEndRef.current) {
          trackEl.removeEventListener("transitionend", activeTransitionEndRef.current);
          activeTransitionEndRef.current = null;
        }
        isAnimatingRef.current = false;

        // Lock transform with transition: none once settled
        applyPagerOffset(-targetIndex * width, false);

        if (!isMainTabRouteRef.current) return;
        // Defer non-critical React activeTabIndex commit to next rAF + startTransition
        window.requestAnimationFrame(() => {
          if (gen !== transitionGenRef.current || !isMainTabRouteRef.current) return;
          startTransition(() => {
            setActiveTabIndex(currentIndexRef.current);
          });
        });
      };

      const onTransitionEnd = (ev: TransitionEvent) => {
        if (ev.target === trackEl && ev.propertyName === "transform") {
          commitSettled();
        }
      };

      activeTransitionEndRef.current = onTransitionEnd;
      trackEl.addEventListener("transitionend", onTransitionEnd);
      settleTimerRef.current = window.setTimeout(commitSettled, durationMs + 25);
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

      // On touchcancel (e.g. Android stealing the gesture for Back/Home), reset cleanly
      // back to the authoritative currentIndexRef with unified track + pill sync.
      if (cancelled) {
        currentDx = 0;
        samples = [];
        if (wasHorizontal || wasTracking) {
          const resetIndex = currentIndexRef.current;
          applyPagerOffset(-resetIndex * width, true, RELEASE_DURATION_MS);
          scheduleSettleCommit(resetIndex, width, RELEASE_DURATION_MS);
        }
        return;
      }

      if (!wasTracking || !wasHorizontal) {
        currentDx = 0;
        samples = [];
        // If user tapped during an interrupted settle animation, snap cleanly to committed tab
        const committedOffset = -currentIndexRef.current * width;
        if (Math.abs(baseOffsetPx - committedOffset) > 1) {
          applyPagerOffset(committedOffset, true, 120);
          scheduleSettleCommit(currentIndexRef.current, width, 120);
        }
        return;
      }

      const vx = computeRecentVelocity();
      const absDx = Math.abs(currentDx);
      const absVx = Math.abs(vx);

      let targetIndex = startIndex;
      const shouldCommit =
        absDx >= width * COMMIT_DISTANCE_RATIO ||
        (absVx >= COMMIT_VELOCITY_PX_MS && absDx >= COMMIT_MIN_FLICK_PX);

      if (shouldCommit) {
        // Strict ±1 tab clamp: never skip 2+ tabs on a single gesture
        if (currentDx < 0 && startIndex < TAB_COUNT - 1) {
          targetIndex = startIndex + 1;
        } else if (currentDx > 0 && startIndex > 0) {
          targetIndex = startIndex - 1;
        }
      }

      currentDx = 0;
      samples = [];

      // Update single authoritative index IMMEDIATELY before settle animation completes
      // so any chained rapid swipe starts cleanly from `targetIndex` (never bouncing back!).
      const indexChanged = targetIndex !== currentIndexRef.current;
      currentIndexRef.current = targetIndex;
      authoritativeTabIndex = targetIndex;
      if (indexChanged) {
        syncUrlToTab(targetIndex);
      }

      applyPagerOffset(-targetIndex * width, true, RELEASE_DURATION_MS);
      scheduleSettleCommit(targetIndex, width, RELEASE_DURATION_MS);
    };

    const onTouchEnd = () => finishSwipe(false);
    const onTouchCancel = () => finishSwipe(true);

    const realignToActive = () => {
      if (!isMainTabRouteRef.current) return;
      const width = viewport.clientWidth;
      if (width <= 0) return;
      containerWidth = width;
      cancelPendingSettle();
      applyPagerOffset(-currentIndexRef.current * width, false);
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
      cancelPendingSettle();
      if (rafId) window.cancelAnimationFrame(rafId);
      viewport.removeEventListener("touchstart", onTouchStart);
      viewport.removeEventListener("touchmove", onTouchMove);
      viewport.removeEventListener("touchend", onTouchEnd);
      viewport.removeEventListener("touchcancel", onTouchCancel);
      window.removeEventListener("resize", realignToActive);
      window.removeEventListener("orientationchange", realignToActive);
      resizeObserver?.disconnect();
    };
  }, [applyPagerOffset, cancelPendingSettle, syncUrlToTab]);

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

      cancelPendingSettle();

      currentIndexRef.current = clamped;
      authoritativeTabIndex = clamped;
      activePagerPath = targetRoute;

      applyPagerOffset(-clamped * width, false);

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
    [applyPagerOffset, cancelPendingSettle, syncUrlToTab],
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
