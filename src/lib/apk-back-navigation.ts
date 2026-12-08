export type AndroidBackOutcome = "handled" | "root" | "unhandled";

export const ANDROID_BACK_EVENT = "marketmitra:android-back";

const AUTH_OR_LANDING_PATHS = new Set(["/", "/auth", "/reset-password"]);

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

export function isAuthOrLandingPath(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  return (
    AUTH_OR_LANDING_PATHS.has(normalized) ||
    normalized.startsWith("/auth/") ||
    normalized.startsWith("/reset-password/")
  );
}

/**
 * Fallback parent route when the user lands on a sub-page or non-home tab
 * with no usable in-app back stack (e.g. opened from a notification or deep link).
 */
export function resolveFallbackParentPath(pathname: string): string | null {
  const normalized = normalizePathname(pathname);
  if (normalized === "/home" || normalized === "/" || normalized === "/auth") {
    return null;
  }
  if (normalized.startsWith("/market/") || normalized === "/predict") {
    return "/markets";
  }
  if (normalized === "/markets") {
    return "/crops";
  }
  if (normalized.startsWith("/schemes/")) {
    return "/schemes";
  }
  if (normalized === "/settings") {
    return "/profile";
  }
  if (normalized === "/reset-password" || normalized.startsWith("/reset-password/")) {
    return "/auth";
  }
  return "/home";
}

export type BackNavigationDecision =
  | { action: "history_back" }
  | { action: "navigate_parent"; to: string }
  | { action: "root" };

/**
 * Pure decision function for Android back navigation once overlays/modals have been checked.
 */
export function decideBackNavigation(input: {
  pathname: string;
  canGoBack: boolean;
  previousPathname?: string | null;
}): BackNavigationDecision {
  const current = normalizePathname(input.pathname);
  const previous = input.previousPathname ? normalizePathname(input.previousPathname) : null;

  if (current === "/" || current === "/auth" || current.startsWith("/auth/")) {
    return { action: "root" };
  }

  if (input.canGoBack) {
    // Prevent looping back into auth/landing routes after signing in (which immediately redirect back to /home).
    const wouldHitAuthTrap =
      !isAuthOrLandingPath(current) && previous !== null && isAuthOrLandingPath(previous);
    if (!wouldHitAuthTrap) {
      return { action: "history_back" };
    }
  }

  const fallbackParent = resolveFallbackParentPath(current);
  if (fallbackParent) {
    return { action: "navigate_parent", to: fallbackParent };
  }

  return { action: "root" };
}

const OPEN_OVERLAY_SELECTOR = [
  '[role="alertdialog"]',
  '[role="dialog"][aria-modal="true"]',
  '[role="dialog"][data-state="open"]',
  '[data-vaul-drawer][data-state="open"]',
  "[data-radix-popper-content-wrapper]",
  '[role="menu"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
].join(", ");

function isVisibleElement(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.getAttribute("aria-hidden") === "true" || el.hidden) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * Attempts to close the topmost open modal, dialog, bottom sheet, dropdown, or popover.
 * Returns true if an overlay was detected and dismissed.
 */
export function tryDismissOpenOverlay(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;

  // Give any custom page/component listener first priority to handle back.
  const backEvent = new CustomEvent(ANDROID_BACK_EVENT, { cancelable: true });
  window.dispatchEvent(backEvent);
  if (backEvent.defaultPrevented) {
    return true;
  }

  const candidates = Array.from(document.querySelectorAll(OPEN_OVERLAY_SELECTOR)).filter(
    isVisibleElement,
  );
  if (candidates.length === 0) return false;

  const topmost = candidates[candidates.length - 1]!;
  const escapeInit: KeyboardEventInit = {
    key: "Escape",
    code: "Escape",
    keyCode: 27,
    which: 27,
    bubbles: true,
    cancelable: true,
  };
  topmost.dispatchEvent(new KeyboardEvent("keydown", escapeInit));
  return true;
}

type RouterLike = {
  state: {
    location: {
      pathname: string;
      state?: unknown;
    };
  };
  history: {
    canGoBack: () => boolean;
    back: () => void;
    location: {
      pathname: string;
      state?: unknown;
    };
  };
  navigate: (opts: { to: string; replace?: boolean }) => Promise<void> | void;
  subscribe: (event: "onResolved", cb: () => void) => () => void;
};

function readHistoryIndex(state: unknown): number {
  if (typeof state === "object" && state !== null && "__TSR_index" in state) {
    const idx = (state as { __TSR_index?: unknown }).__TSR_index;
    if (typeof idx === "number" && Number.isFinite(idx)) return idx;
  }
  return 0;
}

/**
 * Registers `window.__mmHandleAndroidBack` so `LauncherActivity.kt` can delegate
 * Android back gestures and hardware back presses cleanly to the SPA shell.
 */
export function installApkBackHandler(router: RouterLike): () => void {
  if (typeof window === "undefined") return () => {};

  const historyByIndex = new Map<number, string>();

  const recordCurrentEntry = () => {
    const location = router.history.location ?? router.state.location;
    const index = readHistoryIndex(location?.state);
    const pathname = normalizePathname(location?.pathname ?? window.location.pathname);
    historyByIndex.set(index, pathname);
    for (const key of historyByIndex.keys()) {
      if (key > index) historyByIndex.delete(key);
    }
  };

  recordCurrentEntry();
  const unsubscribe = router.subscribe("onResolved", recordCurrentEntry);

  const handleBack = (): AndroidBackOutcome => {
    if (tryDismissOpenOverlay()) {
      return "handled";
    }

    const location = router.history.location ?? router.state.location;
    const pathname = normalizePathname(location?.pathname ?? window.location.pathname);
    const index = readHistoryIndex(location?.state);
    const previousPathname = index > 0 ? (historyByIndex.get(index - 1) ?? null) : null;
    const canGoBack = router.history.canGoBack();

    const decision = decideBackNavigation({
      pathname,
      canGoBack,
      previousPathname,
    });

    if (decision.action === "history_back") {
      router.history.back();
      return "handled";
    }
    if (decision.action === "navigate_parent") {
      void router.navigate({ to: decision.to, replace: true });
      return "handled";
    }
    return "root";
  };

  window.__mmHandleAndroidBack = handleBack;

  return () => {
    unsubscribe();
    if (window.__mmHandleAndroidBack === handleBack) {
      delete window.__mmHandleAndroidBack;
    }
  };
}
