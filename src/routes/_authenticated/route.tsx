import { lazy, memo, Suspense, useEffect, useMemo, useRef, type ComponentType } from "react";
import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";

import { MitraAILauncher } from "@/components/mitra-ai-launcher";
import {
  SideNav,
  BottomNav,
  ShellContext,
  TabNavContext,
  TabPanelPathContext,
} from "@/components/app-shell";
import { RouteShellSkeleton } from "@/components/skeletons";
import {
  MAIN_PAGER_TABS,
  useNativeTabPager,
  type MainPagerRoute,
} from "@/hooks/useTabSwipeNavigation";
import { supabase } from "@/integrations/supabase/client";
import { usePageTracking } from "@/lib/analytics";
import { ensureApkNotificationSync, isNativeAndroidApp } from "@/lib/native-notifications";
import {
  notifyNativeReady,
  syncNativeSurface,
} from "@/lib/native-surface";
import { useSession } from "@/lib/session";
import { readDeviceAlertPreferences } from "@/lib/web-push";

const LazyHomeTab = lazy(() =>
  import("./home").then((m) => ({ default: m.HomePage })),
);
const LazyMarketsTab = lazy(() =>
  import("./crops").then((m) => ({ default: m.CropsPage })),
);
const LazyDiagnoseTab = lazy(() =>
  import("./diagnose").then((m) => ({ default: m.DiagnosePage })),
);
const LazyLinkTab = lazy(() =>
  import("./link").then((m) => ({ default: m.LinkPage })),
);
const LazyProfileTab = lazy(() =>
  import("./profile").then((m) => ({ default: m.ProfilePage })),
);

const PAGER_PANELS = [
  { path: MAIN_PAGER_TABS[0], Component: LazyHomeTab },
  { path: MAIN_PAGER_TABS[1], Component: LazyMarketsTab },
  { path: MAIN_PAGER_TABS[2], Component: LazyDiagnoseTab },
  { path: MAIN_PAGER_TABS[3], Component: LazyLinkTab },
  { path: MAIN_PAGER_TABS[4], Component: LazyProfileTab },
] as const;

/**
 * Memoized panel wrapper so updating `activeTabIndex` in AuthenticatedLayout
 * ONLY re-renders BottomNav/SideNav and NEVER re-renders any of the 5 tab views.
 */
const MemoTabPanel = memo(function MemoTabPanel({
  path,
  Component,
  mounted,
}: {
  path: MainPagerRoute;
  Component: ComponentType;
  mounted: boolean;
}) {
  return (
    <div className="mm-tab-panel box-border h-full w-full min-w-full max-w-full shrink-0 snap-start snap-always overflow-x-hidden overflow-y-auto overscroll-y-contain">
      {mounted ? (
        <TabPanelPathContext.Provider value={path}>
          <Suspense fallback={<RouteShellSkeleton />}>
            <Component />
          </Suspense>
        </TabPanelPathContext.Provider>
      ) : (
        <RouteShellSkeleton />
      )}
    </div>
  );
});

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

function AuthenticatedPendingLayout() {
  return (
    <ShellContext.Provider value={{ hasOuterShell: true }}>
      <div className="app-canvas min-h-screen overflow-x-clip bg-background">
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
  usePageTracking();
  const { pagerRef, isMainTabRoute, activeTabIndex, mountedTabs, goToTab } =
    useNativeTabPager();
  const shellValue = useMemo(
    () => ({
      hasOuterShell: true,
      goToTab,
    }),
    [goToTab],
  );
  const tabNavValue = useMemo(
    () => ({
      activePagerTabIndex: activeTabIndex,
    }),
    [activeTabIndex],
  );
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
    <ShellContext.Provider value={shellValue}>
      <div
        className={`app-canvas bg-background ${
          isMainTabRoute ? "h-[100dvh] overflow-hidden" : "min-h-screen overflow-x-clip"
        }`}
      >
        <TabNavContext.Provider value={tabNavValue}>
          <SideNav />
        </TabNavContext.Provider>

        {/* True WhatsApp-style 5-Tab Keep-Alive Native Horizontal Scroll-Snap Pager */}
        <div
          className={`min-w-0 flex-1 bg-transparent lg:pl-[18rem] lg:py-4 lg:pr-4 ${
            isMainTabRoute ? "h-full" : "hidden"
          }`}
        >
          <div
            ref={pagerRef}
            className="mm-tab-pager m-0 flex h-full w-full gap-0 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain p-0"
          >
            {PAGER_PANELS.map(({ path, Component }, index) => (
              <MemoTabPanel
                key={path}
                path={path}
                Component={Component}
                mounted={Boolean(mountedTabs[index])}
              />
            ))}
          </div>
        </div>

        {/* Sub-routes outside the 5 main tabs render normally via Outlet */}
        {!isMainTabRoute && (
          <div className="min-w-0 flex-1 bg-transparent lg:pl-[18rem] lg:py-4 lg:pr-4">
            <Suspense fallback={<RouteShellSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        )}

        <div aria-hidden="true" className="bottom-nav-scroll-glass" />
        <TabNavContext.Provider value={tabNavValue}>
          <BottomNav />
        </TabNavContext.Provider>
      </div>
      <MitraAILauncher />
    </ShellContext.Provider>
  );
}
