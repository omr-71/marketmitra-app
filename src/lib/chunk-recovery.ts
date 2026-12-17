const CHUNK_RELOAD_KEY = "mm_chunk_reload_once";
const CHUNK_RELOAD_WINDOW_MS = 30_000;

const STALE_CHUNK_PATTERNS: ReadonlyArray<RegExp> = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /unable to preload css/i,
  /loading chunk [\w-]+ failed/i,
  /chunkloaderror/i,
  /failed to load module script/i,
];

function extractErrorText(error: unknown, depth = 0): string {
  if (!error || depth > 2) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const parts = [error.name, error.message];
    if ("cause" in error && error.cause) {
      parts.push(extractErrorText(error.cause, depth + 1));
    }
    return parts.filter(Boolean).join(" ");
  }
  if (typeof error === "object") {
    const record = error as Record<string, unknown>;
    const parts = [
      typeof record["name"] === "string" ? record["name"] : "",
      typeof record["message"] === "string" ? record["message"] : "",
      "reason" in record ? extractErrorText(record["reason"], depth + 1) : "",
      "error" in record ? extractErrorText(record["error"], depth + 1) : "",
    ];
    return parts.filter(Boolean).join(" ");
  }
  return "";
}

export function isStaleChunkError(error: unknown): boolean {
  const text = extractErrorText(error);
  if (!text) return false;
  if (STALE_CHUNK_PATTERNS.some((pattern) => pattern.test(text))) {
    return true;
  }
  return (
    /\/assets\/[^'"\s]+\.(?:js|mjs|css)/i.test(text) &&
    /(?:404|failed|load|import|fetch|network)/i.test(text)
  );
}

function hasReloadedRecently(): boolean {
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { at?: unknown } | null;
    const at = typeof parsed?.at === "number" ? parsed.at : Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < CHUNK_RELOAD_WINDOW_MS;
  } catch {
    return false;
  }
}

function markReloadAttempted(): void {
  try {
    window.sessionStorage.setItem(
      CHUNK_RELOAD_KEY,
      JSON.stringify({ at: Date.now(), path: window.location.pathname }),
    );
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

/**
 * Triggers a single hard reload when a stale/outdated Vite deployment chunk fails to load.
 * Guarded by sessionStorage (`mm_chunk_reload_once`) so it never loops endlessly.
 */
export function attemptStaleChunkReload(error?: unknown): boolean {
  if (typeof window === "undefined") return false;
  if (error !== undefined && !isStaleChunkError(error)) return false;
  if (hasReloadedRecently()) return false;

  markReloadAttempted();
  window.location.reload();
  return true;
}

/**
 * Installs global listeners for Vite preload failures, failed dynamic module imports,
 * and 404 `/assets/*.js` script loads. Returns a cleanup function.
 */
export function installGlobalChunkRecovery(): () => void {
  if (typeof window === "undefined") return () => {};

  const handleVitePreloadError = (event: Event) => {
    if (attemptStaleChunkReload()) {
      event.preventDefault();
    }
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (isStaleChunkError(event.reason) && attemptStaleChunkReload(event.reason)) {
      event.preventDefault();
    }
  };

  const handleWindowError = (event: Event) => {
    const target = event.target;
    if (target instanceof HTMLScriptElement || target instanceof HTMLLinkElement) {
      const assetUrl =
        target instanceof HTMLScriptElement ? target.src : target.href;
      if (/\/assets\/[^'"\s]+\.(?:js|mjs|css)/i.test(assetUrl)) {
        attemptStaleChunkReload();
        return;
      }
    }
    if (event instanceof ErrorEvent) {
      const candidate = event.error ?? event.message;
      if (isStaleChunkError(candidate)) {
        attemptStaleChunkReload(candidate);
      }
    }
  };

  window.addEventListener("vite:preloadError", handleVitePreloadError);
  window.addEventListener("unhandledrejection", handleUnhandledRejection);
  window.addEventListener("error", handleWindowError, true);

  // Once the page stays healthy past the guard window, clear the marker so future deployments recover too.
  const clearTimer = window.setTimeout(() => {
    try {
      window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, CHUNK_RELOAD_WINDOW_MS);

  return () => {
    window.removeEventListener("vite:preloadError", handleVitePreloadError);
    window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    window.removeEventListener("error", handleWindowError, true);
    window.clearTimeout(clearTimer);
  };
}
