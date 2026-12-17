import {
  CloudSun,
  Database,
  Download,
  Layers,
  RefreshCw,
  Search,
  Server,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  EmptyState,
  KeyValueRow,
  SkeletonBlock,
  StatusPill,
  type StatusTone,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import type { AdminHealth } from "@/lib/admin.functions";
import { crops } from "@/lib/crops";
import type { MarketServiceStatus, ProviderStatus } from "@/lib/market-types";

function providerTone(status: ProviderStatus): StatusTone {
  switch (status) {
    case "healthy":
      return "success";
    case "degraded":
      return "warning";
    case "down":
      return "danger";
    case "not_configured":
      return "info";
    default:
      return "neutral";
  }
}

export function AdminMarketView({
  health,
  healthLoading,
  diagnostics,
  diagnosticsLoading,
  onRefresh,
  isRefreshing,
  mobile = false,
}: {
  health: AdminHealth | undefined;
  healthLoading: boolean;
  diagnostics: MarketServiceStatus | undefined;
  diagnosticsLoading: boolean;
  onRefresh: () => void;
  isRefreshing: boolean;
  mobile?: boolean;
}) {
  const [cropQuery, setCropQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"name" | "commodity">("name");

  const filteredCrops = useMemo(() => {
    const q = cropQuery.trim().toLowerCase();
    const list = q
      ? crops.filter(
          (c) =>
            c.name.en.toLowerCase().includes(q) ||
            c.name.mr.toLowerCase().includes(q) ||
            c.name.hi.toLowerCase().includes(q) ||
            c.commodity.toLowerCase().includes(q) ||
            c.commodityAliases?.some((alias) => alias.toLowerCase().includes(q)),
        )
      : [...crops];

    list.sort((a, b) =>
      sortOrder === "commodity"
        ? a.commodity.localeCompare(b.commodity)
        : a.name.en.localeCompare(b.name.en),
    );
    return list;
  }, [cropQuery, sortOrder]);

  const weatherService = health?.services.find((s) =>
    s.name.toLowerCase().includes("weather"),
  );

  const exportCatalogue = () => {
    const header = ["ID", "English Name", "Marathi", "Hindi", "AGMARKNET Commodity Key", "Unit"];
    const rows = crops.map((c) => [
      c.id,
      c.name.en,
      c.name.mr,
      c.name.hi,
      c.commodity,
      c.unit,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `marketmitra-commodity-catalogue-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Commodity catalogue exported.");
  };

  return (
    <div className="adm-view-enter space-y-5">
      {/* Top 2-column summary: Government Market Dataset + Weather Probe */}
      <div className="grid gap-5 lg:grid-cols-12">
        <AdminCard
          className="lg:col-span-7"
          title="Government Market Dataset"
          subtitle="Direct server-side AGMARKNET probe via centralized market provider"
          icon={<Database className="size-4" />}
          action={
            <div className="flex items-center gap-2">
              {health?.marketData && (
                <StatusPill
                  label={health.marketData.ok ? "Reachable" : "Unavailable"}
                  tone={health.marketData.ok ? "success" : "danger"}
                  dot
                />
              )}
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                <span>Probe</span>
              </button>
            </div>
          }
        >
          {healthLoading ? (
            <SkeletonBlock rows={5} />
          ) : !health?.marketData ? (
            <EmptyState
              title="Market dataset probe unavailable"
              description="Retry probing upstream sources to verify connectivity."
            />
          ) : (
            <dl>
              <KeyValueRow label="Primary source" value={health.marketData.source} />
              <KeyValueRow
                label="Connectivity"
                value={health.marketData.ok ? "Online" : "Unavailable"}
              />
              <KeyValueRow
                label="HTTP status"
                value={health.marketData.statusCode?.toString() ?? "Unavailable"}
                mono
              />
              <KeyValueRow
                label="Reported records"
                value={
                  health.marketData.records != null
                    ? health.marketData.records.toLocaleString("en-IN")
                    : "Unavailable"
                }
                mono
              />
              <KeyValueRow
                label="Latest arrival date"
                value={health.marketData.latestArrivalDate ?? "Unavailable"}
                mono
              />
              <KeyValueRow
                label="Source updated"
                value={health.marketData.sourceUpdatedAt ?? "Unavailable"}
                mono
              />
              <KeyValueRow label="Probe detail" value={health.marketData.detail} />
            </dl>
          )}
        </AdminCard>

        <AdminCard
          className="lg:col-span-5"
          title="Weather & Feed Freshness"
          subtitle="Open-Meteo weather probe and aggregated mandi freshness"
          icon={<CloudSun className="size-4" />}
          action={
            diagnostics ? (
              <StatusPill
                label={diagnostics.overall.replaceAll("_", " ")}
                tone={providerTone(diagnostics.overall)}
                dot
              />
            ) : undefined
          }
        >
          {healthLoading && diagnosticsLoading ? (
            <SkeletonBlock rows={4} />
          ) : (
            <dl>
              <KeyValueRow
                label="Weather provider"
                value={
                  weatherService ? (
                    <StatusPill
                      label={weatherService.ok ? "Reachable" : "Unavailable"}
                      tone={weatherService.ok ? "success" : "danger"}
                    />
                  ) : (
                    "Unavailable"
                  )
                }
              />
              <KeyValueRow
                label="Weather latency"
                value={
                  weatherService?.latencyMs != null ? `${weatherService.latencyMs} ms` : "—"
                }
                mono
              />
              <KeyValueRow
                label="Latest market date"
                value={diagnostics?.latestDataDate ?? "Unavailable"}
                mono
              />
              <KeyValueRow
                label="Last successful fetch"
                value={
                  diagnostics?.lastSuccessAt
                    ? formatAdminDateTime(diagnostics.lastSuccessAt)
                    : "Unavailable"
                }
                mono
              />
              <KeyValueRow
                label="Freshness state"
                value={diagnostics?.freshness?.label ?? "Unavailable"}
              />
            </dl>
          )}
        </AdminCard>
      </div>

      {/* Multi-Provider Diagnostics */}
      <AdminCard
        title="Market Data Providers"
        subtitle="24-hour fetch telemetry across configured upstream providers and adapters"
        icon={<Server className="size-4" />}
        action={
          diagnostics ? (
            <StatusPill label={`${diagnostics.providers.length} providers`} tone="neutral" />
          ) : undefined
        }
      >
        {diagnosticsLoading ? (
          <SkeletonBlock rows={4} />
        ) : !diagnostics?.providers.length ? (
          <EmptyState
            icon={<Server className="size-5" />}
            title="Provider diagnostics unavailable"
            description="No provider telemetry was returned by the server."
          />
        ) : mobile ? (
          /* Mobile stacked cards */
          <ul className="space-y-2.5">
            {diagnostics.providers.map((provider) => (
              <li
                key={provider.id}
                className="rounded-2xl p-3.5"
                style={{
                  background: "var(--adm-surface-subtle)",
                  border: "1px solid var(--adm-border)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className="truncate text-xs font-semibold"
                      style={{ color: "var(--adm-text)" }}
                    >
                      {provider.name}
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                      Priority #{provider.priority} · {provider.coverage}
                    </p>
                  </div>
                  <StatusPill
                    label={provider.status.replaceAll("_", " ")}
                    tone={providerTone(provider.status)}
                    dot
                  />
                </div>
                <div
                  className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl p-2 font-mono text-[10px] tabular-nums"
                  style={{ background: "var(--adm-surface-strong)" }}
                >
                  <div>
                    <span className="block" style={{ color: "var(--adm-text-muted)" }}>
                      24h OK
                    </span>
                    <span style={{ color: "var(--adm-text)" }}>
                      {provider.successes24h}/{provider.attempts24h}
                    </span>
                  </div>
                  <div>
                    <span className="block" style={{ color: "var(--adm-text-muted)" }}>
                      Latency
                    </span>
                    <span style={{ color: "var(--adm-text)" }}>
                      {provider.lastDurationMs != null ? `${provider.lastDurationMs}ms` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block" style={{ color: "var(--adm-text-muted)" }}>
                      Date
                    </span>
                    <span style={{ color: "var(--adm-text)" }}>
                      {provider.latestDataDate ?? "—"}
                    </span>
                  </div>
                </div>
                {provider.lastError && (
                  <p
                    className="mt-2 truncate text-[11px]"
                    style={{ color: "var(--adm-danger)" }}
                  >
                    {provider.lastError}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          /* Desktop table */
          <div
            className="overflow-x-auto rounded-xl"
            style={{ border: "1px solid var(--adm-border)" }}
          >
            <table className="w-full text-left text-xs">
              <thead
                style={{
                  background: "var(--adm-surface-subtle)",
                  borderBottom: "1px solid var(--adm-border)",
                  color: "var(--adm-text-muted)",
                }}
              >
                <tr>
                  <th className="px-4 py-3 font-semibold">Provider</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Config</th>
                  <th className="px-4 py-3 font-semibold">24h Success</th>
                  <th className="px-4 py-3 font-semibold">Last Latency</th>
                  <th className="px-4 py-3 font-semibold">Latest Date</th>
                  <th className="px-4 py-3 font-semibold">Last Records</th>
                </tr>
              </thead>
              <tbody>
                {diagnostics.providers.map((provider) => (
                  <tr
                    key={provider.id}
                    style={{ borderBottom: "1px solid var(--adm-border)" }}
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold" style={{ color: "var(--adm-text)" }}>
                        {provider.name}
                      </p>
                      <p className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                        P{provider.priority} · {provider.coverage}
                        {provider.archive ? " · Archive" : ""}
                      </p>
                      {provider.lastError && (
                        <p
                          className="mt-0.5 max-w-xs truncate text-[10px]"
                          style={{ color: "var(--adm-danger)" }}
                        >
                          {provider.lastError}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill
                        label={provider.status.replaceAll("_", " ")}
                        tone={providerTone(provider.status)}
                        dot
                      />
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill
                        label={
                          !provider.requiresKey
                            ? "Public"
                            : provider.configured
                              ? "Key set"
                              : "Missing key"
                        }
                        tone={
                          !provider.requiresKey || provider.configured ? "neutral" : "warning"
                        }
                      />
                    </td>
                    <td
                      className="px-4 py-3 font-mono text-[11px] tabular-nums"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {provider.successes24h}/{provider.attempts24h}
                    </td>
                    <td
                      className="px-4 py-3 font-mono text-[11px] tabular-nums"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {provider.lastDurationMs != null ? `${provider.lastDurationMs} ms` : "—"}
                    </td>
                    <td
                      className="px-4 py-3 font-mono text-[11px] tabular-nums"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {provider.latestDataDate ?? "—"}
                    </td>
                    <td
                      className="px-4 py-3 font-mono text-[11px] tabular-nums"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {provider.lastRecordCount != null
                        ? provider.lastRecordCount.toLocaleString("en-IN")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      {/* Commodity Reference Directory */}
      <AdminCard
        title="Commodity Catalogue Reference"
        subtitle="Supported multilingual commodity mappings sent to AGMARKNET queries (not live mandi prices)"
        icon={<Layers className="size-4" />}
        action={
          <button
            type="button"
            onClick={exportCatalogue}
            className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold"
          >
            <Download className="size-3.5" />
            <span>Export CSV</span>
          </button>
        }
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              style={{ color: "var(--adm-text-muted)" }}
            />
            <input
              type="search"
              value={cropQuery}
              onChange={(e) => setCropQuery(e.target.value)}
              placeholder="Filter commodity by English, Marathi, Hindi, or AGMARKNET key…"
              className="adm-input h-9 w-full rounded-xl pr-3 pl-9 text-xs"
            />
          </label>
          <select
            aria-label="Sort commodities"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as "name" | "commodity")}
            className="adm-input h-9 rounded-xl px-3 text-xs font-medium"
          >
            <option value="name">Sort: Display name</option>
            <option value="commodity">Sort: AGMARKNET key</option>
          </select>
        </div>

        <div className="mt-4">
          {filteredCrops.length === 0 ? (
            <EmptyState title={`No commodities matching "${cropQuery}"`} />
          ) : mobile ? (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredCrops.map((crop) => (
                <li
                  key={crop.id}
                  className="flex items-center gap-3 rounded-xl p-3"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <span className="text-lg">{crop.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-xs font-semibold"
                      style={{ color: "var(--adm-text)" }}
                    >
                      {crop.name.en}
                    </p>
                    <p
                      className="truncate text-[11px]"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {crop.name.mr} · {crop.name.hi}
                    </p>
                    <p
                      className="mt-0.5 truncate font-mono text-[10px]"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {crop.commodity}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div
              className="overflow-x-auto rounded-xl"
              style={{ border: "1px solid var(--adm-border)" }}
            >
              <table className="w-full text-left text-xs">
                <thead
                  style={{
                    background: "var(--adm-surface-subtle)",
                    borderBottom: "1px solid var(--adm-border)",
                    color: "var(--adm-text-muted)",
                  }}
                >
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Commodity</th>
                    <th className="px-4 py-2.5 font-semibold">Regional Names</th>
                    <th className="px-4 py-2.5 font-semibold">AGMARKNET Query Key</th>
                    <th className="px-4 py-2.5 font-semibold">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCrops.map((crop) => (
                    <tr
                      key={crop.id}
                      style={{ borderBottom: "1px solid var(--adm-border)" }}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="text-base">{crop.emoji}</span>
                          <span className="font-semibold" style={{ color: "var(--adm-text)" }}>
                            {crop.name.en}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5" style={{ color: "var(--adm-text-secondary)" }}>
                        {crop.name.mr} · {crop.name.hi}
                      </td>
                      <td
                        className="px-4 py-2.5 font-mono text-[11px]"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        {crop.commodity}
                      </td>
                      <td
                        className="px-4 py-2.5 font-mono text-[11px]"
                        style={{ color: "var(--adm-text-muted)" }}
                      >
                        /{crop.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AdminCard>
    </div>
  );
}
