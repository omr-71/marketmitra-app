import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BellRing,
  Edit3,
  Loader2,
  LogOut,
  Moon,
  Power,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Wand2,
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
import { formatAdminDateTime, type AdminThemeMode } from "@/components/admin/admin-types";
import { supabase } from "@/integrations/supabase/client";
import { parseMaintenanceMessage, serializeMaintenanceMessage } from "@/lib/admin-content-payloads";
import {
  generateMaintenanceMessage,
  getAdminFeatureFlags,
  setFeatureFlag,
  type FeatureFlagPushResult,
} from "@/lib/admin.functions";
import { GLOBAL_MAINTENANCE_KEY } from "@/lib/features";

const MAINTENANCE_REASONS = [
  "Scheduled maintenance",
  "Upstream data source unavailable",
  "Performance issue under investigation",
  "Accuracy verification in progress",
] as const;

type MaintenanceEditorState = {
  preset: string;
  rawNote: string;
  title: string;
  subheading: string;
  detail: string;
  sendPush: boolean;
};

function formatPushToastSuffix(push: FeatureFlagPushResult | undefined): string {
  if (!push || !push.attempted || push.status === "skipped") return "";
  if (push.status === "sent") {
    return ` Push sent to ${push.accepted} device${push.accepted === 1 ? "" : "s"}.`;
  }
  if (push.status === "no_device") {
    return " No active push devices registered.";
  }
  return ` Push skipped (${push.detail || "unavailable"}).`;
}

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
  const generateCopyFn = useServerFn(generateMaintenanceMessage);

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [sendRestorePush, setSendRestorePush] = useState(false);
  const [editor, setEditor] = useState<MaintenanceEditorState>({
    preset: MAINTENANCE_REASONS[0],
    rawNote: "",
    title: "",
    subheading: MAINTENANCE_REASONS[0],
    detail: "",
    sendPush: false,
  });

  const flags = useQuery({
    queryKey: ["admin", "flags"],
    queryFn: () => flagsFn(),
    retry: false,
  });

  const globalFlagRow = flags.data?.find((f) => f.key === GLOBAL_MAINTENANCE_KEY);
  const globalFlag = {
    key: GLOBAL_MAINTENANCE_KEY,
    label: "Whole MarketMitra",
    enabled: globalFlagRow ? globalFlagRow.enabled : true,
    status: globalFlagRow?.status ?? "operational",
    reason: globalFlagRow?.reason ?? null,
    maintenance_message: globalFlagRow?.maintenance_message ?? null,
    updated_at: globalFlagRow?.updated_at ?? null,
  };
  const individualFlags = (flags.data ?? []).filter((f) => f.key !== GLOBAL_MAINTENANCE_KEY);

  const toggle = useMutation({
    mutationFn: (vars: {
      key: string;
      enabled: boolean;
      reason?: string | null;
      message?: string | null;
      sendPush?: boolean;
      pushTitle?: string;
      pushBody?: string;
    }) => updateFlag({ data: vars }),
    onSuccess: (result, vars) => {
      const pushSuffix = formatPushToastSuffix(result.push);
      if (vars.key === GLOBAL_MAINTENANCE_KEY) {
        const base = vars.enabled
          ? "Whole MarketMitra is back online."
          : "Whole MarketMitra maintenance mode enabled.";
        if (result.push.attempted && result.push.status === "error") {
          toast.warning(`${base}${pushSuffix}`);
        } else {
          toast.success(`${base}${pushSuffix}`);
        }
        setSendRestorePush(false);
      } else {
        toast.success(`Feature switch updated.${pushSuffix}`);
      }
      setEditingKey(null);
      void qc.invalidateQueries({ queryKey: ["admin", "flags"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
      void qc.invalidateQueries({ queryKey: ["feature-flags"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const generateCopy = useMutation({
    mutationFn: (vars: { featureKey: string; featureLabel: string; rawNote: string }) =>
      generateCopyFn({ data: vars }),
    onSuccess: (generated) => {
      setEditor((prev) => ({
        ...prev,
        title: generated.title,
        subheading: generated.subheading,
        detail: generated.reason,
      }));
      if (generated.source === "formatter") {
        toast.info("Formatted locally. Review or edit before saving.");
      } else {
        toast.success("Maintenance copy generated. Review or edit before saving.");
      }
    },
    onError: (error) => toast.error(error.message || "Could not generate message."),
  });

  const openEditorForFlag = (flag: {
    key: string;
    label: string;
    enabled: boolean;
    reason?: string | null;
    maintenance_message?: string | null;
  }) => {
    if (editingKey === flag.key) {
      setEditingKey(null);
      return;
    }
    const parsed = parseMaintenanceMessage(flag.maintenance_message, flag.reason);
    const matchingPreset = MAINTENANCE_REASONS.find(
      (preset) => preset.toLowerCase() === (flag.reason ?? "").toLowerCase(),
    );

    setEditingKey(flag.key);
    setEditor({
      preset: matchingPreset ?? (flag.reason ? "custom" : MAINTENANCE_REASONS[0]),
      rawNote: "",
      title: parsed.title ?? "",
      subheading: parsed.subheading ?? matchingPreset ?? MAINTENANCE_REASONS[0],
      detail: parsed.detail ?? "",
      sendPush: false,
    });
  };

  const renderMaintenanceEditor = (flag: { key: string; label: string; enabled: boolean }) => {
    const isGlobal = flag.key === GLOBAL_MAINTENANCE_KEY;

    return (
      <div
        className="mt-3.5 space-y-3.5 rounded-2xl p-4"
        style={{
          background: "var(--adm-surface-strong)",
          border: "1px solid var(--adm-border-strong)",
        }}
      >
        {/* Preset Selector */}
        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Reason preset
          </span>
          <select
            value={editor.preset}
            onChange={(e) => {
              const nextPreset = e.target.value;
              setEditor((prev) => ({
                ...prev,
                preset: nextPreset,
                ...(nextPreset !== "custom" ? { subheading: nextPreset } : {}),
              }));
            }}
            className="adm-input mt-1 h-9 w-full rounded-xl px-3 text-xs"
          >
            {MAINTENANCE_REASONS.map((preset) => (
              <option key={preset} value={preset}>
                {preset}
              </option>
            ))}
            <option value="custom">Custom note</option>
          </select>
        </label>

        {/* Raw Note + Generate Proper Message */}
        <div
          className="rounded-xl p-3"
          style={{
            background: "var(--adm-surface-subtle)",
            border: "1px solid var(--adm-border)",
          }}
        >
          <label className="block">
            <span
              className="block text-[11px] font-semibold"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              Quick note (English, Hinglish, or Marathi)
            </span>
            <textarea
              rows={2}
              maxLength={400}
              value={editor.rawNote}
              onChange={(e) =>
                setEditor((prev) => ({
                  ...prev,
                  preset: "custom",
                  rawNote: e.target.value,
                }))
              }
              placeholder={
                isGlobal
                  ? 'e.g. "server upgrade chal raha hai 10pm tak band rahega"'
                  : 'e.g. "onion rates sync problem fixing till tonight"'
              }
              className="adm-input mt-1.5 w-full resize-none rounded-xl px-3 py-2 text-xs leading-relaxed"
            />
          </label>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
              Drafts a clear title, status badge, and farmer-friendly message.
            </span>
            <button
              type="button"
              disabled={generateCopy.isPending || editor.rawNote.trim().length < 2}
              onClick={() =>
                generateCopy.mutate({
                  featureKey: flag.key,
                  featureLabel: isGlobal ? "MarketMitra" : flag.label,
                  rawNote: editor.rawNote.trim(),
                })
              }
              className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-45"
            >
              {generateCopy.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Wand2 className="size-3.5" />
              )}
              <span>{generateCopy.isPending ? "Generating…" : "Generate proper message"}</span>
            </button>
          </div>
        </div>

        {/* Editable Output Fields */}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span
              className="block text-[11px] font-semibold"
              style={{ color: "var(--adm-text-muted)" }}
            >
              Title (shown as heading)
            </span>
            <input
              type="text"
              maxLength={80}
              value={editor.title}
              onChange={(e) => setEditor((prev) => ({ ...prev, title: e.target.value }))}
              placeholder={isGlobal ? "MarketMitra is updating" : `${flag.label} is updating`}
              className="adm-input mt-1 h-9 w-full rounded-xl px-3 text-xs"
            />
          </label>

          <label className="block">
            <span
              className="block text-[11px] font-semibold"
              style={{ color: "var(--adm-text-muted)" }}
            >
              Subheading / Status badge
            </span>
            <input
              type="text"
              maxLength={48}
              value={editor.subheading}
              onChange={(e) => setEditor((prev) => ({ ...prev, subheading: e.target.value }))}
              placeholder="Scheduled Maintenance"
              className="adm-input mt-1 h-9 w-full rounded-xl px-3 text-xs"
            />
          </label>
        </div>

        <label className="block">
          <span
            className="block text-[11px] font-semibold"
            style={{ color: "var(--adm-text-muted)" }}
          >
            Detailed farmer-friendly message
          </span>
          <textarea
            rows={2}
            maxLength={360}
            value={editor.detail}
            onChange={(e) => setEditor((prev) => ({ ...prev, detail: e.target.value }))}
            placeholder={
              isGlobal
                ? "Clear explanation shown to all farmers while MarketMitra is paused…"
                : "Clear explanation shown to farmers when they open this section…"
            }
            className="adm-input mt-1 w-full resize-y rounded-xl px-3 py-2 text-xs leading-relaxed"
          />
        </label>

        {/* Compact Live Preview */}
        {(editor.title.trim() || editor.subheading.trim() || editor.detail.trim()) && (
          <div
            className="rounded-xl p-3 text-center"
            style={{
              background: "var(--adm-surface-subtle)",
              border: "1px dashed var(--adm-border-strong)",
            }}
          >
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
              style={{
                background: "var(--adm-warn-soft)",
                color: "var(--adm-warn)",
                border: "1px solid var(--adm-warn-border)",
              }}
            >
              {editor.subheading.trim() || "Scheduled Maintenance"}
            </span>
            <p className="mt-2 text-sm font-bold" style={{ color: "var(--adm-text)" }}>
              {editor.title.trim() ||
                (isGlobal ? "MarketMitra is updating" : `${flag.label} is updating`)}
            </p>
            {editor.detail.trim() && (
              <p
                className="mx-auto mt-1 max-w-sm text-xs leading-relaxed"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {editor.detail.trim()}
              </p>
            )}
          </div>
        )}

        {/* Instant Push Alert Toggle (Global Switch) */}
        {isGlobal && (
          <label
            className="flex cursor-pointer items-start gap-2.5 rounded-xl p-3"
            style={{
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
            }}
          >
            <input
              type="checkbox"
              checked={editor.sendPush}
              onChange={(e) => setEditor((prev) => ({ ...prev, sendPush: e.target.checked }))}
              className="mt-0.5 size-4 rounded accent-emerald-600"
            />
            <span className="min-w-0 flex-1">
              <span
                className="flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: "var(--adm-text)" }}
              >
                <BellRing className="size-3.5" style={{ color: "var(--adm-accent)" }} />
                Send instant push alert to active devices
              </span>
              <span className="mt-0.5 block text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                Broadcasts this title and message to farmers with registered push devices right when
                maintenance activates.
              </span>
            </span>
          </label>
        )}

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
            onClick={() => {
              const resolvedSubheading =
                editor.subheading.trim() ||
                (editor.preset !== "custom" ? editor.preset : "Temporarily Paused");
              const serializedMessage = serializeMaintenanceMessage({
                title: editor.title,
                subheading: resolvedSubheading,
                detail: editor.detail,
              });
              toggle.mutate({
                key: flag.key,
                enabled: false,
                reason: resolvedSubheading,
                message: serializedMessage,
                ...(isGlobal && editor.sendPush
                  ? {
                      sendPush: true,
                      pushTitle: editor.title.trim() || "MarketMitra Maintenance Notice",
                      pushBody:
                        editor.detail.trim() ||
                        "MarketMitra is temporarily paused for maintenance. Please check back shortly.",
                    }
                  : {}),
              });
            }}
            className="adm-btn-danger h-8 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
          >
            {toggle.isPending
              ? "Saving…"
              : flag.enabled
                ? isGlobal
                  ? "Pause Whole App"
                  : "Disable feature"
                : "Save message"}
          </button>
        </div>
      </div>
    );
  };

  const globalParsed = parseMaintenanceMessage(globalFlag.maintenance_message, globalFlag.reason);
  const isEditingGlobal = editingKey === GLOBAL_MAINTENANCE_KEY;

  return (
    <div className="adm-view-enter grid gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Master Switch + Individual Feature Switches */}
      <div className="space-y-5 lg:col-span-7">
        {/* Master Global Maintenance / Pause Control */}
        <AdminCard
          title="Whole MarketMitra (All Features)"
          subtitle="Master maintenance switch to pause the entire user-facing app at once"
          icon={
            globalFlag.enabled ? (
              <Power className="size-4" />
            ) : (
              <ShieldAlert className="size-4" style={{ color: "var(--adm-warn)" }} />
            )
          }
          action={
            <StatusPill
              label={globalFlag.enabled ? "Live · All Users" : "App Paused"}
              tone={globalFlag.enabled ? "success" : "danger"}
              dot
            />
          }
        >
          <div
            className="rounded-2xl p-4"
            style={{
              background: globalFlag.enabled ? "var(--adm-surface-subtle)" : "var(--adm-warn-soft)",
              border: `1px solid ${
                globalFlag.enabled ? "var(--adm-border)" : "var(--adm-warn-border)"
              }`,
            }}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold" style={{ color: "var(--adm-text)" }}>
                  {globalFlag.enabled
                    ? "All farmer-facing routes are currently live."
                    : globalParsed.title || "Whole-app maintenance screen is active."}
                </p>
                <p
                  className="mt-1 text-[11px] leading-relaxed"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  Safety lock: <span className="font-mono">/admin</span>,{" "}
                  <span className="font-mono">/auth</span>, and{" "}
                  <span className="font-mono">/reset-password</span> always stay accessible.
                  {globalFlag.updated_at
                    ? ` · Updated ${formatAdminDateTime(globalFlag.updated_at)}`
                    : ""}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {globalFlag.enabled ? (
                  <button
                    type="button"
                    disabled={toggle.isPending || flags.isLoading}
                    onClick={() => openEditorForFlag(globalFlag)}
                    className="adm-btn-danger inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <Power className="size-3.5" />
                    <span>{isEditingGlobal ? "Cancel" : "Pause Whole App"}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={toggle.isPending}
                      onClick={() => openEditorForFlag(globalFlag)}
                      className="adm-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                    >
                      <Edit3 className="size-3.5" />
                      <span>{isEditingGlobal ? "Close" : "Edit message"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={toggle.isPending}
                      onClick={() =>
                        toggle.mutate({
                          key: GLOBAL_MAINTENANCE_KEY,
                          enabled: true,
                          reason: null,
                          message: null,
                          ...(sendRestorePush
                            ? {
                                sendPush: true,
                                pushTitle: "MarketMitra is Back Online",
                                pushBody:
                                  "Maintenance is complete. All MarketMitra features are ready to use.",
                              }
                            : {}),
                        })
                      }
                      className="adm-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
                    >
                      <Power className="size-3.5" />
                      <span>Restore Whole App</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {!globalFlag.enabled && (
              <div className="mt-3 space-y-2.5">
                {(globalParsed.subheading || globalParsed.detail) && (
                  <div
                    className="rounded-xl px-3 py-2 text-xs"
                    style={{
                      background: "var(--adm-surface-strong)",
                      border: "1px solid var(--adm-border)",
                      color: "var(--adm-text-secondary)",
                    }}
                  >
                    {globalParsed.subheading && (
                      <p className="text-[11px] font-semibold" style={{ color: "var(--adm-warn)" }}>
                        {globalParsed.subheading}
                      </p>
                    )}
                    {globalParsed.detail && (
                      <p className="mt-0.5 text-xs leading-relaxed">{globalParsed.detail}</p>
                    )}
                  </div>
                )}

                {!isEditingGlobal && (
                  <label
                    className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    <input
                      type="checkbox"
                      checked={sendRestorePush}
                      onChange={(e) => setSendRestorePush(e.target.checked)}
                      className="size-3.5 rounded accent-emerald-600"
                    />
                    <span>Send &quot;Back Online&quot; push alert when restoring</span>
                  </label>
                )}
              </div>
            )}

            {isEditingGlobal && renderMaintenanceEditor(globalFlag)}
          </div>
        </AdminCard>

        {/* Individual Feature Switches */}
        <AdminCard
          title="Feature Switches"
          subtitle="Toggle individual sections or configure custom farmer-friendly maintenance notices"
          icon={<SlidersHorizontal className="size-4" />}
          action={
            flags.data ? (
              <StatusPill
                label={`${individualFlags.filter((f) => f.enabled).length}/${individualFlags.length} enabled`}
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
          ) : !individualFlags.length ? (
            <EmptyState
              icon={<SlidersHorizontal className="size-5" />}
              title="No feature switches configured"
              description="Rows in feature_flags will appear here."
            />
          ) : (
            <ul className="space-y-2">
              {individualFlags.map((flag) => {
                const isEditing = editingKey === flag.key;
                const parsedSaved = parseMaintenanceMessage(flag.maintenance_message, flag.reason);

                return (
                  <li
                    key={flag.key}
                    className="rounded-2xl p-3.5"
                    style={{
                      background: "var(--adm-surface-subtle)",
                      border: "0.5px solid var(--adm-border)",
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
                          {flag.updated_at
                            ? ` · updated ${formatAdminDateTime(flag.updated_at)}`
                            : ""}
                        </p>
                        {!flag.enabled &&
                          (parsedSaved.title || parsedSaved.subheading || parsedSaved.detail) && (
                            <div
                              className="mt-2 rounded-xl px-3 py-2 text-xs"
                              style={{
                                background: "var(--adm-warn-soft)",
                                border: "1px solid var(--adm-warn-border)",
                                color: "var(--adm-warn)",
                              }}
                            >
                              {parsedSaved.title && (
                                <p className="font-semibold">{parsedSaved.title}</p>
                              )}
                              {parsedSaved.subheading && (
                                <p className="text-[11px] font-medium opacity-90">
                                  {parsedSaved.subheading}
                                </p>
                              )}
                              {parsedSaved.detail && (
                                <p className="mt-0.5 text-[11px] opacity-90">
                                  {parsedSaved.detail}
                                </p>
                              )}
                            </div>
                          )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {flag.enabled ? (
                          <button
                            type="button"
                            disabled={toggle.isPending}
                            onClick={() => openEditorForFlag(flag)}
                            className="adm-btn h-9 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                          >
                            {isEditing ? "Cancel" : "Set maintenance"}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={toggle.isPending}
                              onClick={() => openEditorForFlag(flag)}
                              className="adm-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50"
                            >
                              <Edit3 className="size-3.5" />
                              <span>{isEditing ? "Close" : "Edit message"}</span>
                            </button>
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
                          </>
                        )}
                      </div>
                    </div>

                    {isEditing && renderMaintenanceEditor(flag)}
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
              aria-pressed={theme === "light"}
              className="flex flex-col items-start gap-2.5 rounded-2xl p-3.5 text-left transition-transform duration-150 active:scale-[0.98]"
              style={{
                background:
                  theme === "light" ? "var(--adm-accent-soft)" : "var(--adm-surface-subtle)",
                border: `1.5px solid ${
                  theme === "light" ? "var(--adm-accent)" : "var(--adm-border)"
                }`,
                boxShadow: theme === "light" ? "0 0 0 3px var(--adm-accent-soft)" : "none",
              }}
            >
              <span className="flex w-full items-center justify-between">
                <Sun
                  className="size-4"
                  strokeWidth={1.85}
                  style={{
                    color: theme === "light" ? "var(--adm-accent)" : "var(--adm-text-muted)",
                  }}
                />
                {theme === "light" && <StatusPill label="Active" tone="success" />}
              </span>
              <span
                aria-hidden="true"
                className="flex h-6 w-full items-center gap-1.5 rounded-lg border px-2"
                style={{ background: "#f5f7fa", borderColor: "rgba(12,18,14,0.1)" }}
              >
                <span className="h-2 w-5 rounded-full bg-emerald-700/80" />
                <span className="h-2 flex-1 rounded-full bg-slate-300/80" />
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
              aria-pressed={theme === "dark"}
              className="flex flex-col items-start gap-2.5 rounded-2xl p-3.5 text-left transition-transform duration-150 active:scale-[0.98]"
              style={{
                background:
                  theme === "dark" ? "var(--adm-accent-soft)" : "var(--adm-surface-subtle)",
                border: `1.5px solid ${
                  theme === "dark" ? "var(--adm-accent)" : "var(--adm-border)"
                }`,
                boxShadow: theme === "dark" ? "0 0 0 3px var(--adm-accent-soft)" : "none",
              }}
            >
              <span className="flex w-full items-center justify-between">
                <Moon
                  className="size-4"
                  strokeWidth={1.85}
                  style={{
                    color: theme === "dark" ? "var(--adm-accent)" : "var(--adm-text-muted)",
                  }}
                />
                {theme === "dark" && <StatusPill label="Active" tone="success" />}
              </span>
              <span
                aria-hidden="true"
                className="flex h-6 w-full items-center gap-1.5 rounded-lg border px-2"
                style={{ background: "#0d1210", borderColor: "rgba(255,255,255,0.12)" }}
              >
                <span className="h-2 w-5 rounded-full bg-emerald-400/85" />
                <span className="h-2 flex-1 rounded-full bg-white/15" />
              </span>
              <div>
                <p className="text-xs font-semibold" style={{ color: "var(--adm-text)" }}>
                  Dark Glass
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                  Low-glare matte black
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
            <KeyValueRow
              label="Active surface"
              value={theme === "dark" ? "Dark Glass" : "Light Glass"}
            />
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
