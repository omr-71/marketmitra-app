import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  CloudSun,
  Handshake,
  Home,
  Landmark,
  LineChart,
  PauseCircle,
  RefreshCw,
  Stethoscope,
  Store,
  User,
  Wrench,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { LogoMark } from "@/components/brand";
import { supabase } from "@/integrations/supabase/client";
import { parseMaintenanceMessage } from "@/lib/admin-content-payloads";
import { useLang, type Lang } from "@/lib/i18n";

export const GLOBAL_MAINTENANCE_KEY = "app_global";

export type FeatureFlag = {
  key: string;
  label: string;
  enabled: boolean;
  status?: string | null;
  reason?: string | null;
  maintenance_message: string | null;
};

/** Route prefix → feature switch key. */
const ROUTE_FEATURE: Array<[string, string]> = [
  ["/crops", "market_prices"],
  ["/markets", "market_prices"],
  ["/market", "market_prices"],
  ["/predict", "predict"],
  ["/weather", "weather"],
  ["/diagnose", "diagnose"],
  ["/schemes", "schemes"],
  ["/profile", "profile"],
  ["/link", "link"],
  ["/settings", "profile"],
];

export function featureKeyForPath(pathname: string): string | null {
  const hit = ROUTE_FEATURE.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  return hit ? hit[1] : null;
}

/**
 * Critical safety guard: /admin, /auth, and /reset-password are NEVER locked out
 * by global maintenance so administrators can always sign in and restore service.
 */
export function isMaintenanceBypassPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return (
    normalized === "/admin" ||
    normalized.startsWith("/admin/") ||
    normalized === "/auth" ||
    normalized.startsWith("/auth/") ||
    normalized === "/reset-password" ||
    normalized.startsWith("/reset-password/")
  );
}

export function useFeatureFlags() {
  return useQuery({
    queryKey: ["feature-flags"],
    staleTime: 25_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async (): Promise<FeatureFlag[]> => {
      // Missing/unavailable backend must never blank the app: fall back to "all enabled".
      try {
        const { data, error } = await supabase
          .from("feature_flags")
          .select("key,label,enabled,status,reason,maintenance_message")
          .order("label");
        if (error) return [];
        return data ?? [];
      } catch {
        return [];
      }
    },
  });
}

/** Returns null while unknown so nothing flickers into a maintenance state. */
export function useFeature(key: string | null) {
  const { data } = useFeatureFlags();
  if (!key || !data) return null;
  return data.find((f) => f.key === key) ?? null;
}

const FEATURE_LABELS_I18N: Record<string, Record<Lang, string>> = {
  app_global: {
    en: "MarketMitra",
    mr: "MarketMitra",
    hi: "MarketMitra",
  },
  schemes: {
    en: "Government Schemes",
    mr: "सरकारी योजना",
    hi: "सरकारी योजनाएँ",
  },
  market_prices: {
    en: "Market Prices",
    mr: "बाजारभाव",
    hi: "मंडी भाव",
  },
  weather: {
    en: "Weather",
    mr: "हवामान",
    hi: "मौसम",
  },
  diagnose: {
    en: "Crop Diagnosis",
    mr: "पीक निदान",
    hi: "फ़सल जाँच",
  },
  link: {
    en: "Mitra Link",
    mr: "मित्र लिंक",
    hi: "मित्र लिंक",
  },
  predict: {
    en: "Price Insights",
    mr: "भाव अंदाज",
    hi: "भाव अनुमान",
  },
  profile: {
    en: "Profile",
    mr: "प्रोफाइल",
    hi: "प्रोफ़ाइल",
  },
};

const MAINTENANCE_COPY: Record<
  Lang,
  {
    scheduledBadge: string;
    pausedBadge: string;
    titleSuffix: string;
    pausedSuffix: string;
    defaultMessage: string;
    globalDefaultMessage: string;
    marketsLabel: string;
    weatherLabel: string;
    goHome: string;
    checkAgain: string;
    checking: string;
  }
> = {
  en: {
    scheduledBadge: "Scheduled Maintenance",
    pausedBadge: "Temporarily Paused",
    titleSuffix: "is updating",
    pausedSuffix: "is paused",
    defaultMessage:
      "We are updating this section for better accuracy. Everything else is ready to use.",
    globalDefaultMessage:
      "We are updating MarketMitra to keep your rates, weather, and tools reliable. Please check back shortly.",
    marketsLabel: "Markets",
    weatherLabel: "Weather",
    goHome: "Go Home",
    checkAgain: "Check again",
    checking: "Checking…",
  },
  mr: {
    scheduledBadge: "नियोजित देखभाल",
    pausedBadge: "तात्पुरते बंद",
    titleSuffix: "अपडेट होत आहे",
    pausedSuffix: "तात्पुरते बंद आहे",
    defaultMessage:
      "अचूक माहितीसाठी हा विभाग अपडेट होत आहे. MarketMitra मधील इतर सेवा सुरू आहेत.",
    globalDefaultMessage:
      "अचूक बाजारभाव आणि सेवेसाठी MarketMitra अपडेट होत आहे. कृपया थोड्या वेळाने पुन्हा तपासा.",
    marketsLabel: "बाजारभाव",
    weatherLabel: "हवामान",
    goHome: "होमवर जा",
    checkAgain: "पुन्हा तपासा",
    checking: "तपासत आहे…",
  },
  hi: {
    scheduledBadge: "निर्धारित रखरखाव",
    pausedBadge: "अस्थायी रूप से बंद",
    titleSuffix: "अपडेट हो रहा है",
    pausedSuffix: "अस्थायी रूप से बंद है",
    defaultMessage:
      "सटीक जानकारी के लिए यह हिस्सा अपडेट हो रहा है। बाकी सभी सेवाएँ अभी उपलब्ध हैं।",
    globalDefaultMessage:
      "बेहतर और सटीक सेवा के लिए MarketMitra अपडेट हो रहा है। कृपया थोड़ी देर बाद फिर जाँचें।",
    marketsLabel: "मंडी भाव",
    weatherLabel: "मौसम",
    goHome: "होम पर जाएँ",
    checkAgain: "फिर से जाँचें",
    checking: "जाँच रहे हैं…",
  },
};

function FeatureGlyph({ featureKey }: { featureKey: string }) {
  if (featureKey === GLOBAL_MAINTENANCE_KEY) {
    return <LogoMark className="size-7 sm:size-8" />;
  }
  const props = { className: "size-6 sm:size-6.5", strokeWidth: 1.9 };
  switch (featureKey) {
    case "schemes":
      return <Landmark {...props} />;
    case "market_prices":
      return <Store {...props} />;
    case "weather":
      return <CloudSun {...props} />;
    case "diagnose":
      return <Stethoscope {...props} />;
    case "link":
      return <Handshake {...props} />;
    case "predict":
      return <LineChart {...props} />;
    case "profile":
      return <User {...props} />;
    default:
      return <Wrench {...props} />;
  }
}

export function MaintenanceNotice({
  flag,
  globalMode = false,
}: {
  flag: FeatureFlag;
  globalMode?: boolean;
}) {
  const { lang } = useLang();
  const qc = useQueryClient();
  const { data: allFlags } = useFeatureFlags();
  const [checking, setChecking] = useState(false);
  const copy = MAINTENANCE_COPY[lang] ?? MAINTENANCE_COPY.en;

  const isGlobal = globalMode || flag.key === GLOBAL_MAINTENANCE_KEY;
  const localizedLabel = FEATURE_LABELS_I18N[flag.key]?.[lang] ?? flag.label;
  const parsedCustom = parseMaintenanceMessage(flag.maintenance_message, flag.reason);
  const rawSubheading = parsedCustom.subheading ?? "";
  const isScheduled =
    /scheduled|maintenance/i.test(rawSubheading) ||
    (!rawSubheading && flag.status === "maintenance");

  const statusBadge =
    rawSubheading && !/^scheduled maintenance$/i.test(rawSubheading)
      ? rawSubheading
      : isScheduled
        ? copy.scheduledBadge
        : copy.pausedBadge;

  const headline =
    parsedCustom.title ??
    `${localizedLabel} ${isScheduled ? copy.titleSuffix : copy.pausedSuffix}`;
  const description =
    parsedCustom.detail ?? (isGlobal ? copy.globalDefaultMessage : copy.defaultMessage);

  const isFlagDisabled = (key: string) =>
    isGlobal ||
    flag.key === key ||
    allFlags?.some((item) => item.key === key && !item.enabled) === true;

  const showMarkets = !isFlagDisabled("market_prices");
  const showWeather = !isFlagDisabled("weather");
  const showQuickRow = !isGlobal && (showMarkets || showWeather);

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await qc.refetchQueries({ queryKey: ["feature-flags"] });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className={`relative flex items-center justify-center px-3.5 py-6 sm:px-6 sm:py-12 ${
        isGlobal
          ? "min-h-[100dvh] bg-slate-50 dark:bg-slate-950"
          : "min-h-[calc(100dvh-10.5rem)] sm:min-h-[70dvh]"
      }`}
    >
      <div className="relative w-full max-w-[356px] sm:max-w-[448px]">
        {/* Soft ambient depth behind the glass surface */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-4 -top-6 h-32 rounded-full opacity-70 blur-3xl dark:opacity-50"
          style={{
            background:
              "radial-gradient(60% 60% at 50% 50%, color-mix(in oklab, var(--color-primary) 20%, transparent), transparent 72%)",
          }}
        />

        {/* Compact, balanced glass surface */}
        <section
          aria-live="polite"
          className="relative overflow-hidden rounded-[24px] border border-slate-900/[0.08] bg-white/86 p-5 shadow-[0_20px_54px_-22px_rgba(15,23,42,0.16),0_4px_14px_-6px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.96)] backdrop-blur-2xl sm:rounded-[28px] sm:p-7 dark:border-white/[0.09] dark:bg-slate-900/78 dark:shadow-[0_24px_64px_-22px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.1)]"
        >
          {/* Specular top rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent dark:via-white/25"
          />

          {/* Compact Focal Header */}
          <div className="flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/12 dark:text-amber-200">
              <span className="size-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
              {statusBadge}
            </span>

            <div className="relative mt-4">
              <div className="grid size-13 place-items-center rounded-[18px] border border-emerald-600/15 bg-gradient-to-b from-emerald-50 to-white text-emerald-700 shadow-[0_10px_24px_-10px_rgba(5,150,105,0.28),inset_0_1px_0_rgba(255,255,255,1)] sm:size-14 sm:rounded-[20px] dark:border-emerald-400/20 dark:from-emerald-500/18 dark:to-emerald-500/6 dark:text-emerald-300 dark:shadow-[0_12px_26px_-10px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.14)]">
                <FeatureGlyph featureKey={flag.key} />
              </div>
              <span
                aria-hidden="true"
                className="absolute -right-1 -bottom-1 grid size-5.5 place-items-center rounded-full border border-white bg-amber-100 text-amber-700 shadow-xs dark:border-slate-900 dark:bg-amber-500/25 dark:text-amber-300"
              >
                {isScheduled ? (
                  <Wrench className="size-3" strokeWidth={2.2} />
                ) : (
                  <PauseCircle className="size-3" strokeWidth={2.2} />
                )}
              </span>
            </div>

            <h1 className="mt-3.5 font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-slate-50">
              {headline}
            </h1>
            <p className="mt-1.5 max-w-[300px] text-[13px] leading-relaxed text-slate-600 sm:max-w-sm sm:text-sm dark:text-slate-300">
              {description}
            </p>
          </div>

          {/* Actions */}
          <div className="mt-5 border-t border-slate-900/[0.07] pt-4 dark:border-white/[0.08]">
            {isGlobal ? (
              <button
                type="button"
                disabled={checking}
                onClick={() => void handleRecheck()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(5,150,105,0.55)] transition-all hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-65 sm:h-12 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
              >
                <RefreshCw
                  className={`size-4 ${checking ? "animate-spin" : ""}`}
                  strokeWidth={2.2}
                />
                <span>{checking ? copy.checking : copy.checkAgain}</span>
              </button>
            ) : (
              <>
                {showQuickRow && (
                  <div
                    className={`grid gap-2.5 ${
                      showMarkets && showWeather ? "grid-cols-2" : "grid-cols-1"
                    }`}
                  >
                    {showMarkets && (
                      <Link
                        to="/crops"
                        className="group flex h-11 items-center justify-center gap-2 rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.03] px-3 text-xs font-semibold text-slate-900 transition-all hover:border-emerald-600/30 hover:bg-emerald-50/75 active:scale-[0.98] sm:h-12 sm:text-[13px] dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-100 dark:hover:border-emerald-400/30 dark:hover:bg-emerald-500/12"
                      >
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                          <Store className="size-4" strokeWidth={2} />
                        </span>
                        <span className="truncate">{copy.marketsLabel}</span>
                      </Link>
                    )}

                    {showWeather && (
                      <Link
                        to="/weather"
                        className="group flex h-11 items-center justify-center gap-2 rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.03] px-3 text-xs font-semibold text-slate-900 transition-all hover:border-sky-600/30 hover:bg-sky-50/75 active:scale-[0.98] sm:h-12 sm:text-[13px] dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-100 dark:hover:border-sky-400/30 dark:hover:bg-sky-500/12"
                      >
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-sky-600/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                          <CloudSun className="size-4" strokeWidth={2} />
                        </span>
                        <span className="truncate">{copy.weatherLabel}</span>
                      </Link>
                    )}
                  </div>
                )}

                <Link
                  to="/home"
                  className={`group flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(5,150,105,0.55)] transition-all hover:bg-emerald-700 active:scale-[0.98] sm:h-12 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400 ${
                    showQuickRow ? "mt-2.5" : ""
                  }`}
                >
                  <Home className="size-4" strokeWidth={2.2} />
                  <span>{copy.goHome}</span>
                  <ArrowRight className="size-4 opacity-80 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Global maintenance gate mounted at the root layout.
 * Pauses all normal user-facing routes when `app_global` is disabled,
 * while strictly bypassing /admin, /auth, and /reset-password.
 */
export function GlobalMaintenanceGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const bypass = isMaintenanceBypassPath(pathname);
  const globalFlag = useFeature(bypass ? null : GLOBAL_MAINTENANCE_KEY);

  if (!bypass && globalFlag && !globalFlag.enabled) {
    return <MaintenanceNotice flag={globalFlag} globalMode />;
  }

  return <>{children}</>;
}
