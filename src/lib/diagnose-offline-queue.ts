import type { SymptomClueId } from "./diagnose-plan";

const QUEUE_KEY = "mm-diagnose-offline-queue-v1";

export type OfflineQueuedScan = {
  id: string;
  image: string;
  cropHint: string | null;
  clues: SymptomClueId[];
  lang: "en" | "mr" | "hi";
  createdAt: string;
  compareBeforeUrl?: string | null;
};

export function readOfflineScanQueue(): OfflineQueuedScan[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueuedScan =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as OfflineQueuedScan).id === "string" &&
        typeof (item as OfflineQueuedScan).image === "string",
    );
  } catch {
    return [];
  }
}

export function enqueueOfflineScan(scan: OfflineQueuedScan): boolean {
  if (typeof window === "undefined") return false;
  try {
    const existing = readOfflineScanQueue().filter((item) => item.id !== scan.id);
    // Keep at most 2 compressed images to respect localStorage quota safely
    const next = [scan, ...existing].slice(0, 2);
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function removeOfflineScan(id: string): OfflineQueuedScan[] {
  if (typeof window === "undefined") return [];
  try {
    const next = readOfflineScanQueue().filter((item) => item.id !== id);
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function clearOfflineScanQueue(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(QUEUE_KEY);
  } catch {
    // ignore storage restrictions
  }
}
