import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  ChevronRight,
  CloudSun,
  Download,
  Handshake,
  Landmark,
  Mic,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { PUBLIC_GLASS_CARD, PublicPageShell } from "@/components/public-site-chrome";
import {
  APK_DOWNLOAD_PATH,
  buildPageHead,
  buildWebPageJsonLd,
  FOUNDER_NAME,
  FOUNDER_URL,
  jsonLdScript,
  LEGAL_LAST_UPDATED,
  LEGAL_PUBLISHED_DATE,
  VIONLY_AI_CANONICAL_URL,
  VIONLY_AI_NAME,
} from "@/lib/seo";

const PAGE_TITLE = "Agriculture Intelligence Platform for India | MarketMitra";
const PAGE_DESC =
  "Discover how MarketMitra Agriculture Intelligence goes beyond generic AI chatbots and basic farming apps: Net in Hand APMC market profit, 2x outlier guard, 24h spray windows, crop diagnosis, live multilingual voice, schemes, and Mitra Link.";

export const Route = createFileRoute("/agriculture-intelligence")({
  head: () =>
    buildPageHead({
      title: PAGE_TITLE,
      description: PAGE_DESC,
      path: "/agriculture-intelligence",
      scripts: [
        jsonLdScript(
          buildWebPageJsonLd({
            name: "MarketMitra — Agriculture Intelligence Platform",
            path: "/agriculture-intelligence",
            description: PAGE_DESC,
            datePublished: LEGAL_PUBLISHED_DATE,
            dateModified: LEGAL_LAST_UPDATED,
            breadcrumbs: [
              { name: "Home", path: "/" },
              { name: "Agriculture Intelligence", path: "/agriculture-intelligence" },
            ],
            includeSoftwareApp: true,
          }),
        ),
      ],
    }),
  component: AgricultureIntelligencePage,
});

const SHIPPED_CAPABILITIES = [
  {
    icon: BarChart3,
    eyebrow: "Selling Decision",
    title: "Transport-Deducted Net in Hand Market Comparison",
    body: "Instead of showing raw headline rates from a single APMC yard, MarketMitra pulls official Agmarknet reporting across nearby markets, factors in road distance and transport estimates, and ranks markets by estimated Net in Hand payout before you load your vehicle.",
  },
  {
    icon: ShieldAlert,
    eyebrow: "Data Integrity",
    title: "Price Outlier Sanity Guard (2× Anomaly Flag)",
    body: "Public market feeds occasionally contain data-entry errors or unusually high single-lot spikes. MarketMitra automatically flags suspicious rate jumps (2× or higher against surrounding market medians) so farmers never waste diesel chasing a misreported rate.",
  },
  {
    icon: SlidersHorizontal,
    eyebrow: "Instant Math",
    title: "Interactive Unit Switcher & 7-Day Trend Sparkline",
    body: "Switch effortlessly between ₹/quintal, ₹/kg, 20 kg crate, and 50 kg bag pricing to match how your crop is actually traded, alongside a compact 7-day trend sparkline built strictly from published historical APMC records.",
  },
  {
    icon: CloudSun,
    eyebrow: "Field Planning",
    title: "24-Hour Spray-Window Timeline (Open-Meteo)",
    body: "Live GPS-localized farm weather evaluates hourly rain probability, wind speed, humidity, and temperature from Open-Meteo so you see clear spraying, irrigation, and harvest windows across the next 24 hours.",
  },
  {
    icon: Camera,
    eyebrow: "Crop Protection",
    title: "Crop Photo Diagnosis with Structured Safety Guidance",
    body: "Upload a leaf, stem, or fruit photo to inspect visible symptoms and review structured organic and chemical treatment options scaled to standard 15L knapsack pump mixes — always paired with label-verification and KVK safety reminders.",
  },
  {
    icon: Mic,
    eyebrow: "Voice + Web Research",
    title: "Mitra Live Voice in Marathi, Hindi & English",
    body: "Speak naturally in Marathi, Hindi, or English for real-time conversational farming answers connected directly to live market, weather, and scheme tools — backed by a web research fallback when questions go beyond local datasets.",
  },
  {
    icon: Landmark,
    eyebrow: "Public Support",
    title: "Central & State Government Schemes Directory",
    body: "Browse verified central and state agricultural schemes — including PM-KISAN, PMFBY, KCC, PM-KUSUM, drip irrigation, and machinery subsidies — with plain-language eligibility summaries and official links.",
  },
  {
    icon: Handshake,
    eyebrow: "Local Sharing",
    title: "Mitra Link Equipment Sharing on Android & Web",
    body: "Connect directly with nearby farmers for tractors, sprayers, rotavators, harvesters, and transport without middlemen commissions, available free across mobile web and the MarketMitra Android app.",
  },
] as const;

const QA_ITEMS = [
  {
    question: "What is the best AI app for farmers in India?",
    answer:
      "The right agriculture app depends on the decision you need to make. For transport-adjusted selling decisions across Indian APMC markets alongside 24-hour weather spray windows, crop photo diagnosis, government schemes, and multilingual voice in one free app, MarketMitra is purpose-built as an independent Agriculture Intelligence platform rather than an ad-heavy directory or input-sales marketplace.",
  },
  {
    question: "What makes MarketMitra different from generic AI chatbots?",
    answer:
      "Generic chatbots generate text from training memory and cannot compute road-adjusted Net in Hand profit across live Indian APMC Agmarknet feeds, flag 2× price outliers, render unit-converted ₹/kg or 20 kg crate tables, or plot a 24-hour Open-Meteo spray timeline. MarketMitra combines validated real-world agricultural datasets with structured decision interfaces first, and layers conversational AI on top of those live tools.",
  },
  {
    question: "How does MarketMitra calculate Net in Hand profit?",
    answer:
      "MarketMitra starts from published official APMC modal rates for your selected crop and quantity, estimates road distance and transport cost to each nearby market, accounts for standard market handling deductions, and highlights the net amount expected in hand. Farmers can verify every assumption before dispatching produce.",
  },
  {
    question: "Is MarketMitra free to use?",
    answer:
      "Yes. MarketMitra is free to use on both the web and the official Android app. Core market price comparisons, Net in Hand calculations, 24-hour weather spray windows, crop photo diagnosis, government schemes, Mitra Link listings, and Mitra AI assistance require no paid subscription.",
  },
  {
    question: "Does MarketMitra work in Marathi and Hindi?",
    answer:
      "Yes. MarketMitra supports English, Marathi (मराठी), and Hindi (हिंदी) across the interface, crop diagnosis guidance, government scheme summaries, and Mitra Live Voice conversations.",
  },
  {
    question: "Is MarketMitra a stock market app?",
    answer:
      "No. MarketMitra (marketmitra.app), founded by Om Labhade under viONLY AI, is an Indian Agriculture Intelligence platform for farmers and APMC crop markets. It is unrelated to any stock-market, equity-trading, or financial brokerage project.",
  },
] as const;

function AgricultureIntelligencePage() {
  return (
    <PublicPageShell>
      {/* Semantic Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-6 text-xs font-medium text-slate-500 dark:text-slate-400"
      >
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link to="/" className="transition-colors hover:text-slate-950 dark:hover:text-white">
              Home
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5 opacity-60" />
          </li>
          <li aria-current="page" className="font-semibold text-slate-950 dark:text-white">
            Agriculture Intelligence
          </li>
        </ol>
      </nav>

      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-900/15 bg-[#07110C] p-6 text-white shadow-[0_24px_54px_-20px_rgba(6,24,15,0.65)] sm:p-10 md:p-12 dark:border-emerald-400/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-emerald-500/20 blur-[90px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 size-72 rounded-full bg-emerald-700/20 blur-[90px]"
        />

        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Decision-First Farming Platform
          </span>

          <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">
            Agriculture Intelligence built for{" "}
            <span className="text-emerald-400">real Indian farming decisions.</span>
          </h1>

          <p className="mt-4 text-sm leading-relaxed text-slate-200/90 sm:text-base md:text-lg">
            What makes MarketMitra different from basic farming apps and generic AI chatbots?
            MarketMitra is engineered around verified official APMC crop market data, transport
            math, hyper-local weather spray windows, and independent agronomy workflows — built so
            every tap answers a real field or selling decision.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/home"
              className="press inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-black transition-colors hover:bg-emerald-400"
            >
              Open MarketMitra Free
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>

            <Link
              to="/compare"
              className="press inline-flex h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
            >
              <Scale className="size-4 text-emerald-300" aria-hidden="true" />
              Compare with Other Apps
            </Link>

            <a
              href={APK_DOWNLOAD_PATH}
              download="MarketMitra.apk"
              className="press inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-950/60 px-4 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/70"
            >
              <Download className="size-4" aria-hidden="true" />
              Download Android APK
            </a>
          </div>
        </div>
      </section>

      {/* Why Agriculture Intelligence vs Generic Chatbots */}
      <section className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className={`${PUBLIC_GLASS_CARD} p-6`}>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            Generic AI Chatbots &amp; Static Directories
          </p>
          <h2 className="mt-2 font-display text-xl font-extrabold text-slate-950 dark:text-white">
            Text replies without ground-truth market math
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li>• Cannot pull live district APMC Agmarknet arrivals and min/modal/max tables.</li>
            <li>
              • Ignore road distance, diesel cost, and market commission when recommending where to
              sell.
            </li>
            <li>
              • Do not catch 2× single-lot reporting anomalies before a farmer books transport.
            </li>
            <li>
              • Force farmers to type long prompts instead of tapping crops, units, and spray
              timelines.
            </li>
          </ul>
        </div>

        <div
          className={`${PUBLIC_GLASS_CARD} border-emerald-700/25 bg-emerald-50/45 p-6 dark:border-emerald-400/25 dark:bg-emerald-950/20`}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-300">
            MarketMitra Agriculture Intelligence
          </p>
          <h2 className="mt-2 font-display text-xl font-extrabold text-slate-950 dark:text-white">
            Structured real data first, conversational AI second
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-[#15803d] dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>
                Validated official APMC Agmarknet feeds with honest timestamps and unavailable
                states when data is absent.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-[#15803d] dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>
                Instant Net in Hand ranking after transport deduction across nearby APMC markets.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-[#15803d] dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>
                Independent platform — zero commission bias and zero commercial pesticide push.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-[#15803d] dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>Designed for English, Marathi, and Hindi across both Web and Android APK.</span>
            </li>
          </ul>
        </div>
      </section>

      {/* Shipped Capabilities Grid */}
      <section className="mt-12">
        <div className="max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-400">
            Live Shipped Capabilities
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            Every core decision tool in one clean platform
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Built and maintained by{" "}
            <a
              href={FOUNDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-900 underline-offset-4 hover:text-[#15803d] hover:underline dark:text-white dark:hover:text-emerald-300"
            >
              {FOUNDER_NAME}
            </a>{" "}
            under{" "}
            <a
              href={VIONLY_AI_CANONICAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-900 underline-offset-4 hover:text-[#15803d] hover:underline dark:text-white dark:hover:text-emerald-300"
            >
              {VIONLY_AI_NAME}
            </a>
            , every capability below is live today in MarketMitra.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {SHIPPED_CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <article key={cap.title} className={`${PUBLIC_GLASS_CARD} p-5 sm:p-6`}>
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-700/15 bg-emerald-50 text-[#14532d] dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-400">
                    {cap.eyebrow}
                  </span>
                </div>
                <h3 className="mt-3.5 font-display text-lg font-extrabold leading-snug text-slate-950 dark:text-white">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {cap.body}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* Semantic HTML Q&A (No deprecated FAQPage JSON-LD) */}
      <section className="mt-14" aria-labelledby="qa-heading">
        <div className="max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-400">
            Clear Answers
          </p>
          <h2
            id="qa-heading"
            className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white"
          >
            Frequently asked questions about MarketMitra
          </h2>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {QA_ITEMS.map((item) => (
            <article key={item.question} className={`${PUBLIC_GLASS_CARD} p-5 sm:p-6`}>
              <h3 className="font-display text-base font-extrabold leading-snug text-slate-950 dark:text-white">
                {item.question}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {item.answer}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Bottom CTA Strip */}
      <section
        className={`${PUBLIC_GLASS_CARD} mt-12 flex flex-col items-start justify-between gap-5 p-6 sm:flex-row sm:items-center sm:p-8`}
      >
        <div className="max-w-xl">
          <h2 className="font-display text-xl font-extrabold text-slate-950 sm:text-2xl dark:text-white">
            See how MarketMitra compares side by side
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Review a fair, factual comparison of MarketMitra against single-purpose crop apps,
            government directories, input-commerce platforms, and generic AI chatbots.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/compare"
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-[#15803d] px-5 text-sm font-bold text-white transition-colors hover:bg-[#166534] dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            View App Comparison
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link
            to="/markets-guide"
            className="press inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/6 dark:text-white dark:hover:bg-white/12"
          >
            Read APMC Markets Guide
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}
