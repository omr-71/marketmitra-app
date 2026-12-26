import { z } from "zod";

export const NOTIFICATION_SOUND_CHIME = "mitra_chime";
export const NOTIFICATION_SOUND_URL = "/sounds/mitra_chime.wav";

export type NotificationSoundPreference = "mitra_chime" | "default" | "silent";

/**
 * Normalizes any stored/legacy notification sound preference (`signature`, `soft`, null)
 * to one of the three active studio options (`mitra_chime`, `default`, `silent`).
 */
export function normalizeNotificationSound(
  value: string | null | undefined,
): NotificationSoundPreference {
  if (value === "silent") return "silent";
  if (value === "default") return "default";
  return "mitra_chime";
}

export const ANDROID_CHANNEL_IDS = {
  market: "market_alerts_v2",
  priceAlerts: "price_alerts_v2",
  important: "important_alerts_v2",
  general: "general_v2",
  marketDefault: "market_alerts_default_v2",
  priceAlertsDefault: "price_alerts_default_v2",
  importantDefault: "important_alerts_default_v2",
  generalDefault: "general_default_v2",
  silent: "silent_v2",
} as const;

export const LEGACY_ANDROID_CHANNEL_IDS = [
  "market_alerts",
  "price_alerts",
  "important_alerts",
  "general",
  "market_mitra_general_signature_v3",
  "market_mitra_market_signature_v3",
  "market_mitra_weather_signature_v3",
  "market_mitra_schemes_signature_v3",
  "market_mitra_updates_signature_v3",
  "market_mitra_general_soft_v3",
  "market_mitra_market_soft_v3",
  "market_mitra_weather_soft_v3",
  "market_mitra_schemes_soft_v3",
  "market_mitra_updates_soft_v3",
  "market_mitra_silent_v3",
] as const;

/**
 * Maps any channel base / override onto the correct `_v2` channel matching user sound preference.
 */
export function resolveChannelIdForSound(
  baseChannelId: string,
  sound: NotificationSoundPreference,
): string {
  if (sound === "silent") return ANDROID_CHANNEL_IDS.silent;
  if (sound === "default") {
    if (baseChannelId === ANDROID_CHANNEL_IDS.priceAlerts || baseChannelId === "price_alerts") {
      return ANDROID_CHANNEL_IDS.priceAlertsDefault;
    }
    if (baseChannelId === ANDROID_CHANNEL_IDS.market || baseChannelId === "market_alerts") {
      return ANDROID_CHANNEL_IDS.marketDefault;
    }
    if (baseChannelId === ANDROID_CHANNEL_IDS.important || baseChannelId === "important_alerts") {
      return ANDROID_CHANNEL_IDS.importantDefault;
    }
    return ANDROID_CHANNEL_IDS.generalDefault;
  }
  if (baseChannelId === "price_alerts") return ANDROID_CHANNEL_IDS.priceAlerts;
  if (baseChannelId === "market_alerts") return ANDROID_CHANNEL_IDS.market;
  if (baseChannelId === "important_alerts") return ANDROID_CHANNEL_IDS.important;
  if (baseChannelId === "general") return ANDROID_CHANNEL_IDS.general;
  return baseChannelId;
}

export const deliverySchema = z.object({
  category: z.enum(["market", "weather", "scheme", "updates", "general"]),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(500),
  expandedBody: z.string().max(1000).optional(),
  channelId: z.string().min(1).max(80).optional(),
  url: z.string().startsWith("/").max(500).default("/notifications"),
  userId: z.string().uuid().optional(),
  state: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  dedupeKey: z.string().min(1).max(160).optional(),
});

export type DispatchData = z.infer<typeof deliverySchema>;

export type DeliveryAttemptState = {
  id?: string;
  device_id: string | null;
  status: string;
  error_code: string | null;
  created_at: string;
};

export type DeliveryRetryDecision =
  | "send"
  | "already_sent"
  | "in_progress"
  | "unknown_outcome"
  | "permanent_failure"
  | "retry_limit"
  | "backoff";

export const MAX_DELIVERY_ATTEMPTS = 3;
export const PENDING_DELIVERY_LEASE_MS = 15 * 60 * 1000;

const RETRY_DELAYS_MS = [5 * 60 * 1000, 60 * 60 * 1000];

const PERMANENT_FCM_CODES = new Set([
  "messaging/invalid-argument",
  "messaging/invalid-registration-token",
  "messaging/registration-token-not-registered",
  "messaging/mismatched-credential",
  "messaging/sender-id-mismatch",
  "messaging/third-party-auth-error",
]);

export function isPermanentFcmFailure(errorCode: string | null | undefined) {
  return Boolean(errorCode && PERMANENT_FCM_CODES.has(errorCode.toLowerCase()));
}

export function deliveryRetryDecision(
  attempts: DeliveryAttemptState[],
  deviceId: string,
  now = Date.now(),
): DeliveryRetryDecision {
  const deviceAttempts = attempts.filter((attempt) => attempt.device_id === deviceId);
  if (deviceAttempts.some((attempt) => attempt.status === "sent")) return "already_sent";
  if (deviceAttempts.some((attempt) => attempt.status === "unknown")) return "unknown_outcome";

  const pending = deviceAttempts.find((attempt) => attempt.status === "pending");
  if (pending) {
    const age = now - Date.parse(pending.created_at);
    return age > PENDING_DELIVERY_LEASE_MS ? "unknown_outcome" : "in_progress";
  }

  if (
    deviceAttempts.some(
      (attempt) =>
        attempt.status === "failed_permanent" || isPermanentFcmFailure(attempt.error_code),
    )
  ) {
    return "permanent_failure";
  }
  if (deviceAttempts.length >= MAX_DELIVERY_ATTEMPTS) return "retry_limit";

  const latest = [...deviceAttempts].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  )[0];
  if (latest && (latest.status === "failed" || latest.status === "failed_transient")) {
    const delay = RETRY_DELAYS_MS[Math.min(deviceAttempts.length - 1, RETRY_DELAYS_MS.length - 1)]!;
    if (now - Date.parse(latest.created_at) < delay) return "backoff";
  }
  return "send";
}
