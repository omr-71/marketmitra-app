import { Capacitor } from "@capacitor/core";

export type NativeSurfaceMode = "auth" | "app";

export type NativeOAuthCallbackPayload = {
  accessToken?: string;
  refreshToken?: string;
  code?: string;
  error?: string;
  errorDescription?: string;
};

declare global {
  interface Window {
    MarketMitraAndroidSurface?: {
      setSurface(mode: NativeSurfaceMode): void;
      notifyReady(mode: NativeSurfaceMode): void;
    };
    MarketMitraAndroidAuth?: {
      startOAuth(url: string): void;
    };
    __mmCompleteApkOAuth?: (payload: NativeOAuthCallbackPayload) => void;
    __mmApkOAuthReturnUrl?: string;
    __mmHandleAndroidBack?: () => "handled" | "root" | "unhandled";
  }
}

export function isApkEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // Ignore outside Capacitor runtime
  }
  return Boolean(
    window.MarketMitraAndroidNotifications ||
    window.MarketMitraAndroidSurface ||
    window.MarketMitraAndroidAuth ||
    document.documentElement.getAttribute("data-apk") === "true" ||
    document.documentElement.getAttribute("data-capacitor") === "true" ||
    (typeof navigator !== "undefined" && navigator.userAgent.includes("MarketMitraAPK")),
  );
}

/** Synchronous localStorage check for a persisted Supabase auth session token. */
export function hasLocalSupabaseSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !/^sb-[a-z0-9-]+-auth-token$/i.test(key)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        access_token?: unknown;
        currentSession?: { access_token?: unknown };
      } | null;
      if (
        (typeof parsed?.access_token === "string" && parsed.access_token.length > 0) ||
        (typeof parsed?.currentSession?.access_token === "string" &&
          parsed.currentSession.access_token.length > 0)
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function isDarkSurfacePath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return (
    normalized === "/" ||
    normalized === "/reset-password" ||
    normalized.startsWith("/reset-password/")
  );
}

export function syncNativeSurface(mode: NativeSurfaceMode): void {
  if (typeof window === "undefined") return;
  if (mode === "auth") {
    document.documentElement.setAttribute("data-auth-surface", "dark");
  } else {
    document.documentElement.removeAttribute("data-auth-surface");
  }
  const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColorMeta) {
    const isDarkTheme = document.documentElement.classList.contains("dark");
    themeColorMeta.content = mode === "auth" ? "#0a0a0b" : isDarkTheme ? "#0B0F0D" : "#f9fafb";
  }
  try {
    window.MarketMitraAndroidSurface?.setSurface(mode);
  } catch {
    // Ignore bridge unavailability outside Android WebView.
  }
}

export function notifyNativeReady(mode: NativeSurfaceMode): () => void {
  syncNativeSurface(mode);
  if (typeof window === "undefined") return () => {};

  let cancelled = false;
  let innerRaf = 0;
  const outerRaf = window.requestAnimationFrame(() => {
    if (cancelled) return;
    innerRaf = window.requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        window.MarketMitraAndroidSurface?.notifyReady(mode);
      } catch {
        // Ignore bridge unavailability outside Android WebView.
      }
    });
  });

  return () => {
    cancelled = true;
    window.cancelAnimationFrame(outerRaf);
    if (innerRaf) window.cancelAnimationFrame(innerRaf);
  };
}

export function startNativeGoogleOAuth(oauthUrl: string): boolean {
  if (typeof window === "undefined" || !oauthUrl) return false;

  // 1. Native Capacitor Android bridge (MainActivity.java -> ACTION_VIEW in system browser)
  const capBridge = (
    window as Window & {
      MarketMitraSystemSurface?: { openExternalUrl?: (url: string) => void };
    }
  ).MarketMitraSystemSurface;
  if (typeof capBridge?.openExternalUrl === "function") {
    capBridge.openExternalUrl(oauthUrl);
    return true;
  }

  // 2. Legacy WebView APK bridge if present
  const authBridge = window.MarketMitraAndroidAuth;
  if (authBridge && typeof authBridge.startOAuth === "function") {
    const relayBase =
      window.location.hostname === "marketmitra.app" ||
      window.location.hostname === "www.marketmitra.app"
        ? "https://www.marketmitra.app/auth"
        : `${window.location.origin}/auth`;
    const relayUrl = `${relayBase}?apk_oauth_start=${encodeURIComponent(oauthUrl)}`;
    authBridge.startOAuth(relayUrl);
    return true;
  }

  // 3. Fallback inside Capacitor when running an older APK binary before rebuild
  try {
    if (Capacitor.isNativePlatform()) {
      const opened = window.open(oauthUrl, "_system", "noopener,noreferrer");
      return Boolean(opened);
    }
  } catch {
    // Ignore outside Capacitor
  }

  return false;
}
