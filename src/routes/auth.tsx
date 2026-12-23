import { useCallback, useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import {
  AuthOtpCodeInput,
  AuthPadlockMedallion,
  type PadlockVisualState,
} from "@/components/auth-neu-widgets";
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
const UNLOCK_ANIMATION_MS = 720;
const UNLOCK_REDUCED_MOTION_MS = 200;

type AuthMode = "signin" | "signup";
type AuthView = "signin" | "signup" | "forgot" | "verify-otp";
type OtpPurpose = "signup" | "recovery";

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

function hasOAuthReturnInUrl(): boolean {
  if (typeof window === "undefined") return false;
  const search = window.location.search ?? "";
  const hash = window.location.hash ?? "";
  return (
    search.includes("code=") || hash.includes("access_token=") || Boolean(readPendingAuthRedirect())
  );
}

function formatAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const lower = raw.toLowerCase();

  if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address using the 6-digit code or link we sent you.";
  }
  if (lower.includes("user already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Switch to Sign In to continue.";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "Please enter a valid email address.";
  }
  if (
    lower.includes("token has expired") ||
    lower.includes("otp") ||
    lower.includes("invalid token")
  ) {
    return "That 6-digit code is invalid or expired. Please check it or request a new code.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many attempts right now. Please wait a moment and try again.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return "Network connection interrupted. Check your internet and try again.";
  }

  return raw || "Something went wrong. Please try again.";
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
  const shouldPlayUnlockRef = useRef(hasOAuthReturnInUrl());
  const unlockTimerRef = useRef<number>(0);

  const postAuthTarget = getPostAuthRedirect(
    redirect ?? (typeof window === "undefined" ? undefined : readPendingAuthRedirect()),
  );

  const [view, setView] = useState<AuthView>("signin");
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"google" | "email" | "otp" | "resend" | null>(null);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const shakeTimerRef = useRef<number>(0);
  const shakeRafRef = useRef<number>(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [apkReturnUrl] = useState<string | null>(() =>
    typeof window !== "undefined" && !isApkEnvironment()
      ? (window.__mmApkOAuthReturnUrl ?? null)
      : null,
  );

  const reportError = useCallback((message: string) => {
    setError(message);
    setShaking(false);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    if (shakeRafRef.current) window.cancelAnimationFrame(shakeRafRef.current);
    shakeRafRef.current = window.requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => {
        setShaking(false);
      }, 380);
    });
  }, []);

  const triggerUnlockAndNavigate = useCallback(
    (targetPath: string) => {
      if (hasRedirected.current) return;
      hasRedirected.current = true;
      clearPendingAuthRedirect();
      setError(null);
      setNotice(null);
      setBusy(null);
      setVerified(true);

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const delayMs = prefersReduced ? UNLOCK_REDUCED_MOTION_MS : UNLOCK_ANIMATION_MS;

      if (unlockTimerRef.current) {
        window.clearTimeout(unlockTimerRef.current);
      }
      unlockTimerRef.current = window.setTimeout(() => {
        if (isApkEnvironment()) {
          syncNativeSurface("app");
        }
        router.history.replace(targetPath);
      }, delayMs);
    },
    [router],
  );

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) {
        window.clearTimeout(unlockTimerRef.current);
      }
      if (shakeTimerRef.current) {
        window.clearTimeout(shakeTimerRef.current);
      }
      if (shakeRafRef.current) {
        window.cancelAnimationFrame(shakeRafRef.current);
      }
    };
  }, []);

  // Keep native Android status bar colors matched cleanly to active light/dark theme.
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
        reportError(
          payload.errorDescription ||
            payload.error ||
            "Google sign-in was cancelled. Please try again.",
        );
        return;
      }

      shouldPlayUnlockRef.current = true;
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

        triggerUnlockAndNavigate(postAuthTarget);
      } catch (err) {
        clearPendingAuthRedirect();
        reportError(formatAuthError(err));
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
  }, [postAuthTarget, reportError, triggerUnlockAndNavigate]);

  // Returning logged-in users go directly to /home with zero friction;
  // freshly authenticated users play the snappy unlock animation before navigating.
  useEffect(() => {
    if (apkReturnUrl || authLoading || !user || hasRedirected.current) return;

    if (shouldPlayUnlockRef.current) {
      const target =
        view === "verify-otp" && otpPurpose === "recovery" ? "/reset-password" : postAuthTarget;
      triggerUnlockAndNavigate(target);
      return;
    }

    hasRedirected.current = true;
    clearPendingAuthRedirect();
    if (isApkEnvironment()) {
      syncNativeSurface("app");
    }
    router.history.replace(postAuthTarget);
  }, [
    apkReturnUrl,
    authLoading,
    otpPurpose,
    postAuthTarget,
    router,
    triggerUnlockAndNavigate,
    user,
    view,
  ]);

  // Never let the Google button stay permanently stuck on "Connecting..." when returning from Chrome.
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
      shouldPlayUnlockRef.current = true;
      clearResumeTimer();
    };

    const handleOAuthError = (event: Event) => {
      oauthCompleting = false;
      clearResumeTimer();
      clearPendingAuthRedirect();
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        reportError(formatAuthError(detail.message));
      }
      setBusy(null);
    };

    const handleOAuthCompleted = () => {
      oauthCompleting = true;
      shouldPlayUnlockRef.current = true;
      setVerified(true);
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
  }, [busy, reportError]);

  const google = async () => {
    setError(null);
    setNotice(null);
    shouldPlayUnlockRef.current = true;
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
      reportError(formatAuthError(err));
      setBusy(null);
    }
  };

  const submitCredentials = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (verified) return;

    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      reportError("Please enter a valid email address.");
      return;
    }

    if (!password) {
      reportError("Please enter your password.");
      return;
    }

    if (view === "signup" && !fullName.trim()) {
      reportError("Please enter your full name.");
      return;
    }

    shouldPlayUnlockRef.current = true;
    setBusy("email");

    try {
      if (view === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
            },
          },
        });

        if (signUpError) throw signUpError;

        if (data.session) {
          triggerUnlockAndNavigate(postAuthTarget);
          return;
        }

        // Email confirmation required -> move cleanly to the 6-box tactile verification code step.
        setOtpPurpose("signup");
        setOtpCode("");
        setView("verify-otp");
        setNotice("Check your email for a 6-digit verification code or confirmation link.");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (signInError) throw signInError;

        triggerUnlockAndNavigate(postAuthTarget);
      }
    } catch (err) {
      reportError(formatAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const submitForgot = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      reportError("Enter the email address linked to your MarketMitra account.");
      return;
    }

    setBusy("email");
    try {
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        cleanEmail,
        redirectTo ? { redirectTo } : undefined,
      );
      if (resetError) throw resetError;

      setOtpPurpose("recovery");
      setOtpCode("");
      setView("verify-otp");
      setNotice("Recovery instructions sent. Enter the 6-digit code below or tap the email link.");
    } catch (err) {
      reportError(formatAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const submitOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (verified) return;
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    const cleanCode = otpCode.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      reportError("Please enter all 6 digits from your email.");
      return;
    }

    shouldPlayUnlockRef.current = true;
    setBusy("otp");
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: otpPurpose,
      });
      if (verifyError) throw verifyError;

      triggerUnlockAndNavigate(otpPurpose === "recovery" ? "/reset-password" : postAuthTarget);
    } catch (err) {
      reportError(formatAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const resendOtp = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || busy !== null) return;

    setError(null);
    setNotice(null);
    setBusy("resend");
    try {
      if (otpPurpose === "recovery") {
        const redirectTo =
          typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          redirectTo ? { redirectTo } : undefined,
        );
        if (resetError) throw resetError;
      } else {
        const { error: resendError } = await supabase.auth.resend({
          type: "signup",
          email: cleanEmail,
        });
        if (resendError) throw resendError;
      }
      setNotice("A fresh verification code has been sent to your email.");
    } catch (err) {
      reportError(formatAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const switchAuthMode = (nextMode: AuthMode) => {
    if (verified) return;
    setView(nextMode);
    setError(null);
    setNotice(null);
  };

  // Smoothly keep focused inputs visible when Android's soft keyboard slides open.
  const handleMobileInputFocus = useCallback((event: React.FocusEvent<HTMLInputElement>) => {
    if (typeof window === "undefined" || window.innerWidth >= 768) return;
    const target = event.currentTarget;
    window.setTimeout(() => {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 240);
  }, []);

  // Zero-rerender GPU 3D tilt handler for desktop padlock medallion.
  const emblemRef = useRef<HTMLDivElement | null>(null);
  const tiltRafRef = useRef<number>(0);
  const handleTiltMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return;
    const emblem = emblemRef.current;
    if (!emblem) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    const rx = (-py * 8).toFixed(2);
    const ry = (px * 8).toFixed(2);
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

  const padlockState: PadlockVisualState = verified
    ? "verified"
    : error
      ? "error"
      : busy !== null
        ? "busy"
        : "locked";

  const isSignin = view === "signin";
  const isSignup = view === "signup";
  const isForgot = view === "forgot";
  const isOtp = view === "verify-otp";

  const headingText = isSignin
    ? "Welcome back"
    : isSignup
      ? "Welcome to MarketMitra"
      : isForgot
        ? "Reset password"
        : otpPurpose === "recovery"
          ? "Enter reset code"
          : "Verify your email";

  const eyebrowText = isForgot ? "ACCOUNT RECOVERY" : isOtp ? "VERIFICATION" : "AUTHENTICATION";

  if (apkReturnUrl) {
    return (
      <div className="mm-auth-canvas relative flex min-h-[100dvh] items-center justify-center overflow-x-clip px-4 text-slate-900 antialiased dark:text-[#F2F5F3]">
        <div aria-hidden="true" className="mm-auth-grid pointer-events-none absolute inset-0" />
        <div className="mm-auth-neu-card relative z-10 w-full max-w-[380px] rounded-[28px] p-6 text-center">
          <div className="flex justify-center">
            <AuthPadlockMedallion state="verified" size="mobile" />
          </div>
          <h1 className="mt-5 font-display text-[22px] font-extrabold tracking-[-0.03em] text-slate-900 dark:text-[#F2F5F3]">
            {t("authReturningTitle")}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-[#9AA8A0]">
            {t("authReturningBody")}
          </p>
          <a
            href={apkReturnUrl}
            className="mm-auth-primary-btn mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-display text-[14.5px] font-semibold text-white"
          >
            {t("authOpenAppCta")}
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="mm-auth-canvas relative flex min-h-[100dvh] flex-col overflow-x-clip text-slate-900 antialiased dark:text-[#F2F5F3]">
      {/* Subtle architectural hairline grid */}
      <div aria-hidden="true" className="mm-auth-grid pointer-events-none absolute inset-0" />

      {/* COMPACT TOP NAVIGATION BAR */}
      <header className="relative z-10 mx-auto w-full max-w-[880px] shrink-0 px-4 pt-[max(0.75rem,var(--mm-safe-top,env(safe-area-inset-top,0px)))] md:px-6 md:pt-7">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="mm-auth-tactile-btn inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-slate-700 hover:text-slate-950 dark:text-[#D1DDD6] dark:hover:text-white"
          >
            <ArrowLeft className="size-3.5" />
            <span>{t("backAction")}</span>
          </Link>

          <span className="mm-auth-pill inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-600 dark:text-[#A6B8AE] md:hidden">
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                verified ? "bg-emerald-500" : "bg-emerald-500/80"
              }`}
            />
            <span>SECURE ACCESS</span>
          </span>

          <Link
            to="/"
            className="mm-auth-pill hidden h-9 items-center gap-2 rounded-full pl-2.5 pr-3.5 transition-opacity hover:opacity-85 md:inline-flex"
          >
            <LogoMark priority className="size-5" />
            <Wordmark className="text-[14.5px]" />
          </Link>
        </div>
      </header>

      {/* MAIN AUTH STAGE */}
      <main className="relative z-10 mx-auto flex w-full max-w-[880px] flex-1 flex-col items-center justify-center px-4 pt-3 pb-[max(1.25rem,var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] md:px-6 md:py-8">
        {/* MOBILE COMPACT 3D PADLOCK MEDALLION + WORDMARK (< 768px) */}
        <div className="mb-3.5 flex flex-col items-center text-center md:hidden">
          <AuthPadlockMedallion state={padlockState} size="mobile" />
          <div className="mt-2.5 flex items-center gap-2">
            <LogoMark priority className="size-5" />
            <Wordmark className="text-[17px]" />
          </div>
          {verified && (
            <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-600 dark:text-emerald-400">
              <Check className="size-3.5" strokeWidth={2.8} />
              <span>Access verified</span>
            </p>
          )}
        </div>

        {/* OUTER 3D NEUMORPHIC CONTAINER (2-Column Split on Desktop >= 768px, Elevated Card on Mobile) */}
        <section
          onPointerMove={handleTiltMove}
          onPointerLeave={handleTiltReset}
          onPointerCancel={handleTiltReset}
          onAnimationEnd={() => setShaking(false)}
          className={`mm-auth-neu-card w-full max-w-[440px] overflow-hidden rounded-[26px] md:grid md:max-w-[880px] md:grid-cols-[44%_56%] md:rounded-[32px] ${
            shaking ? "mm-auth-shake" : ""
          }`}
        >
          {/* DESKTOP LEFT HERO PANEL (~44%) */}
          <aside className="mm-auth-neu-hero hidden flex-col justify-between p-8 md:flex lg:p-10">
            {/* Brand + Category Badge */}
            <div>
              <div className="inline-flex items-center gap-2.5">
                <span className="mm-auth-tactile-btn grid size-10 place-items-center rounded-[13px]">
                  <LogoMark priority className="size-6" />
                </span>
                <Wordmark className="text-[18px]" />
              </div>

              <div className="mt-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/20 bg-emerald-500/[0.08] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
                  <ShieldCheck className="size-3.5 shrink-0" />
                  <span>AGRICULTURE INTELLIGENCE</span>
                </span>
              </div>
            </div>

            {/* Centerpiece 3D Raised Padlock Tile */}
            <div className="my-8 flex flex-col items-center justify-center text-center">
              <AuthPadlockMedallion state={padlockState} size="desktop" tiltRef={emblemRef} />
              <p
                className={`mt-6 text-[12.5px] font-semibold tracking-tight transition-colors duration-200 ${
                  verified
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-500 dark:text-[#9AA8A0]"
                }`}
              >
                {verified
                  ? "Access verified — opening workspace…"
                  : busy === "google"
                    ? "Verifying Google session…"
                    : "Your markets, weather & Mitra AI"}
              </p>
            </div>

            {/* Bottom Status Row */}
            <div className="flex items-center justify-between border-t border-slate-200/75 pt-4 text-[11px] font-semibold tracking-[0.12em] text-slate-500 dark:border-white/[0.08] dark:text-[#9AA8A0]">
              <span className="uppercase">SECURE ACCESS</span>
              <span className="inline-flex items-center gap-1.5 tracking-normal text-slate-600 dark:text-[#C5D3CB]">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]"
                />
                <span>System Protected</span>
              </span>
            </div>
          </aside>

          {/* RIGHT AUTH FORM PANEL (~56% desktop, full-width mobile) */}
          <div className="p-5 sm:p-6 md:p-8 lg:p-10">
            {/* Eyebrow + Segmented Mode Toggle (Sign In | Sign Up) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-[#8FA197]">
                {eyebrowText}
              </span>

              {isSignin || isSignup ? (
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="mm-auth-neu-segment inline-grid grid-cols-2 rounded-full p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSignin}
                    disabled={verified}
                    onClick={() => switchAuthMode("signin")}
                    className={`rounded-full px-3 py-1 text-[12px] font-bold transition-all duration-150 ${
                      isSignin
                        ? "mm-auth-neu-segment-active"
                        : "text-slate-500 hover:text-slate-800 dark:text-[#9AA8A0] dark:hover:text-[#E5ECE8]"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSignup}
                    disabled={verified}
                    onClick={() => switchAuthMode("signup")}
                    className={`rounded-full px-3 py-1 text-[12px] font-bold transition-all duration-150 ${
                      isSignup
                        ? "mm-auth-neu-segment-active"
                        : "text-slate-500 hover:text-slate-800 dark:text-[#9AA8A0] dark:hover:text-[#E5ECE8]"
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setView("signin");
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-emerald-700 transition-colors hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>Sign In</span>
                </button>
              )}
            </div>

            {/* Heading + Calm Subtitle */}
            <div className="mt-3">
              <h1 className="font-display text-[23px] font-extrabold leading-[1.15] tracking-[-0.03em] text-slate-900 dark:text-[#F2F5F3] sm:text-[26px]">
                {headingText}
              </h1>
              <p className="mt-1.5 text-[13.5px] leading-5 text-slate-500 dark:text-[#9AA8A0]">
                {isForgot
                  ? "We'll send a 6-digit recovery code and reset link to your email."
                  : isOtp
                    ? `Enter the 6-digit code sent to ${email.trim() || "your email"}.`
                    : "Access live APMC rates, spray windows & Mitra AI."}
              </p>
            </div>

            {/* SIGN IN / SIGN UP VIEW */}
            {(isSignin || isSignup) && (
              <>
                {/* Primary 1-tap Tactile 3D Google Sign-In */}
                <button
                  type="button"
                  onClick={google}
                  disabled={busy !== null || verified}
                  className="mm-auth-tactile-btn mt-5 flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl px-4 font-display text-[14px] font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:text-[#F2F5F3]"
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

                {/* Thin Divider */}
                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200/90 dark:bg-white/[0.08]" />
                  <span className="text-[11.5px] font-medium text-slate-400 dark:text-[#7E8F85]">
                    or continue with email
                  </span>
                  <div className="h-px flex-1 bg-slate-200/90 dark:bg-white/[0.08]" />
                </div>

                {/* Recessed 3D Email + Password Form (any password length supported) */}
                <form onSubmit={submitCredentials} className="space-y-3.5" noValidate>
                  {isSignup && (
                    <div>
                      <label
                        htmlFor="auth-full-name"
                        className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-[#B4C4BB]"
                      >
                        {t("fullName")}
                      </label>
                      <div className="relative">
                        <UserIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-[#7E8F85]" />
                        <input
                          id="auth-full-name"
                          autoComplete="name"
                          disabled={busy !== null || verified}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          onFocus={handleMobileInputFocus}
                          placeholder={t("authFullNamePlaceholder")}
                          className="mm-auth-neu-input min-h-12 w-full rounded-2xl pl-10 pr-4 text-[14.5px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-[#F2F5F3] dark:placeholder:text-[#66776E]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-[#B4C4BB]"
                    >
                      {t("email")}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-[#7E8F85]" />
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        disabled={busy !== null || verified}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        onFocus={handleMobileInputFocus}
                        placeholder="you@example.com"
                        className="mm-auth-neu-input min-h-12 w-full rounded-2xl pl-10 pr-4 text-[14.5px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-[#F2F5F3] dark:placeholder:text-[#66776E]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-[#B4C4BB]"
                    >
                      {t("authPasswordLabel")}
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-[#7E8F85]" />
                      <input
                        id="auth-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={isSignin ? "current-password" : "new-password"}
                        disabled={busy !== null || verified}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onFocus={handleMobileInputFocus}
                        placeholder={t("authPasswordPlaceholder")}
                        className="mm-auth-neu-input min-h-12 w-full rounded-2xl pl-10 pr-12 text-[14.5px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-[#F2F5F3] dark:placeholder:text-[#66776E]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 dark:text-[#7E8F85] dark:hover:bg-white/[0.06] dark:hover:text-[#E2ECE6]"
                        aria-label={showPassword ? t("authHidePassword") : t("authShowPassword")}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-rose-200/90 bg-rose-50/90 px-3.5 py-2.5 text-[13px] font-medium leading-5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {error}
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="rounded-2xl border border-emerald-200/90 bg-emerald-50/90 px-3.5 py-2.5 text-[13px] font-medium leading-5 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                    >
                      {notice}
                    </div>
                  )}

                  {/* Stationary Tactile 3D Emerald CTA */}
                  <button
                    type="submit"
                    disabled={busy !== null || verified}
                    className={`mm-auth-primary-btn mt-1 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-display text-[14px] font-bold uppercase tracking-[0.08em] text-white disabled:cursor-not-allowed ${
                      verified ? "mm-auth-primary-btn-verified opacity-100" : "disabled:opacity-60"
                    }`}
                  >
                    {verified ? (
                      <>
                        <Check className="size-4" strokeWidth={3} />
                        <span>Access verified</span>
                      </>
                    ) : (
                      <>
                        <span>
                          {busy === "email"
                            ? isSignin
                              ? t("authSigningIn")
                              : t("authCreatingAccount")
                            : isSignin
                              ? "SIGN IN"
                              : "CREATE ACCOUNT"}
                        </span>
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </form>

                {/* Bottom Bar: Verification Caption + FORGOT? */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-3.5 text-[12px] dark:border-white/[0.07]">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-[#8FA197]">
                    <span
                      aria-hidden="true"
                      className="size-1.5 rounded-full bg-emerald-500 md:hidden"
                    />
                    <span className="hidden md:inline">Protected by secure verification</span>
                    <span className="md:hidden">System Protected</span>
                  </span>

                  {isSignin ? (
                    <button
                      type="button"
                      disabled={busy !== null || verified}
                      onClick={() => {
                        setView("forgot");
                        setError(null);
                        setNotice(null);
                      }}
                      className="font-display text-[11.5px] font-bold uppercase tracking-[0.12em] text-emerald-700 transition-colors hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                    >
                      FORGOT?
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy !== null || verified}
                      onClick={() => switchAuthMode("signin")}
                      className="font-display text-[11.5px] font-bold uppercase tracking-[0.1em] text-emerald-700 transition-colors hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                    >
                      SIGN IN
                    </button>
                  )}
                </div>
              </>
            )}

            {/* FORGOT PASSWORD STEP */}
            {isForgot && (
              <form onSubmit={submitForgot} className="mt-5 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="auth-forgot-email"
                    className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-[#B4C4BB]"
                  >
                    {t("email")}
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-[#7E8F85]" />
                    <input
                      id="auth-forgot-email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      disabled={busy !== null}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onFocus={handleMobileInputFocus}
                      placeholder="you@example.com"
                      className="mm-auth-neu-input min-h-12 w-full rounded-2xl pl-10 pr-4 text-[14.5px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-[#F2F5F3] dark:placeholder:text-[#66776E]"
                    />
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200/90 bg-rose-50/90 px-3.5 py-2.5 text-[13px] font-medium leading-5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy !== null}
                  className="mm-auth-primary-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-display text-[14px] font-bold uppercase tracking-[0.08em] text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>{busy === "email" ? "SENDING…" : "SEND RESET CODE"}</span>
                  <ArrowRight className="size-4" />
                </button>
              </form>
            )}

            {/* 6-DIGIT TACTILE INSET OTP VERIFICATION STEP (Sign-up Confirmation & Recovery) */}
            {isOtp && (
              <form onSubmit={submitOtp} className="mt-5 space-y-4" noValidate>
                <AuthOtpCodeInput
                  value={otpCode}
                  onChange={setOtpCode}
                  disabled={busy !== null || verified}
                  onInputFocus={handleMobileInputFocus}
                />

                {error && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200/90 bg-rose-50/90 px-3.5 py-2.5 text-[13px] font-medium leading-5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {error}
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-200/90 bg-emerald-50/90 px-3.5 py-2.5 text-[13px] font-medium leading-5 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                  >
                    {notice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy !== null || verified || otpCode.length < 6}
                  className={`mm-auth-primary-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-display text-[14px] font-bold uppercase tracking-[0.08em] text-white disabled:cursor-not-allowed ${
                    verified ? "mm-auth-primary-btn-verified opacity-100" : "disabled:opacity-60"
                  }`}
                >
                  {verified ? (
                    <>
                      <Check className="size-4" strokeWidth={3} />
                      <span>Access verified</span>
                    </>
                  ) : (
                    <>
                      <span>{busy === "otp" ? "VERIFYING…" : "VERIFY CODE"}</span>
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between pt-1 text-[12px]">
                  <button
                    type="button"
                    disabled={busy !== null || verified}
                    onClick={resendOtp}
                    className="font-semibold text-emerald-700 transition-colors hover:text-emerald-800 disabled:opacity-50 dark:text-emerald-400 dark:hover:text-emerald-300"
                  >
                    {busy === "resend" ? "Sending…" : "Resend code"}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null || verified}
                    onClick={() => {
                      setView("signin");
                      setError(null);
                      setNotice(null);
                    }}
                    className="font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* MINIMAL LEGAL FOOTER */}
        <footer className="mt-4 flex items-center justify-center gap-3 text-[12px] font-medium text-slate-500 dark:text-[#8FA197]">
          <Link
            to="/terms"
            className="transition-colors hover:text-slate-900 dark:hover:text-white"
          >
            {t("authTermsShort")}
          </Link>
          <span aria-hidden="true" className="text-slate-300 dark:text-white/20">
            ·
          </span>
          <Link
            to="/about"
            className="transition-colors hover:text-slate-900 dark:hover:text-white"
          >
            {t("aboutSection")}
          </Link>
        </footer>
      </main>
    </div>
  );
}
