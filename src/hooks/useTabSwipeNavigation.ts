import { useEffect, useRef } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";

const MAIN_MOBILE_TABS = [
  "/home",
  "/crops",
  "/diagnose",
  "/link",
  "/profile",
] as const;

const MIN_SWIPE_X_PX = 80;
const HORIZONTAL_DOMINANCE_RATIO = 1.8;
const MAX_SWIPE_DURATION_MS = 750;
const EDGE_GUARD_PX = 24;
const MOBILE_BREAKPOINT_PX = 768;

const INTERACTIVE_SELECTOR =
  'input, textarea, select, button, [role="slider"], [contenteditable="true"], [data-no-tab-swipe], nav';

const MODAL_OPEN_SELECTOR =
  '[role="dialog"][aria-modal="true"], [data-radix-dialog-content], [data-vaul-drawer]';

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

/**
 * WhatsApp-style intentional horizontal swipe navigation between the 5 main mobile tabs.
 * Strictly guarded against vertical scrolling, diagonal thumbs, modals, buttons, inputs,
 * edge back-gestures, and nested horizontal scrollers.
 */
export function useTabSwipeNavigation() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    if (typeof window === "undefined") return;

    let tracking = false;
    let startX = 0;
    let startY = 0;
    let maxAbsDy = 0;
    let startTime = 0;

    const reset = () => {
      tracking = false;
      maxAbsDy = 0;
    };

    const onTouchStart = (event: TouchEvent) => {
      reset();

      // Mobile viewport & single-finger touch only
      if (window.innerWidth >= MOBILE_BREAKPOINT_PX) return;
      if (event.touches.length !== 1) return;

      // Only swipe between the 5 top-level bottom-nav tabs
      const currentIdx = (MAIN_MOBILE_TABS as readonly string[]).indexOf(pathnameRef.current);
      if (currentIdx === -1) return;

      // Do not trigger when any modal, sheet, or drawer is open
      if (isModalOrDrawerOpen()) return;

      const touch = event.touches[0];
      if (!touch) return;

      // Preserve native OS edge back-swipe gestures
      if (touch.clientX < EDGE_GUARD_PX || touch.clientX > window.innerWidth - EDGE_GUARD_PX) {
        return;
      }

      // Ignore interactive controls, nav bars, and nested horizontal scrollers
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target) {
        if (target.closest(INTERACTIVE_SELECTOR)) return;
        if (isInsideHorizontalScroller(target)) return;
      }

      tracking = true;
      startX = touch.clientX;
      startY = touch.clientY;
      maxAbsDy = 0;
      startTime = performance.now();
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking) return;
      if (event.touches.length !== 1) {
        reset();
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      const absDy = Math.abs(touch.clientY - startY);
      if (absDy > maxAbsDy) maxAbsDy = absDy;
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!tracking) return;
      const wasTracking = tracking;
      const gestureMaxDy = maxAbsDy;
      reset();
      if (!wasTracking) return;

      if (window.innerWidth >= MOBILE_BREAKPOINT_PX || isModalOrDrawerOpen()) return;

      const touch = event.changedTouches[0];
      if (!touch) return;

      const elapsed = performance.now() - startTime;
      if (elapsed > MAX_SWIPE_DURATION_MS) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const absDx = Math.abs(dx);
      const effectiveAbsDy = Math.max(Math.abs(dy), gestureMaxDy);

      // Require >= 80px horizontal travel AND strong horizontal dominance (> 1.8x vertical)
      if (absDx < MIN_SWIPE_X_PX) return;
      if (absDx <= effectiveAbsDy * HORIZONTAL_DOMINANCE_RATIO) return;

      const currentIdx = (MAIN_MOBILE_TABS as readonly string[]).indexOf(pathnameRef.current);
      if (currentIdx === -1) return;

      // Swipe left -> next tab; swipe right -> previous tab
      const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
      const nextRoute = MAIN_MOBILE_TABS[nextIdx];
      if (!nextRoute) return;

      void router.navigate({ to: nextRoute });
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", reset, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", reset);
    };
  }, [router]);
}
