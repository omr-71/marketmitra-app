import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  LogOut,
  Moon,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  EmptyState,
  KeyValueRow,
  SkeletonBlock,
  StatusPill,
} from "@/components/admin/admin-primitives";
import {
  formatAdminDateTime,
  type AdminThemeMode,
} from "@/components/admin/admin-types";
import { supabase } from "@/integrations/supabase/client";
import { getAdminFeatureFlags, setFeatureFlag } from "@/lib/admin.functions";

const MAINTENANCE_REASONS = [
  "Scheduled maintenance",
  "Upstream data source unavailable",
  "Performance issue under investigation",
  "Accuracy verification in progress",
] as const;

export function AdminSettingsView({
  email,
  theme,
  onThemeChange,
  onClearCache,
}: {
  email: string;
  theme: AdminThemeMode;
  onThemeChange: (next: AdminThemeMode) => void;
  onClearCache: () => void;
}) {
  const qc = useQueryClient();
  const flagsFn = useServerFn(getAdminFeatureFlags);
  const updateFlag = useServerFn(setFeatureFlag);

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [reason, setReason] = useState<string>(MAINTENANCE_REASONS[0]);
  const [message, setMessage] = useState("");

  const flags = useQuery({
    queryKey: ["admin", "flags"],
    queryFn: () => flagsFn(),
    retry: false,
  });

  const toggle = useMutation({
    mutationFn: (vars: {
      key: string;
      enabled: boolean;
      reason?: string | null;
      message?: string | null;
    }) => updateFlag({ data: vars }),
    onSuccess: () => {
      toast.success("Feature switch updated.");
      setEditingKey(null);
      setMessage("");
      void qc.invalidateQueries({ queryKey: ["admin", "flags"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
      void qc.invalidateQueries({ queryKey: ["feature-flags"] });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="adm-view-enter grid gap-5 lg:grid-cols-12 lg:items-start">
      {/* Feature Switches */}
      <div className="lg:col-span-7">
        <AdminCard
          title="Feature Switches"
          subtitle="Toggle platform capabilities or place individual features into farmer-friendly maintenance mode"
          icon={<SlidersHorizontal className="size-4" />}
          action={
            flags.data ? (
              <StatusPill
                label={`${flags.data.filter((f) => f.enabled).length}/${flags.data.length} enabled`}
                tone="success"
              />
            ) : undefined
          }
        >
          {flags.isLoading ? (
            <SkeletonBlock rows={5} />
          ) : flags.isError ? (
            <p
              role="alert"
              className="rounded-xl p-3 text-xs font-medium"
              style={{
                background: "var(--adm-danger-soft)",
                color: "var(--adm-danger)",
              }}
            >
              Could not load feature switches: {flags.error.message}
            </p>
          ) : !flags.data?.length ? (
            <EmptyState
              icon={<SlidersHorizontal className="size-5" />}
              title="No feature switches configured"
              description="Rows in feature_flags will appear here."
            />
          ) : (
            <ul className="space-y-2.5">
              {flags.data.map((flag) => {
                const isEditing = editingKey === flag.key;
                return (
                  <li
                    key={flag.key}
                    className="rounded-2xl p-4"
                    style={{
                      background: "var(--adm-surface-subtle)",
                      border: "1px solid var(--adm-border)",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="text-sm font-semibold"
                            style={{ color: "var(--adm-text)" }}
                          >
                            {flag.label}
                          </span>
                          <StatusPill
                            label={flag.enabled ? "Operational" : "Maintenance"}
                            tone={flag.enabled ? "success" : "warning"}
                            dot
                          />
                        </div>
                        <p
                          className="mt-1 font-mono text-[11px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          key: {flag.key}
                          {flag.updated_at ? ` · updated ${formatAdminDateTime(flag.updated_at)}` : ""}
                        </p>
                        {!flag.enabled && (flag.reason || flag.maintenance_message) && (
                          <p
                            className="mt-1.5 text-xs"
                            style={{ color: "var(--adm-warn)" }}
                          >
                            {flag.reason}
                            {flag.maintenance_message ? ` — ${flag.maintenance_message}` : ""}
                          </p>
                        )}
                      </div>

                      {flag.enabled ? (
                        <button
                          type="button"
                          disabled={toggle.isPending}
                          onClick={() => {
                            setEditingKey(isEditing ? null : flag.key);
                            setReason(MAINTENANCE_REASONS[0]);
                            setMessage("");
                          }}
                          className="adm-btn h-9 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                        >
                          {isEditing ? "Cancel" : "Set maintenance"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={toggle.isPending}
                          onClick={() =>
                            toggle.mutate({
                              key: flag.key,
                              enabled: true,
                              reason: null,
                              message: null,
                            })
                          }
                          className="adm-btn-primary h-9 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
                        >
                          Restore feature
                        </button>
                      )}
                    </div>

                    {isEditing && flag.enabled && (
                      <div
                        className="mt-3.5 space-y-3 rounded-xl p-3.5"
                        style={{
                          background: "var(--adm-surface-strong)",
                          border: "1px solid var(--adm-border)",
                        }}
                      >
                        <label className="block">
                          <span
                            className="block text-[11px] font-semibold"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            Maintenance reason
                          </span>
                          <select
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="adm-input mt-1 h-9 w-full rounded-xl px-3 text-xs"
                          >
                            {MAINTENANCE_REASONS.map((preset) => (
                              <option key={preset} value={preset}>
                                {preset}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="block">
                          <span
                            className="block text-[11px] font-semibold"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            Farmer-facing note (optional)
                          </span>
                          <input
                            type="text"
                            maxLength={400}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            placeholder="Brief explanation shown when a farmer opens this tool…"
                            className="adm-input mt-1 h-9 w-full rounded-xl px-3 text-xs"
                          />
                        </label>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingKey(null)}
                            className="adm-btn h-8 rounded-xl px-3 text-xs font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={toggle.isPending}
                            onClick={() =>
                              toggle.mutate({
                                key: flag.key,
                                enabled: false,
                                reason,
                                message: message.trim() || null,
                              })
                            }
                            className="adm-btn-danger h-8 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                          >
                            {toggle.isPending ? "Saving…" : "Disable feature"}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>
      </div>

      {/* Right Column: Appearance + Operator Session */}
      <div className="space-y-5 lg:col-span-5">
        <AdminCard
          title="Appearance"
          subtitle="Switch between Light and Dark glass surfaces for the Admin Console"
          icon={theme === "dark" ? <Moon className="size-4" /> : <Sun className="size-4" />}
        >
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onThemeChange("light")}
              className="flex flex-col items-start gap-2.5 rounded-2xl p-3.5 text-left transition-all"
              style={{
                background:
                  theme === "light" ? "var(--adm-accent-soft)" : "var(--adm-surface-subtle)",
                border: `1.5px solid ${
                  theme === "light" ? "var(--adm-accent)" : "var(--adm-border)"
                }`,
              }}
            >
              <span className="flex w-full items-center justify-between">
                <Sun
                  className="size-4"
                  style={{ color: theme === "light" ? "var(--adm-accent)" : "var(--adm-text-muted)" }}
                />
                {theme === "light" && <StatusPill label="Active" tone="success" />}
              </span>
              <div>
                <p className="text-xs font-semibold" style={{ color: "var(--adm-text)" }}>
                  Light Glass
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                  Daylight clarity
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onThemeChange("dark")}
              className="flex flex-col items-start gap-2.5 rounded-2xl p-3.5 text-left transition-all"
              style={{
                background:
                  theme === "dark" ? "var(--adm-accent-soft)" : "var(--adm-surface-subtle)",
                border: `1.5px solid ${
                  theme === "dark" ? "var(--adm-accent)" : "var(--adm-border)"
                }`,
              }}
            >
              <span className="flex w-full items-center justify-between">
                <Moon
                  className="size-4"
                  style={{ color: theme === "dark" ? "var(--adm-accent)" : "var(--adm-text-muted)" }}
                />
                {theme === "dark" && <StatusPill label="Active" tone="success" />}
              </span>
              <div>
                <p className="text-xs font-semibold" style={{ color: "var(--adm-text)" }}>
                  Dark Glass
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                  Low-glare obsidian
                </p>
              </div>
            </button>
          </div>
        </AdminCard>

        <AdminCard
          title="Operator Session"
          subtitle="Authenticated Supabase administrator identity and local cache controls"
          icon={<ShieldCheck className="size-4" />}
        >
          <dl>
            <KeyValueRow label="Signed-in account" value={email} />
            <KeyValueRow label="Role verification" value="user_roles (admin)" mono />
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onClearCache}
              className="adm-btn inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <RotateCcw className="size-3.5" />
              <span>Clear query cache</span>
            </button>

            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="adm-btn-danger inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <LogOut className="size-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </AdminCard>
      </div>
    </div>
  );
}
