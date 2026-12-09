import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Accessibility,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  CloudRain,
  Globe,
  Info,
  Loader2,
  LogOut,
  MapPin,
  RotateCcw,
  Shield,
  Sprout,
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
import { MITRA_VOICES } from "@/lib/voices";
import { useMitraSpeech } from "@/lib/mitra-speech";
import { useTheme } from "@/lib/theme";
import { langNames, useLang } from "@/lib/i18n";
import { crops, type Lang } from "@/lib/crops";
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

const previewLine: Record<Lang, string> = {
  en: "Namaste, I am Mitra AI. I can read your answers aloud like this.",
  mr: "नमस्कार, मी Mitra AI बोलतोय. मी तुमची उत्तरे अशी बोलून दाखवू शकतो.",
  hi: "नमस्ते, मैं Mitra AI बोल रहा हूँ। मैं आपके जवाब ऐसे ही बोलकर सुना सकता हूँ।",
};

const previewCopy = {
  play: {
    en: "Hear this voice",
    mr: "हा आवाज ऐका",
    hi: "यह आवाज़ सुनें",
  },
  loading: {
    en: "Preparing…",
    mr: "तयार होत आहे…",
    hi: "तैयार हो रहा है…",
  },
  playing: {
    en: "Speaking…",
    mr: "बोलत आहे…",
    hi: "बोल रहा हूँ…",
  },
} as const;

const DAILY_SUMMARY_TIME = "07:00";

function Section({
  icon: Icon,
  title,
  children,
  className = "",
}: {
  icon: typeof Bell;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`card-surface hover-lift rounded-2xl border border-slate-200/80 bg-white p-3.5 md:p-6 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] ${className}`}
    >
      <div className="mb-3 flex items-center gap-2.5 border-b border-slate-100 pb-2.5 md:mb-4 md:pb-3.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
        <h2 className="text-[15px] font-bold tracking-tight text-foreground md:text-base">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 space-y-0.5">
        <Label className="text-sm font-bold">{label}</Label>

        {hint && (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {hint}
          </p>
        )}
      </div>

      <Switch
        checked={checked}
        onCheckedChange={onChange}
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
      className={`flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 md:gap-4 md:py-3 ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5 md:gap-3">
        <span
          className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl border ${iconClassName}`}
        >
          <Icon className="size-4" />
        </span>

        <div className="min-w-0 space-y-0.5">
          <Label className="block text-[13.5px] font-bold leading-snug text-foreground md:text-sm">
            {label}
          </Label>
          <p className="text-[11px] leading-snug text-muted-foreground md:text-xs md:leading-relaxed">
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

export const Route = createFileRoute(
  "/_authenticated/settings",
)({
  head: () =>
    buildPageHead({
      title: "Settings | MarketMitra",
      description:
        "Manage your MarketMitra profile, alerts, farming preferences, accessibility, and account settings.",
      path: "/settings",
      robots: "noindex, nofollow",
    }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user, session, signOut } = useAuth();

  const { t, lang, setLang } = useLang();
  const { setTheme } = useTheme();

  const {
    settings,
    setNotifications,
    setAppearance,
    setVoice,
    reset,
  } = useSettings();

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

  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported" | "global-disabled"
  >(() => (isAndroidApk ? getNativeNotificationPermissionStatus() : "unsupported"));
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [alerts, setAlerts] = useState<EssentialAlertPreferences>(DEFAULT_ESSENTIAL_ALERTS);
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
      const token = explicitToken?.trim() || window.MarketMitraAndroidNotifications?.getFcmToken()?.trim();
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setShowDebugTools(params.get("debug") === "1");
  }, []);

  const syncAlertsToBackend = useCallback(
    async (next: EssentialAlertPreferences, cropIds: string[]) => {
      // Only sync notification preferences for signed-in users inside the Android APK.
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
        // Fallback to direct authenticated Supabase upsert with the complete preference set
        // so daily_summary_enabled is never left false if the server function is temporarily unreachable.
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

  // Hydrate alert switches once on mount from Supabase notification_preferences so UI
  // always matches backend state, and persist defaults if the APK user has no row yet.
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
      toast.info(
        !isAndroidApk ? t("alertsApkOnlyHint") : t("alertsSignInRequiredHint"),
      );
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
      toast.info(
        !isAndroidApk ? t("alertsApkOnlyHint") : t("alertsSignInRequiredHint"),
      );
      return;
    }

    const next: EssentialAlertPreferences = {
      ...alerts,
      [key]: value,
    };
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
      } else if (result.status === "no_device") {
        toast.error("No active Android device token registered for this account yet. Reopen the app or check network.");
      } else if (result.status === "preferences_blocked") {
        toast.error("Test alert was blocked by your notification preferences.");
      } else if (result.status === "delivery_error" || result.status === "diagnostic_error") {
        const detail = "errorCode" in result && result.errorCode ? ` (${result.errorCode})` : "";
        toast.error(`Alert delivery failed${detail}.`);
      } else {
        toast.error("Alert was not dispatched. Check device registration and preferences.");
      }
    } catch {
      toast.error("Could not dispatch sample APK alert.");
    } finally {
      setTestPushLoading(false);
    }
  };

  const changeLanguage = async (next: Lang) => {
    setLang(next);

    try {
      await updateProfile({
        language: next,
      });

      toast.success(langNames[next]);
    } catch {
      toast.error("Language preference could not be saved.");
    }
  };

  const savedCropNames = useMemo(() => {
    return crops
      .filter((crop) => saved.includes(crop.id))
      .map((crop) => crop.name[lang]);
  }, [saved, lang]);

  const toggleCrop = (id: string) => {
    const next = saved.includes(id)
      ? saved.filter((c) => c !== id)
      : [...saved, id];

    void updateProfile({
      saved_crops: next,
    });
    void syncAlertsToBackend(alerts, next);
  };

  const handleReset = () => {
    if (
      !window.confirm(
        "Reset MarketMitra settings to their defaults? Your profile data will be kept.",
      )
    ) {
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

  const anyAlertEnabled = alerts.morningUpdate || alerts.rateChange || alerts.weatherAlert;
  const alertsActive = canEnableNotifications && permission === "granted" && anyAlertEnabled;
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

  const permissionHelperText = !isAndroidApk
    ? t("alertsApkOnlyHint")
    : !isAuthenticated
      ? t("alertsSignInRequiredHint")
      : permission === "granted"
        ? t("alertsReadyHint")
        : alertsBlocked
          ? t("alertsBlockedPhoneHint")
          : t("alertsTapToEnableHint");

  const heroAlertStatusLabel = !isAndroidApk
    ? t("alertsHeroApkOnly")
    : !isAuthenticated
      ? t("alertsHeroSignInRequired")
      : alertsActive
        ? t("alertsHeroEnabled")
        : alertsBlocked
          ? t("alertsHeroBlocked")
          : t("alertsHeroOff");

  const locationSummary = location?.district || location?.place || profile.district || "";

  return (
    <Screen>
      <TopBar
        title={t("settings")}
        back="/profile"
        settings={false}
      />

      <div className="mx-auto w-full max-w-3xl space-y-3.5 px-1 pb-6 pt-2.5 md:space-y-7 md:px-5 md:pb-12 md:pt-5">

        {/* HEADER */}

        <div className="relative overflow-hidden rounded-2xl bg-[#101820] p-4 text-white shadow-[var(--shadow-float)] md:rounded-[2rem] md:p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-primary/20 blur-[80px]" />

          <div className="relative">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary-glow">
              {t("yourAppSettings")}
            </p>

            <h1 className="mt-1 font-display text-xl font-extrabold text-white md:mt-2 md:text-3xl">
              {t("settings")}
            </h1>

            <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/65 md:mt-2 md:text-sm">
              {t("settingsHeroDesc")}
            </p>

            <div className="mt-3 flex flex-wrap gap-2 md:mt-5">
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white md:px-3 md:py-1.5">
                {saved.length}{" "}
                {saved.length === 1 ? t("savedCropSingular") : t("savedCropPlural")}
              </span>

              <span
                className={`rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold md:px-3 md:py-1.5 ${
                  alertsActive ? "text-primary-glow" : "text-white/70"
                }`}
              >
                {heroAlertStatusLabel}
              </span>
            </div>
          </div>
        </div>

        {/* ACCESSIBILITY */}
        <Section icon={Accessibility} title={t("accessibility")}>
          <div className="space-y-3 md:space-y-4">
            <Toggle
              label={t("compactMode")}
              hint={t("compactModeHint")}
              checked={settings.appearance.density === "compact"}
              onChange={(v) =>
                setAppearance({
                  density: v ? "compact" : "comfortable",
                })
              }
            />

            <Toggle
              label={t("largerText")}
              hint={t("largerTextHint")}
              checked={settings.appearance.textSize === "lg"}
              onChange={(v) =>
                setAppearance({
                  textSize: v ? "lg" : "md",
                })
              }
            />

            <Toggle
              label={t("reduceMotion")}
              hint={t("reduceMotionHint")}
              checked={settings.appearance.reduceMotion}
              onChange={(v) =>
                setAppearance({
                  reduceMotion: v,
                })
              }
            />

            <Toggle
              label={t("highContrast")}
              hint={t("highContrastHint")}
              checked={settings.appearance.highContrast}
              onChange={(v) =>
                setAppearance({
                  highContrast: v,
                })
              }
            />
          </div>
        </Section>

        {/* LANGUAGE */}
        <Section icon={Globe} title={t("language")}>
          <div className="space-y-1 md:space-y-1.5">
            {(Object.keys(langNames) as Lang[]).map((l) => (
              <button
                key={l}
                onClick={() => void changeLanguage(l)}
                className={`press flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-bold transition-all duration-200 md:min-h-0 md:px-3.5 md:py-3 ${
                  lang === l
                    ? "border border-primary/25 bg-primary/10 text-primary shadow-xs"
                    : "border border-transparent hover:border-slate-200/80 hover:bg-slate-50 text-foreground"
                }`}
              >
                {langNames[l]}

                {lang === l && (
                  <Check className="size-4 text-primary" strokeWidth={3} />
                )}
              </button>
            ))}
          </div>
        </Section>

        {/* MITRA VOICE */}
        <Section icon={Volume2} title={t("mitraVoice")}>
          <div className="space-y-3.5 md:space-y-5">
            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t("voicePersonality")}
              </Label>

              <div className="grid grid-cols-2 gap-2 md:gap-2.5">
                {MITRA_VOICES.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() =>
                      setVoice({
                        voiceId: v.id,
                      })
                    }
                    className={`press flex min-h-[58px] flex-col justify-center rounded-xl border px-3 py-2 text-left transition-all md:min-h-0 md:p-3 ${
                      settings.voice.voiceId === v.id
                        ? "border-primary/40 bg-primary/10 text-primary shadow-xs"
                        : "border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 text-foreground"
                    }`}
                  >
                    <span className="block text-[13px] font-bold leading-snug">
                      {v.name}
                    </span>

                    <span className="mt-0.5 block text-[11px] font-semibold leading-snug text-muted-foreground">
                      {v.style[lang]}
                    </span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => preview.speak(previewLine[lang])}
                disabled={preview.loading || preview.speaking}
                className="press mt-2.5 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2 text-xs font-bold text-foreground transition-all hover:bg-slate-100 disabled:opacity-60 shadow-xs md:mt-3 md:py-2.5"
              >
                {preview.loading
                  ? previewCopy.loading[lang]
                  : preview.speaking
                    ? previewCopy.playing[lang]
                    : previewCopy.play[lang]}
              </button>

              {preview.error && (
                <p className="text-[12px] font-semibold text-destructive">
                  {preview.error}
                </p>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 text-sm font-semibold">
              <span>{t("speakingSpeed")}</span>

              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.1}
                value={settings.voice.speed}
                onChange={(e) =>
                  setVoice({
                    speed: Number(e.currentTarget.value),
                  })
                }
                className="w-36 accent-[var(--color-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-sm font-semibold">
              <span>{t("volumeLabel")}</span>

              <input
                type="range"
                min={0.2}
                max={1}
                step={0.1}
                value={settings.voice.volume}
                onChange={(e) =>
                  setVoice({
                    volume: Number(e.currentTarget.value),
                  })
                }
                className="w-36 accent-[var(--color-primary)]"
              />
            </label>

            <Toggle
              label={t("expressiveDelivery")}
              hint={t("expressiveDeliveryHint")}
              checked={settings.voice.emotional}
              onChange={(v) =>
                setVoice({
                  emotional: v,
                })
              }
            />

            <Toggle
              label={t("speakAnswersAloud")}
              hint={t("speakAnswersAloudHint")}
              checked={settings.voice.autoPlay}
              onChange={(v) =>
                setVoice({
                  autoPlay: v,
                })
              }
            />
          </div>
        </Section>

        {/* NOTIFICATIONS */}
        <Section icon={Bell} title={t("alertsAndNotifications")}>
          <div className="space-y-3.5 md:space-y-4">
            {/* SINGLE UNIFIED DEVICE / APP PERMISSION CARD */}
            <div
              className={`rounded-2xl border p-3.5 md:p-4 ${
                permission === "granted"
                  ? "border-emerald-500/25 bg-emerald-500/[0.05]"
                  : alertsBlocked
                    ? "border-destructive/25 bg-destructive/[0.04]"
                    : "border-slate-200/80 bg-slate-50/70 dark:border-border dark:bg-muted/20"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-xl border md:size-10 ${
                      permission === "granted"
                        ? "border-emerald-500/25 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : alertsBlocked
                          ? "border-destructive/25 bg-destructive/10 text-destructive"
                          : "border-primary/20 bg-primary/10 text-primary"
                    }`}
                  >
                    <BellRing className="size-4.5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-extrabold tracking-tight text-foreground">
                        {t("deviceAlertsTitle")}
                      </h3>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-tight ${
                          permission === "granted"
                            ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : alertsBlocked
                              ? "border-destructive/30 bg-destructive/10 text-destructive"
                              : "border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300"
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
                    </div>

                    <p className="mt-1 text-xs leading-snug text-muted-foreground md:leading-relaxed">
                      {permissionHelperText}
                    </p>
                  </div>
                </div>

                {canEnableNotifications && permission === "default" && (
                  <button
                    type="button"
                    disabled={enablingAlerts}
                    onClick={() => void requestNotificationPermission()}
                    className="press inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs transition-all hover:opacity-95 disabled:opacity-60 sm:w-auto"
                  >
                    {enablingAlerts ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <BellRing className="size-3.5" />
                    )}
                    {t("enableAlertsBtn")}
                  </button>
                )}

                {canEnableNotifications && alertsBlocked && (
                  <button
                    type="button"
                    onClick={() => void requestNotificationPermission()}
                    className="press inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-destructive/30 bg-white px-3.5 py-2 text-xs font-bold text-destructive shadow-xs transition-all hover:bg-destructive/5 sm:w-auto"
                  >
                    {t("openSettingsBtn")}
                  </button>
                )}
              </div>

              {/* REAL TRACKED CROPS & FARM LOCATION SUMMARY */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2.5">
                <span className="text-[11px] font-bold text-muted-foreground">
                  {t("alertsAppliedTo")}:
                </span>

                {locationSummary && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-background/90 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                    <MapPin className="size-3 text-primary" />
                    {locationSummary}
                  </span>
                )}

                {savedCropNames.length > 0 ? (
                  savedCropNames.slice(0, 4).map((cropName) => (
                    <span
                      key={cropName}
                      className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-background/90 px-2 py-0.5 text-[11px] font-semibold text-foreground"
                    >
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      {cropName}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    {t("chooseCropsBelowHint")}
                  </span>
                )}
              </div>
            </div>

            {/* THREE ESSENTIAL AUTOMATIC ALERTS */}
            <div className="divide-y divide-slate-100 dark:divide-border/60">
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

            {showDebugTools && (
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Diagnostic test
                </span>
                <button
                  type="button"
                  disabled={testPushLoading}
                  onClick={() => void handleTestAlert()}
                  className="press inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-50"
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

        {/* FARMING PREFERENCES */}
        <Section icon={Sprout} title={t("farmingPreferences")}>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-bold">{t("savedCrops")}</Label>

              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {t("savedCropsHint")}
              </p>
            </div>

            {savedCropNames.length > 0 && (
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                  {t("currentlyTracking")}
                </p>

                <p className="mt-1 text-sm font-bold">
                  {savedCropNames.join(" · ")}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {crops.map((c) => {
                const active = saved.includes(c.id);

                return (
                  <button
                    key={c.id}
                    onClick={() => toggleCrop(c.id)}
                    className={`press inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all duration-200 md:gap-2 md:rounded-2xl md:px-3.5 md:py-2.5 ${
                      active
                        ? "border-primary/40 bg-primary/10 text-primary shadow-xs"
                        : "border-slate-200/80 bg-white hover:bg-slate-50 text-foreground"
                    }`}
                  >
                    <span className="text-base">{c.emoji}</span>

                    {c.name[lang]}

                    {active ? (
                      <Check
                        className="size-3.5 text-primary"
                        strokeWidth={3}
                      />
                    ) : (
                      <Sprout className="size-3.5 text-muted-foreground" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </Section>

        {/* PRIVACY & ACCOUNT */}
        <Section icon={Shield} title={t("privacyAndAccount")}>
          <div className="space-y-2">
            <button
              onClick={handleReset}
              className="press flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-slate-100/80 px-3.5 py-2.5 text-sm font-bold transition-all shadow-xs md:px-4 md:py-3"
            >
              <span className="flex items-center gap-2.5">
                <RotateCcw className="size-4 text-primary" />
                {t("resetAppSettings")}
              </span>

              <ChevronRight className="size-4 text-muted-foreground" />
            </button>

            <button
              onClick={() => {
                if (!window.confirm("Sign out of MarketMitra?")) {
                  return;
                }

                void handleSignOut();
              }}
              className="press flex w-full items-center justify-between rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-100/60 px-3.5 py-2.5 text-sm font-bold text-destructive transition-all shadow-xs md:px-4 md:py-3"
            >
              <span className="flex items-center gap-2.5">
                <LogOut className="size-4" />
                {t("signOut")}
              </span>

              <ChevronRight className="size-4" />
            </button>
          </div>
        </Section>

        {/* ABOUT */}
        <Section icon={Info} title={t("aboutSection")}>
          <div className="space-y-2">
            <Link
              to="/about"
              className="press flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-slate-100/80 px-3.5 py-2.5 text-sm font-bold transition-all shadow-xs md:px-4 md:py-3"
            >
              <span>{t("aboutMarketMitra")}</span>

              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>

            <Link
              to="/terms"
              className="press flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-slate-100/80 px-3.5 py-2.5 text-sm font-bold transition-all shadow-xs md:px-4 md:py-3"
            >
              <span>{t("termsAndConditions")}</span>

              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          </div>
        </Section>

        <AndroidAppDownload compact />

      </div>
    </Screen>
  );
}