export type AdminTabId =
  | "overview"
  | "users"
  | "market"
  | "diagnostics"
  | "schemes"
  | "push"
  | "feedback"
  | "errors"
  | "settings";

export type AdminThemeMode = "light" | "dark";

export type AdminNavItem = {
  id: AdminTabId;
  label: string;
  shortLabel: string;
  description: string;
  group: "Overview" | "Operations" | "Platform" | "System";
};

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    shortLabel: "Overview",
    description: "Platform metrics, registrations, service probes, and live activity",
    group: "Overview",
  },
  {
    id: "users",
    label: "Users",
    shortLabel: "Users",
    description: "Registered farmer accounts, filters, inspection, and export",
    group: "Operations",
  },
  {
    id: "market",
    label: "Market & Data",
    shortLabel: "Market",
    description: "Government feed status, provider diagnostics, weather, and crop directory",
    group: "Operations",
  },
  {
    id: "diagnostics",
    label: "Diagnostics & Schemes",
    shortLabel: "Diagnostics",
    description: "Crop diagnostics, advisory volume, Mitra Link network, and government schemes",
    group: "Platform",
  },
  {
    id: "schemes",
    label: "Scheme Updates Queue",
    shortLabel: "Scheme Queue",
    description:
      "Daily PIB RSS discoveries, review queue, publishing, and deduped scheme push alerts",
    group: "Platform",
  },
  {
    id: "push",
    label: "Push & Alerts",
    shortLabel: "Push",
    description: "System notices, FCM test delivery, and notification schedules",
    group: "Platform",
  },
  {
    id: "feedback",
    label: "Feedback",
    shortLabel: "Feedback",
    description: "User feedback, problem reports, quick replies, and delivery status",
    group: "Platform",
  },
  {
    id: "errors",
    label: "Errors & Logs",
    shortLabel: "Errors",
    description: "Application errors and security audit trail",
    group: "System",
  },
  {
    id: "settings",
    label: "Settings",
    shortLabel: "Settings",
    description: "Feature switches, maintenance messages, appearance, and operator session",
    group: "System",
  },
] as const;

export const ADMIN_TAB_SET = new Set<string>(ADMIN_NAV_ITEMS.map((item) => item.id));

export function isAdminTabId(value: string | null | undefined): value is AdminTabId {
  return Boolean(value && ADMIN_TAB_SET.has(value));
}

export function getAdminNavItem(tab: AdminTabId): AdminNavItem {
  return ADMIN_NAV_ITEMS.find((item) => item.id === tab) ?? ADMIN_NAV_ITEMS[0]!;
}

/** Map legacy hash anchors to the new dedicated views so bookmarks still resolve. */
export function resolveLegacyHashToTab(hash: string): AdminTabId | null {
  const clean = hash.replace(/^#/, "").trim().toLowerCase();
  if (!clean) return null;
  if (isAdminTabId(clean)) return clean;
  if (clean.includes("user")) return "users";
  if (clean.includes("market") || clean.includes("crop") || clean.includes("weather"))
    return "market";
  if (
    clean.includes("diagnos") ||
    clean.includes("scheme") ||
    clean.includes("link") ||
    clean.includes("mitra")
  ) {
    return "diagnostics";
  }
  if (clean.includes("notice") || clean.includes("fcm") || clean.includes("push")) return "push";
  if (clean.includes("feedback")) return "feedback";
  if (clean.includes("error") || clean.includes("audit")) return "errors";
  if (clean.includes("feature") || clean.includes("setting")) return "settings";
  if (clean.includes("overview") || clean.includes("health") || clean.includes("activity"))
    return "overview";
  return null;
}

export function formatAdminDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatAdminShortTime(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatFeedbackCategory(category: string, custom?: string | null): string {
  if (custom?.trim()) return custom.trim();
  switch (category) {
    case "market_prices":
    case "price_error":
    case "market_data":
      return "Price / Market";
    case "crop_disease":
    case "diagnosis":
      return "Crop Diagnosis";
    case "feature_request":
    case "suggestion":
      return "Feature Request";
    case "weather":
      return "Weather";
    case "schemes":
      return "Govt Schemes";
    default:
      return category.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function formatOperatorLabel(email: string): { name: string; initials: string } {
  const local = email.split("@")[0] ?? "Admin";
  const cleaned = local
    .replace(/[._-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
      : cleaned.slice(0, 2).toUpperCase() || "AD";
  return { name: cleaned || "Administrator", initials };
}

export type AdminErrorCategory = "error" | "warning" | "info";

/**
 * Separates genuine failures from HTTP 200 / empty-record provider info logs
 * so informational AGMARKNET responses never inflate the Error Center badge.
 */
export function classifyAdminErrorRecord(record: {
  service?: string | null;
  severity?: string | null;
  error_type?: string | null;
  message?: string | null;
}): AdminErrorCategory {
  const sev = String(record.severity ?? "").toLowerCase();
  const type = String(record.error_type ?? "").toLowerCase();
  const msg = String(record.message ?? "").toLowerCase();
  const combined = `${type} ${msg}`;

  const isInfoOrHttp200 =
    sev === "info" ||
    /\bhttp\s*200\b|\bstatus\s*200\b|no current records returned|no records returned|0 records returned|empty records/i.test(
      combined,
    );
  if (isInfoOrHttp200) return "info";
  if (sev === "warning" || sev === "warn") return "warning";
  return "error";
}
