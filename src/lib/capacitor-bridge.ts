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
import { getExactMainTabIndex, MAIN_PAGER_TABS } from "@/hooks/useTabSwipeNavigation";
import { isDarkSurfacePath } from "@/lib/native-surface";
import { getPostAuthRedirect, NATIVE_OAUTH_CALLBACK_URL } from "@/lib/auth-redirect";
import {
  ANDROID_CHANNEL_IDS,
  LEGACY_ANDROID_CHANNEL_IDS,
  NOTIFICATION_SOUND_CHIME,
} from "@/lib/notification-delivery-policy";
import {
  playMitraChime,
  readLocalNotificationSound,
  registerNativeFcmToken,
} from "@/lib/native-notifications";
import { supabase } from "@/integrations/supabase/client";

const REMOTE_API_ORIGIN = (
  (typeof import.meta.env["VITE_MOBILE_API_ORIGIN"] === "string"
    ? import.meta.env["VITE_MOBILE_API_ORIGIN"].trim()
    : "") || "https://www.marketmitra.app"
).replace(/\/+$/, "");

const OTA_VERSION_URL = `${REMOTE_API_ORIGIN}/ota/version.json`;
const LEGACY_OTA_VERSION_STORAGE_KEY = "mm-ota-applied-version";
const OTA_RESUME_CHECK_INTERVAL_MS = 60_000;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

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
let appReadyNotified = false;
let appReadyPromise: Promise<void> | null = null;
let otaCheckInFlight = false;
let lastOtaCheckAt = 0;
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
    if (parsed.origin === window.location.origin && !shouldServeFromLocalBundle(parsed.pathname)) {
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

/**
 * Notifies `@capgo/capacitor-updater` immediately that the active bundle booted cleanly.
 * Must run as early as possible on native startup (well inside `appReadyTimeout`) so Capgo
 * never rolls a newly applied OTA bundle back to `builtin`.
 */
export function notifyCapacitorAppReady(): Promise<void> {
  if (!isCapacitorNative() || appReadyNotified) return Promise.resolve();
  if (appReadyPromise) return appReadyPromise;

  appReadyPromise = CapacitorUpdater.notifyAppReady()
    .then((result) => {
      appReadyNotified = true;
      console.info("[MarketMitra OTA] notifyAppReady() ok", {
        bundleId: result?.bundle?.id ?? "unknown",
        bundleVersion: result?.bundle?.version ?? "unknown",
      });
    })
    .catch((error) => {
      console.error("[MarketMitra OTA] notifyAppReady() failed", error);
    })
    .finally(() => {
      appReadyPromise = null;
    });

  return appReadyPromise;
}

// Install fetch bridge + signal Capgo app readiness SYNCHRONOUSLY at module load
// before any route, query, or delayed timer runs!
if (typeof window !== "undefined") {
  installCapacitorApiFetchBridge();
  void notifyCapacitorAppReady();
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
        StatusBar.setBackgroundColor({ color: isAuthDark ? "#0a0a0a" : "#0B0F0D" }),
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

function mapCapacitorPermission(receive: string | undefined): "granted" | "default" | "denied" {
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
    {
      id: ANDROID_CHANNEL_IDS.market,
      name: "Market updates",
      description: "Crop prices and morning mandi digest",
      importance: 4 as const,
      sound: NOTIFICATION_SOUND_CHIME,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.priceAlerts,
      name: "Price Moves",
      description: "Intraday APMC rate movement alerts",
      importance: 4 as const,
      sound: NOTIFICATION_SOUND_CHIME,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.important,
      name: "Important alerts",
      description: "Weather, schemes, and urgent updates",
      importance: 4 as const,
      sound: NOTIFICATION_SOUND_CHIME,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.general,
      name: "General notifications",
      description: "Other Market Mitra notifications",
      importance: 4 as const,
      sound: NOTIFICATION_SOUND_CHIME,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.marketDefault,
      name: "Market updates (Default)",
      description: "Market updates with phone default tone",
      importance: 4 as const,
      sound: undefined,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.priceAlertsDefault,
      name: "Price Moves (Default)",
      description: "Price moves with phone default tone",
      importance: 4 as const,
      sound: undefined,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.importantDefault,
      name: "Important alerts (Default)",
      description: "Important alerts with phone default tone",
      importance: 4 as const,
      sound: undefined,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.generalDefault,
      name: "General (Default)",
      description: "General notifications with phone default tone",
      importance: 4 as const,
      sound: undefined,
      vibration: true,
    },
    {
      id: ANDROID_CHANNEL_IDS.silent,
      name: "Silent notifications",
      description: "Notifications without sound",
      importance: 2 as const,
      sound: undefined,
      vibration: false,
    },
  ];
  // Create ALL _v2 channels FIRST (each guarded so one failure never blocks others or token sync).
  await Promise.allSettled(
    channels.map((ch) =>
      PushNotifications.createChannel({
        id: ch.id,
        name: ch.name,
        description: ch.description,
        importance: ch.importance,
        visibility: 1,
        vibration: ch.vibration,
        ...(ch.sound ? { sound: ch.sound } : {}),
      }).catch((err) => {
        console.warn("[Capacitor Push] createChannel failed:", ch.id, err);
      }),
    ),
  );

  // Only delete legacy v1 and v3 channels AFTER all _v2 replacements exist.
  await Promise.allSettled(
    LEGACY_ANDROID_CHANNEL_IDS.map((id) => PushNotifications.deleteChannel({ id }).catch(() => {})),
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

  const errMsg =
    result.message ||
    `${result.reason}${"code" in result && result.code ? ` (${result.code})` : ""}`;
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

      window.dispatchEvent(new CustomEvent("marketmitra:fcm-token", { detail: { token: value } }));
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
          notification.data?.url ?? notification.data?.route ?? notification.data?.link;
        const sanitized = sanitizePushTargetRoute(targetUrl);

        // Play studio glass-marimba chime cleanly on foreground arrival when not silenced.
        if (
          notification.data?.sound !== "silent" &&
          readLocalNotificationSound() === "mitra_chime"
        ) {
          playMitraChime();
        }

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

    const tokenToSave = outcome.token || latestCapacitorFcmToken || readNativeBridgeFcmToken();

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

  // Always re-sync the live FCM token at least once per app launch/update even if the
  // user was already signed in (never skip due to stale pre-update cache flags).
  let syncedThisLaunch = false;
  const syncWhenAuthenticated = async (interactive: boolean, force = false) => {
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
      if (
        !force &&
        syncedThisLaunch &&
        registeredFcmUserId === userId &&
        latestCapacitorFcmToken &&
        pushDiagnostics.dbStatus === "registered"
      ) {
        return;
      }
      const ok = await requestCapacitorPushAndRegister({ interactive });
      if (ok) syncedThisLaunch = true;
    } catch (err) {
      const formatted = formatUnknownError(err);
      emitPushDiagnostics({ registrationError: formatted });
      console.error("[Capacitor Push] syncWhenAuthenticated error:", formatted);
    }
  };

  void syncWhenAuthenticated(true, true);

  const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      registeredFcmUserId = null;
      syncedThisLaunch = false;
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
      void requestCapacitorPushAndRegister({ interactive: true }).then((ok) => {
        if (ok) syncedThisLaunch = true;
      });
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

function withVersionQuery(rawUrl: string, version: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has("v")) {
      parsed.searchParams.set("v", version);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * 100% free self-hosted OTA auto-updater (`@capgo/capacitor-updater` v9 manual mode).
 * Runs silently in the background on startup and on app foreground resume:
 *   1. Ensures `notifyAppReady()` has run (already triggered at module boot).
 *   2. Fetches `https://www.marketmitra.app/ota/version.json?t=...` with `no-store`.
 *   3. Compares against authoritative `CapacitorUpdater.current()` (never a poisoned localStorage lock).
 *   4. Downloads with the mandatory SHA-256 `checksum` (required by Capgo v9), queues `next()`,
 *      and applies via `set()`.
 *   5. Logs full diagnostic state cleanly via `console.info` / `console.error` for `chrome://inspect`.
 */
export async function runSelfHostedOtaCheck(options?: {
  force?: boolean;
  reason?: string;
}): Promise<void> {
  if (!isCapacitorNative()) return;
  if (otaCheckInFlight) return;

  const reason = options?.reason ?? "manual";
  const now = Date.now();
  if (
    !options?.force &&
    lastOtaCheckAt > 0 &&
    now - lastOtaCheckAt < OTA_RESUME_CHECK_INTERVAL_MS
  ) {
    return;
  }

  otaCheckInFlight = true;
  lastOtaCheckAt = now;

  try {
    await notifyCapacitorAppReady();

    // Clear legacy poisoned localStorage lock from earlier builds if present
    try {
      window.localStorage.removeItem(LEGACY_OTA_VERSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    const versionRequestUrl = `${OTA_VERSION_URL}?t=${Date.now()}`;
    console.info("[MarketMitra OTA] Checking for update", {
      reason,
      url: versionRequestUrl,
    });

    const res = await fetch(versionRequestUrl, {
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[MarketMitra OTA] Failed to fetch version.json", {
        status: res.status,
        statusText: res.statusText,
        url: versionRequestUrl,
      });
      return;
    }

    const remote = (await res.json()) as {
      version?: unknown;
      url?: unknown;
      checksum?: unknown;
    } | null;

    if (
      !remote ||
      typeof remote.version !== "string" ||
      !remote.version.trim() ||
      typeof remote.url !== "string" ||
      !remote.url.startsWith("https://")
    ) {
      console.error("[MarketMitra OTA] Invalid version.json payload", remote);
      return;
    }

    const remoteVersion = remote.version.trim();
    const remoteChecksum =
      typeof remote.checksum === "string" ? remote.checksum.trim().toLowerCase() : "";

    if (!SHA256_HEX_RE.test(remoteChecksum)) {
      console.error("[MarketMitra OTA] Missing or invalid SHA-256 checksum in version.json", {
        remoteVersion,
        checksumLength: remoteChecksum.length,
      });
      return;
    }

    const downloadUrl = withVersionQuery(remote.url.trim(), remoteVersion);

    let currentBundleId = "builtin";
    let currentVersion = "";
    let nativeVersion = "";
    try {
      const current = await CapacitorUpdater.current();
      currentBundleId = current?.bundle?.id ?? "builtin";
      currentVersion = current?.bundle?.version ?? "";
      nativeVersion = current?.native ?? "";
    } catch (error) {
      console.error("[MarketMitra OTA] CapacitorUpdater.current() failed", error);
      return;
    }

    console.info("[MarketMitra OTA] Version state", {
      currentBundleId,
      currentVersion: currentVersion || "(builtin)",
      nativeVersion,
      remoteVersion,
      downloadUrl,
      checksumPrefix: remoteChecksum.slice(0, 12),
    });

    if (currentBundleId !== "builtin" && currentVersion === remoteVersion) {
      console.info("[MarketMitra OTA] Already running latest bundle", {
        currentBundleId,
        currentVersion,
      });
      return;
    }

    // Reuse an already-downloaded matching bundle if it is sitting ready on disk
    let bundle: { id: string; version: string; status?: string } | null = null;
    try {
      const listed = await CapacitorUpdater.list();
      const existing = listed?.bundles?.find(
        (item) =>
          item.id !== "builtin" &&
          item.version === remoteVersion &&
          item.status !== "error" &&
          typeof item.checksum === "string" &&
          item.checksum.toLowerCase() === remoteChecksum,
      );
      if (existing) {
        console.info("[MarketMitra OTA] Reusing already-downloaded bundle", {
          id: existing.id,
          version: existing.version,
          status: existing.status,
        });
        bundle = existing;
      }
    } catch (error) {
      console.warn("[MarketMitra OTA] CapacitorUpdater.list() failed, downloading fresh", error);
    }

    if (!bundle) {
      console.info("[MarketMitra OTA] Downloading bundle", {
        version: remoteVersion,
        url: downloadUrl,
      });
      bundle = await CapacitorUpdater.download({
        url: downloadUrl,
        version: remoteVersion,
        checksum: remoteChecksum,
      });
      console.info("[MarketMitra OTA] Download finished", {
        id: bundle?.id,
        version: bundle?.version,
        status: bundle?.status,
      });
    }

    if (!bundle?.id || bundle.status === "error") {
      console.error("[MarketMitra OTA] Downloaded bundle unusable", bundle);
      return;
    }

    // Always queue `next()` first so the update still activates on next background/relaunch
    // even if immediate `set()` is interrupted.
    try {
      await CapacitorUpdater.next({ id: bundle.id });
      console.info("[MarketMitra OTA] Queued bundle with next()", {
        id: bundle.id,
        version: remoteVersion,
      });
    } catch (error) {
      console.error("[MarketMitra OTA] CapacitorUpdater.next() failed", error);
    }

    try {
      console.info("[MarketMitra OTA] Applying bundle immediately with set()", {
        id: bundle.id,
        version: remoteVersion,
      });
      await CapacitorUpdater.set({ id: bundle.id });
    } catch (error) {
      console.error(
        "[MarketMitra OTA] CapacitorUpdater.set() failed (bundle remains queued via next())",
        error,
      );
    }
  } catch (error) {
    console.error("[MarketMitra OTA] Update check/download failed", error);
  } finally {
    otaCheckInFlight = false;
  }
}

let lastHandledOAuthUrl = "";
let oauthCallbackInFlight = false;

async function handleCapacitorOAuthCallbackUrl(
  rawUrl: string,
  router: AnyRouter,
): Promise<boolean> {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed.toLowerCase().startsWith(NATIVE_OAUTH_CALLBACK_URL)) return false;
  if (oauthCallbackInFlight || trimmed === lastHandledOAuthUrl) return true;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  const queryParams = parsed.searchParams;
  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ""));

  const oauthError = queryParams.get("error") ?? hashParams.get("error");
  const oauthErrorDesc =
    queryParams.get("error_description") ?? hashParams.get("error_description");
  const code = queryParams.get("code") ?? hashParams.get("code");
  const accessToken = hashParams.get("access_token") ?? queryParams.get("access_token");
  const refreshToken = hashParams.get("refresh_token") ?? queryParams.get("refresh_token");

  if (!oauthError && !code && !(accessToken && refreshToken)) {
    return false;
  }

  lastHandledOAuthUrl = trimmed;
  oauthCallbackInFlight = true;
  window.dispatchEvent(new CustomEvent("marketmitra:oauth-completing"));

  const readTarget = (): string => {
    try {
      const saved = window.sessionStorage.getItem("marketmitra.auth.post-auth-redirect");
      window.sessionStorage.removeItem("marketmitra.auth.post-auth-redirect");
      return getPostAuthRedirect(saved ?? undefined);
    } catch {
      return "/home";
    }
  };

  try {
    if (oauthError) {
      const message =
        oauthErrorDesc?.replace(/\+/g, " ") ||
        oauthError ||
        "Google sign-in was cancelled. Please try again.";
      window.dispatchEvent(new CustomEvent("marketmitra:oauth-error", { detail: { message } }));
      return true;
    }

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
    } else if (accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) throw error;
    }

    const target = readTarget();
    window.dispatchEvent(new CustomEvent("marketmitra:oauth-completed"));
    void router.navigate({ to: target as never, replace: true }).catch(() => {
      window.location.replace(target);
    });
    return true;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unable to complete Google sign-in. Please try again.";
    window.dispatchEvent(new CustomEvent("marketmitra:oauth-error", { detail: { message } }));
    return true;
  } finally {
    oauthCallbackInFlight = false;
  }
}

/**
 * Wires Android's hardware/gesture back button, StatusBar theme sync,
 * SplashScreen hide, native Google OAuth deep-link callback, and background OTA auto-update.
 */
export function installCapacitorNativeRuntime(
  router: AnyRouter,
  onGoHomeTab?: () => boolean,
): () => void {
  if (!isCapacitorNative()) return () => {};

  activeRouterRef = router;
  installCapacitorApiFetchBridge();
  void notifyCapacitorAppReady();
  void syncCapacitorStatusBar(window.location.pathname);
  hideCapacitorSplashScreen();
  const cleanupPush = installCapacitorPushNotifications();

  // Intercept native OAuth deep links (`app.marketmitra.android://auth/callback`) on warm & cold launch
  const appUrlHandlePromise = App.addListener("appUrlOpen", ({ url }) => {
    if (url) {
      void handleCapacitorOAuthCallbackUrl(url, router);
    }
  });
  void App.getLaunchUrl()
    .then((launch) => {
      if (launch?.url) {
        void handleCapacitorOAuthCallbackUrl(launch.url, router);
      }
    })
    .catch(() => undefined);

  // Check for OTA updates shortly after first paint (notifyAppReady already fired at boot)
  let otaIdleId = 0;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const otaTimer = window.setTimeout(() => {
    if (typeof win.requestIdleCallback === "function") {
      otaIdleId = win.requestIdleCallback(
        () => {
          void runSelfHostedOtaCheck({ force: true, reason: "startup" });
        },
        { timeout: 1500 },
      );
    } else {
      void runSelfHostedOtaCheck({ force: true, reason: "startup" });
    }
  }, 2500);

  // Also re-check when the farmer brings the app back to the foreground (throttled to 60s)
  const appStateHandlePromise = App.addListener("appStateChange", ({ isActive }) => {
    if (isActive) {
      void runSelfHostedOtaCheck({ reason: "resume" });
    }
  });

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
    void appStateHandlePromise.then((handle) => handle.remove()).catch(() => {});
    void appUrlHandlePromise.then((handle) => handle.remove()).catch(() => {});
  };
}
