import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  ChevronRight,
  Download,
  MapPinned,
  Scale,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { PUBLIC_GLASS_CARD, PublicPageShell } from "@/components/public-site-chrome";
import {
  APK_DOWNLOAD_PATH,
  buildPageHead,
  buildWebPageJsonLd,
  jsonLdScript,
  LEGAL_LAST_UPDATED,
  LEGAL_PUBLISHED_DATE,
} from "@/lib/seo";

const PAGE_TITLE = "APMC Markets Guide: Units, Grading & Net Profit | MarketMitra";
const PAGE_DESC =
  "Practical Indian APMC markets guide for Maharashtra and all-India farmers: how Agmarknet min/modal/max rates work, ₹/quintal vs ₹/kg & 20 kg crate conversions, Lasalgaon, Yeola & Pimpalgaon hubs, and Net in Hand transport math.";

export const Route = createFileRoute("/markets-guide")({
  head: () =>
    buildPageHead({
      title: PAGE_TITLE,
      description: PAGE_DESC,
      path: "/markets-guide",
      scripts: [
        jsonLdScript(
          buildWebPageJsonLd({
            name: "Indian APMC Markets Guide — MarketMitra",
            path: "/markets-guide",
            description: PAGE_DESC,
            datePublished: LEGAL_PUBLISHED_DATE,
            dateModified: LEGAL_LAST_UPDATED,
            breadcrumbs: [
              { name: "Home", path: "/" },
              { name: "APMC Markets Guide", path: "/markets-guide" },
            ],
          }),
        ),
      ],
    }),
  component: MarketsGuidePage,
});

const KEY_CORRIDORS = [
  {
    hub: "Lasalgaon APMC (Nashik)",
    crops: "Onion (Red, Summer / Unhal), Maize, Wheat",
    whyItMatters:
      "Asia’s benchmark onion trading hub. Daily modal prices reported at Lasalgaon often guide price discovery across Maharashtra and neighboring states, making early arrival timing and grade separation critical.",
  },
  {
    hub: "Yeola & Niphad APMC (Nashik)",
    crops: "Onion, Bajra, Soybean, Cotton",
    whyItMatters:
      "Close alternatives to Lasalgaon for eastern Nashik growers. Comparing transport distance and waiting time against slightly higher headline prices in larger yards frequently improves actual Net in Hand payout.",
  },
  {
    hub: "Pimpalgaon Baswant APMC (Nashik)",
    crops: "Tomato (20 kg Crates), Onion, Grapes",
    whyItMatters:
      "A major perishable trading center where tomato lots are commonly evaluated in 20 kg crates while official Agmarknet tables publish rates in ₹/quintal (100 kg). Instant unit conversion helps farmers compare bids accurately.",
  },
  {
    hub: "Pune, Solapur & Regional State APMCs",
    crops: "Onion, Pomegranate, Vegetables, Pulses & Oilseeds",
    whyItMatters:
      "Larger urban consumption yards can show higher gross rates, but highway tolls, fuel cost, and weight shrinkage over 150–250 km must be deducted before deciding whether the longer haul pays off.",
  },
] as const;

const UNIT_CONVERSIONS = [
  {
    unit: "1 Quintal (Official Agmarknet Standard)",
    weight: "100 kg",
    formula: "Published Rate (R)",
    usage: "Standard reporting unit used by AGMARKNET and Indian APMC committees.",
  },
  {
    unit: "Per Kilogram (₹/kg)",
    weight: "1 kg",
    formula: "R ÷ 100",
    usage: "Useful for quick mental checks with local traders and farm-gate buyers.",
  },
  {
    unit: "20 kg Crate (Tomato / Perishables)",
    weight: "20 kg",
    formula: "(R ÷ 100) × 20  =  R ÷ 5",
    usage: "Standard field crate used in Pimpalgaon, Narayangaon, and vegetable auctions.",
  },
  {
    unit: "50 kg Bag (Onion / Grain Sack)",
    weight: "50 kg",
    formula: "(R ÷ 100) × 50  =  R ÷ 2",
    usage: "Common gunny / mesh sack weight for onion, potato, soybean, and grain lots.",
  },
] as const;

function MarketsGuidePage() {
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
            APMC Markets Guide
          </li>
        </ol>
      </nav>

      {/* Hero */}
      <header className={`${PUBLIC_GLASS_CARD} p-6 sm:p-8 md:p-10`}>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#14532d] dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300">
          <MapPinned className="size-3.5" aria-hidden="true" />
          Maharashtra &amp; All-India APMC Reference
        </span>

        <h1 className="mt-4 max-w-3xl font-display text-3xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-4xl lg:text-5xl dark:text-white">
          How to read official APMC market prices &amp; calculate real Net in Hand profit
        </h1>

        <p className="mt-3.5 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          A higher quoted auction rate does not always mean higher earnings after diesel, toll,
          loading, and grade differences. This guide explains official Agmarknet reporting units,
          Maharashtra’s key onion and tomato market corridors, and the exact Net in Hand formula
          used inside MarketMitra.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to="/markets"
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-[#15803d] px-5 text-sm font-bold text-white transition-colors hover:bg-[#166534] dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            Check Live Official APMC Rates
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
      </header>

      {/* Min / Modal / Max Explained */}
      <section className="mt-10" aria-labelledby="rate-anatomy-heading">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-400">
          Official Agmarknet Anatomy
        </p>
        <h2
          id="rate-anatomy-heading"
          className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white"
        >
          Understanding Min, Modal, and Max APMC rates
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <article className={`${PUBLIC_GLASS_CARD} p-5`}>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Min Price
            </p>
            <h3 className="mt-2 font-display text-lg font-extrabold text-slate-950 dark:text-white">
              Lower-grade &amp; high-moisture lots
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Represents the lowest accepted bid of the auction day — typically smaller bulb size,
              damaged produce, sprouted/wet lots, or late-day distressed clearances.
            </p>
          </article>

          <article
            className={`${PUBLIC_GLASS_CARD} border-emerald-700/30 bg-emerald-50/45 p-5 dark:border-emerald-400/30 dark:bg-emerald-950/20`}
          >
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#15803d] dark:text-emerald-300">
              Modal Price (Best Benchmark)
            </p>
            <h3 className="mt-2 font-display text-lg font-extrabold text-slate-950 dark:text-white">
              Where most standard lots traded
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              The most reliable number for selling decisions. Modal price reflects the rate at which
              the largest share of fair-average-quality (FAQ) produce actually cleared that day.
              MarketMitra anchors Net in Hand comparisons on the official modal rate.
            </p>
          </article>

          <article className={`${PUBLIC_GLASS_CARD} p-5`}>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Max Price
            </p>
            <h3 className="mt-2 font-display text-lg font-extrabold text-slate-950 dark:text-white">
              Top export / super-grade lots
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Achieved only by uniformly graded, dry, top-color lots — or occasionally inflated by a
              single outlier lot. Always pair Max price with Modal price before estimating revenue.
            </p>
          </article>
        </div>
      </section>

      {/* Unit Conversion Guide */}
      <section className="mt-12" aria-labelledby="units-heading">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-400">
              Unit Conversion Reference
            </p>
            <h2
              id="units-heading"
              className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white"
            >
              Converting ₹/quintal to ₹/kg, 20 kg crates, and 50 kg bags
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Scale className="size-4 text-[#15803d] dark:text-emerald-400" aria-hidden="true" />
            Built into MarketMitra’s live unit switcher
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {UNIT_CONVERSIONS.map((u) => (
            <article key={u.unit} className={`${PUBLIC_GLASS_CARD} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-extrabold text-slate-950 dark:text-white">
                  {u.unit}
                </h3>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-bold text-[#14532d] dark:bg-emerald-500/15 dark:text-emerald-300">
                  {u.weight}
                </span>
              </div>
              <p className="mt-2.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-emerald-200">
                Formula: {u.formula}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {u.usage}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Net in Hand Transport Math */}
      <section
        className={`${PUBLIC_GLASS_CARD} mt-12 p-6 sm:p-8`}
        aria-labelledby="transport-math-heading"
      >
        <div className="flex items-center gap-2.5 text-[#15803d] dark:text-emerald-400">
          <Calculator className="size-5" aria-hidden="true" />
          <p className="text-[11px] font-bold uppercase tracking-[0.14em]">Net in Hand Formula</p>
        </div>

        <h2
          id="transport-math-heading"
          className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white"
        >
          Why transport math decides the winning market
        </h2>

        <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Before driving an extra 80–120 km for a higher rate per quintal, always subtract
          round-trip transport fuel or vehicle hire, market handling/weighing fees, and unloading
          costs:
        </p>

        <div className="mt-4 rounded-2xl border border-emerald-700/20 bg-emerald-50/70 p-4 font-mono text-xs font-bold text-[#14532d] sm:text-sm dark:border-emerald-400/25 dark:bg-emerald-950/35 dark:text-emerald-200">
          Net in Hand = (Official Modal Rate × Quantity) − Transport Cost − Market &amp; Handling
          Fees
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex items-center gap-2 text-slate-950 dark:text-white">
              <ShieldAlert
                className="size-4 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <h3 className="font-display text-sm font-extrabold">Watch for 2× Price Outliers</h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              If a distant APMC shows a rate more than double the median of surrounding markets for
              the same crop, it may be a specialty variety or a reporting typo. MarketMitra’s Price
              Outlier Sanity Guard flags these automatically so you verify before spending on fuel.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex items-center gap-2 text-slate-950 dark:text-white">
              <TrendingUp
                className="size-4 text-[#15803d] dark:text-emerald-400"
                aria-hidden="true"
              />
              <h3 className="font-display text-sm font-extrabold">
                Check 7-Day Direction &amp; Grading
              </h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Sorting produce into uniform size and removing wet or damaged bulbs before auction
              often shifts a lot from Min toward Modal or Max pricing — worth more than chasing a
              distant yard.
            </p>
          </div>
        </div>
      </section>

      {/* Core Maharashtra & India Corridors */}
      <section className="mt-12" aria-labelledby="corridors-heading">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#15803d] dark:text-emerald-400">
          Key Trading Corridors
        </p>
        <h2
          id="corridors-heading"
          className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white"
        >
          Major Maharashtra APMC hubs covered by official Agmarknet feeds
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
          MarketMitra never publishes guessed or static prices on guide pages. Open the live Markets
          workspace to fetch the latest official timestamped Agmarknet records for your district.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {KEY_CORRIDORS.map((item) => (
            <article key={item.hub} className={`${PUBLIC_GLASS_CARD} p-5`}>
              <h3 className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
                {item.hub}
              </h3>
              <p className="mt-1 text-xs font-semibold text-[#15803d] dark:text-emerald-300">
                Key crops: {item.crops}
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {item.whyItMatters}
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
            Compare live official APMC rates for your crop now
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Select your crop, enter your quantity in quintals, bags, or crates, and let MarketMitra
            rank nearby markets by estimated Net in Hand return.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/markets"
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-[#15803d] px-5 text-sm font-bold text-white transition-colors hover:bg-[#166534] dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            Open Live Markets
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link
            to="/agriculture-intelligence"
            className="press inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/6 dark:text-white dark:hover:bg-white/12"
          >
            Explore Full Platform
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}
