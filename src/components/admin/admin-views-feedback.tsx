import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  BottomSheet,
  EmptyState,
  SkeletonBlock,
  StatusPill,
  type StatusTone,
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
  { id: "needs_reply", label: "Needs Reply" },
  { id: "problem", label: "Problem" },
  { id: "feedback", label: "Feedback" },
  { id: "replied", label: "Replied" },
];

function formatCompactDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function getStatusBadgeMeta(status: AdminFeedback["status"]): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case "resolved":
      return { label: "Resolved", tone: "success" };
    case "in_review":
      return { label: "In review", tone: "info" };
    case "rejected":
      return { label: "Rejected", tone: "neutral" };
    default:
      return { label: "New", tone: "warning" };
  }
}

export function AdminFeedbackView({ mobile = false }: { mobile?: boolean }) {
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
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
          category:
            category === "all"
              ? undefined
              : (category as (typeof ADMIN_FEEDBACK_CATEGORIES)[number]),
          replyStatus: replyStatusParam,
          page,
          pageSize: 30,
        },
      }),
    retry: false,
  });

  // Sort Needs Reply & newest items first; already Replied / Resolved items below.
  const sortedItems = useMemo(() => {
    const raw = feedbackQuery.data?.items ?? [];
    const copy = [...raw];
    copy.sort((a, b) => {
      const aNeedsReply = !a.replyText && a.status !== "resolved" ? 0 : a.replyText ? 2 : 1;
      const bNeedsReply = !b.replyText && b.status !== "resolved" ? 0 : b.replyText ? 2 : 1;
      if (aNeedsReply !== bNeedsReply) return aNeedsReply - bNeedsReply;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return copy;
  }, [feedbackQuery.data?.items]);

  const selectedRow = useMemo(
    () => sortedItems.find((item) => item.id === selectedId) ?? null,
    [sortedItems, selectedId],
  );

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

  const needsReplyCount = sortedItems.filter((item) => !item.replyText).length;
  const showDesktopSplit = !mobile && Boolean(selectedRow);

  const renderDetail = (row: AdminFeedback) => (
    <FeedbackDetailPanel
      key={row.id}
      row={row}
      onStatusChange={(status) => statusMutation.mutate({ id: row.id, status })}
      statusUpdating={statusMutation.isPending && statusMutation.variables?.id === row.id}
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
      replySending={replyMutation.isPending && replyMutation.variables?.id === row.id}
      onSaveNote={(notes) => notesMutation.mutate({ id: row.id, notes })}
      noteSaving={notesMutation.isPending && notesMutation.variables?.id === row.id}
    />
  );

  return (
    <div className="adm-view-enter space-y-4">
      <div
        className={
          showDesktopSplit
            ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]"
            : ""
        }
      >
        {/* Compact Scannable Feedback List */}
        <AdminCard
          noPadding
          title="Feedback Inbox"
          subtitle={
            needsReplyCount > 0
              ? `${needsReplyCount} awaiting reply · click any row to inspect & reply`
              : "Click any row to inspect thread & reply"
          }
          icon={<MessageSquare className="size-4" />}
          action={
            <div className="flex items-center gap-2">
              {feedbackQuery.data && (
                <StatusPill
                  label={`${feedbackQuery.data.total}`}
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
          {/* Compact Toolbar */}
          <div
            className="space-y-2.5 px-4 pb-3.5 sm:px-5"
            style={{ borderBottom: "1px solid var(--adm-border)" }}
          >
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
                    className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-all"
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

            <div className="grid gap-2 sm:grid-cols-[1fr_185px]">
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
                  placeholder="Search user, subject, message…"
                  className="adm-input h-8.5 w-full rounded-xl pr-3 pl-8 text-xs"
                />
              </label>

              <select
                aria-label="Filter by category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                className="adm-input h-8.5 rounded-xl px-2.5 text-xs"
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

          {/* Rows */}
          {feedbackQuery.isLoading ? (
            <div className="p-4 sm:p-5">
              <SkeletonBlock rows={6} />
            </div>
          ) : feedbackQuery.isError ? (
            <div className="p-4 sm:p-5">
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
            </div>
          ) : sortedItems.length === 0 ? (
            <div className="p-4 sm:p-5">
              <EmptyState
                icon={<Inbox className="size-6" />}
                title="No matching feedback"
                description="Try another filter or search term."
              />
            </div>
          ) : (
            <div>
              <ul role="list" className="divide-y" style={{ borderColor: "var(--adm-border)" }}>
                {sortedItems.map((row) => {
                  const selected = row.id === selectedId;
                  const hasReply = Boolean(row.replyText);
                  const statusMeta = getStatusBadgeMeta(row.status);
                  const compactPreview = row.message.replace(/\s+/g, " ").trim();

                  return (
                    <li key={row.id} style={{ borderColor: "var(--adm-border)" }}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(row.id)}
                        aria-current={selected ? "true" : undefined}
                        className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors sm:px-5"
                        style={{
                          background: selected
                            ? "var(--adm-accent-soft)"
                            : "transparent",
                        }}
                      >
                        {/* Needs-reply / Replied dot */}
                        <span
                          aria-hidden="true"
                          className="size-2 shrink-0 rounded-full"
                          style={{
                            background: hasReply
                              ? "var(--adm-accent)"
                              : "var(--adm-warn)",
                            opacity: hasReply ? 0.55 : 1,
                          }}
                        />

                        {/* Essential 2-line scannable content */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className="truncate text-[13px] font-semibold"
                              style={{ color: "var(--adm-text)" }}
                            >
                              {row.subject}
                            </span>
                            {compactPreview && (
                              <span
                                className="hidden truncate text-xs sm:inline"
                                style={{ color: "var(--adm-text-muted)" }}
                              >
                                — {compactPreview}
                              </span>
                            )}
                          </div>

                          <div
                            className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            <span
                              className="max-w-[140px] truncate font-medium"
                              style={{ color: "var(--adm-text-secondary)" }}
                            >
                              {row.userFullName}
                            </span>
                            {row.userLocation && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="max-w-[120px] truncate">
                                  {row.userLocation}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0 font-mono text-[10px]">
                              {formatCompactDate(row.createdAt)}
                            </span>
                          </div>
                        </div>

                        {/* Compact Badges */}
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className="hidden rounded-full px-2 py-0.5 text-[10px] font-semibold md:inline-flex"
                            style={
                              row.feedbackType === "report_problem"
                                ? {
                                    background: "var(--adm-danger-soft)",
                                    color: "var(--adm-danger)",
                                  }
                                : {
                                    background: "var(--adm-info-soft)",
                                    color: "var(--adm-info)",
                                  }
                            }
                          >
                            {row.feedbackType === "report_problem" ? "Problem" : "Feedback"}
                          </span>

                          <span
                            className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold"
                            style={
                              hasReply
                                ? {
                                    background: "var(--adm-accent-soft)",
                                    color: "var(--adm-accent)",
                                  }
                                : {
                                    background: "var(--adm-warn-soft)",
                                    color: "var(--adm-warn)",
                                  }
                            }
                          >
                            {hasReply ? "Replied" : "Needs Reply"}
                          </span>

                          <span
                            className="hidden rounded-full px-2 py-0.5 text-[10px] font-semibold xl:inline-flex"
                            style={{
                              background: "var(--adm-surface-subtle)",
                              border: "1px solid var(--adm-border)",
                              color:
                                statusMeta.tone === "success"
                                  ? "var(--adm-accent)"
                                  : statusMeta.tone === "warning"
                                    ? "var(--adm-warn)"
                                    : "var(--adm-text-secondary)",
                            }}
                          >
                            {statusMeta.label}
                          </span>

                          <ChevronRight
                            className="size-3.5 shrink-0 opacity-45 transition-transform group-hover:translate-x-0.5 group-hover:opacity-80"
                            style={{ color: "var(--adm-text-muted)" }}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Pagination */}
              {totalPages > 1 && (
                <div
                  className="flex items-center justify-between px-4 py-3 text-xs sm:px-5"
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
                      className="adm-btn h-7.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="adm-btn h-7.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </AdminCard>

        {/* Desktop Right-Side Detail Pane */}
        {showDesktopSplit && selectedRow && (
          <aside className="adm-glass sticky top-20 rounded-2xl p-5">
            <div
              className="mb-4 flex items-start justify-between gap-2 pb-3"
              style={{ borderBottom: "1px solid var(--adm-border)" }}
            >
              <div className="min-w-0">
                <p
                  className="text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  Feedback Thread
                </p>
                <h3
                  className="mt-0.5 text-sm font-bold leading-snug"
                  style={{ color: "var(--adm-text)" }}
                >
                  {selectedRow.subject}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close thread detail"
                className="adm-btn grid size-7.5 shrink-0 place-items-center rounded-full"
              >
                <X className="size-3.5" />
              </button>
            </div>

            {renderDetail(selectedRow)}
          </aside>
        )}
      </div>

      {/* Mobile BottomSheet Thread Detail */}
      {mobile && (
        <BottomSheet
          open={Boolean(selectedRow)}
          onClose={() => setSelectedId(null)}
          title={selectedRow?.subject ?? "Feedback Thread"}
          {...(selectedRow
            ? {
                subtitle: `${selectedRow.userFullName} · ${formatAdminDateTime(selectedRow.createdAt)}`,
              }
            : {})}
        >
          {selectedRow && renderDetail(selectedRow)}
        </BottomSheet>
      )}
    </div>
  );
}

function FeedbackDetailPanel({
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
  ) => Promise<{ reply: string; usedFallback: boolean; fallbackReason?: string | undefined }>;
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
        const reason =
          result.fallbackReason === "GROQ_API_KEY missing"
            ? "AI key unavailable"
            : result.fallbackReason || "AI service unavailable";
        toast.info(`Formatted locally (${reason}).`);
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
    <div className="space-y-4">
      {/* Badges + Status Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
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

      {/* User Metadata */}
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
        style={{ color: "var(--adm-text-muted)" }}
      >
        <span
          className="inline-flex items-center gap-1 font-medium"
          style={{ color: "var(--adm-text-secondary)" }}
        >
          <User className="size-3 shrink-0" />
          {row.userFullName}
        </span>
        {row.userEmail && (
          <span className="inline-flex items-center gap-1">
            <Mail className="size-3 shrink-0" />
            <span className="break-all">{row.userEmail}</span>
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

      {/* Full User Message */}
      <p
        className="whitespace-pre-wrap rounded-xl px-3.5 py-3 text-[13px] leading-relaxed"
        style={{
          background: "var(--adm-surface-subtle)",
          border: "1px solid var(--adm-border)",
          color: "var(--adm-text)",
        }}
      >
        {row.message}
      </p>

      {/* Sent Admin Reply */}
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
              Reply sent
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
            background: "var(--adm-surface-subtle)",
            border: "1px solid var(--adm-border-strong)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`reply-detail-${row.id}`}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              <Reply className="size-3.5" />
              {hasReply ? "Edit reply" : "Reply to user"}
            </label>

            <button
              type="button"
              disabled={polishing || replySending || trimmedReply.length < 2}
              onClick={() => void handlePolish()}
              className="adm-btn inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-45"
              title="Rewrite your draft into a concise ~10-word polite reply"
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
            id={`reply-detail-${row.id}`}
            rows={3}
            maxLength={600}
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            placeholder="Write a brief reply and click Polish to refine…"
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

      {/* Collapsible Internal Note & Context */}
      <details
        className="group rounded-xl px-3 py-2"
        style={{
          background: "var(--adm-surface-subtle)",
          border: "1px solid var(--adm-border)",
        }}
      >
        <summary
          className="inline-flex w-full cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold select-none"
          style={{ color: "var(--adm-text-muted)" }}
        >
          <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
          <span>
            {row.internalNotes
              ? "Internal note & context (saved)"
              : "Internal note & context"}
          </span>
        </summary>
        <div className="mt-2.5 space-y-2">
          {row.pageContext && (
            <p className="font-mono text-[10px]" style={{ color: "var(--adm-text-muted)" }}>
              Page: {row.pageContext}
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
              {noteSaving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
