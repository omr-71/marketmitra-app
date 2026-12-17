import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { schemes } from "@/lib/schemes";
import {
  parseFeedbackAdminPayload,
  serializeFeedbackAdminPayload,
} from "@/lib/admin-content-payloads";
import {
  ADMIN_FEEDBACK_CATEGORIES,
  adminFeedbackListInputSchema,
  assertFeedbackAdmin,
  buildUserFeedbackInsert,
  submitUserFeedbackInputSchema,
  updateAdminFeedbackNotesInputSchema,
  updateAdminFeedbackStatusInputSchema,
  updateFeedbackNotes,
  updateFeedbackStatus,
} from "@/lib/feedback-centre.server";
import type { FeedbackMutationStore } from "@/lib/feedback-centre.server";

export type AdminSeries = { day: string; count: number }[];
export type AdminCount = { key: string; count: number }[];

export type AdminOperations = {
  generatedAt: string;
  mitraAi: {
    conversations: number;
    messages: number;
    userMessages: number;
    uniqueUsers: number;
    errors: number;
    averageMessagesPerConversation: number | null;
    categories: { key: string; count: number }[];
  };
  diagnose: {
    total: number;
    recent: { id: string; createdAt: string; status: string | null }[];
  };
  mitraLink: {
    listings: number;
    requests: number;
    matches: number;
  };
};

export type AdminScheme = {
  id: string;
  name: string;
  description: string;
  benefit: string;
  eligibility: string[];
  applicationUrl: string | null;
  source: string | null;
  lastUpdated: string | null;
  status: "active";
  level: "Central" | "State";
  category: string;
};

export type AdminFeedback = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  userFullName: string;
  userLocation: string | null;
  feedbackType: "share_feedback" | "report_problem";
  category: string;
  customCategory: string | null;
  subject: string;
  message: string;
  pageContext: string | null;
  status: "new" | "in_review" | "resolved" | "rejected";
  adminNotes: string | null;
  internalNotes: string | null;
  replyText: string | null;
  repliedAt: string | null;
  replySeenAt: string | null;
  replyNotifiedAt: string | null;
  createdAt: string;
};

export type AdminFeedbackPage = {
  items: AdminFeedback[];
  total: number;
  page: number;
  pageSize: number;
};

export type UserFeedbackItem = {
  id: string;
  feedbackType: "share_feedback" | "report_problem";
  category: string;
  customCategory: string | null;
  subject: string;
  message: string;
  status: "new" | "in_review" | "resolved" | "rejected";
  createdAt: string;
  replyText: string | null;
  repliedAt: string | null;
  replySeenAt: string | null;
};

export type PolishedFeedbackReply = {
  reply: string;
  source: "groq" | "formatter";
  usedFallback: boolean;
  fallbackReason?: string;
};

export { ADMIN_FEEDBACK_CATEGORIES };

export type ServiceHealth = {
  name: string;
  ok: boolean;
  status: number | null;
  latencyMs: number | null;
  detail: string;
};

export type AdminOverview = {
  generatedAt: string;
  tracking: {
    since: string;
    totalEvents: number;
    sessions: number;
    sessions24h: number;
    pageViews: number;
    eventsByType: AdminCount;
    topPages: AdminCount;
    topCrops: AdminCount;
    devices: AdminCount;
    languages: AdminCount;
    daily: AdminSeries;
    recent: {
      event: string;
      page: string | null;
      label: string | null;
      at: string;
    }[];
    features: {
      marketSearches: number;
      weatherLookups: number;
      diagnoseStarted: number;
      diagnoseCompleted: number;
      diagnoseFailed: number;
      mitraConversations: number;
      mitraMessages: number;
      mitraErrors: number;
      schemeViews: number;
    };
  };
  users: {
    registered: number;
    activeToday: number;
    activeWeek: number;
    newToday: number;
    newWeek: number;
    conversations: number;
    conversationsToday: number;
    messages: number;
    messagesToday: number;
    diagnoses: number;
    diagnosesToday: number;
  };
};

export type AdminMarketData = {
  source: string;
  ok: boolean;
  statusCode: number | null;
  records: number | null;
  latestArrivalDate: string | null;
  sourceUpdatedAt: string | null;
  detail: string;
};

export type AdminHealth = {
  generatedAt: string;
  services: ServiceHealth[];
  marketData: AdminMarketData;
};

export type AdminUserChatTopic = {
  topic: string;
  count: number;
};

export type AdminUserFeatureUsageItem = {
  key: "markets" | "weather" | "diagnose" | "mitra_ai" | "schemes" | "mitra_link";
  label: string;
  count: number;
  detail: string;
  lastUsedAt: string | null;
};

export type AdminUserFrequentQuestion = {
  question: string;
  topic: string;
  count: number;
  lastAskedAt: string;
};

export type AdminUser = {
  user_id: string;
  email: string | null;
  full_name: string;
  district: string | null;
  state: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  role: string;
  profile_complete: boolean;
  conversation_count: number;
  diagnosis_count: number;
  language?: string | null;
  last_active_at?: string | null;
  is_active_now?: boolean;
  message_count?: number;
  link_activity_count?: number;
  top_feature?: string | null;
  top_chat_topics?: AdminUserChatTopic[];
};

export type AdminUserPage = {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  activeNowCount?: number;
};

export type AdminRegistrationDay = { day: string; count: number };

export const getAdminRegistrationTrend = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ days: z.number().int().min(7).max(365).default(30) }).parse(input),
  )
  .handler(
    async ({ data, context }): Promise<{ trend: AdminRegistrationDay[]; source: "auth.users" }> => {
      await assertAdmin(context.supabase as never, context.userId);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const adminDb = supabaseAdmin as unknown as { from: (table: string) => any };
      const users: { created_at: string }[] = [];
      let page = 1;

      while (page <= 100) {
        const result = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
        if (result.error)
          throw new Error(`Could not load registration history: ${result.error.message}`);
        users.push(...result.data.users.map((user) => ({ created_at: user.created_at })));
        const received = result.data.users.length;
        const lastPage = result.data.lastPage ?? (received === 1000 ? page + 1 : page);
        if (page >= lastPage || received === 0) break;
        page += 1;
      }

      const cutoff = new Date();
      cutoff.setUTCHours(0, 0, 0, 0);
      cutoff.setUTCDate(cutoff.getUTCDate() - (data.days - 1));
      const counts = new Map<string, number>();
      for (const user of users) {
        const created = new Date(user.created_at);
        if (created < cutoff) continue;
        const day = created.toISOString().slice(0, 10);
        counts.set(day, (counts.get(day) ?? 0) + 1);
      }

      const trend: AdminRegistrationDay[] = [];
      for (let offset = 0; offset < data.days; offset += 1) {
        const dayDate = new Date(cutoff);
        dayDate.setUTCDate(dayDate.getUTCDate() + offset);
        const day = dayDate.toISOString().slice(0, 10);
        trend.push({ day, count: counts.get(day) ?? 0 });
      }
      return { trend, source: "auth.users" };
    },
  );

export type AdminUserDetail = {
  profile: {
    userId: string;
    email: string | null;
    fullName: string;
    district: string | null;
    state: string | null;
    village: string | null;
    language: string | null;
    savedCrops: string[];
    role: string;
    createdAt: string;
    lastSignInAt: string | null;
    updatedAt: string | null;
  };
  presence: {
    isActiveNow: boolean;
    lastActiveAt: string | null;
    lastActiveSource: string | null;
    lastSignInAt: string | null;
    registeredAt: string;
  };
  featureUsage: AdminUserFeatureUsageItem[];
  chatInsights: {
    totalConversations: number;
    totalUserMessages: number;
    lastChatAt: string | null;
    topTopics: AdminUserChatTopic[];
    frequentQuestions: AdminUserFrequentQuestion[];
    recentConversations: {
      id: string;
      title: string | null;
      lang: string;
      updatedAt: string;
    }[];
  };
  conversations: { id: string; createdAt: string; updatedAt: string }[];
  diagnoses: {
    id: string;
    crop: string | null;
    condition: string | null;
    provider: string | null;
    usable: boolean;
    createdAt: string;
  }[];
  errors: {
    id: string;
    service: string;
    severity: string;
    errorType: string;
    message: string;
    resolvedAt: string | null;
    createdAt: string;
  }[];
};

export type AdminNotice = {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "error" | "maintenance";
  enabled: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

async function assertAdmin(
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  },
  userId: string,
) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });

  if (error || data !== true) {
    throw new Error("Forbidden");
  }
}

function bucket(rows: { key: string | null }[], limit = 8): AdminCount {
  const map = new Map<string, number>();

  for (const row of rows) {
    const key = row.key?.trim();

    if (!key) continue;

    map.set(key, (map.get(key) ?? 0) + 1);
  }

  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

async function probe(
  name: string,
  url: string,
  detailOk: string,
  headers?: HeadersInit,
): Promise<ServiceHealth> {
  const started = Date.now();

  try {
    const res = await fetch(url, {
      ...(headers ? { headers } : {}),
      signal: AbortSignal.timeout(8000),
    });

    return {
      name,
      ok: res.ok,
      status: res.status,
      latencyMs: Date.now() - started,
      detail: res.ok ? detailOk : `Upstream responded ${res.status}`,
    };
  } catch {
    return {
      name,
      ok: false,
      status: null,
      latencyMs: Date.now() - started,
      detail: "Request failed or timed out",
    };
  }
}

async function checkMarketData(): Promise<{ service: ServiceHealth; data: AdminMarketData }> {
  const { probeAgmarknet } = await import("./market-providers.server");
  const result = await probeAgmarknet();
  return {
    service: {
      name: "AGMARKNET market data",
      ok: result.ok,
      status: result.statusCode,
      latencyMs: result.latencyMs,
      detail: result.ok ? "Government market data reachable" : result.detail,
    },
    data: {
      source: "AGMARKNET · data.gov.in",
      ok: result.ok,
      statusCode: result.statusCode,
      records: result.records,
      latestArrivalDate: result.latestArrivalDate,
      sourceUpdatedAt: result.sourceUpdatedAt,
      detail: result.detail,
    },
  };
}

/**
 * Check whether the signed-in user is an administrator.
 */
export const amIAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });

    return {
      admin: data === true,
    };
  });

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminOverview> => {
    await assertAdmin(context.supabase as never, context.userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);

    const [{ data: events, error: eventsError }, { data: userMetrics, error: usersError }] =
      await Promise.all([
        supabaseAdmin
          .from("analytics_events")
          .select("event,page,label,device,lang,session_id,created_at")
          .gte("created_at", since.toISOString())
          .order("created_at", {
            ascending: false,
          })
          .limit(20000),

        (
          context.supabase.rpc as unknown as (name: string) => Promise<{
            data: Array<Record<string, number>> | null;
            error: { message: string } | null;
          }>
        )("admin_user_metrics"),
      ]);

    if (eventsError) {
      throw new Error(`Failed to load analytics events: ${eventsError.message}`);
    }
    if (usersError) {
      throw new Error(`Failed to load registered user metrics: ${usersError.message}`);
    }
    const metrics = userMetrics?.[0];
    if (!metrics) {
      throw new Error("Failed to load registered user metrics: no result returned.");
    }

    const rows = events ?? [];

    const dayMap = new Map<string, number>();

    for (const r of rows) {
      const day = (r.created_at ?? "").slice(0, 10);

      if (day) {
        dayMap.set(day, (dayMap.get(day) ?? 0) + 1);
      }
    }

    const daily = [...dayMap.entries()]
      .map(([day, count]) => ({
        day,
        count,
      }))
      .sort((a, b) => a.day.localeCompare(b.day));

    const cutoff = Date.now() - 24 * 3600 * 1000;

    const countOf = (event: string) => rows.filter((r) => r.event === event).length;

    /*
     * Upstream health probes intentionally live in getAdminHealth() so this
     * dashboard query paints instantly instead of waiting on third parties.
     */

    /*
     * ---------------------------------------------------------
     * FINAL ADMIN OVERVIEW
     * ---------------------------------------------------------
     */

    return {
      generatedAt: new Date().toISOString(),

      tracking: {
        since: since.toISOString(),

        totalEvents: rows.length,

        sessions: new Set(rows.map((r) => r.session_id).filter(Boolean)).size,

        sessions24h: new Set(
          rows
            .filter((r) => new Date(r.created_at ?? 0).getTime() >= cutoff)
            .map((r) => r.session_id)
            .filter(Boolean),
        ).size,

        pageViews: countOf("page_view"),

        eventsByType: bucket(
          rows.map((r) => ({
            key: r.event,
          })),
          14,
        ),

        topPages: bucket(
          rows
            .filter((r) => r.event === "page_view")
            .map((r) => ({
              key: r.page,
            })),
        ),

        topCrops: bucket(
          rows
            .filter((r) => r.event === "crop_selected")
            .map((r) => ({
              key: r.label,
            })),
        ),

        devices: bucket(
          rows.map((r) => ({
            key: r.device,
          })),
          6,
        ),

        languages: bucket(
          rows.map((r) => ({
            key: r.lang,
          })),
          6,
        ),

        daily,

        recent: rows.slice(0, 25).map((r) => ({
          event: r.event,
          page: r.page ?? null,
          label: r.label ?? null,
          at: r.created_at,
        })),

        features: {
          marketSearches: countOf("market_search"),

          weatherLookups: countOf("weather_lookup"),

          diagnoseStarted: countOf("diagnose_started"),

          diagnoseCompleted: countOf("diagnose_completed"),

          diagnoseFailed: countOf("diagnose_failed"),

          mitraConversations: countOf("mitra_ai_opened"),

          mitraMessages: countOf("mitra_ai_message"),

          mitraErrors: countOf("mitra_ai_error"),

          schemeViews: countOf("scheme_viewed"),
        },
      },

      users: {
        registered: metrics["registered"] ?? 0,
        activeToday: metrics["active_today"] ?? 0,
        activeWeek: metrics["active_week"] ?? 0,
        newToday: metrics["new_today"] ?? 0,
        newWeek: metrics["new_week"] ?? 0,
        conversations: metrics["conversations_total"] ?? 0,
        conversationsToday: metrics["conversations_today"] ?? 0,
        messages: metrics["messages_total"] ?? 0,
        messagesToday: metrics["messages_today"] ?? 0,
        diagnoses: metrics["diagnoses_total"] ?? 0,
        diagnosesToday: metrics["diagnoses_today"] ?? 0,
      },
    };
  });

export const getAdminOperations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminOperations> => {
    await assertAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [
      { data: conversations, count: conversationCountResult, error: conversationsError },
      { data: messages, count: messageCountResult, error: messagesError },
      { data: diagnoses, count: diagnosesCount, error: diagnosesError },
      { count: listingsCount, error: listingsError },
      { count: requestsCount, error: requestsError },
      { count: matchesCount, error: matchesError },
    ] = await Promise.all([
      supabaseAdmin.from("chat_conversations").select("id,user_id,created_at", { count: "exact" }),
      supabaseAdmin
        .from("chat_messages")
        .select("conversation_id,role,content,metadata,created_at", { count: "exact" }),
      supabaseAdmin
        .from("crop_diagnoses")
        .select("id,usable,provider,created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .limit(25),
      supabaseAdmin.from("link_listings").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("link_requests").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("link_matches").select("id", { count: "exact", head: true }),
    ]);

    const firstError = [
      conversationsError,
      messagesError,
      diagnosesError,
      listingsError,
      requestsError,
      matchesError,
    ].find(Boolean);
    if (firstError) {
      throw new Error(`Could not load operational records: ${firstError.message}`);
    }

    const chatMessages = messages ?? [];
    const userMessages = chatMessages.filter((message) => message.role === "user");
    const conversationCount = conversationCountResult ?? conversations?.length ?? 0;
    const messageCount = messageCountResult ?? chatMessages.length;
    const categoryCounts = new Map<string, number>();

    for (const message of userMessages) {
      const category = classifyMitraQuestion(message.content ?? "");
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    }

    const categories = [...categoryCounts.entries()]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count);
    const uniqueConversationCount = new Set(
      chatMessages.map((message) => message.conversation_id).filter(Boolean),
    ).size;

    return {
      generatedAt: new Date().toISOString(),
      mitraAi: {
        conversations: conversationCount,
        messages: messageCount,
        userMessages: userMessages.length,
        uniqueUsers: new Set(
          (conversations ?? []).map((conversation) => conversation.user_id).filter(Boolean),
        ).size,
        errors: chatMessages.filter((message) => {
          const metadata = message.metadata as { status?: string; error?: boolean } | null;
          return metadata?.status === "error" || metadata?.error === true;
        }).length,
        averageMessagesPerConversation:
          uniqueConversationCount > 0
            ? Number((messageCount / uniqueConversationCount).toFixed(2))
            : null,
        categories,
      },
      diagnose: {
        total: diagnosesCount ?? 0,
        recent: (diagnoses ?? []).map((diagnosis) => ({
          id: diagnosis.id,
          createdAt: diagnosis.created_at,
          status:
            diagnosis.usable === true
              ? "usable"
              : diagnosis.usable === false
                ? "unusable"
                : "unknown",
        })),
      },
      mitraLink: {
        listings: listingsCount ?? 0,
        requests: requestsCount ?? 0,
        matches: matchesCount ?? 0,
      },
    };
  });

function classifyMitraQuestion(content: string): string {
  const text = content.toLowerCase();
  if (/disease|diseased|fungus|blight|leaf spot|yellow|spots?|pest|insect|रोग|कीड|करपा|पिवळ|बीमारी|फफूंद|कीट/i.test(text))
    return "Crop disease";
  if (/fertiliz|urea|npk|manure|nutrient|खत|युरिया|खाद|उर्वरक/i.test(text)) return "Fertilizer";
  if (/irrigat|water|drip|rainfall|पाणी|सिंचन|ठिबक|सिंचाई|पानी/i.test(text)) return "Irrigation";
  if (/weather|temperature|humidity|forecast|rain|हवामान|पाऊस|तापमान|मौसम|बारिश/i.test(text))
    return "Weather";
  if (/market|price|mandi|sell|rate|apmc|बाजार|भाव|मंडी|दर|विक्री/i.test(text))
    return "Market prices";
  if (/scheme|subsidy|government|grant|pm-kisan|योजना|अनुदान|सब्सिडी|सरकारी/i.test(text))
    return "Government schemes";
  return "General farming";
}

const ACTIVE_NOW_WINDOW_MS = 15 * 60 * 1000;

function pickLatestTimestamp(
  candidates: Array<{ at: string | null | undefined; source: string }>,
): { at: string | null; source: string | null } {
  let latestMs = -1;
  let latestAt: string | null = null;
  let latestSource: string | null = null;
  for (const candidate of candidates) {
    if (!candidate.at) continue;
    const ms = Date.parse(candidate.at);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latestAt = candidate.at;
      latestSource = candidate.source;
    }
  }
  return { at: latestAt, source: latestSource };
}

function isWithinActiveWindow(isoTimestamp: string | null | undefined, nowMs = Date.now()): boolean {
  if (!isoTimestamp) return false;
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms <= ACTIVE_NOW_WINDOW_MS && ms <= nowMs + 60_000;
}

function cleanChatQuestion(raw: string): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (collapsed.length <= 140) return collapsed;
  return `${collapsed.slice(0, 137)}…`;
}

export const getAdminSchemes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ source: string; schemes: AdminScheme[] }> => {
    await assertAdmin(context.supabase as never, context.userId);

    return {
      source: "Verified static catalogue used by the farmer-facing Government Schemes page",
      schemes: schemes.map((scheme) => ({
        id: scheme.id,
        name: scheme.name,
        description: scheme.overview ?? scheme.benefit,
        benefit: scheme.benefit,
        eligibility: scheme.criteria,
        applicationUrl: scheme.url ?? scheme.sourceUrl ?? null,
        source: scheme.sourceName ?? scheme.dept,
        lastUpdated: scheme.lastVerified ?? null,
        status: "active",
        level: scheme.level,
        category: scheme.category,
      })),
    };
  });

const adminFeedbackListWithReplySchema = adminFeedbackListInputSchema.extend({
  replyStatus: z.enum(["all", "needs_reply", "replied"]).default("all"),
});

function mapAdminFeedbackRow(item: {
  id: string;
  user_id: string | null;
  user_email: string | null;
  user_full_name: string;
  user_location: string | null;
  feedback_type: string;
  category: string;
  custom_category: string | null;
  subject: string;
  message: string;
  page_context: string | null;
  status: string;
  admin_notes: string | null;
  created_at: string;
}): AdminFeedback {
  const parsed = parseFeedbackAdminPayload(item.admin_notes);
  return {
    id: item.id,
    userId: item.user_id,
    userEmail: item.user_email,
    userFullName: item.user_full_name,
    userLocation: item.user_location,
    feedbackType: item.feedback_type as AdminFeedback["feedbackType"],
    category: item.category,
    customCategory: item.custom_category,
    subject: item.subject,
    message: item.message,
    pageContext: item.page_context,
    status: item.status as AdminFeedback["status"],
    adminNotes: parsed.internalNotes,
    internalNotes: parsed.internalNotes,
    replyText: parsed.replyText,
    repliedAt: parsed.repliedAt,
    replySeenAt: parsed.seenAt,
    replyNotifiedAt: parsed.notifiedAt,
    createdAt: item.created_at,
  };
}

export const getAdminFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => adminFeedbackListWithReplySchema.parse(input))
  .handler(async ({ context, data }): Promise<AdminFeedbackPage> => {
    await assertFeedbackAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.replyStatus === "all") {
      const feedbackArgs = {
        _search: data.search,
        ...(data.feedbackType ? { _feedback_type: data.feedbackType } : {}),
        ...(data.category ? { _category: data.category } : {}),
        ...(data.status ? { _status: data.status } : {}),
        _page: data.page,
        _page_size: data.pageSize,
      };
      const { data: rows, error } = await supabaseAdmin.rpc("admin_list_user_feedback", {
        ...feedbackArgs,
      });

      if (error) throw new Error(`Could not load feedback: ${error.message}`);
      return {
        items: (rows ?? []).map((item) => mapAdminFeedbackRow(item)),
        total: rows?.[0]?.total_count ?? 0,
        page: data.page,
        pageSize: data.pageSize,
      };
    }

    // Filter accurately by reply status across up to 250 matching rows.
    const collected: AdminFeedback[] = [];
    let rpcPage = 1;
    let rpcTotal = 0;
    while (rpcPage <= 5) {
      const { data: rows, error } = await supabaseAdmin.rpc("admin_list_user_feedback", {
        _search: data.search,
        ...(data.feedbackType ? { _feedback_type: data.feedbackType } : {}),
        ...(data.category ? { _category: data.category } : {}),
        ...(data.status ? { _status: data.status } : {}),
        _page: rpcPage,
        _page_size: 50,
      });
      if (error) throw new Error(`Could not load feedback: ${error.message}`);
      if (!rows || rows.length === 0) break;
      if (rpcPage === 1) rpcTotal = rows[0]?.total_count ?? 0;
      collected.push(...rows.map((item) => mapAdminFeedbackRow(item)));
      if (collected.length >= rpcTotal || rows.length < 50) break;
      rpcPage += 1;
    }

    const filtered = collected.filter((item) =>
      data.replyStatus === "replied" ? Boolean(item.replyText) : !item.replyText,
    );
    const start = (data.page - 1) * data.pageSize;
    return {
      items: filtered.slice(start, start + data.pageSize),
      total: filtered.length,
      page: data.page,
      pageSize: data.pageSize,
    };
  });

function createFeedbackMutationStore(
  supabaseAdmin: typeof import("@/integrations/supabase/client.server").supabaseAdmin,
): FeedbackMutationStore {
  return {
    applyMutation: async (mutation) => {
      const { error } = await supabaseAdmin.rpc("admin_update_user_feedback", {
        _feedback_id: mutation.feedbackId,
        _admin_id: mutation.adminId,
        _operation: mutation.operation,
        _status: mutation.operation === "status" ? mutation.status : null,
        _admin_notes: mutation.operation === "notes" ? mutation.notes : null,
      });
      return { error: error?.message ?? null };
    },
  };
}

export const updateAdminFeedbackStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => updateAdminFeedbackStatusInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return updateFeedbackStatus(data, {
      supabase: context.supabase as never,
      supabaseAdmin: createFeedbackMutationStore(supabaseAdmin),
      userId: context.userId,
    });
  });

export const updateAdminFeedbackNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => updateAdminFeedbackNotesInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertFeedbackAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existingRow, error: loadError } = await supabaseAdmin
      .from("user_feedback")
      .select("admin_notes")
      .eq("id", data.id)
      .maybeSingle();

    if (loadError) {
      throw new Error(`Could not load existing feedback record: ${loadError.message}`);
    }

    const existing = parseFeedbackAdminPayload(existingRow?.admin_notes);
    const serialized = serializeFeedbackAdminPayload({
      ...existing,
      internalNotes: data.notes.trim() || null,
    });

    return updateFeedbackNotes(
      { id: data.id, notes: serialized ?? "" },
      {
        supabase: context.supabase as never,
        supabaseAdmin: createFeedbackMutationStore(supabaseAdmin),
        userId: context.userId,
      },
    );
  });

function formatDeterministicFeedbackReply(
  rawDraft: string,
  fallbackReason: string,
): PolishedFeedbackReply {
  const fixed = fixCommonNoticeTypos(rawDraft)
    .replace(/\s+([.,!?।])/g, "$1")
    .replace(/([.,!?]){2,}/g, "$1")
    .trim();
  const hasDevanagari = /[\u0900-\u097F]/.test(fixed);
  const lower = fixed.toLowerCase().replace(/[.!?]+$/, "").trim();
  const words = fixed.split(/\s+/).filter(Boolean);

  let reply = fixed
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`)
    .trim();

  if (!hasDevanagari && words.length <= 5) {
    if (/^(fixed|done|resolved|solved|issue fixed|bug fixed|prob fixed)$/.test(lower)) {
      reply = "Thanks for reporting this — the issue is now fixed.";
    } else if (/^(thanks|thank you|thx|ty|appreciated|noted)$/.test(lower)) {
      reply = "Thank you for your feedback; we appreciate you sharing this.";
    } else if (/^(working on it|checking|looking into it|fixing|will fix|soon)$/.test(lower)) {
      reply = "Thanks for letting us know; we are working on this now.";
    } else if (/^(added|updated|live now)$/.test(lower)) {
      reply = "Thanks for the suggestion — this update is now live.";
    }
  }

  if (reply && !/[.!?।]$/.test(reply)) {
    reply = hasDevanagari ? `${reply}।` : `${reply}.`;
  }

  return {
    reply: reply.slice(0, 600),
    source: "formatter",
    usedFallback: true,
    fallbackReason,
  };
}

/**
 * Polish an admin's rough feedback reply draft into a concise, polite ~8-15 word reply
 * faithful to the admin's exact intent. Uses Groq directly when configured, with local fallback.
 */
export const polishFeedbackReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        replyDraft: z.string().trim().min(2, "Write a short draft reply first.").max(600),
        subject: z.string().trim().max(160).optional(),
        userMessage: z.string().trim().max(1000).optional(),
        feedbackType: z.enum(["share_feedback", "report_problem"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PolishedFeedbackReply> => {
    await assertFeedbackAdmin(context.supabase as never, context.userId);

    const groqResult = await callAdminGroqJson({
      logTag: "polishFeedbackReply",
      temperature: 0.2,
      maxTokens: 480,
      systemPrompt:
        "You edit short admin replies for MarketMitra, an Indian agricultural app for farmers.\n" +
        "Rewrite the admin's rough reply draft (English, Hinglish, or Marathi) into a crisp, polite, natural reply.\n" +
        "Strict rules:\n" +
        "1. Length: Keep the reply concise — strictly around 8 to 15 words (aim for ~10 words).\n" +
        "2. Accuracy: Match the admin's exact intent. NEVER invent promises, timelines, or details not stated in the draft.\n" +
        "3. Fix ALL spelling, grammar, capitalization, and phrasing errors.\n" +
        "4. Language: If the admin wrote in Devanagari Marathi, reply in clean natural Marathi. Otherwise output clear, warm, everyday English.\n" +
        "5. Tone: Human and direct — zero fluff, zero robotic phrasing, zero AI clichés, no emojis.\n" +
        '6. Return ONLY a JSON object with exact key "reply".',
      userPrompt:
        `Submission type: ${data.feedbackType ?? "share_feedback"}\n` +
        `User subject: ${data.subject || "(none)"}\n` +
        `User message: ${(data.userMessage || "(none)").slice(0, 400)}\n` +
        `Admin rough reply: ${data.replyDraft}\n` +
        'Rewrite into clean JSON { "reply": "..." }.',
    });

    if (!groqResult.ok) {
      return formatDeterministicFeedbackReply(data.replyDraft, groqResult.reason);
    }

    const reply =
      typeof groqResult.parsed["reply"] === "string"
        ? groqResult.parsed["reply"].replace(/\s+/g, " ").trim()
        : "";

    if (!reply) {
      console.warn("[polishFeedbackReply] Groq JSON missing reply; using fallback.");
      return formatDeterministicFeedbackReply(data.replyDraft, "Incomplete AI response");
    }

    return {
      reply: reply.slice(0, 600),
      source: "groq",
      usedFallback: false,
    };
  });

/**
 * Save an admin reply against a user feedback record and dispatch a strictly one-time
 * in-app + FCM notification to the submitting user.
 */
export const replyToAdminFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        replyText: z.string().trim().min(1, "Reply cannot be empty.").max(600),
        markResolved: z.boolean().default(true),
      })
      .parse(input),
  )
  .handler(
    async ({
      context,
      data,
    }): Promise<{ ok: true; repliedAt: string; pushed: boolean; notified: boolean }> => {
      await assertFeedbackAdmin(context.supabase as never, context.userId);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: row, error: loadError } = await supabaseAdmin
        .from("user_feedback")
        .select("id,user_id,subject,status,admin_notes")
        .eq("id", data.id)
        .maybeSingle();

      if (loadError) {
        throw new Error(`Could not load feedback submission: ${loadError.message}`);
      }
      if (!row) {
        throw new Error("That feedback submission could not be found.");
      }

      const existing = parseFeedbackAdminPayload(row.admin_notes);
      const nowIso = new Date().toISOString();
      const replyChanged = existing.replyText !== data.replyText;
      const shouldNotify = Boolean(row.user_id && !existing.notifiedAt);

      const serialized = serializeFeedbackAdminPayload({
        internalNotes: existing.internalNotes,
        replyText: data.replyText,
        repliedAt: replyChanged ? nowIso : (existing.repliedAt ?? nowIso),
        seenAt: replyChanged ? null : existing.seenAt,
        notifiedAt: existing.notifiedAt ?? (row.user_id ? nowIso : null),
      });

      const store = createFeedbackMutationStore(supabaseAdmin);
      const notesResult = await store.applyMutation({
        feedbackId: data.id,
        adminId: context.userId,
        operation: "notes",
        notes: serialized,
      });
      if (notesResult.error) {
        throw new Error(`Could not save reply: ${notesResult.error}`);
      }

      if (data.markResolved && row.status !== "resolved") {
        await store.applyMutation({
          feedbackId: data.id,
          adminId: context.userId,
          operation: "status",
          status: "resolved",
        });
      }

      let pushed = false;
      if (shouldNotify && row.user_id) {
        const baseDedupeKey = `feedback-reply:${row.id}`;
        const historyDedupeKey = `${row.user_id}:${baseDedupeKey}`;
        const notifTitle = "Reply to your feedback";
        const notifUrl = "/feedback";

        try {
          const { dispatchNotificationUnchecked } = await import("@/lib/notification.server");
          const dispatchResult = await dispatchNotificationUnchecked({
            category: "updates",
            title: notifTitle,
            body: data.replyText,
            url: notifUrl,
            userId: row.user_id,
            dedupeKey: baseDedupeKey,
          });
          pushed = dispatchResult.accepted > 0;
        } catch (error) {
          const errMsg = error instanceof Error ? error.message : String(error);
          console.warn(`[replyToAdminFeedback] FCM dispatch skipped: ${errMsg}`);
        }

        // Guarantee one in-app notification row even when user has no registered FCM device.
        try {
          await supabaseAdmin.from("notification_history").upsert(
            {
              user_id: row.user_id,
              category: "updates",
              title: notifTitle,
              body: data.replyText,
              url: notifUrl,
              data: {
                feedback_id: row.id,
                subject: row.subject,
                dedupe_key: baseDedupeKey,
              },
              dedupe_key: historyDedupeKey,
              is_read: false,
            },
            { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
          );
        } catch (error) {
          const errMsg = error instanceof Error ? error.message : String(error);
          console.warn(`[replyToAdminFeedback] notification_history upsert failed: ${errMsg}`);
        }
      }

      await recordAdminAuditBestEffort(context.userId, "feedback_replied", {
        feedback_id: data.id,
        marked_resolved: data.markResolved,
        pushed,
        notified: shouldNotify,
      });

      return {
        ok: true,
        repliedAt: replyChanged ? nowIso : (existing.repliedAt ?? nowIso),
        pushed,
        notified: shouldNotify,
      };
    },
  );

export const getMyFeedbackAndReplies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UserFeedbackItem[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("user_feedback")
      .select(
        "id,feedback_type,category,custom_category,subject,message,status,admin_notes,created_at",
      )
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      throw new Error(`Could not load your feedback: ${error.message}`);
    }

    return (rows ?? []).map((row) => {
      const parsed = parseFeedbackAdminPayload(row.admin_notes);
      return {
        id: row.id,
        feedbackType: row.feedback_type as UserFeedbackItem["feedbackType"],
        category: row.category,
        customCategory: row.custom_category,
        subject: row.subject,
        message: row.message,
        status: row.status as UserFeedbackItem["status"],
        createdAt: row.created_at,
        replyText: parsed.replyText,
        repliedAt: parsed.repliedAt,
        replySeenAt: parsed.seenAt,
      };
    });
  });

export const markFeedbackReplySeen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error: loadError } = await supabaseAdmin
      .from("user_feedback")
      .select("id,admin_notes")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (loadError) {
      throw new Error(`Could not update feedback state: ${loadError.message}`);
    }
    if (!row) return { ok: true };

    const parsed = parseFeedbackAdminPayload(row.admin_notes);
    if (!parsed.replyText || parsed.seenAt) {
      return { ok: true };
    }

    const serialized = serializeFeedbackAdminPayload({
      ...parsed,
      seenAt: new Date().toISOString(),
    });

    const { error: updateError } = await supabaseAdmin
      .from("user_feedback")
      .update({ admin_notes: serialized })
      .eq("id", data.id)
      .eq("user_id", context.userId);

    if (updateError) {
      throw new Error(`Could not mark reply as seen: ${updateError.message}`);
    }
    return { ok: true };
  });

export const submitUserFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => submitUserFeedbackInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("user_feedback")
      .insert(buildUserFeedbackInsert(context.userId, data));
    if (error) throw new Error("Could not submit feedback.");
    return { ok: true };
  });

/**
 * Upstream service + government dataset health.
 * Kept separate from the overview so slow third parties never block the
 * admin dashboard from rendering its own data.
 */
export const getAdminHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminHealth> => {
    await assertAdmin(context.supabase as never, context.userId);

    const weatherUrl =
      "https://api.open-meteo.com/v1/forecast?latitude=19.99&longitude=73.79&current=temperature_2m&timezone=Asia%2FKolkata";

    const groqApiKey = readServerGroqKey();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [weather, aiProvider, marketCheck, database] = await Promise.all([
      probe("Open-Meteo weather", weatherUrl, "Weather provider reachable"),

      groqApiKey
        ? probe("Groq AI provider", "https://api.groq.com/openai/v1/models", "Groq API reachable", {
            authorization: `Bearer ${groqApiKey}`,
          })
        : Promise.resolve<ServiceHealth>({
            name: "Groq AI provider",
            ok: false,
            status: null,
            latencyMs: null,
            detail: "GROQ_API_KEY is not configured",
          }),

      checkMarketData(),

      (async (): Promise<ServiceHealth> => {
        const started = Date.now();
        try {
          const { error } = await supabaseAdmin.from("profiles").select("id").limit(1);
          return {
            name: "Supabase database",
            ok: !error,
            status: error ? null : 200,
            latencyMs: Date.now() - started,
            detail: error
              ? `Database read failed: ${error.message}`
              : "Read-only database check succeeded",
          };
        } catch {
          return {
            name: "Supabase database",
            ok: false,
            status: null,
            latencyMs: Date.now() - started,
            detail: "Database check failed",
          };
        }
      })(),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      services: [
        weather,
        aiProvider,
        database,
        {
          name: "Supabase authentication",
          ok: true,
          status: 200,
          latencyMs: null,
          detail: "The signed-in administrator token was validated for this request",
        },
        marketCheck.service,
      ],
      marketData: marketCheck.data,
    };
  });

/**
 * Get admin feature switches.
 */
export const getAdminFeatureFlags = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase as never, context.userId);

    const { data, error } = await context.supabase
      .from("feature_flags")
      .select("key,label,enabled,status,reason,maintenance_message,updated_at,updated_by")
      .order("label");

    if (error) {
      throw new Error(`Could not load feature switches: ${error.message}`);
    }

    return data ?? [];
  });

export type FeatureFlagPushResult = {
  attempted: boolean;
  status: "skipped" | "sent" | "no_device" | "error";
  accepted: number;
  eligibleDevices: number;
  detail?: string;
};

/**
 * Enable / disable a feature (including the global "app_global" master maintenance switch).
 */
export const setFeatureFlag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        key: z.string().min(1).max(64),
        enabled: z.boolean(),
        message: z.string().max(1200).nullable().optional(),
        reason: z.string().max(160).nullable().optional(),
        sendPush: z.boolean().optional(),
        pushTitle: z.string().trim().max(120).optional(),
        pushBody: z.string().trim().max(400).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; push: FeatureFlagPushResult }> => {
    await assertAdmin(context.supabase as never, context.userId);

    const isGlobal = data.key === "app_global";
    const statusValue = data.enabled ? "operational" : "maintenance";
    const reasonValue = data.enabled ? null : (data.reason ?? null);
    const messageValue = data.enabled ? null : (data.message ?? null);

    if (isGlobal) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: upsertError } = await supabaseAdmin.from("feature_flags").upsert(
        {
          key: "app_global",
          label: "Whole MarketMitra",
          enabled: data.enabled,
          status: statusValue,
          reason: reasonValue,
          maintenance_message: messageValue,
          updated_by: context.userId,
        },
        { onConflict: "key" },
      );

      if (upsertError) {
        throw new Error(`Could not update global maintenance switch: ${upsertError.message}`);
      }
    } else {
      const { data: updatedFlag, error } = await context.supabase
        .from("feature_flags")
        .update({
          enabled: data.enabled,
          status: statusValue,
          reason: reasonValue,
          maintenance_message: messageValue,
          updated_by: context.userId,
        })
        .eq("key", data.key)
        .select("key")
        .maybeSingle();

      if (error) {
        throw new Error(`Could not update the feature switch: ${error.message}`);
      }
      if (!updatedFlag) {
        throw new Error("The requested feature switch does not exist.");
      }
    }

    let pushResult: FeatureFlagPushResult = {
      attempted: false,
      status: "skipped",
      accepted: 0,
      eligibleDevices: 0,
    };

    if (data.sendPush) {
      pushResult.attempted = true;
      const pushTitle = data.enabled
        ? data.pushTitle || "MarketMitra is Back Online"
        : data.pushTitle || "MarketMitra Maintenance Notice";
      const pushBody = data.enabled
        ? data.pushBody ||
          "Maintenance is complete. All MarketMitra features are ready to use."
        : data.pushBody ||
          "MarketMitra is temporarily paused for maintenance. Please check back shortly.";

      try {
        const { dispatchNotificationUnchecked } = await import("@/lib/notification.server");
        const dispatch = await dispatchNotificationUnchecked({
          category: "updates",
          title: pushTitle.slice(0, 120),
          body: pushBody.slice(0, 400),
          url: "/home",
          dedupeKey: `global-maintenance:${data.key}:${data.enabled ? "online" : "paused"}:${Date.now()}`,
        });

        if (dispatch.status === "no_device" || dispatch.eligibleDevices === 0) {
          pushResult = {
            attempted: true,
            status: "no_device",
            accepted: 0,
            eligibleDevices: 0,
            detail: "No active push devices registered",
          };
        } else if (dispatch.accepted > 0) {
          pushResult = {
            attempted: true,
            status: "sent",
            accepted: dispatch.accepted,
            eligibleDevices: dispatch.eligibleDevices,
          };
        } else {
          pushResult = {
            attempted: true,
            status: "error",
            accepted: 0,
            eligibleDevices: dispatch.eligibleDevices,
            detail:
              "diagnosticCode" in dispatch && dispatch.diagnosticCode
                ? String(dispatch.diagnosticCode)
                : dispatch.status,
          };
        }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        console.warn(`[setFeatureFlag] Instant push skipped: ${errMsg}`);
        pushResult = {
          attempted: true,
          status: "error",
          accepted: 0,
          eligibleDevices: 0,
          detail: errMsg.includes("FIREBASE_CONFIG_MISSING")
            ? "Firebase push credentials not configured"
            : errMsg.slice(0, 120),
        };
      }
    }

    if (process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("admin_audit_log").insert({
          admin_id: context.userId,
          action: isGlobal
            ? data.enabled
              ? "global_maintenance_disabled"
              : "global_maintenance_enabled"
            : data.enabled
              ? "feature_enabled"
              : "feature_disabled",
          detail: {
            key: data.key,
            reason: data.reason ?? null,
            message: data.message ?? null,
            push_status: pushResult.status,
            push_accepted: pushResult.accepted,
            result: "success",
          } as never,
        });
      } catch {
        // Feature flag update already persisted; do not fail on auxiliary audit log issues.
      }
    }

    return {
      ok: true,
      push: pushResult,
    };
  });

export type GeneratedMaintenanceCopy = {
  title: string;
  subheading: string;
  reason: string;
  source: "groq" | "formatter";
};

function formatDeterministicMaintenanceCopy(
  featureLabel: string,
  rawNote: string,
  isGlobal = false,
): GeneratedMaintenanceCopy {
  const cleanNote = fixCommonNoticeTypos(rawNote);
  const lower = cleanNote.toLowerCase();
  const subjectLabel = isGlobal ? "MarketMitra" : featureLabel;

  let subheading = "Temporarily Paused";
  if (/schedul|planned|upgrade|update|maint/i.test(lower)) {
    subheading = "Scheduled Maintenance";
  } else if (/sync|feed|api|source|server|down|issue|problem|error|fix|bug/i.test(lower)) {
    subheading = "Data Sync Update";
  } else if (/verif|accura|check|audit/i.test(lower)) {
    subheading = "Accuracy Check";
  }

  let etaPhrase = "";
  const etaMatch =
    /\b(till|until|by)\s+(tonight|today(?:\s+evening)?|tomorrow(?:\s+morning)?|evening|morning|afternoon|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i.exec(
      cleanNote,
    );
  if (etaMatch) {
    etaPhrase = ` We expect this to be back ${etaMatch[0].toLowerCase().replace(/^till\b/, "by")}.`;
  } else if (/रात्री|संध्याकाळ|उद्या|आज|रात|शाम|कल/.test(cleanNote)) {
    etaPhrase = " Please check back a little later.";
  } else {
    etaPhrase = " Please check back shortly.";
  }

  // Extract a clean subject if the admin mentioned a specific topic (e.g. onion rates, mandi sync, weather)
  const strippedEta = cleanNote
    .replace(
      /\b(fixing|fix|solving|working on|till|until|by)\s+(tonight|today(?:\s+evening)?|tomorrow(?:\s+morning)?|evening|morning|afternoon|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/gi,
      "",
    )
    .replace(/\b(fixing|problem|issue|bug)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const title =
    subheading === "Scheduled Maintenance"
      ? `${subjectLabel} is being updated`
      : `${subjectLabel} is temporarily paused`;

  const hasNonLatin = /[\u0900-\u097F]/.test(cleanNote);
  let reason: string;
  if (hasNonLatin) {
    const polished = /[.।!?]$/.test(cleanNote) ? cleanNote : `${cleanNote}.`;
    reason = isGlobal
      ? `${polished} कृपया थोड्या वेळाने पुन्हा तपासा.`
      : `${polished} Other MarketMitra features remain available.`;
  } else if (strippedEta.length >= 4) {
    const topic = strippedEta.charAt(0).toLowerCase() + strippedEta.slice(1);
    reason = `We are completing an update related to ${topic} so you see reliable information.${etaPhrase}`;
  } else {
    reason = isGlobal
      ? `We are making quick updates to MarketMitra to keep everything fast and accurate.${etaPhrase}`
      : `We are making quick updates to ${featureLabel.toLowerCase()} to keep information accurate.${etaPhrase}`;
  }

  return {
    title: title.slice(0, 80),
    subheading: subheading.slice(0, 48),
    reason: reason.slice(0, 320),
    source: "formatter",
  };
}

/**
 * Turn an admin's raw maintenance note (English, Hinglish, or Marathi) into
 * clean, farmer-friendly Title, Subheading, and Reason fields.
 * Uses Groq when GROQ_API_KEY is configured, with a deterministic formatter fallback.
 */
export const generateMaintenanceMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        featureKey: z.string().trim().min(1).max(64),
        featureLabel: z.string().trim().min(1).max(80),
        rawNote: z.string().trim().min(2).max(400),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<GeneratedMaintenanceCopy> => {
    await assertAdmin(context.supabase as never, context.userId);
    const isGlobal = data.featureKey === "app_global";

    const groqResult = await callAdminGroqJson({
      logTag: "generateMaintenanceMessage",
      temperature: 0.25,
      maxTokens: 560,
      systemPrompt:
        "You write concise, calm, farmer-friendly status notices for MarketMitra (an Indian agricultural app). " +
        "Read the admin's rough note (which may be in English, Hinglish, or Marathi, with typos or shorthand) and fix all spelling and grammar. " +
        (isGlobal
          ? "Note: This notice is for WHOLE-APP maintenance (all user features are temporarily paused; do NOT claim other features remain available). "
          : "") +
        "Return ONLY valid JSON with three keys: " +
        '"title" (short human-friendly heading, 3-6 words, no emojis), ' +
        '"subheading" (2-4 word status badge like "Scheduled Maintenance", "Data Sync Update", or "Temporarily Paused"), ' +
        '"reason" (1-2 short natural sentences explaining what is being updated and any expected timeframe mentioned in the note). ' +
        "Keep the tone honest, clear, and warm. Never invent timeframes not in the note, never use robotic jargon or buzzwords.",
      userPrompt: `Scope: ${isGlobal ? "Whole MarketMitra App (All Features)" : `${data.featureLabel} (${data.featureKey})`}\nAdmin note: ${data.rawNote}`,
    });

    if (!groqResult.ok) {
      return formatDeterministicMaintenanceCopy(data.featureLabel, data.rawNote, isGlobal);
    }

    const title =
      typeof groqResult.parsed["title"] === "string"
        ? groqResult.parsed["title"].replace(/\s+/g, " ").trim()
        : "";
    const subheading =
      typeof groqResult.parsed["subheading"] === "string"
        ? groqResult.parsed["subheading"].replace(/\s+/g, " ").trim()
        : "";
    const reason =
      typeof groqResult.parsed["reason"] === "string"
        ? groqResult.parsed["reason"].replace(/\s+/g, " ").trim()
        : "";

    if (!title || !subheading || !reason) {
      return formatDeterministicMaintenanceCopy(data.featureLabel, data.rawNote, isGlobal);
    }

    return {
      title: title.slice(0, 80),
      subheading: subheading.slice(0, 48),
      reason: reason.slice(0, 320),
      source: "groq",
    };
  });

/**
 * Get recent admin activity.
 */
export const getAdminAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase as never, context.userId);

    const { data, error } = await context.supabase
      .from("admin_audit_log")
      .select("id,admin_id,action,detail,created_at")
      .order("created_at", {
        ascending: false,
      })
      .limit(30);

    if (error) {
      throw new Error(`Could not load the admin audit log: ${error.message}`);
    }

    return data ?? [];
  });

async function enrichAdminUsers(baseUsers: AdminUser[]): Promise<AdminUser[]> {
  if (!baseUsers.length) return [];

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const userIds = baseUsers.map((u) => u.user_id);
  const nowMs = Date.now();

  const [
    profilesRes,
    devicesRes,
    chatsRes,
    messagesRes,
    diagnosesRes,
    listingsRes,
    requestsRes,
    matchesRes,
    feedbackRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("id,language,saved_crops,created_at,updated_at")
      .in("id", userIds),
    supabaseAdmin
      .from("notification_devices")
      .select("user_id,last_seen_at")
      .in("user_id", userIds),
    supabaseAdmin
      .from("chat_conversations")
      .select("user_id,updated_at")
      .in("user_id", userIds),
    supabaseAdmin
      .from("chat_messages")
      .select("user_id,content,created_at")
      .in("user_id", userIds)
      .eq("role", "user")
      .order("created_at", { ascending: false })
      .limit(2000),
    supabaseAdmin
      .from("crop_diagnoses")
      .select("user_id,created_at")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabaseAdmin
      .from("link_listings")
      .select("owner_id,updated_at")
      .in("owner_id", userIds),
    supabaseAdmin
      .from("link_requests")
      .select("requester_id,updated_at")
      .in("requester_id", userIds),
    supabaseAdmin
      .from("link_matches")
      .select("provider_id,requester_id,updated_at")
      .or(`provider_id.in.(${userIds.join(",")}),requester_id.in.(${userIds.join(",")})`),
    supabaseAdmin
      .from("user_feedback")
      .select("user_id,created_at")
      .in("user_id", userIds),
  ]);

  const profileMap = new Map<
    string,
    { language: string | null; savedCrops: number; createdAt: string; updatedAt: string }
  >();
  for (const row of profilesRes.data ?? []) {
    profileMap.set(row.id, {
      language: row.language ?? null,
      savedCrops: row.saved_crops?.length ?? 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const deviceLastSeen = new Map<string, string>();
  for (const row of devicesRes.data ?? []) {
    if (!row.user_id || !row.last_seen_at) continue;
    const prev = deviceLastSeen.get(row.user_id);
    if (!prev || row.last_seen_at > prev) deviceLastSeen.set(row.user_id, row.last_seen_at);
  }

  const chatLastAt = new Map<string, string>();
  for (const row of chatsRes.data ?? []) {
    const prev = chatLastAt.get(row.user_id);
    if (!prev || row.updated_at > prev) chatLastAt.set(row.user_id, row.updated_at);
  }

  const messageCounts = new Map<string, number>();
  const messageLastAt = new Map<string, string>();
  const topicCountsByUser = new Map<string, Map<string, number>>();
  for (const row of messagesRes.data ?? []) {
    messageCounts.set(row.user_id, (messageCounts.get(row.user_id) ?? 0) + 1);
    const prev = messageLastAt.get(row.user_id);
    if (!prev || row.created_at > prev) messageLastAt.set(row.user_id, row.created_at);

    const topic = classifyMitraQuestion(row.content ?? "");
    let userTopics = topicCountsByUser.get(row.user_id);
    if (!userTopics) {
      userTopics = new Map<string, number>();
      topicCountsByUser.set(row.user_id, userTopics);
    }
    userTopics.set(topic, (userTopics.get(topic) ?? 0) + 1);
  }

  const diagLastAt = new Map<string, string>();
  for (const row of diagnosesRes.data ?? []) {
    const prev = diagLastAt.get(row.user_id);
    if (!prev || row.created_at > prev) diagLastAt.set(row.user_id, row.created_at);
  }

  const linkCounts = new Map<string, number>();
  const linkLastAt = new Map<string, string>();
  const addLinkTouch = (uid: string | null | undefined, at: string | null | undefined) => {
    if (!uid) return;
    linkCounts.set(uid, (linkCounts.get(uid) ?? 0) + 1);
    if (at) {
      const prev = linkLastAt.get(uid);
      if (!prev || at > prev) linkLastAt.set(uid, at);
    }
  };
  for (const row of listingsRes.data ?? []) addLinkTouch(row.owner_id, row.updated_at);
  for (const row of requestsRes.data ?? []) addLinkTouch(row.requester_id, row.updated_at);
  for (const row of matchesRes.data ?? []) {
    if (userIds.includes(row.provider_id)) addLinkTouch(row.provider_id, row.updated_at);
    if (userIds.includes(row.requester_id) && row.requester_id !== row.provider_id) {
      addLinkTouch(row.requester_id, row.updated_at);
    }
  }

  const feedbackLastAt = new Map<string, string>();
  for (const row of feedbackRes.data ?? []) {
    if (!row.user_id) continue;
    const prev = feedbackLastAt.get(row.user_id);
    if (!prev || row.created_at > prev) feedbackLastAt.set(row.user_id, row.created_at);
  }

  return baseUsers.map((user) => {
    const prof = profileMap.get(user.user_id);
    const profUpdatedAfterCreate =
      prof &&
      Date.parse(prof.updatedAt) - Date.parse(prof.createdAt) > 60_000
        ? prof.updatedAt
        : null;

    const latest = pickLatestTimestamp([
      { at: user.last_sign_in_at, source: "Sign-in" },
      { at: deviceLastSeen.get(user.user_id), source: "App device" },
      { at: chatLastAt.get(user.user_id), source: "Mitra AI Chat" },
      { at: messageLastAt.get(user.user_id), source: "Mitra AI Chat" },
      { at: diagLastAt.get(user.user_id), source: "Diagnose" },
      { at: linkLastAt.get(user.user_id), source: "Mitra Link" },
      { at: feedbackLastAt.get(user.user_id), source: "Feedback" },
      { at: profUpdatedAfterCreate, source: "Profile" },
    ]);

    const msgCount = messageCounts.get(user.user_id) ?? 0;
    const linkCount = linkCounts.get(user.user_id) ?? 0;
    const userTopicsMap = topicCountsByUser.get(user.user_id);
    const topChatTopics: AdminUserChatTopic[] = userTopicsMap
      ? [...userTopicsMap.entries()]
          .map(([topic, count]) => ({ topic, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 3)
      : [];

    const marketScore = (userTopicsMap?.get("Market prices") ?? 0) + (prof?.savedCrops ?? 0);
    const weatherScore = userTopicsMap?.get("Weather") ?? 0;
    const schemesScore = userTopicsMap?.get("Government schemes") ?? 0;
    const featureCandidates: Array<{ label: string; score: number }> = [
      { label: "Mitra AI Chat", score: msgCount || user.conversation_count },
      { label: "Diagnose", score: user.diagnosis_count },
      { label: "Mitra Link", score: linkCount },
      { label: "Markets", score: marketScore },
      { label: "Weather", score: weatherScore },
      { label: "Schemes", score: schemesScore },
    ].sort((a, b) => b.score - a.score);

    const topFeature =
      featureCandidates[0] && featureCandidates[0].score > 0
        ? featureCandidates[0].label
        : null;

    return {
      ...user,
      language: prof?.language ?? null,
      last_active_at: latest.at,
      is_active_now: isWithinActiveWindow(latest.at, nowMs),
      message_count: msgCount,
      link_activity_count: linkCount,
      top_feature: topFeature,
      top_chat_topics: topChatTopics,
    };
  });
}

export const getAdminUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      search: z.string().trim().max(120).default(""),
      sort: z
        .enum(["created_at", "name", "email", "last_active", "active_now"])
        .default("created_at"),
      ascending: z.boolean().default(false),
      role: z.enum(["all", "admin", "user"]).default("all"),
      activityFilter: z
        .enum(["all", "active_now", "active_24h", "has_chats"])
        .default("all"),
      page: z.number().int().min(1).max(1_000_000).default(1),
      pageSize: z.number().int().min(10).max(100).default(25),
    }),
  )
  .handler(async ({ data, context }): Promise<AdminUserPage> => {
    await assertAdmin(context.supabase as never, context.userId);

    const needsFullEnrichment =
      data.sort === "last_active" ||
      data.sort === "active_now" ||
      data.activityFilter !== "all";

    if (!needsFullEnrichment) {
      const { data: rows, error } = await context.supabase.rpc("admin_list_users", {
        _search: data.search,
        _sort: data.sort,
        _ascending: data.ascending,
        _page: data.page,
        _page_size: data.pageSize,
        _role: data.role,
      });

      if (error) {
        throw new Error(`Could not load registered users: ${error.message}`);
      }

      const baseUsers = (rows ?? []).map(({ total_count: _total, ...user }) => user as AdminUser);
      const enriched = await enrichAdminUsers(baseUsers);
      return {
        users: enriched,
        total: rows?.[0]?.total_count ?? 0,
        page: data.page,
        pageSize: data.pageSize,
        activeNowCount: enriched.filter((u) => u.is_active_now).length,
      };
    }

    // Fetch up to 1,000 matched users in 100-row batches so activity sorting/filtering is exact.
    const allBase: AdminUser[] = [];
    let rpcPage = 1;
    let rpcTotal = 0;
    while (rpcPage <= 10) {
      const { data: rows, error } = await context.supabase.rpc("admin_list_users", {
        _search: data.search,
        _sort: "created_at",
        _ascending: false,
        _page: rpcPage,
        _page_size: 100,
        _role: data.role,
      });
      if (error) {
        throw new Error(`Could not load registered users: ${error.message}`);
      }
      if (!rows || rows.length === 0) break;
      if (rpcPage === 1) rpcTotal = rows[0]?.total_count ?? 0;
      allBase.push(...rows.map(({ total_count: _total, ...user }) => user as AdminUser));
      if (allBase.length >= rpcTotal || rows.length < 100) break;
      rpcPage += 1;
    }

    // Enrich in 200-user chunks to keep PostgREST IN clauses well within URL limits.
    const enrichedAll: AdminUser[] = [];
    for (let i = 0; i < allBase.length; i += 200) {
      const chunk = allBase.slice(i, i + 200);
      enrichedAll.push(...(await enrichAdminUsers(chunk)));
    }

    const nowMs = Date.now();
    const activeNowCount = enrichedAll.filter((u) => u.is_active_now).length;

    const filtered = enrichedAll.filter((u) => {
      if (data.activityFilter === "active_now") return Boolean(u.is_active_now);
      if (data.activityFilter === "active_24h") {
        return Boolean(
          u.last_active_at && nowMs - Date.parse(u.last_active_at) <= 24 * 60 * 60 * 1000,
        );
      }
      if (data.activityFilter === "has_chats") {
        return (u.message_count ?? 0) > 0 || u.conversation_count > 0;
      }
      return true;
    });

    const ts = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);
    filtered.sort((a, b) => {
      if (data.sort === "active_now") {
        const activeDiff = Number(Boolean(b.is_active_now)) - Number(Boolean(a.is_active_now));
        if (activeDiff !== 0) return activeDiff;
      }
      const diff = ts(b.last_active_at) - ts(a.last_active_at);
      if (diff !== 0) return data.ascending ? -diff : diff;
      return ts(b.created_at) - ts(a.created_at);
    });

    const start = (data.page - 1) * data.pageSize;
    const sliced = filtered.slice(start, start + data.pageSize);

    return {
      users: sliced,
      total: filtered.length,
      page: data.page,
      pageSize: data.pageSize,
      activeNowCount,
    };
  });

export const getAdminUsersExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      search: z.string().trim().max(120).default(""),
      sort: z.enum(["created_at", "name", "email"]).default("created_at"),
      ascending: z.boolean().default(false),
      role: z.enum(["all", "admin", "user"]).default("all"),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);

    const users: AdminUser[] = [];
    let page = 1;
    let total = 0;

    while (page <= 1000) {
      const { data: rows, error } = await context.supabase.rpc("admin_list_users", {
        _search: data.search,
        _sort: data.sort,
        _ascending: data.ascending,
        _page: page,
        _page_size: 100,
        _role: data.role,
      });

      if (error) throw new Error(`Could not prepare the user export: ${error.message}`);
      if (!rows) break;
      if (page === 1) total = rows[0]?.total_count ?? 0;
      if (rows.length === 0) break;

      users.push(...(rows.map(({ total_count: _total, ...user }) => user) as AdminUser[]));
      if (users.length >= total || rows.length < 100) break;
      page += 1;
    }

    return {
      users: users.map((user) => ({
        userId: user.user_id,
        email: user.email,
        fullName: user.full_name,
        district: user.district,
        state: user.state,
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at,
        role: user.role,
      })),
      total: users.length,
    };
  });

export const getAdminUserDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ userId: z.string().uuid() }))
  .handler(async ({ data, context }): Promise<AdminUserDetail> => {
    await assertAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const untypedAdminDb = supabaseAdmin as unknown as { from: (table: string) => any };

    const [
      authResult,
      profileResult,
      roleResult,
      conversationsResult,
      userMessagesResult,
      diagnosesResult,
      errorsResult,
      devicesResult,
      listingsResult,
      requestsResult,
      matchesResult,
      notifHistoryResult,
      feedbackResult,
    ] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(data.userId),
      supabaseAdmin
        .from("profiles")
        .select("full_name,district,state,village,language,saved_crops,created_at,updated_at")
        .eq("id", data.userId)
        .maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", data.userId),
      supabaseAdmin
        .from("chat_conversations")
        .select("id,title,lang,created_at,updated_at", { count: "exact" })
        .eq("user_id", data.userId)
        .order("updated_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("chat_messages")
        .select("id,content,created_at", { count: "exact" })
        .eq("user_id", data.userId)
        .eq("role", "user")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("crop_diagnoses")
        .select("id,crop,condition,provider,usable,created_at", { count: "exact" })
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(10),
      untypedAdminDb
        .from("application_error_logs")
        .select("id,service,severity,error_type,message,resolved_at,created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(10),
      supabaseAdmin
        .from("notification_devices")
        .select("last_seen_at")
        .eq("user_id", data.userId)
        .order("last_seen_at", { ascending: false })
        .limit(5),
      supabaseAdmin
        .from("link_listings")
        .select("id,updated_at", { count: "exact" })
        .eq("owner_id", data.userId)
        .order("updated_at", { ascending: false })
        .limit(5),
      supabaseAdmin
        .from("link_requests")
        .select("id,updated_at", { count: "exact" })
        .eq("requester_id", data.userId)
        .order("updated_at", { ascending: false })
        .limit(5),
      supabaseAdmin
        .from("link_matches")
        .select("id,updated_at", { count: "exact" })
        .or(`provider_id.eq.${data.userId},requester_id.eq.${data.userId}`)
        .order("updated_at", { ascending: false })
        .limit(5),
      supabaseAdmin
        .from("notification_history")
        .select("category,url,created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("user_feedback")
        .select("created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    if (authResult.error) {
      throw new Error(`Could not load the account record: ${authResult.error.message}`);
    }
    if (profileResult.error) {
      throw new Error(`Could not load the user profile: ${profileResult.error.message}`);
    }
    if (roleResult.error) {
      throw new Error(`Could not load the user role: ${roleResult.error.message}`);
    }
    if (conversationsResult.error) {
      throw new Error(`Could not load conversation activity: ${conversationsResult.error.message}`);
    }
    if (diagnosesResult.error) {
      throw new Error(`Could not load diagnosis activity: ${diagnosesResult.error.message}`);
    }
    if (errorsResult.error) {
      throw new Error(`Could not load user-linked errors: ${errorsResult.error.message}`);
    }
    if (!authResult.data.user) {
      throw new Error("The selected account no longer exists.");
    }

    const authUser = authResult.data.user;
    const profile = profileResult.data;
    const savedCrops = profile?.saved_crops ?? [];

    // Chat topic & frequent question aggregation (from real chat_messages rows)
    const userMessages = userMessagesResult.data ?? [];
    const topicMap = new Map<string, number>();
    const topicLastAt = new Map<string, string>();
    const questionGroups = new Map<
      string,
      { question: string; topic: string; count: number; lastAskedAt: string }
    >();

    for (const msg of userMessages) {
      const cleaned = cleanChatQuestion(msg.content ?? "");
      if (!cleaned) continue;
      const topic = classifyMitraQuestion(cleaned);
      topicMap.set(topic, (topicMap.get(topic) ?? 0) + 1);
      const prevTopicAt = topicLastAt.get(topic);
      if (!prevTopicAt || msg.created_at > prevTopicAt) {
        topicLastAt.set(topic, msg.created_at);
      }

      const normKey = cleaned.toLowerCase().replace(/[?!.,।]+$/g, "").trim();
      if (!normKey) continue;
      const existing = questionGroups.get(normKey);
      if (existing) {
        existing.count += 1;
        if (msg.created_at > existing.lastAskedAt) {
          existing.lastAskedAt = msg.created_at;
        }
      } else {
        questionGroups.set(normKey, {
          question: cleaned,
          topic,
          count: 1,
          lastAskedAt: msg.created_at,
        });
      }
    }

    const topTopics: AdminUserChatTopic[] = [...topicMap.entries()]
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count);

    const frequentQuestions: AdminUserFrequentQuestion[] = [...questionGroups.values()]
      .sort((a, b) =>
        b.count !== a.count
          ? b.count - a.count
          : b.lastAskedAt.localeCompare(a.lastAskedAt),
      )
      .slice(0, 8);

    const totalConversations =
      conversationsResult.count ?? conversationsResult.data?.length ?? 0;
    const totalUserMessages = userMessagesResult.count ?? userMessages.length;
    const totalDiagnoses = diagnosesResult.count ?? diagnosesResult.data?.length ?? 0;
    const listingsCount = listingsResult.count ?? listingsResult.data?.length ?? 0;
    const requestsCount = requestsResult.count ?? requestsResult.data?.length ?? 0;
    const matchesCount = matchesResult.count ?? matchesResult.data?.length ?? 0;
    const linkTotal = listingsCount + requestsCount + matchesCount;

    const notifRows = notifHistoryResult.data ?? [];
    const marketAlerts = notifRows.filter((n) =>
      /market|price|mandi|crop/i.test(`${n.category} ${n.url}`),
    );
    const weatherAlerts = notifRows.filter((n) =>
      /weather|rain|forecast/i.test(`${n.category} ${n.url}`),
    );
    const schemeAlerts = notifRows.filter((n) =>
      /scheme|subsidy/i.test(`${n.category} ${n.url}`),
    );

    const marketChatCount = topicMap.get("Market prices") ?? 0;
    const weatherChatCount = topicMap.get("Weather") ?? 0;
    const schemeChatCount = topicMap.get("Government schemes") ?? 0;

    const lastChatAt = pickLatestTimestamp([
      { at: userMessages[0]?.created_at, source: "Mitra AI Chat" },
      { at: conversationsResult.data?.[0]?.updated_at, source: "Mitra AI Chat" },
    ]).at;

    const lastLinkAt = pickLatestTimestamp([
      { at: listingsResult.data?.[0]?.updated_at, source: "Mitra Link" },
      { at: requestsResult.data?.[0]?.updated_at, source: "Mitra Link" },
      { at: matchesResult.data?.[0]?.updated_at, source: "Mitra Link" },
    ]).at;

    const lastDiagAt = diagnosesResult.data?.[0]?.created_at ?? null;
    const lastDeviceSeen = devicesResult.data?.[0]?.last_seen_at ?? null;
    const lastFeedbackAt = feedbackResult.data?.[0]?.created_at ?? null;
    const profileUpdatedAfterCreate =
      profile &&
      Date.parse(profile.updated_at) - Date.parse(profile.created_at) > 60_000
        ? profile.updated_at
        : null;

    const latestPresence = pickLatestTimestamp([
      { at: authUser.last_sign_in_at, source: "Sign-in" },
      { at: lastDeviceSeen, source: "App device" },
      { at: lastChatAt, source: "Mitra AI Chat" },
      { at: lastDiagAt, source: "Diagnose" },
      { at: lastLinkAt, source: "Mitra Link" },
      { at: lastFeedbackAt, source: "Feedback" },
      { at: profileUpdatedAfterCreate, source: "Profile update" },
    ]);

    const marketCount = marketChatCount + marketAlerts.length + savedCrops.length;
    const marketParts: string[] = [];
    if (savedCrops.length > 0) marketParts.push(`${savedCrops.length} saved crops`);
    if (marketChatCount > 0) marketParts.push(`${marketChatCount} price chats`);
    if (marketAlerts.length > 0) marketParts.push(`${marketAlerts.length} price alerts`);

    const weatherCount = weatherChatCount + weatherAlerts.length;
    const weatherParts: string[] = [];
    if (weatherChatCount > 0) weatherParts.push(`${weatherChatCount} weather chats`);
    if (weatherAlerts.length > 0) weatherParts.push(`${weatherAlerts.length} alerts`);

    const schemesCount = schemeChatCount + schemeAlerts.length;
    const schemeParts: string[] = [];
    if (schemeChatCount > 0) schemeParts.push(`${schemeChatCount} scheme chats`);
    if (schemeAlerts.length > 0) schemeParts.push(`${schemeAlerts.length} alerts`);

    const linkParts: string[] = [];
    if (listingsCount > 0) linkParts.push(`${listingsCount} listings`);
    if (requestsCount > 0) linkParts.push(`${requestsCount} requests`);
    if (matchesCount > 0) linkParts.push(`${matchesCount} matches`);

    const featureUsage: AdminUserFeatureUsageItem[] = [
      {
        key: "mitra_ai" as const,
        label: "Mitra AI Chat",
        count: totalUserMessages || totalConversations,
        detail:
          totalUserMessages > 0 || totalConversations > 0
            ? `${totalUserMessages} questions · ${totalConversations} chats`
            : "No activity recorded",
        lastUsedAt: lastChatAt,
      },
      {
        key: "markets" as const,
        label: "Markets",
        count: marketCount,
        detail: marketParts.length ? marketParts.join(" · ") : "No activity recorded",
        lastUsedAt: pickLatestTimestamp([
          { at: topicLastAt.get("Market prices"), source: "Chat" },
          { at: marketAlerts[0]?.created_at, source: "Alert" },
        ]).at,
      },
      {
        key: "diagnose" as const,
        label: "Diagnose",
        count: totalDiagnoses,
        detail:
          totalDiagnoses > 0
            ? `${totalDiagnoses} crop scan${totalDiagnoses === 1 ? "" : "s"}`
            : "No activity recorded",
        lastUsedAt: lastDiagAt,
      },
      {
        key: "weather" as const,
        label: "Weather",
        count: weatherCount,
        detail: weatherParts.length ? weatherParts.join(" · ") : "No activity recorded",
        lastUsedAt: pickLatestTimestamp([
          { at: topicLastAt.get("Weather"), source: "Chat" },
          { at: weatherAlerts[0]?.created_at, source: "Alert" },
        ]).at,
      },
      {
        key: "schemes" as const,
        label: "Schemes",
        count: schemesCount,
        detail: schemeParts.length ? schemeParts.join(" · ") : "No activity recorded",
        lastUsedAt: pickLatestTimestamp([
          { at: topicLastAt.get("Government schemes"), source: "Chat" },
          { at: schemeAlerts[0]?.created_at, source: "Alert" },
        ]).at,
      },
      {
        key: "mitra_link" as const,
        label: "Mitra Link",
        count: linkTotal,
        detail: linkParts.length ? linkParts.join(" · ") : "No activity recorded",
        lastUsedAt: lastLinkAt,
      },
    ];
    featureUsage.sort((a, b) => b.count - a.count);

    return {
      profile: {
        userId: data.userId,
        email: authUser.email ?? null,
        fullName: profile?.full_name ?? "",
        district: profile?.district ?? null,
        state: profile?.state ?? null,
        village: profile?.village ?? null,
        language: profile?.language ?? null,
        savedCrops,
        role: roleResult.data?.map((row) => row.role).join(", ") || "user",
        createdAt: authUser.created_at,
        lastSignInAt: authUser.last_sign_in_at ?? null,
        updatedAt: profile?.updated_at ?? null,
      },
      presence: {
        isActiveNow: isWithinActiveWindow(latestPresence.at),
        lastActiveAt: latestPresence.at,
        lastActiveSource: latestPresence.source,
        lastSignInAt: authUser.last_sign_in_at ?? null,
        registeredAt: authUser.created_at,
      },
      featureUsage,
      chatInsights: {
        totalConversations,
        totalUserMessages,
        lastChatAt,
        topTopics,
        frequentQuestions,
        recentConversations: (conversationsResult.data ?? []).map((row) => ({
          id: row.id,
          title: row.title ?? null,
          lang: row.lang,
          updatedAt: row.updated_at,
        })),
      },
      conversations: (conversationsResult.data ?? []).map(
        (row: { id: string; created_at: string; updated_at: string }) => ({
          id: row.id,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        }),
      ),
      diagnoses: (diagnosesResult.data ?? []).map(
        (row: {
          id: string;
          crop: string | null;
          condition: string | null;
          provider: string | null;
          usable: boolean | null;
          created_at: string;
        }) => ({
          id: row.id,
          crop: row.crop ?? "",
          condition: row.condition,
          provider: row.provider,
          usable: row.usable ?? false,
          createdAt: row.created_at,
        }),
      ),
      errors: (errorsResult.data ?? []).map(
        (row: {
          id: string;
          service: string;
          severity: string;
          error_type: string;
          message: string;
          resolved_at: string | null;
          created_at: string;
        }) => ({
          id: row.id,
          service: row.service,
          severity: row.severity,
          errorType: row.error_type,
          message: row.message,
          resolvedAt: row.resolved_at,
          createdAt: row.created_at,
        }),
      ),
    };
  });

async function getNoticeDbClient(contextSupabase: unknown) {
  if (process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return supabaseAdmin as unknown as { from: (table: string) => any };
  }
  return contextSupabase as unknown as { from: (table: string) => any };
}

async function recordAdminAuditBestEffort(
  adminId: string,
  action: string,
  detail: Record<string, unknown>,
) {
  if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_audit_log").insert({
      admin_id: adminId,
      action,
      detail: detail as never,
    });
  } catch {
    // Primary admin mutation succeeded; audit failure should not discard persisted state.
  }
}

export const getAdminNotices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminNotice[]> => {
    await assertAdmin(context.supabase as never, context.userId);
    const adminDb = await getNoticeDbClient(context.supabase);
    const { data, error } = await adminDb
      .from("system_notices")
      .select(
        "id,title,message,severity,enabled,starts_at,ends_at,created_at,updated_at,archived_at",
      )
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error) {
      throw new Error(`Could not load system notices: ${error.message}`);
    }
    return (data ?? []) as AdminNotice[];
  });

const adminErrorFiltersSchema = z.object({
  service: z
    .enum(["all", "mitra_ai", "diagnosis", "weather", "authentication", "database", "market_data"])
    .default("all"),
  severity: z.enum(["all", "warning", "error", "critical"]).default("all"),
  status: z.enum(["all", "unresolved", "resolved"]).default("unresolved"),
  since: z.string().datetime().nullable().default(null),
});

export const getAdminErrors = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => adminErrorFiltersSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adminDb = supabaseAdmin as unknown as { from: (table: string) => any };
    const includeApplicationErrors = data.service !== "market_data";
    const includeMarketErrors = data.service === "all" || data.service === "market_data";
    const applicationQuery = includeApplicationErrors
      ? (() => {
          let query = adminDb
            .from("application_error_logs")
            .select(
              "id,service,severity,user_id,request_id,provider,error_type,message,resolved_at,created_at",
            )
            .order("created_at", { ascending: false })
            .limit(100);
          if (data.service !== "all" && data.service !== "market_data") {
            query = query.eq("service", data.service);
          }
          if (data.severity !== "all") query = query.eq("severity", data.severity);
          if (data.status === "unresolved") query = query.is("resolved_at", null);
          if (data.status === "resolved") query = query.not("resolved_at", "is", null);
          if (data.since) query = query.gte("created_at", data.since);
          return query;
        })()
      : Promise.resolve({ data: [], error: null });
    const marketQuery =
      includeMarketErrors &&
      data.status !== "resolved" &&
      (data.severity === "all" || data.severity === "error" || data.severity === "critical")
        ? (() => {
            let query = supabaseAdmin
              .from("api_fetch_logs")
              .select("id,provider,status_code,error,created_at")
              .eq("ok", false)
              .order("created_at", { ascending: false })
              .limit(100);
            if (data.since) query = query.gte("created_at", data.since);
            return query;
          })()
        : Promise.resolve({ data: [], error: null });
    const [applicationResult, marketResult] = await Promise.all([applicationQuery, marketQuery]);

    if (applicationResult.error) {
      throw new Error(`Could not load application errors: ${applicationResult.error.message}`);
    }
    if (marketResult.error) {
      throw new Error(`Could not load market provider errors: ${marketResult.error.message}`);
    }

    const appErrors = (applicationResult.data ?? []).map((row: any) => ({
      ...row,
      service: row.service,
      error_type: row.error_type,
      message: row.message,
    }));
    const marketErrors = (marketResult.data ?? []).map((row: any) => ({
      id: row.id,
      service: "market_data" as const,
      severity: "error" as const,
      user_id: null,
      request_id: null,
      provider: row.provider,
      error_type: row.status_code ? `HTTP ${row.status_code}` : "Provider failure",
      message: row.error ?? "Market data provider returned an unsuccessful result.",
      resolved_at: null,
      created_at: row.created_at,
    }));

    return [...appErrors, ...marketErrors]
      .sort((left, right) => right.created_at.localeCompare(left.created_at))
      .slice(0, 100);
  });

export const resolveAdminError = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adminDb = supabaseAdmin as unknown as { from: (table: string) => any };
    const { data: row, error } = await adminDb
      .from("application_error_logs" as never)
      .update({ resolved_at: new Date().toISOString() })
      .eq("id", data.id)
      .is("resolved_at", null)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new Error(`Could not resolve application error: ${error.message}`);
    }
    if (!row) {
      throw new Error("The application error was not found or is already resolved.");
    }
    const { error: auditError } = await supabaseAdmin.from("admin_audit_log").insert({
      admin_id: context.userId,
      action: "application_error_resolved",
      detail: { error_id: data.id, result: "success" },
    });
    if (auditError) {
      throw new Error(`Error resolved, but audit logging failed: ${auditError.message}`);
    }
    return { ok: true };
  });

const noticeInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(1000),
    severity: z.enum(["info", "warning", "error", "maintenance"]),
    enabled: z.boolean(),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
  })
  .refine(
    ({ startsAt, endsAt }) =>
      !startsAt || !endsAt || new Date(endsAt).getTime() > new Date(startsAt).getTime(),
    { message: "The end time must be after the start time.", path: ["endsAt"] },
  );

export type PolishedAdminNoticeCopy = {
  title: string;
  message: string;
  source: "groq" | "formatter";
  usedFallback: boolean;
  fallbackReason?: string;
};

const ADMIN_GROQ_MODELS = [
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
] as const;

function sanitizeServerSecret(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/^["']|["']$/g, "").trim();
  return trimmed || null;
}

function readServerGroqKey(): string | null {
  const fromProcess =
    sanitizeServerSecret(process.env["GROQ_API_KEY"]) ??
    sanitizeServerSecret(process.env["GROQ_SPRAY_API_KEY"]);
  if (fromProcess) return fromProcess;

  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  if (metaEnv) {
    const fromMeta =
      sanitizeServerSecret(metaEnv["GROQ_API_KEY"]) ??
      sanitizeServerSecret(metaEnv["GROQ_SPRAY_API_KEY"]);
    if (fromMeta) return fromMeta;
  }

  return null;
}

async function callAdminGroqJson(input: {
  logTag: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<
  | { ok: true; parsed: Record<string, unknown>; model: string }
  | { ok: false; reason: string }
> {
  const groqApiKey = readServerGroqKey();
  if (!groqApiKey) {
    console.warn(
      `[${input.logTag}] GROQ_API_KEY is missing from server runtime env; using local formatter fallback.`,
    );
    return { ok: false, reason: "GROQ_API_KEY missing" };
  }

  let lastReason = "Groq request failed";
  for (const model of ADMIN_GROQ_MODELS) {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqApiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          model,
          temperature: input.temperature ?? 0.2,
          max_tokens: input.maxTokens ?? 512,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: input.systemPrompt },
            { role: "user", content: input.userPrompt },
          ],
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        lastReason = `Groq HTTP ${response.status}`;
        console.warn(
          `[${input.logTag}] Groq model ${model} returned HTTP ${response.status}: ${errBody.slice(0, 180)}`,
        );
        // On auth failure, retrying other models will not succeed.
        if (response.status === 401 || response.status === 403) {
          return { ok: false, reason: lastReason };
        }
        continue;
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content?.trim() ?? "";
      const cleaned = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const jsonMatch = /\{[\s\S]*\}/.exec(cleaned);
      if (!jsonMatch) {
        lastReason = "Invalid AI response format";
        console.warn(`[${input.logTag}] Model ${model} returned non-JSON content; trying next.`);
        continue;
      }

      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      return { ok: true, parsed, model };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      lastReason = "Groq request failed";
      console.warn(`[${input.logTag}] Groq model ${model} request failed: ${errMsg}`);
    }
  }

  return { ok: false, reason: lastReason };
}

const COMMON_NOTICE_TYPOS: ReadonlyArray<[RegExp, string]> = [
  [/\b(?:availabble|avalable|availble|avaiable|avilable|availabe)\b/gi, "available"],
  [/\b(?:upadte|updte|updt|updae|updaet|upadate)\b/gi, "update"],
  [/\b(?:upadted|updted|updaetd)\b/gi, "updated"],
  [/\b(?:maintanance|maintnance|maintenence|maintainance|maintainence)\b/gi, "maintenance"],
  [/\b(?:instal|instll|instaal)\b/gi, "install"],
  [/\b(?:pleae|pleas|plz|pls)\b/gi, "please"],
  [/\b(?:websit|webiste|wbsite)\b/gi, "website"],
  [/\b(?:problm|probelm|prblm)\b/gi, "problem"],
  [/\b(?:fixng|fixin)\b/gi, "fixing"],
  [/\b(?:tnight|tonite)\b/gi, "tonight"],
  [/\b(?:tmrw|tomorow|tommorow)\b/gi, "tomorrow"],
  [/\b(?:immediatly|imediately)\b/gi, "immediately"],
  [/\b(?:temporarly|temprarily|temporaly)\b/gi, "temporarily"],
  [/\b(?:unavailble|unavalable|unavailabble)\b/gi, "unavailable"],
  [/\b(?:notificaton|notfication)\b/gi, "notification"],
  [/\b(?:schems|schmes)\b/gi, "schemes"],
  [/\b(?:wether|weathr)\b/gi, "weather"],
  [/\b(?:markts|makrets)\b/gi, "markets"],
  [/\b(?:refrsh|refesh)\b/gi, "refresh"],
  [/\b(?:verion|verson|versn)\b/gi, "version"],
  [/\b(?:downlod|dowload)\b/gi, "download"],
  [/\b(?:servce|serivce)\b/gi, "service"],
  [/\b(?:inconvenince|inconvience)\b/gi, "inconvenience"],
  [/\b(?:sory|srry)\b/gi, "sorry"],
  [/\b(?:thnks|thx)\b/gi, "thanks"],
  [/\btil\b/gi, "until"],
  [/\bmsg\b/gi, "message"],
];

function fixCommonNoticeTypos(text: string): string {
  let result = text.replace(/\s+/g, " ").trim();
  for (const [pattern, replacement] of COMMON_NOTICE_TYPOS) {
    result = result.replace(pattern, (matched) =>
      matched[0] && matched[0] === matched[0].toUpperCase() && matched[0] !== matched[0].toLowerCase()
        ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
        : replacement,
    );
  }
  return result;
}

function toTitleCasePhrase(phrase: string): string {
  const minor = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "or", "the", "to"]);
  return phrase
    .split(/\s+/)
    .filter(Boolean)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && minor.has(lower)) return lower;
      return word.replace(/^[a-z]/, (c) => c.toUpperCase());
    })
    .join(" ");
}

function buildConciseFallbackTitle(
  rawTitle: string,
  rawBody: string,
  severity?: "info" | "warning" | "error" | "maintenance",
): string {
  const cleanTitle = fixCommonNoticeTypos(rawTitle).replace(/[.!?।]+$/g, "").trim();
  const cleanBody = fixCommonNoticeTypos(rawBody).replace(/[.!?।]+$/g, "").trim();
  const lower = `${cleanTitle} ${cleanBody}`.toLowerCase();

  // Domain-specific concise headlines first (especially for short drafts).
  if (/\b(?:new\s+)?(?:app\s+|website\s+)?update\s+available\b|\bnew\s+(?:app\s+)?(?:update|version)\b|\binstall\s+(?:the\s+)?(?:latest\s+)?update\b/i.test(lower)) {
    return "New Update Available";
  }
  if (/onion|कांदा|प्याज/.test(lower) && /rate|price|mandi|भाव|दर|मंडी/.test(lower)) {
    return "Onion Price Update";
  }
  if (/mandi|market|price|rate|apmc|बाजार|भाव|मंडी/.test(lower)) {
    return "Market Price Update";
  }
  if (/weather|rain|storm|wind|हवामान|पाऊस|मौसम|बारिश/.test(lower)) {
    return "Weather Advisory Update";
  }
  if (/scheme|subsidy|योजना|अनुदान|सब्सिडी/.test(lower)) {
    return "Government Scheme Update";
  }
  if (/diagnos|disease|crop|pest|रोग|कीड|निदान/.test(lower)) {
    return "Crop Care Update";
  }
  if (/maintenance|देखभाल/.test(lower)) {
    return "Scheduled Maintenance Notice";
  }

  if (cleanTitle) {
    const words = cleanTitle.split(/\s+/).filter(Boolean);
    if (
      words.length >= 2 &&
      words.length <= 6 &&
      cleanTitle.length <= 56 &&
      cleanTitle.toLowerCase() !== cleanBody.toLowerCase()
    ) {
      return toTitleCasePhrase(cleanTitle);
    }
    if (words.length > 6) {
      return toTitleCasePhrase(words.slice(0, 5).join(" ")).slice(0, 56);
    }
  }

  if (/sync|fix|down|server|issue|problem|update|अपडेट/.test(lower)) {
    return severity === "maintenance" ? "Scheduled Service Update" : "Service Status Update";
  }

  // Extract up to 4 meaningful words from the draft (never copying the whole sentence).
  const stopWords = new Set([
    "the",
    "a",
    "an",
    "is",
    "are",
    "was",
    "were",
    "be",
    "to",
    "for",
    "of",
    "in",
    "on",
    "at",
    "we",
    "you",
    "our",
    "your",
    "this",
    "that",
    "please",
    "kindly",
    "hai",
    "he",
    "ho",
    "ka",
    "ki",
    "ke",
  ]);
  const tokens = cleanBody
    .replace(/[.!?।,:;()[\]"]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const meaningful = tokens.filter((w) => !stopWords.has(w.toLowerCase())).slice(0, 4);
  if (meaningful.length >= 2 && meaningful.length < tokens.length) {
    return toTitleCasePhrase(meaningful.join(" ")).slice(0, 56);
  }

  if (severity === "maintenance") return "Scheduled Maintenance Notice";
  if (severity === "error") return "Urgent Service Notice";
  if (severity === "warning") return "Important Notice";
  return "MarketMitra Update";
}

function formatDeterministicNoticeCopy(
  input: {
    title?: string | undefined;
    message?: string | undefined;
    severity?: "info" | "warning" | "error" | "maintenance" | undefined;
  },
  fallbackReason: string,
): PolishedAdminNoticeCopy {
  const fixedTitle = fixCommonNoticeTypos(input.title ?? "");
  const fixedBody = fixCommonNoticeTypos(input.message ?? "");
  const baseBody = fixedBody || fixedTitle;
  const hasDevanagari = /[\u0900-\u097F]/.test(baseBody);
  const lower = baseBody.toLowerCase();
  const wordCount = baseBody.split(/\s+/).filter(Boolean).length;

  let title = buildConciseFallbackTitle(fixedTitle, baseBody, input.severity);

  // Extract any timeframe phrase mentioned by the admin so we preserve it honestly.
  const etaMatch =
    /\b(?:until|by|till)\s+(?:tonight|today(?:\s+evening)?|tomorrow(?:\s+morning)?|evening|morning|afternoon|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i.exec(
      baseBody,
    );
  const etaSuffix = etaMatch
    ? ` We expect everything to be ready ${etaMatch[0].toLowerCase().replace(/^till\b/, "by")}.`
    : "";

  let message = baseBody
    .replace(/\s+([.,!?।])/g, "$1")
    .replace(/([.,!?]){2,}/g, "$1")
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`)
    .trim();

  // Expand short telegraphic drafts into polite, complete farmer-friendly notices.
  if (!hasDevanagari && wordCount <= 6) {
    if (/\b(?:new\s+)?(?:app\s+|website\s+)?update\s+available\b|\bnew\s+(?:app\s+)?(?:update|version)\b|\binstall\s+(?:the\s+)?(?:latest\s+)?update\b/i.test(lower)) {
      title = "New Update Available";
      message =
        "A new update is now available on MarketMitra. Please refresh or install the latest version for the best experience.";
    } else if (/\b(?:maintenance|server\s+down|under\s+update|fixing)\b/i.test(lower)) {
      message = `MarketMitra is undergoing a brief maintenance update to keep your information accurate.${etaSuffix || " Please check back shortly."}`;
    } else if (/\b(?:onion|mandi|market|price|rate)\b/i.test(lower)) {
      const subject = message.replace(/[.!?]+$/, "");
      message = `${subject}. Open Markets to check the latest verified mandi rates.${etaSuffix}`;
    } else if (/\b(?:weather|rain|storm|wind)\b/i.test(lower)) {
      const subject = message.replace(/[.!?]+$/, "");
      message = `${subject}. Please check the Weather section for your local forecast.`;
    } else if (/\b(?:scheme|subsidy)\b/i.test(lower)) {
      const subject = message.replace(/[.!?]+$/, "");
      message = `${subject}. Visit Government Schemes to review the updated details.`;
    }
  }

  if (message && !/[.!?।]$/.test(message)) {
    message = hasDevanagari ? `${message}।` : `${message}.`;
  }

  // Final guarantee: Title and Message are never identical.
  const normTitle = title.replace(/[.!?।]+$/g, "").trim().toLowerCase();
  const normMessage = message.replace(/[.!?।]+$/g, "").trim().toLowerCase();
  if (normTitle === normMessage) {
    if (hasDevanagari) {
      title =
        input.severity === "maintenance"
          ? "देखभाल सूचना"
          : input.severity === "warning" || input.severity === "error"
            ? "महत्त्वाची सूचना"
            : "MarketMitra अपडेट";
      message = `${baseBody.replace(/[।.!?]+$/, "")}। अधिक माहितीसाठी MarketMitra तपासा।`;
    } else {
      const cleanClause = message.replace(/[.!?]+$/, "");
      message = `${cleanClause}. Please check MarketMitra for the latest details.`;
    }
  }

  return {
    title: title.slice(0, 80),
    message: message.slice(0, 480),
    source: "formatter",
    usedFallback: true,
    fallbackReason,
  };
}

/**
 * Polish an admin's rough notice draft (English, Hinglish, or Marathi) into
 * a short, punchy Title (3-6 words) and a clear, corrected farmer-friendly Message.
 * Calls Groq directly via fetch when GROQ_API_KEY is configured, with smart fallback.
 */
export const polishAdminNotice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        title: z.string().trim().max(160).optional(),
        message: z.string().trim().max(860).optional(),
        severity: z.enum(["info", "warning", "error", "maintenance"]).default("info"),
      })
      .refine(
        (val) => (val.title ?? "").trim().length + (val.message ?? "").trim().length >= 2,
        { message: "Enter a short draft in Title or Message first." },
      )
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PolishedAdminNoticeCopy> => {
    await assertAdmin(context.supabase as never, context.userId);

    const rawCombined = (data.message?.trim() || data.title?.trim() || "").toLowerCase();

    const groqResult = await callAdminGroqJson({
      logTag: "polishAdminNotice",
      temperature: 0.25,
      maxTokens: 560,
      systemPrompt:
        "You are an editor for MarketMitra, an Indian agricultural app for farmers.\n" +
        "Rewrite the admin's rough draft (which may contain typos, broken grammar, shorthand, Hinglish, or Marathi) into a polished in-app notice.\n" +
        "Strict rules:\n" +
        "1. Fix ALL spelling, grammar, capitalization, and phrasing mistakes.\n" +
        "2. Language: If the draft is written in Devanagari Marathi, output clean natural Marathi. Otherwise (English or Hinglish/Romanized), output crisp, polite, everyday English.\n" +
        '3. Return ONLY a JSON object with exact keys "title" and "message".\n' +
        '4. "title": A short, punchy 3 to 6 word headline (max 56 characters). NEVER copy the full message sentence into the title. No trailing period, no emojis.\n' +
        '5. "message": 1 to 2 clear, polite, farmer-friendly sentences with proper capitalization and punctuation (max 320 characters). No emojis, no robotic buzzwords, no AI clichés.\n' +
        "6. NEVER echo the rough input verbatim. Preserve exact crops, places, dates, or timelines mentioned in the draft without inventing new facts.",
      userPrompt:
        `Severity: ${data.severity}\n` +
        `Rough title: ${data.title?.trim() || "(none)"}\n` +
        `Rough message: ${data.message?.trim() || "(none)"}\n` +
        "Rewrite into clean JSON { title, message }.",
    });

    if (!groqResult.ok) {
      return formatDeterministicNoticeCopy(data, groqResult.reason);
    }

    let title =
      typeof groqResult.parsed["title"] === "string"
        ? groqResult.parsed["title"].replace(/\s+/g, " ").trim()
        : "";
    const message =
      typeof groqResult.parsed["message"] === "string"
        ? groqResult.parsed["message"].replace(/\s+/g, " ").trim()
        : "";

    if (!title || !message) {
      console.warn("[polishAdminNotice] Groq JSON missing title or message; using fallback.");
      return formatDeterministicNoticeCopy(data, "Incomplete AI response");
    }

    // Enforce concise headline: never duplicate the full message into the title.
    title = title.replace(/[.!?।]+$/g, "").trim();
    const titleWords = title.split(/\s+/).filter(Boolean);
    if (
      title.toLowerCase() === message.replace(/[.!?।]+$/g, "").trim().toLowerCase() ||
      titleWords.length > 8 ||
      title.length > 68
    ) {
      title = buildConciseFallbackTitle(title, message, data.severity);
    }

    // Guard against verbatim echo of a broken/raw input string.
    if (
      rawCombined.length >= 12 &&
      message.toLowerCase() === rawCombined &&
      title.toLowerCase() === rawCombined
    ) {
      console.warn("[polishAdminNotice] Groq echoed raw draft verbatim; applying local polish.");
      return formatDeterministicNoticeCopy(data, "Echoed raw draft");
    }

    return {
      title: title.slice(0, 80),
      message: message.slice(0, 800),
      source: "groq",
      usedFallback: false,
    };
  });

export const saveAdminNotice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => noticeInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ id: string; notice: AdminNotice }> => {
    await assertAdmin(context.supabase as never, context.userId);
    const adminDb = await getNoticeDbClient(context.supabase);
    const values = {
      title: data.title,
      message: data.message,
      severity: data.severity,
      enabled: data.enabled,
      starts_at: data.startsAt,
      ends_at: data.endsAt,
      updated_by: context.userId,
    };
    const selectColumns =
      "id,title,message,severity,enabled,starts_at,ends_at,created_at,updated_at,archived_at";
    const result = data.id
      ? await adminDb
          .from("system_notices")
          .update(values)
          .eq("id", data.id)
          .is("archived_at", null)
          .select(selectColumns)
          .maybeSingle()
      : await adminDb
          .from("system_notices")
          .insert({ ...values, created_by: context.userId })
          .select(selectColumns)
          .single();

    if (result.error) {
      throw new Error(`Could not save the system notice: ${result.error.message}`);
    }
    if (!result.data) {
      throw new Error("The system notice could not be found or was already deleted.");
    }

    await recordAdminAuditBestEffort(
      context.userId,
      data.id ? "notice_updated" : "notice_created",
      {
        notice_id: result.data.id,
        severity: data.severity,
        enabled: data.enabled,
        result: "success",
      },
    );

    return {
      id: result.data.id as string,
      notice: result.data as AdminNotice,
    };
  });

export const endAdminNotice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true; notice: AdminNotice }> => {
    await assertAdmin(context.supabase as never, context.userId);
    const adminDb = await getNoticeDbClient(context.supabase);

    const existing = await adminDb
      .from("system_notices")
      .select("id,starts_at")
      .eq("id", data.id)
      .is("archived_at", null)
      .maybeSingle();

    if (existing.error) {
      throw new Error(`Could not locate the system notice: ${existing.error.message}`);
    }
    if (!existing.data) {
      throw new Error("The system notice could not be found.");
    }

    const nowIso = new Date().toISOString();
    const startsAt = existing.data.starts_at as string | null;
    const safeEndsAt =
      startsAt && Date.parse(startsAt) >= Date.parse(nowIso) ? null : nowIso;

    const { data: updated, error } = await adminDb
      .from("system_notices")
      .update({
        enabled: false,
        ends_at: safeEndsAt,
        updated_by: context.userId,
      })
      .eq("id", data.id)
      .is("archived_at", null)
      .select(
        "id,title,message,severity,enabled,starts_at,ends_at,created_at,updated_at,archived_at",
      )
      .maybeSingle();

    if (error) {
      throw new Error(`Could not end the system notice: ${error.message}`);
    }
    if (!updated) {
      throw new Error("The system notice could not be found.");
    }

    await recordAdminAuditBestEffort(context.userId, "notice_ended", {
      notice_id: data.id,
      result: "success",
    });

    return { ok: true, notice: updated as AdminNotice };
  });

export const archiveAdminNotice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const adminDb = await getNoticeDbClient(context.supabase);
    const { data: notice, error } = await adminDb
      .from("system_notices")
      .update({
        enabled: false,
        archived_at: new Date().toISOString(),
        updated_by: context.userId,
      })
      .eq("id", data.id)
      .is("archived_at", null)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new Error(`Could not delete the system notice: ${error.message}`);
    }
    if (!notice) {
      throw new Error("The system notice could not be found.");
    }

    await recordAdminAuditBestEffort(context.userId, "notice_archived", {
      notice_id: data.id,
      result: "success",
    });

    return { ok: true };
  });
