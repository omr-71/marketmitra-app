import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  Inbox,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  User,
  Wand2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  EmptyState,
  SkeletonBlock,
  StatusPill,
} from "@/components/admin/admin-primitives";
import {
  formatAdminDateTime,
  formatFeedbackCategory,
} from "@/components/admin/admin-types";
import {
  ADMIN_FEEDBACK_CATEGORIES,
  getAdminFeedback,
  polishFeedbackReply,
  replyToAdminFeedback,
  updateAdminFeedbackNotes,
  updateAdminFeedbackStatus,
  type AdminFeedback,
} from "@/lib/admin.functions";

type FeedbackQuickFilter = "all" | "feedback" | "problem" | "needs_reply" | "replied";

const QUICK_FILTERS: ReadonlyArray<{ id: FeedbackQuickFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "feedback", label: "Feedback" },
  { id: "problem", label: "Problem" },
  { id: "needs_reply", label: "Needs Reply" },
  { id: "replied", label: "Replied" },
];

export function AdminFeedbackView() {
  const qc = useQueryClient();
  const loadFeedback = useServerFn(getAdminFeedback);
  const updateStatusFn = useServerFn(updateAdminFeedbackStatus);
  const updateNotesFn = useServerFn(updateAdminFeedbackNotes);
  const polishReplyFn = useServerFn(polishFeedbackReply);
  const sendReplyFn = useServerFn(replyToAdminFeedback);

  const [quickFilter, setQuickFilter] = useState<FeedbackQuickFilter>("all");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);

  const feedbackTypeParam =
    quickFilter === "feedback"
      ? "share_feedback"
      : quickFilter === "problem"
        ? "report_problem"
        : undefined;
  const replyStatusParam =
    quickFilter === "needs_reply"
      ? "needs_reply"
      : quickFilter === "replied"
        ? "replied"
        : "all";

  const feedbackQuery = useQuery({
    queryKey: [
      "admin",
      "feedback",
      "inbox",
      quickFilter,
      search,
      category,
      page,
    ],
    queryFn: () =>
      loadFeedback({
        data: {
          search,
          feedbackType: feedbackTypeParam,
          category: category === "all" ? undefined : (category as (typeof ADMIN_FEEDBACK_CATEGORIES)[number]),
          replyStatus: replyStatusParam,
          page,
          pageSize: 20,
        },
      }),
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: (vars: { id: string; status: AdminFeedback["status"] }) =>
      updateStatusFn({ data: vars }),
    onSuccess: () => {
      toast.success("Status updated.");
      void qc.invalidateQueries({ queryKey: ["admin", "feedback"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const notesMutation = useMutation({
    mutationFn: (vars: { id: string; notes: string }) =>
      updateNotesFn({ data: vars }),
    onSuccess: () => {
      toast.success("Internal note saved.");
      void qc.invalidateQueries({ queryKey: ["admin", "feedback"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const replyMutation = useMutation({
    mutationFn: (vars: { id: string; replyText: string; markResolved: boolean }) =>
      sendReplyFn({ data: vars }),
    onSuccess: (result) => {
      if (result.pushed) {
        toast.success("Reply saved & push notification sent.");
      } else if (result.notified) {
        toast.success("Reply saved & in-app notification queued.");
      } else {
        toast.success("Reply updated.");
      }
      void qc.invalidateQueries({ queryKey: ["admin", "feedback"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const totalPages = feedbackQuery.data
    ? Math.max(1, Math.ceil(feedbackQuery.data.total / feedbackQuery.data.pageSize))
    : 1;

  return (
    <div className="adm-view-enter space-y-5">
      <AdminCard
        title="Farmer Feedback & Replies"
        subtitle="Review user feedback and problem reports, polish brief replies, and notify farmers once"
        icon={<MessageSquare className="size-4" />}
        action={
          <div className="flex items-center gap-2">
            {feedbackQuery.data && (
              <StatusPill
                label={`${feedbackQuery.data.total} item${feedbackQuery.data.total === 1 ? "" : "s"}`}
                tone="neutral"
              />
            )}
            <button
              type="button"
              onClick={() => void feedbackQuery.refetch()}
              disabled={feedbackQuery.isFetching}
              className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw
                className={`size-3.5 ${feedbackQuery.isFetching ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        }
      >
        {/* Filter Pills + Search */}
        <div className="space-y-3">
          <div className="adm-no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
            {QUICK_FILTERS.map((filter) => {
              const active = quickFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => {
                    setQuickFilter(filter.id);
                    setPage(1);
                  }}
                  className="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
                  style={
                    active
                      ? {
                          background: "var(--adm-accent)",
                          color: "var(--adm-accent-fg)",
                        }
                      : {
                          background: "var(--adm-surface-subtle)",
                          border: "1px solid var(--adm-border)",
                          color: "var(--adm-text-secondary)",
                        }
                  }
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-[1fr_210px]">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2"
                style={{ color: "var(--adm-text-muted)" }}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search user name, email, subject, or message…"
                className="adm-input h-9 w-full rounded-xl pr-3 pl-8 text-xs"
              />
            </label>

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
          </div>
        </div>

        {/* Feed */}
        <div className="mt-4">
          {feedbackQuery.isLoading ? (
            <SkeletonBlock rows={5} />
          ) : feedbackQuery.isError ? (
            <p
              role="alert"
              className="rounded-xl p-3 text-xs font-medium"
              style={{
                background: "var(--adm-danger-soft)",
                color: "var(--adm-danger)",
              }}
            >
              Feedback records could not be loaded: {feedbackQuery.error.message}
            </p>
          ) : !feedbackQuery.data?.items.length ? (
            <EmptyState
              icon={<Inbox className="size-6" />}
              title="No matching feedback"
              description="Try another filter or search term to view other submissions."
            />
          ) : (
            <div className="space-y-3.5">
              {feedbackQuery.data.items.map((row) => (
                <FeedbackItemCard
                  key={row.id}
                  row={row}
                  onStatusChange={(status) => statusMutation.mutate({ id: row.id, status })}
                  statusUpdating={
                    statusMutation.isPending && statusMutation.variables?.id === row.id
                  }
                  onPolish={async (replyDraft) =>
                    polishReplyFn({
                      data: {
                        replyDraft,
                        subject: row.subject,
                        userMessage: row.message.slice(0, 800),
                        feedbackType: row.feedbackType,
                      },
                    })
                  }
                  onSendReply={(replyText, markResolved) =>
                    replyMutation.mutateAsync({ id: row.id, replyText, markResolved })
                  }
                  replySending={
                    replyMutation.isPending && replyMutation.variables?.id === row.id
                  }
                  onSaveNote={(notes) => notesMutation.mutate({ id: row.id, notes })}
                  noteSaving={
                    notesMutation.isPending && notesMutation.variables?.id === row.id
                  }
                />
              ))}

              {/* Pagination */}
              {totalPages > 1 && (
                <div
                  className="flex items-center justify-between pt-3 text-xs"
                  style={{ borderTop: "1px solid var(--adm-border)" }}
                >
                  <span style={{ color: "var(--adm-text-muted)" }}>
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="adm-btn h-8 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="adm-btn h-8 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </AdminCard>
    </div>
  );
}

function FeedbackItemCard({
  row,
  onStatusChange,
  statusUpdating,
  onPolish,
  onSendReply,
  replySending,
  onSaveNote,
  noteSaving,
}: {
  row: AdminFeedback;
  onStatusChange: (status: AdminFeedback["status"]) => void;
  statusUpdating: boolean;
  onPolish: (
    replyDraft: string,
  ) => Promise<{ reply: string; usedFallback: boolean }>;
  onSendReply: (replyText: string, markResolved: boolean) => Promise<unknown>;
  replySending: boolean;
  onSaveNote: (notes: string) => void;
  noteSaving: boolean;
}) {
  const [replyDraft, setReplyDraft] = useState(row.replyText ?? "");
  const [markResolved, setMarkResolved] = useState(row.status !== "resolved");
  const [polishing, setPolishing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(!row.replyText);
  const [internalNote, setInternalNote] = useState(row.internalNotes ?? "");

  const hasReply = Boolean(row.replyText);
  const trimmedReply = replyDraft.trim();
  const noteDirty = internalNote.trim() !== (row.internalNotes ?? "").trim();

  const handlePolish = async () => {
    if (trimmedReply.length < 2) {
      toast.info("Type a quick draft reply first, then tap Polish.");
      return;
    }
    setPolishing(true);
    try {
      const result = await onPolish(trimmedReply);
      setReplyDraft(result.reply);
      if (result.usedFallback) {
        toast.info("Formatted locally (AI key unavailable).");
      } else {
        toast.success("Reply polished.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not polish reply.");
    } finally {
      setPolishing(false);
    }
  };

  const handleSend = async () => {
    if (!trimmedReply) return;
    await onSendReply(trimmedReply, markResolved);
    setComposerOpen(false);
  };

  return (
    <article
      className="space-y-3.5 rounded-2xl p-4 transition-colors"
      style={{
        background: "var(--adm-surface-subtle)",
        border: "1px solid var(--adm-border)",
      }}
    >
      {/* Header Badges + Status Control */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill
              label={row.feedbackType === "report_problem" ? "Problem" : "Feedback"}
              tone={row.feedbackType === "report_problem" ? "danger" : "info"}
            />
            <StatusPill
              label={formatFeedbackCategory(row.category, row.customCategory)}
              tone="neutral"
            />
            <StatusPill
              label={hasReply ? "Replied" : "Needs reply"}
              tone={hasReply ? "success" : "warning"}
              dot
            />
          </div>

          <h3
            className="text-sm font-bold leading-snug"
            style={{ color: "var(--adm-text)" }}
          >
            {row.subject}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <select
            aria-label={`Status for ${row.subject}`}
            value={row.status}
            disabled={statusUpdating}
            onChange={(e) => onStatusChange(e.target.value as AdminFeedback["status"])}
            className="adm-input h-8 rounded-xl px-2.5 text-xs font-semibold"
          >
            <option value="new">New</option>
            <option value="in_review">In review</option>
            <option value="resolved">Resolved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* User Metadata */}
      <div
        className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px]"
        style={{ color: "var(--adm-text-muted)" }}
      >
        <span className="inline-flex items-center gap-1 font-medium" style={{ color: "var(--adm-text-secondary)" }}>
          <User className="size-3 shrink-0" />
          {row.userFullName}
        </span>
        {row.userEmail && (
          <span className="inline-flex items-center gap-1">
            <Mail className="size-3 shrink-0" />
            <span className="truncate">{row.userEmail}</span>
          </span>
        )}
        {row.userLocation && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3 shrink-0" />
            {row.userLocation}
          </span>
        )}
        <span className="inline-flex items-center gap-1 font-mono">
          <Clock className="size-3 shrink-0" />
          {formatAdminDateTime(row.createdAt)}
        </span>
      </div>

      {/* User Message */}
      <p
        className="whitespace-pre-wrap rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed"
        style={{
          background: "var(--adm-surface-strong)",
          border: "1px solid var(--adm-border)",
          color: "var(--adm-text)",
        }}
      >
        {row.message}
      </p>

      {/* Sent Reply Card */}
      {hasReply && !composerOpen && (
        <div
          className="rounded-xl p-3.5"
          style={{
            background: "var(--adm-accent-soft)",
            border: "1px solid var(--adm-accent-border)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-bold"
              style={{ color: "var(--adm-accent)" }}
            >
              <CheckCircle2 className="size-3.5" />
              Admin reply sent
              {row.repliedAt ? ` · ${formatAdminDateTime(row.repliedAt)}` : ""}
            </span>

            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold"
                style={{ color: "var(--adm-text-muted)" }}
              >
                <Eye className="size-3" />
                {row.replySeenAt ? "Seen by user" : "Not seen yet"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReplyDraft(row.replyText ?? "");
                  setComposerOpen(true);
                }}
                className="adm-btn h-7 rounded-lg px-2.5 text-[11px] font-semibold"
              >
                Edit reply
              </button>
            </div>
          </div>

          <p
            className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed"
            style={{ color: "var(--adm-text)" }}
          >
            {row.replyText}
          </p>
        </div>
      )}

      {/* Reply Composer */}
      {composerOpen && (
        <div
          className="space-y-2.5 rounded-xl p-3"
          style={{
            background: "var(--adm-surface)",
            border: "1px solid var(--adm-border-strong)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`reply-${row.id}`}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              <Reply className="size-3.5" />
              {hasReply ? "Edit reply to user" : "Reply to user"}
            </label>

            <button
              type="button"
              disabled={polishing || replySending || trimmedReply.length < 2}
              onClick={() => void handlePolish()}
              className="adm-btn inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-45"
              title="Rewrite your rough draft into a concise ~10-word polite reply"
            >
              {polishing ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Wand2 className="size-3" />
              )}
              <span>{polishing ? "Polishing…" : "Polish"}</span>
            </button>
          </div>

          <textarea
            id={`reply-${row.id}`}
            rows={2}
            maxLength={600}
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            placeholder="Write a brief reply (English, Hinglish, or Marathi) and click Polish to refine…"
            className="adm-input w-full resize-none rounded-xl px-3 py-2 text-xs leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              <input
                type="checkbox"
                checked={markResolved}
                onChange={(e) => setMarkResolved(e.target.checked)}
                className="size-3.5 rounded accent-emerald-600"
              />
              <span>Mark as resolved</span>
            </label>

            <div className="flex items-center gap-1.5">
              {hasReply && (
                <button
                  type="button"
                  disabled={replySending}
                  onClick={() => {
                    setReplyDraft(row.replyText ?? "");
                    setComposerOpen(false);
                  }}
                  className="adm-btn h-8 rounded-xl px-3 text-xs font-semibold"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                disabled={replySending || polishing || !trimmedReply}
                onClick={() => void handleSend()}
                className="adm-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
              >
                {replySending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                <span>
                  {replySending
                    ? "Sending…"
                    : hasReply
                      ? "Update Reply"
                      : "Send Reply"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional Internal Admin Note (Collapsible to keep card uncluttered) */}
      <details className="group">
        <summary
          className="inline-flex cursor-pointer list-none items-center gap-1 text-[11px] font-medium select-none"
          style={{ color: "var(--adm-text-muted)" }}
        >
          <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
          <span>
            {row.internalNotes
              ? "Internal note (admin only)"
              : "Add internal note & context"}
          </span>
        </summary>
        <div className="mt-2.5 space-y-2">
          {row.pageContext && (
            <p className="font-mono text-[10px]" style={{ color: "var(--adm-text-muted)" }}>
              Submitted from: {row.pageContext}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="Private note visible only to admins…"
              className="adm-input h-8 flex-1 rounded-xl px-3 text-xs"
            />
            <button
              type="button"
              disabled={!noteDirty || noteSaving}
              onClick={() => onSaveNote(internalNote)}
              className="adm-btn h-8 shrink-0 rounded-xl px-3 text-xs font-semibold disabled:opacity-45"
            >
              {noteSaving ? "Saving…" : "Save note"}
            </button>
          </div>
        </div>
      </details>
    </article>
  );
}
