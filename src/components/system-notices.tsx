import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Bell, ExternalLink } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";

import { supabase } from "@/integrations/supabase/client";
import { parseNoticeContent } from "@/lib/admin-content-payloads";
import { useAuth } from "@/lib/auth";

type Notice = {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "error" | "maintenance";
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
};

/**
 * Track dismissed notice IDs in memory for the current document/app load only.
 * - Navigating between routes inside the same active session keeps dismissed notices closed.
 * - Refreshing the page, re-opening the app/tab, or starting a fresh session resets this Set
 *   so any active, un-ended notice appears again until the admin ends or deletes it.
 */
const dismissedInCurrentSession = new Set<string>();
const LEGACY_SESSION_STORAGE_KEY = "mm-notice-dismissed-session";

function isExcludedRoute(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return (
    normalized === "/admin" ||
    normalized.startsWith("/admin/") ||
    normalized === "/auth" ||
    normalized.startsWith("/auth/") ||
    normalized === "/reset-password" ||
    normalized.startsWith("/reset-password/")
  );
}

const BELL_ACCENT: Record<
  Notice["severity"],
  {
    ring: string;
    iconBg: string;
    iconColor: string;
    ctaBg: string;
  }
> = {
  info: {
    ring: "ring-emerald-500/20 dark:ring-emerald-400/25",
    iconBg:
      "bg-gradient-to-b from-emerald-500 to-emerald-600 shadow-[0_12px_28px_-6px_rgba(5,150,105,0.55)]",
    iconColor: "text-white",
    ctaBg:
      "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400",
  },
  warning: {
    ring: "ring-amber-500/25 dark:ring-amber-400/30",
    iconBg:
      "bg-gradient-to-b from-amber-500 to-amber-600 shadow-[0_12px_28px_-6px_rgba(217,119,6,0.55)]",
    iconColor: "text-white",
    ctaBg:
      "bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-400 dark:text-amber-950 dark:hover:bg-amber-300",
  },
  error: {
    ring: "ring-rose-500/25 dark:ring-rose-400/30",
    iconBg:
      "bg-gradient-to-b from-rose-500 to-rose-600 shadow-[0_12px_28px_-6px_rgba(225,29,72,0.55)]",
    iconColor: "text-white",
    ctaBg:
      "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:text-white dark:hover:bg-rose-400",
  },
  maintenance: {
    ring: "ring-sky-500/25 dark:ring-sky-400/30",
    iconBg:
      "bg-gradient-to-b from-sky-500 to-sky-600 shadow-[0_12px_28px_-6px_rgba(2,132,199,0.55)]",
    iconColor: "text-white",
    ctaBg:
      "bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300",
  },
};

export function SystemNotices() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [queue, setQueue] = useState<Notice[]>([]);
  const lastLoadedUserRef = useRef<string | null>(null);

  const excluded = isExcludedRoute(pathname);
  const current = !excluded ? (queue[0] ?? null) : null;

  const fetchActiveNotices = useCallback(async () => {
    const db = supabase as unknown as { from: (table: string) => any };
    const { data, error } = await db
      .from("system_notices")
      .select("id,title,message,severity,starts_at,ends_at,created_at")
      .eq("enabled", true)
      .is("archived_at", null)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const now = Date.now();
    const active = ((data ?? []) as Notice[]).filter((notice) => {
      const startsAt = notice.starts_at ? Date.parse(notice.starts_at) : -Infinity;
      const endsAt = notice.ends_at ? Date.parse(notice.ends_at) : Infinity;
      return !dismissedInCurrentSession.has(notice.id) && startsAt <= now && endsAt > now;
    });

    setQueue((previous) => {
      const visibleId = previous[0]?.id;
      if (visibleId && active.some((notice) => notice.id === visibleId)) {
        return active
          .filter((notice) => notice.id === visibleId)
          .concat(active.filter((notice) => notice.id !== visibleId));
      }
      return active;
    });
  }, []);

  const dismissForSession = useCallback((noticeId: string) => {
    dismissedInCurrentSession.add(noticeId);
    setQueue((items) => items.filter((item) => item.id !== noticeId));
  }, []);

  // Clean up any legacy sessionStorage key from earlier builds so page refreshes always work.
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  // Load active notices once per fresh session / page load / sign-in (never on route switches).
  useEffect(() => {
    if (authLoading) return;

    if (!user?.id) {
      if (lastLoadedUserRef.current !== null) {
        dismissedInCurrentSession.clear();
        lastLoadedUserRef.current = null;
      }
      setQueue([]);
      return;
    }

    if (lastLoadedUserRef.current !== user.id) {
      if (lastLoadedUserRef.current !== null) {
        dismissedInCurrentSession.clear();
      }
      lastLoadedUserRef.current = user.id;
      void fetchActiveNotices().catch((error) =>
        console.error("Unable to load system notices", error),
      );
    }

    // Keep realtime listener so if an admin ends/deletes an open notice, it closes immediately,
    // and newly published notices during the session can appear once (still respecting dismissals).
    const channel = supabase
      .channel(`market-mitra-notices-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_notices" },
        () => {
          void fetchActiveNotices().catch(() => undefined);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [authLoading, fetchActiveNotices, user?.id]);

  if (!current) return null;

  const parsed = parseNoticeContent(current.message);
  const accent = BELL_ACCENT[current.severity] ?? BELL_ACCENT.info;
  const hasAction = Boolean(parsed.actionUrl);

  const handleOpenAction = () => {
    const targetUrl = parsed.actionUrl;
    dismissForSession(current.id);
    if (!targetUrl) return;
    if (targetUrl.startsWith("/")) {
      void router.navigate({ to: targetUrl as never }).catch(() => {
        window.location.assign(targetUrl);
      });
    } else {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) dismissForSession(current.id);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-slate-950/45 backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 motion-reduce:animate-none dark:bg-black/65" />

        <DialogPrimitive.Content className="fixed top-1/2 left-1/2 z-[101] w-[calc(100%-2.25rem)] max-w-[336px] -translate-x-1/2 -translate-y-1/2 overflow-visible outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 motion-reduce:animate-none sm:max-w-[388px]">
          <div className="relative rounded-[28px] border border-slate-900/[0.08] bg-white/95 px-6 pt-12 pb-6 text-center shadow-[0_28px_70px_-16px_rgba(15,23,42,0.28),0_4px_16px_-4px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,1)] backdrop-blur-2xl sm:px-7 sm:pt-13 sm:pb-7 dark:border-white/[0.11] dark:bg-slate-900/92 dark:shadow-[0_28px_80px_-14px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)]">
            {/* Floating Bell Badge Overlapping Top Edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2"
            >
              <div
                className={`grid size-16 place-items-center rounded-full border-4 border-white ring-4 ${accent.ring} ${accent.iconBg} ${accent.iconColor} dark:border-slate-900`}
              >
                <Bell className="size-7" strokeWidth={2.1} />
              </div>
            </div>

            <DialogPrimitive.Title className="font-display text-lg font-bold leading-snug tracking-tight text-slate-950 sm:text-xl dark:text-slate-50">
              {current.title}
            </DialogPrimitive.Title>

            <DialogPrimitive.Description className="mt-2.5 max-h-[38dvh] overflow-y-auto whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
              {parsed.body}
            </DialogPrimitive.Description>

            {/* Tactile Pill Actions */}
            <div
              className={`mt-6 flex items-center justify-center gap-2.5 ${
                hasAction ? "grid grid-cols-2" : ""
              }`}
            >
              {hasAction && (
                <button
                  type="button"
                  onClick={handleOpenAction}
                  className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-semibold shadow-sm transition-all active:scale-[0.98] ${accent.ctaBg}`}
                >
                  <span>{parsed.actionLabel || "Open"}</span>
                  {parsed.actionUrl?.startsWith("http") && (
                    <ExternalLink className="size-3.5 opacity-85" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => dismissForSession(current.id)}
                className={`inline-flex h-11 items-center justify-center rounded-full border border-slate-900/[0.1] bg-slate-900/[0.04] px-6 text-sm font-semibold text-slate-700 transition-all hover:bg-slate-900/[0.08] active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.12] ${
                  hasAction ? "w-full" : "min-w-[148px]"
                }`}
              >
                Close
              </button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
