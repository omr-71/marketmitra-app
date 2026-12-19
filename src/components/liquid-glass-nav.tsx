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

export const LiquidGlassBottomNav = memo(function LiquidGlassBottomNav() {
  const { t } = useLang();
  const { goToTab } = useShell();
  const { activePagerTabIndex } = useTabNav();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const isInPager = activePagerTabIndex !== null && activePagerTabIndex !== undefined;
  const activeIndex = isInPager ? activePagerTabIndex : getActiveIndex(pathname);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const slotWidthRef = useRef<number>(0);
  const pillTransitionIsNoneRef = useRef<boolean>(true);
  const activeIndexRef = useRef<number>(activeIndex);
  const isInPagerRef = useRef<boolean>(isInPager);
  activeIndexRef.current = activeIndex;
  isInPagerRef.current = isInPager;

  const [slotWidth, setSlotWidth] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const gestureRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    pressedIndex: -1,
    currentIndex: -1,
    hasMoved: false,
    rectLeft: 0,
    rectWidth: 0,
  });

  const suppressNextClickRef = useRef(false);

  /**
   * Single GPU-composited pill controller shared between 5-tab swipes and icon taps.
   * Flushes style ONCE whenever transitioning from `transition: none` to an animated
   * glide so Chromium Android WebView always smoothly animates instead of teleporting.
   */
  const applyPillProgress = useCallback(
    (floatIndex: number, animate: boolean, durationMs: number = PILL_TAP_DURATION_MS) => {
      const pill = pillRef.current;
      const width = slotWidthRef.current;
      if (!pill || width <= 0) return;

      if (animate && pillTransitionIsNoneRef.current) {
        void pill.offsetWidth;
      }

      const clamped = clamp(floatIndex, 0, TAB_COUNT - 1);
      const pillOffsetPx = clamped * width;
      pill.style.transition = animate
        ? `transform ${durationMs}ms ${PILL_GLIDE_EASING}`
        : "none";
      pill.style.transform = `translate3d(${pillOffsetPx}px, 0, 0)`;
      pillTransitionIsNoneRef.current = !animate;
    },
    [],
  );

  // Register direct DOM pill driver so 5-tab pager drives BOTH track & pill from one controller
  useEffect(() => {
    registerBottomPillDriver({
      setProgress: applyPillProgress,
    });
    return () => {
      registerBottomPillDriver(null);
    };
  }, [applyPillProgress]);

  // Measure the inner glass track ONCE on mount + ResizeObserver (NEVER re-runs on tab switches,
  // so changing activeIndex never tears down the observer or cancels an active pill glide!).
  useIsomorphicLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const measure = () => {
      const nextWidth = el.getBoundingClientRect().width;
      if (nextWidth > 0) {
        const nextSlot = nextWidth / TAB_COUNT;
        if (Math.abs(slotWidthRef.current - nextSlot) >= 0.25) {
          slotWidthRef.current = nextSlot;
          setSlotWidth(nextSlot);
          const liveIdx = isInPagerRef.current
            ? getCurrentPagerIndex()
            : activeIndexRef.current;
          if (liveIdx >= 0) {
            applyPillProgress(liveIdx, false);
          }
        }
      }
    };

    measure();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [applyPillProgress]);

  // Sync pill softly when navigating outside the 5-tab pager (e.g., /markets, /settings).
  // Inside the 5-tab pager, useNativeTabPager is the sole controller of pill transform.
  useIsomorphicLayoutEffect(() => {
    if (isInPager) return;
    if (activeIndex < 0 || slotWidthRef.current <= 0 || gestureRef.current.active) return;
    applyPillProgress(activeIndex, true, PILL_TAP_DURATION_MS);
  }, [activeIndex, isInPager, slotWidth, applyPillProgress]);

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
      if (index === activeIndex && pathname === item.to) {
        applyPillProgress(index, true, PILL_TAP_DURATION_MS);
        return;
      }
      applyPillProgress(index, true, PILL_TAP_DURATION_MS);
      void router.navigate({ to: item.to });
    },
    [activeIndex, applyPillProgress, goToTab, pathname, router],
  );

  const getIndexFromClientX = useCallback((clientX: number, rectLeft: number, rectWidth: number) => {
    if (rectWidth <= 0) return 0;
    const relative = clamp(clientX - rectLeft, 0, rectWidth - 0.01);
    return clamp(Math.floor((relative / rectWidth) * TAB_COUNT), 0, TAB_COUNT - 1);
  }, []);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const track = trackRef.current;
      if (!track) return;

      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;

      const pressedIndex = getIndexFromClientX(event.clientX, rect.left, rect.width);
      const gesture = gestureRef.current;

      gesture.active = true;
      gesture.pointerId = event.pointerId;
      gesture.startX = event.clientX;
      gesture.pressedIndex = pressedIndex;
      gesture.currentIndex = pressedIndex;
      gesture.hasMoved = false;
      gesture.rectLeft = rect.left;
      gesture.rectWidth = rect.width;

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic capture failures
      }

      preloadTab(pressedIndex);
    },
    [getIndexFromClientX, preloadTab],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;
      if (!gesture.active || gesture.pointerId !== event.pointerId) return;

      const dx = Math.abs(event.clientX - gesture.startX);
      if (!gesture.hasMoved && dx < DRAG_THRESHOLD_PX) return;

      gesture.hasMoved = true;

      if (gesture.rectWidth > 0) {
        const currentSlot = gesture.rectWidth / TAB_COUNT;
        const floatIdx = clamp(
          (event.clientX - gesture.rectLeft - currentSlot / 2) / currentSlot,
          0,
          TAB_COUNT - 1,
        );
        applyPillProgress(floatIdx, false);
      }

      const hoveredIndex = getIndexFromClientX(
        event.clientX,
        gesture.rectLeft,
        gesture.rectWidth,
      );
      if (hoveredIndex !== gesture.currentIndex) {
        gesture.currentIndex = hoveredIndex;
        setDragIndex(hoveredIndex);
        preloadTab(hoveredIndex);
      }
    },
    [applyPillProgress, getIndexFromClientX, preloadTab],
  );

  const finishGesture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const gesture = gestureRef.current;
      if (!gesture.active || gesture.pointerId !== event.pointerId) return;

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      const finalIndex = cancelled
        ? activeIndex
        : gesture.hasMoved
          ? gesture.currentIndex
          : gesture.pressedIndex;

      gesture.active = false;
      gesture.pointerId = -1;
      gesture.hasMoved = false;

      suppressNextClickRef.current = true;
      window.requestAnimationFrame(() => {
        suppressNextClickRef.current = false;
      });

      setDragIndex(null);

      if (cancelled) {
        if (finalIndex >= 0) {
          applyPillProgress(finalIndex, true, PILL_TAP_DURATION_MS);
        }
        return;
      }

      if (finalIndex >= 0) {
        // Softly glides the pill (280ms cubic-bezier(0.22, 1, 0.36, 1)) via goToTab / navigateToTab
        navigateToTab(finalIndex);
      }
    },
    [activeIndex, applyPillProgress, navigateToTab],
  );

  const highlightedIndex = dragIndex !== null ? dragIndex : activeIndex;
  const showCapsule = highlightedIndex >= 0;

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[436px] px-3.5 pb-[max(0.75rem,var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] md:hidden"
    >
      <div
        className="liquid-glass-dock relative mx-auto h-[66px] w-full rounded-full p-[5px] touch-none select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishGesture(e, false)}
        onPointerCancel={(e) => finishGesture(e, true)}
      >
        <div
          ref={trackRef}
          className="relative grid h-full w-full grid-cols-5 items-center"
        >
          {/* Single shared GPU-composited active pill synced 1:1 with the 5-tab pager & icon taps */}
          <div
            ref={pillRef}
            aria-hidden="true"
            data-state="normal"
            className="liquid-glass-capsule pointer-events-none absolute top-0 bottom-0 left-0 z-0 rounded-full"
            style={{
              width: slotWidth > 0 ? `${slotWidth}px` : `${100 / TAB_COUNT}%`,
              opacity: showCapsule ? 1 : 0,
            }}
          />

          {MOBILE_NAV_ITEMS.map((item, index) => {
            const { to, icon: Icon, key } = item;
            const isCurrentRoute = index === activeIndex;
            const isHighlighted = index === highlightedIndex;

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
                className={`relative z-10 flex h-full min-w-0 flex-col items-center justify-center gap-[3px] rounded-full px-1 text-center outline-none transition-colors duration-200 ease-out focus-visible:ring-2 focus-visible:ring-emerald-700/40 dark:focus-visible:ring-emerald-400/60 ${
                  isHighlighted
                    ? "text-[#14532d] dark:text-emerald-400"
                    : "text-[#334155] hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <span
                  className={`relative grid size-5 shrink-0 place-items-center transition-transform duration-200 ease-out ${
                    isHighlighted ? "scale-105" : "scale-100"
                  }`}
                >
                  <Icon
                    className="size-[19px]"
                    strokeWidth={isHighlighted ? 2.35 : 1.9}
                  />
                </span>

                <span
                  className={`max-w-full whitespace-nowrap text-[10px] leading-none tracking-[-0.01em] transition-colors duration-200 ease-out ${
                    isHighlighted
                      ? "font-semibold text-[#14532d] dark:text-emerald-400"
                      : "font-medium text-[#334155] dark:text-slate-300"
                  }`}
                >
                  {t(key)}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
});
