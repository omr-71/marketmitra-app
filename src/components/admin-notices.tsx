import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Archive, Bell, Edit3, Plus, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  EmptyState,
  SkeletonBlock,
  StatusPill,
  type StatusTone,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import {
  archiveAdminNotice,
  getAdminNotices,
  saveAdminNotice,
  type AdminNotice,
} from "@/lib/admin.functions";

type Severity = AdminNotice["severity"];
type NoticeDraft = {
  id?: string;
  title: string;
  message: string;
  severity: Severity;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
};

const emptyDraft: NoticeDraft = {
  title: "",
  message: "",
  severity: "info",
  enabled: false,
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

export function AdminNotices() {
  const queryClient = useQueryClient();
  const loadNotices = useServerFn(getAdminNotices);
  const saveNotice = useServerFn(saveAdminNotice);
  const archiveNotice = useServerFn(archiveAdminNotice);
  const [draft, setDraft] = useState<NoticeDraft>(emptyDraft);

  const notices = useQuery({
    queryKey: ["admin", "notices"],
    queryFn: () => loadNotices(),
    retry: false,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "notices"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    void queryClient.invalidateQueries({ queryKey: ["system-notices"] });
  };

  const save = useMutation({
    mutationFn: saveNotice,
    onSuccess: () => {
      toast.success("System notice saved.");
      setDraft(emptyDraft);
      invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const archive = useMutation({
    mutationFn: archiveNotice,
    onSuccess: () => {
      toast.success("System notice archived.");
      if (draft.id) setDraft(emptyDraft);
      invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate({
      data: {
        id: draft.id,
        title: draft.title,
        message: draft.message,
        severity: draft.severity,
        enabled: draft.enabled,
        startsAt: toIso(draft.startsAt),
        endsAt: toIso(draft.endsAt),
      },
    });
  };

  const edit = (notice: AdminNotice) => {
    setDraft({
      id: notice.id,
      title: notice.title,
      message: notice.message,
      severity: notice.severity,
      enabled: notice.enabled,
      startsAt: toLocalInput(notice.starts_at),
      endsAt: toLocalInput(notice.ends_at),
    });
  };

  return (
    <AdminCard
      title="System Notices"
      subtitle="Published notices are displayed inside the signed-in farmer application according to schedule."
      icon={<Bell className="size-4" />}
      action={
        notices.data ? (
          <StatusPill
            label={`${notices.data.filter((n) => n.enabled).length} live`}
            tone={notices.data.some((n) => n.enabled) ? "success" : "neutral"}
          />
        ) : undefined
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
            placeholder="e.g. Scheduled mandi feed maintenance"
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
            <option value="error">Error</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </label>

        <label className="block sm:col-span-2">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Message
          </span>
          <textarea
            required
            maxLength={1000}
            rows={3}
            value={draft.message}
            onChange={(event) => setDraft({ ...draft, message: event.target.value })}
            placeholder="Clear, concise announcement for farmers…"
            className="adm-input mt-1 block w-full resize-y rounded-xl p-3 text-xs leading-relaxed"
          />
        </label>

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
          <span>Publish immediately when schedule is active</span>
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
            <span>{save.isPending ? "Saving…" : draft.id ? "Save changes" : "Create notice"}</span>
          </button>
        </div>
      </form>

      {(draft.title || draft.message) && (
        <div
          className="mt-4 rounded-xl p-3.5"
          style={{
            background: "var(--adm-surface-subtle)",
            border: "1px dashed var(--adm-border-strong)",
          }}
        >
          <div className="mb-1.5 flex items-center gap-2">
            <span
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--adm-text-muted)" }}
            >
              Preview
            </span>
            <StatusPill label={draft.severity} tone={severityTone(draft.severity)} />
          </div>
          <p className="text-sm font-semibold" style={{ color: "var(--adm-text)" }}>
            {draft.title || "Notice title"}
          </p>
          <p
            className="mt-1 whitespace-pre-wrap text-xs"
            style={{ color: "var(--adm-text-secondary)" }}
          >
            {draft.message || "Notice message"}
          </p>
        </div>
      )}

      <div
        className="mt-5 pt-4"
        style={{ borderTop: "1px solid var(--adm-border)" }}
      >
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
            description="Create a notice above to broadcast updates inside the app."
          />
        ) : (
          <ul className="space-y-2.5">
            {notices.data.map((notice) => (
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
                    <StatusPill label={notice.severity} tone={severityTone(notice.severity)} />
                    <StatusPill
                      label={notice.enabled ? "Enabled" : "Draft"}
                      tone={notice.enabled ? "success" : "neutral"}
                    />
                  </div>
                  <p className="mt-2 text-sm font-semibold" style={{ color: "var(--adm-text)" }}>
                    {notice.title}
                  </p>
                  <p
                    className="mt-1 line-clamp-2 text-xs"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    {notice.message}
                  </p>
                  <p
                    className="mt-1.5 font-mono text-[10px]"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    Starts: {notice.starts_at ? formatAdminDateTime(notice.starts_at) : "Immediately"} ·
                    Ends: {notice.ends_at ? formatAdminDateTime(notice.ends_at) : "Never"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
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
                    onClick={() => {
                      if (
                        window.confirm(
                          `Archive "${notice.title}"? This removes it from the user-facing app.`,
                        )
                      ) {
                        archive.mutate({ data: { id: notice.id } });
                      }
                    }}
                    className="adm-btn-danger inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <Archive className="size-3.5" />
                    <span>Archive</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AdminCard>
  );
}

function toIso(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
