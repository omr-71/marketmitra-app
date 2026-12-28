import { AlertTriangle, X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

import type { AdminCount } from "@/lib/admin.functions";

export type StatusTone = "neutral" | "success" | "warning" | "danger" | "info";

export function AdminCard({
  title,
  subtitle,
  icon,
  action,
  children,
  className = "",
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section className={`adm-glass rounded-[20px] ${noPadding ? "" : "p-5"} ${className}`}>
      {(title || action) && (
        <div
          className={`flex flex-wrap items-start justify-between gap-3 ${
            noPadding ? "px-5 pt-5 pb-4" : "mb-4"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && (
              <span
                className="grid size-8 shrink-0 place-items-center rounded-xl"
                style={{
                  background: "var(--adm-surface-subtle)",
                  border: "1px solid var(--adm-border)",
                  color: "var(--adm-accent)",
                }}
              >
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {title && (
                <h2
                  className="truncate text-[13px] font-semibold tracking-tight"
                  style={{ color: "var(--adm-text)" }}
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-xs" style={{ color: "var(--adm-text-muted)" }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatTile({
  label,
  value,
  sublabel,
  tone = "neutral",
  icon,
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: StatusTone;
  icon?: ReactNode;
  onClick?: () => void;
}) {
  const toneColor =
    tone === "success"
      ? "var(--adm-accent)"
      : tone === "danger"
        ? "var(--adm-danger)"
        : tone === "warning"
          ? "var(--adm-warn)"
          : tone === "info"
            ? "var(--adm-info)"
            : "var(--adm-text)";

  const Wrapper = onClick ? "button" : "div";

  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`adm-glass flex flex-col justify-between rounded-[20px] p-4 text-left transition-transform duration-200 ${
        onClick ? "cursor-pointer hover:-translate-y-0.5 active:scale-[0.985]" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[11px] font-semibold tracking-wide"
          style={{ color: "var(--adm-text-muted)" }}
        >
          {label}
        </span>
        {icon && (
          <span
            className="grid size-7 shrink-0 place-items-center rounded-lg"
            style={{
              background: "var(--adm-surface-subtle)",
              color: toneColor,
            }}
          >
            {icon}
          </span>
        )}
      </div>
      <p
        className="mt-2.5 font-mono text-2xl font-bold tracking-tight tabular-nums"
        style={{ color: toneColor }}
      >
        {typeof value === "number" ? value.toLocaleString("en-IN") : value}
      </p>
      {sublabel && (
        <p className="mt-1 truncate text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
          {sublabel}
        </p>
      )}
    </Wrapper>
  );
}

export function StatusPill({
  label,
  tone = "neutral",
  dot = false,
}: {
  label: string;
  tone?: StatusTone;
  dot?: boolean;
}) {
  const styles: Record<StatusTone, { bg: string; border: string; color: string }> = {
    neutral: {
      bg: "var(--adm-surface-subtle)",
      border: "var(--adm-border)",
      color: "var(--adm-text-secondary)",
    },
    success: {
      bg: "var(--adm-accent-soft)",
      border: "var(--adm-accent-border)",
      color: "var(--adm-accent)",
    },
    warning: {
      bg: "var(--adm-warn-soft)",
      border: "var(--adm-warn-border)",
      color: "var(--adm-warn)",
    },
    danger: {
      bg: "var(--adm-danger-soft)",
      border: "var(--adm-danger-border)",
      color: "var(--adm-danger)",
    },
    info: {
      bg: "var(--adm-info-soft)",
      border: "var(--adm-info-border)",
      color: "var(--adm-info)",
    },
  };
  const s = styles[tone];

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap"
      style={{
        background: s.bg,
        border: `1px solid ${s.border}`,
        color: s.color,
      }}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ background: s.color }} />}
      {label}
    </span>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  fullWidth = false,
}: {
  options: readonly { value: T; label: string; count?: number }[];
  value: T;
  onChange: (next: T) => void;
  fullWidth?: boolean;
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-1 rounded-xl p-1 ${fullWidth ? "w-full" : ""}`}
      style={{
        background: "var(--adm-surface-subtle)",
        border: "1px solid var(--adm-border)",
      }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all ${
              fullWidth ? "flex-1" : ""
            }`}
            style={
              active
                ? {
                    background: "var(--adm-surface-strong)",
                    color: "var(--adm-text)",
                    boxShadow: "var(--adm-shadow-sm)",
                    border: "1px solid var(--adm-border)",
                  }
                : {
                    color: "var(--adm-text-muted)",
                    border: "1px solid transparent",
                  }
            }
          >
            <span className="truncate">{option.label}</span>
            {option.count !== undefined && (
              <span
                className="rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
                style={{
                  background: active ? "var(--adm-accent-soft)" : "var(--adm-surface-subtle)",
                  color: active ? "var(--adm-accent)" : "var(--adm-text-muted)",
                }}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function KeyValueRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div
      className="flex items-start justify-between gap-4 py-2 text-xs last:border-b-0"
      style={{ borderBottom: "1px solid var(--adm-border)" }}
    >
      <dt style={{ color: "var(--adm-text-muted)" }}>{label}</dt>
      <dd
        className={`max-w-[65%] break-words text-right font-medium ${mono ? "font-mono tabular-nums" : ""}`}
        style={{ color: "var(--adm-text)" }}
      >
        {value}
      </dd>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-xl px-4 py-8 text-center"
      style={{
        background: "var(--adm-surface-subtle)",
        border: "1px dashed var(--adm-border-strong)",
      }}
    >
      {icon && (
        <span className="mb-2" style={{ color: "var(--adm-text-muted)" }}>
          {icon}
        </span>
      )}
      <p className="text-xs font-semibold" style={{ color: "var(--adm-text-secondary)" }}>
        {title}
      </p>
      {description && (
        <p className="mt-1 max-w-xs text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
          {description}
        </p>
      )}
    </div>
  );
}

export function SkeletonBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" role="status">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-4 animate-pulse rounded-lg"
          style={{
            background: "var(--adm-surface-hover)",
            width: i === rows - 1 ? "70%" : "100%",
          }}
        />
      ))}
    </div>
  );
}

export function BarList({
  rows,
  emptyTitle = "No records yet",
}: {
  rows: AdminCount;
  emptyTitle?: string;
}) {
  if (!rows.length) {
    return <EmptyState title={emptyTitle} />;
  }
  const max = Math.max(...rows.map((r) => r.count), 1);

  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const pct = Math.max(4, (row.count / max) * 100);
        return (
          <li key={row.key}>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium" style={{ color: "var(--adm-text-secondary)" }}>
                {row.key}
              </span>
              <span
                className="shrink-0 font-mono text-[11px] font-semibold tabular-nums"
                style={{ color: "var(--adm-text)" }}
              >
                {row.count.toLocaleString("en-IN")}
              </span>
            </div>
            <div
              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
              style={{ background: "var(--adm-surface-hover)" }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  background: "var(--adm-accent)",
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function SparkBarChart({
  series,
  emptyTitle = "No data in this window",
}: {
  series: { day: string; count: number }[];
  emptyTitle?: string;
}) {
  if (!series.length) {
    return <EmptyState title={emptyTitle} />;
  }
  const max = Math.max(...series.map((s) => s.count), 1);
  const total = series.reduce((sum, item) => sum + item.count, 0);
  const firstDay = series[0]?.day ?? "";
  const lastDay = series[series.length - 1]?.day ?? "";

  return (
    <div>
      <div className="flex h-32 items-end gap-1 pt-6">
        {series.map((point) => {
          const heightPct = point.count === 0 ? 4 : Math.max(8, (point.count / max) * 100);
          return (
            <div key={point.day} className="group relative flex h-full flex-1 items-end">
              <div
                className="pointer-events-none absolute -top-7 left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-lg px-2 py-0.5 font-mono text-[10px] font-semibold shadow-md group-hover:block"
                style={{
                  background: "var(--adm-surface-strong)",
                  border: "1px solid var(--adm-border-strong)",
                  color: "var(--adm-text)",
                }}
              >
                {point.day}: {point.count.toLocaleString("en-IN")}
              </div>
              <div
                className="w-full rounded-t-sm transition-opacity group-hover:opacity-100"
                style={{
                  height: `${heightPct}%`,
                  background: point.count === 0 ? "var(--adm-border)" : "var(--adm-accent)",
                  opacity: point.count === 0 ? 0.55 : 0.85,
                }}
              />
            </div>
          );
        })}
      </div>
      <div
        className="mt-2.5 flex items-center justify-between font-mono text-[10px] tabular-nums"
        style={{ color: "var(--adm-text-muted)" }}
      >
        <span>{firstDay}</span>
        <span>Total: {total.toLocaleString("en-IN")}</span>
        <span>{lastDay}</span>
      </div>
    </div>
  );
}

export function SlideDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ background: "var(--adm-overlay)", backdropFilter: "blur(4px)" }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-full w-full max-w-xl flex-col shadow-2xl"
        style={{
          background: "var(--adm-sheet-bg)",
          borderLeft: "1px solid var(--adm-border-strong)",
          backdropFilter: "blur(28px) saturate(180%)",
        }}
      >
        <div
          className="flex items-start justify-between gap-3 px-5 py-4"
          style={{ borderBottom: "1px solid var(--adm-border)" }}
        >
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold" style={{ color: "var(--adm-text)" }}>
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs" style={{ color: "var(--adm-text-muted)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="adm-btn grid size-8 shrink-0 place-items-center rounded-full"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

export function BottomSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: "var(--adm-overlay)", backdropFilter: "blur(6px)" }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl shadow-2xl"
        style={{
          background: "var(--adm-sheet-bg)",
          borderTop: "1px solid var(--adm-border-strong)",
          backdropFilter: "blur(30px) saturate(185%)",
          paddingBottom: "max(16px, env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="flex justify-center pt-2.5 pb-1">
          <span
            className="h-1 w-10 rounded-full"
            style={{ background: "var(--adm-border-strong)" }}
          />
        </div>
        <div
          className="flex items-start justify-between gap-3 px-5 pt-2 pb-3.5"
          style={{ borderBottom: "1px solid var(--adm-border)" }}
        >
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold" style={{ color: "var(--adm-text)" }}>
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs" style={{ color: "var(--adm-text-muted)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="adm-btn grid size-8 shrink-0 place-items-center rounded-full"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/**
 * Centered Apple iOS 26 Liquid Glass confirmation dialog (replaces native window.confirm).
 * Supports Escape/backdrop dismiss and restores focus to the trigger element on close.
 */
export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    cancelBtnRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocusRef.current?.focus();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "var(--adm-overlay)", backdropFilter: "blur(6px)" }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="adm-confirm-title"
        aria-describedby="adm-confirm-desc"
        className="adm-glass-strong adm-modal-enter w-full max-w-sm rounded-[24px] p-6"
      >
        <div className="flex items-start gap-3">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-2xl"
            style={
              destructive
                ? {
                    background: "var(--adm-danger-soft)",
                    border: "1px solid var(--adm-danger-border)",
                    color: "var(--adm-danger)",
                  }
                : {
                    background: "var(--adm-accent-soft)",
                    border: "1px solid var(--adm-accent-border)",
                    color: "var(--adm-accent)",
                  }
            }
          >
            <AlertTriangle className="size-5" strokeWidth={1.85} />
          </span>
          <div className="min-w-0 flex-1">
            <h3
              id="adm-confirm-title"
              className="text-sm font-bold tracking-tight"
              style={{ color: "var(--adm-text)" }}
            >
              {title}
            </h3>
            <p
              id="adm-confirm-desc"
              className="mt-1.5 text-xs leading-relaxed"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              {description}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="adm-btn h-9 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`${
              destructive ? "adm-btn-danger" : "adm-btn-primary"
            } h-9 rounded-xl px-4 text-xs font-semibold disabled:opacity-50`}
          >
            {busy ? "Deleting…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
