/**
 * Zero-migration structured payload codecs for feature_flags.maintenance_message
 * and system_notices.message. Both remain 100% backwards-compatible with plain text.
 */

const MAINTENANCE_PREFIX = "MM_MAINT_V1:";

export type MaintenanceCopyPayload = {
  title: string | null;
  subheading: string | null;
  detail: string | null;
};

export function serializeMaintenanceMessage(input: {
  title?: string | null;
  subheading?: string | null;
  detail?: string | null;
}): string | null {
  const title = input.title?.trim() || "";
  const subheading = input.subheading?.trim() || "";
  const detail = input.detail?.trim() || "";

  if (!title && !subheading && !detail) return null;
  if (!title && !subheading) return detail;

  return `${MAINTENANCE_PREFIX}${JSON.stringify({
    ...(title ? { title } : {}),
    ...(subheading ? { subheading } : {}),
    ...(detail ? { detail } : {}),
  })}`;
}

export function parseMaintenanceMessage(
  rawMessage: string | null | undefined,
  fallbackReason?: string | null,
): MaintenanceCopyPayload {
  const trimmed = rawMessage?.trim() ?? "";
  if (trimmed.startsWith(MAINTENANCE_PREFIX)) {
    try {
      const parsed = JSON.parse(trimmed.slice(MAINTENANCE_PREFIX.length)) as {
        title?: unknown;
        subheading?: unknown;
        detail?: unknown;
      };
      const title =
        typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : null;
      const subheading =
        typeof parsed.subheading === "string" && parsed.subheading.trim()
          ? parsed.subheading.trim()
          : fallbackReason?.trim() || null;
      const detail =
        typeof parsed.detail === "string" && parsed.detail.trim() ? parsed.detail.trim() : null;
      return { title, subheading, detail };
    } catch {
      // Fall through to plain text handling if JSON is malformed.
    }
  }

  return {
    title: null,
    subheading: fallbackReason?.trim() || null,
    detail: trimmed || null,
  };
}

/* ----------------------------------------------------- System Notice Action */

const NOTICE_ACTION_REGEX = /\n?\[\[action:([^|\]]+?)(?:\|([^\]]*))?\]\]\s*$/;

export type ParsedNoticeContent = {
  body: string;
  actionUrl: string | null;
  actionLabel: string | null;
};

export function sanitizeNoticeActionUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function serializeNoticeContent(input: {
  body: string;
  actionUrl?: string | null;
  actionLabel?: string | null;
}): string {
  const body = input.body.trim();
  const safeUrl = sanitizeNoticeActionUrl(input.actionUrl);
  if (!safeUrl) return body;

  const cleanLabel = (input.actionLabel ?? "").replace(/[|\]]/g, "").trim();
  const tag = cleanLabel ? `[[action:${safeUrl}|${cleanLabel}]]` : `[[action:${safeUrl}]]`;
  const maxBodyLen = Math.max(1, 1000 - tag.length - 1);
  const clippedBody = body.length > maxBodyLen ? body.slice(0, maxBodyLen).trimEnd() : body;
  return `${clippedBody}\n${tag}`;
}

export function parseNoticeContent(rawMessage: string): ParsedNoticeContent {
  const match = NOTICE_ACTION_REGEX.exec(rawMessage);
  if (match) {
    const body = rawMessage.slice(0, match.index).trim();
    const safeUrl = sanitizeNoticeActionUrl(match[1]);
    const label = match[2]?.trim() || null;
    return {
      body,
      actionUrl: safeUrl,
      actionLabel: safeUrl ? label || "Open" : null,
    };
  }

  const inlineUrl = /https?:\/\/[^\s<>"')]+/i.exec(rawMessage)?.[0];
  const safeInline = sanitizeNoticeActionUrl(inlineUrl);
  return {
    body: rawMessage.trim(),
    actionUrl: safeInline,
    actionLabel: safeInline ? "Open" : null,
  };
}

/* ------------------------------------------- Feedback Reply Admin Payload */

const FEEDBACK_REPLY_PREFIX = "MM_FBR_V1:";

export type FeedbackAdminPayload = {
  internalNotes: string | null;
  replyText: string | null;
  repliedAt: string | null;
  seenAt: string | null;
  notifiedAt: string | null;
};

export function parseFeedbackAdminPayload(
  rawAdminNotes: string | null | undefined,
): FeedbackAdminPayload {
  const trimmed = rawAdminNotes?.trim() ?? "";
  if (trimmed.startsWith(FEEDBACK_REPLY_PREFIX)) {
    try {
      const parsed = JSON.parse(trimmed.slice(FEEDBACK_REPLY_PREFIX.length)) as {
        internalNotes?: unknown;
        replyText?: unknown;
        repliedAt?: unknown;
        seenAt?: unknown;
        notifiedAt?: unknown;
      };
      return {
        internalNotes:
          typeof parsed.internalNotes === "string" && parsed.internalNotes.trim()
            ? parsed.internalNotes.trim()
            : null,
        replyText:
          typeof parsed.replyText === "string" && parsed.replyText.trim()
            ? parsed.replyText.trim()
            : null,
        repliedAt:
          typeof parsed.repliedAt === "string" && parsed.repliedAt.trim()
            ? parsed.repliedAt.trim()
            : null,
        seenAt:
          typeof parsed.seenAt === "string" && parsed.seenAt.trim()
            ? parsed.seenAt.trim()
            : null,
        notifiedAt:
          typeof parsed.notifiedAt === "string" && parsed.notifiedAt.trim()
            ? parsed.notifiedAt.trim()
            : null,
      };
    } catch {
      // Fall back to plain internal note if JSON was corrupted.
    }
  }

  return {
    internalNotes: trimmed || null,
    replyText: null,
    repliedAt: null,
    seenAt: null,
    notifiedAt: null,
  };
}

export function serializeFeedbackAdminPayload(
  payload: FeedbackAdminPayload,
): string | null {
  const internalNotes = payload.internalNotes?.trim() || null;
  const replyText = payload.replyText?.trim() || null;
  const repliedAt = replyText ? payload.repliedAt ?? new Date().toISOString() : null;
  const seenAt = replyText ? payload.seenAt ?? null : null;
  const notifiedAt = replyText ? payload.notifiedAt ?? null : null;

  if (!replyText && !internalNotes) return null;
  if (!replyText) return internalNotes;

  const serialized = `${FEEDBACK_REPLY_PREFIX}${JSON.stringify({
    ...(internalNotes ? { internalNotes } : {}),
    replyText,
    repliedAt,
    ...(seenAt ? { seenAt } : {}),
    ...(notifiedAt ? { notifiedAt } : {}),
  })}`;

  return serialized.slice(0, 4000);
}
