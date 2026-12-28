import { Link, useCanGoBack, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Home,
  Store,
  CloudSun,
  Landmark,
  User,
  ChevronLeft,
  Info,
  Stethoscope,
  Handshake,
  Settings,
} from "lucide-react";
import type { ReactNode } from "react";
import { createContext, useContext, useEffect, memo } from "react";
import { useLang } from "@/lib/i18n";
import { usePageTracking } from "@/lib/analytics";
import { featureKeyForPath, MaintenanceNotice, useFeature } from "@/lib/features";
import { BrandLockup, LogoMark, Wordmark } from "./brand";
import { LiquidGlassBottomNav } from "./liquid-glass-nav";
import { navBridge } from "./navigation/NavContext";

type ShellContextValue = {
  hasOuterShell: boolean;
  /** Stable callback to smooth-scroll the Keep-Alive 5-tab pager (never changes on swipe). */
  goToTab?: ((index: number) => boolean) | undefined;
};

export const ShellContext = createContext<ShellContextValue>({
  hasOuterShell: false,
});

export const useShell = () => useContext(ShellContext);

type TabNavContextValue = {
  /** Instant visual active tab index (0..4) while inside the Keep-Alive 5-tab pager. */
  activePagerTabIndex: number | null;
};

/**
 * Isolated context read ONLY by BottomNav and SideNav so changing
 * `activePagerTabIndex` during a swipe NEVER re-renders any of the 5 tab pages or TopBars.
 */
export const TabNavContext = createContext<TabNavContextValue>({
  activePagerTabIndex: null,
});

export const useTabNav = () => useContext(TabNavContext);

/** Scopes feature-flag & route metadata to each panel inside the Keep-Alive pager. */
export const TabPanelPathContext = createContext<string | null>(null);

type NavItem = {
  to: "/home" | "/crops" | "/diagnose" | "/link" | "/weather" | "/schemes" | "/profile";
  icon: typeof Home;
  key: "home" | "markets" | "diagnose" | "mitraLink" | "weather" | "schemes" | "profile";
  matchPaths: readonly string[];
};

const sideNav: readonly NavItem[] = [
  { to: "/home", icon: Home, key: "home", matchPaths: ["/home"] },
  {
    to: "/crops",
    icon: Store,
    key: "markets",
    matchPaths: ["/crops", "/markets", "/market/", "/predict"],
  },
  { to: "/diagnose", icon: Stethoscope, key: "diagnose", matchPaths: ["/diagnose"] },
  { to: "/link", icon: Handshake, key: "mitraLink", matchPaths: ["/link"] },
  { to: "/weather", icon: CloudSun, key: "weather", matchPaths: ["/weather"] },
  { to: "/schemes", icon: Landmark, key: "schemes", matchPaths: ["/schemes"] },
  { to: "/profile", icon: User, key: "profile", matchPaths: ["/profile", "/settings"] },
];

function useActive() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (item: Pick<NavItem, "to" | "matchPaths">) =>
    item.matchPaths.some((prefix) =>
      prefix === "/home"
        ? pathname === "/home"
        : pathname === prefix || pathname.startsWith(prefix),
    );
}

/** Mobile-only (< 768px) floating Liquid Glass bottom dock. */
export const BottomNav = LiquidGlassBottomNav;

/** Desktop-only left rail: makes the app read like a professional web platform. */
export const SideNav = memo(function SideNav() {
  const { t } = useLang();
  const isActive = useActive();
  const router = useRouter();
  const { goToTab } = useShell();
  const { activePagerTabIndex } = useTabNav();

  const warmRoute = (to: NavItem["to"] | "/about") => {
    void router.preloadRoute({ to }).catch(() => {
      // Ignore preload cancellations.
    });
  };

  const mainTabIndexFor = (to: NavItem["to"]): number => {
    switch (to) {
      case "/home":
        return 0;
      case "/crops":
        return 1;
      case "/diagnose":
        return 2;
      case "/link":
        return 3;
      case "/profile":
        return 4;
      default:
        return -1;
    }
  };

  return (
    <aside className="app-sidebar fixed top-4 left-4 bottom-4 z-30 hidden h-[calc(100vh-32px)] w-[248px] shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-lg shadow-slate-900/5 dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none lg:flex">
      <Link to="/home" className="flex min-w-0 items-center gap-3 px-2">
        <LogoMark className="size-9 shrink-0" />
        <Wordmark className="truncate text-lg" />
      </Link>

      <p className="mt-9 px-3 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">
        {t("workspace")}
      </p>

      <nav className="mt-2 space-y-2">
        {sideNav.map((item) => {
          const { to, icon: Icon, key } = item;
          const pagerIdx = mainTabIndexFor(to);
          const active =
            activePagerTabIndex !== null && activePagerTabIndex !== undefined && pagerIdx !== -1
              ? activePagerTabIndex === pagerIdx
              : isActive(item);

          return (
            <Link
              key={to}
              to={to}
              onPointerDown={() => warmRoute(to)}
              onTouchStart={() => warmRoute(to)}
              onClick={(event) => {
                if (pagerIdx !== -1 && goToTab?.(pagerIdx)) {
                  event.preventDefault();
                }
              }}
              aria-current={active ? "page" : undefined}
              className={`press group relative flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl px-3.5 py-3 text-sm font-bold transition-all duration-200 ${
                active
                  ? "border border-primary/25 bg-primary/10 text-primary shadow-[inset_0_2px_4px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.04)]"
                  : "border border-transparent bg-transparent text-muted-foreground hover:-translate-y-0.5 hover:border-slate-200/90 hover:bg-slate-50/80 hover:text-foreground hover:shadow-[0_4px_10px_-2px_rgba(0,0,0,0.08),0_2px_4px_-1px_rgba(0,0,0,0.04)] dark:hover:border-white/10 dark:hover:bg-white/[0.04]"
              }`}
            >
              <Icon
                className="size-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
                strokeWidth={active ? 2.4 : 1.9}
              />
              <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                {t(key)}
              </span>
            </Link>
          );
        })}
      </nav>

      <Link
        to="/about"
        onPointerDown={() => warmRoute("/about")}
        onTouchStart={() => warmRoute("/about")}
        className="press group mt-auto flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl border border-transparent px-3.5 py-3 text-sm font-bold text-muted-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-200/90 hover:bg-slate-50/80 hover:text-foreground hover:shadow-[0_4px_10px_-2px_rgba(0,0,0,0.08),0_2px_4px_-1px_rgba(0,0,0,0.04)] dark:hover:border-white/10 dark:hover:bg-white/[0.04]"
      >
        <Info
          className="size-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
          strokeWidth={1.9}
        />
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
          {t("aboutMarketMitra")}
        </span>
      </Link>

      <p className="mt-3 shrink-0 px-3 pb-0.5 text-[11px] leading-relaxed text-muted-foreground">
        {t("sidebarFooterTagline")}
        <br />
        English · मराठी · हिंदी
      </p>
    </aside>
  );
});

function StandalonePageTracker() {
  usePageTracking();
  return null;
}

export function Screen({
  children,
  nav: withNav = true,
  className = "",
}: {
  children: ReactNode;
  nav?: boolean;
  className?: string;
}) {
  const { hasOuterShell } = useShell();
  const panelPath = useContext(TabPanelPathContext);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const effectivePath = panelPath ?? pathname;
  const flag = useFeature(featureKeyForPath(effectivePath));
  const disabled = flag && !flag.enabled ? flag : null;

  const content = (
    <div
      data-route={effectivePath}
      className={`app-page mx-auto w-full min-w-0 max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-[1120px] px-3.5 sm:px-6 lg:px-7 lg:pt-5 ${
        withNav ? "pb-28 md:pb-8 lg:pb-12" : ""
      } ${className}`}
    >
      {!hasOuterShell && <StandalonePageTracker />}
      <div>{disabled ? <MaintenanceNotice flag={disabled} /> : children}</div>
    </div>
  );

  if (hasOuterShell) {
    return content;
  }

  return (
    <div className="app-canvas min-h-screen overflow-x-clip bg-[#f9fafb] dark:bg-[#0B0F0D]">
      {withNav && <SideNav />}

      <div
        className={`min-w-0 flex-1 bg-transparent ${
          withNav ? "lg:pl-[18rem]" : ""
        } lg:py-4 lg:pr-4`}
      >
        {content}
      </div>

      {withNav && <div aria-hidden="true" className="bottom-nav-scroll-glass" />}
      {withNav && <BottomNav />}
    </div>
  );
}

export function TopBar({
  title,
  subtitle,
  back,
  action,
  settings = false,
  className = "",
}: {
  title: string;
  subtitle?: string;
  back?: string | boolean;
  action?: ReactNode;
  /** Show the top-right settings shortcut. */
  settings?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const { goToTab, hasOuterShell } = useShell();
  const panelPath = useContext(TabPanelPathContext);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Sync sub-route title into the unified FloatingTopBar inline title when inside the authenticated shell
  useEffect(() => {
    if (!hasOuterShell || panelPath) return;
    const prev = navBridge.getSnapshot().detailNav;
    navBridge.setDetailNav(
      prev && prev.pathname === pathname ? { ...prev, title } : { pathname, title },
    );
    return () => {
      const current = navBridge.getSnapshot().detailNav;
      if (current?.pathname === pathname) {
        navBridge.setDetailNav(null);
      }
    };
  }, [hasOuterShell, panelPath, pathname, title]);

  // Inside _authenticated/route.tsx, FloatingTopBar owns ALL top chrome & actions.
  // Always render ONLY the single-source-of-truth top clearance block (exact 12px gap).
  if (hasOuterShell) {
    return <div aria-hidden="true" className="mm-nav-large-header" />;
  }

  const handleBack = () => {
    if (back === "/home" && goToTab?.(0)) {
      return;
    }

    if (canGoBack) {
      router.history.back();
      return;
    }

    if (typeof window !== "undefined") {
      const referrer = document.referrer;
      const hasSameOriginPriorPage =
        window.history.length > 1 &&
        Boolean(referrer) &&
        referrer.startsWith(window.location.origin) &&
        referrer !== window.location.href;

      if (hasSameOriginPriorPage) {
        window.history.back();
        return;
      }
    }

    void router.navigate({ to: "/home" });
  };

  return (
    <div className="app-topbar-wrap sticky top-0 z-30 -mx-3.5 bg-[#f9fafb] px-3 pb-1.5 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+0.35rem)] dark:bg-[#0B0F0D] sm:-mx-6 sm:px-5 md:bg-transparent md:px-0 md:py-0 lg:mx-0">
      <header
        className={`app-topbar mobile-glass grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-[26px] px-2.5 py-2 md:rounded-none md:border-b md:border-border/80 md:bg-white/94 md:px-6 md:pb-3 md:pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] md:backdrop-blur-md md:backdrop-saturate-[160%] dark:md:border-white/[0.08] dark:md:bg-[#141A17]/94 lg:rounded-b-2xl lg:px-5 lg:py-5 ${className}`}
      >
        {back ? (
          <button
            type="button"
            onClick={handleBack}
            className="press group grid size-9 shrink-0 place-items-center rounded-full border border-emerald-950/10 bg-white/90 text-[#14532d] shadow-xs transition-colors hover:bg-white dark:border-white/10 dark:bg-[#1C2420] dark:text-[#34D399] dark:shadow-none dark:hover:bg-[#232D28] md:border-transparent md:bg-muted md:text-foreground md:shadow-none md:hover:bg-muted/80"
            aria-label="Back"
          >
            <ChevronLeft className="size-5 transition-transform duration-200 group-hover:-translate-x-0.5" />
          </button>
        ) : (
          <span className="size-9 shrink-0 lg:hidden" />
        )}

        <div className="min-w-0 text-center lg:text-left">
          <h1 className="truncate font-display text-[15px] font-bold leading-snug text-[#14532d] dark:text-[#F2F5F3] sm:text-lg md:text-foreground lg:text-2xl">
            {title}
          </h1>

          {subtitle && (
            <p className="truncate text-[11px] leading-snug text-slate-600 dark:text-[#9AA8A0] sm:text-xs md:text-muted-foreground lg:text-sm">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex min-w-9 shrink-0 items-center justify-end gap-2">
          {action}

          {settings && (
            <Link
              to="/settings"
              className="press group grid size-9 shrink-0 place-items-center rounded-full border border-emerald-950/10 bg-white/90 text-[#14532d] shadow-xs transition-colors hover:bg-white dark:border-white/10 dark:bg-[#1C2420] dark:text-[#34D399] dark:shadow-none dark:hover:bg-[#232D28] md:border-transparent md:bg-muted md:text-foreground md:shadow-none md:hover:bg-muted/80"
              aria-label="Settings"
            >
              <Settings className="size-4.5 transition-transform duration-300 group-hover:rotate-45" />
            </Link>
          )}
        </div>
      </header>
    </div>
  );
}

export function MobileBrandBar() {
  return (
    <div className="flex items-center justify-between px-5 pt-5 lg:hidden">
      <BrandLockup />
    </div>
  );
}
