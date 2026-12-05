/**
 * Alert preference storage + strict APK-only Web Push guard.
 *
 * Notifications in MarketMitra are strictly restricted to signed-in users on
 * the installed MarketMitra Android APK. Browser/Chrome notification permission
 * prompts and Web Push registrations are intentionally disabled.
 */

const DEVICE_ALERTS_KEY = "mm-auto-alerts:v1";
const LEGACY_ALERTS_KEY = "marketmitra-alert-preferences";

export type WebPushPermissionState = NotificationPermission | "unsupported";

export type EssentialAlertPreferences = {
  morningUpdate: boolean;
  rateChange: boolean;
  weatherAlert: boolean;
};

export const DEFAULT_ESSENTIAL_ALERTS: EssentialAlertPreferences = {
  morningUpdate: true,
  rateChange: true,
  weatherAlert: true,
};

export function readDeviceAlertPreferences(): EssentialAlertPreferences {
  if (typeof window === "undefined") return DEFAULT_ESSENTIAL_ALERTS;

  try {
    const stored = window.localStorage.getItem(DEVICE_ALERTS_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<EssentialAlertPreferences>;
      return {
        morningUpdate:
          typeof parsed.morningUpdate === "boolean"
            ? parsed.morningUpdate
            : DEFAULT_ESSENTIAL_ALERTS.morningUpdate,
        rateChange:
          typeof parsed.rateChange === "boolean"
            ? parsed.rateChange
            : DEFAULT_ESSENTIAL_ALERTS.rateChange,
        weatherAlert:
          typeof parsed.weatherAlert === "boolean"
            ? parsed.weatherAlert
            : DEFAULT_ESSENTIAL_ALERTS.weatherAlert,
      };
    }

    const legacyRaw = window.localStorage.getItem(LEGACY_ALERTS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<{
        dailyMarket: boolean;
        dailyBrief: boolean;
        priceRise: boolean;
        priceFall: boolean;
        heavyRain: boolean;
        extremeTemperature: boolean;
        strongWind: boolean;
      }>;
      const migrated: EssentialAlertPreferences = {
        morningUpdate: Boolean(
          legacy.dailyMarket || legacy.dailyBrief || DEFAULT_ESSENTIAL_ALERTS.morningUpdate,
        ),
        rateChange:
          legacy.priceRise !== undefined || legacy.priceFall !== undefined
            ? Boolean(legacy.priceRise || legacy.priceFall)
            : DEFAULT_ESSENTIAL_ALERTS.rateChange,
        weatherAlert:
          legacy.heavyRain !== undefined ||
          legacy.extremeTemperature !== undefined ||
          legacy.strongWind !== undefined
            ? Boolean(legacy.heavyRain || legacy.extremeTemperature || legacy.strongWind)
            : DEFAULT_ESSENTIAL_ALERTS.weatherAlert,
      };
      window.localStorage.setItem(DEVICE_ALERTS_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // Ignore storage read/parse errors in restricted browsing modes.
  }

  return DEFAULT_ESSENTIAL_ALERTS;
}

export function writeDeviceAlertPreferences(next: EssentialAlertPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEVICE_ALERTS_KEY, JSON.stringify(next));
  } catch {
    // Keep preferences active in memory if storage is unavailable.
  }
}

/** Browser/Chrome Web Push is disabled; notifications are APK-only for signed-in users. */
export function isWebPushSupported(): boolean {
  return false;
}

export function getWebPushPermission(): WebPushPermissionState {
  return "unsupported";
}

export async function registerWebPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  return null;
}

export interface RegisterWebPushResult {
  status: "success" | "denied" | "unsupported" | "error";
  mode?: "cloud" | "device";
  token?: string;
  message?: string;
}

/** Never prompts browser/Chrome Notification.requestPermission(). */
export async function requestAndRegisterWebPush(): Promise<RegisterWebPushResult> {
  return {
    status: "unsupported",
    message: "Notifications are available only in the installed MarketMitra Android app for signed-in users.",
  };
}

/** Never displays Chrome/web Notification popups. */
export async function showDeviceNotification(_params: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  crop?: string;
  mandi?: string;
}): Promise<boolean> {
  return false;
}

export async function displayLocalPriceAlert(params: {
  title: string;
  body: string;
  url?: string;
  crop?: string;
  mandi?: string;
}): Promise<boolean> {
  return showDeviceNotification(params);
}
