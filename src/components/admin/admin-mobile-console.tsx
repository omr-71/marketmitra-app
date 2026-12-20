import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Grid2x2,
  Home,
  Loader2,
  LogOut,
  MessageSquare,
  Moon,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Settings,
  ShieldAlert,
  Sun,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  describeFcmTestResult,
  type FcmTestResult,
} from "@/components/admin-fcm-test";
import {
  BottomSheet,
  EmptyState,
  SegmentedControl,
  SkeletonBlock,
  StatusPill,
} from "@/components/admin/admin-primitives";
import {
  ADMIN_NAV_ITEMS,
  formatAdminDateTime,
  formatFeedbackCategory,
  getAdminNavItem,
  type AdminTabId,
  type AdminThemeMode,
} from "@/components/admin/admin-types";
import { LogoMark } from "@/components/brand";
import { supabase } from "@/integrations/supabase/client";
import {
  getAdminErrors,
  getAdminFeedback,
  resolveAdminError,
  updateAdminFeedbackStatus,
  type AdminHealth,
  type AdminOverview,
} from "@/lib/admin.functions";
import type { MarketServiceStatus } from "@/lib/market-types";
import { sendAdminFcmTest } from "@/lib/notification.functions";

/* --------------------------------------------------- Mobile Field Snapshot */

function FieldStatusSnapshot({
  overview,
  health,
  diagnostics,
  unresolvedErrorCount,
  onSelectTab,
}: {
  overview: AdminOverview | undefined;
  health: AdminHealth | undefined;
  diagnostics: MarketServiceStatus | undefined;
  unresolvedErrorCount: number | null;
  onSelectTab: (tab: AdminTabId) => void;
}) {
  const marketState =
    diagnostics?.overall ?? (health?.marketData.ok ? "healthy" : "unknown");
  const marketText =
    marketState === "healthy"
      ? "Healthy"
      : marketState === "degraded"
        ? "Degraded"
        : marketState === "down"
          ? "Down"
          : "Checking";
  const marketColor =
    marketState === "healthy"
      ? "var(--adm-accent)"
      : marketState === "degraded"
        ? "var(--adm-warn)"
        : marketState === "down"
          ? "var(--adm-danger)"
          : "var(--adm-text-muted)";

  const errorsCount = unresolvedErrorCount ?? 0;

  return (
    <section aria-label="Field Status Snapshot" className="grid grid-cols-3 gap-2">
      <button
        type="button"
        onClick={() => onSelectTab("users")}
        className="adm-glass flex flex-col items-start rounded-2xl p-3 text-left active:scale-[0.98]"
      >
        <span
          className="flex items-center gap-1 text-[10px] font-semibold"
          style={{ color: "var(--adm-text-muted)" }}
        >
          <Users className="size-3" />
          Active
        </span>
        <span
          className="mt-1 font-mono text-lg font-bold tabular-nums"
          style={{ color: "var(--adm-text)" }}
        >
          {overview ? overview.users.activeToday.toLocaleString("en-IN") : "—"}
        </span>
        <span
          className="truncate text-[10px]"
          style={{ color: "var(--adm-text-muted)" }}
        >
          {overview ? `${overview.users.registered.toLocaleString("en-IN")} total` : "Users"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab("market")}
        className="adm-glass flex flex-col items-start rounded-2xl p-3 text-left active:scale-[0.98]"
      >
        <span
          className="flex items-center gap-1 text-[10px] font-semibold"
          style={{ color: "var(--adm-text-muted)" }}
        >
          <Database className="size-3" />
          Market
        </span>
        <span
          className="mt-1 text-base font-bold tracking-tight"
          style={{ color: marketColor }}
        >
          {marketText}
        </span>
        <span
          className="truncate font-mono text-[10px]"
          style={{ color: "var(--adm-text-muted)" }}
        >
          {diagnostics?.latestDataDate ?? health?.marketData.latestArrivalDate ?? "AGMARKNET"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab("errors")}
        className="adm-glass flex flex-col items-start rounded-2xl p-3 text-left active:scale-[0.98]"
      >
        <span
          className="flex items-center gap-1 text-[10px] font-semibold"
          style={{ color: "var(--adm-text-muted)" }}
        >
          <AlertTriangle className="size-3" />
          Errors
        </span>
        <span
          className="mt-1 font-mono text-lg font-bold tabular-nums"
          style={{
            color:
              unresolvedErrorCount === null
                ? "var(--adm-text-muted)"
                : errorsCount > 0
                  ? "var(--adm-danger)"
                  : "var(--adm-accent)",
          }}
        >
          {unresolvedErrorCount ?? "—"}
        </span>
        <span
          className="truncate text-[10px]"
          style={{ color: "var(--adm-text-muted)" }}
        >
          {errorsCount > 0 ? "Needs triage" : "All clear"}
        </span>
      </button>
    </section>
  );
}

/* ------------------------------------------- Mobile Incident Triage Cards */

export function MobileIncidentTriageDeck() {
  const qc = useQueryClient();
  const loadErrors = useServerFn(getAdminErrors);
  const resolveError = useServerFn(resolveAdminError);
  const loadFeedback = useServerFn(getAdminFeedback);
  const updateFeedbackStatus = useServerFn(updateAdminFeedbackStatus);

  const [deckMode, setDeckMode] = useState<"errors" | "reports">("errors");
  const [index, setIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const startXRef = useRef<number | null>(null);

  const errorsQuery = useQuery({
    queryKey: [
      "admin",
      "errors",
      { service: "all", severity: "all", status: "unresolved", since: null },
    ],
    queryFn: () =>
      loadErrors({
        data: { service: "all", severity: "all", status: "unresolved", since: null },
      }),
    retry: false,
  });

  const feedbackQuery = useQuery({
    queryKey: ["admin", "feedback", "mobile-triage"],
    queryFn: () =>
      loadFeedback({
        data: { search: "", status: "new", page: 1, pageSize: 25 },
      }),
    retry: false,
  });

  const resolveErrorMutation = useMutation({
    mutationFn: resolveError,
    onSuccess: () => {
      toast.success("Incident resolved.");
      void qc.invalidateQueries({ queryKey: ["admin", "errors"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const resolveFeedbackMutation = useMutation({
    mutationFn: updateFeedbackStatus,
    onSuccess: () => {
      toast.success("Farmer report resolved.");
      void qc.invalidateQueries({ queryKey: ["admin", "feedback"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const errorItems = errorsQuery.data ?? [];
  const reportItems = feedbackQuery.data?.items ?? [];
  const activeCount = deckMode === "errors" ? errorItems.length : reportItems.length;
  const safeIndex = activeCount > 0 ? Math.min(index, activeCount - 1) : 0;

  const goPrev = () => {
    if (activeCount <= 1) return;
    setIndex((current) => (current <= 0 ? activeCount - 1 : current - 1));
  };

  const goNext = () => {
    if (activeCount <= 1) return;
    setIndex((current) => (current >= activeCount - 1 ? 0 : current + 1));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startXRef.current = e.clientX;
    setDragOffset(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null) return;
    const delta = e.clientX - startXRef.current;
    setDragOffset(Math.max(-96, Math.min(96, delta)));
  };

  const handlePointerEnd = () => {
    if (startXRef.current === null) return;
    if (dragOffset < -48) {
      goNext();
    } else if (dragOffset > 48) {
      goPrev();
    }
    startXRef.current = null;
    setDragOffset(0);
  };

  const isLoading = deckMode === "errors" ? errorsQuery.isLoading : feedbackQuery.isLoading;
  const currentError = deckMode === "errors" ? errorItems[safeIndex] : undefined;
  const currentReport = deckMode === "reports" ? reportItems[safeIndex] : undefined;

  return (
    <section
      aria-label="Incident Triage Cards"
      className="adm-glass rounded-3xl p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold tracking-tight" style={{ color: "var(--adm-text)" }}>
            Incident Triage
          </h2>
          <p className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
            Swipe or tap to triage one item at a time
          </p>
        </div>
        {activeCount > 0 && (
          <span
            className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
            style={{
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
              color: "var(--adm-text-secondary)",
            }}
          >
            {safeIndex + 1} / {activeCount}
          </span>
        )}
      </div>

      <SegmentedControl
        fullWidth
        value={deckMode}
        onChange={(next) => {
          setDeckMode(next);
          setIndex(0);
        }}
        options={[
          { value: "errors", label: "Errors", count: errorItems.length },
          { value: "reports", label: "New Reports", count: reportItems.length },
        ]}
      />

      <div className="mt-3.5">
        {isLoading ? (
          <SkeletonBlock rows={4} />
        ) : activeCount === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="size-6" />}
            title={
              deckMode === "errors" ? "Zero open errors" : "No pending farmer reports"
            }
            description="Your triage queue is clear."
          />
        ) : (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            style={{
              transform: `translateX(${dragOffset}px)`,
              transition: dragOffset === 0 ? "transform 180ms ease" : "none",
              touchAction: "pan-y",
              background: "var(--adm-surface-strong)",
              border: "1px solid var(--adm-border-strong)",
              boxShadow: "var(--adm-shadow-sm)",
            }}
            className="select-none rounded-2xl p-4"
          >
            {currentError && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusPill
                    label={currentError.service.replaceAll("_", " ")}
                    tone="neutral"
                  />
                  <StatusPill
                    label={currentError.severity}
                    tone={
                      currentError.severity === "critical" ||
                      currentError.severity === "error"
                        ? "danger"
                        : "warning"
                    }
                  />
                </div>
                <p
                  className="mt-2.5 text-sm font-bold"
                  style={{ color: "var(--adm-text)" }}
                >
                  {currentError.error_type}
                </p>
                <p
                  className="mt-1.5 line-clamp-4 break-words text-xs leading-relaxed"
                  style={{ color: "var(--adm-text-secondary)" }}
                >
                  {currentError.message}
                </p>
                <p
                  className="mt-2.5 font-mono text-[10px]"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  {formatAdminDateTime(currentError.created_at)}
                  {currentError.provider ? ` · ${currentError.provider}` : ""}
                </p>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={activeCount <= 1}
                    aria-label="Previous incident"
                    className="adm-btn grid size-10 shrink-0 place-items-center rounded-xl disabled:opacity-35"
                  >
                    <ChevronLeft className="size-4" />
                  </button>

                  {currentError.service !== "market_data" ? (
                    <button
                      type="button"
                      disabled={resolveErrorMutation.isPending}
                      onClick={() =>
                        resolveErrorMutation.mutate({ data: { id: currentError.id } })
                      }
                      className="adm-btn-primary inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
                    >
                      {resolveErrorMutation.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Check className="size-4" />
                      )}
                      <span>Resolve Error</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={goNext}
                      className="adm-btn inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold"
                    >
                      <span>Provider log · Next</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={goNext}
                    disabled={activeCount <= 1}
                    aria-label="Next incident"
                    className="adm-btn grid size-10 shrink-0 place-items-center rounded-xl disabled:opacity-35"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </>
            )}

            {currentReport && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusPill
                    label={
                      currentReport.feedbackType === "report_problem"
                        ? "Problem"
                        : "Feedback"
                    }
                    tone={
                      currentReport.feedbackType === "report_problem" ? "danger" : "info"
                    }
                  />
                  <StatusPill
                    label={formatFeedbackCategory(
                      currentReport.category,
                      currentReport.customCategory,
                    )}
                    tone="neutral"
                  />
                </div>
                <p
                  className="mt-2.5 text-sm font-bold"
                  style={{ color: "var(--adm-text)" }}
                >
                  {currentReport.subject}
                </p>
                <p
                  className="mt-1.5 line-clamp-4 whitespace-pre-wrap break-words text-xs leading-relaxed"
                  style={{ color: "var(--adm-text-secondary)" }}
                >
                  {currentReport.message}
                </p>
                <p
                  className="mt-2.5 text-[11px]"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  {currentReport.userFullName || "Anonymous"}
                  {currentReport.userLocation ? ` · ${currentReport.userLocation}` : ""} ·{" "}
                  {formatAdminDateTime(currentReport.createdAt)}
                </p>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={activeCount <= 1}
                    aria-label="Previous report"
                    className="adm-btn grid size-10 shrink-0 place-items-center rounded-xl disabled:opacity-35"
                  >
                    <ChevronLeft className="size-4" />
                  </button>

                  <button
                    type="button"
                    disabled={resolveFeedbackMutation.isPending}
                    onClick={() =>
                      resolveFeedbackMutation.mutate({
                        data: { id: currentReport.id, status: "resolved" },
                      })
                    }
                    className="adm-btn-primary inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
                  >
                    {resolveFeedbackMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Check className="size-4" />
                    )}
                    <span>Mark Resolved</span>
                  </button>

                  <button
                    type="button"
                    onClick={goNext}
                    disabled={activeCount <= 1}
                    aria-label="Next report"
                    className="adm-btn grid size-10 shrink-0 place-items-center rounded-xl disabled:opacity-35"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------- One-Tap Quick Trigger Sheet */

function QuickTriggerSheet({
  open,
  onClose,
  onRefreshAll,
  onClearCache,
  isSyncing,
}: {
  open: boolean;
  onClose: () => void;
  onRefreshAll: () => Promise<void>;
  onClearCache: () => Promise<void>;
  isSyncing: boolean;
}) {
  const sendTest = useServerFn(sendAdminFcmTest);
  const [pushResult, setPushResult] = useState<FcmTestResult | null>(null);
  const [cacheTimestamp, setCacheTimestamp] = useState<string | null>(null);

  const pushMutation = useMutation({
    mutationFn: () => sendTest({ data: {} }),
    onSuccess: (value) => {
      const res = value as FcmTestResult;
      setPushResult(res);
      const summary = describeFcmTestResult(res);
      if (summary.ok) {
        toast.success("Test push accepted by FCM.");
      } else if (summary.message) {
        toast.warning(summary.message);
      }
    },
    onError: (error) => {
      setPushResult({
        status:
          error instanceof Error && /authorized|forbidden/i.test(error.message)
            ? "authorization_error"
            : "delivery_error",
      });
      toast.error("Test push failed.");
    },
  });

  const pushSummary = describeFcmTestResult(pushResult);

  const triggerCacheRefresh = async () => {
    await onClearCache();
    setCacheTimestamp(
      new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
    );
  };

  const triggerLiveSync = async () => {
    await onRefreshAll();
    setCacheTimestamp(
      new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
    );
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Quick Triggers"
      subtitle="Mobile one-tap operational actions with live confirmation"
    >
      <div className="space-y-3">
        {/* Action 1: Instant Test Push */}
        <div
          className="rounded-2xl p-4"
          style={{
            background: "var(--adm-surface-subtle)",
            border: "1px solid var(--adm-border)",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold" style={{ color: "var(--adm-text)" }}>
                Instant Test Push
              </p>
              <p className="mt-0.5 text-xs" style={{ color: "var(--adm-text-muted)" }}>
                Sends a live FCM verification alert to your registered admin Android device.
              </p>
            </div>
            <button
              type="button"
              disabled={pushMutation.isPending}
              onClick={() => {
                setPushResult(null);
                pushMutation.mutate();
              }}
              className="adm-btn-primary inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              {pushMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <BellRing className="size-4" />
              )}
              <span>{pushMutation.isPending ? "Sending…" : "Send"}</span>
            </button>
          </div>

          {pushSummary.message && (
            <div
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl p-3 text-xs font-medium"
              style={{
                background: pushSummary.ok
                  ? "var(--adm-accent-soft)"
                  : "var(--adm-warn-soft)",
                border: `1px solid ${
                  pushSummary.ok ? "var(--adm-accent-border)" : "var(--adm-warn-border)"
                }`,
                color: pushSummary.ok ? "var(--adm-accent)" : "var(--adm-warn)",
              }}
            >
              {pushSummary.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0" />
              )}
              <span>{pushSummary.message}</span>
            </div>
          )}
        </div>

        {/* Action 2: Cache Refresh Trigger */}
        <div
          className="rounded-2xl p-4"
          style={{
            background: "var(--adm-surface-subtle)",
            border: "1px solid var(--adm-border)",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold" style={{ color: "var(--adm-text)" }}>
                Flush Cache & Refresh
              </p>
              <p className="mt-0.5 text-xs" style={{ color: "var(--adm-text-muted)" }}>
                Clears local admin query cache and re-fetches upstream health and records.
              </p>
            </div>
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void triggerCacheRefresh()}
              className="adm-btn inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              <RotateCcw className={`size-4 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Running…" : "Flush"}</span>
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void triggerLiveSync()}
              className="adm-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span>Re-probe live feeds</span>
            </button>
            {cacheTimestamp && (
              <span
                className="inline-flex items-center gap-1 font-mono text-[11px]"
                style={{ color: "var(--adm-accent)" }}
              >
                <CheckCircle2 className="size-3.5" />
                Synced {cacheTimestamp}
              </span>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

/* ------------------------------------------- Mobile Console Shell */

export function AdminMobileConsole({
  email,
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  overview,
  health,
  diagnostics,
  unresolvedErrorCount,
  onRefreshAll,
  onClearCache,
  isSyncing,
  children,
}: {
  email: string;
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
  theme: AdminThemeMode;
  onToggleTheme: () => void;
  overview: AdminOverview | undefined;
  health: AdminHealth | undefined;
  diagnostics: MarketServiceStatus | undefined;
  unresolvedErrorCount: number | null;
  onRefreshAll: () => Promise<void>;
  onClearCache: () => Promise<void>;
  isSyncing: boolean;
  children: ReactNode;
}) {
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const currentNav = getAdminNavItem(activeTab);

  const selectAndCloseMore = (tab: AdminTabId) => {
    onSelectTab(tab);
    setMoreSheetOpen(false);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col">
      {/* Compact Sticky Mobile Header */}
      <header
        className="adm-topbar sticky top-0 z-30 px-4 pt-3 pb-2.5"
        style={{ paddingTop: "max(12px, env(safe-area-inset-top, 0px))" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-xl"
              style={{
                background: "var(--adm-accent-soft)",
                border: "1px solid var(--adm-accent-border)",
              }}
            >
              <LogoMark className="size-5" />
            </span>
            <div className="min-w-0">
              <h1
                className="truncate text-sm font-bold tracking-tight"
                style={{ color: "var(--adm-text)" }}
              >
                {currentNav.label}
              </h1>
              <p
                className="truncate text-[10px] font-medium"
                style={{ color: "var(--adm-text-muted)" }}
              >
                MarketMitra Field Console
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setQuickSheetOpen(true)}
              aria-label="Open Quick Triggers"
              className="adm-btn-primary inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
            >
              <Zap className="size-3.5" />
              <span>Quick</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="adm-btn grid size-9 place-items-center rounded-xl"
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </div>
        </div>

        {/* Horizontal Swipeable View Pill Strip — all 7 admin views 1-tap reachable */}
        <nav
          aria-label="Admin views"
          className="adm-no-scrollbar -mx-4 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5"
        >
          {ADMIN_NAV_ITEMS.map((item) => {
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectTab(item.id)}
                className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-all"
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
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Mobile Field Canvas */}
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pt-4 pb-28">
        {/* Mobile-Exclusive #1: Field Status Snapshot pinned at top of Overview */}
        {activeTab === "overview" && (
          <>
            <FieldStatusSnapshot
              overview={overview}
              health={health}
              diagnostics={diagnostics}
              unresolvedErrorCount={unresolvedErrorCount}
              onSelectTab={onSelectTab}
            />
            {/* Mobile-Exclusive #2: Swipe/Tap Incident Triage Deck surfaced directly on Field Home */}
            <MobileIncidentTriageDeck />
          </>
        )}

        {/* On Errors & Logs tab, also place the Swipe/Tap Triage Deck right on top */}
        {activeTab === "errors" && <MobileIncidentTriageDeck />}

        {/* Dedicated View Content */}
        {children}
      </main>

      {/* Mobile Floating Bottom Thumb Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 px-3 pt-2"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="adm-mobile-dock mx-auto flex max-w-md items-center justify-between rounded-2xl px-2 py-1.5">
          <ThumbNavButton
            label="Overview"
            active={activeTab === "overview"}
            icon={<Home className="size-4" />}
            onClick={() => onSelectTab("overview")}
          />

          <ThumbNavButton
            label="Triage"
            active={activeTab === "errors"}
            badge={unresolvedErrorCount && unresolvedErrorCount > 0 ? unresolvedErrorCount : undefined}
            icon={<ShieldAlert className="size-4" />}
            onClick={() => onSelectTab("errors")}
          />

          {/* Center One-Tap Quick Trigger Launcher */}
          <button
            type="button"
            onClick={() => setQuickSheetOpen(true)}
            aria-label="Open One-Tap Quick Trigger Sheet"
            className="adm-btn-primary -mt-4 grid size-12 shrink-0 place-items-center rounded-2xl shadow-lg"
          >
            <Zap className="size-5" />
          </button>

          <ThumbNavButton
            label="Users"
            active={activeTab === "users"}
            icon={<Users className="size-4" />}
            onClick={() => onSelectTab("users")}
          />

          <ThumbNavButton
            label="Console"
            active={
              activeTab === "market" ||
              activeTab === "diagnostics" ||
              activeTab === "push" ||
              activeTab === "feedback" ||
              activeTab === "settings"
            }
            icon={<Grid2x2 className="size-4" />}
            onClick={() => setMoreSheetOpen(true)}
          />
        </div>
      </nav>

      {/* Mobile-Exclusive #3: One-Tap Quick Trigger Sheet */}
      <QuickTriggerSheet
        open={quickSheetOpen}
        onClose={() => setQuickSheetOpen(false)}
        onRefreshAll={onRefreshAll}
        onClearCache={onClearCache}
        isSyncing={isSyncing}
      />

      {/* Console Views & Session Bottom Sheet */}
      <BottomSheet
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="Admin Views"
        subtitle={email}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <SheetNavTile
            label="Market & Data"
            active={activeTab === "market"}
            icon={<Database className="size-4" />}
            onClick={() => selectAndCloseMore("market")}
          />
          <SheetNavTile
            label="Diagnostics & Schemes"
            active={activeTab === "diagnostics"}
            icon={<ScanLine className="size-4" />}
            onClick={() => selectAndCloseMore("diagnostics")}
          />
          <SheetNavTile
            label="Push & Alerts"
            active={activeTab === "push"}
            icon={<Bell className="size-4" />}
            onClick={() => selectAndCloseMore("push")}
          />
          <SheetNavTile
            label="Scheme Queue"
            active={activeTab === "schemes"}
            icon={<Activity className="size-4" />}
            onClick={() => selectAndCloseMore("schemes")}
          />
          <SheetNavTile
            label="Feedback"
            active={activeTab === "feedback"}
            icon={<MessageSquare className="size-4" />}
            onClick={() => selectAndCloseMore("feedback")}
          />
          <SheetNavTile
            label="Settings"
            active={activeTab === "settings"}
            icon={<Settings className="size-4" />}
            onClick={() => selectAndCloseMore("settings")}
          />
          <SheetNavTile
            label="Overview"
            active={activeTab === "overview"}
            icon={<Activity className="size-4" />}
            onClick={() => selectAndCloseMore("overview")}
          />
          <SheetNavTile
            label="Errors & Logs"
            active={activeTab === "errors"}
            icon={<AlertTriangle className="size-4" />}
            onClick={() => selectAndCloseMore("errors")}
          />
        </div>

        <div
          className="mt-4 flex items-center gap-2 pt-4"
          style={{ borderTop: "1px solid var(--adm-border)" }}
        >
          <button
            type="button"
            onClick={onToggleTheme}
            className="adm-btn inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-xs font-semibold"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>
          <button
            type="button"
            onClick={() => void supabase.auth.signOut()}
            className="adm-btn-danger inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-xs font-semibold"
          >
            <LogOut className="size-4" />
            <span>Sign out</span>
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}

function ThumbNavButton({
  label,
  icon,
  active,
  badge,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  active: boolean;
  badge?: number | undefined;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 transition-colors"
      style={{
        color: active ? "var(--adm-accent)" : "var(--adm-text-muted)",
        background: active ? "var(--adm-accent-soft)" : "transparent",
      }}
    >
      {icon}
      <span className="text-[10px] font-semibold">{label}</span>
      {badge !== undefined && (
        <span
          className="absolute top-0.5 right-1.5 min-w-4 rounded-full px-1 text-center font-mono text-[9px] font-bold"
          style={{
            background: "var(--adm-danger)",
            color: "#ffffff",
          }}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

function SheetNavTile({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-2xl p-3.5 text-left transition-colors"
      style={{
        background: active ? "var(--adm-accent-soft)" : "var(--adm-surface-subtle)",
        border: `1px solid ${active ? "var(--adm-accent-border)" : "var(--adm-border)"}`,
        color: active ? "var(--adm-accent)" : "var(--adm-text)",
      }}
    >
      {icon}
      <span className="text-xs font-semibold">{label}</span>
    </button>
  );
}
