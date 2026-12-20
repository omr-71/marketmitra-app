import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Home, Store, Stethoscope, Handshake, User } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { useLang } from "@/lib/i18n";
import { useShell, useTabNav } from "@/components/app-shell";
import {
  getCurrentPagerIndex,
  isPagerAnimating,
  registerBottomPillDriver,
} from "@/hooks/useTabSwipeNavigation";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export type MobileNavItem = {
  to: "/home" | "/crops" | "/diagnose" | "/link" | "/profile";
  icon: typeof Home;
  key: "home" | "markets" | "diagnose" | "mitraLink" | "profile";
  matchPaths: readonly string[];
};

const MOBILE_NAV_ITEMS: readonly MobileNavItem[] = [
  { to: "/home", icon: Home, key: "home", matchPaths: ["/home"] },
  {
    to: "/crops",
    icon: Store,
    key: "markets",
    matchPaths: ["/crops", "/markets", "/market/", "/predict"],
  },
  { to: "/diagnose", icon: Stethoscope, key: "diagnose", matchPaths: ["/diagnose"] },
  { to: "/link", icon: Handshake, key: "mitraLink", matchPaths: ["/link"] },
  { to: "/profile", icon: User, key: "profile", matchPaths: ["/profile", "/settings"] },
];

const TAB_COUNT = MOBILE_NAV_ITEMS.length;
const DRAG_THRESHOLD_PX = 6;
const PILL_GLIDE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const PILL_TAP_DURATION_MS = 280;
const PILL_HOVER_DURATION_MS = 220;
const QUICK_TAP_SWELL_MS = 100;
const EDGE_RUBBER_DAMPING = 0.15;
const EDGE_RUBBER_MAX_SLOTS = 0.22;
const MAX_VELOCITY_STRETCH = 0.06;
const preloadedTabRoutes = new Set<string>();

function getActiveIndex(pathname: string): number {
  return MOBILE_NAV_ITEMS.findIndex((item) =>
    item.matchPaths.some((prefix) =>
      prefix === "/home"
        ? pathname === "/home"
        : pathname === prefix || pathname.startsWith(prefix),
    ),
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-motion") === "reduced") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function supportsFineHover(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
}

export const LiquidGlassBottomNav = memo(function LiquidGlassBottomNav() {
  const { t, lang } = useLang();
  const { goToTab } = useShell();
  const { activePagerTabIndex } = useTabNav();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const isInPager = activePagerTabIndex !== null && activePagerTabIndex !== undefined;
  const activeIndex = isInPager ? activePagerTabIndex : getActiveIndex(pathname);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const stretchRef = useRef<HTMLDivElement | null>(null);

  // Cached track geometry updated ONLY on mount + ResizeObserver + resize (zero layout reads during move)
  const trackMetricsRef = useRef({ left: 0, width: 0, slotWidth: 0 });
  const pillTransitionIsNoneRef = useRef<boolean>(true);
  const activeIndexRef = useRef<number>(activeIndex);
  const isInPagerRef = useRef<boolean>(isInPager);
  activeIndexRef.current = activeIndex;
  isInPagerRef.current = isInPager;

  const [slotWidth, setSlotWidth] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [lensExpanded, setLensExpanded] = useState(false);

  const hoveredIndexRef = useRef<number | null>(null);
  const hoverSettledSlotRef = useRef<number | null>(null);
  const tapCollapseTimerRef = useRef<number>(0);
  const stretchRelaxTimerRef = useRef<number>(0);
  const scrubRafRef = useRef<number>(0);
  const pendingScrubRef = useRef<{
    clientX: number;
    time: number;
  } | null>(null);

  const gestureRef = useRef({
    active: false,
    pointerId: -1,
    pointerType: "",
    startX: 0,
    lastX: 0,
    lastTime: 0,
    pressStartTime: 0,
    pressedIndex: -1,
    currentIndex: -1,
    hasMoved: false,
  });

  const suppressNextClickRef = useRef(false);

  const getLiveActiveIndex = useCallback((): number => {
    return isInPagerRef.current ? getCurrentPagerIndex() : activeIndexRef.current;
  }, []);

  const clearTapCollapseTimer = useCallback(() => {
    if (tapCollapseTimerRef.current) {
      window.clearTimeout(tapCollapseTimerRef.current);
      tapCollapseTimerRef.current = 0;
    }
  }, []);

  const setExpandedState = useCallback((expanded: boolean) => {
    const lens = lensRef.current;
    if (lens) {
      lens.setAttribute("data-expanded", expanded ? "true" : "false");
    }
    setLensExpanded((prev) => (prev === expanded ? prev : expanded));
  }, []);

  const applyVelocityStretch = useCallback((boost: number, animateRelax = false) => {
    const stretchEl = stretchRef.current;
    if (!stretchEl) return;
    if (stretchRelaxTimerRef.current) {
      window.clearTimeout(stretchRelaxTimerRef.current);
      stretchRelaxTimerRef.current = 0;
    }
    const clampedBoost = prefersReducedMotion() ? 0 : clamp(boost, 0, MAX_VELOCITY_STRETCH);
    stretchEl.style.transition = animateRelax
      ? "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)"
      : "none";
    stretchEl.style.transform = `scaleX(${(1 + clampedBoost).toFixed(4)})`;

    if (clampedBoost > 0.002) {
      stretchRelaxTimerRef.current = window.setTimeout(() => {
        stretchRelaxTimerRef.current = 0;
        const el = stretchRef.current;
        if (!el) return;
        el.style.transition = "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "scaleX(1)";
      }, 65);
    }
  }, []);

  /**
   * Single GPU-composited outer position driver (`translate3d` ONLY) shared between
   * 5-tab swipes, desktop hover previews, touch scrub, and icon taps.
   * Flushes style ONCE whenever transitioning from `transition: none` to an animated
   * glide so Chromium Android WebView always smoothly animates instead of teleporting.
   */
  const applyPillPosition = useCallback(
    (
      floatIndex: number,
      animate: boolean,
      durationMs: number = PILL_TAP_DURATION_MS,
      allowRubberBand = false,
    ) => {
      const pill = pillRef.current;
      const width = trackMetricsRef.current.slotWidth;
      if (!pill || width <= 0) return;

      if (animate && pillTransitionIsNoneRef.current) {
        void pill.offsetWidth;
      }

      const minIdx = allowRubberBand ? -EDGE_RUBBER_MAX_SLOTS : 0;
      const maxIdx = allowRubberBand ? TAB_COUNT - 1 + EDGE_RUBBER_MAX_SLOTS : TAB_COUNT - 1;
      const clamped = clamp(floatIndex, minIdx, maxIdx);
      const pillOffsetPx = clamped * width;
      pill.style.transition = animate
        ? `transform ${durationMs}ms ${PILL_GLIDE_EASING}`
        : "none";
      pill.style.transform = `translate3d(${pillOffsetPx}px, 0, 0)`;
      pillTransitionIsNoneRef.current = !animate;
    },
    [],
  );

  // External driver for 5-tab swipe pager (ignored while user is actively scrubbing the bottom nav)
  const applyPagerPillProgress = useCallback(
    (floatIndex: number, animate: boolean, durationMs: number = PILL_TAP_DURATION_MS) => {
      if (gestureRef.current.active) return;
      applyPillPosition(floatIndex, animate, durationMs, false);
    },
    [applyPillPosition],
  );

  // Register direct DOM pill driver so 5-tab pager drives BOTH track & pill from one controller
  useEffect(() => {
    registerBottomPillDriver({
      setProgress: applyPagerPillProgress,
    });
    return () => {
      registerBottomPillDriver(null);
    };
  }, [applyPagerPillProgress]);

  const measureTrack = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;

    const nextSlot = rect.width / TAB_COUNT;
    const widthChanged = Math.abs(trackMetricsRef.current.slotWidth - nextSlot) >= 0.25;
    trackMetricsRef.current = {
      left: rect.left,
      width: rect.width,
      slotWidth: nextSlot,
    };

    if (widthChanged) {
      setSlotWidth(nextSlot);
      if (!gestureRef.current.active) {
        const liveIdx = hoveredIndexRef.current ?? getLiveActiveIndex();
        if (liveIdx >= 0) {
          applyPillPosition(liveIdx, false);
        }
      }
    }
  }, [applyPillPosition, getLiveActiveIndex]);

  // Measure the inner glass track ONCE on mount + ResizeObserver + resize/orientationchange
  useIsomorphicLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    measureTrack();

    const handleViewportChange = () => measureTrack();
    window.addEventListener("resize", handleViewportChange, { passive: true });
    window.addEventListener("orientationchange", handleViewportChange, { passive: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measureTrack);
      observer.observe(el);
    }

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("orientationchange", handleViewportChange);
      observer?.disconnect();
    };
  }, [measureTrack]);

  // Keep pill strictly aligned with the real active tab on route switches,
  // returning from sub-routes (e.g. Settings -> Home), and language changes.
  useIsomorphicLayoutEffect(() => {
    if (
      activeIndex < 0 ||
      trackMetricsRef.current.slotWidth <= 0 ||
      gestureRef.current.active ||
      hoveredIndexRef.current !== null
    ) {
      return;
    }
    if (isInPager) {
      if (!isPagerAnimating()) {
        applyPillPosition(activeIndex, false);
      }
      return;
    }
    applyPillPosition(activeIndex, true, PILL_TAP_DURATION_MS);
  }, [activeIndex, isInPager, slotWidth, lang, applyPillPosition]);

  const preloadTab = useCallback(
    (index: number) => {
      const item = MOBILE_NAV_ITEMS[index];
      if (!item || preloadedTabRoutes.has(item.to)) return;
      preloadedTabRoutes.add(item.to);
      void router.preloadRoute({ to: item.to }).catch(() => {
        preloadedTabRoutes.delete(item.to);
      });
    },
    [router],
  );

  const navigateToTab = useCallback(
    (index: number) => {
      const item = MOBILE_NAV_ITEMS[index];
      if (!item) return;
      if (goToTab?.(index)) return;
      if (index === activeIndexRef.current && pathname === item.to) {
        applyPillPosition(index, true, PILL_TAP_DURATION_MS);
        return;
      }
      applyPillPosition(index, true, PILL_TAP_DURATION_MS);
      void router.navigate({ to: item.to });
    },
    [applyPillPosition, goToTab, pathname, router],
  );

  const getIndexFromClientX = useCallback((clientX: number): number => {
    const { left, width } = trackMetricsRef.current;
    if (width <= 0) return 0;
    const relative = clamp(clientX - left, 0, width - 0.01);
    return clamp(Math.floor((relative / width) * TAB_COUNT), 0, TAB_COUNT - 1);
  }, []);

  const resetAllInteractionState = useCallback(() => {
    clearTapCollapseTimer();
    if (scrubRafRef.current) {
      window.cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = 0;
    }
    pendingScrubRef.current = null;
    gestureRef.current.active = false;
    gestureRef.current.pointerId = -1;
    gestureRef.current.hasMoved = false;
    hoveredIndexRef.current = null;
    hoverSettledSlotRef.current = null;
    setHoveredIndex(null);
    setScrubIndex(null);
    applyVelocityStretch(0, true);
    setExpandedState(false);

    const liveIdx = getLiveActiveIndex();
    if (liveIdx >= 0) {
      applyPillPosition(liveIdx, true, PILL_TAP_DURATION_MS);
    }
  }, [
    applyPillPosition,
    applyVelocityStretch,
    clearTapCollapseTimer,
    getLiveActiveIndex,
    setExpandedState,
  ]);

  // Cleanly collapse on window blur / tab switch / unmount
  useEffect(() => {
    const onBlur = () => {
      if (gestureRef.current.active || hoveredIndexRef.current !== null) {
        resetAllInteractionState();
      }
    };
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      clearTapCollapseTimer();
      if (stretchRelaxTimerRef.current) {
        window.clearTimeout(stretchRelaxTimerRef.current);
      }
      if (scrubRafRef.current) {
        window.cancelAnimationFrame(scrubRafRef.current);
      }
    };
  }, [clearTapCollapseTimer, resetAllInteractionState]);

  const flushScrubFrame = useCallback(() => {
    scrubRafRef.current = 0;
    const sample = pendingScrubRef.current;
    pendingScrubRef.current = null;
    const gesture = gestureRef.current;
    if (!sample || !gesture.active) return;

    const { left, width, slotWidth: cachedSlot } = trackMetricsRef.current;
    if (width <= 0 || cachedSlot <= 0) return;

    const dt = Math.max(1, sample.time - gesture.lastTime);
    const vx = (sample.clientX - gesture.lastX) / dt;
    gesture.lastX = sample.clientX;
    gesture.lastTime = sample.time;

    const rawFloat = (sample.clientX - left - cachedSlot / 2) / cachedSlot;
    let rubberFloat = rawFloat;
    if (rawFloat < 0) {
      rubberFloat = Math.max(-EDGE_RUBBER_MAX_SLOTS, rawFloat * EDGE_RUBBER_DAMPING);
    } else if (rawFloat > TAB_COUNT - 1) {
      rubberFloat =
        TAB_COUNT -
        1 +
        Math.min(EDGE_RUBBER_MAX_SLOTS, (rawFloat - (TAB_COUNT - 1)) * EDGE_RUBBER_DAMPING);
    }

    applyPillPosition(rubberFloat, false, 0, true);

    const speedStretch = Math.abs(vx) > 0.12 ? Math.abs(vx) * 0.045 : 0;
    applyVelocityStretch(speedStretch, speedStretch === 0);

    const nextIdx = getIndexFromClientX(sample.clientX);
    if (nextIdx !== gesture.currentIndex) {
      gesture.currentIndex = nextIdx;
      setScrubIndex(nextIdx);
      preloadTab(nextIdx);
    }
  }, [applyPillPosition, applyVelocityStretch, getIndexFromClientX, preloadTab]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      if (trackMetricsRef.current.width <= 0) {
        measureTrack();
      }
      if (trackMetricsRef.current.width <= 0) return;

      clearTapCollapseTimer();

      const pressedIndex = getIndexFromClientX(event.clientX);
      const now = performance.now();
      const gesture = gestureRef.current;

      gesture.active = true;
      gesture.pointerId = event.pointerId;
      gesture.pointerType = event.pointerType;
      gesture.startX = event.clientX;
      gesture.lastX = event.clientX;
      gesture.lastTime = now;
      gesture.pressStartTime = now;
      gesture.pressedIndex = pressedIndex;
      gesture.currentIndex = pressedIndex;
      gesture.hasMoved = false;

      hoverSettledSlotRef.current = null;
      setExpandedState(true);
      setScrubIndex(pressedIndex);

      if (pressedIndex !== getLiveActiveIndex()) {
        applyPillPosition(pressedIndex, true, PILL_HOVER_DURATION_MS);
      }

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic capture failures
      }

      preloadTab(pressedIndex);
    },
    [
      applyPillPosition,
      clearTapCollapseTimer,
      getIndexFromClientX,
      getLiveActiveIndex,
      measureTrack,
      preloadTab,
      setExpandedState,
    ],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;

      // 1. Active press/scrub gesture (touch or mouse drag)
      if (gesture.active && gesture.pointerId === event.pointerId) {
        const dx = Math.abs(event.clientX - gesture.startX);
        if (!gesture.hasMoved && dx < DRAG_THRESHOLD_PX) return;

        gesture.hasMoved = true;
        pendingScrubRef.current = {
          clientX: event.clientX,
          time: performance.now(),
        };

        if (!scrubRafRef.current) {
          scrubRafRef.current = window.requestAnimationFrame(flushScrubFrame);
        }
        return;
      }

      // 2. Desktop hover preview (hover: hover & pointer: fine ONLY)
      if (event.pointerType === "mouse" && supportsFineHover()) {
        if (trackMetricsRef.current.width <= 0) {
          measureTrack();
        }
        if (trackMetricsRef.current.width <= 0) return;

        const nextHover = getIndexFromClientX(event.clientX);
        if (hoverSettledSlotRef.current !== null) {
          if (nextHover === hoverSettledSlotRef.current) {
            // Keep pill cleanly tucked at rest immediately after click until cursor moves to another tab
            return;
          }
          hoverSettledSlotRef.current = null;
        }

        if (hoveredIndexRef.current !== nextHover) {
          hoveredIndexRef.current = nextHover;
          setHoveredIndex(nextHover);
          setExpandedState(true);
          applyPillPosition(nextHover, true, PILL_HOVER_DURATION_MS);
          preloadTab(nextHover);
        }
      }
    },
    [
      applyPillPosition,
      flushScrubFrame,
      getIndexFromClientX,
      measureTrack,
      preloadTab,
      setExpandedState,
    ],
  );

  const handlePointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (gestureRef.current.active) return;
      if (event.pointerType !== "mouse") return;

      hoverSettledSlotRef.current = null;
      if (hoveredIndexRef.current !== null) {
        hoveredIndexRef.current = null;
        setHoveredIndex(null);
        setExpandedState(false);
        const liveIdx = getLiveActiveIndex();
        if (liveIdx >= 0) {
          applyPillPosition(liveIdx, true, PILL_TAP_DURATION_MS);
        }
      }
    },
    [applyPillPosition, getLiveActiveIndex, setExpandedState],
  );

  const finishGesture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const gesture = gestureRef.current;
      if (!gesture.active || gesture.pointerId !== event.pointerId) return;

      if (scrubRafRef.current) {
        window.cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = 0;
      }
      if (pendingScrubRef.current && gesture.hasMoved && !cancelled) {
        // Commit final finger position before settling so target slot is always exact
        gesture.currentIndex = getIndexFromClientX(pendingScrubRef.current.clientX);
      }
      pendingScrubRef.current = null;

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      const wasMoved = gesture.hasMoved;
      const wasMouse = gesture.pointerType === "mouse";
      const heldMs = performance.now() - gesture.pressStartTime;
      const liveActive = getLiveActiveIndex();
      const finalIndex = cancelled
        ? liveActive
        : wasMoved
          ? gesture.currentIndex
          : gesture.pressedIndex;

      gesture.active = false;
      gesture.pointerId = -1;
      gesture.hasMoved = false;

      applyVelocityStretch(0, true);
      hoveredIndexRef.current = null;
      setHoveredIndex(null);
      setScrubIndex(null);

      suppressNextClickRef.current = true;
      window.requestAnimationFrame(() => {
        suppressNextClickRef.current = false;
      });

      if (cancelled) {
        setExpandedState(false);
        if (finalIndex >= 0) {
          applyPillPosition(finalIndex, true, PILL_TAP_DURATION_MS);
        }
        return;
      }

      if (wasMouse && finalIndex >= 0) {
        // Keep lens cleanly tucked after click until cursor moves to another tab or leaves the bar
        hoverSettledSlotRef.current = finalIndex;
      }

      if (finalIndex >= 0) {
        navigateToTab(finalIndex);
      }

      // On a quick touch tap, keep a brief ~100ms droplet swell at glide start before smoothly
      // shrinking back down into the normal resting pill; on scrub release or mouse click, shrink now.
      const remainingSwellMs =
        !wasMoved && !wasMouse && !prefersReducedMotion()
          ? Math.max(0, QUICK_TAP_SWELL_MS - heldMs)
          : 0;

      if (remainingSwellMs > 12) {
        clearTapCollapseTimer();
        tapCollapseTimerRef.current = window.setTimeout(() => {
          tapCollapseTimerRef.current = 0;
          if (!gestureRef.current.active && hoveredIndexRef.current === null) {
            setExpandedState(false);
          }
        }, remainingSwellMs);
      } else {
        setExpandedState(false);
      }
    },
    [
      applyPillPosition,
      applyVelocityStretch,
      clearTapCollapseTimer,
      getIndexFromClientX,
      getLiveActiveIndex,
      navigateToTab,
      setExpandedState,
    ],
  );

  const previewIndex = scrubIndex !== null ? scrubIndex : hoveredIndex;
  const highlightedIndex = previewIndex !== null ? previewIndex : activeIndex;
  const showCapsule = highlightedIndex >= 0;

  return (
    <nav
      aria-label="Primary navigation"
      data-no-tab-swipe="true"
      className="liquid-glass-nav fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[436px] px-3.5 pb-[max(0.875rem,calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+0.375rem))] md:hidden"
    >
      <div
        className="liquid-glass-dock relative mx-auto h-[66px] w-full overflow-visible rounded-full p-[5px] touch-none select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishGesture(e, false)}
        onPointerCancel={(e) => finishGesture(e, true)}
        onPointerLeave={handlePointerLeave}
      >
        {/* Separate rounded bar background layer so the expanded lens can pop cleanly above & below */}
        <div
          aria-hidden="true"
          className="liquid-glass-dock-bg pointer-events-none absolute inset-0 z-0 rounded-full"
        />

        <div
          ref={trackRef}
          className="relative z-10 grid h-full w-full grid-cols-5 items-center overflow-visible"
        >
          {/* Layer 1: Outer Position Track driven EXCLUSIVELY by translate3d(x, 0, 0) */}
          <div
            ref={pillRef}
            aria-hidden="true"
            className="liquid-glass-capsule pointer-events-none absolute top-0 bottom-0 left-0 z-0 rounded-full"
            style={{
              width: slotWidth > 0 ? `${slotWidth}px` : `${100 / TAB_COUNT}%`,
              opacity: showCapsule ? 1 : 0,
            }}
          >
            {/* Layer 2: Inner Morphing Lens (scale + opacity ONLY; pops above/below bar edge on press/hover) */}
            <div
              ref={lensRef}
              data-expanded={lensExpanded ? "true" : "false"}
              className="liquid-glass-lens"
            >
              <div ref={stretchRef} className="liquid-glass-lens-stretch">
                <div className="liquid-glass-lens-rest" />
                <div className="liquid-glass-lens-shell" />
              </div>
            </div>
          </div>

          {MOBILE_NAV_ITEMS.map((item, index) => {
            const { to, icon: Icon, key } = item;
            const isCurrentRoute = index === activeIndex;
            const isHighlighted = index === highlightedIndex;
            const isMagnified =
              lensExpanded &&
              ((previewIndex !== null && index === previewIndex) ||
                (previewIndex === null && isCurrentRoute));

            return (
              <Link
                key={to}
                to={to}
                preload="intent"
                draggable={false}
                onTouchStart={() => preloadTab(index)}
                aria-current={isCurrentRoute ? "page" : undefined}
                onClick={(event) => {
                  if (suppressNextClickRef.current) {
                    event.preventDefault();
                    return;
                  }
                  if (goToTab?.(index)) {
                    event.preventDefault();
                  }
                }}
                className={`relative z-10 flex h-full min-w-0 flex-col items-center justify-center rounded-full px-1 text-center outline-none transition-colors duration-200 ease-out focus-visible:ring-2 focus-visible:ring-primary/40 dark:focus-visible:ring-[#34D399]/60 ${
                  isHighlighted
                    ? "text-primary dark:text-[#34D399]"
                    : "text-[#334155] hover:text-slate-900 dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                }`}
              >
                <span
                  data-magnified={isMagnified ? "true" : "false"}
                  className="liquid-glass-tab-content flex flex-col items-center justify-center gap-[2px] py-0.5"
                >
                  <span className="relative grid size-[21px] shrink-0 place-items-center">
                    <Icon
                      className="size-[19px]"
                      strokeWidth={isHighlighted ? 2.35 : 1.9}
                    />
                  </span>

                  <span
                    className={`max-w-full whitespace-nowrap text-[10px] leading-[1.12] tracking-[-0.01em] transition-colors duration-200 ease-out ${
                      isHighlighted
                        ? "font-semibold text-primary dark:text-[#34D399]"
                        : "font-medium text-[#334155] dark:text-[#9AA8A0]"
                    }`}
                  >
                    {t(key)}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
});
