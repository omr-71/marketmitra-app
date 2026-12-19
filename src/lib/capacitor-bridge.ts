/**
 * Native Capacitor Android bridge for MarketMitra.
 *
 * - Routes relative `/_serverFn/*` and `/api/*` calls to `https://www.marketmitra.app`
 *   so frontend UI assets run 100% locally from the APK (<0.5s launch) while backend
 *   server functions stay live on Vercel.
 * - Wires Android hardware/gesture back button via `@capacitor/app` (overlays ->
 *   sub-route back -> non-Home main tab to Home -> minimize cleanly on Home).
 * - Keeps native Android StatusBar synced to Light/Dark theme via `@capacitor/status-bar`.
 * - Hides native SplashScreen smoothly once the first frame paints (`@capacitor/splash-screen`).
 */

import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import type { AnyRouter } from "@tanstack/react-router";
import {
  decideBackNavigation,
  normalizePathname,
  tryDismissOpenOverlay,
} from "@/lib/apk-back-navigation";
import {
  getExactMainTabIndex,
  MAIN_PAGER_TABS,
} from "@/hooks/useTabSwipeNavigation";
import { isDarkSurfacePath } from "@/lib/native-surface";

const REMOTE_API_ORIGIN = (
  (typeof import.meta.env["VITE_MOBILE_API_ORIGIN"] === "string"
    ? import.meta.env["VITE_MOBILE_API_ORIGIN"].trim()
    : "") || "https://www.marketmitra.app"
).replace(/\/+$/, "");

let fetchBridgeInstalled = false;
let splashHidden = false;

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Rewrites relative `/_serverFn/...` and `/api/...` fetch calls to the production
 * backend origin when running from bundled local Capacitor assets (`https://localhost`).
 */
export function installCapacitorApiFetchBridge(): void {
  if (fetchBridgeInstalled || !isCapacitorNative()) return;
  fetchBridgeInstalled = true;

  document.documentElement.setAttribute("data-capacitor", "true");

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rewritePath = (rawUrl: string): string => {
      if (rawUrl.startsWith("/_serverFn") || rawUrl.startsWith("/api/")) {
        return `${REMOTE_API_ORIGIN}${rawUrl}`;
      }
      try {
        const parsed = new URL(rawUrl, window.location.origin);
        if (
          parsed.origin === window.location.origin &&
          (parsed.pathname.startsWith("/_serverFn") || parsed.pathname.startsWith("/api/"))
        ) {
          return `${REMOTE_API_ORIGIN}${parsed.pathname}${parsed.search}`;
        }
      } catch {
        // Leave non-URL inputs untouched
      }
      return rawUrl;
    };

    if (typeof input === "string") {
      return nativeFetch(rewritePath(input), init);
    }

    if (input instanceof URL) {
      const rewritten = rewritePath(input.toString());
      return nativeFetch(rewritten, init);
    }

    if (input instanceof Request) {
      const rewritten = rewritePath(input.url);
      if (rewritten !== input.url) {
        return nativeFetch(new Request(rewritten, input), init);
      }
    }

    return nativeFetch(input, init);
  };
}

/**
 * Syncs Android StatusBar background color & icon contrast to MarketMitra's
 * Light / Dark theme and dark auth surfaces.
 */
export async function syncCapacitorStatusBar(pathname?: string): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const currentPath = pathname ?? window.location.pathname;
    const isAuthDark = isDarkSurfacePath(currentPath);
    const isDarkTheme = document.documentElement.classList.contains("dark");

    await StatusBar.setOverlaysWebView({ overlay: false });

    if (isAuthDark) {
      await StatusBar.setBackgroundColor({ color: "#0a0a0b" });
      await StatusBar.setStyle({ style: Style.Dark });
      return;
    }

    if (isDarkTheme) {
      await StatusBar.setBackgroundColor({ color: "#0b0f12" });
      await StatusBar.setStyle({ style: Style.Dark });
      return;
    }

    await StatusBar.setBackgroundColor({ color: "#f9fafb" });
    await StatusBar.setStyle({ style: Style.Light });
  } catch {
    // Ignore on platforms where StatusBar plugin is unavailable
  }
}

/**
 * Smoothly hides the native Capacitor SplashScreen after the first painted frame.
 */
export function hideCapacitorSplashScreen(): void {
  if (splashHidden || !isCapacitorNative()) return;
  splashHidden = true;

  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      void SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => {});
    });
  });
}

/**
 * Wires Android's hardware/gesture back button cleanly via `@capacitor/app`:
 *   1. Dismisses open modals/sheets/drawers first
 *   2. On sub-routes -> navigates back cleanly
 *   3. On non-Home main tabs (`/crops`, `/diagnose`, `/link`, `/profile`) -> switches to `Home`
 *   4. On `Home` (or `/auth`) -> minimizes app cleanly instead of abruptly terminating
 */
export function installCapacitorNativeRuntime(
  router: AnyRouter,
  onGoHomeTab?: () => boolean,
): () => void {
  if (!isCapacitorNative()) return () => {};

  installCapacitorApiFetchBridge();
  void syncCapacitorStatusBar(window.location.pathname);
  hideCapacitorSplashScreen();

  // Keep StatusBar synced automatically whenever Light/Dark theme class changes on <html>
  const themeObserver = new MutationObserver(() => {
    void syncCapacitorStatusBar(window.location.pathname);
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-auth-surface"],
  });

  let previousPathname: string | null = null;
  let currentPathname = normalizePathname(window.location.pathname);

  const unsubRouter = router.subscribe("onResolved", () => {
    const nextPath = normalizePathname(window.location.pathname);
    if (nextPath !== currentPathname) {
      previousPathname = currentPathname;
      currentPathname = nextPath;
    }
    void syncCapacitorStatusBar(nextPath);
  });

  const backHandlePromise = App.addListener("backButton", ({ canGoBack }) => {
    // 1. Always close topmost open modal / bottom sheet / dropdown first
    if (tryDismissOpenOverlay()) {
      return;
    }

    const activePath = normalizePathname(window.location.pathname);
    const mainTabIndex = getExactMainTabIndex(activePath);

    // 2. On a non-Home main tab -> jump directly to Home (index 0)
    if (mainTabIndex > 0) {
      if (onGoHomeTab?.()) return;
      void router.navigate({ to: MAIN_PAGER_TABS[0], replace: true });
      return;
    }

    // 3. On Home -> minimize cleanly like WhatsApp instead of abrupt exit
    if (mainTabIndex === 0) {
      void App.minimizeApp().catch(() => {});
      return;
    }

    // 4. On any sub-route -> navigate back or to its parent route
    const decision = decideBackNavigation({
      pathname: activePath,
      canGoBack: Boolean(canGoBack || router.history.canGoBack()),
      previousPathname,
    });

    if (decision.action === "history_back") {
      router.history.back();
      return;
    }

    if (decision.action === "navigate_parent") {
      void router.navigate({ to: decision.to, replace: true });
      return;
    }

    void App.minimizeApp().catch(() => {});
  });

  return () => {
    themeObserver.disconnect();
    unsubRouter();
    void backHandlePromise.then((handle) => handle.remove()).catch(() => {});
  };
}
