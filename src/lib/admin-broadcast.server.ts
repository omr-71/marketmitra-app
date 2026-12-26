import { randomUUID } from "node:crypto";
import { getMessaging } from "firebase-admin/messaging";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sanitizeNoticeActionUrl, serializeNoticeContent } from "@/lib/admin-content-payloads";
import {
  isPermanentFcmFailure,
  normalizeNotificationSound,
  NOTIFICATION_SOUND_CHIME,
  type DispatchData,
} from "@/lib/notification-delivery-policy";
import {
  configureFirebaseAdmin,
  getSafeExceptionDetails,
  NotificationDiagnosticError,
  resolveAndroidChannelId,
} from "@/lib/notification.server";

export type BroadcastCategory = "app_update" | "important_notice" | "market_alert" | "general";
export type BroadcastAudience = "all" | "android_fcm" | "web_pwa";
export type BroadcastLanguageFilter = "all" | "en" | "hi" | "mr";
export type BroadcastTone = "friendly" | "official" | "short" | "urgent";
export type BroadcastPolishLanguage = "en" | "hi" | "mr" | "all";

export type LocalizedCopyItem = {
  title: string;
  body: string;
};

export type LocalizedCopyBundle = {
  en?: LocalizedCopyItem;
  hi?: LocalizedCopyItem;
  mr?: LocalizedCopyItem;
};

export type BroadcastAudienceSummary = {
  audience: BroadcastAudience;
  language: BroadcastLanguageFilter;
  totalUsers: number;
  androidPushDevices: number;
  uniquePushUsers: number;
  webPushDevices: number;
  webPushSupported: false;
  inAppRecipients: number;
};

export type SendBroadcastInput = {
  title: string;
  body: string;
  localized?: LocalizedCopyBundle | undefined;
  category: BroadcastCategory;
  audience: BroadcastAudience;
  language: BroadcastLanguageFilter;
  actionUrl?: string | undefined;
  actionLabel?: string | undefined;
  deliverPush: boolean;
  deliverInApp: boolean;
  publishPopupNotice?: boolean | undefined;
};

export type SendBroadcastResult = {
  broadcastId: string;
  sent: number;
  failed: number;
  disabledTokens: number;
  skippedByPreferences: number;
  inAppSaved: number;
  noticeCreated: boolean;
  noticeId: string | null;
  totalTargets: number;
  pushError: string | null;
};

export type AdminBroadcastHistoryItem = {
  id: string;
  createdAt: string;
  title: string;
  body: string;
  category: BroadcastCategory;
  audience: BroadcastAudience;
  language: BroadcastLanguageFilter;
  actionUrl: string;
  deliverPush: boolean;
  deliverInApp: boolean;
  multilingual: boolean;
  sent: number;
  failed: number;
  inAppSaved: number;
  totalTargets: number;
  noticeId: string | null;
  pushError: string | null;
};

export type PolishBroadcastInput = {
  title?: string | undefined;
  body: string;
  category: BroadcastCategory;
  tone: BroadcastTone;
  language: BroadcastPolishLanguage;
};

export type PolishBroadcastResult = {
  title: string;
  body: string;
  variants: {
    en?: LocalizedCopyItem;
    hi?: LocalizedCopyItem;
    mr?: LocalizedCopyItem;
  };
  language: BroadcastPolishLanguage;
  model: string;
};

const FCM_MULTICAST_CHUNK_SIZE = 500;
const IN_APP_INSERT_CHUNK_SIZE = 200;

const GROQ_POLISH_MODELS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-20b",
] as const;

function mapCategoryToDispatch(category: BroadcastCategory): DispatchData["category"] {
  switch (category) {
    case "app_update":
    case "important_notice":
      return "updates";
    case "market_alert":
      return "market";
    default:
      return "general";
  }
}

function mapCategoryToNoticeSeverity(
  category: BroadcastCategory,
): "info" | "warning" | "error" | "maintenance" {
  switch (category) {
    case "important_notice":
      return "warning";
    case "app_update":
    case "market_alert":
    default:
      return "info";
  }
}

function normalizeUserLang(raw: string | null | undefined): "en" | "hi" | "mr" {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "mr" || clean.startsWith("mr-")) return "mr";
  if (clean === "hi" || clean.startsWith("hi-")) return "hi";
  return "en";
}

function resolveCopyForLang(
  lang: "en" | "hi" | "mr",
  fallbackTitle: string,
  fallbackBody: string,
  localized?: LocalizedCopyBundle,
): LocalizedCopyItem {
  const match = localized?.[lang];
  if (match && match.title.trim() && match.body.trim()) {
    return { title: match.title.trim(), body: match.body.trim() };
  }
  return { title: fallbackTitle, body: fallbackBody };
}

function sanitizeServerSecret(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  return trimmed || null;
}

function readServerGroqKey(): string | null {
  return (
    sanitizeServerSecret(process.env["GROQ_API_KEY"]) ??
    sanitizeServerSecret(process.env["GROQ_SPRAY_API_KEY"])
  );
}

export async function assertBroadcastAdmin(adminUserId: string): Promise<void> {
  if (!adminUserId) {
    throw new Error("Authentication required (401).");
  }
  const { data: hasAdminRole, error } = await supabaseAdmin.rpc("has_role", {
    _user_id: adminUserId,
    _role: "admin",
  });
  if (error) {
    throw new Error(`Administrator authorization check failed: ${error.message}`);
  }
  if (hasAdminRole !== true) {
    throw new Error("Forbidden: administrator access is required (403).");
  }
}

type ProfileRow = {
  id: string;
  language: string | null;
};

type DeviceRow = {
  id: string;
  user_id: string | null;
  fcm_token: string | null;
  provider: string;
  lang: string | null;
  disabled: boolean;
};

async function loadTargetedRecipients(
  audience: BroadcastAudience,
  language: BroadcastLanguageFilter,
): Promise<{
  profileLangMap: Map<string, "en" | "hi" | "mr">;
  inAppUserIds: string[];
  pushDevices: Array<{ id: string; userId: string; fcmToken: string; lang: "en" | "hi" | "mr" }>;
}> {
  const [profilesRes, devicesRes] = await Promise.all([
    supabaseAdmin.from("profiles").select("id,language"),
    supabaseAdmin
      .from("notification_devices")
      .select("id,user_id,fcm_token,provider,lang,disabled")
      .eq("provider", "fcm")
      .eq("disabled", false)
      .not("fcm_token", "is", null),
  ]);

  if (profilesRes.error) {
    throw new Error(`Could not load user profiles: ${profilesRes.error.message}`);
  }
  if (devicesRes.error) {
    throw new Error(`Could not load registered notification devices: ${devicesRes.error.message}`);
  }

  const profiles = (profilesRes.data ?? []) as ProfileRow[];
  const devices = (devicesRes.data ?? []) as DeviceRow[];

  const profileLangMap = new Map<string, "en" | "hi" | "mr">();
  for (const row of profiles) {
    profileLangMap.set(row.id, normalizeUserLang(row.language));
  }

  const fcmUserIds = new Set<string>();
  const allActivePushDevices: Array<{
    id: string;
    userId: string;
    fcmToken: string;
    lang: "en" | "hi" | "mr";
  }> = [];

  for (const device of devices) {
    if (!device.user_id || !device.fcm_token) continue;
    const token = device.fcm_token.trim();
    if (!token) continue;
    const resolvedLang = profileLangMap.get(device.user_id) ?? normalizeUserLang(device.lang);
    fcmUserIds.add(device.user_id);
    if (language !== "all" && resolvedLang !== language) continue;
    allActivePushDevices.push({
      id: device.id,
      userId: device.user_id,
      fcmToken: token,
      lang: resolvedLang,
    });
  }

  // Deduplicate identical FCM tokens across device rows so one handset never gets double-pinged
  const seenTokens = new Set<string>();
  const dedupedPushDevices = allActivePushDevices.filter((item) => {
    if (seenTokens.has(item.fcmToken)) return false;
    seenTokens.add(item.fcmToken);
    return true;
  });

  const pushDevices = audience === "web_pwa" ? [] : dedupedPushDevices;

  const inAppUserIds: string[] = [];
  for (const profile of profiles) {
    const userLang = normalizeUserLang(profile.language);
    if (language !== "all" && userLang !== language) continue;

    if (audience === "android_fcm") {
      if (!fcmUserIds.has(profile.id)) continue;
    } else if (audience === "web_pwa") {
      if (fcmUserIds.has(profile.id)) continue;
    }
    inAppUserIds.push(profile.id);
  }

  return { profileLangMap, inAppUserIds, pushDevices };
}

export async function getBroadcastAudienceSummaryHandler(
  adminUserId: string,
  params: { audience: BroadcastAudience; language: BroadcastLanguageFilter },
): Promise<BroadcastAudienceSummary> {
  await assertBroadcastAdmin(adminUserId);
  const { inAppUserIds, pushDevices } = await loadTargetedRecipients(
    params.audience,
    params.language,
  );
  const uniquePushUsers = new Set(pushDevices.map((d) => d.userId)).size;

  return {
    audience: params.audience,
    language: params.language,
    totalUsers: inAppUserIds.length,
    androidPushDevices: pushDevices.length,
    uniquePushUsers,
    webPushDevices: 0,
    webPushSupported: false,
    inAppRecipients: inAppUserIds.length,
  };
}

export async function sendAdminBroadcastHandler(
  adminUserId: string,
  input: SendBroadcastInput,
): Promise<SendBroadcastResult> {
  await assertBroadcastAdmin(adminUserId);

  if (!input.deliverPush && !input.deliverInApp) {
    throw new Error("Select at least one delivery channel (Direct Push or In-App Notice).");
  }

  const title = input.title.trim();
  const body = input.body.trim();
  const rawActionUrl = (input.actionUrl ?? "").trim();
  const safeActionUrl = rawActionUrl ? sanitizeNoticeActionUrl(rawActionUrl) : "/home";
  if (rawActionUrl && !safeActionUrl) {
    throw new Error("Action link must start with / (e.g. /home) or https://");
  }
  const finalUrl = safeActionUrl || "/home";
  const finalActionLabel = (input.actionLabel ?? "").trim().slice(0, 24) || "Open";

  const broadcastId = randomUUID();
  const dispatchCategory = mapCategoryToDispatch(input.category);

  const { profileLangMap, inAppUserIds, pushDevices } = await loadTargetedRecipients(
    input.audience,
    input.language,
  );

  const totalTargets = Math.max(
    input.deliverPush ? pushDevices.length : 0,
    input.deliverInApp ? inAppUserIds.length : 0,
  );

  let sent = 0;
  let failed = 0;
  let disabledTokens = 0;
  let skippedByPreferences = 0;
  let pushError: string | null = null;

  // 1. Direct FCM Push Delivery in safe <= 500 token multicast chunks
  if (input.deliverPush && pushDevices.length > 0) {
    try {
      configureFirebaseAdmin();

      const pushUserIds = [...new Set(pushDevices.map((d) => d.userId))];
      const prefMap = new Map<
        string,
        {
          enabled: boolean;
          market_updates: boolean;
          app_updates: boolean;
          sound: string;
        }
      >();

      // Fetch notification preferences in chunks of 400 user IDs
      for (let i = 0; i < pushUserIds.length; i += 400) {
        const slice = pushUserIds.slice(i, i + 400);
        const { data: prefs } = await supabaseAdmin
          .from("notification_preferences")
          .select("user_id,enabled,market_updates,app_updates,sound")
          .in("user_id", slice);
        for (const pref of prefs ?? []) {
          prefMap.set(pref.user_id, {
            enabled: Boolean(pref.enabled),
            market_updates: Boolean(pref.market_updates),
            app_updates: Boolean(pref.app_updates),
            sound: typeof pref.sound === "string" ? pref.sound : "signature",
          });
        }
      }

      // Group eligible devices by (channelId, title, body) so multicast batches stay compact & accurate
      type PushGroup = {
        channelId: string;
        sound: string;
        title: string;
        body: string;
        devices: Array<{ id: string; fcmToken: string }>;
      };
      const groups = new Map<string, PushGroup>();

      for (const device of pushDevices) {
        const pref = prefMap.get(device.userId);
        if (pref && !pref.enabled) {
          skippedByPreferences += 1;
          continue;
        }
        if (pref && input.category === "market_alert" && !pref.market_updates) {
          skippedByPreferences += 1;
          continue;
        }
        if (
          pref &&
          (input.category === "app_update" || input.category === "important_notice") &&
          !pref.app_updates
        ) {
          skippedByPreferences += 1;
          continue;
        }

        const sound = normalizeNotificationSound(pref?.sound);
        const channelId = resolveAndroidChannelId(dispatchCategory, sound);
        const localizedCopy = resolveCopyForLang(device.lang, title, body, input.localized);
        const groupKey = `${channelId}::${localizedCopy.title}::${localizedCopy.body}`;

        let group = groups.get(groupKey);
        if (!group) {
          group = {
            channelId,
            sound,
            title: localizedCopy.title,
            body: localizedCopy.body,
            devices: [],
          };
          groups.set(groupKey, group);
        }
        group.devices.push({ id: device.id, fcmToken: device.fcmToken });
      }

      const messaging = getMessaging();
      const permanentBadDeviceIds: string[] = [];
      const failureReasons: Record<string, number> = {};

      for (const group of groups.values()) {
        for (let offset = 0; offset < group.devices.length; offset += FCM_MULTICAST_CHUNK_SIZE) {
          const batch = group.devices.slice(offset, offset + FCM_MULTICAST_CHUNK_SIZE);
          const tokens = batch.map((item) => item.fcmToken);

          const androidSoundField =
            group.sound === "mitra_chime"
              ? NOTIFICATION_SOUND_CHIME
              : group.sound === "default"
                ? "default"
                : undefined;
          const batchResult = await messaging.sendEachForMulticast({
            tokens,
            notification: {
              title: group.title,
              body: group.body,
            },
            data: {
              category: dispatchCategory,
              broadcast_type: input.category,
              broadcast_id: broadcastId,
              title: group.title,
              body: group.body,
              url: finalUrl,
              sound: group.sound,
              channel_id: group.channelId,
              android_channel_id: group.channelId,
            },
            android: {
              priority: "high",
              notification: {
                channelId: group.channelId,
                ...(androidSoundField ? { sound: androidSoundField } : {}),
                icon: "ic_notification_icon",
                color: "#0B5D3A",
                tag: `broadcast-${broadcastId}`,
              },
            },
          });

          sent += batchResult.successCount;
          failed += batchResult.failureCount;

          batchResult.responses.forEach((resp, idx) => {
            if (resp.success) return;
            const code =
              typeof resp.error?.code === "string" ? resp.error.code.toLowerCase() : "unknown";
            failureReasons[code] = (failureReasons[code] ?? 0) + 1;
            if (
              isPermanentFcmFailure(code) ||
              code.includes("registration-token-not-registered") ||
              code.includes("invalid-registration-token") ||
              code.includes("registration-token-not-valid")
            ) {
              const badDevice = batch[idx];
              if (badDevice) {
                permanentBadDeviceIds.push(badDevice.id);
              }
            }
          });
        }
      }

      if (permanentBadDeviceIds.length > 0) {
        for (let i = 0; i < permanentBadDeviceIds.length; i += 200) {
          const slice = permanentBadDeviceIds.slice(i, i + 200);
          const { error: disableError } = await supabaseAdmin
            .from("notification_devices")
            .update({ disabled: true })
            .in("id", slice);
          if (!disableError) {
            disabledTokens += slice.length;
          }
        }
      }

      console.info(
        `[adminBroadcast] id=${broadcastId} targets=${pushDevices.length} sent=${sent} failed=${failed} disabledStale=${disabledTokens} failures=${JSON.stringify(failureReasons)}`,
      );
      if (Object.keys(failureReasons).length > 0 && !pushError) {
        pushError = Object.entries(failureReasons)
          .map(([k, v]) => `${k} (${v})`)
          .join(", ");
      }
    } catch (error) {
      const safe = getSafeExceptionDetails(error);
      pushError =
        error instanceof NotificationDiagnosticError
          ? `${error.code}: ${safe.safeMessage}`
          : safe.safeMessage;
      console.error(`[adminBroadcast] FCM delivery error: ${pushError}`);
    }
  }

  // 2. In-App Notification History + Optional Live System Notice Popup
  let inAppSaved = 0;
  let noticeCreated = false;
  let noticeId: string | null = null;

  if (input.deliverInApp) {
    for (let i = 0; i < inAppUserIds.length; i += IN_APP_INSERT_CHUNK_SIZE) {
      const slice = inAppUserIds.slice(i, i + IN_APP_INSERT_CHUNK_SIZE);
      const rows = slice.map((userId) => {
        const userLang = profileLangMap.get(userId) ?? "en";
        const localizedCopy = resolveCopyForLang(userLang, title, body, input.localized);
        return {
          user_id: userId,
          category: dispatchCategory,
          title: localizedCopy.title,
          body: localizedCopy.body,
          url: finalUrl,
          data: {
            broadcast_id: broadcastId,
            broadcast_category: input.category,
          },
          dedupe_key: `${userId}:admin-broadcast:${broadcastId}`,
          is_read: false,
        };
      });

      const { error: insertError } = await supabaseAdmin.from("notification_history").insert(rows);
      if (insertError) {
        console.error(
          `[adminBroadcast] notification_history batch insert failed: ${insertError.message}`,
        );
      } else {
        inAppSaved += rows.length;
      }
    }

    if (input.publishPopupNotice !== false) {
      const serializedMessage = serializeNoticeContent({
        body,
        actionUrl: rawActionUrl ? finalUrl : "",
        actionLabel: finalActionLabel,
      });

      const { data: noticeRow, error: noticeError } = await supabaseAdmin
        .from("system_notices")
        .insert({
          title,
          message: serializedMessage,
          severity: mapCategoryToNoticeSeverity(input.category),
          enabled: true,
          starts_at: null,
          ends_at: null,
          created_by: adminUserId,
          updated_by: adminUserId,
        })
        .select("id")
        .single();

      if (noticeError) {
        console.error(`[adminBroadcast] system_notices insert failed: ${noticeError.message}`);
      } else if (noticeRow?.id) {
        noticeCreated = true;
        noticeId = noticeRow.id as string;
      }
    }
  }

  // 3. Persist real sent record in existing `admin_audit_logs` table (zero SQL migration needed)
  const multilingual = Boolean(
    input.localized &&
    [input.localized.en, input.localized.hi, input.localized.mr].filter(Boolean).length >= 2,
  );

  const { error: auditError } = await supabaseAdmin.from("admin_audit_log").insert({
    admin_id: adminUserId,
    action: "admin_broadcast_sent",
    detail: {
      broadcast_id: broadcastId,
      title,
      body,
      category: input.category,
      audience: input.audience,
      language: input.language,
      action_url: finalUrl,
      deliver_push: input.deliverPush,
      deliver_in_app: input.deliverInApp,
      multilingual,
      sent,
      failed,
      disabled_tokens: disabledTokens,
      skipped_by_preferences: skippedByPreferences,
      in_app_saved: inAppSaved,
      total_targets: totalTargets,
      notice_id: noticeId,
      push_error: pushError,
    },
  });
  if (auditError) {
    console.error(`[adminBroadcast] audit log insert failed: ${auditError.message}`);
  }

  return {
    broadcastId,
    sent,
    failed,
    disabledTokens,
    skippedByPreferences,
    inAppSaved,
    noticeCreated,
    noticeId,
    totalTargets,
    pushError,
  };
}

export async function getAdminBroadcastHistoryHandler(
  adminUserId: string,
): Promise<AdminBroadcastHistoryItem[]> {
  await assertBroadcastAdmin(adminUserId);

  const { data, error } = await supabaseAdmin
    .from("admin_audit_log")
    .select("id,created_at,detail")
    .eq("action", "admin_broadcast_sent")
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(`Could not load broadcast history: ${error.message}`);
  }

  const items: AdminBroadcastHistoryItem[] = [];
  for (const row of data ?? []) {
    const detail = (row.detail ?? {}) as Record<string, unknown>;
    const title = typeof detail["title"] === "string" ? detail["title"] : "Broadcast";
    const body = typeof detail["body"] === "string" ? detail["body"] : "";
    const category =
      detail["category"] === "app_update" ||
      detail["category"] === "important_notice" ||
      detail["category"] === "market_alert" ||
      detail["category"] === "general"
        ? detail["category"]
        : "general";
    const audience =
      detail["audience"] === "all" ||
      detail["audience"] === "android_fcm" ||
      detail["audience"] === "web_pwa"
        ? detail["audience"]
        : "all";
    const language =
      detail["language"] === "all" ||
      detail["language"] === "en" ||
      detail["language"] === "hi" ||
      detail["language"] === "mr"
        ? detail["language"]
        : "all";

    items.push({
      id: row.id as string,
      createdAt: row.created_at as string,
      title,
      body,
      category,
      audience,
      language,
      actionUrl: typeof detail["action_url"] === "string" ? detail["action_url"] : "/home",
      deliverPush: Boolean(detail["deliver_push"]),
      deliverInApp: Boolean(detail["deliver_in_app"]),
      multilingual: Boolean(detail["multilingual"]),
      sent: typeof detail["sent"] === "number" ? detail["sent"] : 0,
      failed: typeof detail["failed"] === "number" ? detail["failed"] : 0,
      inAppSaved: typeof detail["in_app_saved"] === "number" ? detail["in_app_saved"] : 0,
      totalTargets: typeof detail["total_targets"] === "number" ? detail["total_targets"] : 0,
      noticeId: typeof detail["notice_id"] === "string" ? detail["notice_id"] : null,
      pushError: typeof detail["push_error"] === "string" ? detail["push_error"] : null,
    });
  }

  return items;
}

const TONE_GUIDANCE: Record<BroadcastTone, string> = {
  friendly: "Warm, reassuring, plainspoken, and farmer-friendly while staying professional.",
  official: "Clear, authoritative, trustworthy official product announcement.",
  short:
    "Ultra-concise 1-sentence notification optimized for instant scan in an Android push tray.",
  urgent: "Direct, action-oriented, clear priority without panic or spammy ALL CAPS.",
};

const CATEGORY_LABEL: Record<BroadcastCategory, string> = {
  app_update: "App Update",
  important_notice: "Important Notice",
  market_alert: "Market Alert",
  general: "General Announcement",
};

function cleanPolishedTitle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[.!?।]+$/g, "")
    .trim()
    .slice(0, 68);
}

function cleanPolishedBody(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
}

export async function polishAdminBroadcastWithAiHandler(
  adminUserId: string,
  input: PolishBroadcastInput,
): Promise<PolishBroadcastResult> {
  await assertBroadcastAdmin(adminUserId);

  const groqApiKey = readServerGroqKey();
  if (!groqApiKey) {
    throw new Error("AI Polish is unavailable: GROQ_API_KEY is not configured on the server.");
  }

  const isAllLangs = input.language === "all";
  const targetLangName =
    input.language === "hi"
      ? "natural everyday Hindi (Devanagari script)"
      : input.language === "mr"
        ? "natural everyday Marathi (Devanagari script)"
        : "clear everyday Indian English";

  const schemaInstructions = isAllLangs
    ? 'Return ONLY a valid JSON object with exact keys "en", "hi", and "mr". Each key must map to { "title": string, "body": string } in natural English ("en"), natural Devanagari Hindi ("hi"), and natural Devanagari Marathi ("mr").'
    : `Return ONLY a valid JSON object with exact keys "title" and "body", written in ${targetLangName}.`;

  const systemPrompt = [
    "You are a senior communications editor for MarketMitra, an Indian agricultural app for farmers.",
    "Rewrite the admin's rough draft (which may contain typos, shorthand, Hinglish, or Marathi) into a crisp, trustworthy mobile push notification.",
    `Category: ${CATEGORY_LABEL[input.category]}.`,
    `Tone: ${TONE_GUIDANCE[input.tone]}`,
    "STRICT RULES:",
    "1. Preserve EVERY factual detail from the draft (version numbers, dates, crop/mandi names, links, feature names like Mitra AI or MarketMitra).",
    "2. NEVER invent discounts, deadlines, fake version numbers, statistics, or unmentioned features.",
    "3. Keep Title punchy (3 to 7 words, max 56 characters) with no trailing period.",
    "4. Keep Body crisp for an Android push notification tray (1 to 2 short sentences, max 180 characters).",
    "5. Zero excessive emojis (prefer zero emojis), zero spammy ALL CAPS, zero markdown or quotes.",
    schemaInstructions,
  ].join("\n");

  const userPrompt = [
    `Rough title: ${input.title?.trim() || "(none)"}`,
    `Rough message: ${input.body.trim()}`,
    isAllLangs
      ? "Polish and translate faithfully into EN, HI, and MR JSON."
      : "Polish cleanly into JSON.",
  ].join("\n");

  let lastErrorMessage = "AI polish service is temporarily unavailable.";

  for (const model of GROQ_POLISH_MODELS) {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqApiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          model,
          temperature: 0.25,
          max_tokens: isAllLangs ? 900 : 420,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          lastErrorMessage = "AI rate limit reached. Wait a few seconds and try again.";
          continue;
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error("AI provider authentication failed on server.");
        }
        lastErrorMessage = `AI polish returned HTTP ${response.status}. Try again shortly.`;
        continue;
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content?.trim() ?? "";
      const cleaned = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const jsonMatch = /\{[\s\S]*\}/.exec(cleaned);
      if (!jsonMatch) {
        lastErrorMessage = "AI returned an unexpected response format.";
        continue;
      }

      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;

      if (isAllLangs) {
        const readPair = (key: "en" | "hi" | "mr"): LocalizedCopyItem | null => {
          const entry = parsed[key];
          if (!entry || typeof entry !== "object") return null;
          const obj = entry as Record<string, unknown>;
          const t = cleanPolishedTitle(obj["title"]);
          const b = cleanPolishedBody(obj["body"]);
          return t && b ? { title: t, body: b } : null;
        };

        const en = readPair("en");
        const hi = readPair("hi");
        const mr = readPair("mr");
        if (!en || !hi || !mr) {
          lastErrorMessage = "AI returned an incomplete multilingual response.";
          continue;
        }

        return {
          title: en.title,
          body: en.body,
          variants: { en, hi, mr },
          language: "all",
          model,
        };
      }

      const title = cleanPolishedTitle(parsed["title"]);
      const body = cleanPolishedBody(parsed["body"]);
      if (!title || !body) {
        lastErrorMessage = "AI returned an incomplete title or body.";
        continue;
      }

      const variants: PolishBroadcastResult["variants"] = {};
      if (input.language === "en" || input.language === "hi" || input.language === "mr") {
        variants[input.language] = { title, body };
      }

      return {
        title,
        body,
        variants,
        language: input.language,
        model,
      };
    } catch (err) {
      if (err instanceof Error && /authentication failed/i.test(err.message)) {
        throw err;
      }
      lastErrorMessage =
        err instanceof Error && err.name === "TimeoutError"
          ? "AI polish timed out. Please try again."
          : lastErrorMessage;
    }
  }

  throw new Error(lastErrorMessage);
}
