export type NativeSurfaceMode = "auth" | "app";

declare global {
  interface Window {
    MarketMitraAndroidSurface?: {
      setSurface(mode: NativeSurfaceMode): void;
      notifyReady(mode: NativeSurfaceMode): void;
    };
  }
}

export function isApkEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.MarketMitraAndroidNotifications ||
      window.MarketMitraAndroidSurface ||
      document.documentElement.getAttribute("data-apk") === "true" ||
      (typeof navigator !== "undefined" && navigator.userAgent.includes("MarketMitraAPK")),
  );
}

/** True inside the Android APK or on mobile viewports (< 768px). Desktop Chrome returns false. */
export function isApkOrMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  return isApkEnvironment() || window.innerWidth < 768;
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
      const parsed = JSON.parse(raw) as
        | { access_token?: unknown; currentSession?: { access_token?: unknown } }
        | null;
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
    normalized === "/auth" ||
    normalized.startsWith("/auth/") ||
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
