import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, ChevronRight, Download, Minus, Scale, ShieldCheck } from "lucide-react";
import { PUBLIC_GLASS_CARD, PublicPageShell } from "@/components/public-site-chrome";
import {
  APK_DOWNLOAD_PATH,
  buildPageHead,
  buildWebPageJsonLd,
  jsonLdScript,
  LEGAL_LAST_UPDATED,
  LEGAL_PUBLISHED_DATE,
} from "@/lib/seo";

const PAGE_TITLE = "Compare Farming Apps in India | MarketMitra vs Alternatives";
const PAGE_DESC =
  "A factual, fair comparison of MarketMitra Agriculture Intelligence against Plantix, Kisan Suvidha, AgroStar / DeHaat, BharatAgri, Bharat-VISTAAR, and generic AI chatbots for Indian farmers.";

export const Route = createFileRoute("/compare")({
  head: () =>
    buildPageHead({
      title: PAGE_TITLE,
      description: PAGE_DESC,
      path: "/compare",
      scripts: [
        jsonLdScript(
          buildWebPageJsonLd({
            name: "Compare Indian Farming Apps — MarketMitra",
            path: "/compare",
            description: PAGE_DESC,
            datePublished: LEGAL_PUBLISHED_DATE,
            dateModified: LEGAL_LAST_UPDATED,
            breadcrumbs: [
              { name: "Home", path: "/" },
              { name: "Compare", path: "/compare" },
            ],
          }),
        ),
      ],
    }),
  component: ComparePage,
});

type SupportLevel = "yes" | "partial" | "no";

type ComparisonRow = {
  name: string;
  category: string;
  highlight?: boolean;
  netInHand: { level: SupportLevel; note: string };
  outlierAndUnits: { level: SupportLevel; note: string };
  sprayWindow: { level: SupportLevel; note: string };
  cropDiagnosis: { level: SupportLevel; note: string };
  liveVoice: { level: SupportLevel; note: string };
  independence: { level: SupportLevel; note: string };
  corePrice: string;
  fairTake: string;
};

const COMPARISON_ROWS: readonly ComparisonRow[] = [
  {
    name: "MarketMitra",
    category: "Agriculture Intelligence Platform (viONLY AI)",
    highlight: true,
    netInHand: {
      level: "yes",
      note: "Official APMC Agmarknet rates with road-distance transport deduction",
    },
    outlierAndUnits: {
      level: "yes",
      note: "2× price outlier guard + ₹/quintal, ₹/kg, 20 kg crate & 50 kg bag switcher",
    },
    sprayWindow: {
      level: "yes",
      note: "24-hour Open-Meteo rain & wind spraying timeline",
    },
    cropDiagnosis: {
      level: "yes",
      note: "Photo diagnosis with organic + 15L pump chemical safety guidance",
    },
    liveVoice: {
      level: "yes",
      note: "Mitra Live Voice in English, Marathi & Hindi + web research",
    },
    independence: {
      level: "yes",
      note: "Independent platform — zero commercial input-sales bias",
    },
    corePrice: "Free (Web & Android APK)",
    fairTake:
      "Built for fast, visual selling and daily field decisions: compare real Net in Hand profit across nearby APMC markets, verify spray timing, inspect crop photos, check schemes, and share equipment in one place.",
  },
  {
    name: "Plantix",
    category: "Crop Disease Diagnosis Specialist",
    netInHand: {
      level: "no",
      note: "No transport-deducted multi-market net-profit ranking",
    },
    outlierAndUnits: {
      level: "no",
      note: "Not focused on APMC unit calculators or outlier guards",
    },
    sprayWindow: {
      level: "partial",
      note: "General weather outlook alongside crop care",
    },
    cropDiagnosis: {
      level: "yes",
      note: "Well-established specialist in image-based pest & disease ID",
    },
    liveVoice: {
      level: "no",
      note: "Primarily visual diagnosis & community feed",
    },
    independence: {
      level: "partial",
      note: "Connected with agri-retail & partner product ecosystems",
    },
    corePrice: "Free core app",
    fairTake:
      "Plantix is a strong specialist if your sole need is leaf disease identification. MarketMitra pairs crop diagnosis with transport-adjusted APMC selling profit, 24h spray windows, schemes, and live multilingual voice.",
  },
  {
    name: "Kisan Suvidha",
    category: "Government Information Directory",
    netInHand: {
      level: "no",
      note: "Lists raw market prices without transport-adjusted net profit",
    },
    outlierAndUnits: {
      level: "no",
      note: "Standard static tables without outlier flags or crate/bag switchers",
    },
    sprayWindow: {
      level: "partial",
      note: "Basic weather alerts without interactive 24h spray timeline",
    },
    cropDiagnosis: {
      level: "no",
      note: "Reference advisory links rather than instant photo diagnosis",
    },
    liveVoice: {
      level: "no",
      note: "Static menu directory without conversational live voice",
    },
    independence: {
      level: "yes",
      note: "Public government initiative",
    },
    corePrice: "Free (Govt. of India)",
    fairTake:
      "Kisan Suvidha is a useful public reference directory from the government, though its workflow is static. MarketMitra focuses on speed, live interactive Net in Hand math, and conversational guidance.",
  },
  {
    name: "AgroStar / DeHaat",
    category: "Agri-Input Commerce & Advisory Networks",
    netInHand: {
      level: "no",
      note: "Centered on input ordering and procurement networks",
    },
    outlierAndUnits: {
      level: "no",
      note: "Not built around independent APMC outlier detection",
    },
    sprayWindow: {
      level: "partial",
      note: "Basic weather updates inside advisory feeds",
    },
    cropDiagnosis: {
      level: "partial",
      note: "Agronomist support often paired with branded input catalogues",
    },
    liveVoice: {
      level: "partial",
      note: "Call-center / advisor callbacks rather than instant on-demand voice AI",
    },
    independence: {
      level: "no",
      note: "Business model tied to commercial seed, chemical, or service sales",
    },
    corePrice: "Free app (commerce-backed)",
    fairTake:
      "AgroStar and DeHaat are helpful when you want doorstep delivery of seeds, fertilizers, or buyer linkages. MarketMitra stays strictly independent so selling and crop guidance carry zero product-push bias.",
  },
  {
    name: "BharatAgri",
    category: "Subscription Crop-Calendar & Advisory",
    netInHand: {
      level: "no",
      note: "Focused on scheduled agronomy calendars & input commerce",
    },
    outlierAndUnits: {
      level: "no",
      note: "No APMC Net in Hand transport engine or unit switcher",
    },
    sprayWindow: {
      level: "partial",
      note: "Weather tips tied to crop schedules",
    },
    cropDiagnosis: {
      level: "partial",
      note: "Guided agronomy support (deeper advisory in paid plans)",
    },
    liveVoice: {
      level: "partial",
      note: "Agronomist phone consultations on subscription tiers",
    },
    independence: {
      level: "partial",
      note: "Paid subscription + agri-input store model",
    },
    corePrice: "Freemium / Paid subscription",
    fairTake:
      "BharatAgri suits farmers looking for paid, structured full-season crop calendars and input bundles. MarketMitra keeps its core market profit, weather, diagnosis, and scheme intelligence completely free.",
  },
  {
    name: "Bharat-VISTAAR / MahaVISTAAR-AI",
    category: "Public Agricultural Helpline & Digital Public Infrastructure",
    netInHand: {
      level: "partial",
      note: "Broad advisory & market info without custom vehicle transport deduction",
    },
    outlierAndUnits: {
      level: "no",
      note: "No interactive ₹/kg, 20 kg crate, or 2× outlier comparison UI",
    },
    sprayWindow: {
      level: "partial",
      note: "General district weather advisories",
    },
    cropDiagnosis: {
      level: "partial",
      note: "Broad public advisory & helpline workflows",
    },
    liveVoice: {
      level: "yes",
      note: "Strong large-scale voice & helpline accessibility",
    },
    independence: {
      level: "yes",
      note: "Public sector digital agricultural infrastructure",
    },
    corePrice: "Free (Public initiative)",
    fairTake:
      "Bharat-VISTAAR and MahaVISTAAR-AI bring valuable public scale and helpline reach across states. MarketMitra complements them with a fast, visual decision workspace for transport-adjusted selling profit, instant unit math, and interactive chat/voice workflows.",
  },
  {
    name: "Generic AI Chatbots (ChatGPT, etc.)",
    category: "General-Purpose Conversational AI",
    netInHand: {
      level: "no",
      note: "No live Indian APMC Agmarknet table or road-distance deduction",
    },
    outlierAndUnits: {
      level: "no",
      note: "No live APMC outlier sanity guard or interactive farmer unit UI",
    },
    sprayWindow: {
      level: "no",
      note: "No GPS-bound 24-hour agricultural spray-window timeline",
    },
    cropDiagnosis: {
      level: "partial",
      note: "General vision chat without structured 15L pump safety workflow",
    },
    liveVoice: {
      level: "yes",
      note: "Strong general conversation, not wired to APMC tools",
    },
    independence: {
      level: "yes",
      note: "General AI tool (not tied to agri-input dealers)",
    },
    corePrice: "Freemium / Paid Pro tiers",
    fairTake:
      "Generic chatbots are great for open-ended writing and general questions, but they lack live Indian APMC Agmarknet rate feeds, transport-deducted Net in Hand tables, outlier checks, and a farmer-built decision UI.",
  },
];

function StatusBadge({ level, note }: { level: SupportLevel; note: string }) {
  if (level === "yes") {
    return (
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[#14532d] dark:bg-emerald-500/20 dark:text-emerald-300">
          <Check className="size-3.5" aria-hidden="true" />
        </span>
        <span className="text-xs leading-snug text-slate-700 dark:text-slate-200">{note}</span>
      </div>
    );
  }
  if (level === "partial") {
    return (
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
          <Minus className="size-3.5" aria-hidden="true" />
        </span>
        <span className="text-xs leading-snug text-slate-600 dark:text-slate-300">{note}</span>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400">
        <Minus className="size-3.5" aria-hidden="true" />
      </span>
      <span className="text-xs leading-snug text-slate-500 dark:text-slate-400">{note}</span>
    </div>
  );
}

function ComparePage() {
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
            Compare
          </li>
        </ol>
      </nav>

      {/* Hero */}
      <header className={`${PUBLIC_GLASS_CARD} p-6 sm:p-8 md:p-10`}>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#14532d] dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300">
          <Scale className="size-3.5" aria-hidden="true" />
          Fair &amp; Factual Platform Comparison
        </span>

        <h1 className="mt-4 max-w-3xl font-display text-3xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-4xl lg:text-5xl dark:text-white">
          How MarketMitra compares to other Indian farming apps &amp; generic AI
        </h1>

        <p className="mt-3.5 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Indian farmers have several useful digital tools — from crop-disease specialists and
          government helplines to agri-commerce marketplaces. Every platform has its strengths. Here
          is a clear, verifiable breakdown of where MarketMitra’s decision-first{" "}
          <strong className="font-semibold text-slate-900 dark:text-white">
            Agriculture Intelligence
          </strong>{" "}
          stands out.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-medium dark:border-white/10 dark:bg-white/5">
            <ShieldCheck
              className="size-3.5 text-[#15803d] dark:text-emerald-400"
              aria-hidden="true"
            />
            Based on publicly documented product models · Updated Dec 2026
          </span>
        </div>
      </header>

      {/* Desktop Responsive Comparison Table */}
      <section className="mt-10 hidden lg:block" aria-labelledby="comparison-table-heading">
        <h2
          id="comparison-table-heading"
          className="font-display text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white"
        >
          Feature-by-feature comparison
        </h2>

        <div className={`${PUBLIC_GLASS_CARD} mt-4 overflow-x-auto`}>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200/85 bg-slate-50/90 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                <th className="p-4">Platform</th>
                <th className="p-4">Net in Hand APMC Profit</th>
                <th className="p-4">Outlier Guard &amp; Units</th>
                <th className="p-4">24h Spray Window</th>
                <th className="p-4">Crop Photo Diagnosis</th>
                <th className="p-4">Voice &amp; Independence</th>
                <th className="p-4">Core Pricing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-white/8">
              {COMPARISON_ROWS.map((row) => (
                <tr
                  key={row.name}
                  className={
                    row.highlight ? "bg-emerald-50/55 dark:bg-emerald-500/[0.08]" : "bg-transparent"
                  }
                >
                  <td className="p-4 align-top">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-slate-950 dark:text-white">
                        {row.name}
                      </span>
                      {row.highlight && (
                        <span className="rounded-full bg-[#15803d] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white dark:bg-emerald-500 dark:text-black">
                          This Platform
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                      {row.category}
                    </p>
                  </td>
                  <td className="p-4 align-top">
                    <StatusBadge level={row.netInHand.level} note={row.netInHand.note} />
                  </td>
                  <td className="p-4 align-top">
                    <StatusBadge
                      level={row.outlierAndUnits.level}
                      note={row.outlierAndUnits.note}
                    />
                  </td>
                  <td className="p-4 align-top">
                    <StatusBadge level={row.sprayWindow.level} note={row.sprayWindow.note} />
                  </td>
                  <td className="p-4 align-top">
                    <StatusBadge level={row.cropDiagnosis.level} note={row.cropDiagnosis.note} />
                  </td>
                  <td className="space-y-2 p-4 align-top">
                    <StatusBadge level={row.liveVoice.level} note={row.liveVoice.note} />
                    <StatusBadge level={row.independence.level} note={row.independence.note} />
                  </td>
                  <td className="p-4 align-top text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {row.corePrice}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mobile & Tablet Stacked Comparison Cards */}
      <section className="mt-8 space-y-4 lg:hidden" aria-label="Mobile app comparison cards">
        <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
          Platform breakdown
        </h2>

        {COMPARISON_ROWS.map((row) => (
          <article
            key={row.name}
            className={`${PUBLIC_GLASS_CARD} p-5 ${
              row.highlight
                ? "border-emerald-700/35 bg-emerald-50/45 dark:border-emerald-400/35 dark:bg-emerald-950/20"
                : ""
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
                  {row.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{row.category}</p>
              </div>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 dark:border-white/12 dark:bg-white/8 dark:text-slate-200">
                {row.corePrice}
              </span>
            </div>

            <div className="mt-4 space-y-2.5 border-t border-slate-200/80 pt-3.5 dark:border-white/10">
              <StatusBadge
                level={row.netInHand.level}
                note={`Net in Hand: ${row.netInHand.note}`}
              />
              <StatusBadge
                level={row.outlierAndUnits.level}
                note={`Outlier & Units: ${row.outlierAndUnits.note}`}
              />
              <StatusBadge
                level={row.sprayWindow.level}
                note={`Spray Window: ${row.sprayWindow.note}`}
              />
              <StatusBadge
                level={row.cropDiagnosis.level}
                note={`Crop Diagnosis: ${row.cropDiagnosis.note}`}
              />
              <StatusBadge level={row.liveVoice.level} note={`Live Voice: ${row.liveVoice.note}`} />
              <StatusBadge
                level={row.independence.level}
                note={`Independence: ${row.independence.note}`}
              />
            </div>

            <p className="mt-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {row.fairTake}
            </p>
          </article>
        ))}
      </section>

      {/* Honest Summary Cards (visible across all viewports) */}
      <section className="mt-12" aria-labelledby="honest-summary-heading">
        <h2
          id="honest-summary-heading"
          className="font-display text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white"
        >
          When each option makes sense
        </h2>
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {COMPARISON_ROWS.filter((r) => !r.highlight).map((row) => (
            <article key={row.name} className={`${PUBLIC_GLASS_CARD} p-5`}>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#15803d] dark:text-emerald-400">
                MarketMitra vs {row.name}
              </p>
              <h3 className="mt-1.5 font-display text-base font-extrabold text-slate-950 dark:text-white">
                {row.category}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {row.fairTake}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <section
        className={`${PUBLIC_GLASS_CARD} mt-12 flex flex-col items-start justify-between gap-5 p-6 sm:flex-row sm:items-center sm:p-8`}
      >
        <div className="max-w-xl">
          <h2 className="font-display text-xl font-extrabold text-slate-950 sm:text-2xl dark:text-white">
            Try MarketMitra on Web or Android — completely free
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            No subscription wall for market comparison, weather spray windows, or crop photo checks.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/home"
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-[#15803d] px-5 text-sm font-bold text-white transition-colors hover:bg-[#166534] dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            Open MarketMitra
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <a
            href={APK_DOWNLOAD_PATH}
            download="MarketMitra.apk"
            className="press inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/6 dark:text-white dark:hover:bg-white/12"
          >
            <Download className="size-4" aria-hidden="true" />
            Download Android APK
          </a>
        </div>
      </section>
    </PublicPageShell>
  );
}
