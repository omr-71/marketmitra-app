import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  BarChart3,
  BellDot,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileSearch,
  Gauge,
  Loader2,
  LockKeyhole,
  LogOut,
  MessageSquareWarning,
  Moon,
  RefreshCcw,
  RotateCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AdminUsers } from "@/components/admin-users";
import { AdminMobileConsole } from "@/components/admin/admin-mobile-console";
import { AdminCard, StatusPill } from "@/components/admin/admin-primitives";
import {
  ADMIN_NAV_ITEMS,
  classifyAdminErrorRecord,
  formatOperatorLabel,
  getAdminNavItem,
  isAdminTabId,
  resolveLegacyHashToTab,
  type AdminTabId,
  type AdminThemeMode,
} from "@/components/admin/admin-types";
import { AdminDiagnosticsSchemesView } from "@/components/admin/admin-views-diagnostics";
import { AdminSchemesQueueView } from "@/components/admin/admin-views-schemes-queue";
import { AdminErrorsLogsView } from "@/components/admin/admin-views-errors";
import { AdminFeedbackView } from "@/components/admin/admin-views-feedback";
import { AdminMarketView } from "@/components/admin/admin-views-market";
import { AdminOverviewView } from "@/components/admin/admin-views-overview";
import { AdminPushAlertsView } from "@/components/admin/admin-views-push";
import { AdminSettingsView } from "@/components/admin/admin-views-settings";
import { LogoMark } from "@/components/brand";
import { supabase } from "@/integrations/supabase/client";
import { attemptStaleChunkReload, isStaleChunkError } from "@/lib/chunk-recovery";
import {
  getAdminErrors,
  getAdminFeedback,
  getAdminHealth,
  getAdminOperations,
  getAdminOverview,
  getAdminRegistrationTrend,
  getAdminSchemes,
} from "@/lib/admin.functions";
import { getProviderDiagnostics } from "@/lib/market-prices.functions";
import "@/styles/admin-console.css";

const THEME_STORAGE_KEY = "marketmitra-admin-theme";
const SIDEBAR_STORAGE_KEY = "marketmitra-admin-rail-collapsed";
const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Admin Console — MarketMitra" },
      {
        name: "description",
        content: "Private MarketMitra operations console.",
      },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Admin Console — MarketMitra" },
      {
        property: "og:description",
        content: "Private MarketMitra operations console.",
      },
    ],
  }),
  component: AdminPage,
  errorComponent: AdminRouteError,
});

function AdminRouteError({ error, reset }: { error: unknown; reset: () => void }) {
  const isChunkError = isStaleChunkError(error);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (isChunkError && attemptStaleChunkReload(error)) {
      setReloading(true);
    }
  }, [error, isChunkError]);

  return (
    <div className="mm-admin mm-admin-canvas grid min-h-[100dvh] place-items-center px-6">
      <div className="adm-glass-strong w-full max-w-md rounded-3xl p-7 text-center">
        <h1 className="text-lg font-bold tracking-tight" style={{ color: "var(--adm-text)" }}>
          {reloading
            ? "Updating Admin Console…"
            : isChunkError
              ? "Admin Console updated"
              : "Could not load Admin Console"}
        </h1>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--adm-text-muted)" }}>
          {reloading
            ? "Reloading to fetch the latest release files."
            : isChunkError
              ? "A newer deployment is live. Reload to open the latest Admin Console."
              : "An unexpected error occurred while loading this view."}
        </p>
        {!reloading && (
          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (isChunkError) {
                  window.location.reload();
                  return;
                }
                reset();
              }}
              className="adm-btn-primary inline-flex h-9 items-center justify-center rounded-xl px-4 text-xs font-semibold"
            >
              {isChunkError ? "Reload page" : "Try again"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- hooks */

function useAdminTheme(): [AdminThemeMode, (mode: AdminThemeMode) => void, () => void] {
  const [theme, setThemeState] = useState<AdminThemeMode>(() => {
    if (typeof window === "undefined") return "light";
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
    if (document.documentElement.classList.contains("dark")) return "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  const setTheme = useCallback((next: AdminThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: AdminThemeMode = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  }, []);

  return [theme, setTheme, toggleTheme];
}

function useIsDesktopWorkspace() {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const update = () => setIsDesktop(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

function readInitialTab(): AdminTabId {
  if (typeof window === "undefined") return "overview";
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get("tab");
  if (isAdminTabId(tabParam)) return tabParam;
  const fromHash = resolveLegacyHashToTab(window.location.hash);
  return fromHash ?? "overview";
}

/* -------------------------------------------------------------------- auth */

type AdminAuthState = {
  ready: boolean;
  email: string | null;
  isAdmin: boolean;
};

function useAdminAuth() {
  const [state, setState] = useState<AdminAuthState>({
    ready: false,
    email: null,
    isAdmin: false,
  });

  useEffect(() => {
    let alive = true;

    const checkAdmin = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        if (alive) {
          setState({ ready: true, email: null, isAdmin: false });
        }
        return;
      }

      const { data: role, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (!alive) return;

      setState({
        ready: true,
        email: session.user.email ?? null,
        isAdmin: !error && role?.role === "admin",
      });
    };

    void checkAdmin();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void checkAdmin();
    });

    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  return state;
}

/* --------------------------------------------------------------- page root */

function AdminPage() {
  const { ready, email, isAdmin } = useAdminAuth();
  const [theme, setTheme, toggleTheme] = useAdminTheme();

  return (
    <div className="mm-admin mm-admin-canvas" data-admin-theme={theme}>
      {!ready ? (
        <div className="grid min-h-[100dvh] place-items-center px-6">
          <div className="adm-glass flex flex-col items-center gap-3 rounded-3xl px-8 py-7">
            <Loader2 className="size-6 animate-spin" style={{ color: "var(--adm-accent)" }} />
            <p className="text-xs font-semibold" style={{ color: "var(--adm-text-secondary)" }}>
              Verifying administrator session…
            </p>
          </div>
        </div>
      ) : !email ? (
        <AdminLogin theme={theme} onToggleTheme={toggleTheme} />
      ) : !isAdmin ? (
        <Unauthorized email={email} theme={theme} onToggleTheme={toggleTheme} />
      ) : (
        <AdminConsole
          email={email}
          theme={theme}
          onThemeChange={setTheme}
          onToggleTheme={toggleTheme}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- login */

function AdminLogin({
  theme,
  onToggleTheme,
}: {
  theme: AdminThemeMode;
  onToggleTheme: () => void;
}) {
  const [emailValue, setEmailValue] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: emailValue.trim(),
      password,
    });

    if (signInError) {
      setBusy(false);
      setError("Those credentials were not accepted.");
      return;
    }

    setBusy(false);
  };

  return (
    <div className="relative grid min-h-[100dvh] place-items-center px-5 py-12">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        className="adm-btn fixed top-5 right-5 grid size-10 place-items-center rounded-2xl"
      >
        {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>

      <form onSubmit={submit} className="adm-glass-strong w-full max-w-md rounded-3xl p-7 sm:p-8">
        <div className="flex items-center gap-3">
          <span
            className="grid size-11 place-items-center rounded-2xl"
            style={{
              background: "var(--adm-accent-soft)",
              border: "1px solid var(--adm-accent-border)",
            }}
          >
            <LogoMark className="size-6" />
          </span>
          <div>
            <p className="text-base font-bold tracking-tight" style={{ color: "var(--adm-text)" }}>
              Market<span style={{ color: "var(--adm-accent)" }}>Mitra</span>
            </p>
            <p className="text-[11px] font-semibold" style={{ color: "var(--adm-text-muted)" }}>
              Admin Console
            </p>
          </div>
        </div>

        <div className="mt-7">
          <h1 className="text-xl font-bold tracking-tight" style={{ color: "var(--adm-text)" }}>
            Sign in to continue
          </h1>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--adm-text-muted)" }}>
            Authorised administrators only. All administrative changes are logged in the audit
            trail.
          </p>
        </div>

        <div className="mt-6 space-y-4">
          <label className="block">
            <span
              className="block text-[11px] font-semibold"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              Administrator Email
            </span>
            <input
              type="email"
              required
              autoComplete="username"
              value={emailValue}
              onChange={(e) => setEmailValue(e.target.value)}
              placeholder="admin@marketmitra.in"
              className="adm-input mt-1.5 h-11 w-full rounded-xl px-3.5 text-sm"
            />
          </label>

          <label className="block">
            <span
              className="block text-[11px] font-semibold"
              style={{ color: "var(--adm-text-secondary)" }}
            >
              Password
            </span>
            <div className="relative mt-1.5">
              <input
                type={show ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="adm-input h-11 w-full rounded-xl pr-11 pl-3.5 text-sm"
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-3 -translate-y-1/2 p-1"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold"
            style={{
              background: "var(--adm-danger-soft)",
              border: "1px solid var(--adm-danger-border)",
              color: "var(--adm-danger)",
            }}
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="adm-btn-primary mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <LockKeyhole className="size-4" />}
          <span>{busy ? "Signing in…" : "Sign in"}</span>
        </button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------ unauthorized */

function Unauthorized({
  email,
  theme,
  onToggleTheme,
}: {
  email: string;
  theme: AdminThemeMode;
  onToggleTheme: () => void;
}) {
  return (
    <div className="relative grid min-h-[100dvh] place-items-center px-5">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        className="adm-btn fixed top-5 right-5 grid size-10 place-items-center rounded-2xl"
      >
        {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>

      <div className="adm-glass-strong w-full max-w-md rounded-3xl p-8 text-center">
        <div
          className="mx-auto grid size-14 place-items-center rounded-2xl"
          style={{
            background: "var(--adm-warn-soft)",
            border: "1px solid var(--adm-warn-border)",
            color: "var(--adm-warn)",
          }}
        >
          <ShieldCheck className="size-7" />
        </div>
        <h1 className="mt-5 text-xl font-bold tracking-tight" style={{ color: "var(--adm-text)" }}>
          Access Restricted
        </h1>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--adm-text-secondary)" }}>
          The account <strong style={{ color: "var(--adm-text)" }}>{email}</strong> does not hold
          administrator privileges in{" "}
          <code className="font-mono" style={{ color: "var(--adm-accent)" }}>
            user_roles
          </code>
          .
        </p>
        <button
          type="button"
          onClick={() => void supabase.auth.signOut()}
          className="adm-btn mt-6 flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold"
        >
          <LogOut className="size-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- console */

function AdminConsole({
  email,
  theme,
  onThemeChange,
  onToggleTheme,
}: {
  email: string;
  theme: AdminThemeMode;
  onThemeChange: (next: AdminThemeMode) => void;
  onToggleTheme: () => void;
}) {
  const isDesktop = useIsDesktopWorkspace();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<AdminTabId>(readInitialTab);
  const [railCollapsed, setRailCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  });
  const [globalSearch, setGlobalSearch] = useState("");
  const [userSearchSeed, setUserSearchSeed] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Navigate reliably across all 7 views + sync URL query param + scroll top
  const selectTab = useCallback((nextTab: AdminTabId) => {
    setActiveTab(nextTab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", nextTab);
      url.hash = "";
      window.history.pushState({ tab: nextTab }, "", `${url.pathname}${url.search}`);
    } catch {
      // Ignore history API restrictions.
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  // Keep browser Back/Forward and legacy hash links synced
  useEffect(() => {
    const syncFromLocation = () => {
      setActiveTab(readInitialTab());
    };
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("hashchange", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("hashchange", syncFromLocation);
    };
  }, []);

  // Update document title for active view
  useEffect(() => {
    const item = getAdminNavItem(activeTab);
    document.title = `${item.label} — Admin Console · MarketMitra`;
  }, [activeTab]);

  // Desktop Cmd/Ctrl+K focuses command bar search
  useEffect(() => {
    if (!isDesktop) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDesktop]);

  const toggleRail = () => {
    setRailCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  };

  /* -------------------- Shared Core Queries (Real Backend APIs) -------------------- */

  const overviewFn = useServerFn(getAdminOverview);
  const healthFn = useServerFn(getAdminHealth);
  const diagnosticsFn = useServerFn(getProviderDiagnostics);
  const trendFn = useServerFn(getAdminRegistrationTrend);
  const operationsFn = useServerFn(getAdminOperations);
  const schemesFn = useServerFn(getAdminSchemes);
  const errorsFn = useServerFn(getAdminErrors);
  const feedbackFn = useServerFn(getAdminFeedback);

  const overview = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => overviewFn(),
    retry: false,
    refetchInterval: 60_000,
  });

  const health = useQuery({
    queryKey: ["admin", "health"],
    queryFn: () => healthFn(),
    retry: false,
    refetchInterval: 120_000,
  });

  const diagnostics = useQuery({
    queryKey: ["admin", "provider-diagnostics"],
    queryFn: () => diagnosticsFn(),
    retry: false,
    refetchInterval: 120_000,
  });

  const registrationTrend = useQuery({
    queryKey: ["admin", "registration-trend", 30],
    queryFn: () => trendFn({ data: { days: 30 } }),
    retry: false,
    refetchInterval: 300_000,
    enabled: activeTab === "overview",
  });

  const operations = useQuery({
    queryKey: ["admin", "operations"],
    queryFn: () => operationsFn(),
    retry: false,
    enabled: activeTab === "diagnostics",
  });

  const schemeCatalogue = useQuery({
    queryKey: ["admin", "schemes"],
    queryFn: () => schemesFn(),
    retry: false,
    enabled: activeTab === "diagnostics",
  });

  const unresolvedErrorsSummary = useQuery({
    queryKey: [
      "admin",
      "errors",
      { service: "all", severity: "all", status: "unresolved", since: null },
    ],
    queryFn: () =>
      errorsFn({
        data: { service: "all", severity: "all", status: "unresolved", since: null },
      }),
    retry: false,
    refetchInterval: 90_000,
  });

  const openFeedbackSummary = useQuery({
    queryKey: ["admin", "feedback", "needs-reply-count"],
    queryFn: () =>
      feedbackFn({
        data: { search: "", replyStatus: "needs_reply", page: 1, pageSize: 10 },
      }),
    retry: false,
    refetchInterval: 120_000,
  });

  const unresolvedErrorCount = unresolvedErrorsSummary.data
    ? unresolvedErrorsSummary.data.filter((item) => classifyAdminErrorRecord(item) === "error")
        .length
    : null;
  const openFeedbackCount = openFeedbackSummary.data ? openFeedbackSummary.data.total : null;

  const forbidden =
    overview.isError && /forbidden/i.test(String((overview.error as Error)?.message ?? ""));

  const handleRefreshAll = useCallback(async () => {
    setIsSyncing(true);
    try {
      await qc.invalidateQueries({ queryKey: ["admin"] });
      toast.success("Admin data refreshed.");
    } catch {
      toast.error("Could not refresh all datasets.");
    } finally {
      setIsSyncing(false);
    }
  }, [qc]);

  const handleClearCache = useCallback(async () => {
    setIsSyncing(true);
    try {
      qc.clear();
      await qc.invalidateQueries({ queryKey: ["admin"] });
      toast.success("Client cache cleared and active queries reloaded.");
    } finally {
      setIsSyncing(false);
    }
  }, [qc]);

  const submitDesktopSearch = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setUserSearchSeed(trimmed);
    selectTab("users");
    window.dispatchEvent(new CustomEvent("marketmitra-admin-user-search", { detail: trimmed }));
  };

  /* -------------------- Render Dedicated View for Active Tab -------------------- */

  const activeViewContent = forbidden ? (
    <AdminCard title="Not Authorised" icon={<ShieldCheck className="size-4" />}>
      <p className="text-xs leading-relaxed" style={{ color: "var(--adm-text-secondary)" }}>
        This account is signed in, but does not hold the administrator role in Supabase.
      </p>
    </AdminCard>
  ) : activeTab === "overview" ? (
    <AdminOverviewView
      overview={overview.data}
      overviewLoading={overview.isLoading}
      overviewError={overview.isError ? overview.error.message : null}
      health={health.data}
      healthLoading={health.isLoading}
      diagnostics={diagnostics.data}
      registrationTrend={registrationTrend.data?.trend}
      trendLoading={registrationTrend.isLoading}
      unresolvedErrorCount={unresolvedErrorCount}
      openFeedbackCount={openFeedbackCount}
      onNavigate={selectTab}
      mobile={!isDesktop}
    />
  ) : activeTab === "users" ? (
    <div className="adm-view-enter">
      <AdminUsers initialSearch={userSearchSeed} mobile={!isDesktop} />
    </div>
  ) : activeTab === "market" ? (
    <AdminMarketView
      health={health.data}
      healthLoading={health.isLoading}
      diagnostics={diagnostics.data}
      diagnosticsLoading={diagnostics.isLoading}
      onRefresh={() => {
        void health.refetch();
        void diagnostics.refetch();
      }}
      isRefreshing={health.isFetching || diagnostics.isFetching}
      mobile={!isDesktop}
    />
  ) : activeTab === "diagnostics" ? (
    <AdminDiagnosticsSchemesView
      operations={operations.data}
      operationsLoading={operations.isLoading}
      operationsError={operations.isError ? operations.error.message : null}
      schemesData={schemeCatalogue.data}
      schemesLoading={schemeCatalogue.isLoading}
    />
  ) : activeTab === "schemes" ? (
    <AdminSchemesQueueView />
  ) : activeTab === "push" ? (
    <AdminPushAlertsView />
  ) : activeTab === "feedback" ? (
    <AdminFeedbackView mobile={!isDesktop} />
  ) : activeTab === "errors" ? (
    <AdminErrorsLogsView {...(unresolvedErrorCount !== null ? { unresolvedErrorCount } : {})} />
  ) : (
    <AdminSettingsView
      email={email}
      theme={theme}
      onThemeChange={onThemeChange}
      onClearCache={() => void handleClearCache()}
    />
  );

  /* -------------------- MOBILE: Field & Quick-Action Console -------------------- */

  if (!isDesktop) {
    return (
      <AdminMobileConsole
        email={email}
        activeTab={activeTab}
        onSelectTab={selectTab}
        theme={theme}
        onToggleTheme={onToggleTheme}
        overview={overview.data}
        health={health.data}
        diagnostics={diagnostics.data}
        unresolvedErrorCount={unresolvedErrorCount}
        onRefreshAll={handleRefreshAll}
        onClearCache={handleClearCache}
        isSyncing={isSyncing}
      >
        {activeViewContent}
      </AdminMobileConsole>
    );
  }

  /* -------------------- DESKTOP: Command Workspace -------------------- */

  const operator = formatOperatorLabel(email);
  const currentNav = getAdminNavItem(activeTab);
  const navGroups: Array<"Overview" | "Operations" | "Platform" | "System"> = [
    "Overview",
    "Operations",
    "Platform",
    "System",
  ];
  const allHealthy =
    (health.data?.services.length ?? 0) > 0 && health.data!.services.every((service) => service.ok);

  return (
    <div className="flex min-h-[100dvh]">
      {/* Structured Left Rail */}
      <aside
        aria-label="Admin navigation"
        className={`adm-rail fixed inset-y-0 left-0 z-40 flex flex-col transition-[width] duration-200 ${
          railCollapsed ? "w-[74px]" : "w-[252px]"
        }`}
      >
        {/* Brand Header */}
        <div
          className="flex h-14 shrink-0 items-center gap-3 px-4"
          style={{ borderBottom: "0.5px solid var(--adm-border)" }}
        >
          <span
            className="grid size-9 shrink-0 place-items-center rounded-xl"
            style={{
              background: "var(--adm-accent-soft)",
              border: "1px solid var(--adm-accent-border)",
            }}
          >
            <LogoMark className="size-5" />
          </span>
          {!railCollapsed && (
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-sm font-bold tracking-tight"
                style={{ color: "var(--adm-text)" }}
              >
                Market<span style={{ color: "var(--adm-accent)" }}>Mitra</span>
              </p>
              <p
                className="truncate text-[10px] font-semibold"
                style={{ color: "var(--adm-text-muted)" }}
              >
                Admin Workspace
              </p>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3.5">
          {navGroups.map((group) => {
            const items = ADMIN_NAV_ITEMS.filter((item) => item.group === group);
            return (
              <div key={group}>
                {!railCollapsed && (
                  <p
                    className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.08em]"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    {group}
                  </p>
                )}
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const active = item.id === activeTab;
                    const badge =
                      item.id === "errors" &&
                      unresolvedErrorCount !== null &&
                      unresolvedErrorCount > 0
                        ? unresolvedErrorCount
                        : item.id === "feedback" &&
                            openFeedbackCount !== null &&
                            openFeedbackCount > 0
                          ? openFeedbackCount
                          : undefined;
                    const badgeTone = item.id === "errors" ? "danger" : "warn";

                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        title={railCollapsed ? item.label : undefined}
                        onClick={() => selectTab(item.id)}
                        className={`adm-nav-item flex h-9 w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px] font-semibold ${
                          railCollapsed ? "justify-center" : ""
                        }`}
                        style={
                          active
                            ? {
                                background: "var(--adm-accent-soft)",
                                border: "0.5px solid var(--adm-accent-border)",
                                color: "var(--adm-accent)",
                              }
                            : {
                                border: "0.5px solid transparent",
                                color: "var(--adm-text-secondary)",
                              }
                        }
                      >
                        <RailIcon id={item.id} />
                        {!railCollapsed && (
                          <>
                            <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                              {item.label}
                            </span>
                            {badge !== undefined && (
                              <span
                                className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums"
                                style={
                                  badgeTone === "danger"
                                    ? {
                                        background: "var(--adm-danger-soft)",
                                        color: "var(--adm-danger)",
                                      }
                                    : {
                                        background: "var(--adm-warn-soft)",
                                        color: "var(--adm-warn)",
                                      }
                                }
                              >
                                {badge}
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Operator Identity & Rail Collapse */}
        <div className="shrink-0 p-3" style={{ borderTop: "0.5px solid var(--adm-border)" }}>
          {!railCollapsed ? (
            <div
              className="flex items-center gap-2.5 rounded-2xl p-2.5"
              style={{
                background: "var(--adm-surface-subtle)",
                border: "0.5px solid var(--adm-border)",
              }}
            >
              <span
                className="grid size-8 shrink-0 place-items-center rounded-xl text-xs font-bold"
                style={{
                  background: "var(--adm-accent-soft)",
                  color: "var(--adm-accent)",
                }}
              >
                {operator.initials}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p
                    className="truncate text-xs font-semibold leading-tight"
                    style={{ color: "var(--adm-text)" }}
                  >
                    {operator.name}
                  </p>
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
                    style={{
                      background: "var(--adm-accent-soft)",
                      color: "var(--adm-accent)",
                    }}
                  >
                    Admin
                  </span>
                </div>
                <p
                  className="mt-0.5 truncate text-[10px] leading-tight"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  {email}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleRail}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="adm-btn grid size-7 shrink-0 place-items-center rounded-lg"
              >
                <ChevronLeft className="size-3.5" strokeWidth={1.85} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={toggleRail}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="adm-btn mx-auto grid size-9 place-items-center rounded-xl"
            >
              <ChevronRight className="size-4" strokeWidth={1.85} />
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={`flex min-w-0 flex-1 flex-col overflow-x-clip transition-[margin] duration-200 ${
          railCollapsed ? "ml-[74px]" : "ml-[252px]"
        }`}
      >
        {/* Pinned Top Command Bar (56px, subtle blur + 0.5px hairline) */}
        <header className="adm-topbar sticky top-0 z-30 flex h-14 items-center gap-4 px-6 xl:px-8">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              <h1
                className="truncate text-[15px] font-bold leading-tight tracking-tight"
                style={{ color: "var(--adm-text)" }}
              >
                {currentNav.label}
              </h1>
            </div>
            <p
              className="truncate text-[11px] leading-tight"
              style={{ color: "var(--adm-text-muted)" }}
            >
              {currentNav.description}
            </p>
          </div>

          {/* Command Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitDesktopSearch(globalSearch);
            }}
            className="hidden w-full max-w-xs xl:block"
          >
            <label className="relative block">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2"
                strokeWidth={1.85}
                style={{ color: "var(--adm-text-muted)" }}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search users…"
                className="adm-input h-8.5 w-full rounded-full pr-11 pl-8 text-xs"
              />
              <kbd
                className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded px-1.5 py-0.5 font-mono text-[10px]"
                style={{
                  background: "var(--adm-surface-subtle)",
                  border: "0.5px solid var(--adm-border)",
                  color: "var(--adm-text-muted)",
                }}
              >
                ⌘K
              </kbd>
            </label>
          </form>

          {/* Right Action Cluster (uniform 8px gap, never shifts across routes) */}
          <div className="flex shrink-0 items-center gap-2">
            {health.data && (
              <StatusPill
                label={allHealthy ? "LIVE" : "CHECK"}
                tone={allHealthy ? "success" : "warning"}
                dot
              />
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Switch to Light Glass" : "Switch to Dark Glass"}
              className="adm-btn inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
            >
              {theme === "dark" ? (
                <Sun className="size-3.5" strokeWidth={1.85} />
              ) : (
                <Moon className="size-3.5" strokeWidth={1.85} />
              )}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              disabled={isSyncing}
              className="adm-btn inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-semibold disabled:opacity-50"
            >
              <RotateCw
                className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`}
                strokeWidth={1.85}
              />
              <span>{isSyncing ? "Refreshing…" : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="adm-btn-danger inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
            >
              <LogOut className="size-3.5" strokeWidth={1.85} />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        {/* Active View Workspace */}
        <main className="mx-auto w-full max-w-[1380px] flex-1 px-6 py-5 xl:px-8">
          {activeViewContent}
        </main>
      </div>
    </div>
  );
}

function RailIcon({ id }: { id: AdminTabId }) {
  switch (id) {
    case "overview":
      return <Gauge className="size-4 shrink-0" strokeWidth={1.85} />;
    case "users":
      return <Users className="size-4 shrink-0" strokeWidth={1.85} />;
    case "market":
      return <BarChart3 className="size-4 shrink-0" strokeWidth={1.85} />;
    case "diagnostics":
      return <FileSearch className="size-4 shrink-0" strokeWidth={1.85} />;
    case "schemes":
      return <RefreshCcw className="size-4 shrink-0" strokeWidth={1.85} />;
    case "push":
      return <BellDot className="size-4 shrink-0" strokeWidth={1.85} />;
    case "feedback":
      return <MessageSquareWarning className="size-4 shrink-0" strokeWidth={1.85} />;
    case "errors":
      return <AlertTriangle className="size-4 shrink-0" strokeWidth={1.85} />;
    case "settings":
      return <Settings className="size-4 shrink-0" strokeWidth={1.85} />;
  }
}
