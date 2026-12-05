import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Accessibility,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Clock3,
  Globe,
  Info,
  Leaf,
  Loader2,
  LogOut,
  RotateCcw,
  Shield,
  Sparkles,
  Sprout,
  TrendingDown,
  TrendingUp,
  Volume2,
  Zap,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import { buildPageHead } from "@/lib/seo";
import { AndroidAppDownload } from "@/components/android-app-download";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useServerFn } from "@tanstack/react-start";

import { useAuth } from "@/lib/auth";
import { useSession } from "@/lib/session";
import { useSettings } from "@/lib/settings";
import { supabase } from "@/integrations/supabase/client";
import { MITRA_VOICES } from "@/lib/voices";
import { useMitraSpeech } from "@/lib/mitra-speech";
import { useTheme } from "@/lib/theme";
import { langNames, useLang } from "@/lib/i18n";
import { crops, type Lang } from "@/lib/crops";
import { toast } from "sonner";
import {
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
  isWebPushSupported,
  getWebPushPermission,
  requestAndRegisterWebPush,
  displayLocalPriceAlert,
} from "@/lib/web-push";
import { sendUserPriceAlertTest } from "@/lib/notification.functions";

const previewLine: Record<Lang, string> = {
  en: "Namaste, I am Mitra. I can read your answers aloud like this.",
  mr: "नमस्ते, मी मित्र. मी तुमची उत्तरे अशी वाचून दाखवू शकतो.",
  hi: "नमस्ते, मैं मित्र हूँ। मैं आपके उत्तर इस तरह पढ़कर सुना सकता हूँ।",
};

const previewCopy = {
  play: {
    en: "Hear this voice",
    mr: "हा आवाज ऐका",
    hi: "यह आवाज़ सुनें",
  },
  loading: {
    en: "Preparing…",
    mr: "तयार करत आहे…",
    hi: "तैयार हो रहा है…",
  },
  playing: {
    en: "Speaking…",
    mr: "बोलत आहे…",
    hi: "बोल रहा है…",
  },
} as const;

type AlertPreferences = {
  priceRise: boolean;
  priceFall: boolean;
  dailyMarket: boolean;
  heavyRain: boolean;
  extremeTemperature: boolean;
  strongWind: boolean;
  mitraLink: boolean;
  quietHours: boolean;
  dailyBrief: boolean;
  quietFrom: string;
  quietTo: string;
  priceRiseThreshold: number;
  priceFallThreshold: number;
  rainThreshold: number;
  temperatureHigh: number;
  temperatureLow: number;
  briefTime: string;
};

const DEFAULT_ALERTS: AlertPreferences = {
  priceRise: true,
  priceFall: true,
  dailyMarket: false,
  heavyRain: true,
  extremeTemperature: true,
  strongWind: false,
  mitraLink: true,
  quietHours: true,
  dailyBrief: false,
  quietFrom: "22:00",
  quietTo: "06:00",
  priceRiseThreshold: 10,
  priceFallThreshold: 10,
  rainThreshold: 30,
  temperatureHigh: 38,
  temperatureLow: 10,
  briefTime: "07:00",
};

const ALERT_STORAGE_KEY = "marketmitra-alert-preferences";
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

function NumberSetting({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5 md:gap-4 md:rounded-2xl md:px-4 md:py-3">
      <span className="text-sm font-semibold">
        {label}
      </span>

      <span className="flex items-center gap-2">
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) =>
            onChange(Number(e.currentTarget.value))
          }
          className="h-9 w-20 rounded-xl border border-border bg-background px-2 text-center text-sm font-bold outline-none focus:ring-2 focus:ring-primary/20"
        />

        <span className="text-xs font-semibold text-muted-foreground">
          {suffix}
        </span>
      </span>
    </label>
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
  const { signOut } = useAuth();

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

  const preview = useMitraSpeech(
    {
      voiceId: settings.voice.voiceId,
      speed: settings.voice.speed,
      volume: settings.voice.volume,
      expressive: settings.voice.emotional,
    },
    lang,
  );

  const [permission, setPermission] =
    useState<
      NotificationPermission | "unsupported" | "global-disabled"
    >("default");
  const [fcmRegistered, setFcmRegistered] = useState(false);
  const [registrationDiagnostics, setRegistrationDiagnostics] = useState({
    auth: "Not attempted" as "Available" | "Missing" | "Not attempted",
    token: "Missing" as "Available" | "Missing",
    bridge: "Not connected" as "Connected" | "Not connected" | "Web Push (FCM)",
    registration: "Not attempted" as "Success" | "Failed" | "Not attempted",
    code: "",
    message: "",
  });

  const [alerts, setAlerts] =
    useState<AlertPreferences>(
      DEFAULT_ALERTS,
    );

  const [showAdvancedAlerts, setShowAdvancedAlerts] =
    useState(false);
  const saved = useMemo(() => profile.saved_crops ?? [], [profile.saved_crops]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const stored =
      window.localStorage.getItem(
        ALERT_STORAGE_KEY,
      );

    if (!stored) return;

    try {
      const parsed =
        JSON.parse(
          stored,
        ) as Partial<AlertPreferences>;

      setAlerts({
        ...DEFAULT_ALERTS,
        ...parsed,
        briefTime: DAILY_SUMMARY_TIME,
      });
    } catch {
      window.localStorage.removeItem(
        ALERT_STORAGE_KEY,
      );
    }
  }, []);

  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    const synchronizeRegistration = async () => {
      const bridgeConnected = isNativeAndroidApp();
      const native = window.MarketMitraAndroidNotifications;
      const tokenAvailable = Boolean(native?.getFcmToken());
      const { data } = await supabase.auth.getSession();
      setRegistrationDiagnostics((current) => ({
        ...current,
        bridge: bridgeConnected ? "Connected" : "Not connected",
        token: tokenAvailable ? "Available" : "Missing",
        auth: data.session?.user ? "Available" : "Missing",
      }));
      if (!tokenAvailable) {
        return syncNativeFcmToken().then((registered) => setFcmRegistered(registered));
      }
      const result = await registerNativeFcmToken(native?.getFcmToken() ?? "");
      const success = result.status === "success";
      setFcmRegistered(success);
      setRegistrationDiagnostics((current) => ({
        ...current,
        registration: success ? "Success" : "Failed",
        code: result.status === "failed" ? result.reason : "",
        message: result.status === "failed" && "message" in result ? result.message : "",
      }));
    };
    void synchronizeRegistration();
    const tokenListener = (event: Event) => {
      const token = (event as CustomEvent<{ token?: string }>).detail?.token;
      if (token) void synchronizeRegistration();
    };
    const permissionListener = (event: Event) => {
      const state = (event as CustomEvent<{ state?: string }>).detail?.state;
      if (state === "granted" || state === "denied" || state === "global-disabled") {
        setPermission(state);
      }
    };
    window.addEventListener("marketmitra:fcm-token", tokenListener);
    window.addEventListener("marketmitra:notification-permission", permissionListener);
    const refreshPermission = () => {
      setPermission(getNativeNotificationPermissionStatus());
      if (document.visibilityState === "visible") void syncNativeFcmToken();
    };
    refreshPermission();
    document.addEventListener("visibilitychange", refreshPermission);
    window.addEventListener("focus", refreshPermission);
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void synchronizeRegistration();
      }
    });
    const retryTimer = window.setInterval(() => {
      void synchronizeRegistration();
    }, 15000);
    return () => {
      window.removeEventListener("marketmitra:fcm-token", tokenListener);
      window.removeEventListener("marketmitra:notification-permission", permissionListener);
      document.removeEventListener("visibilitychange", refreshPermission);
      window.removeEventListener("focus", refreshPermission);
      authListener.subscription.unsubscribe();
      window.clearInterval(retryTimer);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isNativeAndroidApp()) {
      setPermission(getNativeNotificationPermissionStatus());
      return;
    }

    if (!isWebPushSupported()) {
      setPermission("unsupported");
      return;
    }

    const currentPerm = getWebPushPermission();
    setPermission(currentPerm);

    if (currentPerm === "granted") {
      void requestAndRegisterWebPush().then((res) => {
        if (res.status === "success") {
          setFcmRegistered(true);
          setRegistrationDiagnostics({
            auth: "Available",
            token: "Available",
            bridge: "Web Push (FCM)",
            registration: "Success",
            code: "",
            message: "",
          });
        }
      });
    }
  }, []);

  const sendPriceAlert = useServerFn(sendUserPriceAlertTest);
  const [testPushLoading, setTestPushLoading] = useState(false);
  const [testCropSelected, setTestCropSelected] = useState<"onion" | "soybean">("onion");
  const [showDebugTools, setShowDebugTools] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setShowDebugTools(params.get("debug") === "1");
  }, []);

  const handleTestPriceAlert = async (cropChoice = testCropSelected) => {
    if (permission !== "granted") {
      await requestNotificationPermission();
      if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
        toast.info("Please allow alerts first.");
        return;
      }
    }

    setTestPushLoading(true);
    const testData =
      cropChoice === "onion"
        ? {
            crop: "Onion",
            mandi: "Lasalgaon APMC",
            percent: 18.5,
            current: 2450,
            previous: 2065,
            direction: "increased",
          }
        : {
            crop: "Soybean",
            mandi: "Pimpalgaon APMC",
            percent: -12.4,
            current: 4120,
            previous: 4700,
            direction: "decreased",
          };

    try {
      // 1. Send via server firebase-admin
      const serverResult = await sendPriceAlert({
        data: {
          crop: testData.crop,
          mandi: testData.mandi,
          priceChangePercent: testData.percent,
          currentPrice: testData.current,
          previousPrice: testData.previous,
        },
      });

      // 2. Trigger native/local notification so it appears right now on screen
      await displayLocalPriceAlert({
        title: `Price Alert: ${testData.crop} ${testData.direction} ${Math.abs(testData.percent)}%`,
        body: `${testData.crop} modal price at ${testData.mandi} moved to ₹${testData.current}/q (was ₹${testData.previous}/q). Tap to compare nearby mandis.`,
        url: `/markets?crop=${testData.crop.toLowerCase()}&market=${encodeURIComponent(testData.mandi)}`,
        crop: testData.crop,
        mandi: testData.mandi,
      });

      if (
        serverResult &&
        "diagnosticCode" in serverResult &&
        serverResult.diagnosticCode === "FIREBASE_CONFIG_MISSING"
      ) {
        toast.success(`Sample price alert shown for ${testData.crop} at ${testData.mandi}.`);
      } else {
        toast.success(`Price alert sent for ${testData.crop} at ${testData.mandi}!`);
      }
    } catch {
      // Fallback
      await displayLocalPriceAlert({
        title: `Price Alert: ${testData.crop} ${testData.direction} ${Math.abs(testData.percent)}%`,
        body: `${testData.crop} modal price at ${testData.mandi} moved to ₹${testData.current}/q. Check live mandi prices.`,
        url: `/markets`,
      });
      toast.success(`Price alert shown for ${testData.crop}.`);
    } finally {
      setTestPushLoading(false);
    }
  };

  const saveAlerts = (
    next: AlertPreferences,
  ) => {
    setAlerts(next);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        ALERT_STORAGE_KEY,
        JSON.stringify(next),
      );
    }
    if (isNativeAndroidApp()) {
      void syncNotificationPreference({
        enabled: settings.notifications.market || settings.notifications.weather || settings.notifications.updates,
        market_updates: settings.notifications.market,
        weather_alerts: settings.notifications.weather,
        government_schemes: settings.notifications.updates,
        app_updates: settings.notifications.updates,
        quiet_hours_enabled: next.quietHours,
        quiet_from: next.quietFrom,
        quiet_to: next.quietTo,
      });
    }
    void saveNotificationIntelligencePreferences({
      data: {
        enabled: settings.notifications.market || settings.notifications.weather || settings.notifications.updates,
        marketUpdates: settings.notifications.market,
        weatherAlerts: settings.notifications.weather,
        dailySummary: next.dailyMarket,
        cropAlerts: next.priceRise || next.priceFall,
        summaryTime: DAILY_SUMMARY_TIME,
        priceThreshold: Math.max(next.priceRiseThreshold, next.priceFallThreshold),
        selectedCrops: saved,
        preferredState: profile.state,
        preferredDistrict: profile.district,
        preferredMarket: null,
        quietHours: next.quietHours,
        quietFrom: next.quietFrom,
        quietTo: next.quietTo,
      },
    });
  };

  const updateAlert = <
    K extends keyof AlertPreferences,
  >(
    key: K,
    value: AlertPreferences[K],
  ) => {
    saveAlerts({
      ...alerts,
      [key]: value,
    });
  };

  const changeLanguage = async (
    next: Lang,
  ) => {
    setLang(next);

    try {
      await updateProfile({
        language: next,
      });

      toast.success(
        langNames[next],
      );
    } catch {
      toast.error(
        "Language preference could not be saved.",
      );
    }
  };

  const requestNotificationPermission = async () => {
    if (isNativeAndroidApp()) {
      if (permission === "denied" || permission === "global-disabled") {
        openNativeNotificationSettings();
      } else {
        requestNativeNotificationPermission();
      }
      setTimeout(() => void syncNativeFcmToken(), 800);
      setPermission(getNativeNotificationPermissionStatus());
      toast.info("Opened phone alert settings.");
      return;
    }
    if (!isWebPushSupported()) {
      setPermission("unsupported");
      toast.info("Alerts are not available in this browser.");
      return;
    }

    if (Notification.permission === "denied") {
      toast.info("Alerts are blocked in your browser. Turn them on in browser settings.");
      return;
    }

    const res = await requestAndRegisterWebPush();
    const current = getWebPushPermission();
    setPermission(current);

    if (res.status === "success") {
      setFcmRegistered(true);
      setRegistrationDiagnostics({
        auth: "Available",
        token: "Available",
        bridge: "Web Push (FCM)",
        registration: "Success",
        code: "",
        message: "",
      });
      toast.success("Price alerts turned on!");
    } else if (res.status === "denied") {
      toast.info("Alerts were not turned on.");
    } else if (current === "granted") {
      setFcmRegistered(true);
      toast.success("Alerts turned on for this device.");
    }
  };

  const enableAlerts = async (
    key:
      | "market"
      | "weather"
      | "updates",
    value: boolean,
  ) => {
    setNotifications({
      [key]: value,
    } as never);

    if (!value) return;

    if (
      permission ===
      "unsupported"
    ) {
      toast.info(
        "Alerts are not available in this browser.",
      );

      return;
    }

    if (
      permission ===
      "granted"
    ) {
      return;
    }

    if (
      permission ===
      "denied"
    ) {
      toast.info(
        "Alerts are blocked in your browser settings.",
      );

      return;
    }

    const result =
      await Notification.requestPermission();

    setPermission(result);

    if (result === "granted") {
      toast.success(
        "Alerts turned on for this device.",
      );
    } else {
      toast.info(
        "Alerts were not turned on.",
      );
    }
  };

  const previewNotification =
    async () => {
      if (
        permission !==
        "granted"
      ) {
        await requestNotificationPermission();

        if (
          typeof Notification ===
            "undefined" ||
          Notification.permission !==
            "granted"
        ) {
          return;
        }
      }

      new Notification(
        "MarketMitra",
        {
          body:
            "Your MarketMitra alerts will appear here when enabled.",
          icon: "/icon-192.png",
          tag: "marketmitra-preview",
        },
      );
    };

  const savedCropNames =
    useMemo(() => {
      return crops
        .filter((crop) =>
          saved.includes(
            crop.id,
          ),
        )
        .map(
          (crop) =>
            crop.name[lang],
        );
    }, [saved, lang]);

  const toggleCrop = (
    id: string,
  ) => {
    const next = saved.includes(
      id,
    )
      ? saved.filter(
          (c) => c !== id,
        )
      : [
          ...saved,
          id,
        ];

    void updateProfile({
      saved_crops: next,
    });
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

    setTheme(
      "emerald",
    );

    saveAlerts(
      DEFAULT_ALERTS,
    );

    toast.success(
      "Settings reset.",
    );
  };

  const handleSignOut =
    async () => {
      await signOut();

      toast.success(
        "Signed out successfully",
      );
    };

  const disabledInternalCategories = [
    !settings.notifications.market ? t("marketUpdates") : null,
    !settings.notifications.weather ? t("weatherAlerts") : null,
    !settings.notifications.updates ? t("appUpdates") : null,
  ].filter((item): item is string => Boolean(item));

  const notificationStatus =
    permission === "granted"
      ? !fcmRegistered
        ? t("alertStatusFinishing")
        : disabledInternalCategories.length === 3
          ? t("alertStatusOff")
          : disabledInternalCategories.length > 0
            ? `${t("alertStatusOn")} (${disabledInternalCategories.join(", ")})`
            : t("alertStatusOn")
      : permission === "global-disabled"
        ? t("alertsBlockedPhone")
        : permission === "denied"
          ? isNativeAndroidApp()
            ? t("turnOnPhoneSettings")
            : t("turnOnBrowserSettings")
          : permission === "unsupported"
            ? t("alertsUnsupportedBrowser")
            : isNativeAndroidApp()
              ? t("checkingAlertSettings")
              : t("alertStatusOff");

  const notificationStatusClass =
    permission === "granted" && disabledInternalCategories.length < 3
      ? "text-primary"
      : permission === "denied" || permission === "global-disabled"
        ? "text-destructive"
        : "text-muted-foreground";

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
                  permission ===
                  "granted"
                    ? "text-primary-glow"
                    : "text-white/60"
                }`}
              >
                {notificationStatus}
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
          <div className="space-y-3.5 md:space-y-5">
            {/* PRICE ALERTS CARD */}
            <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.08] via-emerald-500/[0.03] to-transparent p-3.5 backdrop-blur-xl shadow-[0_8px_30px_rgb(0,0,0,0.06)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.25)] md:p-5">
              <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center md:gap-4">
                <div className="flex items-start gap-3 md:gap-3.5">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 shadow-inner md:size-11 md:rounded-2xl">
                    <TrendingUp className="size-4.5 text-emerald-600 dark:text-emerald-400 md:size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                        <h3 className="text-sm font-black tracking-tight text-foreground">
                          {t("priceAlertsTitle")}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider md:px-2.5 ${
                            permission === "granted"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                          }`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${
                              permission === "granted"
                                ? "bg-emerald-500 animate-pulse"
                                : "bg-amber-500"
                            }`}
                          />
                          {permission === "granted" ? t("alertStatusOn") : t("alertStatusOff")}
                        </span>
                      </div>

                      {/* Inline mobile action button aligned with header row */}
                      <div className="sm:hidden">
                        {permission !== "granted" ? (
                          <button
                            type="button"
                            onClick={() => void requestNotificationPermission()}
                            className="press inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs"
                          >
                            <BellRing className="size-3" />
                            {t("turnOnShort")}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">
                            <Check className="size-3" />
                            {t("alertsOnBadge")}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-snug text-muted-foreground md:leading-relaxed max-w-md">
                      {t("priceAlertsDesc")}
                    </p>
                  </div>
                </div>

                <div className="hidden items-center gap-2.5 sm:flex sm:self-center">
                  {permission !== "granted" ? (
                    <button
                      type="button"
                      onClick={() => void requestNotificationPermission()}
                      className="press inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/20 transition-all"
                    >
                      <BellRing className="size-3.5" />
                      {t("turnOnAlerts")}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Check className="size-3.5" />
                      {t("alertsOnBadge")}
                    </div>
                  )}
                </div>
              </div>

              {/* TRACKED MANDIS & CROPS PILLS */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/15 pt-2.5 text-xs md:mt-4 md:gap-3 md:pt-3.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-muted-foreground">{t("trackedCrops")}</span>
                  {[
                    { label: "Onion (कांदा)", mandi: "Lasalgaon" },
                    { label: "Soybean (सोयाबीन)", mandi: "Pimpalgaon" },
                    { label: "Tomato (टोमॅटो)", mandi: "Nashik" },
                  ].map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background/80 border border-slate-200 dark:border-white/10 text-[11px] font-medium text-foreground shadow-2xs"
                    >
                      <span className="size-1 rounded-full bg-emerald-500" />
                      <span className="font-semibold">{item.label}</span>
                      <span className="text-[10px] text-muted-foreground">({item.mandi})</span>
                    </span>
                  ))}
                </div>

                {/* INTERNAL DEBUG TEST CONTROLS (hidden unless ?debug=1) */}
                {showDebugTools && (
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-lg border border-slate-200 dark:border-white/10 p-0.5 bg-background/60 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setTestCropSelected("onion")}
                        className={`px-2 py-1 rounded-md font-bold transition-all ${
                          testCropSelected === "onion"
                            ? "bg-emerald-500 text-white shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        🧅 Onion (+18.5%)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTestCropSelected("soybean")}
                        className={`px-2 py-1 rounded-md font-bold transition-all ${
                          testCropSelected === "soybean"
                            ? "bg-rose-500 text-white shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        🌱 Soybean (-12.4%)
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={testPushLoading}
                      onClick={() => void handleTestPriceAlert()}
                      className="press inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-all disabled:opacity-50"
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
            </div>

            {/* ALERT STATUS */}
            <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-3.5 md:p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10">
                  <Bell className="size-5 text-primary" />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold">{t("phoneBrowserAlerts")}</p>

                  <p
                    className={`mt-1 text-[11px] font-semibold ${notificationStatusClass}`}
                  >
                    {notificationStatus}
                  </p>

                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {t("allowAlertsHint")}
                  </p>

                  {showDebugTools && (
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                      <span>Firebase token</span>
                      <span>{registrationDiagnostics.token}</span>
                      <span>Native bridge</span>
                      <span>{registrationDiagnostics.bridge}</span>
                      <span>Authenticated session</span>
                      <span>{registrationDiagnostics.auth}</span>
                      <span>Supabase registration</span>
                      <span>{registrationDiagnostics.registration}</span>
                      {registrationDiagnostics.registration === "Failed" && (
                        <>
                          <span>Safe error</span>
                          <span className="break-all">
                            {[
                              registrationDiagnostics.code,
                              registrationDiagnostics.message,
                            ]
                              .filter(Boolean)
                              .join(": ") || "Registration failed"}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {permission !== "granted" && (
                  <button
                    onClick={() => void requestNotificationPermission()}
                    className="press shrink-0 rounded-xl bg-primary px-3 py-2 text-[11px] font-bold text-primary-foreground shadow-xs"
                  >
                    {t("turnOnShort")}
                  </button>
                )}
              </div>
            </div>

            {/* BASIC ALERTS */}
            <div className="space-y-3 md:space-y-4">
              <Toggle
                label={t("marketUpdates")}
                hint={t("marketUpdatesHint")}
                checked={settings.notifications.market}
                onChange={(v) => void enableAlerts("market", v)}
              />

              <Toggle
                label={t("priceRiseAlerts")}
                hint={`+${alerts.priceRiseThreshold}%`}
                checked={alerts.priceRise}
                onChange={(v) => updateAlert("priceRise", v)}
              />

              <Toggle
                label={t("priceDropAlerts")}
                hint={`-${alerts.priceFallThreshold}%`}
                checked={alerts.priceFall}
                onChange={(v) => updateAlert("priceFall", v)}
              />

              <Toggle
                label={t("dailyMarketUpdate")}
                hint={t("dailyMarketUpdateHint")}
                checked={alerts.dailyMarket}
                onChange={(v) => updateAlert("dailyMarket", v)}
              />
            </div>

            {/* WEATHER */}
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                {t("weather")}
              </p>

              <div className="space-y-4">
                <Toggle
                  label={t("weatherAlerts")}
                  hint={t("weatherAlertsHint")}
                  checked={settings.notifications.weather}
                  onChange={(v) => void enableAlerts("weather", v)}
                />

                <Toggle
                  label={t("heavyRain")}
                  hint={`≥ ${alerts.rainThreshold} mm`}
                  checked={alerts.heavyRain}
                  onChange={(v) => updateAlert("heavyRain", v)}
                />

                <Toggle
                  label={t("extremeTemperature")}
                  hint={`< ${alerts.temperatureLow}°C / > ${alerts.temperatureHigh}°C`}
                  checked={alerts.extremeTemperature}
                  onChange={(v) => updateAlert("extremeTemperature", v)}
                />

                <Toggle
                  label={t("strongWind")}
                  hint={t("strongWindHint")}
                  checked={alerts.strongWind}
                  onChange={(v) => updateAlert("strongWind", v)}
                />
              </div>
            </div>

            {/* MITRA LINK */}
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                {t("mitraLink")}
              </p>

              <Toggle
                label={t("mitraLinkActivity")}
                hint={t("mitraLinkActivityHint")}
                checked={alerts.mitraLink}
                onChange={(v) => updateAlert("mitraLink", v)}
              />
            </div>

            {/* SYSTEM */}
            <div className="border-t border-slate-100 pt-4">
              <Toggle
                label={t("appUpdates")}
                hint={t("appUpdatesHint")}
                checked={settings.notifications.updates}
                onChange={(v) => void enableAlerts("updates", v)}
              />
            </div>

            {/* ADVANCED */}
            <button
              type="button"
              onClick={() => setShowAdvancedAlerts(!showAdvancedAlerts)}
              className="press flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm font-bold text-foreground hover:bg-slate-100 transition-all shadow-xs"
            >
              <span className="flex items-center gap-2">
                <Zap className="size-4 text-primary" />
                {t("advancedAlertControls")}
              </span>

              <ChevronRight
                className={`size-4 text-muted-foreground transition-transform ${
                  showAdvancedAlerts ? "rotate-90" : ""
                }`}
              />
            </button>

            {showAdvancedAlerts && (
              <div className="space-y-5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                {/* MARKET */}
                <div>
                  <p className="text-sm font-extrabold">{t("marketThresholds")}</p>

                  <div className="mt-4 space-y-2">
                    <NumberSetting
                      label={t("priceRiseLabel")}
                      value={alerts.priceRiseThreshold}
                      min={1}
                      max={100}
                      suffix="%"
                      onChange={(value) =>
                        updateAlert("priceRiseThreshold", value)
                      }
                    />

                    <NumberSetting
                      label={t("priceFallLabel")}
                      value={alerts.priceFallThreshold}
                      min={1}
                      max={100}
                      suffix="%"
                      onChange={(value) =>
                        updateAlert("priceFallThreshold", value)
                      }
                    />
                  </div>
                </div>

                {/* WEATHER */}
                <div className="border-t border-slate-200/80 pt-4">
                  <p className="text-sm font-extrabold">{t("weatherThresholds")}</p>

                  <div className="mt-3 space-y-2">
                    <NumberSetting
                      label={t("rainfallLabel")}
                      value={alerts.rainThreshold}
                      min={1}
                      max={300}
                      suffix="mm"
                      onChange={(value) => updateAlert("rainThreshold", value)}
                    />

                    <NumberSetting
                      label={t("highTempLabel")}
                      value={alerts.temperatureHigh}
                      min={20}
                      max={60}
                      suffix="°C"
                      onChange={(value) =>
                        updateAlert("temperatureHigh", value)
                      }
                    />

                    <NumberSetting
                      label={t("lowTempLabel")}
                      value={alerts.temperatureLow}
                      min={-10}
                      max={30}
                      suffix="°C"
                      onChange={(value) =>
                        updateAlert("temperatureLow", value)
                      }
                    />
                  </div>
                </div>

                {/* QUIET HOURS */}
                <div className="border-t border-slate-200/80 pt-4">
                  <div className="flex items-center gap-2">
                    <Clock3 className="size-4 text-primary" />

                    <p className="text-sm font-extrabold">{t("quietHours")}</p>
                  </div>

                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t("quietHoursHint")}
                  </p>

                  <div className="mt-4">
                    <Toggle
                      label={t("enableQuietHours")}
                      checked={alerts.quietHours}
                      onChange={(v) => updateAlert("quietHours", v)}
                    />
                  </div>

                  {alerts.quietHours && (
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <label>
                        <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                          {t("fromLabel")}
                        </span>

                        <input
                          type="time"
                          value={alerts.quietFrom}
                          onChange={(e) =>
                            updateAlert("quietFrom", e.currentTarget.value)
                          }
                          className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none"
                        />
                      </label>

                      <label>
                        <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                          {t("toLabel")}
                        </span>

                        <input
                          type="time"
                          value={alerts.quietTo}
                          onChange={(e) =>
                            updateAlert("quietTo", e.currentTarget.value)
                          }
                          className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* DAILY BRIEF */}
                <div className="border-t border-slate-200/80 pt-4">
                  <div className="flex items-center gap-2">
                    <Leaf className="size-4 text-primary" />

                    <p className="text-sm font-extrabold">
                      {t("dailyFarmingBrief")}
                    </p>
                  </div>

                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    Your saved-crop market summary arrives once each morning between 6:00 and 8:00
                    AM IST. If your quiet hours overlap, that day&apos;s summary is skipped.
                  </p>

                  <div className="mt-4">
                    <Toggle
                      label={t("morningBrief")}
                      checked={alerts.dailyBrief}
                      onChange={(v) => updateAlert("dailyBrief", v)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ALERT STATUS SUMMARY & DEBUG PREVIEW */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="min-w-0">
                <p className={`text-xs font-bold ${notificationStatusClass}`}>
                  {notificationStatus}
                </p>

                <p className="mt-1 text-[10px] text-muted-foreground">
                  {t("manageAlertAccessNote")}
                </p>
              </div>

              {showDebugTools && (
                <button
                  onClick={() => void previewNotification()}
                  className="press shrink-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold hover:bg-slate-50 transition-all shadow-xs"
                >
                  Preview
                </button>
              )}
            </div>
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