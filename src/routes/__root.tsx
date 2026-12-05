import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { LangProvider } from "../lib/i18n";
import { SessionProvider } from "../lib/session";
import { LocationProvider } from "../lib/location";
import { ThemeProvider } from "../lib/theme";
import { AuthProvider } from "../lib/auth";
import { SettingsProvider } from "../lib/settings";
import { isNativeAndroidApp } from "../lib/native-notifications";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  DEFAULT_TITLE,
  GOOGLE_SITE_VERIFICATION,
  SITE_NAME,
  buildSiteStructuredData,
} from "../lib/seo";

import { LogoMark, MARKETMITRA_LOGO_SRC, Wordmark } from "@/components/brand";
import { Toaster } from "@/components/ui/sonner";

const LazySystemNotices = lazy(() =>
  import("../components/system-notices").then((mod) => ({
    default: mod.SystemNotices,
  })),
);

const BOOT_SPLASH_CSS = `
html, body {
  margin: 0;
  background-color: #f8fafc;
  overflow-x: clip;
}
#mm-boot-splash {
  position: fixed;
  inset: 0;
  min-height: 100dvh;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: env(safe-area-inset-top, 0px) 24px env(safe-area-inset-bottom, 0px);
  background: rgba(248, 250, 252, 0.76);
  backdrop-filter: blur(28px) saturate(165%);
  -webkit-backdrop-filter: blur(28px) saturate(165%);
  color: #0f172a;
  font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  opacity: 1;
  visibility: visible;
  transform: scale(1);
  transition:
    opacity 300ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 300ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 300ms ease;
  will-change: opacity, transform;
}
#mm-boot-splash[data-ready="true"] {
  opacity: 0;
  visibility: hidden;
  transform: scale(1.028);
  pointer-events: none;
}
.mm-boot-preview {
  position: absolute;
  inset: 0;
  z-index: 0;
  display: flex;
  gap: 20px;
  padding: calc(env(safe-area-inset-top, 0px) + 18px) 18px calc(env(safe-area-inset-bottom, 0px) + 22px);
  filter: blur(14px) saturate(130%);
  transform: scale(1.04);
  opacity: 0.72;
  pointer-events: none;
}
.mm-boot-preview-sidebar {
  display: none;
  width: 248px;
  flex-shrink: 0;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(15, 23, 42, 0.06);
  padding: 20px 16px;
  flex-direction: column;
  gap: 12px;
}
.mm-boot-preview-nav-pill {
  height: 38px;
  border-radius: 14px;
  background: rgba(20, 83, 45, 0.08);
}
.mm-boot-preview-nav-pill.is-active {
  background: rgba(21, 128, 61, 0.22);
}
.mm-boot-preview-main {
  flex: 1;
  min-width: 0;
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.mm-boot-preview-header {
  height: 44px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(15, 23, 42, 0.06);
}
.mm-boot-preview-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
}
.mm-boot-preview-hero {
  height: 184px;
  border-radius: 22px;
  background: linear-gradient(145deg, #14532d 0%, #0e3322 100%);
  opacity: 0.88;
}
.mm-boot-preview-side {
  height: 132px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(15, 23, 42, 0.07);
}
.mm-boot-preview-market {
  height: 220px;
  border-radius: 22px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(236, 253, 245, 0.88) 100%);
  border: 1px solid rgba(15, 23, 42, 0.07);
}
.mm-boot-preview-dock {
  position: absolute;
  left: 50%;
  bottom: max(16px, env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  width: min(360px, calc(100% - 36px));
  height: 62px;
  border-radius: 9999px;
  background: rgba(236, 243, 239, 0.92);
  border: 1px solid rgba(20, 83, 45, 0.12);
}
@media (min-width: 1024px) {
  .mm-boot-preview {
    padding: 20px;
  }
  .mm-boot-preview-sidebar {
    display: flex;
  }
  .mm-boot-preview-grid {
    grid-template-columns: 7fr 5fr;
  }
  .mm-boot-preview-side {
    height: 184px;
  }
  .mm-boot-preview-dock {
    display: none;
  }
}
.mm-boot-veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  background:
    radial-gradient(circle at 50% 42%, rgba(34, 197, 94, 0.16) 0%, rgba(16, 185, 129, 0.07) 36%, transparent 66%),
    radial-gradient(circle at 20% 80%, rgba(21, 128, 61, 0.10) 0%, transparent 48%),
    rgba(255, 255, 255, 0.75);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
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
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.92);
  box-shadow:
    0 24px 60px -18px rgba(15, 23, 42, 0.16),
    0 8px 24px -6px rgba(20, 83, 45, 0.12),
    inset 0 1.5px 0 rgba(255, 255, 255, 1);
  backdrop-filter: blur(20px) saturate(170%);
  -webkit-backdrop-filter: blur(20px) saturate(170%);
  text-align: center;
  animation: mm-boot-enter 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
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
#mm-boot-splash .mm-boot-title {
  margin: 0;
  font-size: clamp(1.5rem, 4.2vw, 1.8rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: #0f172a;
}
#mm-boot-splash .mm-boot-title span > span {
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
  #mm-boot-splash {
    transition: opacity 150ms ease, visibility 150ms ease;
    transform: none;
  }
  #mm-boot-splash[data-ready="true"] {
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
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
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
      { name: "theme-color", content: "#0b2e20" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: SITE_NAME },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { title: DEFAULT_TITLE },
      {
        name: "description",
        content: DEFAULT_DESCRIPTION,
      },
      { name: "author", content: SITE_NAME },
      {
        name: "google-site-verification",
        content: GOOGLE_SITE_VERIFICATION,
      },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "en_IN" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: DEFAULT_TITLE },
      { name: "twitter:title", content: DEFAULT_TITLE },
      { property: "og:description", content: DEFAULT_DESCRIPTION },
      { name: "twitter:description", content: DEFAULT_DESCRIPTION },
      { property: "og:image", content: DEFAULT_OG_IMAGE },
      { name: "twitter:image", content: DEFAULT_OG_IMAGE },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preload", as: "image", href: MARKETMITRA_LOGO_SRC },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://api.open-meteo.com" },
      { rel: "dns-prefetch", href: "https://api.data.gov.in" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&family=Plus+Jakarta+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400;1,600&display=swap",
      },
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

function BootSplash() {
  const [phase, setPhase] = useState<"visible" | "fading" | "gone">("visible");

  useEffect(() => {
    // Dismiss immediately once React hydrates the app shell (no artificial boot wait).
    setPhase("fading");
    const fallbackTimer = window.setTimeout(() => {
      setPhase("gone");
    }, 260);

    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      id="mm-boot-splash"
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
      {/* Stylized blurred app-shell preview softly coming into focus */}
      <div className="mm-boot-preview" aria-hidden="true">
        <div className="mm-boot-preview-sidebar">
          <span className="mm-boot-preview-nav-pill is-active" />
          <span className="mm-boot-preview-nav-pill" />
          <span className="mm-boot-preview-nav-pill" />
          <span className="mm-boot-preview-nav-pill" />
          <span className="mm-boot-preview-nav-pill" />
        </div>
        <div className="mm-boot-preview-main">
          <div className="mm-boot-preview-header" />
          <div className="mm-boot-preview-grid">
            <div className="mm-boot-preview-hero" />
            <div className="mm-boot-preview-side" />
          </div>
          <div className="mm-boot-preview-market" />
        </div>
        <div className="mm-boot-preview-dock" />
      </div>

      {/* Translucent frosted glass veil with emerald ambient glow */}
      <div className="mm-boot-veil" aria-hidden="true" />

      {/* Centered glass brand emblem + kinetic multi-ring & liquid sweep */}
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
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: BOOT_SPLASH_CSS }} />
        <HeadContent />
      </head>
      <body>
        <BootSplash />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    const preventAppUiContextMenu = (event: MouseEvent | PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const selectable = target.closest(
        "input, textarea, [contenteditable='true'], [data-selectable='true']",
      );
      if (selectable) return;

      const textContent = target.closest("p, article, main [data-content]");
      if (
        textContent &&
        !target.closest("a, button, [role='button'], img, picture")
      ) {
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
      "width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover";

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

    document.addEventListener("touchstart", blockPinch, { passive: false });
    document.addEventListener("touchmove", blockPinch, { passive: false });
    document.addEventListener("gesturestart", blockGesture, { passive: false });
    document.addEventListener("gesturechange", blockGesture, { passive: false });

    return () => {
      observer.disconnect();
      document.removeEventListener("touchstart", blockPinch);
      document.removeEventListener("touchmove", blockPinch);
      document.removeEventListener("gesturestart", blockGesture);
      document.removeEventListener("gesturechange", blockGesture);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
      <AuthProvider>
      <SessionProvider>
        <LocationProvider>
        <LangProvider>
        <SettingsProvider>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
          <Suspense fallback={null}>
            <LazySystemNotices />
          </Suspense>
          <Toaster position="top-center" richColors />

        </SettingsProvider>
        </LangProvider>
        </LocationProvider>
      </SessionProvider>
      </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>

  );
}
