import { createFileRoute, Link } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  CloudRain,
  Globe,
  Loader2,
  LogOut,
  Moon,
  Palette,
  RotateCcw,
  Shield,
  Sun,
  TrendingUp,
  Volume2,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import { buildPageHead } from "@/lib/seo";
import { AndroidAppDownload } from "@/components/android-app-download";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useServerFn } from "@tanstack/react-start";

import { useAuth } from "@/lib/auth";
import { useSession } from "@/lib/session";
import { useLocationContext } from "@/lib/location";
import { useSettings } from "@/lib/settings";
import { supabase } from "@/integrations/supabase/client";
import { useMitraSpeech } from "@/lib/mitra-speech";
import { useTheme } from "@/lib/theme";
import { langNames, useLang } from "@/lib/i18n";
import type { Lang } from "@/lib/crops";
import { toast } from "sonner";
import {
  canUseApkNotifications,
  fetchNotificationPreferences,
  isNativeAndroidApp,
  getNativeNotificationPermissionStatus,
  openNativeNotificationSettings,
  registerNativeFcmToken,
  requestNativeNotificationPermission,
  syncNativeFcmToken,
  syncNotificationPreference,
} from "@/lib/native-notifications";
import { saveNotificationIntelligencePreferences } from "@/lib/notification-intelligence.functions";
import {
  DEFAULT_ESSENTIAL_ALERTS,
  type EssentialAlertPreferences,
  readDeviceAlertPreferences,
  writeDeviceAlertPreferences,
} from "@/lib/web-push";
import { sendUserPriceAlertTest } from "@/lib/notification.functions";
import {
  forceRegisterCapacitorPushNow,
  getCapacitorPushDiagnostics,
  type CapacitorPushDiagnostics,
} from "@/lib/capacitor-bridge";

const LANGUAGE_ORDER: readonly Lang[] = ["mr", "hi", "en"] as const;

function maskFcmToken(token: string | null): string {
  if (!token || token.length < 16) return "MISSING";
  return `${token.slice(0, 8)}…${token.slice(-6)}`;
}

function CapacitorPushDiagnosticsCard({
  email,
  userId,
}: {
  email: string | null | undefined;
  userId: string | null | undefined;
}) {
  const [diag, setDiag] = useState<CapacitorPushDiagnostics>(() =>
    getCapacitorPushDiagnostics(),
  );
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    setDiag(getCapacitorPushDiagnostics());
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<CapacitorPushDiagnostics>).detail;
      if (detail) setDiag(detail);
    };
    window.addEventListener("marketmitra:push-diagnostics", onUpdate);
    return () => {
      window.removeEventListener("marketmitra:push-diagnostics", onUpdate);
    };
  }, []);

  const handleRegisterNow = async () => {
    setRegistering(true);
    try {
      const latest = await forceRegisterCapacitorPushNow();
      setDiag(latest);
      if (latest.dbStatus === "registered") {
        toast.success("Android device registered for push notifications.");
      } else {
        toast.error(latest.registrationError || latest.dbError || "Registration did not complete.");
      }
    } finally {
      setRegistering(false);
    }
  };

  const tokenMasked = maskFcmToken(diag.token);
  const activeError = diag.registrationError || diag.dbError;
  const isRegistered = diag.dbStatus === "registered" && Boolean(diag.token);

  return (
    <div className="mt-3 rounded-2xl border border-border/70 bg-muted/35 p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-sans text-xs font-semibold text-foreground">
          Push Diagnostics
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-sans text-[11px] font-semibold ${
            isRegistered
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : diag.dbStatus === "failed"
                ? "bg-destructive/15 text-destructive"
                : "bg-muted text-muted-foreground"
          }`}
        >
          {isRegistered
            ? `Registered${diag.dbPath ? ` (${diag.dbPath})` : ""}`
            : diag.dbStatus === "registering"
              ? "Registering…"
              : diag.dbStatus === "failed"
                ? "Failed"
                : "Pending"}
        </span>
      </div>

      <dl className="mt-2.5 space-y-1.5 font-sans text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Account</dt>
          <dd className="truncate font-medium text-foreground">
            {email || "Signed out"}
            {userId ? ` · ${userId.slice(0, 8)}` : ""}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Permission</dt>
          <dd className="font-medium text-foreground">{diag.permission}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">FCM Token</dt>
          <dd
            className={`font-mono text-[11px] ${
              tokenMasked === "MISSING"
                ? "font-semibold text-destructive"
                : "text-foreground"
            }`}
          >
            {tokenMasked}
          </dd>
        </div>
        {diag.deviceId && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">Device Row</dt>
            <dd className="font-mono text-[11px] text-foreground">
              {diag.deviceId.slice(0, 12)}…
            </dd>
          </div>
        )}
      </dl>

      {activeError && (
        <div className="mt-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-2.5 py-2 font-mono text-[11px] leading-snug break-all text-destructive">
          {activeError}
        </div>
      )}

      <button
        type="button"
        disabled={registering}
        onClick={() => void handleRegisterNow()}
        className="press mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 font-sans text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        {registering ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <BellRing className="size-3.5" />
        )}
        {registering ? "Registering Device…" : "Register Device Now"}
      </button>
    </div>
  );
}

const SPEED_OPTIONS = [
  { value: 0.85, label: { en: "Slow", mr: "हळू", hi: "धीमा" } },
  { value: 1, label: { en: "Normal", mr: "सामान्य", hi: "सामान्य" } },
  { value: 1.2, label: { en: "Fast", mr: "जलद", hi: "तेज़" } },
] as const;

const previewLine: Record<Lang, string> = {
  en: "Namaste, I am Mitra AI. I can read your answers aloud like this.",
  mr: "नमस्कार, मी Mitra AI बोलतोय. मी तुमची उत्तरे अशी बोलून दाखवू शकतो.",
  hi: "नमस्ते, मैं Mitra AI बोल रहा हूँ। मैं आपके जवाब ऐसे ही बोलकर सुना सकता हूँ।",
};

const uiCopy = {
  displayTheme: {
    en: "Display & Theme",
    mr: "डिस्प्ले आणि थीम",
    hi: "डिस्प्ले और थीम",
  },
  lightTheme: {
    en: "Light",
    mr: "लाइट",
    hi: "लाइट",
  },
  darkTheme: {
    en: "Dark",
    mr: "डार्क",
    hi: "डार्क",
  },
  moreDisplayOptions: {
    en: "More display options",
    mr: "अधिक डिस्प्ले पर्याय",
    hi: "अधिक डिस्प्ले विकल्प",
  },
  testVoice: {
    en: "Test voice",
    mr: "आवाज तपासा",
    hi: "आवाज़ सुनें",
  },
  preparingVoice: {
    en: "Preparing…",
    mr: "तयार होत आहे…",
    hi: "तैयार हो रहा है…",
  },
  speakingVoice: {
    en: "Speaking…",
    mr: "बोलत आहे…",
    hi: "बोल रहा हूँ…",
  },
  accountSignOut: {
    en: "Account & Sign Out",
    mr: "खाते आणि साइन आउट",
    hi: "खाता और साइन आउट",
  },
} as const;

const DAILY_SUMMARY_TIME = "07:00";

function Section({
  icon: Icon,
  title,
  badge,
  children,
}: {
  icon: typeof Bell;
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_28px_rgba(0,0,0,0.3)] sm:p-5 md:bg-white/85 md:backdrop-blur-xl dark:md:bg-card/85">
      <div className="mb-3.5 flex items-center justify-between gap-2.5 border-b border-border/50 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-4" />
          </span>
          <h2 className="truncate font-display text-[15px] font-bold tracking-tight text-foreground sm:text-base">
            {title}
          </h2>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0 ${
        disabled ? "opacity-55" : ""
      }`}
    >
      <div className="min-w-0 space-y-0.5">
        <Label className="block font-sans text-sm font-semibold leading-snug text-foreground">
          {label}
        </Label>
        {hint && (
          <p className="font-sans text-xs leading-snug text-muted-foreground">
            {hint}
          </p>
        )}
      </div>

      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="shrink-0"
      />
    </div>
  );
}

function AlertToggleRow({
  icon: Icon,
  iconClassName,
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  icon: typeof Bell;
  iconClassName: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
        disabled ? "opacity-55" : ""
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl border ${iconClassName}`}
        >
          <Icon className="size-4" />
        </span>

        <div className="min-w-0 space-y-0.5">
          <Label className="block font-sans text-sm font-semibold leading-snug text-foreground">
            {label}
          </Label>
          <p className="font-sans text-xs leading-snug text-muted-foreground">
            {hint}
          </p>
        </div>
      </div>

      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="shrink-0"
      />
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/settings")({
  head: () =>
    buildPageHead({
      title: "Settings | MarketMitra",
      description: "Manage language, alerts, voice, display theme, and account settings.",
      path: "/settings",
      robots: "noindex, nofollow",
    }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user, session, signOut } = useAuth();
  const { t, lang, setLang } = useLang();
  const { theme, setTheme } = useTheme();

  const { settings, setNotifications, setAppearance, setVoice, reset } = useSettings();
  const { profile, updateProfile } = useSession();
  const { location } = useLocationContext();

  const preview = useMitraSpeech(
    {
      voiceId: settings.voice.voiceId,
      speed: settings.voice.speed,
      volume: settings.voice.volume,
      expressive: settings.voice.emotional,
    },
    lang,
  );

  const isAuthenticated = Boolean(session && user);
  const isAndroidApk = isNativeAndroidApp();
  const canEnableNotifications = canUseApkNotifications(isAuthenticated);
  const isDarkTheme = theme === "midnight";

  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported" | "global-disabled"
  >(() => (isAndroidApk ? getNativeNotificationPermissionStatus() : "unsupported"));
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [alerts, setAlerts] = useState<EssentialAlertPreferences>(DEFAULT_ESSENTIAL_ALERTS);
  const [showMoreDisplay, setShowMoreDisplay] = useState(false);
  const saved = useMemo(() => profile.saved_crops ?? [], [profile.saved_crops]);

  useEffect(() => {
    setAlerts(readDeviceAlertPreferences());
  }, []);

  // Strictly restrict notification permission checks and FCM device sync
  // to signed-in users running inside the installed MarketMitra Android APK.
  useEffect(() => {
    if (!canEnableNotifications) {
      setPermission("unsupported");
      return;
    }

    const synchronizeNative = async (explicitToken?: string) => {
      const token =
        explicitToken?.trim() || window.MarketMitraAndroidNotifications?.getFcmToken()?.trim();
      if (!token) {
        await syncNativeFcmToken();
        return;
      }
      await registerNativeFcmToken(token);
    };

    void synchronizeNative();
    const tokenListener = (event: Event) => {
      const token = (event as CustomEvent<{ token?: string }>).detail?.token;
      if (token) void synchronizeNative(token);
    };
    const permissionListener = (event: Event) => {
      const state = (event as CustomEvent<{ state?: string }>).detail?.state;
      if (
        state === "granted" ||
        state === "default" ||
        state === "denied" ||
        state === "global-disabled"
      ) {
        setPermission(state);
        if (state === "granted") {
          void synchronizeNative();
          const { saved: currentSaved, syncAlertsToBackend: syncFn } = latestSyncRef.current;
          void syncFn(readDeviceAlertPreferences(), currentSaved);
        }
      }
    };
    const refreshPermission = () => {
      setPermission(getNativeNotificationPermissionStatus());
      if (document.visibilityState === "visible") void syncNativeFcmToken();
    };

    window.addEventListener("marketmitra:fcm-token", tokenListener);
    window.addEventListener("marketmitra:notification-permission", permissionListener);
    refreshPermission();
    document.addEventListener("visibilitychange", refreshPermission);
    window.addEventListener("focus", refreshPermission);
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void synchronizeNative();
      }
    });

    return () => {
      window.removeEventListener("marketmitra:fcm-token", tokenListener);
      window.removeEventListener("marketmitra:notification-permission", permissionListener);
      document.removeEventListener("visibilitychange", refreshPermission);
      window.removeEventListener("focus", refreshPermission);
      authListener.subscription.unsubscribe();
    };
  }, [canEnableNotifications]);

  const sendPriceAlert = useServerFn(sendUserPriceAlertTest);
  const saveIntelligencePrefs = useServerFn(saveNotificationIntelligencePreferences);
  const [testPushLoading, setTestPushLoading] = useState(false);
  const [showDebugTools, setShowDebugTools] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setShowDebugTools(params.get("debug") === "1");
  }, []);

  // Restrict Push Diagnostics strictly to admin accounts so farmers never see raw FCM tokens/UUIDs
  useEffect(() => {
    const email = user?.email?.trim().toLowerCase() ?? "";
    if (email === "omlabhade7171@gmail.com") {
      setIsAdminUser(true);
      return;
    }
    if (!user?.id) {
      setIsAdminUser(false);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "admin")
          .maybeSingle();
        if (alive) {
          setIsAdminUser(!error && data?.role === "admin");
        }
      } catch {
        if (alive) setIsAdminUser(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user?.email, user?.id]);

  const syncAlertsToBackend = useCallback(
    async (next: EssentialAlertPreferences, cropIds: string[]) => {
      if (!canEnableNotifications) return;

      const anyEnabled = next.morningUpdate || next.rateChange || next.weatherAlert;
      const preferredState = location?.state ?? profile.state ?? null;
      const preferredDistrict = location?.district ?? profile.district ?? null;

      try {
        await saveIntelligencePrefs({
          data: {
            enabled: anyEnabled,
            marketUpdates: next.rateChange || next.morningUpdate,
            weatherAlerts: next.weatherAlert,
            dailySummary: next.morningUpdate,
            cropAlerts: next.rateChange,
            summaryTime: DAILY_SUMMARY_TIME,
            priceThreshold: 10,
            selectedCrops: cropIds,
            preferredState,
            preferredDistrict,
            preferredMarket: null,
            quietHours: true,
            quietFrom: "22:00",
            quietTo: "06:00",
          },
        });
      } catch {
        await syncNotificationPreference({
          enabled: anyEnabled,
          market_updates: next.rateChange || next.morningUpdate,
          weather_alerts: next.weatherAlert,
          weather_intelligence_enabled: next.weatherAlert,
          daily_summary_enabled: next.morningUpdate,
          crop_alerts_enabled: next.rateChange,
          government_schemes: false,
          app_updates: next.morningUpdate,
          summary_time: DAILY_SUMMARY_TIME,
          price_threshold_percent: 10,
          selected_crops: cropIds,
          preferred_state: preferredState,
          preferred_district: preferredDistrict,
          preferred_market: null,
          quiet_hours_enabled: true,
          quiet_from: "22:00",
          quiet_to: "06:00",
        });
      }
    },
    [
      canEnableNotifications,
      location?.district,
      location?.state,
      profile.district,
      profile.state,
      saveIntelligencePrefs,
    ],
  );

  const latestSyncRef = useRef({ saved, syncAlertsToBackend });
  latestSyncRef.current = { saved, syncAlertsToBackend };

  useEffect(() => {
    if (!canEnableNotifications) return;
    let cancelled = false;

    const reconcilePreferences = async () => {
      const stored = await fetchNotificationPreferences();
      if (cancelled) return;

      if (stored.status === "loaded" && stored.row) {
        const synced: EssentialAlertPreferences = {
          morningUpdate: Boolean(stored.row.enabled && stored.row.daily_summary_enabled),
          rateChange: Boolean(stored.row.enabled && stored.row.crop_alerts_enabled),
          weatherAlert: Boolean(stored.row.enabled && stored.row.weather_alerts),
        };
        setAlerts(synced);
        writeDeviceAlertPreferences(synced);
        return;
      }

      if (stored.status === "missing" && getNativeNotificationPermissionStatus() === "granted") {
        const { saved: currentSaved, syncAlertsToBackend: syncFn } = latestSyncRef.current;
        void syncFn(readDeviceAlertPreferences(), currentSaved);
      }
    };

    void reconcilePreferences();
    return () => {
      cancelled = true;
    };
  }, [canEnableNotifications]);

  const persistAlerts = useCallback(
    (next: EssentialAlertPreferences, cropIds = saved) => {
      setAlerts(next);
      writeDeviceAlertPreferences(next);
      setNotifications({
        market: next.rateChange || next.morningUpdate,
        priceMovement: next.rateChange,
        weather: next.weatherAlert,
        updates: next.morningUpdate,
      });
      void syncAlertsToBackend(next, cropIds);
    },
    [saved, setNotifications, syncAlertsToBackend],
  );

  const requestNotificationPermission = async () => {
    if (enablingAlerts) return;
    if (!canEnableNotifications) {
      toast.info(!isAndroidApk ? t("alertsApkOnlyHint") : t("alertsSignInRequiredHint"));
      return;
    }

    setEnablingAlerts(true);
    try {
      if (permission === "denied" || permission === "global-disabled") {
        openNativeNotificationSettings();
        toast.info("Opened Android notification settings.");
      } else {
        requestNativeNotificationPermission();
      }
      window.setTimeout(() => {
        const nextStatus = getNativeNotificationPermissionStatus();
        setPermission(nextStatus);
        if (nextStatus === "granted") {
          void syncNativeFcmToken();
          void syncAlertsToBackend(alerts, saved);
        }
      }, 800);
    } finally {
      setEnablingAlerts(false);
    }
  };

  const toggleEssentialAlert = async (
    key: keyof EssentialAlertPreferences,
    value: boolean,
  ) => {
    if (!canEnableNotifications) {
      toast.info(!isAndroidApk ? t("alertsApkOnlyHint") : t("alertsSignInRequiredHint"));
      return;
    }

    const next: EssentialAlertPreferences = { ...alerts, [key]: value };
    persistAlerts(next);

    if (!value) return;

    if (permission === "default") {
      await requestNotificationPermission();
    } else if (permission === "denied" || permission === "global-disabled") {
      toast.info("Alerts are off in phone settings. Tap Open Settings to allow notifications.");
    }
  };

  const handleTestAlert = async () => {
    if (!canEnableNotifications) {
      toast.info(!isAndroidApk ? t("alertsApkOnlyHint") : t("alertsSignInRequiredHint"));
      return;
    }
    if (permission !== "granted") {
      await requestNotificationPermission();
      return;
    }

    setTestPushLoading(true);
    try {
      const result = await sendPriceAlert({
        data: {
          crop: "Onion",
          mandi: location?.district ? `${location.district} APMC` : "Lasalgaon APMC",
          priceChangePercent: 14.5,
          currentPrice: 2450,
          previousPrice: 2140,
        },
      });
      if (result.status === "accepted" && result.accepted > 0) {
        toast.success("Sample alert sent to your MarketMitra app.");
      } else {
        toast.error("Could not send sample alert. Check app notifications.");
      }
    } catch {
      toast.error("Could not send sample alert.");
    } finally {
      setTestPushLoading(false);
    }
  };

  const changeLanguage = async (next: Lang) => {
    setLang(next);
    try {
      await updateProfile({ language: next });
      toast.success(langNames[next]);
    } catch {
      toast.error("Language preference could not be saved.");
    }
  };

  const handleReset = () => {
    if (!window.confirm("Reset app settings to defaults? Your profile data will be kept.")) {
      return;
    }
    reset();
    setTheme("emerald");
    persistAlerts(DEFAULT_ESSENTIAL_ALERTS);
    toast.success("Settings reset.");
  };

  const handleSignOut = async () => {
    await signOut();
    toast.success("Signed out successfully");
  };

  const alertsBlocked =
    canEnableNotifications && (permission === "denied" || permission === "global-disabled");

  const permissionBadgeLabel = !isAndroidApk
    ? t("notifStatusApkOnly")
    : !isAuthenticated
      ? t("notifStatusSignInRequired")
      : permission === "granted"
        ? t("notifStatusEnabled")
        : alertsBlocked
          ? t("notifStatusBlockedPhone")
          : t("notifStatusTapToEnable");

  const activeSpeedValue = useMemo(() => {
    let closest: number = SPEED_OPTIONS[1].value;
    let bestDiff = Infinity;
    for (const opt of SPEED_OPTIONS) {
      const diff = Math.abs(settings.voice.speed - opt.value);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = opt.value;
      }
    }
    return closest;
  }, [settings.voice.speed]);

  return (
    <Screen>
      <TopBar title={t("settings")} back="/profile" settings={false} />

      <div className="mx-auto w-full max-w-3xl space-y-4 px-0 pb-28 pt-3 md:space-y-5 md:pb-12 md:pt-5">
        {/* 1. LANGUAGE (मराठी / हिंदी / English) */}
        <Section icon={Globe} title={t("language")}>
          <div className="grid grid-cols-3 gap-2">
            {LANGUAGE_ORDER.map((l) => {
              const active = lang === l;
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => void changeLanguage(l)}
                  className={`press flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 font-sans text-sm font-semibold transition-all ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                      : "border-border/70 bg-background/80 text-foreground hover:border-primary/40 dark:bg-background/40"
                  }`}
                >
                  <span>{langNames[l]}</span>
                  {active && <Check className="size-3.5 shrink-0" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>
        </Section>

        {/* 2. ALERTS & NOTIFICATIONS */}
        <Section
          icon={Bell}
          title={t("alertsAndNotifications")}
          badge={
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 font-sans text-[11px] font-medium ${
                permission === "granted"
                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : alertsBlocked
                    ? "bg-destructive/10 text-destructive"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  permission === "granted"
                    ? "bg-emerald-500"
                    : alertsBlocked
                      ? "bg-destructive"
                      : "bg-amber-500"
                }`}
              />
              {permissionBadgeLabel}
            </span>
          }
        >
          <div className="space-y-3">
            {canEnableNotifications && (permission === "default" || alertsBlocked) && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/35 px-3.5 py-2.5">
                <p className="font-sans text-xs font-medium text-muted-foreground">
                  {alertsBlocked ? t("alertsBlockedPhoneHint") : t("alertsTapToEnableHint")}
                </p>
                <button
                  type="button"
                  disabled={enablingAlerts}
                  onClick={() => void requestNotificationPermission()}
                  className="press inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 font-sans text-xs font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {enablingAlerts ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <BellRing className="size-3.5" />
                  )}
                  {alertsBlocked ? t("openSettingsBtn") : t("enableAlertsBtn")}
                </button>
              </div>
            )}

            <div className="divide-y divide-border/50">
              <AlertToggleRow
                icon={Sun}
                iconClassName="border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                label={t("morningUpdateTitle")}
                hint={t("morningUpdateDesc")}
                checked={canEnableNotifications && alerts.morningUpdate}
                disabled={!canEnableNotifications}
                onChange={(v) => void toggleEssentialAlert("morningUpdate", v)}
              />

              <AlertToggleRow
                icon={TrendingUp}
                iconClassName="border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                label={t("rateChangeTitle")}
                hint={t("rateChangeDesc")}
                checked={canEnableNotifications && alerts.rateChange}
                disabled={!canEnableNotifications}
                onChange={(v) => void toggleEssentialAlert("rateChange", v)}
              />

              <AlertToggleRow
                icon={CloudRain}
                iconClassName="border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                label={t("importantWeatherTitle")}
                hint={t("importantWeatherDesc")}
                checked={canEnableNotifications && alerts.weatherAlert}
                disabled={!canEnableNotifications}
                onChange={(v) => void toggleEssentialAlert("weatherAlert", v)}
              />
            </div>

            {Capacitor.isNativePlatform() && (isAdminUser || showDebugTools) && (
              <CapacitorPushDiagnosticsCard email={user?.email} userId={user?.id} />
            )}

            {showDebugTools && (
              <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-3">
                <span className="font-sans text-xs font-medium text-muted-foreground">
                  Diagnostic test
                </span>
                <button
                  type="button"
                  disabled={testPushLoading}
                  onClick={() => void handleTestAlert()}
                  className="press inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-sans text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  {testPushLoading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <BellRing className="size-3.5" />
                  )}
                  {testPushLoading ? "Sending…" : "Send Test Alert"}
                </button>
              </div>
            )}
          </div>
        </Section>

        {/* 3. MITRA AI VOICE (Single Active Voice — Clean & Minimal) */}
        <Section icon={Volume2} title={t("mitraVoice")}>
          <div className="space-y-4">
            <ToggleRow
              label={t("speakAnswersAloud")}
              hint={t("speakAnswersAloudHint")}
              checked={settings.voice.autoPlay}
              onChange={(v) => setVoice({ autoPlay: v })}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3.5">
              <span className="font-sans text-sm font-semibold text-foreground">
                {t("speakingSpeed")}
              </span>

              <div className="grid grid-cols-3 gap-1.5">
                {SPEED_OPTIONS.map((opt) => {
                  const active = activeSpeedValue === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setVoice({ speed: opt.value })}
                      className={`press rounded-xl border px-3 py-1.5 font-sans text-xs font-medium transition-all ${
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                          : "border-border/70 bg-background/80 text-foreground hover:border-primary/40 dark:bg-background/40"
                      }`}
                    >
                      {opt.label[lang]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-3">
              <button
                type="button"
                onClick={() => preview.speak(previewLine[lang])}
                disabled={preview.loading || preview.speaking}
                className="press inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-background/80 px-3.5 py-2 font-sans text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60 dark:bg-background/40"
              >
                <Volume2 className="size-3.5 text-primary" />
                <span>
                  {preview.loading
                    ? uiCopy.preparingVoice[lang]
                    : preview.speaking
                      ? uiCopy.speakingVoice[lang]
                      : uiCopy.testVoice[lang]}
                </span>
              </button>

              {preview.error && (
                <p className="font-sans text-xs font-medium text-destructive">{preview.error}</p>
              )}
            </div>
          </div>
        </Section>

        {/* 4. DISPLAY & THEME (Light/Dark + Collapsible Accessibility Options) */}
        <Section icon={Palette} title={uiCopy.displayTheme[lang]}>
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme("emerald")}
                className={`press flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 font-sans text-sm font-semibold transition-all ${
                  !isDarkTheme
                    ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                    : "border-border/70 bg-background/80 text-foreground hover:border-primary/40 dark:bg-background/40"
                }`}
              >
                <Sun className="size-4" />
                <span>{uiCopy.lightTheme[lang]}</span>
              </button>

              <button
                type="button"
                onClick={() => setTheme("midnight")}
                className={`press flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 font-sans text-sm font-semibold transition-all ${
                  isDarkTheme
                    ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                    : "border-border/70 bg-background/80 text-foreground hover:border-primary/40 dark:bg-background/40"
                }`}
              >
                <Moon className="size-4" />
                <span>{uiCopy.darkTheme[lang]}</span>
              </button>
            </div>

            <div className="border-t border-border/50 pt-3">
              <button
                type="button"
                onClick={() => setShowMoreDisplay((open) => !open)}
                aria-expanded={showMoreDisplay}
                className="press flex w-full items-center justify-between gap-2 rounded-xl px-1 py-1 font-sans text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                <span>{uiCopy.moreDisplayOptions[lang]}</span>
                <ChevronDown
                  className={`size-4 transition-transform duration-200 ${
                    showMoreDisplay ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showMoreDisplay && (
                <div className="mt-3 divide-y divide-border/50 border-t border-border/50 pt-2">
                  <ToggleRow
                    label={t("largerText")}
                    checked={settings.appearance.textSize === "lg"}
                    onChange={(v) => setAppearance({ textSize: v ? "lg" : "md" })}
                  />
                  <ToggleRow
                    label={t("compactMode")}
                    checked={settings.appearance.density === "compact"}
                    onChange={(v) => setAppearance({ density: v ? "compact" : "comfortable" })}
                  />
                  <ToggleRow
                    label={t("reduceMotion")}
                    checked={settings.appearance.reduceMotion}
                    onChange={(v) => setAppearance({ reduceMotion: v })}
                  />
                  <ToggleRow
                    label={t("highContrast")}
                    checked={settings.appearance.highContrast}
                    onChange={(v) => setAppearance({ highContrast: v })}
                  />
                </div>
              )}
            </div>
          </div>
        </Section>

        {/* 5. ACCOUNT & SIGN OUT */}
        <Section icon={Shield} title={uiCopy.accountSignOut[lang]}>
          <div className="space-y-2">
            <Link
              to="/about"
              className="press flex w-full items-center justify-between rounded-xl border border-border/70 bg-background/70 px-3.5 py-2.5 font-sans text-sm font-semibold text-foreground transition-colors hover:bg-muted/60 dark:bg-background/35"
            >
              <span>{t("aboutMarketMitra")}</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>

            <Link
              to="/terms"
              className="press flex w-full items-center justify-between rounded-xl border border-border/70 bg-background/70 px-3.5 py-2.5 font-sans text-sm font-semibold text-foreground transition-colors hover:bg-muted/60 dark:bg-background/35"
            >
              <span>{t("termsAndConditions")}</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>

            <button
              type="button"
              onClick={handleReset}
              className="press flex w-full items-center justify-between rounded-xl border border-border/70 bg-background/70 px-3.5 py-2.5 font-sans text-sm font-semibold text-foreground transition-colors hover:bg-muted/60 dark:bg-background/35"
            >
              <span className="flex items-center gap-2.5">
                <RotateCcw className="size-4 text-primary" />
                {t("resetAppSettings")}
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!window.confirm("Sign out of MarketMitra?")) {
                  return;
                }
                void handleSignOut();
              }}
              className="press flex w-full items-center justify-between rounded-xl border border-destructive/25 bg-destructive/[0.06] px-3.5 py-2.5 font-sans text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10"
            >
              <span className="flex items-center gap-2.5">
                <LogOut className="size-4" />
                {t("signOut")}
              </span>
              <ChevronRight className="size-4" />
            </button>
          </div>
        </Section>

        <AndroidAppDownload compact />
      </div>
    </Screen>
  );
}
