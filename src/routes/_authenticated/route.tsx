import { Suspense, useEffect } from "react";
import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";

import { Wordmark } from "@/components/brand";
import { MitraAILauncher } from "@/components/mitra-ai-launcher";
import { SideNav, BottomNav, ShellContext } from "@/components/app-shell";
import { RouteShellSkeleton } from "@/components/skeletons";
import { supabase } from "@/integrations/supabase/client";
import {
  isApkEnvironment,
  notifyNativeReady,
  syncNativeSurface,
} from "@/lib/native-surface";

let cachedUser: User | null = null;

if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedUser = session?.user ?? null;
  });
}

function hasAuthCallbackParams(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.location.hash.includes("access_token") ||
    window.location.search.includes("code=")
  );
}

function ApkLaunchLoadingScreen() {
  return (
    <div
      className="mm-launch-splash-surface"
      role="status"
      aria-label="Loading MarketMitra"
    >
      <div className="mm-boot-card">
        <div className="mm-boot-stage" aria-hidden="true">
          <span className="mm-boot-glow" />
          <span className="mm-boot-ripple" />
          <span className="mm-boot-ripple-delay" />
          <div className="mm-boot-emblem">
            <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M25.9 2C23.2 4.6 19.8 5.1 15.8 5.6C8 6.6 3.6 12.2 4.5 21.2C7.3 17 11.7 14.1 17.8 12.9C12.6 15.3 8.5 18.7 6.1 23C4.8 25.1 4.3 26.8 4.3 28.4C4.3 30.1 6.6 30.2 6.7 28.2C6.8 26.1 7.6 24.5 10.2 24.3C18.6 24.6 26.6 19.6 27.1 11C27.4 7.4 26.9 4.5 25.9 2ZM21.3 8.4A1.95 1.95 0 1 0 21.3 12.3A1.95 1.95 0 1 0 21.3 8.4Z"
                fill="#14532D"
              />
            </svg>
          </div>
        </div>
        <p className="mm-boot-title">
          <Wordmark className="" />
        </p>
        <span className="mm-boot-progress" aria-hidden="true">
          <span className="mm-boot-progress-bar" />
        </span>
      </div>
    </div>
  );
}

function AuthenticatedPendingLayout() {
  if (isApkEnvironment()) {
    return <ApkLaunchLoadingScreen />;
  }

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
    let localSessionResolved = false;
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!sessionError) {
        localSessionResolved = true;
        if (sessionData?.session?.user) {
          cachedUser = sessionData.session.user;
          return { user: cachedUser };
        }
      }
    } catch {
      // Fall through to remote check on unexpected storage error
    }

    // Fast-path redirect when local storage cleanly confirms there is no active session.
    if (localSessionResolved && !hasAuthCallbackParams()) {
      syncNativeSurface("auth");
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }

    // 3. Fallback: remote network verification only when storage failed or OAuth callback params are present
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      syncNativeSurface("auth");
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }
    cachedUser = data.user;
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

const PRIMARY_PRELOAD_ROUTES = [
  "/home",
  "/crops",
  "/diagnose",
  "/link",
  "/profile",
] as const;

const SECONDARY_PRELOAD_ROUTES = [
  "/weather",
  "/schemes",
  "/about",
  "/settings",
] as const;

function AuthenticatedLayout() {
  const router = useRouter();
  const suppressApkSkeleton = isApkEnvironment();

  // Sync light app surface and reveal native Android WebView once the authenticated shell paints.
  useEffect(() => {
    return notifyNativeReady("app");
  }, []);

  // Warm primary bottom-tab route chunks right away on idle, then secondary routes, for instant 0ms tab switches.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const preloadList = (routes: readonly string[]) => {
      if (cancelled) return;
      for (const to of routes) {
        void router.preloadRoute({ to }).catch(() => {
          // Ignore prefetch cancellations or transient network errors.
        });
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let secondaryTimer = 0;
    const scheduleSecondary = () => {
      if (cancelled) return;
      secondaryTimer = window.setTimeout(() => preloadList(SECONDARY_PRELOAD_ROUTES), 1200);
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(
        () => {
          preloadList(PRIMARY_PRELOAD_ROUTES);
          scheduleSecondary();
        },
        { timeout: 600 },
      );
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
        if (secondaryTimer) window.clearTimeout(secondaryTimer);
      };
    }

    const primaryTimer = window.setTimeout(() => {
      preloadList(PRIMARY_PRELOAD_ROUTES);
      scheduleSecondary();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(primaryTimer);
      if (secondaryTimer) window.clearTimeout(secondaryTimer);
    };
  }, [router]);

  return (
    <ShellContext.Provider value={{ hasOuterShell: true }}>
      <div className="app-canvas min-h-screen overflow-x-clip bg-[#f9fafb]">
        <SideNav />

        <div className="min-w-0 flex-1 bg-transparent lg:pl-[18rem] lg:py-4 lg:pr-4">
          <Suspense fallback={suppressApkSkeleton ? <ApkLaunchLoadingScreen /> : <RouteShellSkeleton />}>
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
