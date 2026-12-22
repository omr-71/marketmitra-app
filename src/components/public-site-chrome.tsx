import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight, Download, ExternalLink, Mail, Sprout } from "lucide-react";
import type { ReactNode } from "react";
import { BrandLockup, PoweredByViOnly } from "@/components/brand";
import { useLang } from "@/lib/i18n";
import {
  APK_DOWNLOAD_PATH,
  CONTACT_EMAIL,
  FOUNDER_NAME,
  FOUNDER_URL,
  VIONLY_AI_CANONICAL_URL,
  VIONLY_AI_NAME,
} from "@/lib/seo";

export const PUBLIC_GLASS_CARD =
  "rounded-2xl border border-slate-200/85 bg-white/95 shadow-[0_10px_28px_-10px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-white/12 dark:bg-[#090D0B]/92 dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.75)]";

const TOP_NAV_ITEMS = [
  { to: "/agriculture-intelligence" as const, label: "Agriculture Intelligence" },
  { to: "/compare" as const, label: "Compare" },
  { to: "/markets-guide" as const, label: "Markets Guide" },
  { to: "/about" as const, label: "About" },
] as const;

export function PublicPageShell({
  children,
  showLangToggle = false,
}: {
  children: ReactNode;
  showLangToggle?: boolean;
}) {
  const pathname = useRouterState({
    select: (s) => s.location.pathname.replace(/\/+$/, "") || "/",
  });
  const { lang, setLang } = useLang();

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-slate-950 dark:bg-[#000000] dark:text-[#F4F7F5]">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-white/10 dark:bg-black/82">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label="MarketMitra home"
          >
            <BrandLockup compact />
          </Link>

          <nav aria-label="Primary public navigation" className="hidden items-center gap-1 md:flex">
            {TOP_NAV_ITEMS.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-emerald-50 text-[#14532d] dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {showLangToggle && (
              <div
                className="hidden items-center rounded-full border border-slate-200 bg-white p-0.5 sm:inline-flex dark:border-white/12 dark:bg-[#0B0F0D]"
                role="group"
                aria-label="Language"
              >
                {(
                  [
                    ["en", "EN"],
                    ["mr", "मराठी"],
                    ["hi", "हिंदी"],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLang(code)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      lang === code
                        ? "bg-[#15803d] text-white dark:bg-emerald-500 dark:text-black"
                        : "text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <Link
              to="/home"
              className="press inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#15803d] px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#166534] dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
            >
              <span>Open App</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Mobile scrollable sub-nav strip (leaves authenticated BottomNav untouched) */}
        <nav
          aria-label="Mobile public navigation"
          className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-200/70 px-4 py-2 md:hidden dark:border-white/8"
        >
          {TOP_NAV_ITEMS.map((item) => {
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
                  active
                    ? "bg-emerald-50 text-[#14532d] ring-1 ring-emerald-700/15 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25"
                    : "bg-slate-100/80 text-slate-700 dark:bg-white/6 dark:text-slate-300"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 md:py-12">{children}</main>

      <PublicSiteFooter />
    </div>
  );
}

export function PublicSiteFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer
      aria-label="MarketMitra site footer"
      className={`border-t border-slate-200/85 bg-[#FFFFFF] text-slate-700 dark:border-white/10 dark:bg-[#000000] dark:text-slate-300 ${
        compact ? "mt-8" : "mt-14"
      }`}
    >
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3 sm:col-span-2 lg:col-span-1">
            <Link to="/" className="inline-flex items-center">
              <BrandLockup compact />
            </Link>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Agriculture Intelligence for Indian farmers — transport-adjusted Net in Hand APMC
              market profit, 24-hour weather spray windows, crop photo diagnosis, and government
              schemes in English, मराठी, and हिंदी.
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#14532d] dark:border-emerald-400/25 dark:bg-emerald-500/12 dark:text-emerald-300">
              <Sprout className="size-3" aria-hidden="true" />
              Sell Smarter. Earn Better.
            </span>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white">
              Platform
            </p>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link
                  to="/agriculture-intelligence"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Agriculture Intelligence
                </Link>
              </li>
              <li>
                <Link
                  to="/compare"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Compare Apps
                </Link>
              </li>
              <li>
                <Link
                  to="/markets-guide"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  APMC Markets Guide
                </Link>
              </li>
              <li>
                <a
                  href={APK_DOWNLOAD_PATH}
                  download="MarketMitra.apk"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#15803d] transition-colors hover:underline dark:text-emerald-300"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  Android App (APK)
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white">
              App Workspace
            </p>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link
                  to="/markets"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Markets
                </Link>
              </li>
              <li>
                <Link
                  to="/weather"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Weather
                </Link>
              </li>
              <li>
                <Link
                  to="/schemes"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Schemes
                </Link>
              </li>
              <li>
                <Link
                  to="/diagnose"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Crop Diagnosis
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white">
              Company &amp; Legal
            </p>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link
                  to="/about"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  About MarketMitra
                </Link>
              </li>
              <li>
                <Link
                  to="/privacy"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  to="/terms"
                  className="transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="inline-flex items-center gap-1.5 transition-colors hover:text-[#15803d] dark:hover:text-emerald-300"
                >
                  <Mail className="size-3.5" aria-hidden="true" />
                  <span>{CONTACT_EMAIL}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-slate-200/80 pt-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span>
              Founded by{" "}
              <a
                href={FOUNDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-slate-900 underline-offset-4 hover:text-[#15803d] hover:underline dark:text-white dark:hover:text-emerald-300"
              >
                {FOUNDER_NAME}
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </span>
            <span aria-hidden="true">·</span>
            <a
              href={VIONLY_AI_CANONICAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-900 underline-offset-4 hover:text-[#15803d] hover:underline dark:text-white dark:hover:text-emerald-300"
            >
              {VIONLY_AI_NAME}
            </a>
          </div>

          <PoweredByViOnly variant="footer" />
        </div>
      </div>
    </footer>
  );
}
