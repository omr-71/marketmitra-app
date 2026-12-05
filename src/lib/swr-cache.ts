/**
 * Lightweight two-tier Stale-While-Revalidate (SWR) cache:
 * - L1: In-memory Map for 0ms synchronous reads across tab switches
 * - L2: localStorage persistence with timestamps & TTL for instant cold reloads
 * - In-flight request deduplication with reference-counted AbortController cancellation
 */

const STORAGE_PREFIX = "mm-swr:v1:";
const MAX_PERSISTED_ENTRIES = 36;

type CacheEntry<T> = {
  data: T;
  updatedAt: number;
};

type InFlightEntry<T> = {
  promise: Promise<T>;
  controller: AbortController;
  subscribers: number;
};

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, InFlightEntry<unknown>>();

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

function pruneOldStorageEntries() {
  if (typeof window === "undefined") return;
  try {
    const entries: { key: string; updatedAt: number }[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) ?? "null") as {
          updatedAt?: number;
        } | null;
        entries.push({ key: k, updatedAt: parsed?.updatedAt ?? 0 });
      } catch {
        entries.push({ key: k, updatedAt: 0 });
      }
    }

    if (entries.length <= MAX_PERSISTED_ENTRIES) return;
    entries.sort((a, b) => a.updatedAt - b.updatedAt);
    const excess = entries.length - MAX_PERSISTED_ENTRIES;
    for (let i = 0; i < excess; i += 1) {
      const item = entries[i];
      if (item) window.localStorage.removeItem(item.key);
    }
  } catch {
    // Ignore storage access errors in private browsing.
  }
}

export function readSwrCache<T>(key: string, maxAgeMs: number): CacheEntry<T> | null {
  const now = Date.now();

  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) {
    if (now - mem.updatedAt <= maxAgeMs) {
      return mem;
    }
    memoryCache.delete(key);
  }

  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEntry<T>> | null;
    if (
      !parsed ||
      typeof parsed.updatedAt !== "number" ||
      !("data" in parsed) ||
      parsed.data === undefined
    ) {
      window.localStorage.removeItem(storageKey(key));
      return null;
    }

    if (now - parsed.updatedAt > maxAgeMs) {
      window.localStorage.removeItem(storageKey(key));
      return null;
    }

    const entry: CacheEntry<T> = {
      data: parsed.data as T,
      updatedAt: parsed.updatedAt,
    };
    memoryCache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

export function writeSwrCache<T>(key: string, data: T): CacheEntry<T> {
  const entry: CacheEntry<T> = {
    data,
    updatedAt: Date.now(),
  };

  memoryCache.set(key, entry);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(key), JSON.stringify(entry));
      if (memoryCache.size > MAX_PERSISTED_ENTRIES) {
        pruneOldStorageEntries();
      }
    } catch {
      // Storage may be full or unavailable; prune once and retry silently.
      pruneOldStorageEntries();
      try {
        window.localStorage.setItem(storageKey(key), JSON.stringify(entry));
      } catch {
        // Keep in-memory cache intact even if localStorage is full.
      }
    }
  }

  return entry;
}

/**
 * Deduplicates concurrent identical requests while safely supporting per-caller
 * AbortSignal cancellation. The underlying fetch is aborted only when every
 * active caller listening to the same key aborts.
 */
export function dedupedFetch<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  externalSignal?: AbortSignal,
): Promise<T> {
  if (externalSignal?.aborted) {
    return Promise.reject(
      externalSignal.reason ?? new DOMException("Aborted", "AbortError"),
    );
  }

  let entry = inFlightRequests.get(key) as InFlightEntry<T> | undefined;

  if (!entry) {
    const controller = new AbortController();
    const promise = Promise.resolve()
      .then(() => fetcher(controller.signal))
      .finally(() => {
        if (inFlightRequests.get(key)?.controller === controller) {
          inFlightRequests.delete(key);
        }
      });

    entry = {
      promise,
      controller,
      subscribers: 0,
    };
    inFlightRequests.set(key, entry);
  }

  const activeEntry = entry;
  activeEntry.subscribers += 1;

  if (!externalSignal) {
    return activeEntry.promise.finally(() => {
      activeEntry.subscribers = Math.max(0, activeEntry.subscribers - 1);
    });
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      externalSignal.removeEventListener("abort", onAbort);
      activeEntry.subscribers = Math.max(0, activeEntry.subscribers - 1);
    };

    const onAbort = () => {
      cleanup();
      if (activeEntry.subscribers === 0 && !activeEntry.controller.signal.aborted) {
        activeEntry.controller.abort(externalSignal.reason);
      }
      reject(externalSignal.reason ?? new DOMException("Aborted", "AbortError"));
    };

    externalSignal.addEventListener("abort", onAbort, { once: true });

    activeEntry.promise.then(
      (value) => {
        if (settled) return;
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        cleanup();
        reject(error);
      },
    );
  });
}

/** Combines a caller AbortSignal with a timeout signal safely across browsers. */
export function combineAbortSignals(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}
