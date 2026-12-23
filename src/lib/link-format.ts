import type { Lang } from "@/lib/crops";
import { inr } from "@/lib/format";
import type { PricingModel } from "@/lib/link-types";

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIsoDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatShortDate(value: string): string {
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / (24 * 60 * 60 * 1000)));
}

/**
 * Formats listing availability cleanly:
 * - Default open windows (>= 25 days) show "Open · Available" instead of confusing "31 Dec – 31 Jan".
 * - Custom shorter windows show crisp short date range (e.g. "24 Dec – 28 Dec").
 */
export function formatListingAvailability(
  fromIso: string,
  toIso: string,
  lang: Lang = "en",
): string {
  const span = daysBetween(fromIso, toIso);
  if (span >= 25 || span === 0) {
    return lang === "mr" ? "खुले · उपलब्ध" : lang === "hi" ? "खुला · उपलब्ध" : "Open · Available";
  }
  return `${formatShortDate(fromIso)} – ${formatShortDate(toIso)}`;
}

export function formatUberPrice(
  pricing: PricingModel,
  price: number | null,
  lang: Lang = "en",
): string {
  if (pricing === "free") {
    return lang === "mr" ? "मोफत" : lang === "hi" ? "मुफ़्त" : "Free";
  }
  if (price == null) {
    if (pricing === "negotiable") {
      return lang === "mr" ? "बोलणी करून" : lang === "hi" ? "बातचीत से" : "Negotiable";
    }
    return lang === "mr" ? "दर कॉलवर" : lang === "hi" ? "भाड़ा कॉल पर" : "Rate on call";
  }
  const suffix =
    pricing === "per_hour"
      ? lang === "mr"
        ? "/तास"
        : lang === "hi"
          ? "/घंटा"
          : "/hr"
      : pricing === "per_day"
        ? lang === "mr"
          ? "/दिवस"
          : lang === "hi"
            ? "/दिन"
            : "/day"
        : pricing === "per_acre"
          ? lang === "mr"
            ? "/एकर"
            : lang === "hi"
              ? "/एकड़"
              : "/acre"
          : pricing === "per_unit"
            ? lang === "mr"
              ? "/नग"
              : lang === "hi"
                ? "/पीस"
                : "/unit"
            : "";
  return `${inr(price)}${suffix}`;
}

export function buildStructuredWhatsappHref(input: {
  equipmentName: string;
  specs?: readonly string[];
  dateSlot?: string | null;
  taluka?: string | null;
  rate?: string | null;
  mode?: "share_listing" | "request_help";
}): string {
  const parts: string[] = [];
  if (input.mode === "share_listing") {
    parts.push(`Mitra Link — ${input.equipmentName}`);
  } else {
    parts.push(`Looking for ${input.equipmentName} on Mitra Link`);
  }
  if (input.specs && input.specs.length > 0) {
    parts.push(`Specs: ${input.specs.join(", ")}`);
  }
  if (input.rate) {
    parts.push(`Rate: ${input.rate}`);
  }
  if (input.dateSlot) {
    parts.push(`Date: ${input.dateSlot}`);
  }
  if (input.taluka) {
    parts.push(`Area: ${input.taluka}`);
  }
  parts.push("Connect via MarketMitra Mitra Link.");
  return `https://wa.me/?text=${encodeURIComponent(parts.join("\n"))}`;
}
