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

import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App } from "@capacitor/app";
import {
  PushNotifications,
  type ActionPerformed,
  type PushNotificationSchema,
  type Token,
} from "@capacitor/push-notifications";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import type { AnyRouter } from "@tanstack/react-router";
import { toast } from "sonner";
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
import { registerNativeFcmToken } from "@/lib/native-notifications";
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

export type CapacitorPushDiagnostics = {
  permission: "granted" | "denied" | "prompt" | "unknown";
  token: string | null;
  registrationError: string | null;
  dbStatus: "idle" | "registering" | "registered" | "failed";
  dbPath: string | null;
  deviceId: string | null;
  dbError: string | null;
  registeredUserId: string | null;
  lastUpdatedAt: string | null;
};

let fetchBridgeInstalled = false;
let splashHidden = false;
let otaStarted = false;
let pushListenersInstalled = false;
let pushListenersPromise: Promise<void> | null = null;
let latestCapacitorFcmToken: string | null = null;
let registeredFcmUserId: string | null = null;
let capacitorPushPermission: "granted" | "default" | "denied" = "default";
let activeRouterRef: AnyRouter | null = null;

const pushDiagnostics: CapacitorPushDiagnostics = {
  permission: "unknown",
  token: null,
  registrationError: null,
  dbStatus: "idle",
  dbPath: null,
  deviceId: null,
  dbError: null,
  registeredUserId: null,
  lastUpdatedAt: null,
};

const pendingTokenWaiters = new Set<
  (outcome: { token: string | null; error: string | null }) => void
>();

function emitPushDiagnostics(patch?: Partial<CapacitorPushDiagnostics>): CapacitorPushDiagnostics {
  if (patch) {
    Object.assign(pushDiagnostics, patch);
  }
  pushDiagnostics.lastUpdatedAt = new Date().toISOString();
  const snapshot: CapacitorPushDiagnostics = { ...pushDiagnostics };
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<CapacitorPushDiagnostics>("marketmitra:push-diagnostics", {
        detail: snapshot,
      }),
    );
  }
  return snapshot;
}

export function getCapacitorPushDiagnostics(): CapacitorPushDiagnostics {
  return { ...pushDiagnostics };
}

declare global {
  interface Window {
    MarketMitraSystemSurface?: {
      setTheme: (isDark: boolean) => void;
    };
    MarketMitraNativeFcm?: {
      getToken: () => string;
      getLastError: () => string;
      refreshToken: () => void;
    };
    __mmCapacitorPush?: {
      getToken: () => string | null;
      getPermission: () => "granted" | "default" | "denied";
      getDiagnostics: () => CapacitorPushDiagnostics;
      requestAndRegister: (options?: { interactive?: boolean }) => Promise<boolean>;
      forceRegisterNow: () => Promise<CapacitorPushDiagnostics>;
    };
  }
}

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
  document.documentElement.classList.add("cap-native");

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
 * Syncs Android system bar background color & icon contrast to MarketMitra's
 * Light / Dark theme and dark auth surfaces (`#FFFFFF` light / `#0A0A0A` dark).
 * Uses MainActivity's native `MarketMitraSystemSurface` + `StatusBar`/`SystemBars`
 * WITHOUT calling `StatusBar.setOverlaysWebView`, preserving MainActivity's edge-to-edge padding.
 */
export async function syncCapacitorStatusBar(pathname?: string): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const currentPath = pathname ?? window.location.pathname;
    const isAuthDark = isDarkSurfacePath(currentPath);
    const isDarkTheme = document.documentElement.classList.contains("dark");
    const useDark = isAuthDark || isDarkTheme;

    try {
      window.MarketMitraSystemSurface?.setTheme(useDark);
    } catch {
      // Ignore if native JS interface isn't attached yet
    }

    if (useDark) {
      await Promise.allSettled([
        StatusBar.setBackgroundColor({ color: "#0a0a0a" }),
        StatusBar.setStyle({ style: Style.Dark }),
        SystemBars.setStyle({ style: SystemBarsStyle.Dark }),
      ]);
      return;
    }

    await Promise.allSettled([
      StatusBar.setBackgroundColor({ color: "#ffffff" }),
      StatusBar.setStyle({ style: Style.Light }),
      SystemBars.setStyle({ style: SystemBarsStyle.Light }),
    ]);
  } catch {
    // Ignore on platforms where StatusBar/SystemBars plugin is unavailable
  }
}

function mapCapacitorPermission(
  receive: string | undefined,
): "granted" | "default" | "denied" {
  if (receive === "granted") return "granted";
  if (receive === "denied") return "denied";
  return "default";
}

function sanitizePushTargetRoute(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname === "www.marketmitra.app" ||
      parsed.hostname === "marketmitra.app" ||
      parsed.hostname === "localhost"
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/home";
    }
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

function navigateToPushRoute(rawUrl: unknown): void {
  const target = sanitizePushTargetRoute(rawUrl);
  if (!target) return;
  if (activeRouterRef) {
    void activeRouterRef.navigate({ to: target as never }).catch(() => {
      window.location.assign(target);
    });
    return;
  }
  window.location.assign(target);
}

async function ensureAndroidPushChannels(): Promise<void> {
  if (Capacitor.getPlatform() !== "android") return;
  const channels = [
    { id: "market_mitra_general_signature_v3", name: "General notifications", importance: 4 as const, sound: "market_mitra_signature" },
    { id: "market_mitra_market_signature_v3", name: "Market updates", importance: 4 as const, sound: "market_mitra_signature" },
    { id: "market_mitra_weather_signature_v3", name: "Weather alerts", importance: 4 as const, sound: "market_mitra_signature" },
    { id: "market_mitra_schemes_signature_v3", name: "Government schemes", importance: 4 as const, sound: "market_mitra_signature" },
    { id: "market_mitra_updates_signature_v3", name: "Market Mitra updates", importance: 4 as const, sound: "market_mitra_signature" },
    { id: "market_mitra_general_soft_v3", name: "General notifications", importance: 4 as const, sound: "market_mitra_soft" },
    { id: "market_mitra_market_soft_v3", name: "Market updates", importance: 4 as const, sound: "market_mitra_soft" },
    { id: "market_mitra_weather_soft_v3", name: "Weather alerts", importance: 4 as const, sound: "market_mitra_soft" },
    { id: "market_mitra_schemes_soft_v3", name: "Government schemes", importance: 4 as const, sound: "market_mitra_soft" },
    { id: "market_mitra_updates_soft_v3", name: "Market Mitra updates", importance: 4 as const, sound: "market_mitra_soft" },
    { id: "market_mitra_silent_v3", name: "Silent notifications", importance: 2 as const, sound: undefined },
  ];
  await Promise.allSettled(
    channels.map((ch) =>
      PushNotifications.createChannel({
        id: ch.id,
        name: ch.name,
        description: `MarketMitra ${ch.name}`,
        importance: ch.importance,
        visibility: 1,
        vibration: ch.importance > 2,
        ...(ch.sound ? { sound: ch.sound } : {}),
      }),
    ),
  );
}

function readNativeBridgeFcmToken(): string | null {
  try {
    const raw = window.MarketMitraNativeFcm?.getToken()?.trim() ?? "";
    return raw.length >= 20 ? raw : null;
  } catch {
    return null;
  }
}

function readNativeBridgeFcmError(): string | null {
  try {
    const raw = window.MarketMitraNativeFcm?.getLastError()?.trim() ?? "";
    return raw || null;
  } catch {
    return null;
  }
}

function formatUnknownError(err: unknown): string {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message || err.name;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

async function persistCapacitorFcmToken(token: string): Promise<boolean> {
  const trimmed = token.trim();
  if (!trimmed) {
    emitPushDiagnostics({
      dbStatus: "failed",
      dbError: "FCM token was empty.",
    });
    return false;
  }

  emitPushDiagnostics({
    token: trimmed,
    dbStatus: "registering",
    dbError: null,
  });

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id ?? null;
  if (sessionErr || !userId) {
    const errMsg = sessionErr?.message || "Waiting for authenticated user session.";
    emitPushDiagnostics({
      dbStatus: "failed",
      dbError: errMsg,
    });
    console.info("[Capacitor Push] FCM token cached; waiting for user sign-in to upsert.");
    return false;
  }

  const result = await registerNativeFcmToken(trimmed);
  if (result.status === "success") {
    registeredFcmUserId = userId;
    emitPushDiagnostics({
      token: trimmed,
      registrationError: null,
      dbStatus: "registered",
      dbPath: "path" in result ? result.path : "rpc",
      deviceId: "deviceId" in result ? (result.deviceId ?? null) : null,
      dbError: null,
      registeredUserId: userId,
    });
    console.info("[Capacitor Push] Registered Android FCM device in notification_devices.");
    return true;
  }

  const errMsg = result.message || `${result.reason}${("code" in result && result.code) ? ` (${result.code})` : ""}`;
  emitPushDiagnostics({
    dbStatus: "failed",
    dbError: errMsg,
  });
  console.error("[Capacitor Push] Failed to persist FCM token:", errMsg);
  return false;
}

async function ensurePushListenersAttached(): Promise<void> {
  if (pushListenersInstalled) return;
  if (pushListenersPromise) return pushListenersPromise;

  pushListenersPromise = (async () => {
    await ensureAndroidPushChannels();

    await PushNotifications.addListener("registration", (token: Token) => {
      const value = token?.value?.trim();
      if (!value) return;
      latestCapacitorFcmToken = value;
      capacitorPushPermission = "granted";

      emitPushDiagnostics({
        permission: "granted",
        token: value,
        registrationError: null,
      });

      for (const resolveWaiter of pendingTokenWaiters) {
        resolveWaiter({ token: value, error: null });
      }
      pendingTokenWaiters.clear();

      window.dispatchEvent(
        new CustomEvent("marketmitra:fcm-token", { detail: { token: value } }),
      );
      window.dispatchEvent(
        new CustomEvent("marketmitra:notification-permission", {
          detail: { state: "granted" },
        }),
      );

      // Immediately upsert into public.notification_devices (provider='fcm', user_id, fcm_token)
      void persistCapacitorFcmToken(value);
    });

    await PushNotifications.addListener("registrationError", (err) => {
      const formatted = formatUnknownError(err);
      console.error("[Capacitor Push] FCM registrationError:", formatted);
      emitPushDiagnostics({
        registrationError: formatted,
        dbStatus: "failed",
      });
      for (const resolveWaiter of pendingTokenWaiters) {
        resolveWaiter({ token: null, error: formatted });
      }
      pendingTokenWaiters.clear();
    });

    await PushNotifications.addListener(
      "pushNotificationReceived",
      (notification: PushNotificationSchema) => {
        const title = notification.title?.trim() || "MarketMitra";
        const body = notification.body?.trim();
        const targetUrl =
          notification.data?.url ??
          notification.data?.route ??
          notification.data?.link;
        const sanitized = sanitizePushTargetRoute(targetUrl);

        toast(title, {
          description: body || undefined,
          action: sanitized
            ? {
                label: "Open",
                onClick: () => navigateToPushRoute(sanitized),
              }
            : undefined,
        });
      },
    );

    await PushNotifications.addListener(
      "pushNotificationActionPerformed",
      (action: ActionPerformed) => {
        const data = action.notification?.data as Record<string, unknown> | undefined;
        const targetUrl = data?.["url"] ?? data?.["route"] ?? data?.["link"] ?? "/home";
        navigateToPushRoute(targetUrl);
      },
    );

    pushListenersInstalled = true;
  })().catch((err) => {
    pushListenersPromise = null;
    const formatted = formatUnknownError(err);
    emitPushDiagnostics({
      registrationError: `listener_init: ${formatted}`,
    });
    console.error("[Capacitor Push] Failed attaching push listeners:", formatted);
  });

  return pushListenersPromise;
}

function waitForNextRegistrationEvent(timeoutMs = 5000): Promise<{
  token: string | null;
  error: string | null;
}> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingTokenWaiters.delete(onDone);
      resolve({ token: latestCapacitorFcmToken, error: null });
    }, timeoutMs);

    const onDone = (outcome: { token: string | null; error: string | null }) => {
      window.clearTimeout(timer);
      resolve(outcome);
    };

    pendingTokenWaiters.add(onDone);
  });
}

async function requestCapacitorPushAndRegister(options?: {
  interactive?: boolean;
}): Promise<boolean> {
  if (!isCapacitorNative()) return false;

  try {
    // Always attach registration/error listeners BEFORE calling PushNotifications.register()
    await ensurePushListenersAttached();

    let status = await PushNotifications.checkPermissions();
    let mapped = mapCapacitorPermission(status.receive);

    if (mapped === "default" && options?.interactive !== false) {
      status = await PushNotifications.requestPermissions();
      mapped = mapCapacitorPermission(status.receive);
    }

    capacitorPushPermission = mapped;
    emitPushDiagnostics({
      permission: mapped === "default" ? "prompt" : mapped,
    });
    window.dispatchEvent(
      new CustomEvent("marketmitra:notification-permission", {
        detail: { state: mapped },
      }),
    );

    if (mapped !== "granted") {
      emitPushDiagnostics({
        dbStatus: "failed",
        dbError: `Android notification permission is "${mapped === "default" ? "prompt" : mapped}".`,
      });
      console.warn("[Capacitor Push] Notification permission not granted:", mapped);
      return false;
    }

    try {
      window.MarketMitraNativeFcm?.refreshToken();
    } catch {
      // Non-fatal if native bridge isn't attached
    }
    await PushNotifications.register();

    const availableToken = latestCapacitorFcmToken || readNativeBridgeFcmToken();
    if (availableToken) {
      latestCapacitorFcmToken = availableToken;
      return await persistCapacitorFcmToken(availableToken);
    }

    return true;
  } catch (err) {
    const formatted = formatUnknownError(err);
    emitPushDiagnostics({
      registrationError: formatted,
      dbStatus: "failed",
    });
    console.error("[Capacitor Push] permission/register failed:", formatted);
    return false;
  }
}

export async function forceRegisterCapacitorPushNow(): Promise<CapacitorPushDiagnostics> {
  if (!isCapacitorNative()) {
    return emitPushDiagnostics({
      dbStatus: "failed",
      dbError: "Not running inside Capacitor Android app.",
    });
  }

  emitPushDiagnostics({
    registrationError: null,
    dbError: null,
    dbStatus: "registering",
  });

  try {
    await ensurePushListenersAttached();

    let status = await PushNotifications.checkPermissions();
    let mapped = mapCapacitorPermission(status.receive);
    if (mapped !== "granted") {
      status = await PushNotifications.requestPermissions();
      mapped = mapCapacitorPermission(status.receive);
    }

    capacitorPushPermission = mapped;
    emitPushDiagnostics({
      permission: mapped === "default" ? "prompt" : mapped,
    });
    window.dispatchEvent(
      new CustomEvent("marketmitra:notification-permission", {
        detail: { state: mapped },
      }),
    );

    if (mapped !== "granted") {
      return emitPushDiagnostics({
        dbStatus: "failed",
        dbError: `Permission is "${mapped === "default" ? "prompt" : mapped}". Enable notifications in Android Settings.`,
      });
    }

    const waiter = waitForNextRegistrationEvent(5000);
    try {
      window.MarketMitraNativeFcm?.refreshToken();
    } catch {
      // Non-fatal
    }
    await PushNotifications.register();
    const outcome = await waiter;

    const tokenToSave =
      outcome.token || latestCapacitorFcmToken || readNativeBridgeFcmToken();

    if (!tokenToSave) {
      const nativeErr = outcome.error || readNativeBridgeFcmError();
      return emitPushDiagnostics({
        registrationError: nativeErr,
        dbStatus: "failed",
        dbError:
          nativeErr ||
          "Firebase did not return an FCM token within 5s. Verify google-services.json, Play Services, and internet connection.",
      });
    }

    latestCapacitorFcmToken = tokenToSave;
    await persistCapacitorFcmToken(tokenToSave);
    return getCapacitorPushDiagnostics();
  } catch (err) {
    return emitPushDiagnostics({
      registrationError: formatUnknownError(err),
      dbStatus: "failed",
    });
  }
}

function installCapacitorPushNotifications(): () => void {
  if (!isCapacitorNative()) return () => {};

  window.__mmCapacitorPush = {
    getToken: () => latestCapacitorFcmToken || readNativeBridgeFcmToken(),
    getPermission: () => capacitorPushPermission,
    getDiagnostics: getCapacitorPushDiagnostics,
    requestAndRegister: requestCapacitorPushAndRegister,
    forceRegisterNow: forceRegisterCapacitorPushNow,
  };

  // Capture native FirebaseMessaging.getInstance().getToken() events from MainActivity.java
  const onNativeTokenEvent = (event: Event) => {
    const token = (event as CustomEvent<{ token?: string }>).detail?.token?.trim();
    if (!token || token.length < 20) return;
    const isNew = token !== latestCapacitorFcmToken;
    latestCapacitorFcmToken = token;
    emitPushDiagnostics({ token, registrationError: null });
    for (const resolveWaiter of pendingTokenWaiters) {
      resolveWaiter({ token, error: null });
    }
    pendingTokenWaiters.clear();
    if (isNew || !registeredFcmUserId) {
      void persistCapacitorFcmToken(token);
    }
  };
  window.addEventListener("marketmitra:fcm-token", onNativeTokenEvent);

  const initialNativeToken = readNativeBridgeFcmToken();
  if (initialNativeToken) {
    latestCapacitorFcmToken = initialNativeToken;
    emitPushDiagnostics({ token: initialNativeToken });
  }

  // Pre-attach listeners right away and register once signed in
  const syncWhenAuthenticated = async (interactive: boolean) => {
    try {
      await ensurePushListenersAttached();
      const permCheck = await PushNotifications.checkPermissions().catch(() => null);
      if (permCheck) {
        const mapped = mapCapacitorPermission(permCheck.receive);
        capacitorPushPermission = mapped;
        emitPushDiagnostics({ permission: mapped === "default" ? "prompt" : mapped });
      }
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user?.id;
      if (!userId) return;
      if (registeredFcmUserId === userId && latestCapacitorFcmToken) return;
      await requestCapacitorPushAndRegister({ interactive });
    } catch (err) {
      const formatted = formatUnknownError(err);
      emitPushDiagnostics({ registrationError: formatted });
      console.error("[Capacitor Push] syncWhenAuthenticated error:", formatted);
    }
  };

  void syncWhenAuthenticated(true);

  const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      registeredFcmUserId = null;
      emitPushDiagnostics({
        dbStatus: "idle",
        registeredUserId: null,
        deviceId: null,
      });
      return;
    }
    if (
      (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") &&
      session?.user
    ) {
      void requestCapacitorPushAndRegister({ interactive: true });
    }
  });

  const appStateHandlePromise = App.addListener("appStateChange", ({ isActive }) => {
    if (isActive) {
      void syncWhenAuthenticated(false);
    }
  });

  return () => {
    window.removeEventListener("marketmitra:fcm-token", onNativeTokenEvent);
    authSub.subscription.unsubscribe();
    void appStateHandlePromise.then((h) => h.remove()).catch(() => {});
  };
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

  activeRouterRef = router;
  installCapacitorApiFetchBridge();
  void syncCapacitorStatusBar(window.location.pathname);
  hideCapacitorSplashScreen();
  const cleanupPush = installCapacitorPushNotifications();

  // Defer self-hosted OTA version check ~4.5s + idle after first paint so cold start stays snappy
  let otaIdleId = 0;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const otaTimer = window.setTimeout(() => {
    if (typeof win.requestIdleCallback === "function") {
      otaIdleId = win.requestIdleCallback(() => {
        void runSelfHostedOtaCheck();
      }, { timeout: 2000 });
    } else {
      void runSelfHostedOtaCheck();
    }
  }, 4500);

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
    if (otaIdleId) win.cancelIdleCallback?.(otaIdleId);
    cleanupPush();
    themeObserver.disconnect();
    unsubRouter();
    void backHandlePromise.then((handle) => handle.remove()).catch(() => {});
  };
}
