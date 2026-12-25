import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";

import { useFeature } from "@/lib/features";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { MitraAiLogo } from "@/components/mitra-ai-logo";

const loadMitraAIModule = () => import("@/components/mitra-ai");

const DeferredMitraAI = lazy(() =>
  loadMitraAIModule().then((module) => ({
    default: module.MitraAI,
  })),
);

export const OPEN_MITRA_AI_EVENT = "marketmitra:open-mitra-ai";

let pendingMitraPrompt: string | null = null;
let pendingMitraOpenHistory = false;

/** Reads and clears any quick-ask prompt queued while Mitra AI was lazy-mounting. */
export function consumePendingMitraPrompt(): string | null {
  const value = pendingMitraPrompt;
  pendingMitraPrompt = null;
  return value;
}

/** Reads and clears any queued request to open the chat history sidebar. */
export function consumePendingMitraHistory(): boolean {
  const value = pendingMitraOpenHistory;
  pendingMitraOpenHistory = false;
  return value;
}

let preloadPromise: Promise<unknown> | null = null;

/** Preload the Mitra AI chunk once on pointerDown / idle so mobile launch feels instantaneous. */
export function preloadMitraAI() {
  if (typeof window === "undefined" || preloadPromise) return;
  preloadPromise = loadMitraAIModule().catch(() => {
    preloadPromise = null;
  });
}

/** Programmatically launch the existing Mitra AI chat experience from in-page triggers. */
export function openMitraAI(prompt?: string, options?: { openHistory?: boolean }) {
  if (typeof window === "undefined") return;
  if (prompt && prompt.trim()) {
    pendingMitraPrompt = prompt.trim();
  }
  pendingMitraOpenHistory = Boolean(options?.openHistory);
  preloadMitraAI();
  const detail: { prompt?: string; openHistory?: boolean } = {};
  if (prompt?.trim()) detail.prompt = prompt.trim();
  if (options?.openHistory) detail.openHistory = true;
  window.dispatchEvent(
    new CustomEvent(OPEN_MITRA_AI_EVENT, Object.keys(detail).length ? { detail } : undefined),
  );
}

const ORB_STORAGE_KEY = "market-mitra-mitra-orb-v2";
const ORB_SIZE_DESKTOP = 56;
const ORB_SIZE_MOBILE = 48;

type Position = { x: number; y: number };

const openLabel = {
  en: "Open Mitra AI",
  mr: "Mitra AI उघडा",
  hi: "Mitra AI खोलें",
} as const;

function clampOrbPosition(position: Position, hasBottomNav = true): Position {
  const isDesktop = window.innerWidth >= 1024;
  const size = isDesktop ? ORB_SIZE_DESKTOP : ORB_SIZE_MOBILE;
  const sideMargin = isDesktop ? 24 : 12;
  const topClearance = isDesktop ? 20 : 76;
  const bottomClearance = hasBottomNav && !isDesktop ? 96 : 24;

  return {
    x: Math.min(
      Math.max(position.x, sideMargin),
      Math.max(sideMargin, window.innerWidth - size - sideMargin),
    ),
    y: Math.min(
      Math.max(position.y, topClearance),
      Math.max(topClearance, window.innerHeight - size - bottomClearance),
    ),
  };
}

function readOrbPosition(): Position | null {
  try {
    const raw = window.localStorage.getItem(ORB_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("x" in parsed) ||
      !("y" in parsed) ||
      typeof parsed.x !== "number" ||
      typeof parsed.y !== "number"
    ) {
      return null;
    }

    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}

function defaultOrbPosition(hasBottomNav: boolean): Position {
  const isDesktop = window.innerWidth >= 1024;
  const size = isDesktop ? ORB_SIZE_DESKTOP : ORB_SIZE_MOBILE;
  const sideMargin = isDesktop ? 24 : 16;
  const bottomSpace = hasBottomNav && !isDesktop ? 96 : 24;

  return {
    x: Math.max(12, window.innerWidth - size - sideMargin),
    y: Math.max(12, window.innerHeight - size - bottomSpace),
  };
}

function saveOrbPosition(position: Position) {
  try {
    window.localStorage.setItem(ORB_STORAGE_KEY, JSON.stringify(position));
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function LauncherOrb({
  position,
  hideOrb,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onClick,
}: {
  position: Position | null;
  hideOrb: boolean;
  onPointerDown: React.PointerEventHandler<HTMLButtonElement>;
  onPointerMove: React.PointerEventHandler<HTMLButtonElement>;
  onPointerUp: React.PointerEventHandler<HTMLButtonElement>;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const { lang } = useLang();

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      aria-label={openLabel[lang]}
      aria-expanded={false}
      aria-hidden={hideOrb}
      tabIndex={hideOrb ? -1 : 0}
      style={
        position
          ? {
              left: `${position.x}px`,
              top: `${position.y}px`,
              right: "auto",
              bottom: "auto",
            }
          : undefined
      }
      className={[
        "group fixed bottom-24 right-4 z-[38] hidden place-items-center md:grid lg:bottom-6 lg:right-6",
        "size-12 lg:size-14",
        "touch-none select-none",
        "cursor-grab active:cursor-grabbing",
        "rounded-full",
        "bg-transparent",
        "transition-all duration-300",
        "hover:scale-105 hover:-translate-y-0.5",
        "active:scale-95 active:translate-y-0",
        hideOrb ? "pointer-events-none scale-90 opacity-0" : "opacity-100",
      ].join(" ")}
    >
      {/* Sleek Intelligent Hover Tooltip Badge */}
      <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-200/90 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-800 opacity-0 shadow-[0_4px_12px_rgba(0,0,0,0.08)] backdrop-blur-md transition-opacity duration-200 group-hover:opacity-100 flex items-center gap-1.5 dark:border-white/10 dark:bg-[#141A17] dark:text-[#F2F5F3] dark:shadow-none">
        <span className="size-1.5 rounded-full bg-primary shadow-[0_0_4px_#059669] dark:bg-[#34D399]" />
        <span>Mitra AI</span>
      </span>

      <MitraAiLogo size="lg" active={false} pulse={true} withOrb={true} />
    </button>
  );
}

export function MitraAILauncher() {
  const { session, user } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const flag = useFeature("mitra_ai");
  const [activated, setActivated] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const dragRef = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const updateDesktop = () => setIsDesktop(media.matches);
    updateDesktop();
    media.addEventListener("change", updateDesktop);

    return () => media.removeEventListener("change", updateDesktop);
  }, []);

  const hasBottomNav = pathname !== "/" && !pathname.startsWith("/admin");

  useEffect(() => {
    const saved = readOrbPosition();
    setPosition(clampOrbPosition(saved ?? defaultOrbPosition(hasBottomNav), hasBottomNav));
  }, [isDesktop, hasBottomNav]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      const next = inset > 80 ? Math.round(inset) : 0;
      setKeyboardInset((current) => (current === next ? current : next));
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);

    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setPosition((current) => {
        if (!current) return current;
        const next = clampOrbPosition(current, hasBottomNav);
        saveOrbPosition(next);
        return next;
      });
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [hasBottomNav]);

  useEffect(() => {
    const handleOpenRequest = () => {
      track("mitra_ai_opened");
      setActivated(true);
    };

    window.addEventListener(OPEN_MITRA_AI_EVENT, handleOpenRequest);
    return () => window.removeEventListener(OPEN_MITRA_AI_EVENT, handleOpenRequest);
  }, []);

  if (!session || !user || pathname.startsWith("/admin") || flag?.enabled === false) return null;

  if (activated) {
    return (
      <Suspense
        fallback={
          <>
            {/* Instant theme-aware chat shell (zero foggy white flash in Light or Dark mode) */}
            <div
              role="status"
              aria-label="Opening Mitra AI"
              data-no-tab-swipe="true"
              className="fixed inset-0 z-[70] flex flex-col bg-white text-[#111827] dark:bg-[#0B0F0D] dark:text-[#F2F5F3] md:inset-auto md:bottom-6 md:right-6 md:h-[min(640px,82vh)] md:w-[400px] md:overflow-hidden md:rounded-3xl md:border md:border-[#EAECEB] md:shadow-2xl dark:md:border-white/[0.08] dark:md:shadow-none"
            >
              <div className="flex items-center justify-center border-b border-[#EAECEB] px-4 py-3.5 pt-[calc(0.875rem+var(--mm-safe-top,env(safe-area-inset-top,0px)))] dark:border-white/[0.08] md:pt-3.5">
                <p className="font-display text-sm font-bold leading-tight">Mitra AI</p>
              </div>

              <div className="flex flex-1 flex-col justify-end gap-3 p-4">
                <div className="max-w-[78%] space-y-2 rounded-2xl border border-[#EAECEB] bg-[#F7F9F8] p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
                  <div className="h-3 w-44 rounded-full bg-[#E3E8E5] dark:bg-[#1C2420]" />
                  <div className="h-3 w-32 rounded-full bg-[#E3E8E5] dark:bg-[#1C2420]" />
                </div>
                <div className="flex gap-2">
                  <div className="h-8 w-28 rounded-full bg-[#F1F5F3] dark:bg-[#1C2420]" />
                  <div className="h-8 w-32 rounded-full bg-[#F1F5F3] dark:bg-[#1C2420]" />
                </div>
              </div>

              <div className="border-t border-[#EAECEB] p-3 pb-[calc(0.75rem+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] dark:border-white/[0.08] md:pb-3">
                <div className="h-11 w-full rounded-full border border-[#E5E7EB] bg-[#F8FAF9] dark:border-white/10 dark:bg-[#1C2420]" />
              </div>
            </div>
            <span className="sr-only" role="status">
              Preparing your AI agriculture assistant
            </span>
          </>
        }
      >
        <DeferredMitraAI initialOpen />
      </Suspense>
    );
  }

  return (
    <LauncherOrb
      position={position}
      hideOrb={keyboardInset > 0}
      onPointerDown={(event) => {
        if (!position) return;
        dragRef.current = {
          active: true,
          moved: false,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: position.x,
          originY: position.y,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag.active || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.moved = true;
        setPosition(clampOrbPosition({ x: drag.originX + dx, y: drag.originY + dy }, hasBottomNav));
      }}
      onPointerUp={(event) => {
        const drag = dragRef.current;
        if (!drag.active || drag.pointerId !== event.pointerId) return;
        drag.active = false;
        setPosition((current) => {
          if (!current) return current;
          const next = clampOrbPosition(current, hasBottomNav);
          saveOrbPosition(next);
          return next;
        });
        try {
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        } catch {
          // Pointer capture may already be released.
        }
      }}
      onClick={(event) => {
        if (dragRef.current.moved) {
          dragRef.current.moved = false;
          event.preventDefault();
          return;
        }
        track("mitra_ai_opened");
        setActivated(true);
      }}
    />
  );
}
