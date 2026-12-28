import { useRouter, useRouterState } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, type ComponentType } from "react";

import { useShell, useTabNav } from "@/components/app-shell";
import { navBridge } from "@/components/navigation/NavContext";
import {
  DiagnoseTabIcons,
  HomeTabIcons,
  LinkTabIcons,
  MarketsTabIcons,
  ProfileTabIcons,
} from "@/components/navigation/NavIcons";
import {
  getCurrentPagerIndex,
  isPagerAnimating,
  registerBottomPillDriver,
} from "@/hooks/useTabSwipeNavigation";
import type { Lang } from "@/lib/crops";
import { useLang } from "@/lib/i18n";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export type TabId = "home" | "markets" | "diagnose" | "link" | "profile";

export type MobileNavItem = {
  id: TabId;
  to: "/home" | "/crops" | "/diagnose" | "/link" | "/profile";
  Icons: ComponentType<{ active?: boolean }>;
  animClass: string;
  labels: Record<Lang, string>;
  matchPaths: readonly string[];
};

const MOBILE_NAV_ITEMS: readonly MobileNavItem[] = [
  {
    id: "home",
    to: "/home",
    Icons: HomeTabIcons,
    animClass: "mm-anim-home",
    labels: { en: "Home", mr: "होम", hi: "होम" },
    matchPaths: ["/home"],
  },
  {
    id: "markets",
    to: "/crops",
    Icons: MarketsTabIcons,
    animClass: "mm-anim-markets",
    labels: { en: "Markets", mr: "बाजार", hi: "मंडी" },
    matchPaths: ["/crops", "/markets", "/market/", "/predict"],
  },
  {
    id: "diagnose",
    to: "/diagnose",
    Icons: DiagnoseTabIcons,
    animClass: "mm-anim-diagnose",
    labels: { en: "Diagnose", mr: "तपासणी", hi: "जांच" },
    matchPaths: ["/diagnose"],
  },
  {
    id: "link",
    to: "/link",
    Icons: LinkTabIcons,
    animClass: "mm-anim-link",
    labels: { en: "Link", mr: "लिंक", hi: "लिंक" },
    matchPaths: ["/link"],
  },
  {
    id: "profile",
    to: "/profile",
    Icons: ProfileTabIcons,
    animClass: "mm-anim-profile",
    labels: { en: "Profile", mr: "प्रोफाइल", hi: "प्रोफ़ाइल" },
    matchPaths: ["/profile", "/settings"],
  },
];

const TAB_COUNT = MOBILE_NAV_ITEMS.length;
const SPRING_K = 340;
const SPRING_D = 24;
const RUBBER_RESISTANCE = 0.22;
const DRAG_THRESHOLD_PX = 6;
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

function scrollActiveTabToTop(tabIndex: number) {
  if (typeof document === "undefined") return;
  const panels = document.querySelectorAll<HTMLElement>(".mm-tab-panel");
  const panel = panels[tabIndex];
  if (panel && panel.scrollTop > 12) {
    panel.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (window.scrollY > 12) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function saveCurrentTabScroll(tabIndex: number) {
  if (typeof document === "undefined") return;
  const item = MOBILE_NAV_ITEMS[tabIndex];
  if (!item) return;
  const panels = document.querySelectorAll<HTMLElement>(".mm-tab-panel");
  const panel = panels[tabIndex];
  if (panel) {
    navBridge.saveTabScroll(item.to, panel.scrollTop);
  }
}

export const LiquidGlassBottomNav = memo(function LiquidGlassBottomNav() {
  const { lang } = useLang();
  const { goToTab } = useShell();
  const { activePagerTabIndex } = useTabNav();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const isInPager = activePagerTabIndex !== null && activePagerTabIndex !== undefined;
  const rawActiveIndex = isInPager ? activePagerTabIndex : getActiveIndex(pathname);
  const activeIndex = rawActiveIndex >= 0 ? rawActiveIndex : 0;
  const hasMatchedTab = rawActiveIndex >= 0;

  const capsuleRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null, null, null]);
  const iconWrapRefs = useRef<Array<HTMLSpanElement | null>>([null, null, null, null, null]);

  // Spring physics & geometry refs (ZERO React setState per frame)
  const segWRef = useRef<number>(0);
  const trackLeftRef = useRef<number>(0);
  const springRef = useRef({
    x: 0,
    v: 0,
    target: 0,
    rafId: 0,
    lastTs: 0,
    initialized: false,
  });
  const scrubRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    lastX: 0,
    moved: false,
    hoverIdx: -1,
  });

  const activeIndexRef = useRef<number>(activeIndex);
  const isInPagerRef = useRef<boolean>(isInPager);
  const pathnameRef = useRef<string>(pathname);
  activeIndexRef.current = activeIndex;
  isInPagerRef.current = isInPager;
  pathnameRef.current = pathname;

  const getLiveActiveIndex = useCallback((): number => {
    if (isInPagerRef.current) return getCurrentPagerIndex();
    return activeIndexRef.current;
  }, []);

  const updateProximityLift = useCallback((lensX: number, excited: boolean) => {
    const segW = segWRef.current;
    if (segW <= 0) return;
    const reduced = prefersReducedMotion();
    const lensCenter = lensX + segW * 0.5;
    const sigma = segW * 0.72;
    const twoSigmaSq = 2 * sigma * sigma;

    for (let i = 0; i < TAB_COUNT; i += 1) {
      const wrap = iconWrapRefs.current[i];
      if (!wrap) continue;
      if (reduced) {
        wrap.style.transform = "";
        continue;
      }
      const tabCenter = (i + 0.5) * segW;
      const dist = lensCenter - tabCenter;
      const falloff = Math.exp(-(dist * dist) / twoSigmaSq);
      const scale = 1 + falloff * (excited ? 0.15 : 0.04);
      const ty = -falloff * (excited ? 2.5 : 0.8);
      wrap.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    }
  }, []);

  const resetProximityLift = useCallback(() => {
    for (let i = 0; i < TAB_COUNT; i += 1) {
      const wrap = iconWrapRefs.current[i];
      if (wrap) wrap.style.transform = "";
    }
  }, []);

  const applyLensTransform = useCallback(
    (x: number, sx: number, sy: number, excited: boolean) => {
      const lens = lensRef.current;
      if (!lens) return;
      lens.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      lens.classList.toggle("excited", excited);
      updateProximityLift(x, excited);
    },
    [updateProximityLift],
  );

  const stopSpring = useCallback(() => {
    const sp = springRef.current;
    if (sp.rafId) {
      window.cancelAnimationFrame(sp.rafId);
      sp.rafId = 0;
    }
  }, []);

  const snapLensToIndex = useCallback(
    (index: number) => {
      stopSpring();
      const segW = segWRef.current;
      if (segW <= 0) return;
      const targetX = clamp(index, 0, TAB_COUNT - 1) * segW;
      const sp = springRef.current;
      sp.x = targetX;
      sp.v = 0;
      sp.target = targetX;
      sp.initialized = true;
      applyLensTransform(targetX, 1, 1, false);
    },
    [applyLensTransform, stopSpring],
  );

  const startSpringTo = useCallback(
    (targetX: number) => {
      const sp = springRef.current;
      sp.target = targetX;

      if (prefersReducedMotion()) {
        stopSpring();
        sp.x = targetX;
        sp.v = 0;
        applyLensTransform(targetX, 1, 1, false);
        return;
      }

      if (sp.rafId) return;
      sp.lastTs = performance.now();

      const step = (ts: number) => {
        const dt = Math.min(0.032, Math.max(0.001, (ts - sp.lastTs) / 1000));
        sp.lastTs = ts;

        const force = -SPRING_K * (sp.x - sp.target) - SPRING_D * sp.v;
        sp.v += force * dt;
        sp.x += sp.v * dt;

        const speed = Math.abs(sp.v);
        if (Math.abs(sp.x - sp.target) < 0.25 && speed < 3) {
          sp.x = sp.target;
          sp.v = 0;
          sp.rafId = 0;
          applyLensTransform(sp.x, 1, 1, false);
          return;
        }

        const stretch = Math.min(0.18, speed / 2600);
        const sx = 1 + stretch;
        const sy = 1 - Math.min(0.07, stretch * 0.42);
        const excited = speed > 45;

        applyLensTransform(sp.x, sx, sy, excited);
        sp.rafId = window.requestAnimationFrame(step);
      };

      sp.rafId = window.requestAnimationFrame(step);
    },
    [applyLensTransform, stopSpring],
  );

  const triggerTabMicroAnim = useCallback((index: number) => {
    if (prefersReducedMotion()) return;
    const item = MOBILE_NAV_ITEMS[index];
    const btn = btnRefs.current[index];
    if (!item || !btn) return;
    btn.classList.remove(item.animClass);
    void btn.offsetWidth;
    btn.classList.add(item.animClass);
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

  const selectTab = useCallback(
    (index: number) => {
      const item = MOBILE_NAV_ITEMS[index];
      if (!item) return;

      const currentIdx = getLiveActiveIndex();
      const segW = segWRef.current;

      // Close popover if open
      navBridge.setPopoverOpen(false);

      // Re-tap active tab
      if (index === currentIdx && hasMatchedTab) {
        triggerTabMicroAnim(index);
        if (segW > 0) {
          startSpringTo(index * segW);
        }
        // If on a nested route (e.g. /markets, /market/123, /settings), pop back to tab root
        if (!isInPagerRef.current && pathnameRef.current !== item.to) {
          void router.navigate({ to: item.to });
          return;
        }
        // Otherwise smooth-scroll to top
        scrollActiveTabToTop(index);
        return;
      }

      // Switching to a different tab
      saveCurrentTabScroll(currentIdx);
      triggerTabMicroAnim(index);
      if (segW > 0) {
        startSpringTo(index * segW);
      }

      const dir: "l" | "r" = index > currentIdx ? "r" : "l";
      navBridge.triggerTabEnter(index, dir);

      if (goToTab?.(index)) {
        return;
      }
      void router.navigate({ to: item.to });
    },
    [getLiveActiveIndex, goToTab, hasMatchedTab, router, startSpringTo, triggerTabMicroAnim],
  );

  // Measure track segment width on mount + ResizeObserver + window.resize (silent re-snap, no overshoot)
  const measureTrack = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;

    trackLeftRef.current = rect.left;
    const nextSegW = rect.width / TAB_COUNT;
    const changed = Math.abs(segWRef.current - nextSegW) > 0.25;
    segWRef.current = nextSegW;

    if (!springRef.current.initialized || changed) {
      if (!scrubRef.current.active) {
        snapLensToIndex(getLiveActiveIndex());
      }
    }
  }, [getLiveActiveIndex, snapLensToIndex]);

  useIsomorphicLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    measureTrack();

    const onResize = () => measureTrack();
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onResize, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measureTrack);
      ro.observe(track);
    }

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      ro?.disconnect();
    };
  }, [measureTrack]);

  // Register external pager swipe driver so main-content swipes drive the spring lens too
  useEffect(() => {
    registerBottomPillDriver({
      setProgress: (floatIndex, animate) => {
        if (scrubRef.current.active) return;
        const segW = segWRef.current;
        if (segW <= 0) return;
        const targetX = clamp(floatIndex, 0, TAB_COUNT - 1) * segW;
        if (animate) {
          startSpringTo(targetX);
        } else {
          stopSpring();
          springRef.current.x = targetX;
          springRef.current.v = 0;
          springRef.current.target = targetX;
          const distFromSnap = Math.abs(floatIndex - Math.round(floatIndex));
          applyLensTransform(
            targetX,
            1 + distFromSnap * 0.08,
            1 - distFromSnap * 0.03,
            distFromSnap > 0.08,
          );
        }
      },
    });
    return () => {
      registerBottomPillDriver(null);
    };
  }, [applyLensTransform, startSpringTo, stopSpring]);

  // Sync lens cleanly when route/activeIndex changes externally
  useEffect(() => {
    if (scrubRef.current.active) return;
    const segW = segWRef.current;
    if (segW <= 0) return;
    if (isInPager && isPagerAnimating()) return;
    startSpringTo(activeIndex * segW);
  }, [activeIndex, isInPager, startSpringTo]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSpring();
      resetProximityLift();
    };
  }, [resetProximityLift, stopSpring]);

  // Interactive horizontal scrubbing with rubber-band resistance & velocity stretch
  useEffect(() => {
    const capsule = capsuleRef.current;
    if (!capsule) return;

    const getHoverIndexFromClientX = (clientX: number): number => {
      const segW = segWRef.current;
      if (segW <= 0) return 0;
      const rel = clientX - trackLeftRef.current;
      return clamp(Math.floor(rel / segW), 0, TAB_COUNT - 1);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const sc = scrubRef.current;
      if (!sc.active || ev.pointerId !== sc.pointerId) return;

      const segW = segWRef.current;
      if (segW <= 0) return;

      if (!sc.moved && Math.abs(ev.clientX - sc.startX) >= DRAG_THRESHOLD_PX) {
        sc.moved = true;
      }

      if (!sc.moved) return;

      stopSpring();

      const maxTx = (TAB_COUNT - 1) * segW;
      const rawTx = ev.clientX - trackLeftRef.current - segW * 0.5;
      let tx = rawTx;
      if (rawTx < 0) {
        tx = rawTx * RUBBER_RESISTANCE;
      } else if (rawTx > maxTx) {
        tx = maxTx + (rawTx - maxTx) * RUBBER_RESISTANCE;
      }

      const deltaX = Math.abs(ev.clientX - sc.lastX);
      sc.lastX = ev.clientX;

      const stretch = prefersReducedMotion() ? 0 : Math.min(0.18, deltaX * 0.015);
      const sx = 1 + stretch;
      const sy = 1 - Math.min(0.07, stretch * 0.42);

      springRef.current.x = tx;
      springRef.current.v = 0;
      applyLensTransform(tx, sx, sy, true);

      const nextHover = getHoverIndexFromClientX(ev.clientX);
      if (nextHover !== sc.hoverIdx) {
        sc.hoverIdx = nextHover;
        preloadTab(nextHover);
      }
    };

    const cleanupListeners = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };

    const finishScrub = (ev: PointerEvent, cancelled: boolean) => {
      const sc = scrubRef.current;
      if (!sc.active || ev.pointerId !== sc.pointerId) return;

      const wasMoved = sc.moved;
      const finalIdx = cancelled ? getLiveActiveIndex() : getHoverIndexFromClientX(ev.clientX);

      sc.active = false;
      sc.pointerId = -1;
      sc.moved = false;
      sc.hoverIdx = -1;
      cleanupListeners();

      const segW = segWRef.current;
      if (cancelled) {
        if (segW > 0) startSpringTo(finalIdx * segW);
        return;
      }

      if (wasMoved) {
        selectTab(finalIdx);
      } else {
        selectTab(finalIdx);
      }
    };

    const onPointerUp = (ev: PointerEvent) => finishScrub(ev, false);
    const onPointerCancel = (ev: PointerEvent) => finishScrub(ev, true);

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      measureTrack();
      const segW = segWRef.current;
      if (segW <= 0) return;

      const sc = scrubRef.current;
      sc.active = true;
      sc.pointerId = ev.pointerId;
      sc.startX = ev.clientX;
      sc.lastX = ev.clientX;
      sc.moved = false;
      sc.hoverIdx = getHoverIndexFromClientX(ev.clientX);
      preloadTab(sc.hoverIdx);

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerup", onPointerUp, { passive: true });
      window.addEventListener("pointercancel", onPointerCancel, { passive: true });
    };

    capsule.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      capsule.removeEventListener("pointerdown", onPointerDown);
      cleanupListeners();
    };
  }, [
    applyLensTransform,
    getLiveActiveIndex,
    measureTrack,
    preloadTab,
    selectTab,
    startSpringTo,
    stopSpring,
  ]);

  return (
    <div className="mm-nav-tab-shell" data-no-tab-swipe="true">
      <nav
        ref={capsuleRef}
        aria-label="Primary navigation"
        className="mm-nav-tab-capsule mm-nav-glass"
      >
        <div ref={trackRef} className="mm-nav-tab-track">
          <div
            ref={lensRef}
            aria-hidden="true"
            className="mm-nav-tab-lens"
            style={{ opacity: hasMatchedTab ? 1 : 0 }}
          />
          {MOBILE_NAV_ITEMS.map((item, idx) => {
            const isCurrent = hasMatchedTab && idx === activeIndex;
            const { Icons } = item;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  btnRefs.current[idx] = el;
                }}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    selectTab(idx);
                  }
                }}
                className={`mm-nav-tab-btn${isCurrent ? " active" : ""}`}
              >
                <span
                  ref={(el) => {
                    iconWrapRefs.current[idx] = el;
                  }}
                  className="icon-wrap"
                >
                  <Icons active={isCurrent} />
                  {item.id === "profile" && <span className="mm-profile-ping" aria-hidden="true" />}
                </span>
                <span className="mm-nav-tab-lbl">{item.labels[lang]}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
});
