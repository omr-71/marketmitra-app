import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CheckCircle2,
  Database,
  ExternalLink,
  Landmark,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import {
  AdminCard,
  EmptyState,
  SegmentedControl,
  SkeletonBlock,
  StatTile,
  StatusPill,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import { INDIA_STATES_UTS, SCHEME_CATEGORIES, type SchemeCategoryId } from "@/lib/schemes";
import {
  approveSchemeCandidate,
  dismissSchemeCandidate,
  getAdminSchemeQueue,
  seedFarmerSchemesToDb,
  triggerAdminSchemeSync,
  type AdminSchemeCandidate,
} from "@/lib/schemes.functions";

type EditDraft = {
  slug: string;
  level: "central" | "state";
  stateCode: string;
  category: SchemeCategoryId;
  titleEn: string;
  benefitEn: string;
  summaryEn: string;
  portalUrl: string;
  sendPush: boolean;
};

function draftFromCandidate(cand: AdminSchemeCandidate): EditDraft {
  const dj = cand.draftJson ?? {};
  const rawLevel = dj.level === "state" || cand.detectedState !== "IN" ? "state" : "central";
  const rawCat = String(dj.category ?? "cash") as SchemeCategoryId;
  const validCat = SCHEME_CATEGORIES.some((c) => c.id === rawCat) ? rawCat : "cash";

  return {
    slug: String(dj.slug ?? cand.canonicalKey.replace(/^[a-z]+:/, "").slice(0, 64)),
    level: rawLevel,
    stateCode: rawLevel === "state" ? cand.detectedState || "MH" : "IN",
    category: validCat,
    titleEn: String(dj.title?.en ?? cand.rawTitle).slice(0, 150),
    benefitEn: String(
      dj.benefitHeadline?.en ??
        (cand.rawSummary || "Official scheme update — verify details on portal"),
    ).slice(0, 190),
    summaryEn: String(dj.summary?.en ?? cand.rawSummary ?? cand.rawTitle).slice(0, 750),
    portalUrl: String(dj.portalUrl ?? cand.rawUrl),
    sendPush: true,
  };
}

export function AdminSchemesQueueView() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "rejected">("pending");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const queueQuery = useQuery({
    queryKey: ["admin", "scheme-queue"],
    queryFn: () => getAdminSchemeQueue(),
    staleTime: 30_000,
  });

  const refreshQueue = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "scheme-queue"] });
    void queryClient.invalidateQueries({ queryKey: ["farmer-schemes", "published"] });
  };

  const syncMutation = useMutation({
    mutationFn: () => triggerAdminSchemeSync(),
    onSuccess: (res) => {
      setBanner({
        tone: res.ok ? "success" : "danger",
        text: `Sync complete: seeded ${res.seededCount}, checked ${res.sourcesChecked} feeds + ${res.portalsChecked} portals, auto-published ${res.autoPublishedCount}, queued ${res.pendingQueuedCount} borderline, sent ${res.pushesSentCount} push alert(s).${res.errors.length ? ` Warnings: ${res.errors.slice(0, 2).join(" | ")}` : ""}`,
      });
      refreshQueue();
    },
    onError: (err) => {
      setBanner({
        tone: "danger",
        text: err instanceof Error ? err.message : "Sync failed.",
      });
    },
  });

  const seedMutation = useMutation({
    mutationFn: () => seedFarmerSchemesToDb(),
    onSuccess: (res) => {
      setBanner({
        tone: res.ok ? "success" : "danger",
        text: res.ok
          ? `Seeded ${res.upserted} verified All-India schemes into public.farmer_schemes.`
          : `Seed failed: ${res.error ?? "unknown error"}`,
      });
      refreshQueue();
    },
    onError: (err) => {
      setBanner({
        tone: "danger",
        text: err instanceof Error ? err.message : "Seed failed.",
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: ({ candidateId, draft }: { candidateId: string; draft: EditDraft }) =>
      approveSchemeCandidate({
        data: {
          candidateId,
          slug: draft.slug,
          level: draft.level,
          stateCode: draft.stateCode,
          category: draft.category,
          titleEn: draft.titleEn,
          benefitEn: draft.benefitEn,
          summaryEn: draft.summaryEn,
          portalUrl: draft.portalUrl,
          sendPush: draft.sendPush,
        },
      }),
    onSuccess: (res) => {
      const pushNote = res.pushResult
        ? res.pushResult.skippedDuplicate
          ? " Push already sent previously (deduped)."
          : ` FCM push accepted by ${res.pushResult.accepted}/${res.pushResult.eligibleDevices} devices.`
        : " Published without push.";
      setBanner({
        tone: "success",
        text: `Published /schemes/${res.slug}.${pushNote}`,
      });
      setEditingId(null);
      setEditDraft(null);
      refreshQueue();
    },
    onError: (err) => {
      setBanner({
        tone: "danger",
        text: err instanceof Error ? err.message : "Approval failed.",
      });
    },
  });

  const dismissMutation = useMutation({
    mutationFn: (candidateId: string) => dismissSchemeCandidate({ data: { candidateId } }),
    onSuccess: () => {
      setBanner({ tone: "success", text: "Candidate dismissed." });
      if (editingId) {
        setEditingId(null);
        setEditDraft(null);
      }
      refreshQueue();
    },
    onError: (err) => {
      setBanner({
        tone: "danger",
        text: err instanceof Error ? err.message : "Dismiss failed.",
      });
    },
  });

  const data = queueQuery.data;
  const allCandidates = data?.candidates ?? [];
  const pendingCount = allCandidates.filter((c) => c.reviewStatus === "pending").length;
  const approvedCount = allCandidates.filter((c) => c.reviewStatus === "approved").length;
  const rejectedCount = allCandidates.filter((c) => c.reviewStatus === "rejected").length;
  const visibleCandidates = allCandidates.filter((c) => c.reviewStatus === statusFilter);

  return (
    <div className="adm-view-enter space-y-4">
      {banner && (
        <div
          role="status"
          className="rounded-2xl p-3.5 text-xs font-medium"
          style={{
            background:
              banner.tone === "success" ? "var(--adm-accent-soft)" : "var(--adm-danger-soft)",
            border: `1px solid ${banner.tone === "success" ? "var(--adm-accent-border)" : "var(--adm-danger-border)"}`,
            color: banner.tone === "success" ? "var(--adm-accent)" : "var(--adm-danger)",
          }}
        >
          {banner.text}
        </div>
      )}

      {data && !data.tableReady && (
        <div
          role="alert"
          className="rounded-2xl p-4 text-xs leading-relaxed"
          style={{
            background: "var(--adm-warning-soft, rgba(245,158,11,0.12))",
            border: "1px solid rgba(245,158,11,0.35)",
            color: "var(--adm-text)",
          }}
        >
          <strong>Database migration pending:</strong> Run{" "}
          <code>supabase/migrations/20261220170000_farmer_schemes_sync.sql</code> in Supabase SQL
          Editor, then tap <strong>Seed All-India Catalog</strong> below to populate{" "}
          <code>public.farmer_schemes</code>.
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label="Published in DB"
          value={data ? data.publishedCount : queueQuery.isLoading ? "…" : "—"}
          sublabel={`${data?.seedCount ?? 48} in bundled seed`}
          icon={<Landmark className="size-4" />}
          tone="success"
        />
        <StatTile
          label="Pending Review"
          value={data ? data.pendingCount : queueQuery.isLoading ? "…" : "—"}
          sublabel="Awaiting admin approval"
          icon={<Sparkles className="size-4" />}
          tone={data && data.pendingCount > 0 ? "warning" : "neutral"}
        />
        <StatTile
          label="Recent Sync Runs"
          value={data ? data.recentRuns.length : queueQuery.isLoading ? "…" : "—"}
          sublabel="PIB RSS + Portal watch"
          icon={<RefreshCw className="size-4" />}
          tone="info"
        />
        <StatTile
          label="Push Protection"
          value="Zero-Dup"
          sublabel="UNIQUE(scheme_id, event)"
          icon={<Bell className="size-4" />}
          tone="success"
        />
      </div>

      {/* Controls Card */}
      <AdminCard
        title="Scheme Updates Queue"
        subtitle="Runs automatically daily at 06:00 IST via Vercel Cron — high-confidence official schemes auto-publish (max 3 pushes/day); borderline items appear under Pending."
        icon={<Landmark className="size-4" />}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={seedMutation.isPending || !data?.tableReady}
              onClick={() => seedMutation.mutate()}
              className="adm-btn inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
            >
              <Database className="size-3.5" />
              <span>{seedMutation.isPending ? "Seeding…" : "Seed All-India Catalog"}</span>
            </button>

            <button
              type="button"
              disabled={syncMutation.isPending || !data?.tableReady}
              onClick={() => syncMutation.mutate()}
              className="adm-btn-primary inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${syncMutation.isPending ? "animate-spin" : ""}`} />
              <span>{syncMutation.isPending ? "Syncing…" : "Sync Now"}</span>
            </button>
          </div>
        }
      >
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as "pending" | "approved" | "rejected")}
            options={[
              { value: "pending", label: "Pending", count: data?.pendingCount ?? pendingCount },
              { value: "approved", label: "Approved", count: approvedCount },
              { value: "rejected", label: "Dismissed", count: rejectedCount },
            ]}
          />
        </div>

        {queueQuery.isLoading ? (
          <SkeletonBlock rows={4} />
        ) : visibleCandidates.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="size-5" />}
            title={
              statusFilter === "pending"
                ? "Queue is clean — no pending announcements"
                : `No ${statusFilter} candidates yet`
            }
            description="Tap 'Sync Now' to fetch today's official PIB agriculture press releases and portal updates."
          />
        ) : (
          <div className="space-y-3">
            {visibleCandidates.map((cand) => {
              const isEditing = editingId === cand.id && editDraft !== null;
              const draft = isEditing ? editDraft : draftFromCandidate(cand);

              return (
                <div
                  key={cand.id}
                  className="rounded-2xl p-4"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill label={cand.sourceType.toUpperCase()} tone="info" />
                        <StatusPill label={cand.detectedState} tone="neutral" />
                        {cand.draftJson?.autoPublished && (
                          <StatusPill label="Auto-published" tone="success" />
                        )}
                        {typeof cand.draftJson?.confidenceScore === "number" && (
                          <StatusPill
                            label={`Score ${cand.draftJson.confidenceScore}`}
                            tone={cand.draftJson.confidenceScore >= 75 ? "success" : "warning"}
                          />
                        )}
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {formatAdminDateTime(cand.createdAt)}
                        </span>
                      </div>
                      <h3
                        className="mt-2 text-sm font-bold leading-snug"
                        style={{ color: "var(--adm-text)" }}
                      >
                        {cand.rawTitle}
                      </h3>
                      {cand.rawSummary && (
                        <p
                          className="mt-1 line-clamp-3 text-xs leading-relaxed"
                          style={{ color: "var(--adm-text-secondary)" }}
                        >
                          {cand.rawSummary}
                        </p>
                      )}
                      <a
                        href={cand.rawUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2"
                        style={{ color: "var(--adm-accent)" }}
                      >
                        <span>Open official source</span>
                        <ExternalLink className="size-3" />
                      </a>
                    </div>
                  </div>

                  {isEditing && editDraft && (
                    <div
                      className="mt-3 grid gap-2.5 rounded-xl p-3 sm:grid-cols-2"
                      style={{
                        background: "var(--adm-surface)",
                        border: "1px solid var(--adm-border)",
                      }}
                    >
                      <label
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Scheme Title (EN)
                        <input
                          value={editDraft.titleEn}
                          onChange={(e) => setEditDraft({ ...editDraft, titleEn: e.target.value })}
                          className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs"
                          style={{
                            borderColor: "var(--adm-border)",
                            background: "var(--adm-surface-subtle)",
                            color: "var(--adm-text)",
                          }}
                        />
                      </label>
                      <label
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Slug (URL path)
                        <input
                          value={editDraft.slug}
                          onChange={(e) => setEditDraft({ ...editDraft, slug: e.target.value })}
                          className="mt-1 h-9 w-full rounded-lg border px-2.5 font-mono text-xs"
                          style={{
                            borderColor: "var(--adm-border)",
                            background: "var(--adm-surface-subtle)",
                            color: "var(--adm-text)",
                          }}
                        />
                      </label>
                      <label
                        className="text-[11px] font-semibold sm:col-span-2"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Benefit Headline (plain ₹ / concrete help)
                        <input
                          value={editDraft.benefitEn}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, benefitEn: e.target.value })
                          }
                          className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs"
                          style={{
                            borderColor: "var(--adm-border)",
                            background: "var(--adm-surface-subtle)",
                            color: "var(--adm-text)",
                          }}
                        />
                      </label>
                      <label
                        className="text-[11px] font-semibold sm:col-span-2"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Plain-Language Summary
                        <textarea
                          rows={2}
                          value={editDraft.summaryEn}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, summaryEn: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border p-2 text-xs"
                          style={{
                            borderColor: "var(--adm-border)",
                            background: "var(--adm-surface-subtle)",
                            color: "var(--adm-text)",
                          }}
                        />
                      </label>
                      <label
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Level & State
                        <div className="mt-1 flex gap-1.5">
                          <select
                            value={editDraft.level}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                level: e.target.value === "state" ? "state" : "central",
                                stateCode:
                                  e.target.value === "state" ? editDraft.stateCode || "MH" : "IN",
                              })
                            }
                            className="h-9 rounded-lg border px-2 text-xs"
                            style={{
                              borderColor: "var(--adm-border)",
                              background: "var(--adm-surface-subtle)",
                              color: "var(--adm-text)",
                            }}
                          >
                            <option value="central">Central</option>
                            <option value="state">State</option>
                          </select>
                          {editDraft.level === "state" && (
                            <select
                              value={editDraft.stateCode}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, stateCode: e.target.value })
                              }
                              className="h-9 flex-1 rounded-lg border px-2 text-xs"
                              style={{
                                borderColor: "var(--adm-border)",
                                background: "var(--adm-surface-subtle)",
                                color: "var(--adm-text)",
                              }}
                            >
                              {INDIA_STATES_UTS.map((s) => (
                                <option key={s.code} value={s.code}>
                                  {s.name.en} ({s.code})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </label>
                      <label
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Category
                        <select
                          value={editDraft.category}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              category: e.target.value as SchemeCategoryId,
                            })
                          }
                          className="mt-1 h-9 w-full rounded-lg border px-2 text-xs"
                          style={{
                            borderColor: "var(--adm-border)",
                            background: "var(--adm-surface-subtle)",
                            color: "var(--adm-text)",
                          }}
                        >
                          {SCHEME_CATEGORIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label.en}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label
                        className="text-[11px] font-semibold sm:col-span-2"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        Official Portal URL
                        <input
                          value={editDraft.portalUrl}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, portalUrl: e.target.value })
                          }
                          className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs"
                          style={{
                            borderColor: "var(--adm-border)",
                            background: "var(--adm-surface-subtle)",
                            color: "var(--adm-text)",
                          }}
                        />
                      </label>
                      <label
                        className="flex items-center gap-2 text-xs font-semibold sm:col-span-2"
                        style={{ color: "var(--adm-text)" }}
                      >
                        <input
                          type="checkbox"
                          checked={editDraft.sendPush}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, sendPush: e.target.checked })
                          }
                        />
                        <span>Send deduped FCM push notification to matching farmers</span>
                      </label>
                    </div>
                  )}

                  {cand.reviewStatus === "pending" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={approveMutation.isPending}
                        onClick={() => approveMutation.mutate({ candidateId: cand.id, draft })}
                        className="adm-btn-primary inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                      >
                        <Send className="size-3.5" />
                        <span>
                          {approveMutation.isPending
                            ? "Publishing…"
                            : draft.sendPush
                              ? "Approve & Publish + Send Push"
                              : "Approve & Publish"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                            setEditDraft(null);
                          } else {
                            setEditingId(cand.id);
                            setEditDraft(draftFromCandidate(cand));
                          }
                        }}
                        className="adm-btn inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                      >
                        <Pencil className="size-3.5" />
                        <span>{isEditing ? "Close Editor" : "Edit"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={dismissMutation.isPending}
                        onClick={() => dismissMutation.mutate(cand.id)}
                        className="adm-btn-danger inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                      >
                        <Trash2 className="size-3.5" />
                        <span>Dismiss</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </AdminCard>

      {/* Recent Daily Sync Runs */}
      <AdminCard
        title="Recent Sync Runs"
        subtitle="Latest automated and manual executions logged in scheme_sync_runs"
        icon={<RefreshCw className="size-4" />}
      >
        {!data?.recentRuns.length ? (
          <p className="text-xs" style={{ color: "var(--adm-text-muted)" }}>
            No sync runs logged yet.
          </p>
        ) : (
          <div className="space-y-2">
            {data.recentRuns.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
                style={{
                  background: "var(--adm-surface-subtle)",
                  border: "1px solid var(--adm-border)",
                }}
              >
                <div className="min-w-0">
                  <span className="font-mono text-[11px]" style={{ color: "var(--adm-text)" }}>
                    {formatAdminDateTime(run.startedAt)}
                  </span>
                  <span className="ml-2 text-[11px]" style={{ color: "var(--adm-text-secondary)" }}>
                    {run.seededCount > 0 ? `${run.seededCount} seeded · ` : ""}
                    {run.sourcesChecked} feeds · {run.portalsChecked} portals ·{" "}
                    <strong>{run.autoPublishedCount}</strong> auto-published ·{" "}
                    <strong>{run.pushesSentCount}</strong> push
                  </span>
                </div>
                <StatusPill
                  label={run.errors.length === 0 ? "Clean" : `${run.errors.length} warnings`}
                  tone={run.errors.length === 0 ? "success" : "warning"}
                />
              </div>
            ))}
          </div>
        )}
      </AdminCard>
    </div>
  );
}
