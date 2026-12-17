import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, CheckCircle2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  EmptyState,
  SkeletonBlock,
  StatusPill,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import { getAdminErrors, resolveAdminError } from "@/lib/admin.functions";

type Service =
  | "all"
  | "mitra_ai"
  | "diagnosis"
  | "weather"
  | "authentication"
  | "database"
  | "market_data";
type Severity = "all" | "warning" | "error" | "critical";
type Status = "all" | "unresolved" | "resolved";

export function AdminErrors() {
  const queryClient = useQueryClient();
  const loadErrors = useServerFn(getAdminErrors);
  const resolveError = useServerFn(resolveAdminError);
  const [service, setService] = useState<Service>("all");
  const [severity, setSeverity] = useState<Severity>("all");
  const [status, setStatus] = useState<Status>("unresolved");
  const [date, setDate] = useState("");

  const filters = {
    service,
    severity,
    status,
    since: date ? new Date(`${date}T00:00:00`).toISOString() : null,
  };

  const errors = useQuery({
    queryKey: ["admin", "errors", filters],
    queryFn: () => loadErrors({ data: filters }),
    retry: false,
  });

  const resolve = useMutation({
    mutationFn: resolveError,
    onSuccess: () => {
      toast.success("Error marked resolved.");
      void queryClient.invalidateQueries({ queryKey: ["admin", "errors"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <AdminCard
      title="Error Center"
      subtitle="Recent provider and application failures. Sensitive fields are scrubbed prior to storage."
      icon={<AlertTriangle className="size-4" />}
      action={
        <div className="flex items-center gap-2">
          {errors.data && (
            <StatusPill
              label={`${errors.data.length} record${errors.data.length === 1 ? "" : "s"}`}
              tone={errors.data.length > 0 && status !== "resolved" ? "danger" : "neutral"}
            />
          )}
          <button
            type="button"
            onClick={() => void errors.refetch()}
            disabled={errors.isFetching}
            className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${errors.isFetching ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      }
    >
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <FilterSelect
          label="Service"
          value={service}
          onChange={(value) => setService(value as Service)}
          options={[
            ["all", "All services"],
            ["mitra_ai", "Mitra Assistant"],
            ["diagnosis", "Diagnosis"],
            ["market_data", "Market data"],
            ["weather", "Weather"],
            ["authentication", "Authentication"],
            ["database", "Database"],
          ]}
        />
        <FilterSelect
          label="Severity"
          value={severity}
          onChange={(value) => setSeverity(value as Severity)}
          options={[
            ["all", "All severities"],
            ["warning", "Warning"],
            ["error", "Error"],
            ["critical", "Critical"],
          ]}
        />
        <FilterSelect
          label="Status"
          value={status}
          onChange={(value) => setStatus(value as Status)}
          options={[
            ["unresolved", "Unresolved"],
            ["resolved", "Resolved"],
            ["all", "All statuses"],
          ]}
        />
        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            From date
          </span>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="adm-input mt-1 block h-9 w-full rounded-xl px-2.5 text-xs"
          />
        </label>
      </div>

      <div className="mt-4">
        {errors.isLoading ? (
          <SkeletonBlock rows={4} />
        ) : errors.isError ? (
          <p
            role="alert"
            className="rounded-xl p-3 text-xs font-medium"
            style={{
              background: "var(--adm-danger-soft)",
              border: "1px solid var(--adm-danger-border)",
              color: "var(--adm-danger)",
            }}
          >
            Failed to load errors: {errors.error.message}
          </p>
        ) : !errors.data?.length ? (
          <EmptyState
            icon={<CheckCircle2 className="size-6" />}
            title="No matching error records"
            description="All services are clear for the selected filter criteria."
          />
        ) : (
          <ul className="space-y-2.5">
            {errors.data.map((error) => {
              const isProviderLog = error.service === "market_data";
              return (
                <li
                  key={error.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill label={error.service.replaceAll("_", " ")} tone="neutral" />
                      <StatusPill
                        label={error.severity}
                        tone={
                          error.severity === "critical" || error.severity === "error"
                            ? "danger"
                            : "warning"
                        }
                      />
                      <StatusPill
                        label={
                          error.resolved_at
                            ? "Resolved"
                            : isProviderLog
                              ? "Provider Log"
                              : "Unresolved"
                        }
                        tone={error.resolved_at ? "success" : "neutral"}
                      />
                    </div>

                    <p className="mt-2 text-sm font-semibold" style={{ color: "var(--adm-text)" }}>
                      {error.error_type}
                    </p>
                    <p
                      className="mt-1 break-words text-xs leading-relaxed"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {error.message}
                    </p>
                    <p
                      className="mt-2 font-mono text-[10px] tabular-nums"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {formatAdminDateTime(error.created_at)}
                      {error.provider ? ` · ${error.provider}` : ""}
                      {error.user_id ? ` · user ${error.user_id}` : ""}
                      {error.request_id ? ` · req ${error.request_id}` : ""}
                    </p>
                  </div>

                  {!error.resolved_at && !isProviderLog && (
                    <button
                      type="button"
                      disabled={resolve.isPending}
                      onClick={() => resolve.mutate({ data: { id: error.id } })}
                      className="adm-btn inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                    >
                      <Check className="size-3.5" />
                      <span>Resolve</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AdminCard>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="block">
      <span
        className="block text-[11px] font-semibold"
        style={{ color: "var(--adm-text-muted)" }}
      >
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="adm-input mt-1 block h-9 w-full rounded-xl px-2.5 text-xs"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
