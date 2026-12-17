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
