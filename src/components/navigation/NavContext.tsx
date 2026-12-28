import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { showIosToast } from "@/components/ui/IosToast";

/* ============================================================================
   Glass Style Context ("clear" | "tinted") persisted under "mm_nav_glass"
   ============================================================================ */

export type GlassStyle = "clear" | "tinted";

const GLASS_STORAGE_KEY = "mm_nav_glass";

function readStoredGlass(): GlassStyle {
  if (typeof window === "undefined") return "clear";
  try {
    const raw = window.localStorage.getItem(GLASS_STORAGE_KEY);
    return raw === "tinted" ? "tinted" : "clear";
  } catch {
    return "clear";
  }
}

function applyGlassAttr(style: GlassStyle) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-glass", style);
}

type GlassStyleContextValue = {
  glass: GlassStyle;
  setGlass: (next: GlassStyle) => void;
};

const GlassStyleContext = createContext<GlassStyleContextValue>({
  glass: "clear",
  setGlass: () => {},
});

export function GlassStyleProvider({ children }: { children: ReactNode }) {
  const [glass, setGlassState] = useState<GlassStyle>("clear");

  useEffect(() => {
    const stored = readStoredGlass();
    setGlassState(stored);
    applyGlassAttr(stored);
  }, []);

  const setGlass = useCallback((next: GlassStyle) => {
    setGlassState(next);
    applyGlassAttr(next);
    try {
      window.localStorage.setItem(GLASS_STORAGE_KEY, next);
    } catch {
      // ignore storage failures in private browsing
    }
  }, []);

  const value = useMemo(() => ({ glass, setGlass }), [glass, setGlass]);

  return <GlassStyleContext.Provider value={value}>{children}</GlassStyleContext.Provider>;
}

export function useGlassStyle() {
  return useContext(GlassStyleContext);
}

/* ============================================================================
   Lightweight External Store for Navigation Actions & Live Accessories
   (Avoids re-rendering tab pages when top-bar/accessory metadata changes)
   ============================================================================ */

export type MarketsAccessoryState = {
  cropId: string;
  cropLabel: string;
  qty: number;
  unitShort: string;
  canCompare: boolean;
  onCompare?: () => void;
  onPickCrop?: () => void;
};

export type DetailNavState = {
  pathname: string;
  title: string;
  onRefresh?: () => void;
  onShare?: () => void;
  onBookmark?: () => void;
  bookmarked?: boolean;
  onClearAll?: () => void;
};

export type NavBridgeSnapshot = {
  popoverOpen: boolean;
  toastText: string | null;
  toastVisible: boolean;
  homeGreeting: string | null;
  homeUnreadCount: number;
  linkUnreadCount: number;
  marketsAccessory: MarketsAccessoryState | null;
  detailNav: DetailNavState | null;
  tabEnterAnim: { index: number; dir: "l" | "r"; seq: number } | null;
};

type NavHandlers = {
  homeRefresh?: () => void | Promise<void>;
  marketsRefresh?: () => void | Promise<void>;
  diagnoseNewScan?: () => void;
  linkCreateListing?: () => void;
  linkOpenAlerts?: () => void;
};

const handlers: NavHandlers = {};
const perTabScrollPositions = new Map<string, number>();

let snapshot: NavBridgeSnapshot = {
  popoverOpen: false,
  toastText: null,
  toastVisible: false,
  homeGreeting: null,
  homeUnreadCount: 0,
  linkUnreadCount: 0,
  marketsAccessory: null,
  detailNav: null,
  tabEnterAnim: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function setSnapshot(partial: Partial<NavBridgeSnapshot>) {
  snapshot = { ...snapshot, ...partial };
  emit();
}

export const navBridge = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): NavBridgeSnapshot {
    return snapshot;
  },

  setPopoverOpen(open: boolean) {
    if (snapshot.popoverOpen === open) return;
    setSnapshot({ popoverOpen: open });
  },
  togglePopover() {
    setSnapshot({ popoverOpen: !snapshot.popoverOpen });
  },

  showToast(message: string, durationMs = 2000) {
    showIosToast(message, { durationMs });
  },

  setHandler<K extends keyof NavHandlers>(key: K, fn: NavHandlers[K] | undefined) {
    if (fn) {
      handlers[key] = fn;
    } else {
      delete handlers[key];
    }
  },
  getHandler<K extends keyof NavHandlers>(key: K): NavHandlers[K] {
    return handlers[key];
  },

  setHomeGreeting(greeting: string | null) {
    if (snapshot.homeGreeting === greeting) return;
    setSnapshot({ homeGreeting: greeting });
  },

  setHomeUnreadCount(count: number) {
    if (snapshot.homeUnreadCount === count) return;
    setSnapshot({ homeUnreadCount: count });
  },

  setLinkUnreadCount(count: number) {
    if (snapshot.linkUnreadCount === count) return;
    setSnapshot({ linkUnreadCount: count });
  },

  setMarketsAccessory(next: MarketsAccessoryState | null) {
    const prev = snapshot.marketsAccessory;
    if (
      prev === next ||
      (prev &&
        next &&
        prev.cropId === next.cropId &&
        prev.cropLabel === next.cropLabel &&
        prev.qty === next.qty &&
        prev.unitShort === next.unitShort &&
        prev.canCompare === next.canCompare &&
        prev.onCompare === next.onCompare &&
        prev.onPickCrop === next.onPickCrop)
    ) {
      return;
    }
    setSnapshot({ marketsAccessory: next });
  },

  setDetailNav(next: DetailNavState | null) {
    const prev = snapshot.detailNav;
    if (
      prev === next ||
      (prev &&
        next &&
        prev.pathname === next.pathname &&
        prev.title === next.title &&
        prev.bookmarked === next.bookmarked &&
        prev.onRefresh === next.onRefresh &&
        prev.onShare === next.onShare &&
        prev.onBookmark === next.onBookmark &&
        prev.onClearAll === next.onClearAll)
    ) {
      return;
    }
    setSnapshot({ detailNav: next });
  },

  triggerTabEnter(index: number, dir: "l" | "r") {
    setSnapshot({
      tabEnterAnim: {
        index,
        dir,
        seq: (snapshot.tabEnterAnim?.seq ?? 0) + 1,
      },
    });
  },

  saveTabScroll(tabPath: string, scrollTop: number) {
    perTabScrollPositions.set(tabPath, scrollTop);
  },
  readTabScroll(tabPath: string): number {
    return perTabScrollPositions.get(tabPath) ?? 0;
  },
};

export function useNavBridge(): NavBridgeSnapshot {
  return useSyncExternalStore(navBridge.subscribe, navBridge.getSnapshot, navBridge.getSnapshot);
}
