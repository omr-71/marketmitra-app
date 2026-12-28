import { lazy, memo, Suspense, useEffect, useMemo, useRef, type ComponentType } from "react";
import { createFileRoute, Outlet, redirect, useLocation, useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";

import { HomePage } from "@/components/HomePage";
import { FestivalAmbientLayer } from "@/components/FestivalAccent";
import { MitraAILauncher } from "@/components/mitra-ai-launcher";
import {
  SideNav,
  BottomNav,
  ShellContext,
  TabNavContext,
  TabPanelPathContext,
} from "@/components/app-shell";
import { FloatingTopBar } from "@/components/navigation/FloatingTopBar";
import { MarketsAccessoryPill } from "@/components/navigation/MarketsAccessoryPill";
import { navBridge, useNavBridge } from "@/components/navigation/NavContext";
import { RouteShellSkeleton } from "@/components/skeletons";
import { useEdgeSwipeBack } from "@/hooks/useEdgeSwipeBack";
import { usePointerSpecularSheen } from "@/hooks/usePointerSpecularSheen";
import {
  MAIN_PAGER_TABS,
  useNativeTabPager,
  type MainPagerRoute,
} from "@/hooks/useTabSwipeNavigation";
import { supabase } from "@/integrations/supabase/client";
import { usePageTracking } from "@/lib/analytics";
import { useActiveFestival } from "@/lib/festivals";
import { ensureApkNotificationSync, isNativeAndroidApp } from "@/lib/native-notifications";
import { notifyNativeReady, syncNativeSurface } from "@/lib/native-surface";
import { useSession } from "@/lib/session";
import { readDeviceAlertPreferences } from "@/lib/web-push";

const LazyMarketsTab = lazy(() =>
  import("@/components/CropsPage").then((m) => ({ default: m.CropsPage })),
);
const LazyDiagnoseTab = lazy(() =>
  import("@/components/DiagnosePage").then((m) => ({ default: m.DiagnosePage })),
);
const LazyLinkTab = lazy(() =>
  import("@/components/MitraLinkPage").then((m) => ({ default: m.LinkPage })),
);
const LazyProfileTab = lazy(() =>
  import("@/components/ProfilePage").then((m) => ({ default: m.ProfilePage })),
);

const PAGER_PANELS = [
  { path: MAIN_PAGER_TABS[0], Component: HomePage },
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
    <div className="mm-tab-panel box-border h-full w-full min-w-full max-w-full shrink-0 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-background dark:bg-[#0B0F0D]">
      {mounted ? (
        <TabPanelPathContext.Provider value={path}>
          <Suspense fallback={<RouteShellSkeleton />}>
            <Component />
          </Suspense>
        </TabPanelPathContext.Provider>
      ) : null}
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
  return window.location.hash.includes("access_token") || window.location.search.includes("code=");
}

function AuthenticatedPendingLayout() {
  return (
    <ShellContext.Provider value={{ hasOuterShell: true }}>
      <div className="app-canvas min-h-screen overflow-x-clip bg-background dark:bg-[#0B0F0D]">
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

function AuthenticatedLayout() {
  const { profile, loading: profileLoading } = useSession();
  const activeFestival = useActiveFestival();
  const { pathname } = useLocation();
  const router = useRouter();
  const hideBottomNavForSchemeDetail = /^\/schemes\/[^/]+\/?$/.test(pathname);
  usePageTracking();
  usePointerSpecularSheen();

  // Idle-preload all 4 lazy main tabs + key secondary routes so every switch is 0ms instant
  useEffect(() => {
    if (typeof window === "undefined") return;
    const warmRoutes = () => {
      void import("@/components/CropsPage").catch(() => {});
      void import("@/components/DiagnosePage").catch(() => {});
      void import("@/components/MitraLinkPage").catch(() => {});
      void import("@/components/ProfilePage").catch(() => {});
      for (const to of ["/settings", "/notifications", "/schemes", "/weather"] as const) {
        void router.preloadRoute({ to }).catch(() => {});
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warmRoutes, { timeout: 1800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmRoutes, 900);
    return () => window.clearTimeout(timer);
  }, [router]);
  const { viewportRef, trackRef, isMainTabRoute, activeTabIndex, mountedTabs, goToTab } =
    useNativeTabPager();
  const { tabEnterAnim } = useNavBridge();
  const outletContainerRef = useRef<HTMLDivElement | null>(null);
  useEdgeSwipeBack(outletContainerRef, pathname, !isMainTabRoute);

  // Restore saved per-tab scroll position when returning to a main tab & play directional enter transition
  useEffect(() => {
    if (!isMainTabRoute || activeTabIndex === null) return;
    const panels = document.querySelectorAll<HTMLElement>(".mm-tab-panel");
    const panel = panels[activeTabIndex];
    const tabPath = MAIN_PAGER_TABS[activeTabIndex];
    if (!panel || !tabPath) return;

    const savedScroll = navBridge.readTabScroll(tabPath);
    if (savedScroll > 0 && Math.abs(panel.scrollTop - savedScroll) > 4) {
      panel.scrollTop = savedScroll;
    }

    if (tabEnterAnim && tabEnterAnim.index === activeTabIndex) {
      const cls = tabEnterAnim.dir === "r" ? "mm-screen-enter-r" : "mm-screen-enter-l";
      panel.classList.remove("mm-screen-enter-r", "mm-screen-enter-l");
      void panel.offsetWidth;
      panel.classList.add(cls);
      const timer = window.setTimeout(() => {
        panel.classList.remove("mm-screen-enter-r", "mm-screen-enter-l");
      }, 200);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [activeTabIndex, isMainTabRoute, tabEnterAnim]);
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

  return (
    <ShellContext.Provider value={shellValue}>
      <div
        data-festival={activeFestival?.id}
        className={`app-canvas bg-background dark:bg-[#0B0F0D] ${
          isMainTabRoute ? "h-[100dvh] overflow-hidden" : "min-h-screen overflow-x-clip"
        }`}
      >
        <FestivalAmbientLayer
          festival={isMainTabRoute && activeTabIndex === 0 ? activeFestival : null}
        />
        <TabNavContext.Provider value={tabNavValue}>
          <SideNav />
          <FloatingTopBar />
        </TabNavContext.Provider>

        {/* Zero-re-render GPU-composited 5-Tab Keep-Alive Horizontal Pager (WhatsApp physics) */}
        <div
          className={`min-w-0 flex-1 bg-transparent lg:overflow-x-clip lg:pl-[18rem] lg:py-4 lg:pr-4 ${
            isMainTabRoute ? "h-full" : "hidden"
          }`}
        >
          <div
            ref={viewportRef}
            className="mm-tab-viewport relative m-0 h-full w-full overflow-hidden p-0"
          >
            <div ref={trackRef} className="mm-tab-track m-0 flex h-full w-full gap-0 p-0">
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
        </div>

        {/* Sub-routes outside the 5 main tabs render normally via Outlet */}
        {!isMainTabRoute && (
          <div
            ref={outletContainerRef}
            className="min-w-0 flex-1 bg-transparent lg:overflow-x-clip lg:pl-[18rem] lg:py-4 lg:pr-4"
          >
            <Suspense fallback={<RouteShellSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        )}

        {!hideBottomNavForSchemeDetail && (
          <TabNavContext.Provider value={tabNavValue}>
            <MarketsAccessoryPill />
            <BottomNav />
          </TabNavContext.Provider>
        )}
      </div>
      <MitraAILauncher />
    </ShellContext.Provider>
  );
}
