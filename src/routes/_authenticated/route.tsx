import { Suspense, useEffect, useRef } from "react";
import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";

import { LogoMark, Wordmark } from "@/components/brand";
import { MitraAILauncher } from "@/components/mitra-ai-launcher";
import { SideNav, BottomNav, ShellContext } from "@/components/app-shell";
import { RouteShellSkeleton } from "@/components/skeletons";
import { supabase } from "@/integrations/supabase/client";
import { ensureApkNotificationSync, isNativeAndroidApp } from "@/lib/native-notifications";
import {
  isApkEnvironment,
  notifyNativeReady,
  syncNativeSurface,
} from "@/lib/native-surface";
import { useSession } from "@/lib/session";
import { readDeviceAlertPreferences } from "@/lib/web-push";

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
      <div className="mm-boot-veil" aria-hidden="true" />

      <div className="mm-boot-card">
        <div className="mm-boot-stage" aria-hidden="true">
          <span className="mm-boot-glow" />
          <span className="mm-boot-track-ring" />
          <span className="mm-boot-orbit-outer" />
          <span className="mm-boot-orbit" />
          <span className="mm-boot-ripple" />
          <div className="mm-boot-emblem">
            <LogoMark priority className="mm-boot-logo" />
          </div>
        </div>
        <p className="mm-boot-title">
          <Wordmark className="" />
        </p>
        <span className="mm-boot-progress" aria-hidden="true">
          <span className="mm-boot-progress-bar" />
          <span className="mm-boot-progress-trail" />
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
  const { profile, loading: profileLoading } = useSession();
  const suppressApkSkeleton = isApkEnvironment();
  const lastApkNotifSyncAt = useRef(0);
  const profileSyncRef = useRef({
    savedCrops: profile.saved_crops,
    state: profile.state,
    district: profile.district,
  });
  profileSyncRef.current = {
    savedCrops: profile.saved_crops,
    state: profile.state,
    district: profile.district,
  };

  // Sync light app surface and reveal native Android WebView once the authenticated shell paints.
  useEffect(() => {
    return notifyNativeReady("app");
  }, []);

  // Keep Android APK FCM token active and notification preferences seeded on launch,
  // re-login, token refresh, and resume without requiring the user to open /settings.
  useEffect(() => {
    if (!isNativeAndroidApp()) return;

    const runSync = (options?: { token?: string | undefined; force?: boolean | undefined }) => {
      const now = Date.now();
      if (!options?.force && now - lastApkNotifSyncAt.current < 30_000) return;
      lastApkNotifSyncAt.current = now;
      const latest = profileSyncRef.current;
      void ensureApkNotificationSync({
        token: options?.token,
        savedCrops: latest.savedCrops,
        state: latest.state,
        district: latest.district,
        defaultAlerts: readDeviceAlertPreferences(),
      });
    };

    runSync({ force: true });

    const onFcmToken = (event: Event) => {
      const token = (event as CustomEvent<{ token?: string }>).detail?.token;
      runSync({ token: token || undefined, force: true });
    };
    const onPermissionChange = (event: Event) => {
      const state = (event as CustomEvent<{ state?: string }>).detail?.state;
      if (state === "granted") {
        runSync({ force: true });
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") runSync();
    };
    const onFocus = () => runSync();

    window.addEventListener("marketmitra:fcm-token", onFcmToken);
    window.addEventListener("marketmitra:notification-permission", onPermissionChange);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        runSync({ force: true });
      }
    });

    return () => {
      window.removeEventListener("marketmitra:fcm-token", onFcmToken);
      window.removeEventListener("marketmitra:notification-permission", onPermissionChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Backfill notification preference crops/location once the farmer's profile finishes hydrating.
  useEffect(() => {
    if (!isNativeAndroidApp() || profileLoading) return;
    if (!profile.saved_crops?.length && !profile.state && !profile.district) return;
    void ensureApkNotificationSync({
      savedCrops: profile.saved_crops,
      state: profile.state,
      district: profile.district,
      defaultAlerts: readDeviceAlertPreferences(),
    });
  }, [profileLoading, profile.saved_crops, profile.state, profile.district]);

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
