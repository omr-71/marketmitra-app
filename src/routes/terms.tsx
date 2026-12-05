import { createFileRoute, Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CloudSun,
  FileText,
  Handshake,
  Mail,
  ShieldCheck,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import { buildPageHead } from "@/lib/seo";

const TITLE = "Terms of Use | MarketMitra";
const DESC =
  "Plain-English Terms of Use for MarketMitra covering APMC market rates, farm weather guidance, crop checks, Mitra Link community rules, and account usage.";

const LAST_UPDATED = "23 September 2026";

const EASE_EXECUTIVE = [0.22, 1, 0.36, 1] as const;

const TACTILE_CARD_CLASS =
  "w-full rounded-2xl border border-slate-900/[0.07] bg-white shadow-[0_10px_25px_-5px_rgba(15,23,42,0.07),0_4px_10px_-4px_rgba(20,83,45,0.05),inset_0_1px_0_rgba(255,255,255,0.95)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-6px_rgba(15,23,42,0.10),0_6px_14px_-4px_rgba(20,83,45,0.08),inset_0_1px_0_rgba(255,255,255,1)] active:scale-[0.99]";

export const Route = createFileRoute("/terms")({
  head: () =>
    buildPageHead({
      title: TITLE,
      description: DESC,
      path: "/terms",
    }),
  component: TermsPage,
});

const KEY_PRINCIPLES = [
  {
    icon: BarChart3,
    title: "Reported rates, not offers",
    body: "Published APMC figures reflect reported market conditions—not a guaranteed price at the mandi.",
  },
  {
    icon: CloudSun,
    title: "Guidance is advisory",
    body: "Weather forecasts and crop checks assist planning and should always be checked against real field conditions.",
  },
  {
    icon: Handshake,
    title: "Farmer-to-farmer agreements",
    body: "Mitra Link helps neighbours connect; pricing, payments, and safety stay between the farmers involved.",
  },
] as const;

const SECTIONS = [
  {
    number: "01",
    shortLabel: "Purpose",
    heading: "Platform purpose",
    body: [
      "MarketMitra is an agricultural information and local coordination platform built for Indian farmers. By creating an account or using MarketMitra, you agree to use the service responsibly and in accordance with these Terms of Use.",
      "MarketMitra brings together published mandi rates, farm weather updates, crop health guidance, government scheme details, and local equipment sharing in one place. It is an information and coordination tool—not a broker, buyer, or guarantee of any agricultural or financial outcome.",
    ],
  },
  {
    number: "02",
    shortLabel: "APMC Rates",
    heading: "APMC market rate information",
    body: [
      "MarketMitra displays market price records sourced from public agricultural reporting networks such as AGMARKNET and government-published datasets where available. Always review the market name, commodity variety, reporting date, and freshness status shown alongside each rate.",
      "A displayed rate is a reported historical or daily figure, not a binding offer or guaranteed selling price. Actual mandi realizations vary based on crop quality, variety, grade, moisture, daily arrivals, local demand, commissions, and negotiation.",
      "MarketMitra does not promise that a listed rate will be available when you reach a mandi or that acting on published figures will result in a specific profit or income.",
    ],
  },
  {
    number: "03",
    shortLabel: "Weather",
    heading: "Weather and farming guidance",
    body: [
      "Local weather data and field-window indicators are provided to support day-to-day farm planning. Weather patterns can shift rapidly, and micro-climate conditions on your farm may differ from regional forecasts.",
      "Any spraying, irrigation, harvesting, or field-planning suggestions are strictly advisory. Before making major crop or input decisions, weigh real field observations, crop growth stage, and advice from a qualified local agricultural specialist.",
    ],
  },
  {
    number: "04",
    shortLabel: "Crop Checks",
    heading: "Crop diagnosis and automated guidance",
    body: [
      "Photo-based crop checks and chat assistance generate automated suggestions from the photos and details you provide. Automated guidance can be incomplete or inaccurate and must never be treated as a confirmed agronomic diagnosis.",
      "Automated tools inside MarketMitra are meant to help you ask better questions—not replace a qualified agronomist, Krishi Vigyan Kendra (KVK) specialist, or local agriculture officer.",
      "Never rely on an automated suggestion to override an official product label, legal restriction, or expert recommendation. Always follow registered product labels, approved doses, protective safety directions, and pre-harvest waiting periods.",
    ],
  },
  {
    number: "05",
    shortLabel: "Mitra Link",
    heading: "Mitra Link community rules",
    body: [
      "Mitra Link helps farmers discover and coordinate tractors, harvesters, crates, and other farm resources with nearby neighbours. MarketMitra only provides the discovery and matching tool; it does not create a rental contract or guarantee the condition, safety, or availability of any listed item.",
      "The farmers involved are solely responsible for agreeing on rental pricing, schedules, payments, machine condition, operation, and safety. MarketMitra is not a party to private arrangements made through Mitra Link.",
      "You must only list resources that you genuinely own or are authorized to share, keep pricing and availability accurate, and provide truthful contact details. Unsafe, misleading, or prohibited listings may be removed.",
      "Contact numbers shared through Mitra Link may only be used for the legitimate farming request for which they were shared. Harassment, spam, fraud, or misuse of another farmer's details is strictly prohibited.",
    ],
  },
  {
    number: "06",
    shortLabel: "Account",
    heading: "Account usage and permissions",
    body: [
      "You are responsible for keeping your profile information accurate and safeguarding your login credentials. Do not allow another person to use your account in a way that misrepresents your identity on the platform.",
      "If you notice unauthorized access or incorrect account details, contact us promptly so we can review and help secure your account.",
      "Device permissions such as location or notifications are requested only for features that rely on them. You may change or revoke permissions at any time through your phone or browser settings, though location-based prices and weather may require manual district selection instead.",
    ],
  },
  {
    number: "07",
    shortLabel: "Acceptable Use",
    heading: "Acceptable use",
    body: [
      "Use MarketMitra only for lawful agricultural information and community coordination. Do not attempt to bypass access controls, disrupt service availability, upload malicious files, or overload platform infrastructure.",
      "Do not scrape, copy, resell, or republish MarketMitra data or original software in violation of applicable laws or rights. Do not impersonate another farmer, mandi official, government agency, or MarketMitra representative.",
      "Accounts or listings that violate these rules or pose a safety or fraud risk to other users may be restricted or removed without prior notice.",
    ],
  },
  {
    number: "08",
    shortLabel: "Liability",
    heading: "Service availability and limitation of liability",
    body: [
      "MarketMitra relies on third-party market feeds, weather services, mobile networks, and device permissions. Data may occasionally be delayed, incomplete, or temporarily unavailable.",
      'MarketMitra is provided on an "as-is" and "as-available" basis. To the fullest extent permitted by applicable law, MarketMitra is not liable for direct or indirect losses arising from reliance on reported mandi rates, weather forecasts, automated crop suggestions, farmer-to-farmer rentals, equipment use, or service interruptions.',
      "You remain responsible for evaluating decisions in light of your own farm conditions and independently verifying information whenever significant financial, crop-health, or safety consequences are involved.",
    ],
  },
  {
    number: "09",
    shortLabel: "Contact",
    heading: "Updates, intellectual property, and contact",
    body: [
      "We may update these Terms of Use as MarketMitra adds new tools, datasets, or workflows. Whenever material updates are made, we will publish the revised terms and update the effective date at the top of this page.",
      "MarketMitra's name, logo, interface design, software, and original content remain protected under applicable intellectual-property laws. You may use the app as intended, but you may not copy or present MarketMitra's materials as your own.",
      "For questions, corrections, or grievances regarding MarketMitra or these Terms of Use, write to hello.marketmitra@gmail.com.",
    ],
  },
] as const;

function TermsPage() {
  const prefersReducedMotion = useReducedMotion();

  const revealInitial = prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 };
  const revealTarget = { opacity: 1, y: 0 };

  return (
    <Screen className="!px-3 sm:!px-6 lg:!px-4">
      <TopBar
        title="Terms of Use"
        subtitle={`Last updated ${LAST_UPDATED}`}
        back="/settings"
      />

      <main className="mx-auto w-full max-w-4xl space-y-4 pb-6 pt-3 md:space-y-6 md:pb-12 md:pt-8">
        {/* DOCUMENT HEADER CARD */}
        <motion.header
          initial={revealInitial}
          animate={revealTarget}
          transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: EASE_EXECUTIVE }}
          className={`${TACTILE_CARD_CLASS} p-4 sm:p-5 md:p-7`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#14532d]">
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              Legal · MarketMitra
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800/15 bg-emerald-50/90 px-2.5 py-1 text-[11px] font-semibold text-[#14532d]">
              <Calendar className="size-3 shrink-0" aria-hidden="true" />
              Effective: {LAST_UPDATED}
            </span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl">
            Terms of Use
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-slate-600 md:text-[15px] md:leading-7">
            Clear, plain-English terms explaining how MarketMitra works, where market and
            weather data comes from, what automated crop guidance can and cannot do, and how
            farmers coordinate safely on Mitra Link.
          </p>
        </motion.header>

        {/* KEY PRINCIPLES — 3 TACTILE 3D CARDS */}
        <section
          aria-label="Key principles"
          className="grid grid-cols-1 gap-3 md:grid-cols-3"
        >
          {KEY_PRINCIPLES.map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.title}
                initial={revealInitial}
                whileInView={revealTarget}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.35,
                  delay: prefersReducedMotion ? 0 : index * 0.05,
                  ease: EASE_EXECUTIVE,
                }}
                className={`${TACTILE_CARD_CLASS} flex items-start gap-3 p-4 md:flex-col md:gap-2.5 md:p-5`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-emerald-800/15 bg-emerald-50 text-[#14532d] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                  <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm font-extrabold leading-snug text-slate-900">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {item.body}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </section>

        {/* COMPACT HORIZONTAL SCROLLABLE CONTENTS RAIL */}
        <nav aria-label="Jump to section" className="w-full">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1 md:flex-wrap md:overflow-visible">
            {SECTIONS.map((section) => (
              <a
                key={section.number}
                href={`#terms-${section.number}`}
                className="press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-900/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-[0_3px_10px_-3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-800/30 hover:bg-emerald-50/70 hover:text-[#14532d]"
              >
                <span className="font-mono text-[10.5px] font-bold text-[#14532d]">
                  {section.number}
                </span>
                <span>{section.shortLabel}</span>
              </a>
            ))}
          </div>
        </nav>

        {/* NUMBERED LEGAL SECTIONS — FULL-WIDTH TACTILE 3D CARDS */}
        <div className="space-y-3 md:space-y-4">
          {SECTIONS.map((section, index) => (
            <motion.section
              key={section.number}
              id={`terms-${section.number}`}
              initial={revealInitial}
              whileInView={revealTarget}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.35,
                delay: prefersReducedMotion ? 0 : Math.min(index * 0.03, 0.12),
                ease: EASE_EXECUTIVE,
              }}
              className={`${TACTILE_CARD_CLASS} scroll-mt-24 p-4 sm:p-5 md:p-6`}
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-emerald-800/15 bg-emerald-50 font-mono text-xs font-extrabold text-[#14532d] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                  {section.number}
                </span>
                <h2 className="min-w-0 font-display text-base font-extrabold leading-snug tracking-tight text-slate-900 md:text-lg">
                  {section.heading}
                </h2>
              </div>

              <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 text-sm leading-relaxed text-slate-600 md:text-[15px] md:leading-7">
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </motion.section>
          ))}
        </div>

        {/* GROUNDED DEEP-EMERALD 3D CLOSING CARD */}
        <motion.section
          initial={revealInitial}
          whileInView={revealTarget}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: EASE_EXECUTIVE }}
          className="relative w-full overflow-hidden rounded-2xl border border-emerald-950/20 bg-gradient-to-br from-[#14532d] via-[#114526] to-[#0b2e1b] p-5 text-white shadow-[0_18px_38px_-12px_rgba(20,83,45,0.45),0_6px_16px_-6px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.18)] md:p-7"
        >
          {/* Subtle top specular glass sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/[0.08] to-transparent"
          />

          <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200">
                <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                Honest by design
              </span>

              <h2 className="mt-1.5 font-display text-xl font-extrabold tracking-tight text-white md:text-2xl">
                Sell smarter. Earn better.
              </h2>

              <p className="mt-1.5 text-xs leading-relaxed text-emerald-50/85 md:text-sm">
                Market rates, weather forecasts, and crop guidance are here to support your
                planning—not replace your judgment. Always confirm critical selling, input,
                and safety decisions against local mandi and field conditions.
              </p>

              <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-100/80">
                <Mail className="size-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <a
                  href="mailto:hello.marketmitra@gmail.com"
                  className="underline decoration-emerald-200/40 underline-offset-4 transition-colors hover:text-white"
                >
                  hello.marketmitra@gmail.com
                </a>
              </p>
            </div>

            <Link
              to="/about"
              className="press inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-extrabold text-[#14532d] shadow-[0_6px_16px_-4px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,1)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-emerald-50 md:h-11 md:px-5 md:text-sm"
            >
              <span>About MarketMitra</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </motion.section>
      </main>
    </Screen>
  );
}
