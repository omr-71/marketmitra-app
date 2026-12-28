import { useEffect, type RefObject } from "react";
import { useRouter } from "@tanstack/react-router";

import { navBridge } from "@/components/navigation/NavContext";
import { MAIN_PAGER_TABS } from "@/hooks/useTabSwipeNavigation";
import { resolveFallbackParentPath } from "@/lib/apk-back-navigation";

const EDGE_START_PX = 34;
const HORIZONTAL_SLOP_PX = 10;
const HORIZONTAL_RATIO = 1.4;
const COMMIT_RATIO = 0.36;
const COMMIT_VELOCITY = 0.55; // px/ms

function isExcludedRoute(pathname: string): boolean {
  const norm = pathname.replace(/\/+$/, "") || "/";
  if ((MAIN_PAGER_TABS as readonly string[]).includes(norm)) return true;
  if (norm === "/schemes" || norm.startsWith("/schemes/")) return true;
  if (norm === "/weather" || norm.startsWith("/weather/")) return true;
  return false;
}

function isBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (navBridge.getSnapshot().popoverOpen) return true;
  if (
    document.querySelector(
      '[role="dialog"][aria-modal="true"], [role="alertdialog"], [data-vaul-drawer][data-state="open"]',
    )
  ) {
    return true;
  }
  return Boolean(
    target.closest(
      'input, textarea, select, [role="slider"], [data-no-page-swipe], [data-no-tab-swipe], .mm-nav-tab-shell, .mm-nav-acc, .mm-nav-pop',
    ),
  );
}

/**
 * Interactive left-edge swipe-back for authenticated detail routes.
 * Disabled on the 5 tab roots, /schemes, /weather, and whenever a modal/sheet/popover is open.
 */
export function useEdgeSwipeBack(
  containerRef: RefObject<HTMLDivElement | null>,
  pathname: string,
  enabled: boolean,
) {
  const router = useRouter();

  useEffect(() => {
    if (!enabled || isExcludedRoute(pathname)) return;
    const el = containerRef.current;
    if (!el) return;

    let active = false;
    let locked: "undecided" | "horizontal" | "vertical" = "undecided";
    let pointerId = -1;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastT = 0;
    let dx = 0;
    let vel = 0;

    const resetTransform = (animate: boolean) => {
      el.style.transition = animate ? "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      el.style.transform = "translate3d(0, 0, 0)";
      if (animate) {
        window.setTimeout(() => {
          el.style.transition = "";
          el.style.transform = "";
        }, 290);
      } else {
        el.style.transition = "";
        el.style.transform = "";
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!active || ev.pointerId !== pointerId) return;

      const curDx = ev.clientX - startX;
      const curDy = ev.clientY - startY;

      if (locked === "undecided") {
        if (Math.max(Math.abs(curDx), Math.abs(curDy)) < HORIZONTAL_SLOP_PX) return;
        if (curDx > 0 && Math.abs(curDx) > Math.abs(curDy) * HORIZONTAL_RATIO) {
          locked = "horizontal";
          el.style.transition = "none";
        } else {
          locked = "vertical";
          active = false;
          cleanup();
          return;
        }
      }

      if (locked !== "horizontal") return;

      const now = performance.now();
      const dt = Math.max(1, now - lastT);
      vel = (ev.clientX - lastX) / dt;
      lastX = ev.clientX;
      lastT = now;

      dx = Math.max(0, curDx);
      el.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };

    const finish = (cancelled: boolean) => {
      if (!active) return;
      const wasHorizontal = locked === "horizontal";
      const finalDx = dx;
      const finalVel = vel;

      active = false;
      locked = "undecided";
      pointerId = -1;
      dx = 0;
      vel = 0;
      cleanup();

      if (!wasHorizontal) return;

      const width = el.clientWidth || window.innerWidth || 390;
      const shouldPop =
        !cancelled && (finalDx > width * COMMIT_RATIO || finalVel > COMMIT_VELOCITY);

      if (shouldPop) {
        el.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = `translate3d(${width}px, 0, 0)`;
        window.setTimeout(() => {
          el.style.transition = "";
          el.style.transform = "";
          if (router.history.canGoBack()) {
            router.history.back();
          } else {
            const fallback = resolveFallbackParentPath(pathname) ?? "/home";
            void router.navigate({ to: fallback });
          }
        }, 160);
      } else {
        resetTransform(true);
      }
    };

    const onPointerUp = () => finish(false);
    const onPointerCancel = () => finish(true);

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      if (ev.clientX > EDGE_START_PX) return;
      if (isBlockedTarget(ev.target)) return;

      active = true;
      locked = "undecided";
      pointerId = ev.pointerId;
      startX = ev.clientX;
      startY = ev.clientY;
      lastX = ev.clientX;
      lastT = performance.now();
      dx = 0;
      vel = 0;

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerup", onPointerUp, { passive: true });
      window.addEventListener("pointercancel", onPointerCancel, { passive: true });
    };

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      cleanup();
      el.style.transition = "";
      el.style.transform = "";
    };
  }, [containerRef, enabled, pathname, router]);
}
