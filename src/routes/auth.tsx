import { useCallback, useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail, User as UserIcon } from "lucide-react";
import { LogoMark, Wordmark } from "@/components/brand";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { isCapacitorNative } from "@/lib/capacitor-bridge";
import { useLang } from "@/lib/i18n";
import { getOAuthCallbackUrl, getPostAuthRedirect } from "@/lib/auth-redirect";
import {
  hasLocalSupabaseSession,
  isApkEnvironment,
  notifyNativeReady,
  startNativeGoogleOAuth,
  syncNativeSurface,
  type NativeOAuthCallbackPayload,
} from "@/lib/native-surface";
import { buildPageHead } from "@/lib/seo";

const PENDING_AUTH_REDIRECT_KEY = "marketmitra.auth.post-auth-redirect";

function readPendingAuthRedirect(): string | undefined {
  try {
    return window.sessionStorage.getItem(PENDING_AUTH_REDIRECT_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function clearPendingAuthRedirect(): void {
  try {
    window.sessionStorage.removeItem(PENDING_AUTH_REDIRECT_KEY);
  } catch {
    return;
  }
}

export const Route = createFileRoute("/auth")({
  head: () =>
    buildPageHead({
      title: "Sign in | MarketMitra",
      description:
        "Sign in or create your MarketMitra account to access market prices, farm weather, crop tools, and agricultural schemes.",
      path: "/auth",
      robots: "noindex, follow",
    }),
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search["redirect"] === "string" ? search["redirect"] : undefined,
  }),
  component: AuthPage,
});

function AuthPage() {
  const router = useRouter();
  const { loading: authLoading, user } = useAuth();
  const { redirect } = Route.useSearch();
  const { t } = useLang();
  const hasRedirected = useRef(false);
  const postAuthTarget = getPostAuthRedirect(
    redirect ?? (typeof window === "undefined" ? undefined : readPendingAuthRedirect()),
  );

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [apkReturnUrl] = useState<string | null>(() =>
    typeof window !== "undefined" && !isApkEnvironment()
      ? (window.__mmApkOAuthReturnUrl ?? null)
      : null,
  );

  useEffect(() => {
    syncNativeSurface("app");
  }, []);

  useEffect(() => {
    if (apkReturnUrl || user) return;
    if (authLoading && hasLocalSupabaseSession()) return;
    return notifyNativeReady("app");
  }, [apkReturnUrl, authLoading, user]);

  // Complete Google OAuth handoff returned from Chrome Custom Tabs directly inside the APK WebView.
  useEffect(() => {
    if (typeof window === "undefined" || !isApkEnvironment()) return;

    const completeApkOAuth = async (payload: NativeOAuthCallbackPayload) => {
      setError(null);
      setNotice(null);

      if (payload.error) {
        clearPendingAuthRedirect();
        setBusy(null);
        setError(
          payload.errorDescription ||
            payload.error ||
            "Google sign-in was cancelled. Please try again.",
        );
        return;
      }

      setBusy("google");
      try {
        if (payload.accessToken && payload.refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: payload.accessToken,
            refresh_token: payload.refreshToken,
          });
          if (sessionError) throw sessionError;
        } else if (payload.code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(payload.code);
          if (exchangeError) throw exchangeError;
        } else {
          setBusy(null);
          return;
        }

        if (!hasRedirected.current) {
          hasRedirected.current = true;
          clearPendingAuthRedirect();
          syncNativeSurface("app");
          router.history.replace(postAuthTarget);
        }
      } catch (err) {
        clearPendingAuthRedirect();
        setError(
          err instanceof Error
            ? err.message
            : "Unable to complete Google sign-in. Please try again.",
        );
        setBusy(null);
      }
    };

    const handleOAuthCancelled = () => {
      setBusy((current) => (current === "google" ? null : current));
    };

    window.__mmCompleteApkOAuth = (payload) => {
      void completeApkOAuth(payload);
    };
    window.addEventListener("marketmitra:oauth-cancelled", handleOAuthCancelled);

    return () => {
      if (window.__mmCompleteApkOAuth) {
        delete window.__mmCompleteApkOAuth;
      }
      window.removeEventListener("marketmitra:oauth-cancelled", handleOAuthCancelled);
    };
  }, [postAuthTarget, router]);

  useEffect(() => {
    if (apkReturnUrl || authLoading || !user || hasRedirected.current) return;

    hasRedirected.current = true;
    clearPendingAuthRedirect();
    if (isApkEnvironment()) {
      syncNativeSurface("app");
    }
    router.history.replace(postAuthTarget);
  }, [apkReturnUrl, authLoading, postAuthTarget, router, user]);

  // Never let the Google button stay permanently stuck on "Connecting..." when returning from Chrome
  useEffect(() => {
    if (busy !== "google" || typeof window === "undefined") return;

    let oauthCompleting = false;
    let resumeResetTimer = 0;

    const clearResumeTimer = () => {
      if (resumeResetTimer) {
        window.clearTimeout(resumeResetTimer);
        resumeResetTimer = 0;
      }
    };

    const scheduleResetIfIdle = () => {
      clearResumeTimer();
      resumeResetTimer = window.setTimeout(() => {
        if (!oauthCompleting && !hasRedirected.current) {
          setBusy((current) => (current === "google" ? null : current));
        }
      }, 1600);
    };

    const handleCompleting = () => {
      oauthCompleting = true;
      clearResumeTimer();
    };

    const handleOAuthError = (event: Event) => {
      oauthCompleting = false;
      clearResumeTimer();
      clearPendingAuthRedirect();
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        setError(detail.message);
      }
      setBusy(null);
    };

    const handleOAuthCompleted = () => {
      oauthCompleting = true;
      clearResumeTimer();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        scheduleResetIfIdle();
      }
    };

    const handleFocus = () => {
      scheduleResetIfIdle();
    };

    const safetyTimeout = window.setTimeout(() => {
      if (!oauthCompleting && !hasRedirected.current) {
        setBusy((current) => (current === "google" ? null : current));
      }
    }, 35_000);

    window.addEventListener("marketmitra:oauth-completing", handleCompleting);
    window.addEventListener("marketmitra:oauth-error", handleOAuthError);
    window.addEventListener("marketmitra:oauth-completed", handleOAuthCompleted);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    const capStatePromise = isCapacitorNative()
      ? CapacitorApp.addListener("appStateChange", ({ isActive }) => {
          if (isActive) {
            scheduleResetIfIdle();
          }
        })
      : null;

    return () => {
      clearResumeTimer();
      window.clearTimeout(safetyTimeout);
      window.removeEventListener("marketmitra:oauth-completing", handleCompleting);
      window.removeEventListener("marketmitra:oauth-error", handleOAuthError);
      window.removeEventListener("marketmitra:oauth-completed", handleOAuthCompleted);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      void capStatePromise?.then((h) => h.remove()).catch(() => undefined);
    };
  }, [busy]);

  const google = async () => {
    setError(null);
    setNotice(null);
    setBusy("google");

    try {
      window.sessionStorage.setItem(PENDING_AUTH_REDIRECT_KEY, postAuthTarget);
      const isNativeCap = isCapacitorNative();
      const isApk = isNativeCap || isApkEnvironment();

      const { data, error: googleError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: getOAuthCallbackUrl(window.location.origin, { native: isNativeCap }),
          skipBrowserRedirect: isApk,
        },
      });

      if (googleError) throw googleError;

      if (isApk && data?.url) {
        const launched = startNativeGoogleOAuth(data.url);
        if (!launched) {
          window.location.assign(data.url);
        }
      }
    } catch (err) {
      clearPendingAuthRedirect();
      setError(
        err instanceof Error ? err.message : "Unable to connect to Google. Please try again.",
      );
      setBusy(null);
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError(null);
    setNotice(null);
    setBusy("email");

    try {
      if (!email.trim() || !password) {
        throw new Error("Please enter your email and password.");
      }

      if (mode === "signup") {
        if (!fullName.trim()) {
          throw new Error("Please enter your full name.");
        }

        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
            },
          },
        });

        if (signUpError) {
          throw signUpError;
        }

        setNotice("Account created. Please check your email if confirmation is required.");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInError) {
          throw signInError;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const isSignin = mode === "signin";

  // Zero-rerender GPU 3D tilt handler for the tactile brand emblem (updates CSS variables directly).
  const emblemRef = useRef<HTMLDivElement | null>(null);
  const tiltRafRef = useRef<number>(0);
  const handleTiltMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const emblem = emblemRef.current;
    if (!emblem) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    const rx = (-py * 10).toFixed(2);
    const ry = (px * 10).toFixed(2);
    if (tiltRafRef.current) window.cancelAnimationFrame(tiltRafRef.current);
    tiltRafRef.current = window.requestAnimationFrame(() => {
      emblem.style.setProperty("--auth-rx", `${rx}deg`);
      emblem.style.setProperty("--auth-ry", `${ry}deg`);
    });
  }, []);

  const handleTiltReset = useCallback(() => {
    const emblem = emblemRef.current;
    if (!emblem) return;
    if (tiltRafRef.current) window.cancelAnimationFrame(tiltRafRef.current);
    emblem.style.setProperty("--auth-rx", "0deg");
    emblem.style.setProperty("--auth-ry", "0deg");
  }, []);

  useEffect(() => {
    return () => {
      if (tiltRafRef.current) window.cancelAnimationFrame(tiltRafRef.current);
    };
  }, []);

  if (apkReturnUrl) {
    return (
      <div className="mm-auth-canvas relative flex min-h-[100dvh] items-center justify-center overflow-x-clip px-5 text-[#0F172A] font-['Inter',system-ui,sans-serif] antialiased">
        <div aria-hidden="true" className="mm-auth-grid pointer-events-none absolute inset-0" />
        <div className="mm-auth-glass-card relative z-10 w-full max-w-[360px] rounded-[26px] p-6 text-center">
          <div className="mm-auth-3d-emblem mx-auto flex h-12 w-12 items-center justify-center rounded-2xl">
            <LogoMark priority className="mm-auth-3d-layer-sm size-7" />
          </div>
          <h1 className="mt-5 font-['Plus_Jakarta_Sans',system-ui,sans-serif] text-[22px] font-extrabold tracking-[-0.03em] text-[#0F172A]">
            {t("authReturningTitle")}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#64748B]">{t("authReturningBody")}</p>
          <a
            href={apkReturnUrl}
            className="mm-auth-primary-btn mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 font-['Plus_Jakarta_Sans',system-ui,sans-serif] text-[14.5px] font-semibold text-white hover:bg-[#1E293B]"
          >
            {t("authOpenAppCta")}
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="mm-auth-canvas relative flex min-h-[100dvh] flex-col overflow-x-clip text-[#0F172A] font-['Inter',system-ui,sans-serif] antialiased">
      {/* Subtle pure-white architectural hairline grid */}
      <div aria-hidden="true" className="mm-auth-grid pointer-events-none absolute inset-0" />

      {/* FLOATING FROSTED-GLASS PILL TOP BAR */}
      <header className="relative z-10 mx-auto w-full max-w-[460px] shrink-0 px-4 pt-[max(0.875rem,var(--mm-safe-top,env(safe-area-inset-top,0px)))] sm:px-6 sm:pt-7">
        <div className="mm-auth-pill flex h-12 items-center justify-between rounded-full px-2">
          <Link
            to="/"
            className="mm-auth-tactile-btn inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t("backAction")}</span>
          </Link>

          <Link
            to="/"
            className="inline-flex h-8 items-center gap-2 rounded-full pl-2 pr-3 transition-opacity hover:opacity-80"
          >
            <LogoMark priority className="size-5" />
            <Wordmark className="text-[14.5px]" />
          </Link>
        </div>
      </header>

      {/* CENTERED AUTH STAGE (MOBILE APK + DESKTOP PC) */}
      <main className="relative z-10 mx-auto flex w-full max-w-[460px] flex-1 flex-col items-center justify-center px-4 py-4 sm:px-6 sm:py-8">
        <section
          onPointerMove={handleTiltMove}
          onPointerLeave={handleTiltReset}
          onPointerCancel={handleTiltReset}
          className="mm-auth-glass-card w-full rounded-[26px] p-5 sm:p-8"
        >
          {/* TACTILE 3D BRAND EMBLEM & HEADING */}
          <div className="mb-5 flex flex-col items-start sm:mb-6">
            <div
              ref={emblemRef}
              className="mm-auth-3d-emblem mb-4 flex h-11 w-11 items-center justify-center rounded-[14px] sm:h-12 sm:w-12 sm:rounded-2xl"
            >
              <LogoMark priority className="mm-auth-3d-layer-sm size-6 sm:size-7" />
            </div>

            <h1 className="font-['Plus_Jakarta_Sans',system-ui,sans-serif] text-[24px] font-extrabold leading-[1.15] tracking-[-0.03em] text-[#0F172A] sm:text-[26px]">
              {isSignin ? t("welcome") : t("authCreateAccountHeading")}
            </h1>
            <p className="mt-1 text-[13.5px] leading-5 text-[#64748B]">{t("authSubtitle")}</p>
          </div>

          {/* TACTILE GOOGLE SIGN-IN BUTTON */}
          <button
            type="button"
            onClick={google}
            disabled={busy !== null}
            className="mm-auth-tactile-btn flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200/95 bg-white px-4 font-['Plus_Jakarta_Sans',system-ui,sans-serif] text-[14px] font-semibold text-[#0F172A] hover:border-slate-300 hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-55 sm:h-12"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M21.35 12.23c0-.79-.07-1.55-.2-2.27H12v4.3h5.23a4.47 4.47 0 0 1-1.94 2.93v2.43h3.14c1.84-1.69 2.92-4.18 2.92-7.39Z"
              />
              <path
                fill="#34A853"
                d="M12 21.5c2.63 0 4.84-.87 6.45-2.35l-3.14-2.43c-.87.58-1.98.93-3.31.93-2.54 0-4.7-1.72-5.47-4.03H3.28v2.5A9.75 9.75 0 0 0 12 21.5Z"
              />
              <path
                fill="#FBBC05"
                d="M6.53 13.62A5.86 5.86 0 0 1 6.22 12c0-.56.1-1.11.31-1.62v-2.5H3.28A9.75 9.75 0 0 0 2.25 12c0 1.57.38 3.05 1.03 4.12l3.25-2.5Z"
              />
              <path
                fill="#EA4335"
                d="M12 6.35c1.43 0 2.71.49 3.72 1.45l2.79-2.79C16.84 3.45 14.63 2.5 12 2.5a9.75 9.75 0 0 0-8.72 5.38l3.25 2.5 3.25 2.5C7.3 8.07 9.46 6.35 12 6.35Z"
              />
            </svg>
            <span>{busy === "google" ? t("authConnecting") : t("authContinueGoogle")}</span>
          </button>

          {/* CRISP "OR" DIVIDER */}
          <div className="my-4 flex items-center gap-3.5 sm:my-5">
            <div className="h-px flex-1 bg-slate-200/80" />
            <span className="text-[11.5px] font-medium tracking-wide text-[#94A3B8]">
              {t("authOrDivider")}
            </span>
            <div className="h-px flex-1 bg-slate-200/80" />
          </div>

          {/* EMAIL / PASSWORD FORM */}
          <form onSubmit={submit} className="space-y-3.5">
            {!isSignin && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="mb-1.5 block text-[12.5px] font-semibold text-[#334155]"
                >
                  {t("fullName")}
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    id="auth-full-name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t("authFullNamePlaceholder")}
                    className="h-11 w-full rounded-xl border border-slate-200/95 bg-white/95 pl-10 pr-3.5 text-[14px] text-[#0F172A] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] outline-none transition-colors duration-150 placeholder:text-[#94A3B8] hover:border-slate-300 focus:border-[#14532D] focus:bg-white focus:ring-[3px] focus:ring-[#15803D]/12 sm:h-12"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-[12.5px] font-semibold text-[#334155]"
              >
                {t("email")}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-xl border border-slate-200/95 bg-white/95 pl-10 pr-3.5 text-[14px] text-[#0F172A] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] outline-none transition-colors duration-150 placeholder:text-[#94A3B8] hover:border-slate-300 focus:border-[#14532D] focus:bg-white focus:ring-[3px] focus:ring-[#15803D]/12 sm:h-12"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-[12.5px] font-semibold text-[#334155]"
              >
                {t("authPasswordLabel")}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isSignin ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("authPasswordPlaceholder")}
                  className="h-11 w-full rounded-xl border border-slate-200/95 bg-white/95 pl-10 pr-11 text-[14px] text-[#0F172A] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] outline-none transition-colors duration-150 placeholder:text-[#94A3B8] hover:border-slate-300 focus:border-[#14532D] focus:bg-white focus:ring-[3px] focus:ring-[#15803D]/12 sm:h-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-[#94A3B8] transition-colors hover:bg-slate-100 hover:text-[#334155]"
                  aria-label={showPassword ? t("authHidePassword") : t("authShowPassword")}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] leading-5 text-[#B91C1C]">
                {error}
              </div>
            )}

            {notice && (
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-[13px] leading-5 text-[#047857]">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={busy !== null}
              className="mm-auth-primary-btn mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 font-['Plus_Jakarta_Sans',system-ui,sans-serif] text-[14.5px] font-semibold text-white hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-55 sm:h-12"
            >
              <span>
                {busy === "email"
                  ? isSignin
                    ? t("authSigningIn")
                    : t("authCreatingAccount")
                  : isSignin
                    ? t("authSignInCta")
                    : t("authCreateAccountHeading")}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* MODE TOGGLE */}
          <p className="mt-4 text-center text-[13px] text-[#64748B] sm:mt-5 sm:text-[13.5px]">
            {isSignin ? t("authNewToMarketMitra") : t("authAlreadyHaveAccount")}{" "}
            <button
              type="button"
              onClick={() => {
                setMode(isSignin ? "signup" : "signin");
                setError(null);
                setNotice(null);
              }}
              className="font-['Plus_Jakarta_Sans',system-ui,sans-serif] font-semibold text-[#15803D] underline decoration-[#15803D]/35 underline-offset-4 transition-colors hover:text-[#14532D] hover:decoration-[#14532D]"
            >
              {isSignin ? t("authCreateOneCta") : t("authSignInCta")}
            </button>
          </p>
        </section>

        {/* MINIMAL FOOTER */}
        <footer className="mt-4 flex items-center justify-center gap-3 pb-[max(0.5rem,var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] text-[12px] font-medium text-[#64748B]">
          <Link to="/terms" className="transition-colors hover:text-[#0F172A]">
            {t("authTermsShort")}
          </Link>
          <span aria-hidden="true" className="text-[#CBD5E1]">
            ·
          </span>
          <Link to="/about" className="transition-colors hover:text-[#0F172A]">
            {t("aboutSection")}
          </Link>
        </footer>
      </main>
    </div>
  );
}
