import { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

import { getCacheBustedDownloadUrl, useAndroidRelease } from "@/lib/android-release";
import {
  isAndroidWebViewUA,
  shouldShowAndroidAppDownload,
} from "@/lib/android-app-download-policy";
import { isCapacitorNative } from "@/lib/capacitor-bridge";

type NativeAndroidWindow = Window & { MarketMitraAndroidNotifications?: object };
type StandaloneNavigator = Navigator & { standalone?: boolean };

function isRunningInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    Boolean((window.navigator as StandaloneNavigator).standalone)
  );
}

// In-memory only (not persisted in storage): resets automatically on refresh/new session.
let dismissedInSession = false;

export function AndroidAppDownload({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const release = useAndroidRelease();
  const [showPrompt, setShowPrompt] = useState(false);
  const [dismissed, setDismissed] = useState(() => dismissedInSession);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const standaloneMedia = window.matchMedia("(display-mode: standalone)");
    const update = () => {
      setShowPrompt(
        shouldShowAndroidAppDownload({
          isMobileViewport: media.matches,
          hasNativeBridge:
            Boolean((window as NativeAndroidWindow).MarketMitraAndroidNotifications) ||
            isCapacitorNative(),
          referrer: document.referrer,
          isStandalone: isRunningInstalledApp(),
          isWebView: isAndroidWebViewUA(window.navigator.userAgent || ""),
        }),
      );
    };
    update();
    media.addEventListener("change", update);
    standaloneMedia.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
      standaloneMedia.removeEventListener("change", update);
    };
  }, []);

  if (dismissed || !showPrompt) return null;

  const downloadHref = release?.available
    ? getCacheBustedDownloadUrl(release)
    : "/downloads/MarketMitra.apk";

  return (
    <section
      aria-label="Download the official MarketMitra Android app"
      className={`${compact ? "block" : "block md:hidden"} ${className}`}
    >
      <div className="relative overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.09] via-card to-primary/[0.03] shadow-sm">
        <button
          type="button"
          onClick={() => {
            dismissedInSession = true;
            setDismissed(true);
          }}
          aria-label="Dismiss app download banner"
          className="press absolute right-2.5 top-2.5 z-10 grid size-8 place-items-center rounded-full border border-border/70 bg-background/85 text-muted-foreground shadow-xs backdrop-blur-sm transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        <div className="flex items-start gap-3 p-3.5 pr-12">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Smartphone className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
              Official Android app
            </p>
            <h2 className="mt-0.5 font-display text-base font-black leading-snug text-foreground">
              Get the MarketMitra App
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {release?.versionName
                ? `Android app · Version ${release.versionName}`
                : "Fast native Android app · Direct APK download"}
            </p>
          </div>
        </div>
        <div className="border-t border-primary/10 px-3.5 py-2.5">
          <a
            href={downloadHref}
            download="MarketMitra.apk"
            onClick={() => setStarted(true)}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground press"
          >
            <Download className="size-4" aria-hidden="true" />
            {started ? "Download started" : "Install App (APK)"}
          </a>
          {release?.fileSize && (
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
              APK · {release.fileSize}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
