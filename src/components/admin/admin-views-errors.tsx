import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";

import { AdminErrors } from "@/components/admin-errors";
import {
  AdminCard,
  EmptyState,
  SegmentedControl,
  SkeletonBlock,
  StatusPill,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import { getAdminAuditLog } from "@/lib/admin.functions";

type LogsSubTab = "errors" | "audit";

export function AdminErrorsLogsView({
  unresolvedErrorCount,
  initialSubTab = "errors",
}: {
  unresolvedErrorCount?: number;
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
              value: "audit",
              label: "Audit Log",
            },
          ]}
        />
      </div>

      {subTab === "errors" && <AdminErrors />}
      {subTab === "audit" && <AdminAuditPanel />}
    </div>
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
