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
const SLIDE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const MIN_SETTLE_DURATION_MS = 200;
const MAX_SETTLE_DURATION_MS = 300;
const FULL_SWIPE_SCALE_MS = 320;
const TAP_GLIDE_DURATION_MS = 280;
const DISTANT_FADE_DURATION_MS = 160;
const EDGE_DEAD_ZONE_PX = 36;
const DIRECTION_SLOP_PX = 10;
const VERTICAL_LOCK_RATIO = 0.85;
const HORIZONTAL_LOCK_RATIO = 1.25;
const COMMIT_DISTANCE_RATIO = 0.25;
const COMMIT_VELOCITY_PX_MS = 0.4;
const COMMIT_MIN_FLICK_PX = 28;
const VELOCITY_WINDOW_MS = 100;
const EDGE_DAMPING = 0.25;

/**
 * Direct-DOM driver registered by the bottom navigation pill so both the 5-tab
 * pager track and the active pill stay strictly synchronized with zero competing
 * React inline transforms or CSS transitions.
 */
export type BottomPillDriver = {
  setProgress: (floatTabIndex: number, animate: boolean, durationMs?: number) => void;
};

let activePagerPath: MainPagerRoute | null = null;
let authoritativeTabIndex = 0;
let activeGoToTabHandler: ((index: number) => boolean) | null = null;
let bottomPillDriver: BottomPillDriver | null = null;
let pagerAnimating = false;

export function registerBottomPillDriver(driver: BottomPillDriver | null): void {
  bottomPillDriver = driver;
  if (driver && activePagerPath !== null) {
    driver.setProgress(authoritativeTabIndex, false);
  }
}

export function isPagerAnimating(): boolean {
  return pagerAnimating;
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

function computeSettleDurationMs(remainingPx: number, containerWidth: number): number {
  if (containerWidth <= 0) return 240;
  const scaled = Math.round((Math.abs(remainingPx) / containerWidth) * FULL_SWIPE_SCALE_MS);
  return clamp(scaled, MIN_SETTLE_DURATION_MS, MAX_SETTLE_DURATION_MS);
}

function isInteractiveSwipeExclusion(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-no-page-swipe], [data-no-tab-swipe], [role="dialog"], [aria-modal="true"]',
    ),
  );
}

/**
 * Checks if any ancestor between `target` and `boundary` is an independently
 * scrollable horizontal container (chips, charts, tables, carousels) so swiping
 * a horizontal card/strip never drags the main 5-tab pager.
 */
function hasScrollableHorizontalAncestor(
  target: EventTarget | null,
  boundary: HTMLElement,
  dx: number,
): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== boundary) {
    if (node instanceof HTMLElement) {
      if (node.hasAttribute("data-no-tab-swipe") || node.hasAttribute("data-no-page-swipe")) {
        return true;
      }
      // Fast-path: skip getComputedStyle unless the element actually overflows horizontally
      if (node.scrollWidth > node.clientWidth + 2) {
        const overflowX = window.getComputedStyle(node).overflowX;
        if (overflowX === "auto" || overflowX === "scroll") {
          const canScrollLeft = node.scrollLeft > 1;
          const canScrollRight = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
          if ((dx > 0 && canScrollLeft) || (dx < 0 && canScrollRight)) {
            return true;
          }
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
 * Silky, interruptible, zero-layout-thrash GPU-composited 5-tab touch pager.
 *
 * - Caches `containerWidthRef` on mount + `ResizeObserver` / `resize` (NEVER reads
 *   DOM layout during `touchmove`).
 * - Flushes style once ONLY when switching from `transition: none` to an animated
 *   settle/glide (`touchend` or icon tap), preventing Chromium Android WebView from
 *   skipping slide animations and teleporting.
 * - Distance-scaled WhatsApp deceleration (`200–300ms cubic-bezier(0.22, 1, 0.36, 1)`),
 *   strict `±1` swipe clamp, 36px Android back-gesture edge dead-zone, and deferred
 *   React/URL commits until AFTER the slide finishes.
 * - Soft bottom-nav tap glide (`280ms`): adjacent taps slide track + pill together;
 *   distant taps smoothly glide the bottom pill while switching the track cleanly
 *   with a subtle 160ms fade instead of dragging 3–4 heavy screens past.
 */
export function useNativeTabPager() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const routeTabIndex = getExactMainTabIndex(pathname);
  const isMainTabRoute = routeTabIndex !== -1;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const containerWidthRef = useRef<number>(0);
  const lastRenderedOffsetRef = useRef<number>(0);
  const trackTransitionIsNoneRef = useRef<boolean>(true);

  const initialTabIndex = routeTabIndex >= 0 ? routeTabIndex : 0;
  const [activeTabIndex, setActiveTabIndex] = useState<number>(initialTabIndex);

  // Single authoritative mutable index for all gesture math & rapid chaining
  const currentIndexRef = useRef<number>(initialTabIndex);
  const isMainTabRouteRef = useRef<boolean>(isMainTabRoute);
  isMainTabRouteRef.current = isMainTabRoute;

  const settleTimerRef = useRef<number>(0);
  const fadeTimerRef = useRef<number>(0);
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

  const clearTrackFade = useCallback(() => {
    if (fadeTimerRef.current) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = 0;
    }
    const track = trackRef.current;
    if (track && track.style.opacity !== "") {
      track.style.opacity = "";
    }
  }, []);

  const cancelPendingSettle = useCallback(() => {
    transitionGenRef.current += 1;
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = 0;
    }
    clearTrackFade();
    const track = trackRef.current;
    if (track && activeTransitionEndRef.current) {
      track.removeEventListener("transitionend", activeTransitionEndRef.current);
      activeTransitionEndRef.current = null;
    }
    isAnimatingRef.current = false;
    pagerAnimating = false;
  }, [clearTrackFade]);

  /**
   * Unified direct-DOM transform helper using cached `containerWidthRef` (ZERO
   * layout reads during `touchmove`). Automatically flushes style once ONLY when
   * switching from `transition: none` into an animated slide so Chromium WebView
   * never skips the animation.
   */
  const applyPagerOffset = useCallback(
    (
      offsetPx: number,
      animate: boolean,
      durationMs: number = TAP_GLIDE_DURATION_MS,
      options?: { skipPill?: boolean },
    ) => {
      const track = trackRef.current;
      const width = containerWidthRef.current;
      if (!track || width <= 0) return;

      if (animate && trackTransitionIsNoneRef.current) {
        // Flush committed non-animated transform once before enabling transition
        void track.offsetWidth;
      }

      track.style.transition = animate
        ? `transform ${durationMs}ms ${SLIDE_EASING}`
        : "none";
      track.style.transform = `translate3d(${offsetPx}px, 0, 0)`;
      lastRenderedOffsetRef.current = offsetPx;
      trackTransitionIsNoneRef.current = !animate;

      if (!options?.skipPill) {
        const progress = clamp(-offsetPx / width, 0, TAB_COUNT - 1);
        bottomPillDriver?.setProgress(progress, animate, durationMs);
      }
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

  /**
   * Waits for an animated slide (`trackEl` transform or distant-tap timer) to finish,
   * then locks `transition: none` and quietly commits React state + URL inside
   * `startTransition` so ZERO React/Router work stalls frames mid-slide.
   */
  const scheduleSettleCommit = useCallback(
    (
      targetIndex: number,
      durationMs: number,
      options?: { listenTrackTransition?: boolean; syncReactState?: boolean },
    ) => {
      const trackEl = trackRef.current;
      if (!trackEl) return;

      const listenTrackTransition = options?.listenTrackTransition ?? true;
      const syncReactState = options?.syncReactState ?? true;
      const gen = ++transitionGenRef.current;
      isAnimatingRef.current = true;
      pagerAnimating = true;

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
        pagerAnimating = false;

        const width = containerWidthRef.current;
        if (width > 0) {
          applyPagerOffset(-targetIndex * width, false);
        }

        if (!isMainTabRouteRef.current) return;

        window.requestAnimationFrame(() => {
          if (gen !== transitionGenRef.current || !isMainTabRouteRef.current) return;
          const committed = currentIndexRef.current;
          syncUrlToTab(committed);
          if (syncReactState) {
            startTransition(() => {
              setActiveTabIndex(committed);
            });
          }
        });
      };

      if (listenTrackTransition) {
        const onTransitionEnd = (ev: TransitionEvent) => {
          if (ev.target === trackEl && ev.propertyName === "transform") {
            commitSettled();
          }
        };
        activeTransitionEndRef.current = onTransitionEnd;
        trackEl.addEventListener("transitionend", onTransitionEnd);
      }

      settleTimerRef.current = window.setTimeout(commitSettled, durationMs + 35);
    },
    [applyPagerOffset, syncUrlToTab],
  );

  // Track previous route state so returning from a sub-route (e.g. /settings -> /home)
  // resolves synchronously to the exact target route without a stale tab highlight frame.
  const prevIsMainTabRef = useRef(isMainTabRoute);
  const prevRouteTabIndexRef = useRef(routeTabIndex);
  let effectiveActiveTabIndex = activeTabIndex;
  if (
    isMainTabRoute &&
    (!prevIsMainTabRef.current || prevRouteTabIndexRef.current !== routeTabIndex)
  ) {
    const browserIdx =
      typeof window !== "undefined" ? getExactMainTabIndex(window.location.pathname) : -1;
    const syncIdx = routeTabIndex >= 0 ? routeTabIndex : browserIdx >= 0 ? browserIdx : 0;
    effectiveActiveTabIndex = syncIdx;
    currentIndexRef.current = syncIdx;
    authoritativeTabIndex = syncIdx;
    activePagerPath = MAIN_PAGER_TABS[syncIdx] ?? "/home";
  }

  // Align track + bottom pill instantaneously on initial mount, return from sub-route, or external route change
  useIsomorphicLayoutEffect(() => {
    prevIsMainTabRef.current = isMainTabRoute;
    prevRouteTabIndexRef.current = routeTabIndex;

    if (!isMainTabRoute) {
      activePagerPath = null;
      pagerAnimating = false;
      return;
    }

    const actualBrowserIndex =
      typeof window !== "undefined"
        ? getExactMainTabIndex(window.location.pathname)
        : routeTabIndex;
    const resolvedIndex = routeTabIndex >= 0 ? routeTabIndex : actualBrowserIndex >= 0 ? actualBrowserIndex : 0;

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

    const measuredWidth = viewportRef.current?.clientWidth ?? 0;
    if (measuredWidth > 0) {
      containerWidthRef.current = measuredWidth;
      applyPagerOffset(-resolvedIndex * measuredWidth, false);
    } else {
      bottomPillDriver?.setProgress(resolvedIndex, false);
    }
  }, [isMainTabRoute, routeTabIndex, applyPagerOffset, cancelPendingSettle]);

  // Direct-DOM GPU touch swipe engine + ResizeObserver dimension cache
  useEffect(() => {
    const viewport = viewportRef.current;
    const trackEl = trackRef.current;
    if (!viewport || !trackEl) return;

    const initialWidth = viewport.clientWidth;
    if (initialWidth > 0) {
      containerWidthRef.current = initialWidth;
    }

    let rafId = 0;
    let hasPendingFrame = false;
    let pendingOffsetPx = lastRenderedOffsetRef.current;

    let tracking = false;
    let lock: "undecided" | "horizontal" | "vertical" = "undecided";
    let startIndex = 0;
    let baseOffsetPx = 0;
    let startX = 0;
    let startY = 0;
    let currentDx = 0;
    let activeWidth = containerWidthRef.current;
    let touchTarget: EventTarget | null = null;
    // Last ~100ms touch history samples for accurate flick velocity
    let samples: Array<{ x: number; t: number }> = [];

    const flushFrame = () => {
      rafId = 0;
      hasPendingFrame = false;
      applyPagerOffset(pendingOffsetPx, false);
    };

    const scheduleFrame = (offsetPx: number) => {
      pendingOffsetPx = offsetPx;
      hasPendingFrame = true;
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

      // Use cached container width; only fall back to measuring if uninitialized
      const width =
        containerWidthRef.current > 0
          ? containerWidthRef.current
          : (containerWidthRef.current = viewport.clientWidth);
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
      cancelPendingSettle();

      const committedIndex = currentIndexRef.current;
      const committedOffset = -committedIndex * width;

      // If interrupting an in-flight settle animation, freeze smoothly at the live
      // DOMMatrix m41 (or snap if within 12px of committed destination) so rapid
      // chained swipes always continue seamlessly without bouncing back.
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
      activeWidth = width;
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
          // If user interrupted a settle animation to scroll vertically, settle cleanly
          const committedOffset = -currentIndexRef.current * activeWidth;
          const remaining = Math.abs(baseOffsetPx - committedOffset);
          if (remaining > 1) {
            const settleMs = computeSettleDurationMs(remaining, activeWidth);
            applyPagerOffset(committedOffset, true, settleMs);
            scheduleSettleCommit(currentIndexRef.current, settleMs);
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
          trackTransitionIsNoneRef.current = true;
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
      while (samples.length > 2 && now - samples[0]!.t > VELOCITY_WINDOW_MS) {
        samples.shift();
      }

      currentDx = dx;

      // Strict ±1 tab drag range around startIndex with soft 0.25x rubber-band damping on ends
      const minOffset = -clampTabIndex(startIndex + 1) * activeWidth;
      const maxOffset = -clampTabIndex(startIndex - 1) * activeWidth;
      let rawOffset = baseOffsetPx + dx;

      if (startIndex === 0 && rawOffset > 0) {
        rawOffset = clamp(rawOffset * EDGE_DAMPING, 0, activeWidth * 0.28);
      } else if (startIndex === TAB_COUNT - 1 && rawOffset < -(TAB_COUNT - 1) * activeWidth) {
        const overflow = rawOffset + (TAB_COUNT - 1) * activeWidth;
        rawOffset =
          -(TAB_COUNT - 1) * activeWidth +
          clamp(overflow * EDGE_DAMPING, -activeWidth * 0.28, 0);
      } else {
        rawOffset = clamp(rawOffset, minOffset, maxOffset);
      }

      scheduleFrame(rawOffset);
    };

    const finishSwipe = (cancelled: boolean) => {
      const wasHorizontal = lock === "horizontal";
      const wasTracking = tracking;
      tracking = false;
      lock = "undecided";

      // Commit any queued last-frame drag position BEFORE starting the release slide
      // so the deceleration always starts smoothly from the exact finger release point.
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (hasPendingFrame) {
        hasPendingFrame = false;
        if (wasHorizontal) {
          applyPagerOffset(pendingOffsetPx, false);
        }
      }

      const width = activeWidth || containerWidthRef.current;
      if (width <= 0) return;

      // On touchcancel (e.g. Android stealing gesture for Back/Home), softly glide back
      if (cancelled) {
        currentDx = 0;
        samples = [];
        if (wasHorizontal || wasTracking) {
          const resetIndex = currentIndexRef.current;
          const resetOffset = -resetIndex * width;
          const remaining = Math.abs(resetOffset - lastRenderedOffsetRef.current);
          const settleMs = computeSettleDurationMs(remaining, width);
          applyPagerOffset(resetOffset, true, settleMs);
          scheduleSettleCommit(resetIndex, settleMs);
        }
        return;
      }

      if (!wasTracking || !wasHorizontal) {
        currentDx = 0;
        samples = [];
        // If user tapped during an interrupted settle animation, finish settling cleanly
        const committedOffset = -currentIndexRef.current * width;
        const remaining = Math.abs(baseOffsetPx - committedOffset);
        if (remaining > 1) {
          const settleMs = computeSettleDurationMs(remaining, width);
          applyPagerOffset(committedOffset, true, settleMs);
          scheduleSettleCommit(currentIndexRef.current, settleMs);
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

      // Update mutable authoritative index immediately for chained swipes, while
      // deferring React state + URL/analytics sync until AFTER the glide completes.
      currentIndexRef.current = targetIndex;
      authoritativeTabIndex = targetIndex;
      activePagerPath = MAIN_PAGER_TABS[targetIndex] ?? "/home";

      const targetOffset = -targetIndex * width;
      const remainingPx = Math.abs(targetOffset - lastRenderedOffsetRef.current);
      const settleMs = computeSettleDurationMs(remainingPx, width);

      applyPagerOffset(targetOffset, true, settleMs);
      scheduleSettleCommit(targetIndex, settleMs);
    };

    const onTouchEnd = () => finishSwipe(false);
    const onTouchCancel = () => finishSwipe(true);

    const realignToActive = () => {
      const width = viewport.clientWidth;
      if (width <= 0) return;
      containerWidthRef.current = width;
      activeWidth = width;
      if (!isMainTabRouteRef.current) return;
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
  }, [applyPagerOffset, cancelPendingSettle, scheduleSettleCommit]);

  /**
   * Bottom-Nav / Side-Nav tap handler:
   * - Adjacent tap (`|target - current| === 1`): softly glides BOTH the page track
   *   and the bottom active pill together in sync (`280ms cubic-bezier(0.22, 1, 0.36, 1)`).
   * - Distant tap (`|target - current| >= 2`): smoothly glides the bottom active pill
   *   (`280ms`) while snapping the track cleanly to `target` with a subtle `160ms` fade
   *   so 3–4 heavy screens never stutter across the GPU.
   */
  const goToTab = useCallback(
    (targetIndex: number): boolean => {
      if (!isMainTabRouteRef.current) return false;
      const clamped = clampTabIndex(targetIndex);
      const targetRoute = MAIN_PAGER_TABS[clamped];
      const width =
        containerWidthRef.current > 0
          ? containerWidthRef.current
          : (containerWidthRef.current = viewportRef.current?.clientWidth ?? 0);
      if (!targetRoute || width <= 0) return false;

      const prevIndex = currentIndexRef.current;
      const distance = Math.abs(clamped - prevIndex);

      cancelPendingSettle();

      currentIndexRef.current = clamped;
      authoritativeTabIndex = clamped;
      activePagerPath = targetRoute;

      // Ensure tapped panel is mounted if tapped within the first 120ms after cold boot
      setMountedTabs((prev) => {
        if (prev[clamped]) return prev;
        const next = [...prev];
        next[clamped] = true;
        return next;
      });

      // Immediately update bottom-nav / side-nav highlighted icon color (only nav re-renders;
      // all 5 tab panels are memoized and do NOT re-render).
      startTransition(() => {
        setActiveTabIndex(clamped);
      });

      if (distance === 0) {
        // Re-tapping or releasing a drag on the current tab: softly settle pill + track back
        applyPagerOffset(-clamped * width, true, TAP_GLIDE_DURATION_MS);
        scheduleSettleCommit(clamped, TAP_GLIDE_DURATION_MS, { syncReactState: false });
        return true;
      }

      if (distance === 1) {
        // Adjacent tap: smoothly glide BOTH page track and bottom pill in lockstep
        applyPagerOffset(-clamped * width, true, TAP_GLIDE_DURATION_MS);
        scheduleSettleCommit(clamped, TAP_GLIDE_DURATION_MS, { syncReactState: false });
        return true;
      }

      // Distant jump (2+ tabs): smoothly glide bottom pill while switching track cleanly
      // with a subtle 160ms opacity ease-out (zero multi-screen GPU drag)
      const track = trackRef.current;
      bottomPillDriver?.setProgress(clamped, true, TAP_GLIDE_DURATION_MS);
      applyPagerOffset(-clamped * width, false, 0, { skipPill: true });

      if (track) {
        track.style.transition = "none";
        track.style.opacity = "0.82";
        void track.offsetWidth;
        track.style.transition = `opacity ${DISTANT_FADE_DURATION_MS}ms ease-out`;
        track.style.opacity = "1";
        fadeTimerRef.current = window.setTimeout(() => {
          fadeTimerRef.current = 0;
          if (trackRef.current) {
            trackRef.current.style.transition = "none";
            trackRef.current.style.opacity = "";
            trackTransitionIsNoneRef.current = true;
          }
        }, DISTANT_FADE_DURATION_MS + 25);
      }

      scheduleSettleCommit(clamped, TAP_GLIDE_DURATION_MS, {
        listenTrackTransition: false,
        syncReactState: false,
      });
      return true;
    },
    [applyPagerOffset, cancelPendingSettle, scheduleSettleCommit],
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
    activeTabIndex: isMainTabRoute ? effectiveActiveTabIndex : null,
    mountedTabs,
    goToTab,
  };
}
