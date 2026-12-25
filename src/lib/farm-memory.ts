/**
 * Shared synced "My Farm" load & preference store across:
 *   - Home (`/home`)
 *   - Compare Markets (`/markets`)
 *   - Market Detail (`/market/$marketId`)
 *   - Mitra AI (`MitraFarmMemoryPill`, `MitraNetSliderCard`)
 *
 * Persists in `localStorage` under `mm-mitra-farm-memory:v1` (backward-compatible)
 * and broadcasts a window event so every mounted screen updates in 0ms.
 */

import { useCallback, useEffect, useState } from "react";

import type { VehicleTypeId } from "./transport";

export type FarmMemory = {
  crop: string;
  district: string;
  quintals: number;
  acres: number | null;
  vehicleId?: VehicleTypeId | null;
  pinnedCrops?: string[];
};

export const FARM_MEMORY_STORAGE_KEY = "mm-mitra-farm-memory:v1";
const FARM_MEMORY_EVENT = "mm:farm-memory-updated";

export function readStoredFarmMemory(): Partial<FarmMemory> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(FARM_MEMORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<FarmMemory>;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}

export function writeStoredFarmMemory(next: Partial<FarmMemory>): void {
  if (typeof window === "undefined") return;
  try {
    const current = readStoredFarmMemory();
    const merged: Partial<FarmMemory> = {
      ...current,
      ...next,
    };
    if (merged.quintals != null) {
      merged.quintals = Math.min(500, Math.max(1, Math.round(Number(merged.quintals) || 20)));
    }
    window.localStorage.setItem(FARM_MEMORY_STORAGE_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent(FARM_MEMORY_EVENT, { detail: merged }));
  } catch {
    // Ignore storage limits / private browsing errors
  }
}

export function getSyncedFarmQuintals(fallback = 20): number {
  const stored = readStoredFarmMemory().quintals;
  if (typeof stored === "number" && Number.isFinite(stored) && stored >= 1) {
    return Math.min(500, Math.round(stored));
  }
  return fallback;
}

export function useSyncedFarmMemory() {
  const [memory, setMemory] = useState<Partial<FarmMemory>>(() => readStoredFarmMemory());

  useEffect(() => {
    const handleCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<FarmMemory>>).detail;
      if (detail && typeof detail === "object") {
        setMemory(detail);
      } else {
        setMemory(readStoredFarmMemory());
      }
    };
    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === FARM_MEMORY_STORAGE_KEY) {
        setMemory(readStoredFarmMemory());
      }
    };
    window.addEventListener(FARM_MEMORY_EVENT, handleCustom);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(FARM_MEMORY_EVENT, handleCustom);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const updateMemory = useCallback((patch: Partial<FarmMemory>) => {
    writeStoredFarmMemory(patch);
    setMemory((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    memory,
    quintals:
      typeof memory.quintals === "number" &&
      Number.isFinite(memory.quintals) &&
      memory.quintals >= 1
        ? Math.min(500, Math.round(memory.quintals))
        : 20,
    updateMemory,
  };
}
