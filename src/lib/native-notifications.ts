import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import {
  normalizeNotificationSound,
  NOTIFICATION_SOUND_URL,
  type NotificationSoundPreference,
} from "@/lib/notification-delivery-policy";
import { registerNativeFcmDevice } from "@/lib/notification.functions";

const LOCAL_SOUND_PREF_KEY = "mm-notification-sound:v2";
let cachedChimeAudio: HTMLAudioElement | null = null;

export function readLocalNotificationSound(): NotificationSoundPreference {
  if (typeof window === "undefined") return "mitra_chime";
  try {
    return normalizeNotificationSound(window.localStorage.getItem(LOCAL_SOUND_PREF_KEY));
  } catch {
    return "mitra_chime";
  }
}

export function writeLocalNotificationSound(sound: NotificationSoundPreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_SOUND_PREF_KEY, sound);
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Plays the warm studio glass-marimba chime (`/sounds/mitra_chime.wav`) cleanly.
 * Gracefully no-ops if autoplay is blocked or audio output is unavailable.
 */
export function playMitraChime(): void {
  if (typeof window === "undefined" || typeof Audio === "undefined") return;
  try {
    if (!cachedChimeAudio) {
      cachedChimeAudio = new Audio(NOTIFICATION_SOUND_URL);
      cachedChimeAudio.preload = "auto";
    }
    cachedChimeAudio.currentTime = 0;
    const playPromise = cachedChimeAudio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // Autoplay or audio focus blocked — fail silently.
      });
    }
  } catch {
    // Ignore playback errors in restricted runtimes.
  }
}

declare global {
  interface Window {
    MarketMitraAndroidNotifications?: {
      requestPermission(): void;
      getPermissionStatus(): string;
      getFcmToken(): string;
      openNotificationSettings(): void;
      setSoundPreference(sound: string): void;
      previewSound(sound: string): void;
    };
  }
}

function isCapacitorAndroid(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroidApp() {
  if (typeof window === "undefined") return false;
  return Boolean(window.MarketMitraAndroidNotifications) || isCapacitorAndroid();
}

/** Notifications are strictly restricted to signed-in users inside the installed MarketMitra Android APK. */
export function canUseApkNotifications(isAuthenticated: boolean): boolean {
  return isNativeAndroidApp() && isAuthenticated;
}

export type NativeNotificationPermissionStatus =
  "granted" | "default" | "denied" | "global-disabled";

export function getNativeNotificationPermissionStatus(): NativeNotificationPermissionStatus {
  const status = window.MarketMitraAndroidNotifications?.getPermissionStatus();
  if (
    status === "granted" ||
    status === "default" ||
    status === "denied" ||
    status === "global-disabled"
  ) {
    return status;
  }
  if (isCapacitorAndroid()) {
    const capPerm = window.__mmCapacitorPush?.getPermission();
    if (capPerm === "granted" || capPerm === "denied" || capPerm === "default") {
      return capPerm;
    }
    if (typeof Notification !== "undefined" && Notification.permission === "denied") {
      return "denied";
    }
    return "granted";
  }
  return "default";
}

export function refreshNativeNotificationPermission() {
  if (!isNativeAndroidApp()) return;
  return getNativeNotificationPermissionStatus();
}

export function openNativeNotificationSettings() {
  if (!isNativeAndroidApp()) return false;
  window.MarketMitraAndroidNotifications?.openNotificationSettings();
  return true;
}

const NATIVE_FCM_CACHE_KEY = "marketmitra-native-fcm-token";

export async function registerNativeFcmToken(token: string) {
  if (!isNativeAndroidApp()) {
    return {
      status: "failed",
      reason: "not_apk",
      message: "Not running inside Android APK.",
    } as const;
  }
  const trimmed = token.trim();
  if (!trimmed) {
    return { status: "failed", reason: "token_missing", message: "FCM token is empty." } as const;
  }

  const { data, error: sessionError } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (sessionError || !user) {
    return {
      status: "failed",
      reason: "session_missing",
      message: sessionError?.message || "No active Supabase session.",
    } as const;
  }

  try {
    window.localStorage.setItem(NATIVE_FCM_CACHE_KEY, trimmed);
  } catch {
    // Ignore storage quota errors.
  }

  const errors: string[] = [];

  // Path 1: SECURITY DEFINER RPC (re-binds physical device across accounts via ON CONFLICT (fcm_token))
  const { data: deviceId, error: rpcError } = await supabase.rpc("register_native_fcm_device", {
    p_fcm_token: trimmed,
  });
  if (!rpcError && deviceId) {
    return { status: "success", deviceId: String(deviceId), path: "rpc" } as const;
  }
  if (rpcError) {
    const rpcMsg = `${rpcError.code ?? "rpc"}: ${rpcError.message}`;
    errors.push(`rpc(${rpcMsg})`);
    console.error("[APK FCM] rpc registration failed:", rpcMsg);
  } else {
    errors.push("rpc(no_device_id_returned)");
  }

  // Path 2: Authenticated server function (service_role upsert into notification_devices)
  try {
    const serverResult = (await registerNativeFcmDevice({ data: { fcmToken: trimmed } })) as {
      status: "success" | "failed";
      deviceId?: string;
      reason?: string;
      code?: string;
      message?: string;
    };
    if (serverResult.status === "success") {
      return {
        status: "success",
        deviceId: serverResult.deviceId ?? null,
        path: "serverFn",
      } as const;
    }
    const srvMsg = [serverResult.reason, serverResult.code, serverResult.message]
      .filter(Boolean)
      .join(" / ");
    errors.push(`serverFn(${srvMsg || "failed"})`);
    console.error("[APK FCM] serverFn registration failed:", srvMsg);
  } catch (fallbackError) {
    const srvErr = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
    errors.push(`serverFn(${srvErr.slice(0, 160)})`);
    console.error("[APK FCM] serverFn registration exception:", srvErr);
  }

  // Path 3: Direct authenticated select/update/insert into public.notification_devices (RLS: user_id = auth.uid())
  try {
    const nowIso = new Date().toISOString();
    const { data: existing, error: selErr } = await supabase
      .from("notification_devices")
      .select("id")
      .eq("fcm_token", trimmed)
      .eq("user_id", user.id)
      .maybeSingle();

    if (selErr) {
      errors.push(`directSelect(${selErr.code ?? "err"}: ${selErr.message})`);
    } else if (existing?.id) {
      const { error: updErr } = await supabase
        .from("notification_devices")
        .update({
          endpoint: `fcm:${trimmed}`,
          provider: "fcm",
          disabled: false,
          last_seen_at: nowIso,
        })
        .eq("id", existing.id);
      if (!updErr) {
        return { status: "success", deviceId: String(existing.id), path: "direct_update" } as const;
      }
      errors.push(`directUpdate(${updErr.code ?? "err"}: ${updErr.message})`);
    } else {
      const deviceKey = `fcm:cap:${user.id.slice(0, 8)}:${trimmed.slice(-20)}`;
      const { data: insRow, error: insErr } = await supabase
        .from("notification_devices")
        .upsert(
          {
            device_id: deviceKey,
            endpoint: `fcm:${trimmed}`,
            fcm_token: trimmed,
            provider: "fcm",
            user_id: user.id,
            lang: "en",
            disabled: false,
            last_seen_at: nowIso,
          },
          { onConflict: "device_id" },
        )
        .select("id")
        .maybeSingle();
      if (!insErr) {
        return {
          status: "success",
          deviceId: insRow?.id ? String(insRow.id) : null,
          path: "direct_upsert",
        } as const;
      }
      errors.push(`directUpsert(${insErr.code ?? "err"}: ${insErr.message})`);
    }
  } catch (directErr) {
    const directMsg = directErr instanceof Error ? directErr.message : String(directErr);
    errors.push(`direct(${directMsg.slice(0, 160)})`);
  }

  const combined = errors.join(" | ");
  console.error("[APK FCM] All registration paths failed:", combined);
  return {
    status: "failed",
    reason: "supabase_error",
    code: rpcError?.code || "registration_failed",
    message: combined || "Device registration failed.",
  } as const;
}

function readAvailableNativeFcmToken(): string {
  const legacy = window.MarketMitraAndroidNotifications?.getFcmToken()?.trim() ?? "";
  if (legacy) return legacy;

  const capacitorToken = window.__mmCapacitorPush?.getToken()?.trim() ?? "";
  if (capacitorToken) return capacitorToken;

  try {
    return window.localStorage.getItem(NATIVE_FCM_CACHE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export async function syncNativeFcmToken() {
  if (!isNativeAndroidApp()) return false;
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return false;

  if (isCapacitorAndroid() && !window.__mmCapacitorPush?.getToken()) {
    void window.__mmCapacitorPush?.requestAndRegister({ interactive: false });
  }

  const retryDelaysMs = [0, 600, 1500];
  let token = "";
  for (const delayMs of retryDelaysMs) {
    if (delayMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    }
    token = readAvailableNativeFcmToken();
    if (token) break;
  }
  if (!token) {
    console.warn("[APK FCM] native token unavailable after retries");
    return false;
  }
  const result = await registerNativeFcmToken(token);
  return result.status === "success";
}

export function requestNativeNotificationPermission() {
  if (!isNativeAndroidApp()) return false;
  if (window.MarketMitraAndroidNotifications?.requestPermission) {
    window.MarketMitraAndroidNotifications.requestPermission();
    return true;
  }
  if (isCapacitorAndroid() && window.__mmCapacitorPush) {
    void window.__mmCapacitorPush.requestAndRegister({ interactive: true });
    return true;
  }
  if (typeof Notification !== "undefined" && typeof Notification.requestPermission === "function") {
    void Notification.requestPermission()
      .then((perm) => {
        window.dispatchEvent(
          new CustomEvent("marketmitra:notification-permission", {
            detail: { state: perm === "granted" ? "granted" : perm },
          }),
        );
      })
      .catch(() => {});
    return true;
  }
  window.dispatchEvent(
    new CustomEvent("marketmitra:notification-permission", { detail: { state: "granted" } }),
  );
  return true;
}

export async function syncNotificationPreference(preferences: {
  enabled?: boolean;
  market_updates?: boolean;
  weather_alerts?: boolean;
  government_schemes?: boolean;
  app_updates?: boolean;
  daily_summary_enabled?: boolean;
  crop_alerts_enabled?: boolean;
  weather_intelligence_enabled?: boolean;
  summary_time?: string;
  price_threshold_percent?: number;
  selected_crops?: string[];
  preferred_state?: string | null;
  preferred_district?: string | null;
  preferred_market?: string | null;
  sound?: NotificationSoundPreference | "signature" | "soft";
  quiet_hours_enabled?: boolean;
  quiet_from?: string;
  quiet_to?: string;
}) {
  if (!isNativeAndroidApp()) return false;
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return false;
  const { error } = await supabase.from("notification_preferences").upsert(
    {
      user_id: data.session.user.id,
      ...preferences,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  return !error;
}

export type StoredNotificationPreferences = {
  enabled: boolean;
  daily_summary_enabled: boolean;
  crop_alerts_enabled: boolean;
  weather_alerts: boolean;
  market_updates: boolean;
  selected_crops: string[] | null;
  preferred_state: string | null;
  preferred_district: string | null;
};

export async function fetchNotificationPreferences(): Promise<{
  status: "loaded" | "missing" | "unavailable";
  row?: StoredNotificationPreferences;
}> {
  if (!isNativeAndroidApp()) return { status: "unavailable" };
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return { status: "unavailable" };

  const { data, error } = await supabase
    .from("notification_preferences")
    .select(
      "enabled,daily_summary_enabled,crop_alerts_enabled,weather_alerts,market_updates,selected_crops,preferred_state,preferred_district",
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return { status: "unavailable" };
  if (!data) return { status: "missing" };
  return { status: "loaded", row: data as StoredNotificationPreferences };
}

export async function ensureApkNotificationSync(options?: {
  token?: string | undefined;
  savedCrops?: string[] | null | undefined;
  state?: string | null | undefined;
  district?: string | null | undefined;
  defaultAlerts?:
    | {
        morningUpdate: boolean;
        rateChange: boolean;
        weatherAlert: boolean;
      }
    | undefined;
}): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return false;

  const tokenOk = options?.token
    ? (await registerNativeFcmToken(options.token)).status === "success"
    : await syncNativeFcmToken();

  if (getNativeNotificationPermissionStatus() !== "granted") {
    return tokenOk;
  }

  const stored = await fetchNotificationPreferences();
  const savedCrops = Array.isArray(options?.savedCrops)
    ? options.savedCrops.filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      )
    : [];
  const preferredState = options?.state?.trim() || null;
  const preferredDistrict = options?.district?.trim() || null;

  if (stored.status === "missing") {
    const defaults = options?.defaultAlerts ?? {
      morningUpdate: true,
      rateChange: true,
      weatherAlert: true,
    };
    const anyEnabled = defaults.morningUpdate || defaults.rateChange || defaults.weatherAlert;
    await syncNotificationPreference({
      enabled: anyEnabled,
      daily_summary_enabled: defaults.morningUpdate,
      crop_alerts_enabled: defaults.rateChange,
      market_updates: defaults.rateChange || defaults.morningUpdate,
      weather_alerts: defaults.weatherAlert,
      weather_intelligence_enabled: defaults.weatherAlert,
      government_schemes: false,
      app_updates: defaults.morningUpdate,
      summary_time: "07:00",
      price_threshold_percent: 10,
      selected_crops: savedCrops,
      preferred_state: preferredState,
      preferred_district: preferredDistrict,
      preferred_market: null,
      quiet_hours_enabled: true,
      quiet_from: "22:00",
      quiet_to: "06:00",
    });
    return tokenOk;
  }

  if (stored.status === "loaded" && stored.row && stored.row.enabled) {
    const patch: Parameters<typeof syncNotificationPreference>[0] = {};
    if (
      (!stored.row.selected_crops || stored.row.selected_crops.length === 0) &&
      savedCrops.length > 0
    ) {
      patch.selected_crops = savedCrops;
    }
    if (!stored.row.preferred_state && preferredState) {
      patch.preferred_state = preferredState;
    }
    if (!stored.row.preferred_district && preferredDistrict) {
      patch.preferred_district = preferredDistrict;
    }
    if (Object.keys(patch).length > 0) {
      await syncNotificationPreference(patch);
    }
  }

  return tokenOk;
}

export async function deactivateNativeFcmDevice() {
  if (!isNativeAndroidApp()) return false;
  const token = readAvailableNativeFcmToken();
  try {
    window.localStorage.removeItem(NATIVE_FCM_CACHE_KEY);
  } catch {
    // Ignore storage access errors.
  }
  if (!token) return true;
  const { error } = await supabase
    .from("notification_devices")
    .update({ disabled: true })
    .eq("fcm_token", token)
    .eq("provider", "fcm");
  return !error;
}
