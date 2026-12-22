import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import field from "@/assets/field.jpg";
import fieldWebp from "@/assets/field.webp";
import { LogoMark } from "@/components/brand";
import { isCapacitorNative } from "@/lib/capacitor-bridge";
import { useLang } from "@/lib/i18n";
import { hasLocalSupabaseSession, isApkEnvironment } from "@/lib/native-surface";
import {
  APK_DOWNLOAD_PATH,
  buildPageHead,
  buildSoftwareApplicationJsonLd,
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_TITLE,
  DEFAULT_TITLE,
  FOUNDER_NAME,
  FOUNDER_URL,
  jsonLdScript,
  VIONLY_AI_CANONICAL_URL,
  VIONLY_AI_NAME,
} from "@/lib/seo";
import { ArrowRight, BarChart3, CloudSun, Download, Landmark, Sparkles } from "lucide-react";

function isInstalledMobileApp(): boolean {
  return isCapacitorNative() || isApkEnvironment();
}

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (isInstalledMobileApp()) {
      throw redirect({
        to: hasLocalSupabaseSession() ? "/home" : "/auth",
        replace: true,
      });
    }
  },
  head: () =>
    buildPageHead({
      title: DEFAULT_TITLE,
      ogTitle: DEFAULT_OG_TITLE,
      description: DEFAULT_DESCRIPTION,
      path: "/",
      scripts: [jsonLdScript(buildSoftwareApplicationJsonLd())],
    }),
  component: Splash,
});

function Splash() {
  const { t } = useLang();
  const router = useRouter();
  const installedApp = isInstalledMobileApp();

  useEffect(() => {
    if (!installedApp) return;
    void router.navigate({
      to: hasLocalSupabaseSession() ? "/home" : "/auth",
      replace: true,
    });
  }, [installedApp, router]);

  if (installedApp) {
    return null;
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[oklch(0.16_0.022_160)]">
      <picture>
        <source srcSet={fieldWebp} type="image/webp" />
        <img
          src={field}
          alt="Indian agricultural crop field at sunrise"
          width={1024}
          height={1280}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 size-full object-cover opacity-40"
        />
      </picture>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,oklch(0.16_0.022_160/0.65)_0%,oklch(0.14_0.02_160/0.92)_60%,oklch(0.13_0.02_160)_100%)]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col items-center justify-center px-7 py-10 text-center lg:max-w-5xl lg:items-start lg:px-10 lg:text-left">
        <div className="relative animate-rise">
          <span className="absolute inset-0 -z-10 animate-breathe rounded-full bg-primary/35 blur-3xl" />
          <div className="grid size-24 place-items-center rounded-[2rem] bg-[oklch(1_0_0/0.08)] ring-1 ring-[oklch(1_0_0/0.16)] backdrop-blur-xl lg:size-28">
            <LogoMark className="size-14 lg:size-16" />
          </div>
        </div>

        <span className="animate-rise mt-6 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/12 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Agriculture Intelligence Platform · India
        </span>

        <h1
          className="animate-rise mt-4 font-display text-4xl font-extrabold text-[oklch(0.98_0.01_140)] lg:text-6xl"
          style={{ animationDelay: "80ms" }}
        >
          Market<span className="text-primary-glow">Mitra</span>
          <span className="mt-2 block text-xl font-bold text-[oklch(0.92_0.02_145)] lg:text-3xl">
            Agriculture Intelligence for Best Market, Weather &amp; Crop Decisions
          </span>
        </h1>
        <p
          className="animate-rise mt-3 max-w-xl text-base font-medium text-[oklch(0.88_0.02_145)] lg:text-xl"
          style={{ animationDelay: "160ms" }}
        >
          {t("tagline")}
        </p>
        <p
          className="animate-rise mt-3 max-w-2xl text-sm leading-relaxed text-[oklch(0.82_0.02_145)] lg:text-base"
          style={{ animationDelay: "200ms" }}
        >
          MarketMitra is an Indian agriculture and APMC crop market intelligence platform — not a
          generic chatbot or stock-market tool. Compare official Agmarknet rates with transport
          deducted for real Net in Hand profit, check 24-hour weather spray windows, diagnose crop
          issues from photos, explore government schemes, and share farm equipment via Mitra Link in
          English, मराठी, and हिंदी.
        </p>

        <div
          className="animate-rise mt-9 flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto"
          style={{ animationDelay: "240ms" }}
        >
          <Link
            to="/home"
            className="press sheen-on-hover grad-primary flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-7 text-base font-bold text-primary-foreground shadow-[var(--shadow-float)] sm:w-auto"
          >
            {t("getStarted")}
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>

          <Link
            to="/agriculture-intelligence"
            className="glass-dark press flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-6 text-sm font-bold text-[oklch(0.96_0.01_140)] transition-colors hover:bg-white/15 sm:w-auto"
          >
            Explore Agriculture Intelligence
          </Link>

          <a
            href={APK_DOWNLOAD_PATH}
            download="MarketMitra.apk"
            className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-950/50 px-5 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/60 sm:w-auto"
          >
            <Download className="size-4" aria-hidden="true" />
            Android App
          </a>
        </div>

        <h2
          className="animate-rise mt-12 w-full text-left font-display text-lg font-bold text-[oklch(0.95_0.01_140)] lg:text-2xl"
          style={{ animationDelay: "300ms" }}
        >
          Decision-first farming intelligence in one platform
        </h2>

        <div
          className="animate-rise mt-4 grid w-full grid-cols-1 gap-4 sm:grid-cols-3"
          style={{ animationDelay: "320ms" }}
        >
          <Highlight
            icon={<BarChart3 className="size-5 text-primary-glow" aria-hidden="true" />}
            title="Net in Hand APMC comparison"
            body="Official Agmarknet min, modal, and max rates with transport deduction, unit switcher, and 2× price outlier sanity guard."
          />
          <Highlight
            icon={<CloudSun className="size-5 text-primary-glow" aria-hidden="true" />}
            title="24-hour weather spray window"
            body="GPS-based rain risk, wind speed, temperature, and spraying readiness powered by Open-Meteo."
          />
          <Highlight
            icon={<Landmark className="size-5 text-primary-glow" aria-hidden="true" />}
            title="Crop diagnosis, schemes & Mitra Link"
            body="Photo disease checks with 15L pump safety guidance, live multilingual voice, government schemes, and equipment sharing."
          />
        </div>

        <footer className="mt-10 w-full border-t border-white/10 pt-5 text-xs text-[oklch(0.78_0.02_145)]">
          <nav
            aria-label="MarketMitra platform links"
            className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-2 lg:justify-start"
          >
            <Link
              to="/agriculture-intelligence"
              className="font-semibold text-emerald-300 underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Agriculture Intelligence
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/compare"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Compare
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/markets-guide"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Markets Guide
            </Link>
            <span aria-hidden="true">·</span>
            <a
              href={APK_DOWNLOAD_PATH}
              download="MarketMitra.apk"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Android App
            </a>
            <span aria-hidden="true">·</span>
            <Link
              to="/markets"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Markets
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/weather"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Weather
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/schemes"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Schemes
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/about"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              About
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/privacy"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Privacy
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/terms"
              className="underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Terms
            </Link>
          </nav>

          <p className="mt-3 text-center text-[11px] text-[oklch(0.7_0.02_145)] lg:text-left">
            Official APMC market data · English · मराठी · हिंदी · Founded by{" "}
            <a
              href={FOUNDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-200 underline-offset-4 hover:underline"
            >
              {FOUNDER_NAME}
            </a>{" "}
            · Powered by{" "}
            <a
              href={VIONLY_AI_CANONICAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-200 underline-offset-4 hover:underline"
            >
              {VIONLY_AI_NAME}
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}

function Highlight({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="glass-dark rounded-3xl p-5 text-left">
      {icon}
      <h3 className="mt-3 text-sm font-bold text-[oklch(0.97_0.01_140)]">{title}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-[oklch(0.82_0.02_145)]">{body}</p>
    </div>
  );
}
