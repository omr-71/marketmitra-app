import { useEffect, useLayoutEffect, useRef } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

type MainTabRoute = "/home" | "/crops" | "/diagnose" | "/link" | "/profile";

const MAIN_TABS: readonly {
  to: MainTabRoute;
  matchPaths: readonly string[];
}[] = [
  { to: "/home", matchPaths: ["/home"] },
  { to: "/crops", matchPaths: ["/crops", "/markets", "/market/", "/predict"] },
  { to: "/diagnose", matchPaths: ["/diagnose"] },
  { to: "/link", matchPaths: ["/link"] },
  { to: "/profile", matchPaths: ["/profile", "/settings"] },
];

const SWIPEABLE_PATH_TO_INDEX: Record<string, number> = {
  "/home": 0,
  "/crops": 1,
  "/markets": 1,
  "/diagnose": 2,
  "/link": 3,
  "/profile": 4,
};

const LOCK_THRESHOLD_PX = 16;
const HORIZONTAL_DOMINANCE_RATIO = 1.4;
const NAVIGATE_THRESHOLD_PX = 55;
const FLICK_VELOCITY_PX_PER_MS = 0.35;
const FLICK_MIN_PX = 30;
const MAX_SWIPE_DURATION_MS = 850;
const EDGE_GUARD_PX = 18;
const MOBILE_BREAKPOINT_PX = 768;

const BLOCKED_START_SELECTOR =
  'input, textarea, select, [role="slider"], [contenteditable="true"], [data-no-tab-swipe], [data-no-page-swipe], nav, .recharts-wrapper, .recharts-surface';

const MODAL_OPEN_SELECTOR =
  '[role="dialog"][aria-modal="true"], [data-radix-dialog-content], [data-vaul-drawer]';

function getMainTabIndex(pathname: string): number {
  return MAIN_TABS.findIndex((item) =>
    item.matchPaths.some((prefix) =>
      prefix === "/home"
        ? pathname === "/home"
        : pathname === prefix || pathname.startsWith(prefix),
    ),
  );
}

function getSwipeableTabIndex(pathname: string): number {
  return SWIPEABLE_PATH_TO_INDEX[pathname] ?? -1;
}

function isModalOrDrawerOpen(): boolean {
  if (typeof document === "undefined") return false;
  if (document.body.style.overflow === "hidden") return true;
  return Boolean(document.querySelector(MODAL_OPEN_SELECTOR));
}

function isInsideHorizontalScroller(target: HTMLElement | null): boolean {
  let el: HTMLElement | null = target;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    const overflowX = style.overflowX;
    if (
      (overflowX === "auto" || overflowX === "scroll") &&
      el.scrollWidth > el.clientWidth + 2
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * WhatsApp-style horizontal page swipe + directional slide transitions across
 * MarketMitra's 5 main bottom-nav tabs:
 *   0: Home -> 1: Markets -> 2: Diagnose -> 3: Mitra Link -> 4: Profile
 *
 * Returns `pageRef` to attach to the authenticated page wrapper around `<Outlet />`.
 * BottomNav and SideNav remain completely fixed and stationary outside `pageRef`.
 */
export function useTabSwipeNavigation() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pageRef = useRef<HTMLDivElement | null>(null);

  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const activeTabIndex = getMainTabIndex(pathname);
  const prevTabIndexRef = useRef<number>(activeTabIndex);

  // 1. Directional slide animation whenever active main tab changes (Tap OR Swipe)
  useIsomorphicLayoutEffect(() => {
    const prevIdx = prevTabIndexRef.current;
    prevTabIndexRef.current = activeTabIndex;

    if (
      prevIdx === -1 ||
      activeTabIndex === -1 ||
      prevIdx === activeTabIndex ||
      prefersReducedMotion()
    ) {
      return;
    }

    const el = pageRef.current;
    if (!el) return;

    const animClass =
      activeTabIndex > prevIdx ? "mm-tab-enter-right" : "mm-tab-enter-left";

    // Clear any leftover drag inline transforms before starting the entrance slide
    el.style.transition = "";
    el.style.transform = "";
    el.style.opacity = "";
    el.style.willChange = "";

    el.classList.remove("mm-tab-enter-right", "mm-tab-enter-left");
    // Force reflow so rapid sequential tab taps replay cleanly
    void el.offsetWidth;
    el.classList.add(animClass);

    let cleared = false;
    const cleanup = () => {
      if (cleared) return;
      cleared = true;
      el.classList.remove("mm-tab-enter-right", "mm-tab-enter-left");
    };

    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.target === el) cleanup();
    };

    el.addEventListener("animationend", onAnimationEnd);
    const fallbackTimer = window.setTimeout(cleanup, 280);

    return () => {
      el.removeEventListener("animationend", onAnimationEnd);
      window.clearTimeout(fallbackTimer);
      cleanup();
    };
  }, [activeTabIndex]);

  // 2. WhatsApp-style full-page horizontal touch swipe with live finger resistance
  useEffect(() => {
    if (typeof window === "undefined") return;

    let active = false;
    let axis: "pending" | "x" | "y" = "pending";
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let startTime = 0;
    let snapBackTimer = 0;

    const clearInlineDrag = (animateBack: boolean) => {
      const el = pageRef.current;
      if (!el) return;

      if (snapBackTimer) {
        window.clearTimeout(snapBackTimer);
        snapBackTimer = 0;
      }

      if (!animateBack || prefersReducedMotion()) {
        el.style.transition = "";
        el.style.transform = "";
        el.style.opacity = "";
        el.style.willChange = "";
        return;
      }

      el.style.transition =
        "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease";
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
      snapBackTimer = window.setTimeout(() => {
        el.style.transition = "";
        el.style.transform = "";
        el.style.opacity = "";
        el.style.willChange = "";
        snapBackTimer = 0;
      }, 215);
    };

    const resetGesture = (animateBack = false) => {
      const wasHorizontal = active && axis === "x";
      active = false;
      axis = "pending";
      lastDx = 0;
      if (wasHorizontal) {
        clearInlineDrag(animateBack);
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      resetGesture(false);

      if (window.innerWidth >= MOBILE_BREAKPOINT_PX) return;
      if (event.touches.length !== 1) return;

      const currentIdx = getSwipeableTabIndex(pathnameRef.current);
      if (currentIdx === -1) return;
      if (isModalOrDrawerOpen()) return;

      const touch = event.touches[0];
      if (!touch) return;

      // Preserve native OS back-swipe from screen edges
      if (
        touch.clientX < EDGE_GUARD_PX ||
        touch.clientX > window.innerWidth - EDGE_GUARD_PX
      ) {
        return;
      }

      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target) {
        if (target.closest(BLOCKED_START_SELECTOR)) return;
        if (isInsideHorizontalScroller(target)) return;
      }

      active = true;
      axis = "pending";
      startX = touch.clientX;
      startY = touch.clientY;
      lastDx = 0;
      startTime = performance.now();

      // Warm adjacent tab routes so swipe navigation renders instantaneously
      const prevTab = MAIN_TABS[currentIdx - 1];
      const nextTab = MAIN_TABS[currentIdx + 1];
      if (prevTab) void router.preloadRoute({ to: prevTab.to }).catch(() => {});
      if (nextTab) void router.preloadRoute({ to: nextTab.to }).catch(() => {});
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!active || axis === "y") return;
      if (event.touches.length !== 1) {
        resetGesture(true);
        return;
      }

      const touch = event.touches[0];
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (axis === "pending") {
        if (absDx <= LOCK_THRESHOLD_PX && absDy <= LOCK_THRESHOLD_PX) return;
        if (absDx > LOCK_THRESHOLD_PX && absDx > absDy * HORIZONTAL_DOMINANCE_RATIO) {
          axis = "x";
        } else {
          axis = "y";
          return;
        }
      }

      lastDx = dx;
      if (prefersReducedMotion()) return;

      const el = pageRef.current;
      if (!el) return;

      const currentIdx = getSwipeableTabIndex(pathnameRef.current);
      const pullingPastBoundary =
        (currentIdx === 0 && dx > 0) ||
        (currentIdx === MAIN_TABS.length - 1 && dx < 0);

      const visualX = pullingPastBoundary
        ? Math.sign(dx) * Math.min(24, absDx * 0.14)
        : Math.sign(dx) * Math.min(72, absDx * 0.36);

      const progress = Math.min(1, Math.abs(visualX) / 72);
      el.classList.remove("mm-tab-enter-right", "mm-tab-enter-left");
      el.style.transition = "none";
      el.style.willChange = "transform, opacity";
      el.style.transform = `translate3d(${visualX}px, 0, 0)`;
      el.style.opacity = pullingPastBoundary ? "1" : String(1 - progress * 0.14);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!active) return;
      const wasHorizontal = axis === "x";
      const dx = lastDx;
      const elapsed = Math.max(performance.now() - startTime, 1);

      active = false;
      axis = "pending";
      lastDx = 0;

      if (!wasHorizontal) return;
      if (
        window.innerWidth >= MOBILE_BREAKPOINT_PX ||
        isModalOrDrawerOpen() ||
        elapsed > MAX_SWIPE_DURATION_MS
      ) {
        clearInlineDrag(true);
        return;
      }

      const touch = event.changedTouches[0];
      const finalDx = touch ? touch.clientX - startX : dx;
      const absDx = Math.abs(finalDx);
      const velocity = finalDx / elapsed; // px/ms

      const passedDistance = absDx >= NAVIGATE_THRESHOLD_PX;
      const passedFlick =
        Math.abs(velocity) >= FLICK_VELOCITY_PX_PER_MS && absDx >= FLICK_MIN_PX;

      if (!passedDistance && !passedFlick) {
        clearInlineDrag(true);
        return;
      }

      const currentIdx = getSwipeableTabIndex(pathnameRef.current);
      if (currentIdx === -1) {
        clearInlineDrag(true);
        return;
      }

      // Swipe left (finalDx < 0) -> next tab; swipe right (finalDx > 0) -> previous tab
      const targetTab = MAIN_TABS[finalDx < 0 ? currentIdx + 1 : currentIdx - 1];
      if (!targetTab) {
        clearInlineDrag(true);
        return;
      }

      // Clear inline drag immediately so the incoming page plays its crisp directional slide
      clearInlineDrag(false);
      void router.navigate({ to: targetTab.to });
    };

    const onTouchCancel = () => resetGesture(true);

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      if (snapBackTimer) window.clearTimeout(snapBackTimer);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [router]);

  return { pageRef };
}
