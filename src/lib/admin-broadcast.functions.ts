import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type {
  AdminBroadcastHistoryItem,
  BroadcastAudienceSummary,
  PolishBroadcastResult,
  SendBroadcastResult,
} from "./admin-broadcast.server";

export type {
  AdminBroadcastHistoryItem,
  BroadcastAudience,
  BroadcastAudienceSummary,
  BroadcastCategory,
  BroadcastLanguageFilter,
  BroadcastPolishLanguage,
  BroadcastTone,
  LocalizedCopyBundle,
  LocalizedCopyItem,
  PolishBroadcastResult,
  SendBroadcastResult,
} from "./admin-broadcast.server";

const broadcastCategorySchema = z.enum([
  "app_update",
  "important_notice",
  "market_alert",
  "general",
]);
const broadcastAudienceSchema = z.enum(["all", "android_fcm", "web_pwa"]);
const broadcastLanguageFilterSchema = z.enum(["all", "en", "hi", "mr"]);
const broadcastToneSchema = z.enum(["friendly", "official", "short", "urgent"]);
const broadcastPolishLanguageSchema = z.enum(["en", "hi", "mr", "all"]);

const localizedItemSchema = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(500),
});

export const getAdminBroadcastAudienceSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      audience: broadcastAudienceSchema.default("all"),
      language: broadcastLanguageFilterSchema.default("all"),
    }),
  )
  .handler(async ({ data, context }): Promise<BroadcastAudienceSummary> => {
    const { getBroadcastAudienceSummaryHandler } = await import("./admin-broadcast.server");
    return getBroadcastAudienceSummaryHandler(context.userId, data);
  });

export const sendAdminBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z
      .object({
        title: z.string().trim().min(1, "Enter a notification title.").max(100),
        body: z.string().trim().min(1, "Enter a notification message.").max(500),
        localized: z
          .object({
            en: localizedItemSchema.optional(),
            hi: localizedItemSchema.optional(),
            mr: localizedItemSchema.optional(),
          })
          .optional(),
        category: broadcastCategorySchema.default("general"),
        audience: broadcastAudienceSchema.default("all"),
        language: broadcastLanguageFilterSchema.default("all"),
        actionUrl: z.string().trim().max(240).optional(),
        actionLabel: z.string().trim().max(24).optional(),
        deliverPush: z.boolean().default(true),
        deliverInApp: z.boolean().default(true),
        publishPopupNotice: z.boolean().optional(),
      })
      .refine((v) => v.deliverPush || v.deliverInApp, {
        message: "Enable at least one delivery channel.",
      }),
  )
  .handler(async ({ data, context }): Promise<SendBroadcastResult> => {
    const { sendAdminBroadcastHandler } = await import("./admin-broadcast.server");
    const localized = data.localized
      ? {
          ...(data.localized.en ? { en: data.localized.en } : {}),
          ...(data.localized.hi ? { hi: data.localized.hi } : {}),
          ...(data.localized.mr ? { mr: data.localized.mr } : {}),
        }
      : undefined;
    return sendAdminBroadcastHandler(context.userId, {
      title: data.title,
      body: data.body,
      ...(localized && Object.keys(localized).length > 0 ? { localized } : {}),
      category: data.category,
      audience: data.audience,
      language: data.language,
      ...(data.actionUrl !== undefined ? { actionUrl: data.actionUrl } : {}),
      ...(data.actionLabel !== undefined ? { actionLabel: data.actionLabel } : {}),
      deliverPush: data.deliverPush,
      deliverInApp: data.deliverInApp,
      ...(data.publishPopupNotice !== undefined
        ? { publishPopupNotice: data.publishPopupNotice }
        : {}),
    });
  });

export const getAdminBroadcastHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({}).optional())
  .handler(async ({ context }): Promise<AdminBroadcastHistoryItem[]> => {
    const { getAdminBroadcastHistoryHandler } = await import("./admin-broadcast.server");
    return getAdminBroadcastHistoryHandler(context.userId);
  });

export const polishAdminBroadcastWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      title: z.string().trim().max(120).optional(),
      body: z.string().trim().min(3, "Write a short rough message first.").max(700),
      category: broadcastCategorySchema.default("general"),
      tone: broadcastToneSchema.default("friendly"),
      language: broadcastPolishLanguageSchema.default("en"),
    }),
  )
  .handler(async ({ data, context }): Promise<PolishBroadcastResult> => {
    const { polishAdminBroadcastWithAiHandler } = await import("./admin-broadcast.server");
    return polishAdminBroadcastWithAiHandler(context.userId, {
      ...(data.title !== undefined ? { title: data.title } : {}),
      body: data.body,
      category: data.category,
      tone: data.tone,
      language: data.language,
    });
  });
