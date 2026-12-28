import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bell,
  Edit3,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  StopCircle,
  Trash2,
  Wand2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  ConfirmModal,
  EmptyState,
  SkeletonBlock,
  StatusPill,
  type StatusTone,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import {
  parseNoticeContent,
  sanitizeNoticeActionUrl,
  serializeNoticeContent,
} from "@/lib/admin-content-payloads";
import {
  archiveAdminNotice,
  endAdminNotice,
  getAdminNotices,
  polishAdminNotice,
  saveAdminNotice,
  type AdminNotice,
} from "@/lib/admin.functions";

type Severity = AdminNotice["severity"];
type NoticeDraft = {
  id?: string;
  title: string;
  body: string;
  actionUrl: string;
  actionLabel: string;
  severity: Severity;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
};

const QUICK_ROUTES = [
  { label: "Markets", path: "/crops" },
  { label: "Weather", path: "/weather" },
  { label: "Schemes", path: "/schemes" },
  { label: "Diagnose", path: "/diagnose" },
  { label: "Mitra Link", path: "/link" },
] as const;

const emptyDraft: NoticeDraft = {
  title: "",
  body: "",
  actionUrl: "",
  actionLabel: "Open",
  severity: "info",
  enabled: true,
  startsAt: "",
  endsAt: "",
};

function severityTone(severity: Severity): StatusTone {
  switch (severity) {
    case "error":
      return "danger";
    case "warning":
    case "maintenance":
      return "warning";
    default:
      return "info";
  }
}

function getNoticeLifecycle(notice: AdminNotice): {
  state: "live" | "scheduled" | "ended" | "draft";
  label: string;
  tone: StatusTone;
} {
  const now = Date.now();
  const startsMs = notice.starts_at ? Date.parse(notice.starts_at) : -Infinity;
  const endsMs = notice.ends_at ? Date.parse(notice.ends_at) : Infinity;

  if (!notice.enabled) {
    if (notice.ends_at && Number.isFinite(endsMs) && endsMs <= now) {
      return { state: "ended", label: "Ended", tone: "neutral" };
    }
    return { state: "draft", label: "Paused / Draft", tone: "neutral" };
  }
  if (Number.isFinite(endsMs) && endsMs <= now) {
    return { state: "ended", label: "Ended", tone: "neutral" };
  }
  if (Number.isFinite(startsMs) && startsMs > now) {
    return { state: "scheduled", label: "Scheduled", tone: "info" };
  }
  return { state: "live", label: "Live", tone: "success" };
}

export function AdminNotices() {
  const queryClient = useQueryClient();
  const loadNotices = useServerFn(getAdminNotices);
  const saveNotice = useServerFn(saveAdminNotice);
  const polishNoticeFn = useServerFn(polishAdminNotice);
  const endNoticeFn = useServerFn(endAdminNotice);
  const archiveNotice = useServerFn(archiveAdminNotice);
  const [draft, setDraft] = useState<NoticeDraft>(emptyDraft);
  const [pendingDelete, setPendingDelete] = useState<AdminNotice | null>(null);

  const notices = useQuery({
    queryKey: ["admin", "notices"],
    queryFn: () => loadNotices(),
    retry: false,
  });

  const syncCaches = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin", "notices"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] }),
      queryClient.invalidateQueries({ queryKey: ["system-notices"] }),
    ]);
  };

  const save = useMutation({
    mutationFn: (vars: {
      id?: string;
      title: string;
      message: string;
      severity: Severity;
      enabled: boolean;
      startsAt: string | null;
      endsAt: string | null;
    }) => saveNotice({ data: vars }),
    onSuccess: async (result, vars) => {
      queryClient.setQueryData<AdminNotice[]>(["admin", "notices"], (prev) => {
        const current = prev ?? [];
        const withoutSaved = current.filter((item) => item.id !== result.notice.id);
        return [result.notice, ...withoutSaved];
      });
      toast.success(vars.id ? "System notice updated." : "System notice created.");
      setDraft(emptyDraft);
      await syncCaches();
    },
    onError: (error) => toast.error(error.message || "Could not save system notice."),
  });

  const endNotice = useMutation({
    mutationFn: (id: string) => endNoticeFn({ data: { id } }),
    onSuccess: async (result) => {
      queryClient.setQueryData<AdminNotice[]>(["admin", "notices"], (prev) =>
        (prev ?? []).map((item) => (item.id === result.notice.id ? result.notice : item)),
      );
      toast.success("Notice ended. Users will no longer see this popup.");
      await syncCaches();
    },
    onError: (error) => toast.error(error.message || "Could not end notice."),
  });

  const polish = useMutation({
    mutationFn: (vars: { title?: string; message?: string; severity: Severity }) =>
      polishNoticeFn({ data: vars }),
    onSuccess: (polished) => {
      setDraft((prev) => ({
        ...prev,
        title: polished.title,
        body: polished.message,
      }));
      if (polished.usedFallback) {
        const reason =
          polished.fallbackReason === "GROQ_API_KEY missing"
            ? "AI key unavailable"
            : polished.fallbackReason || "AI service unavailable";
        toast.info(`Formatted locally (${reason}). Review or edit before publishing.`);
      } else {
        toast.success("Notice polished. Review or edit before publishing.");
      }
    },
    onError: (error) => toast.error(error.message || "Could not polish notice text."),
  });

  const archive = useMutation({
    mutationFn: (id: string) => archiveNotice({ data: { id } }),
    onSuccess: async (_res, deletedId) => {
      queryClient.setQueryData<AdminNotice[]>(["admin", "notices"], (prev) =>
        (prev ?? []).filter((item) => item.id !== deletedId),
      );
      setPendingDelete(null);
      toast.success("System notice deleted.");
      if (draft.id === deletedId) setDraft(emptyDraft);
      await syncCaches();
    },
    onError: (error) => toast.error(error.message || "Could not delete notice."),
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title || !body) {
      toast.error("Please enter both a title and a message.");
      return;
    }

    if (draft.actionUrl.trim() && !sanitizeNoticeActionUrl(draft.actionUrl)) {
      toast.error("Action link must start with / (e.g. /crops) or https://");
      return;
    }

    const startsIso = toIso(draft.startsAt);
    let endsIso = toIso(draft.endsAt);

    if (draft.startsAt && !startsIso) {
      toast.error("Start date/time is invalid.");
      return;
    }
    if (draft.endsAt && !endsIso) {
      toast.error("End date/time is invalid.");
      return;
    }
    if (startsIso && endsIso && Date.parse(endsIso) <= Date.parse(startsIso)) {
      toast.error("End time must be after start time.");
      return;
    }

    // If re-publishing an ended notice whose end time is already in the past, clear stale end time.
    if (draft.enabled && endsIso && Date.parse(endsIso) <= Date.now()) {
      endsIso = null;
    }

    const serializedMessage = serializeNoticeContent({
      body,
      actionUrl: draft.actionUrl,
      actionLabel: draft.actionLabel,
    });

    save.mutate({
      ...(draft.id ? { id: draft.id } : {}),
      title,
      message: serializedMessage,
      severity: draft.severity,
      enabled: draft.enabled,
      startsAt: startsIso,
      endsAt: endsIso,
    });
  };

  const edit = (notice: AdminNotice) => {
    const parsed = parseNoticeContent(notice.message);
    setDraft({
      id: notice.id,
      title: notice.title,
      body: parsed.body,
      actionUrl: parsed.actionUrl ?? "",
      actionLabel: parsed.actionLabel ?? "Open",
      severity: notice.severity,
      enabled: notice.enabled,
      startsAt: toLocalInput(notice.starts_at),
      endsAt: toLocalInput(notice.ends_at),
    });
  };

  const liveCount = (notices.data ?? []).filter(
    (item) => getNoticeLifecycle(item).state === "live",
  ).length;

  return (
    <AdminCard
      title="System Notices"
      subtitle="Active notices appear as a floating bell popup when farmers open the app, until ended or deleted."
      icon={<Bell className="size-4" />}
      action={
        <div className="flex items-center gap-2">
          {notices.data && (
            <StatusPill
              label={`${liveCount} live`}
              tone={liveCount > 0 ? "success" : "neutral"}
              dot={liveCount > 0}
            />
          )}
          <button
            type="button"
            onClick={() => void notices.refetch()}
            disabled={notices.isFetching}
            className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
            aria-label="Refresh notices"
          >
            <RefreshCw className={`size-3.5 ${notices.isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
      }
    >
      <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-2">
        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Title
          </span>
          <input
            required
            maxLength={120}
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            placeholder="e.g. New onion mandi updates live"
            className="adm-input mt-1 block h-10 w-full rounded-xl px-3 text-xs"
          />
        </label>

        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Severity
          </span>
          <select
            value={draft.severity}
            onChange={(event) => setDraft({ ...draft, severity: event.target.value as Severity })}
            className="adm-input mt-1 block h-10 w-full rounded-xl px-3 text-xs"
          >
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="error">Urgent / Error</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </label>

        <div className="sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="admin-notice-message"
              className="block text-[11px] font-semibold"
              style={{ color: "var(--adm-text-muted)" }}
            >
              Message (type rough notes in English, Hinglish, or Marathi)
            </label>
            <button
              type="button"
              disabled={
                polish.isPending || draft.title.trim().length + draft.body.trim().length < 2
              }
              onClick={() =>
                polish.mutate({
                  title: draft.title.trim(),
                  message: draft.body.trim(),
                  severity: draft.severity,
                })
              }
              className="adm-btn inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-45"
            >
              {polish.isPending ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Wand2 className="size-3" />
              )}
              <span>{polish.isPending ? "Polishing…" : "Polish text"}</span>
            </button>
          </div>
          <textarea
            id="admin-notice-message"
            required
            maxLength={860}
            rows={3}
            value={draft.body}
            onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            placeholder='e.g. "onion mandi rates updated for nashik check crops tab"'
            className="adm-input mt-1.5 block w-full resize-y rounded-xl p-3 text-xs leading-relaxed"
          />
        </div>

        {/* Optional Action Link for the Popup "Open" Pill */}
        <div className="sm:col-span-2">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <label className="block sm:col-span-2">
              <span
                className="flex items-center gap-1 text-[11px] font-semibold"
                style={{ color: "var(--adm-text-muted)" }}
              >
                <Link2 className="size-3" />
                Action link (optional, for Open button)
              </span>
              <input
                type="text"
                maxLength={200}
                value={draft.actionUrl}
                onChange={(event) => setDraft({ ...draft, actionUrl: event.target.value })}
                placeholder="/crops, /weather, /schemes, or https://…"
                className="adm-input mt-1 block h-9 w-full rounded-xl px-3 font-mono text-xs"
              />
            </label>

            <label className="block">
              <span
                className="block text-[11px] font-semibold"
                style={{ color: "var(--adm-text-muted)" }}
              >
                Button label
              </span>
              <input
                type="text"
                maxLength={24}
                value={draft.actionLabel}
                onChange={(event) => setDraft({ ...draft, actionLabel: event.target.value })}
                placeholder="Open"
                className="adm-input mt-1 block h-9 w-full rounded-xl px-3 text-xs"
              />
            </label>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {QUICK_ROUTES.map((route) => (
              <button
                key={route.path}
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    actionUrl: route.path,
                    actionLabel: prev.actionLabel.trim() || "Open",
                  }))
                }
                className="adm-btn rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
              >
                {route.label} ({route.path})
              </button>
            ))}
            {draft.actionUrl && (
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, actionUrl: "" }))}
                className="px-2 py-0.5 text-[10px] font-semibold hover:underline"
                style={{ color: "var(--adm-text-muted)" }}
              >
                Clear link
              </button>
            )}
          </div>
        </div>

        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Starts at (optional)
          </span>
          <input
            type="datetime-local"
            value={draft.startsAt}
            onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })}
            className="adm-input mt-1 block h-10 w-full rounded-xl px-3 text-xs"
          />
        </label>

        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Ends at (optional)
          </span>
          <input
            type="datetime-local"
            value={draft.endsAt}
            onChange={(event) => setDraft({ ...draft, endsAt: event.target.value })}
            className="adm-input mt-1 block h-10 w-full rounded-xl px-3 text-xs"
          />
        </label>

        <label
          className="flex cursor-pointer items-center gap-2.5 text-xs font-medium"
          style={{ color: "var(--adm-text-secondary)" }}
        >
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
            className="size-4 accent-emerald-600"
          />
          <span>Publish immediately (active until ended)</span>
        </label>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {draft.id && (
            <button
              type="button"
              onClick={() => setDraft(emptyDraft)}
              className="adm-btn h-9 rounded-xl px-3.5 text-xs font-semibold"
            >
              Cancel edit
            </button>
          )}
          <button
            type="submit"
            disabled={save.isPending}
            className="adm-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
          >
            {draft.id ? <Save className="size-3.5" /> : <Plus className="size-3.5" />}
            <span>
              {save.isPending ? "Saving…" : draft.id ? "Update notice" : "Publish notice"}
            </span>
          </button>
        </div>
      </form>

      {/* Live Floating Bell Popup Preview */}
      {(draft.title.trim() || draft.body.trim()) && (
        <div
          className="mt-5 rounded-2xl px-4 pt-9 pb-5"
          style={{
            background: "var(--adm-surface-subtle)",
            border: "1px dashed var(--adm-border-strong)",
          }}
        >
          <div
            className="relative mx-auto max-w-xs rounded-[24px] px-5 pt-9 pb-4 text-center shadow-lg"
            style={{
              background: "var(--adm-surface-strong)",
              border: "1px solid var(--adm-border-strong)",
            }}
          >
            <span
              className="absolute -top-6 left-1/2 grid size-12 -translate-x-1/2 place-items-center rounded-full shadow-md"
              style={{
                background: "var(--adm-accent-soft)",
                border: "1px solid var(--adm-accent-border)",
                color: "var(--adm-accent)",
              }}
            >
              <Bell className="size-5" />
            </span>
            <p className="text-sm font-bold" style={{ color: "var(--adm-text)" }}>
              {draft.title.trim() || "Notice title"}
            </p>
            <p
              className="mt-1 whitespace-pre-wrap text-xs leading-relaxed"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              {draft.body.trim() || "Notice message preview"}
            </p>
            <div className="mt-3.5 flex items-center justify-center gap-2">
              {sanitizeNoticeActionUrl(draft.actionUrl) && (
                <span className="adm-btn-primary inline-flex h-8 items-center rounded-full px-4 text-[11px] font-semibold">
                  {draft.actionLabel.trim() || "Open"}
                </span>
              )}
              <span className="adm-btn inline-flex h-8 items-center rounded-full px-4 text-[11px] font-semibold">
                Close
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Active & Scheduled Notices List */}
      <div className="mt-5 pt-4" style={{ borderTop: "1px solid var(--adm-border)" }}>
        <h3
          className="mb-3 text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--adm-text-muted)" }}
        >
          Active & Scheduled Notices
        </h3>

        {notices.isLoading ? (
          <SkeletonBlock rows={3} />
        ) : notices.isError ? (
          <p
            role="alert"
            className="rounded-xl p-3 text-xs font-medium"
            style={{
              background: "var(--adm-danger-soft)",
              color: "var(--adm-danger)",
            }}
          >
            Failed to load notices: {notices.error.message}
          </p>
        ) : !notices.data?.length ? (
          <EmptyState
            icon={<Bell className="size-5" />}
            title="No active notices"
            description="Create a notice above to display a floating popup when farmers open the app."
          />
        ) : (
          <ul className="space-y-2.5">
            {notices.data.map((notice) => {
              const parsed = parseNoticeContent(notice.message);
              const lifecycle = getNoticeLifecycle(notice);
              const canEnd = lifecycle.state === "live" || lifecycle.state === "scheduled";

              return (
                <li
                  key={notice.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl p-3.5"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill
                        label={lifecycle.label}
                        tone={lifecycle.tone}
                        dot={lifecycle.state === "live"}
                      />
                      <StatusPill label={notice.severity} tone={severityTone(notice.severity)} />
                      {parsed.actionUrl && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px]"
                          style={{
                            background: "var(--adm-surface-strong)",
                            border: "1px solid var(--adm-border)",
                            color: "var(--adm-text-secondary)",
                          }}
                        >
                          <ExternalLink className="size-2.5" />
                          {parsed.actionUrl}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold" style={{ color: "var(--adm-text)" }}>
                      {notice.title}
                    </p>
                    <p
                      className="mt-1 line-clamp-2 text-xs leading-relaxed"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {parsed.body}
                    </p>
                    <p
                      className="mt-1.5 font-mono text-[10px]"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      Starts:{" "}
                      {notice.starts_at ? formatAdminDateTime(notice.starts_at) : "Immediately"} ·
                      Ends: {notice.ends_at ? formatAdminDateTime(notice.ends_at) : "Until ended"}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {canEnd && (
                      <button
                        type="button"
                        disabled={endNotice.isPending}
                        onClick={() => endNotice.mutate(notice.id)}
                        className="adm-btn inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
                      >
                        <StopCircle className="size-3.5" />
                        <span>End notice</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => edit(notice)}
                      className="adm-btn inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
                    >
                      <Edit3 className="size-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      disabled={archive.isPending}
                      onClick={() => setPendingDelete(notice)}
                      className="adm-btn-danger inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmModal
        open={pendingDelete !== null}
        title="Delete system notice?"
        description={
          pendingDelete
            ? `Delete "${pendingDelete.title}"? This immediately removes the popup from the app for all farmers.`
            : ""
        }
        confirmLabel="Delete notice"
        cancelLabel="Cancel"
        destructive
        busy={archive.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) archive.mutate(pendingDelete.id);
        }}
      />
    </AdminCard>
  );
}

function toIso(value: string): string | null {
  if (!value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
