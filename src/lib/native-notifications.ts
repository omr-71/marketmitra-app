import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { registerNativeFcmDevice } from "@/lib/notification.functions";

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
  | "granted"
  | "default"
  | "denied"
  | "global-disabled";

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
  if (!isNativeAndroidApp()) return { status: "failed", reason: "not_apk" as const };
  if (!token) return { status: "failed", reason: "token_missing" as const };

  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return { status: "failed", reason: "session_missing" as const };

  try {
    window.localStorage.setItem(NATIVE_FCM_CACHE_KEY, token);
  } catch {
    // Ignore storage quota errors.
  }

  const { data: deviceId, error } = await supabase.rpc("register_native_fcm_device", {
    p_fcm_token: token,
  });
  if (!error && deviceId) {
    return { status: "success" } as const;
  }

  // Fallback 1: Authenticated server function (service_role upsert into notification_devices)
  // cleanly re-binds the physical device's FCM token across account switches.
  try {
    const serverResult = await registerNativeFcmDevice({ data: { fcmToken: token } });
    if (serverResult.status === "success") {
      return { status: "success" } as const;
    }
    console.warn("[APK FCM] server registration fallback failed:", serverResult.reason);
  } catch (fallbackError) {
    console.warn(
      "[APK FCM] server registration fallback error:",
      fallbackError instanceof Error ? fallbackError.message.slice(0, 120) : "unknown",
    );
  }

  // Fallback 2: Direct authenticated upsert into public.notification_devices
  try {
    const nowIso = new Date().toISOString();
    const deviceKey = `fcm:${token.slice(0, 40)}`;
    const { error: directError } = await supabase.from("notification_devices").upsert(
      {
        device_id: deviceKey,
        endpoint: `fcm:${token}`,
        fcm_token: token,
        provider: "fcm",
        user_id: user.id,
        lang: "en",
        disabled: false,
        last_seen_at: nowIso,
      },
      { onConflict: "device_id" },
    );
    if (!directError) {
      return { status: "success" } as const;
    }
    console.warn("[APK FCM] direct upsert fallback failed:", directError.code || directError.message);
  } catch (directErr) {
    console.warn("[APK FCM] direct upsert fallback error:", directErr);
  }

  if (error) {
    console.warn("[APK FCM] rpc registration failed:", error.code || error.message?.slice(0, 120));
    return {
      status: "failed",
      reason: "supabase_error",
      code: error.code || "unknown",
      message: error.message?.slice(0, 120) || "Device registration failed.",
    } as const;
  }
  return { status: "failed", reason: "no_write_result", code: "no_data" } as const;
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

export async function syncNotificationPreference(
  preferences: {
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
    sound?: "signature" | "soft" | "silent";
    quiet_hours_enabled?: boolean;
    quiet_from?: string;
    quiet_to?: string;
  },
) {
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
    ? options.savedCrops.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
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
    if ((!stored.row.selected_crops || stored.row.selected_crops.length === 0) && savedCrops.length > 0) {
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
