/**
 * Native Capacitor Android bridge for MarketMitra.
 *
 * - Patches `window.fetch` SYNCHRONOUSLY at module load so ALL relative API /
 *   server-function requests (`string`, `URL`, or `Request`) route to
 *   `https://www.marketmitra.app` before the first React query fires.
 * - Wires Android hardware/gesture back button via `@capacitor/app` (overlays ->
 *   sub-route back -> non-Home main tab to Home -> minimize cleanly on Home).
 * - Keeps native Android StatusBar synced to Light/Dark theme via `@capacitor/status-bar`.
 * - Hides native SplashScreen smoothly once the first frame paints (`@capacitor/splash-screen`).
 * - Runs 100% free self-hosted OTA auto-updates via `@capgo/capacitor-updater`
 *   against `https://www.marketmitra.app/ota/version.json`.
 */

import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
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
import { supabase } from "@/integrations/supabase/client";

const REMOTE_API_ORIGIN = (
  (typeof import.meta.env["VITE_MOBILE_API_ORIGIN"] === "string"
    ? import.meta.env["VITE_MOBILE_API_ORIGIN"].trim()
    : "") || "https://www.marketmitra.app"
).replace(/\/+$/, "");

const OTA_VERSION_URL = `${REMOTE_API_ORIGIN}/ota/version.json`;
const OTA_VERSION_STORAGE_KEY = "mm-ota-applied-version";

const LOCAL_STATIC_PREFIXES = [
  "/assets/",
  "/icon-",
  "/favicon",
  "/manifest.webmanifest",
  "/firebase-messaging-sw.js",
  "/vionly-ai-logo.jpg",
] as const;

let fetchBridgeInstalled = false;
let splashHidden = false;
let otaStarted = false;

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function shouldServeFromLocalBundle(pathname: string): boolean {
  return LOCAL_STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function rewriteCapacitorUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;

  if (rawUrl.startsWith("/")) {
    if (shouldServeFromLocalBundle(rawUrl)) return rawUrl;
    return `${REMOTE_API_ORIGIN}${rawUrl}`;
  }

  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (
      parsed.origin === window.location.origin &&
      !shouldServeFromLocalBundle(parsed.pathname)
    ) {
      return `${REMOTE_API_ORIGIN}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // Leave non-URL inputs untouched
  }

  return rawUrl;
}

function readCachedSupabaseAccessToken(): string | null {
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        access_token?: unknown;
        expires_at?: unknown;
        currentSession?: { access_token?: unknown; expires_at?: unknown };
      } | null;
      const session = parsed?.currentSession ?? parsed;
      const token = session?.access_token;
      const expiresAt = typeof session?.expires_at === "number" ? session.expires_at : null;
      if (typeof token === "string" && token.split(".").length === 3) {
        // If token is still valid for >15s, use it immediately with zero async overhead
        if (expiresAt === null || expiresAt - nowSec > 15) {
          return token;
        }
      }
    }
  } catch {
    // Ignore storage/parse errors and fall back to supabase.auth.getSession()
  }
  return null;
}

let resolvingSessionToken: Promise<string | null> | null = null;

async function getSupabaseAccessToken(): Promise<string | null> {
  const cached = readCachedSupabaseAccessToken();
  if (cached) return cached;

  if (!resolvingSessionToken) {
    resolvingSessionToken = supabase.auth
      .getSession()
      .then(({ data }) => {
        const token = data.session?.access_token;
        return typeof token === "string" && token.split(".").length === 3 ? token : null;
      })
      .catch(() => null)
      .finally(() => {
        resolvingSessionToken = null;
      });
  }
  return resolvingSessionToken;
}

/**
 * Rewrites ALL relative `/_serverFn/*`, `/api/*`, and non-asset `/...` fetch calls
 * (`string`, `URL`, or `Request`) to `https://www.marketmitra.app` inside Capacitor,
 * preserving method/headers/body and attaching the Supabase Bearer token if missing.
 */
export function installCapacitorApiFetchBridge(): void {
  if (fetchBridgeInstalled || !isCapacitorNative()) return;
  fetchBridgeInstalled = true;

  document.documentElement.setAttribute("data-capacitor", "true");

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let targetUrl: string;
    let isRequestObj = false;

    if (typeof input === "string") {
      targetUrl = rewriteCapacitorUrl(input);
    } else if (input instanceof URL) {
      targetUrl = rewriteCapacitorUrl(input.toString());
    } else {
      isRequestObj = true;
      targetUrl = rewriteCapacitorUrl(input.url);
    }

    const isRemoteApi =
      targetUrl.startsWith(`${REMOTE_API_ORIGIN}/`) || targetUrl === REMOTE_API_ORIGIN;
    const isPublicOtaAsset = targetUrl.startsWith(`${REMOTE_API_ORIGIN}/ota/`);

    if (isRemoteApi && !isPublicOtaAsset) {
      const mergedHeaders = new Headers(isRequestObj ? (input as Request).headers : undefined);
      if (init?.headers) {
        new Headers(init.headers).forEach((value, key) => {
          mergedHeaders.set(key, value);
        });
      }

      if (!mergedHeaders.has("authorization")) {
        const token = await getSupabaseAccessToken();
        if (token) {
          mergedHeaders.set("Authorization", `Bearer ${token}`);
        }
      }

      const nextInit: RequestInit = {
        ...init,
        headers: mergedHeaders,
      };

      if (isRequestObj) {
        const req = input as Request;
        const rewrittenReq = targetUrl !== req.url ? new Request(targetUrl, req) : req;
        return nativeFetch(rewrittenReq, nextInit);
      }

      return nativeFetch(targetUrl, nextInit);
    }

    if (isRequestObj) {
      const req = input as Request;
      if (targetUrl !== req.url) {
        return nativeFetch(new Request(targetUrl, req), init);
      }
      return nativeFetch(req, init);
    }

    return nativeFetch(targetUrl, init);
  };
}

// Install fetch bridge SYNCHRONOUSLY at module load before any route or query runs!
if (typeof window !== "undefined") {
  installCapacitorApiFetchBridge();
}

/**
 * Syncs Android StatusBar background color & icon contrast to MarketMitra's
 * Light / Dark theme and dark auth surfaces (`#ffffff` light / `#0a0a0a` dark).
 */
export async function syncCapacitorStatusBar(pathname?: string): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const currentPath = pathname ?? window.location.pathname;
    const isAuthDark = isDarkSurfacePath(currentPath);
    const isDarkTheme = document.documentElement.classList.contains("dark");

    await StatusBar.setOverlaysWebView({ overlay: false });

    if (isAuthDark || isDarkTheme) {
      await StatusBar.setBackgroundColor({ color: "#0a0a0a" });
      await StatusBar.setStyle({ style: Style.Dark });
      return;
    }

    await StatusBar.setBackgroundColor({ color: "#ffffff" });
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
 * 100% free self-hosted OTA auto-updater (`@capgo/capacitor-updater` manual mode).
 * Runs silently in the background after initial UI paint:
 *   1. Notifies native runtime that current bundle booted cleanly (`notifyAppReady`).
 *   2. Fetches `https://www.marketmitra.app/ota/version.json`.
 *   3. Downloads & applies newer `bundle.zip` silently when available.
 */
export async function runSelfHostedOtaCheck(): Promise<void> {
  if (otaStarted || !isCapacitorNative()) return;
  otaStarted = true;

  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Non-fatal if plugin isn't synced yet
  }

  try {
    const res = await fetch(`${OTA_VERSION_URL}?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) return;

    const remote = (await res.json()) as { version?: unknown; url?: unknown } | null;
    if (
      !remote ||
      typeof remote.version !== "string" ||
      !remote.version.trim() ||
      typeof remote.url !== "string" ||
      !remote.url.startsWith("https://")
    ) {
      return;
    }

    const remoteVersion = remote.version.trim();
    let currentVersion = "";
    try {
      const current = await CapacitorUpdater.current();
      currentVersion = current?.bundle?.version ?? "";
    } catch {
      // Fall back to localStorage tracking
    }

    let lastAppliedVersion = "";
    try {
      lastAppliedVersion = window.localStorage.getItem(OTA_VERSION_STORAGE_KEY) ?? "";
    } catch {
      // Ignore storage errors
    }

    if (remoteVersion === currentVersion || remoteVersion === lastAppliedVersion) {
      return;
    }

    const bundle = await CapacitorUpdater.download({
      url: remote.url,
      version: remoteVersion,
    });

    if (bundle?.id) {
      try {
        window.localStorage.setItem(OTA_VERSION_STORAGE_KEY, remoteVersion);
      } catch {
        // Ignore storage errors
      }
      await CapacitorUpdater.set(bundle);
    }
  } catch {
    // Silent fallback — never disrupt farmer experience if offline or OTA unavailable
  }
}

/**
 * Wires Android's hardware/gesture back button, StatusBar theme sync,
 * SplashScreen hide, and background OTA auto-update.
 */
export function installCapacitorNativeRuntime(
  router: AnyRouter,
  onGoHomeTab?: () => boolean,
): () => void {
  if (!isCapacitorNative()) return () => {};

  installCapacitorApiFetchBridge();
  void syncCapacitorStatusBar(window.location.pathname);
  hideCapacitorSplashScreen();

  // Check self-hosted OTA updates silently after first paint (non-blocking)
  const otaTimer = window.setTimeout(() => {
    void runSelfHostedOtaCheck();
  }, 1800);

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
    window.clearTimeout(otaTimer);
    themeObserver.disconnect();
    unsubRouter();
    void backHandlePromise.then((handle) => handle.remove()).catch(() => {});
  };
}
