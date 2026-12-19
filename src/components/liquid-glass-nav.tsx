import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Home, Store, Stethoscope, Handshake, User } from "lucide-react";
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useSpring,
  useVelocity,
} from "motion/react";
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
const DRAG_THRESHOLD_PX = 5;
const HOLD_DELAY_MS = 115;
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
  const prefersReducedMotion = useReducedMotion();

  const activeIndex =
    activePagerTabIndex !== null && activePagerTabIndex !== undefined
      ? activePagerTabIndex
      : getActiveIndex(pathname);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const capsuleRef = useRef<HTMLDivElement | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const isDraggingRef = useRef(false);

  const slotWidth = trackWidth > 0 ? trackWidth / TAB_COUNT : 0;

  // Smooth GPU-accelerated iOS spring physics for the shared sliding capsule.
  const rawX = useMotionValue(0);
  const springX = useSpring(rawX, {
    stiffness: prefersReducedMotion ? 1000 : 460,
    damping: prefersReducedMotion ? 100 : 32,
    mass: 0.65,
  });

  // Two-state Liquid Glass capsule motion ("Transitions" expanded -> "Normal" settled).
  const velocityX = useVelocity(springX);
  const targetXRef = useRef(0);
  const capsuleScaleX = useMotionValue(1);
  const capsuleScaleY = useMotionValue(1);
  const springScaleX = useSpring(capsuleScaleX, {
    stiffness: prefersReducedMotion ? 1000 : 460,
    damping: prefersReducedMotion ? 100 : 28,
    mass: 0.56,
  });
  const springScaleY = useSpring(capsuleScaleY, {
    stiffness: prefersReducedMotion ? 1000 : 460,
    damping: prefersReducedMotion ? 100 : 28,
    mass: 0.56,
  });

  const setCapsuleState = useCallback(
    (state: "normal" | "transitioning") => {
      if (prefersReducedMotion || state === "normal") {
        capsuleScaleX.set(1);
        capsuleScaleY.set(1);
        capsuleRef.current?.setAttribute("data-state", "normal");
        return;
      }
      capsuleScaleX.set(1.12);
      capsuleScaleY.set(1.08);
      capsuleRef.current?.setAttribute("data-state", "transitioning");
    },
    [capsuleScaleX, capsuleScaleY, prefersReducedMotion],
  );

  useEffect(() => {
    isDraggingRef.current = isDragging;
    if (prefersReducedMotion) {
      setCapsuleState("normal");
      return;
    }
    if (isDragging) {
      setCapsuleState("transitioning");
    } else if (
      Math.abs(springX.get() - targetXRef.current) < 4 &&
      Math.abs(velocityX.get()) < 45
    ) {
      setCapsuleState("normal");
    }
  }, [isDragging, prefersReducedMotion, setCapsuleState, springX, velocityX]);

  useMotionValueEvent(springX, "change", (latestX) => {
    if (prefersReducedMotion || isDraggingRef.current) return;
    const distance = Math.abs(latestX - targetXRef.current);
    const speed = Math.abs(velocityX.get());
    if (distance < 4 && speed < 55) {
      setCapsuleState("normal");
    }
  });

  useMotionValueEvent(velocityX, "change", (latestVelocity) => {
    if (prefersReducedMotion || isDraggingRef.current) return;
    const distance = Math.abs(springX.get() - targetXRef.current);
    if (Math.abs(latestVelocity) < 18 && distance < 4) {
      setCapsuleState("normal");
    }
  });

  const gestureRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    pressedIndex: -1,
    currentIndex: -1,
    hasMoved: false,
    holdTimer: 0,
    rectLeft: 0,
    rectWidth: 0,
  });

  const suppressNextClickRef = useRef(false);
  const hasInitializedPositionRef = useRef(false);

  // Measure the inner glass track accurately across viewport & orientation changes.
  useIsomorphicLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const measure = () => {
      const nextWidth = el.getBoundingClientRect().width;
      if (nextWidth > 0) {
        setTrackWidth((prev) => (Math.abs(prev - nextWidth) < 0.5 ? prev : nextWidth));
      }
    };

    measure();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Sync capsule position to active route whenever not actively dragging.
  useIsomorphicLayoutEffect(() => {
    if (slotWidth <= 0 || isDragging) return;
    if (activeIndex < 0) return;

    const targetX = activeIndex * slotWidth;
    targetXRef.current = targetX;
    if (!hasInitializedPositionRef.current || prefersReducedMotion) {
      rawX.jump(targetX);
      springX.jump(targetX);
      hasInitializedPositionRef.current = true;
      setCapsuleState("normal");
    } else {
      if (Math.abs(springX.get() - targetX) > 2) {
        setCapsuleState("transitioning");
      }
      rawX.set(targetX);
    }
  }, [activeIndex, slotWidth, isDragging, prefersReducedMotion, rawX, springX, setCapsuleState]);

  // Clean up any pending hold timer on unmount.
  useEffect(() => {
    const gesture = gestureRef.current;
    return () => {
      if (gesture.holdTimer) {
        window.clearTimeout(gesture.holdTimer);
      }
    };
  }, []);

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

  // Warm all 5 primary bottom-tab routes immediately during idle time for instant tab switches.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const warmTabs = () => {
      if (cancelled) return;
      MOBILE_NAV_ITEMS.forEach((_, idx) => preloadTab(idx));
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(warmTabs, { timeout: 600 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }
    const timer = window.setTimeout(warmTabs, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [preloadTab]);

  const navigateToTab = useCallback(
    (index: number) => {
      const item = MOBILE_NAV_ITEMS[index];
      if (!item) return;
      if (goToTab?.(index)) return;
      if (index === activeIndex && pathname === item.to) return;
      void router.navigate({ to: item.to });
    },
    [activeIndex, goToTab, pathname, router],
  );

  const getIndexFromClientX = useCallback((clientX: number, rectLeft: number, rectWidth: number) => {
    if (rectWidth <= 0) return 0;
    const relative = clamp(clientX - rectLeft, 0, rectWidth - 0.01);
    return clamp(Math.floor((relative / rectWidth) * TAB_COUNT), 0, TAB_COUNT - 1);
  }, []);

  const updateCapsuleForPointer = useCallback(
    (clientX: number, rectLeft: number, rectWidth: number) => {
      if (rectWidth <= 0) return;
      const currentSlot = rectWidth / TAB_COUNT;
      const centeredX = clamp(
        clientX - rectLeft - currentSlot / 2,
        0,
        Math.max(0, rectWidth - currentSlot),
      );
      rawX.set(centeredX);
    },
    [rawX],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const track = trackRef.current;
      if (!track) return;

      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;

      const pressedIndex = getIndexFromClientX(event.clientX, rect.left, rect.width);
      const gesture = gestureRef.current;

      if (gesture.holdTimer) {
        window.clearTimeout(gesture.holdTimer);
      }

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
        // Ignore capture failures on synthetic events.
      }

      preloadTab(pressedIndex);

      // Hold-in-place elevates the liquid-glass lens so the user feels drag readiness.
      gesture.holdTimer = window.setTimeout(() => {
        if (!gestureRef.current.active) return;
        setIsDragging(true);
        setDragIndex(gestureRef.current.currentIndex);
        updateCapsuleForPointer(
          gestureRef.current.startX,
          gestureRef.current.rectLeft,
          gestureRef.current.rectWidth,
        );
      }, HOLD_DELAY_MS);
    },
    [getIndexFromClientX, preloadTab, updateCapsuleForPointer],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;
      if (!gesture.active || gesture.pointerId !== event.pointerId) return;

      const dx = Math.abs(event.clientX - gesture.startX);
      if (!gesture.hasMoved && dx < DRAG_THRESHOLD_PX && !isDragging) {
        return;
      }

      if (!gesture.hasMoved) {
        gesture.hasMoved = true;
        if (gesture.holdTimer) {
          window.clearTimeout(gesture.holdTimer);
          gesture.holdTimer = 0;
        }
        setIsDragging(true);
      }

      updateCapsuleForPointer(event.clientX, gesture.rectLeft, gesture.rectWidth);

      const hoveredIndex = getIndexFromClientX(
        event.clientX,
        gesture.rectLeft,
        gesture.rectWidth,
      );

      if (hoveredIndex !== gesture.currentIndex) {
        gesture.currentIndex = hoveredIndex;
        setDragIndex(hoveredIndex);
        preloadTab(hoveredIndex);
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          try {
            navigator.vibrate(6);
          } catch {
            // Haptics unsupported or blocked.
          }
        }
      } else if (dragIndex !== hoveredIndex) {
        setDragIndex(hoveredIndex);
      }
    },
    [dragIndex, getIndexFromClientX, isDragging, preloadTab, updateCapsuleForPointer],
  );

  const finishGesture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const gesture = gestureRef.current;
      if (!gesture.active || gesture.pointerId !== event.pointerId) return;

      if (gesture.holdTimer) {
        window.clearTimeout(gesture.holdTimer);
        gesture.holdTimer = 0;
      }

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors.
      }

      const finalIndex = cancelled
        ? activeIndex
        : gesture.hasMoved
          ? gesture.currentIndex
          : gesture.pressedIndex;

      gesture.active = false;
      gesture.pointerId = -1;
      gesture.hasMoved = false;

      // Suppress the synthetic click event that follows pointerup so navigation runs once.
      suppressNextClickRef.current = true;
      window.requestAnimationFrame(() => {
        suppressNextClickRef.current = false;
      });

      setIsDragging(false);
      setDragIndex(null);

      if (finalIndex >= 0 && slotWidth > 0) {
        const targetX = finalIndex * slotWidth;
        targetXRef.current = targetX;
        if (Math.abs(springX.get() - targetX) > 3) {
          setCapsuleState("transitioning");
        } else {
          setCapsuleState("normal");
        }
        rawX.set(targetX);
      } else {
        setCapsuleState("normal");
      }

      if (!cancelled && finalIndex >= 0) {
        navigateToTab(finalIndex);
      }
    },
    [activeIndex, navigateToTab, rawX, setCapsuleState, slotWidth, springX],
  );

  const highlightedIndex = isDragging && dragIndex !== null ? dragIndex : activeIndex;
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
          {/* Single shared raised Liquid Glass lens capsule */}
          <motion.div
            ref={capsuleRef}
            aria-hidden="true"
            data-state="normal"
            className="liquid-glass-capsule pointer-events-none absolute top-0 bottom-0 left-0 z-0 rounded-full"
            style={
              slotWidth > 0
                ? {
                    width: `${slotWidth}px`,
                    x: springX,
                    z: 0,
                    scaleX: springScaleX,
                    scaleY: springScaleY,
                  }
                : {
                    width: `${100 / TAB_COUNT}%`,
                    left: `${Math.max(0, highlightedIndex) * (100 / TAB_COUNT)}%`,
                  }
            }
            initial={false}
            animate={{
              opacity: showCapsule ? 1 : 0,
            }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.16 }}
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
                className={`relative z-10 flex h-full min-w-0 flex-col items-center justify-center gap-[3px] rounded-full px-1 text-center outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-emerald-700/40 dark:focus-visible:ring-emerald-400/60 ${
                  isHighlighted
                    ? "text-[#14532d] dark:text-emerald-400"
                    : "text-[#334155] hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <motion.span
                  className="relative grid size-5 shrink-0 place-items-center"
                  initial={false}
                  animate={
                    prefersReducedMotion
                      ? { scale: 1, y: 0 }
                      : {
                          scale: isHighlighted ? (isDragging ? 1.1 : 1.05) : 1,
                          y: isHighlighted ? (isDragging ? -1 : -0.5) : 0,
                        }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : {
                          type: "spring",
                          stiffness: 520,
                          damping: 26,
                          mass: 0.6,
                        }
                  }
                >
                  <Icon
                    className="size-[19px]"
                    strokeWidth={isHighlighted ? 2.35 : 1.9}
                  />
                </motion.span>

                <span
                  className={`max-w-full whitespace-nowrap text-[10px] leading-none tracking-[-0.01em] transition-colors duration-200 ${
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
