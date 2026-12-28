import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import {
  attemptStaleChunkReload,
  installGlobalChunkRecovery,
  isStaleChunkError,
} from "../lib/chunk-recovery";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { LangProvider } from "../lib/i18n";
import { SessionProvider } from "../lib/session";
import { LocationProvider } from "../lib/location";
import { ThemeProvider } from "../lib/theme";
import { GlassStyleProvider } from "../components/navigation/NavContext";
import { AuthProvider } from "../lib/auth";
import { SettingsProvider } from "../lib/settings";
import { GlobalMaintenanceGate } from "../lib/features";
import { isNativeAndroidApp } from "../lib/native-notifications";
import { installApkBackHandler } from "../lib/apk-back-navigation";
import {
  installCapacitorApiFetchBridge,
  installCapacitorNativeRuntime,
  isCapacitorNative,
} from "../lib/capacitor-bridge";
import { triggerPagerGoHome } from "../hooks/useTabSwipeNavigation";
import { isDarkSurfacePath, notifyNativeReady, syncNativeSurface } from "../lib/native-surface";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_WIDTH,
  DEFAULT_OG_TITLE,
  DEFAULT_TITLE,
  FOUNDER_NAME,
  GOOGLE_SITE_VERIFICATION,
  SITE_NAME,
  buildSiteStructuredData,
} from "../lib/seo";

import { LogoMark, MARKETMITRA_LOGO_SRC, Wordmark } from "@/components/brand";
import { IosToastHost } from "@/components/ui/IosToast";
import { Toaster } from "@/components/ui/sonner";

const LazySystemNotices = lazy(() =>
  import("../components/system-notices").then((mod) => ({
    default: mod.SystemNotices,
  })),
);

const APK_EARLY_DETECT_SCRIPT = `(function(){try{try{var savedGlass=window.localStorage.getItem("mm_nav_glass");document.documentElement.setAttribute("data-glass",savedGlass==="tinted"?"tinted":"clear");}catch(e){}try{var savedTheme=window.localStorage.getItem("mm.theme");var prefersDark=!savedTheme&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;var isDarkTheme=savedTheme==="midnight"||prefersDark;if(savedTheme){document.documentElement.setAttribute("data-theme",savedTheme);}if(isDarkTheme){document.documentElement.classList.add("dark");document.documentElement.style.backgroundColor="#000000";}else{document.documentElement.style.backgroundColor="#FFFFFF";}}catch(e){}var isApk=Boolean(window.MarketMitraAndroidNotifications||window.MarketMitraAndroidSurface||window.MarketMitraAndroidAuth||(navigator.userAgent&&navigator.userAgent.indexOf("MarketMitraAPK")!==-1));if(isApk){document.documentElement.setAttribute("data-apk","true");}var search=window.location.search||"";var hash=window.location.hash||"";if(!isApk){var params=new URLSearchParams(search);var oauthStart=params.get("apk_oauth_start");if(oauthStart){try{var target=new URL(oauthStart);if(target.protocol==="https:"&&target.hostname.endsWith(".supabase.co")&&target.pathname.indexOf("/auth/v1/authorize")===0){document.documentElement.setAttribute("data-apk-oauth-handoff","true");try{window.sessionStorage.setItem("mm_apk_oauth_pending",String(Date.now()));}catch(e){}document.cookie="mm_apk_oauth_pending=1; Path=/; Max-Age=300; SameSite=Lax; Secure";window.location.replace(target.toString());return;}}catch(e){}}var hasPending=false;try{var ts=Number(window.sessionStorage.getItem("mm_apk_oauth_pending")||"0");if(ts&&Date.now()-ts<600000){hasPending=true;}}catch(e){}if(!hasPending&&document.cookie&&document.cookie.indexOf("mm_apk_oauth_pending=1")!==-1){hasPending=true;}var hasAuthPayload=hash.indexOf("access_token=")!==-1||search.indexOf("code=")!==-1||hash.indexOf("error=")!==-1||search.indexOf("error=")!==-1;if(hasPending&&hasAuthPayload){document.documentElement.setAttribute("data-apk-oauth-handoff","true");try{window.sessionStorage.removeItem("mm_apk_oauth_pending");}catch(e){}document.cookie="mm_apk_oauth_pending=; Path=/; Max-Age=0; SameSite=Lax; Secure";var deepLink="marketmitra://auth-callback"+search+hash;window.__mmApkOAuthReturnUrl=deepLink;window.location.replace(deepLink);return;}}var path=(window.location.pathname||"/").replace(/\\/+$/,"")||"/";var isDarkPath=path==="/"||path==="/reset-password"||path.indexOf("/reset-password/")===0;if(isDarkPath){document.documentElement.setAttribute("data-auth-surface","dark");}else{document.documentElement.removeAttribute("data-auth-surface");}if(window.MarketMitraAndroidSurface&&typeof window.MarketMitraAndroidSurface.setSurface==="function"){window.MarketMitraAndroidSurface.setSurface(isDarkPath?"auth":"app");}}catch(e){}})();`;

const BOOT_SPLASH_CSS = `
:root {
  --mm-safe-top: env(safe-area-inset-top, 0px);
  --mm-safe-bottom: env(safe-area-inset-bottom, 0px);
}
html[data-apk="true"] {
  --mm-safe-top: 0px;
  --mm-safe-bottom: 0px;
}
html, body {
  margin: 0;
  background-color: #ffffff;
  overflow-x: clip;
}
html.dark,
html.dark body {
  background-color: #000000;
  color: #f2f5f3;
}
html[data-auth-surface="dark"],
html[data-auth-surface="dark"] body {
  background-color: #000000 !important;
}
html.dark #mm-launch-splash,
html.dark .mm-launch-splash-surface {
  background: #000000;
  color: #f2f5f3;
}
html.dark .mm-boot-veil {
  background:
    radial-gradient(circle at 50% 42%, rgba(16, 185, 129, 0.14) 0%, rgba(34, 197, 94, 0.04) 40%, transparent 68%);
}
html.dark .mm-boot-card {
  background: #141a17;
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: none;
}
html.dark .mm-boot-emblem {
  background: linear-gradient(145deg, #1c2420 0%, #141a17 100%);
  border-color: rgba(52, 211, 153, 0.22);
  box-shadow: none;
}
html.dark .mm-boot-track-ring {
  border-color: rgba(255, 255, 255, 0.10);
}
html.dark .mm-boot-glow {
  background: radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, rgba(52, 211, 153, 0.06) 52%, transparent 74%);
}
html.dark #mm-launch-splash .mm-boot-title,
html.dark .mm-launch-splash-surface .mm-boot-title {
  color: #f2f5f3;
}
html.dark #mm-launch-splash .mm-boot-title span > span,
html.dark .mm-launch-splash-surface .mm-boot-title span > span {
  color: #34d399;
}
html.dark .mm-boot-progress {
  background: rgba(255, 255, 255, 0.08);
  box-shadow: none;
}
html[data-apk-oauth-handoff="true"] #mm-launch-splash {
  display: none !important;
  animation: none !important;
}
#mm-launch-splash,
.mm-launch-splash-surface {
  position: fixed;
  inset: 0;
  min-height: 100dvh;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: env(safe-area-inset-top, 0px) 24px env(safe-area-inset-bottom, 0px);
  background: #ffffff;
  color: #0f172a;
  font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  opacity: 1;
  visibility: visible;
  transform: scale(1);
  transition:
    opacity 250ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 250ms ease;
  will-change: opacity;
}
#mm-launch-splash[data-ready="true"] {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
.mm-boot-veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  background:
    radial-gradient(circle at 50% 42%, rgba(21, 128, 61, 0.06) 0%, rgba(16, 185, 129, 0.02) 38%, transparent 66%);
  pointer-events: none;
}
.mm-boot-card {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 28px 34px;
  border-radius: 32px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(226, 232, 240, 0.8);
  box-shadow:
    0 24px 60px -18px rgba(15, 23, 42, 0.14),
    0 8px 24px -6px rgba(20, 83, 45, 0.10),
    inset 0 1.5px 0 rgba(255, 255, 255, 1);
  backdrop-filter: blur(20px) saturate(170%);
  -webkit-backdrop-filter: blur(20px) saturate(170%);
  text-align: center;
  animation: mm-boot-enter 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.mm-boot-stage {
  position: relative;
  width: 118px;
  height: 118px;
  display: grid;
  place-items: center;
}
@media (min-width: 640px) {
  .mm-boot-stage {
    width: 126px;
    height: 126px;
  }
}
.mm-boot-glow {
  position: absolute;
  inset: -14px;
  border-radius: 9999px;
  background: radial-gradient(circle, rgba(34, 197, 94, 0.24) 0%, rgba(134, 239, 172, 0.08) 50%, transparent 72%);
  animation: mm-boot-breathe 2.2s ease-in-out infinite;
  pointer-events: none;
}
.mm-boot-track-ring {
  position: absolute;
  inset: 3px;
  border-radius: 9999px;
  border: 1.5px solid rgba(20, 83, 45, 0.10);
  pointer-events: none;
}
.mm-boot-orbit-outer {
  position: absolute;
  inset: -5px;
  border-radius: 9999px;
  background: conic-gradient(
    from 180deg,
    transparent 0deg,
    transparent 230deg,
    rgba(21, 128, 61, 0.18) 295deg,
    rgba(34, 197, 94, 0.45) 345deg,
    transparent 360deg
  );
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px));
  animation: mm-boot-spin 2.05s linear infinite reverse;
  will-change: transform;
  pointer-events: none;
}
.mm-boot-orbit {
  position: absolute;
  inset: 1px;
  border-radius: 9999px;
  background: conic-gradient(
    from 0deg,
    transparent 0deg,
    transparent 205deg,
    rgba(34, 197, 94, 0.35) 265deg,
    #16a34a 322deg,
    #14532d 350deg,
    transparent 360deg
  );
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  animation: mm-boot-spin 1.3s linear infinite;
  will-change: transform;
  pointer-events: none;
}
.mm-boot-ripple {
  position: absolute;
  inset: 8px;
  border-radius: 9999px;
  border: 1px solid rgba(22, 163, 74, 0.34);
  animation: mm-boot-ripple 1.95s cubic-bezier(0.16, 1, 0.3, 1) infinite;
  will-change: transform, opacity;
  pointer-events: none;
}
.mm-boot-emblem {
  position: relative;
  z-index: 1;
  width: 76px;
  height: 76px;
  padding: 5px;
  border-radius: 22px;
  display: grid;
  place-items: center;
  background: linear-gradient(145deg, #ffffff 0%, #f0fdf4 100%);
  border: 1px solid rgba(20, 83, 45, 0.12);
  box-shadow:
    0 14px 32px -10px rgba(20, 83, 45, 0.28),
    0 4px 10px -2px rgba(15, 23, 42, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 1);
}
@media (min-width: 640px) {
  .mm-boot-emblem {
    width: 82px;
    height: 82px;
    border-radius: 24px;
  }
}
.mm-boot-logo {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
#mm-launch-splash .mm-boot-title,
.mm-launch-splash-surface .mm-boot-title {
  margin: 0;
  font-size: clamp(1.5rem, 4.2vw, 1.8rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: #0f172a;
}
#mm-launch-splash .mm-boot-title span > span,
.mm-launch-splash-surface .mm-boot-title span > span {
  color: #15803d;
}
.mm-boot-progress {
  position: relative;
  width: 152px;
  height: 4px;
  border-radius: 9999px;
  background: rgba(20, 83, 45, 0.10);
  box-shadow: inset 0 0 0 1px rgba(20, 83, 45, 0.06);
  overflow: hidden;
}
.mm-boot-progress-bar,
.mm-boot-progress-trail {
  position: absolute;
  inset: 0;
  border-radius: 9999px;
  transform-origin: left center;
  will-change: transform, opacity;
}
.mm-boot-progress-bar {
  background: linear-gradient(90deg, transparent 0%, #16a34a 32%, #15803d 70%, #4ade80 94%, transparent 100%);
  animation: mm-boot-sweep-primary 1.25s cubic-bezier(0.65, 0, 0.35, 1) infinite;
}
.mm-boot-progress-trail {
  background: linear-gradient(90deg, transparent 0%, rgba(22, 163, 74, 0.55) 40%, #86efac 84%, transparent 100%);
  animation: mm-boot-sweep-secondary 1.25s cubic-bezier(0.65, 0, 0.35, 1) 0.52s infinite;
}
@keyframes mm-boot-enter {
  0% {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes mm-boot-spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes mm-boot-breathe {
  0%, 100% {
    opacity: 0.65;
    transform: scale(0.95);
  }
  50% {
    opacity: 1;
    transform: scale(1.06);
  }
}
@keyframes mm-boot-ripple {
  0% {
    opacity: 0.5;
    transform: scale(0.88);
  }
  100% {
    opacity: 0;
    transform: scale(1.26);
  }
}
@keyframes mm-boot-sweep-primary {
  0% {
    transform: translateX(-100%) scaleX(0.32);
    opacity: 0.55;
  }
  45% {
    transform: translateX(16%) scaleX(0.68);
    opacity: 1;
  }
  100% {
    transform: translateX(110%) scaleX(0.35);
    opacity: 0.35;
  }
}
@keyframes mm-boot-sweep-secondary {
  0% {
    transform: translateX(-100%) scaleX(0.22);
    opacity: 0;
  }
  40% {
    transform: translateX(8%) scaleX(0.45);
    opacity: 0.85;
  }
  100% {
    transform: translateX(115%) scaleX(0.2);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  #mm-launch-splash {
    transition: opacity 150ms ease, visibility 150ms ease;
    transform: none;
  }
  #mm-launch-splash[data-ready="true"] {
    transform: none;
  }
  .mm-boot-glow,
  .mm-boot-orbit-outer,
  .mm-boot-orbit,
  .mm-boot-ripple,
  .mm-boot-card,
  .mm-boot-progress-bar,
  .mm-boot-progress-trail {
    animation: none;
  }
  .mm-boot-ripple,
  .mm-boot-orbit-outer {
    display: none;
  }
  .mm-boot-orbit {
    background: rgba(21, 128, 61, 0.25);
  }
  .mm-boot-progress-bar {
    transform: translateX(0) scaleX(0.55);
    opacity: 0.8;
  }
  .mm-boot-progress-trail {
    display: none;
  }
}
`;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  const isChunkError = isStaleChunkError(error);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (isChunkError && attemptStaleChunkReload(error)) {
      setReloading(true);
      return;
    }
    console.error(error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, isChunkError]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {reloading
            ? "Updating MarketMitra…"
            : isChunkError
              ? "A new version is available"
              : "This page didn't load"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {reloading
            ? "Refreshing to load the latest update."
            : isChunkError
              ? "Please reload the page to load the latest app files."
              : "Something went wrong on our end. You can try refreshing or head back home."}
        </p>
        {!reloading && (
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button
              onClick={() => {
                if (isChunkError) {
                  window.location.reload();
                  return;
                }
                router.invalidate();
                reset();
              }}
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {isChunkError ? "Reload page" : "Try again"}
            </button>
            <a
              href="/"
              className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              Go home
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      // Zoom stays enabled and desktop mode in a mobile browser still renders
      // the full desktop layout — nothing is forced.
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#f9fafb" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: SITE_NAME },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: DEFAULT_TITLE },
      {
        name: "description",
        content: DEFAULT_DESCRIPTION,
      },
      { name: "author", content: FOUNDER_NAME },
      {
        name: "google-site-verification",
        content: GOOGLE_SITE_VERIFICATION,
      },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "en_IN" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: DEFAULT_OG_TITLE },
      { name: "twitter:title", content: DEFAULT_OG_TITLE },
      { property: "og:description", content: DEFAULT_DESCRIPTION },
      { name: "twitter:description", content: DEFAULT_DESCRIPTION },
      { property: "og:image", content: DEFAULT_OG_IMAGE },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: DEFAULT_OG_IMAGE_WIDTH },
      { property: "og:image:height", content: DEFAULT_OG_IMAGE_HEIGHT },
      { property: "og:image:alt", content: DEFAULT_OG_IMAGE_ALT },
      { name: "twitter:image", content: DEFAULT_OG_IMAGE },
      { name: "twitter:image:alt", content: DEFAULT_OG_IMAGE_ALT },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preload", as: "image", href: MARKETMITRA_LOGO_SRC },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "shortcut icon", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://api.open-meteo.com" },
      { rel: "dns-prefetch", href: "https://api.data.gov.in" },
    ],

    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(buildSiteStructuredData()),
      },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// Minimum display time for the animated MarketMitra boot loader inside Capacitor Android.
const MIN_SPLASH_MS = 280;
const MAX_CAPACITOR_SPLASH_MS = 2200;
const SPLASH_FADE_MS = 220;
const bootSplashStartedAt = typeof performance !== "undefined" ? performance.now() : Date.now();

function BootSplash() {
  const [phase, setPhase] = useState<"visible" | "fading" | "gone">("visible");
  const routeReady = useRouterState({
    select: (s) => {
      const p = s.location.pathname.replace(/\/+$/, "") || "/";
      return p !== "/" && s.status !== "pending";
    },
  });

  useEffect(() => {
    if (phase !== "visible") return;
    if (document.documentElement.getAttribute("data-apk-oauth-handoff") === "true") {
      setPhase("gone");
      return;
    }

    const startFadeOut = () => {
      setPhase("fading");
    };

    // On web browsers, dismiss smoothly as soon as React hydrates and paints the first frame.
    if (!isCapacitorNative()) {
      let innerRaf = 0;
      const outerRaf = window.requestAnimationFrame(() => {
        innerRaf = window.requestAnimationFrame(startFadeOut);
      });
      return () => {
        window.cancelAnimationFrame(outerRaf);
        if (innerRaf) window.cancelAnimationFrame(innerRaf);
      };
    }

    // Inside Capacitor Android APK, keep our animated MarketMitra boot loader visible
    // until BOTH MIN_SPLASH_MS has elapsed AND the initial route (/home or /auth) has resolved.
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const elapsed = Math.max(0, now - bootSplashStartedAt);
    const remainingMin = Math.max(0, MIN_SPLASH_MS - elapsed);
    const remainingMax = Math.max(0, MAX_CAPACITOR_SPLASH_MS - elapsed);

    if (routeReady) {
      const timer = window.setTimeout(startFadeOut, remainingMin);
      return () => window.clearTimeout(timer);
    }

    const safetyTimer = window.setTimeout(startFadeOut, remainingMax);
    return () => window.clearTimeout(safetyTimer);
  }, [phase, routeReady]);

  useEffect(() => {
    if (phase !== "fading") return;
    const fallbackTimer = window.setTimeout(() => {
      setPhase("gone");
    }, SPLASH_FADE_MS + 40);
    return () => window.clearTimeout(fallbackTimer);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <div
      id="mm-launch-splash"
      data-ready={phase === "fading" ? "true" : "false"}
      aria-hidden={phase === "fading"}
      role="status"
      aria-label="Loading MarketMitra"
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && phase === "fading") {
          setPhase("gone");
        }
      }}
    >
      <div className="mm-boot-veil" aria-hidden="true" />

      <div className="mm-boot-card">
        <div className="mm-boot-stage" aria-hidden="true">
          <span className="mm-boot-glow" />
          <span className="mm-boot-track-ring" />
          <span className="mm-boot-orbit-outer" />
          <span className="mm-boot-orbit" />
          <span className="mm-boot-ripple" />
          <div className="mm-boot-emblem">
            <LogoMark priority className="mm-boot-logo" />
          </div>
        </div>
        <p className="mm-boot-title">
          <Wordmark className="" />
        </p>
        <span className="mm-boot-progress" aria-hidden="true">
          <span className="mm-boot-progress-bar" />
          <span className="mm-boot-progress-trail" />
        </span>
      </div>
    </div>
  );
}

function RootShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const darkSurface = isDarkSurfacePath(pathname);

  return (
    <html lang="en" data-auth-surface={darkSurface ? "dark" : undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APK_EARLY_DETECT_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: BOOT_SPLASH_CSS }} />
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        <BootSplash />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Automatically recover once if a stale Vite deployment chunk fails to load.
  useEffect(() => {
    return installGlobalChunkRecovery();
  }, []);

  // Load web fonts asynchronously after first paint so slow mobile networks never block startup.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const FONT_LINK_ID = "mm-google-fonts";
    if (document.getElementById(FONT_LINK_ID)) return;
    const link = document.createElement("link");
    link.id = FONT_LINK_ID;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap";
    document.head.appendChild(link);
  }, []);

  // Connect Android system back gestures / hardware back key to SPA overlays & router history.
  useEffect(() => {
    installCapacitorApiFetchBridge();
    const cleanupApkBack = installApkBackHandler(router);
    const cleanupCap = installCapacitorNativeRuntime(router, triggerPagerGoHome);
    return () => {
      cleanupApkBack();
      cleanupCap();
    };
  }, [router]);

  // Keep native Android surface matched on public routes without revealing early during /_authenticated auth redirects.
  useEffect(() => {
    const normalized = pathname.replace(/\/+$/, "") || "/";
    if (isDarkSurfacePath(normalized)) {
      syncNativeSurface("auth");
      if (normalized !== "/auth" && !normalized.startsWith("/auth/")) {
        return notifyNativeReady("auth");
      }
      return undefined;
    }
    if (
      normalized === "/about" ||
      normalized === "/terms" ||
      normalized === "/privacy" ||
      normalized === "/agriculture-intelligence" ||
      normalized === "/compare" ||
      normalized === "/markets-guide" ||
      normalized === "/admin"
    ) {
      return notifyNativeReady("app");
    }
    return undefined;
  }, [pathname]);

  const [isOffline, setIsOffline] = useState(false);

  // Automatically refresh active queries once connectivity returns after being offline.
  useEffect(() => {
    const syncNetwork = () => {
      setIsOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    };
    const handleOnline = () => {
      setIsOffline(false);
      void queryClient.refetchQueries({ type: "active" });
    };
    const handleOffline = () => {
      setIsOffline(true);
    };

    syncNetwork();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [queryClient]);

  useEffect(() => {
    const preventAppUiContextMenu = (event: MouseEvent | PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const selectable = target.closest(
        "input, textarea, [contenteditable='true'], [data-selectable='true']",
      );
      if (selectable) return;

      // On mobile APK (< 768px), keep UI cards, headers, and tiles free of browser context menus.
      const isMobileApk =
        window.innerWidth < 768 &&
        (isNativeAndroidApp() || document.documentElement.getAttribute("data-apk") === "true");
      if (isMobileApk) {
        event.preventDefault();
        return;
      }

      const textContent = target.closest("p, article, main [data-content]");
      if (textContent && !target.closest("a, button, [role='button'], img, picture")) {
        return;
      }

      event.preventDefault();
    };

    document.addEventListener("contextmenu", preventAppUiContextMenu);
    return () => document.removeEventListener("contextmenu", preventAppUiContextMenu);
  }, []);

  // Lock pinch-zoom and browser-like zoom strictly inside the installed Android APK.
  // Desktop and mobile web browsers keep normal zoom behavior untouched.
  useEffect(() => {
    if (!isNativeAndroidApp()) return;

    const APK_VIEWPORT =
      "width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no";

    const enforceApkViewport = () => {
      document.documentElement.setAttribute("data-apk", "true");
      let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "viewport";
        document.head.appendChild(meta);
      }
      if (meta.content !== APK_VIEWPORT) {
        meta.content = APK_VIEWPORT;
      }
    };

    enforceApkViewport();

    const observer = new MutationObserver(() => enforceApkViewport());
    observer.observe(document.head, { childList: true, subtree: true, attributes: true });

    const blockPinch = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    };
    const blockGesture = (event: Event) => {
      event.preventDefault();
    };
    const isSelectableTarget = (node: EventTarget | null) => {
      const el = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
      if (!el) return false;
      return Boolean(
        el.closest("input, textarea, [contenteditable='true'], [data-selectable='true']"),
      );
    };
    const blockMobileApkSelect = (event: Event) => {
      if (window.innerWidth >= 768) return;
      if (!isSelectableTarget(event.target)) {
        event.preventDefault();
      }
    };

    document.addEventListener("touchstart", blockPinch, { passive: false });
    document.addEventListener("touchmove", blockPinch, { passive: false });
    document.addEventListener("gesturestart", blockGesture, { passive: false });
    document.addEventListener("gesturechange", blockGesture, { passive: false });
    document.addEventListener("selectstart", blockMobileApkSelect);
    document.addEventListener("dragstart", blockMobileApkSelect);

    return () => {
      observer.disconnect();
      document.removeEventListener("touchstart", blockPinch);
      document.removeEventListener("touchmove", blockPinch);
      document.removeEventListener("gesturestart", blockGesture);
      document.removeEventListener("gesturechange", blockGesture);
      document.removeEventListener("selectstart", blockMobileApkSelect);
      document.removeEventListener("dragstart", blockMobileApkSelect);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <GlassStyleProvider>
          <AuthProvider>
            <SessionProvider>
              <LocationProvider>
                <LangProvider>
                  <SettingsProvider>
                    <GlobalMaintenanceGate>
                      {isOffline && (
                        <div
                          role="status"
                          className="fixed inset-x-0 top-0 z-[95] flex items-center justify-center bg-amber-600/95 px-3 py-1 text-[11.5px] font-medium text-white backdrop-blur-sm"
                        >
                          You’re offline — showing saved data. Auto-retrying when connected.
                        </div>
                      )}
                      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
                      <Outlet />
                      <Suspense fallback={null}>
                        <LazySystemNotices />
                      </Suspense>
                    </GlobalMaintenanceGate>
                    <Toaster />
                    <IosToastHost />
                  </SettingsProvider>
                </LangProvider>
              </LocationProvider>
            </SessionProvider>
          </AuthProvider>
        </GlassStyleProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
