import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Clock,
  Inbox,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  User,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AdminErrors } from "@/components/admin-errors";
import {
  AdminCard,
  EmptyState,
  SegmentedControl,
  SkeletonBlock,
  StatusPill,
} from "@/components/admin/admin-primitives";
import {
  formatAdminDateTime,
  formatFeedbackCategory,
} from "@/components/admin/admin-types";
import {
  ADMIN_FEEDBACK_CATEGORIES,
  getAdminAuditLog,
  getAdminFeedback,
  updateAdminFeedbackNotes,
  updateAdminFeedbackStatus,
} from "@/lib/admin.functions";

type LogsSubTab = "errors" | "feedback" | "audit";

export function AdminErrorsLogsView({
  unresolvedErrorCount,
  openFeedbackCount,
  initialSubTab = "errors",
}: {
  unresolvedErrorCount?: number;
  openFeedbackCount?: number;
  initialSubTab?: LogsSubTab;
}) {
  const [subTab, setSubTab] = useState<LogsSubTab>(initialSubTab);

  return (
    <div className="adm-view-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<LogsSubTab>
          value={subTab}
          onChange={setSubTab}
          options={[
            {
              value: "errors",
              label: "Error Center",
              ...(unresolvedErrorCount !== undefined ? { count: unresolvedErrorCount } : {}),
            },
            {
              value: "feedback",
              label: "Farmer Reports",
              ...(openFeedbackCount !== undefined ? { count: openFeedbackCount } : {}),
            },
            {
              value: "audit",
              label: "Audit Log",
            },
          ]}
        />
      </div>

      {subTab === "errors" && <AdminErrors />}
      {subTab === "feedback" && <AdminFeedbackPanel />}
      {subTab === "audit" && <AdminAuditPanel />}
    </div>
  );
}

export function AdminFeedbackPanel() {
  const qc = useQueryClient();
  const feedbackFn = useServerFn(getAdminFeedback);
  const updateStatus = useServerFn(updateAdminFeedbackStatus);
  const updateNotes = useServerFn(updateAdminFeedbackNotes);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [feedbackType, setFeedbackType] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const feedback = useQuery({
    queryKey: ["admin", "feedback", query, category, feedbackType, status, page],
    queryFn: () =>
      feedbackFn({
        data: {
          search: query,
          category: category === "all" ? undefined : category,
          feedbackType: feedbackType === "all" ? undefined : feedbackType,
          status: status === "all" ? undefined : status,
          page,
          pageSize: 20,
        },
      }),
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: updateStatus,
    onSuccess: () => {
      toast.success("Report status updated.");
      void qc.invalidateQueries({ queryKey: ["admin", "feedback"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const notesMutation = useMutation({
    mutationFn: updateNotes,
    onSuccess: () => {
      toast.success("Internal note saved.");
      void qc.invalidateQueries({ queryKey: ["admin", "feedback"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const totalPages = feedback.data
    ? Math.max(1, Math.ceil(feedback.data.total / feedback.data.pageSize))
    : 1;

  return (
    <AdminCard
      title="Farmer Feedback & Problem Reports"
      subtitle="Price discrepancy reports, bug submissions, and general farmer feedback"
      icon={<MessageSquare className="size-4" />}
      action={
        feedback.data ? (
          <StatusPill
            label={`${feedback.data.total} submission${feedback.data.total === 1 ? "" : "s"}`}
            tone="neutral"
          />
        ) : undefined
      }
    >
      {/* Filters */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative block sm:col-span-2 lg:col-span-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2"
            style={{ color: "var(--adm-text-muted)" }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search subject, message, user…"
            className="adm-input h-9 w-full rounded-xl pr-3 pl-8 text-xs"
          />
        </label>

        <select
          aria-label="Filter by submission type"
          value={feedbackType}
          onChange={(e) => {
            setFeedbackType(e.target.value);
            setPage(1);
          }}
          className="adm-input h-9 rounded-xl px-3 text-xs"
        >
          <option value="all">All types</option>
          <option value="report_problem">Problem reports</option>
          <option value="share_feedback">General feedback</option>
        </select>

        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="adm-input h-9 rounded-xl px-3 text-xs"
        >
          <option value="all">All categories</option>
          {ADMIN_FEEDBACK_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {formatFeedbackCategory(cat)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by review status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="adm-input h-9 rounded-xl px-3 text-xs"
        >
          <option value="all">All statuses</option>
          <option value="new">New</option>
          <option value="in_review">In review</option>
          <option value="resolved">Resolved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* Items */}
      <div className="mt-4">
        {feedback.isLoading ? (
          <SkeletonBlock rows={5} />
        ) : feedback.isError ? (
          <p
            role="alert"
            className="rounded-xl p-3 text-xs font-medium"
            style={{
              background: "var(--adm-danger-soft)",
              color: "var(--adm-danger)",
            }}
          >
            Feedback records could not be loaded: {feedback.error.message}
          </p>
        ) : !feedback.data?.items.length ? (
          <EmptyState
            icon={<Inbox className="size-6" />}
            title="No matching submissions"
            description="Adjust filters or search keywords to inspect other reports."
          />
        ) : (
          <div className="space-y-3">
            {feedback.data.items.map((row) => {
              const currentDraft = noteDrafts[row.id] ?? row.adminNotes ?? "";
              const noteDirty = currentDraft !== (row.adminNotes ?? "");

              return (
                <article
                  key={row.id}
                  className="space-y-3 rounded-2xl p-4"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill
                          label={
                            row.feedbackType === "report_problem"
                              ? "Problem Report"
                              : "Farmer Feedback"
                          }
                          tone={row.feedbackType === "report_problem" ? "danger" : "info"}
                        />
                        <StatusPill
                          label={formatFeedbackCategory(row.category, row.customCategory)}
                          tone="neutral"
                        />
                        <span
                          className="inline-flex items-center gap-1 font-mono text-[10px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          <Clock className="size-3" />
                          {formatAdminDateTime(row.createdAt)}
                        </span>
                      </div>

                      <h3
                        className="break-words text-sm font-semibold"
                        style={{ color: "var(--adm-text)" }}
                      >
                        {row.subject}
                      </h3>

                      <div
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
                        style={{ color: "var(--adm-text-muted)" }}
                      >
                        <span
                          className="inline-flex items-center gap-1 font-medium"
                          style={{ color: "var(--adm-text-secondary)" }}
                        >
                          <User className="size-3" />
                          {row.userFullName || "Anonymous Farmer"}
                        </span>
                        {row.userEmail && <span className="font-mono text-[11px]">{row.userEmail}</span>}
                        {row.userLocation && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3" />
                            {row.userLocation}
                          </span>
                        )}
                      </div>
                    </div>

                    <select
                      aria-label={`Status for ${row.subject}`}
                      value={row.status}
                      disabled={statusMutation.isPending}
                      onChange={(e) =>
                        statusMutation.mutate({
                          data: {
                            id: row.id,
                            status: e.target.value as
                              | "new"
                              | "in_review"
                              | "resolved"
                              | "rejected",
                          },
                        })
                      }
                      className="adm-input h-9 shrink-0 rounded-xl px-3 text-xs font-semibold sm:w-40"
                    >
                      <option value="new">New</option>
                      <option value="in_review">In Review</option>
                      <option value="resolved">Resolved</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>

                  <p
                    className="whitespace-pre-wrap break-words rounded-xl p-3 text-xs leading-relaxed"
                    style={{
                      background: "var(--adm-input-bg)",
                      border: "1px solid var(--adm-border)",
                      color: "var(--adm-text-secondary)",
                    }}
                  >
                    {row.message}
                  </p>

                  <details className="pt-1">
                    <summary
                      className="cursor-pointer text-xs font-semibold"
                      style={{ color: "var(--adm-accent)" }}
                    >
                      Context & internal admin note
                    </summary>
                    <div className="mt-3 space-y-3">
                      <div
                        className="grid gap-2 rounded-xl p-3 text-xs sm:grid-cols-2"
                        style={{
                          background: "var(--adm-surface-strong)",
                          border: "1px solid var(--adm-border)",
                        }}
                      >
                        <div>
                          <span
                            className="block text-[10px]"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            Page Context
                          </span>
                          <span className="font-mono text-[11px]" style={{ color: "var(--adm-text)" }}>
                            {row.pageContext || "/"}
                          </span>
                        </div>
                        <div>
                          <span
                            className="block text-[10px]"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            Record ID
                          </span>
                          <span
                            className="block truncate font-mono text-[10px]"
                            style={{ color: "var(--adm-text-secondary)" }}
                          >
                            {row.id}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`note-${row.id}`}
                          className="block text-[11px] font-semibold"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          Internal Note (Admin only)
                        </label>
                        <textarea
                          id={`note-${row.id}`}
                          maxLength={4000}
                          rows={2}
                          value={currentDraft}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [row.id]: e.target.value }))
                          }
                          placeholder="Add an internal note for other administrators…"
                          className="adm-input mt-1 w-full resize-y rounded-xl p-2.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={notesMutation.isPending || !noteDirty}
                          onClick={() =>
                            notesMutation.mutate({
                              data: { id: row.id, notes: currentDraft },
                            })
                          }
                          className="adm-btn-primary mt-2 h-8 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                        >
                          Save note
                        </button>
                      </div>
                    </div>
                  </details>
                </article>
              );
            })}

            <div
              className="flex items-center justify-between gap-3 pt-2"
              style={{ borderTop: "1px solid var(--adm-border)" }}
            >
              <span className="font-mono text-xs tabular-nums" style={{ color: "var(--adm-text-muted)" }}>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || feedback.isFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="adm-btn rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || feedback.isFetching}
                  onClick={() => setPage((p) => p + 1)}
                  className="adm-btn rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminCard>
  );
}

export function AdminAuditPanel() {
  const loadAudit = useServerFn(getAdminAuditLog);
  const audit = useQuery({
    queryKey: ["admin", "audit"],
    queryFn: () => loadAudit(),
    retry: false,
  });

  return (
    <AdminCard
      title="Security Audit Log"
      subtitle="Most recent 30 recorded administrative mutations across feature switches, notices, feedback, and errors"
      icon={<ShieldCheck className="size-4" />}
      action={
        audit.data ? <StatusPill label={`${audit.data.length} entries`} tone="neutral" /> : undefined
      }
    >
      {audit.isLoading ? (
        <SkeletonBlock rows={5} />
      ) : audit.isError ? (
        <p
          role="alert"
          className="rounded-xl p-3 text-xs font-medium"
          style={{
            background: "var(--adm-danger-soft)",
            color: "var(--adm-danger)",
          }}
        >
          Could not load audit log: {audit.error.message}
        </p>
      ) : !audit.data?.length ? (
        <EmptyState
          icon={<ShieldCheck className="size-5" />}
          title="No audit entries recorded"
          description="Administrative actions are logged here automatically."
        />
      ) : (
        <ul className="space-y-2">
          {audit.data.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-col gap-2 rounded-xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
              style={{
                background: "var(--adm-surface-subtle)",
                border: "1px solid var(--adm-border)",
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill label={entry.action.replaceAll("_", " ")} tone="info" />
                  <span
                    className="font-mono text-[10px]"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    admin {entry.admin_id.slice(0, 8)}…
                  </span>
                </div>
                {entry.detail != null && (
                  <p
                    className="mt-1.5 break-all font-mono text-[11px]"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    {formatAuditDetail(entry.detail)}
                  </p>
                )}
              </div>
              <span
                className="shrink-0 font-mono text-[11px] tabular-nums"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {formatAdminDateTime(entry.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </AdminCard>
  );
}

function formatAuditDetail(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object") {
    return Object.entries(detail as Record<string, unknown>)
      .filter(([, value]) => value != null && value !== "")
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(" · ");
  }
  return String(detail);
}
