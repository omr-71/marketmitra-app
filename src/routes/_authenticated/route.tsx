import { Suspense, useEffect } from "react";
import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";

import { MitraAILauncher } from "@/components/mitra-ai-launcher";
import { SideNav, BottomNav, ShellContext } from "@/components/app-shell";
import { RouteShellSkeleton } from "@/components/skeletons";
import { supabase } from "@/integrations/supabase/client";

let cachedUser: User | null = null;

if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedUser = session?.user ?? null;
  });
}

function AuthenticatedPendingLayout() {
  return (
    <ShellContext.Provider value={{ hasOuterShell: true }}>
      <div className="app-canvas min-h-screen overflow-x-clip bg-[#f9fafb]">
        <SideNav />

        <div className="min-w-0 flex-1 bg-transparent lg:pl-[18rem] lg:py-4 lg:pr-4">
          <RouteShellSkeleton />
        </div>

        <div aria-hidden="true" className="bottom-nav-scroll-glass" />
        <BottomNav />
      </div>
    </ShellContext.Provider>
  );
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: AuthenticatedPendingLayout,
  beforeLoad: async ({ location }) => {
    // 1. In-memory fast path: instant return with zero network roundtrip
    if (cachedUser) {
      return { user: cachedUser };
    }

    // 2. Client-side local session check: reads token from local storage (0ms, no network call)
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user) {
        cachedUser = sessionData.session.user;
        return { user: cachedUser };
      }
    } catch {
      // Fall through to remote check on unexpected storage error
    }

    // 3. Fallback: remote network verification only when initial session is unverified
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }
    cachedUser = data.user;
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

const IDLE_PRELOAD_ROUTES = [
  "/home",
  "/crops",
  "/diagnose",
  "/link",
  "/profile",
  "/weather",
  "/schemes",
] as const;

function AuthenticatedLayout() {
  const router = useRouter();

  // Warm primary lazy route chunks during browser idle time for 0ms tab switches.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const preloadAll = () => {
      if (cancelled) return;
      for (const to of IDLE_PRELOAD_ROUTES) {
        void router.preloadRoute({ to }).catch(() => {
          // Ignore prefetch cancellations or transient network errors.
        });
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(preloadAll, { timeout: 2200 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(preloadAll, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [router]);

  return (
    <ShellContext.Provider value={{ hasOuterShell: true }}>
      <div className="app-canvas min-h-screen overflow-x-clip bg-[#f9fafb]">
        <SideNav />

        <div className="min-w-0 flex-1 bg-transparent lg:pl-[18rem] lg:py-4 lg:pr-4">
          <Suspense fallback={<RouteShellSkeleton />}>
            <Outlet />
          </Suspense>
        </div>

        <div aria-hidden="true" className="bottom-nav-scroll-glass" />
        <BottomNav />
      </div>
      <MitraAILauncher />
    </ShellContext.Provider>
  );
}
