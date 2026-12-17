import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Globe,
  ScanLine,
  Users,
  XCircle,
} from "lucide-react";

import {
  AdminCard,
  BarList,
  EmptyState,
  SkeletonBlock,
  SparkBarChart,
  StatTile,
  StatusPill,
} from "@/components/admin/admin-primitives";
import {
  formatAdminShortTime,
  type AdminTabId,
} from "@/components/admin/admin-types";
import type {
  AdminHealth,
  AdminOverview,
  AdminRegistrationDay,
} from "@/lib/admin.functions";
import type { MarketServiceStatus } from "@/lib/market-types";

export function AdminOverviewView({
  overview,
  overviewLoading,
  overviewError,
  health,
  healthLoading,
  diagnostics,
  registrationTrend,
  trendLoading,
  unresolvedErrorCount,
  openFeedbackCount,
  onNavigate,
  mobile = false,
}: {
  overview: AdminOverview | undefined;
  overviewLoading: boolean;
  overviewError: string | null;
  health: AdminHealth | undefined;
  healthLoading: boolean;
  diagnostics: MarketServiceStatus | undefined;
  registrationTrend: AdminRegistrationDay[] | undefined;
  trendLoading: boolean;
  unresolvedErrorCount: number | null;
  openFeedbackCount: number | null;
  onNavigate: (tab: AdminTabId) => void;
  mobile?: boolean;
}) {
  const services = health?.services ?? [];
  const healthyCount = services.filter((s) => s.ok).length;
  const allServicesHealthy = services.length > 0 && healthyCount === services.length;

  const marketOverall = diagnostics?.overall ?? (health?.marketData.ok ? "healthy" : "unknown");
  const marketLabel =
    marketOverall === "healthy"
      ? "Healthy"
      : marketOverall === "degraded"
        ? "Degraded"
        : marketOverall === "down"
          ? "Down"
          : healthLoading
            ? "Checking…"
            : "Unavailable";

  const marketTone =
    marketOverall === "healthy"
      ? "success"
      : marketOverall === "degraded"
        ? "warning"
        : marketOverall === "down"
          ? "danger"
          : "neutral";

  return (
    <div className="adm-view-enter space-y-5">
      {overviewError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl p-4 text-xs font-medium"
          style={{
            background: "var(--adm-danger-soft)",
            border: "1px solid var(--adm-danger-border)",
            color: "var(--adm-danger)",
          }}
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Overview metrics failed to load</p>
            <p className="mt-0.5 opacity-90">{overviewError}</p>
          </div>
        </div>
      )}

      {/* Desktop KPI Row (Mobile renders its dedicated Field Status Snapshot instead) */}
      {!mobile && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="Registered Users"
            value={overview ? overview.users.registered : overviewLoading ? "…" : "—"}
            sublabel={
              overview
                ? `${overview.users.activeToday.toLocaleString("en-IN")} active today · +${overview.users.newWeek.toLocaleString("en-IN")} (7d)`
                : "Account records"
            }
            icon={<Users className="size-4" />}
            tone="neutral"
            onClick={() => onNavigate("users")}
          />

          <StatTile
            label="Market Data Source"
            value={marketLabel}
            sublabel={
              health?.marketData.records != null
                ? `${health.marketData.records.toLocaleString("en-IN")} records · ${health.marketData.latestArrivalDate ?? "Verified"}`
                : health?.marketData.detail ?? "AGMARKNET probe"
            }
            icon={<Database className="size-4" />}
            tone={marketTone}
            onClick={() => onNavigate("market")}
          />

          <StatTile
            label="Unresolved Errors"
            value={unresolvedErrorCount ?? "…"}
            sublabel={
              openFeedbackCount !== null
                ? `${openFeedbackCount} open farmer report${openFeedbackCount === 1 ? "" : "s"}`
                : "Application & provider logs"
            }
            icon={<AlertTriangle className="size-4" />}
            tone={
              unresolvedErrorCount === null
                ? "neutral"
                : unresolvedErrorCount > 0
                  ? "danger"
                  : "success"
            }
            onClick={() => onNavigate("errors")}
          />

          <StatTile
            label="Diagnoses & Advisory"
            value={overview ? overview.users.diagnoses : overviewLoading ? "…" : "—"}
            sublabel={
              overview
                ? `${overview.users.diagnosesToday} today · ${overview.users.conversations.toLocaleString("en-IN")} sessions`
                : "Crop scans & questions"
            }
            icon={<ScanLine className="size-4" />}
            tone="info"
            onClick={() => onNavigate("diagnostics")}
          />
        </div>
      )}

      {/* Charts Row */}
      <div className="grid gap-5 lg:grid-cols-2">
        <AdminCard
          title="Registration Velocity"
          subtitle="Daily new farmer accounts over the last 30 days"
          icon={<Users className="size-4" />}
          action={
            overview ? (
              <StatusPill label={`+${overview.users.newToday} today`} tone="success" />
            ) : undefined
          }
        >
          {trendLoading ? (
            <SkeletonBlock rows={4} />
          ) : (
            <SparkBarChart
              series={registrationTrend ?? []}
              emptyTitle="No registration data in the last 30 days"
            />
          )}
        </AdminCard>

        <AdminCard
          title="Platform Activity"
          subtitle="Tracked farmer sessions and events over the last 30 days"
          icon={<Activity className="size-4" />}
          action={
            overview ? (
              <StatusPill
                label={`${overview.tracking.sessions24h.toLocaleString("en-IN")} sessions (24h)`}
                tone="neutral"
              />
            ) : undefined
          }
        >
          {overviewLoading ? (
            <SkeletonBlock rows={4} />
          ) : (
            <SparkBarChart
              series={overview?.tracking.daily ?? []}
              emptyTitle="No activity events recorded yet"
            />
          )}
        </AdminCard>
      </div>

      {/* Service Health + Live Activity */}
      <div className="grid gap-5 lg:grid-cols-12">
        <AdminCard
          className="lg:col-span-6"
          title="Upstream Service Probes"
          subtitle="Live reachability checks across database, auth, weather, and market APIs"
          icon={<Cpu className="size-4" />}
          action={
            services.length > 0 ? (
              <StatusPill
                label={
                  allServicesHealthy
                    ? `All ${services.length} Healthy`
                    : `${healthyCount}/${services.length} Healthy`
                }
                tone={allServicesHealthy ? "success" : "warning"}
                dot
              />
            ) : undefined
          }
        >
          {healthLoading ? (
            <SkeletonBlock rows={4} />
          ) : !services.length ? (
            <EmptyState title="Service probes unavailable" />
          ) : (
            <ul className="space-y-2">
              {services.map((service) => (
                <li
                  key={service.name}
                  className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {service.ok ? (
                      <CheckCircle2
                        className="size-4 shrink-0"
                        style={{ color: "var(--adm-accent)" }}
                      />
                    ) : (
                      <XCircle
                        className="size-4 shrink-0"
                        style={{ color: "var(--adm-danger)" }}
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        className="truncate text-xs font-semibold"
                        style={{ color: "var(--adm-text)" }}
                      >
                        {service.name}
                      </p>
                      <p
                        className="truncate text-[11px]"
                        style={{ color: "var(--adm-text-muted)" }}
                      >
                        {service.detail}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {service.latencyMs != null && (
                      <span
                        className="font-mono text-[11px] tabular-nums"
                        style={{ color: "var(--adm-text-muted)" }}
                      >
                        {service.latencyMs}ms
                      </span>
                    )}
                    <StatusPill
                      label={service.ok ? "OK" : "Down"}
                      tone={service.ok ? "success" : "danger"}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard
          className="lg:col-span-6"
          title="Recent Activity Feed"
          subtitle="Latest anonymous farmer navigation and feature usage"
          icon={<Clock className="size-4" />}
          action={
            <button
              type="button"
              onClick={() => onNavigate("errors")}
              className="adm-btn inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
            >
              <span>Logs</span>
              <ArrowUpRight className="size-3" />
            </button>
          }
        >
          {overviewLoading ? (
            <SkeletonBlock rows={5} />
          ) : !overview?.tracking.recent.length ? (
            <EmptyState
              icon={<Clock className="size-5" />}
              title="No recent activity"
              description="Events populate automatically as farmers use the app."
            />
          ) : (
            <ul className="space-y-1.5">
              {overview.tracking.recent.slice(0, 7).map((item, idx) => (
                <li
                  key={`${item.at}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs"
                  style={{ background: "var(--adm-surface-subtle)" }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: "var(--adm-accent)" }}
                    />
                    <span
                      className="truncate font-medium"
                      style={{ color: "var(--adm-text)" }}
                    >
                      {item.label ?? item.page ?? item.event.replaceAll("_", " ")}
                    </span>
                    <span
                      className="hidden shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] sm:inline"
                      style={{
                        background: "var(--adm-surface-hover)",
                        color: "var(--adm-text-muted)",
                      }}
                    >
                      {item.event}
                    </span>
                  </div>
                  <span
                    className="shrink-0 font-mono text-[11px] tabular-nums"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    {formatAdminShortTime(item.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>

      {/* Audience & Crop Interest */}
      <div className="grid gap-5 md:grid-cols-2">
        <AdminCard
          title="Most Viewed Crops"
          subtitle="Top crop selections in the past 30 days"
          icon={<Database className="size-4" />}
        >
          {overviewLoading ? (
            <SkeletonBlock rows={4} />
          ) : (
            <BarList
              rows={overview?.tracking.topCrops ?? []}
              emptyTitle="No crop selections recorded yet"
            />
          )}
        </AdminCard>

        <AdminCard
          title="Languages & Devices"
          subtitle="Active farmer locale distribution"
          icon={<Globe className="size-4" />}
        >
          {overviewLoading ? (
            <SkeletonBlock rows={4} />
          ) : (
            <BarList
              rows={overview?.tracking.languages ?? []}
              emptyTitle="No locale data recorded yet"
            />
          )}
        </AdminCard>
      </div>
    </div>
  );
}
