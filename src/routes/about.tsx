import { createFileRoute, Link } from "@tanstack/react-router";
import { Screen, TopBar } from "@/components/app-shell";
import { LogoMark, PoweredByViOnly } from "@/components/brand";
import { Reveal } from "@/components/reveal";
import { buildPageHead } from "@/lib/seo";
import {
  ArrowRight,
  BarChart3,
  CloudSun,
  Leaf,
  Mail,
  MapPinned,
  ShieldCheck,
  Sprout,
  Target,
  Wallet,
} from "lucide-react";

export const Route = createFileRoute("/about")({
  head: () =>
    buildPageHead({
      title: "About MarketMitra | Official Market Prices & Farm Guidance",
      description:
        "Learn about MarketMitra, powered by viONLY AI — bringing market prices, weather updates, crop guidance, and agricultural tools together for farmers.",
      path: "/about",
    }),
  component: AboutPage,
});

const decisions = [
  {
    number: "01",
    icon: Wallet,
    label: "Sell",
    title: "Know where your crop makes sense.",
    body: "Market information should reach you before the journey begins — not after you arrive at the market.",
  },
  {
    number: "02",
    icon: ShieldCheck,
    label: "Protect",
    title: "Notice crop problems earlier.",
    body: "When something looks wrong in the field, getting useful guidance early can matter more than getting it later.",
  },
  {
    number: "03",
    icon: CloudSun,
    label: "Plan",
    title: "Know what the day looks like.",
    body: "Weather and field conditions can change the plan. MarketMitra puts that information where the decision happens.",
  },
] as const;

const pillars = [
  {
    icon: BarChart3,
    title: "Market awareness",
    body: "Understand published APMC rates before deciding where to sell.",
  },
  {
    icon: CloudSun,
    title: "Field weather",
    body: "Keep local weather and rain outlook visible when planning the day.",
  },
  {
    icon: Leaf,
    title: "Crop guidance",
    body: "Get practical information when your crop needs attention.",
  },
] as const;

const questions = [
  { label: "Market", text: "Is there a better option nearby?" },
  { label: "Journey", text: "Will the extra distance make sense?" },
  { label: "Conditions", text: "What could change today's plan?" },
] as const;

const answers = [
  {
    icon: BarChart3,
    title: "Compare markets",
    body: "Understand published APMC market rates across nearby markets.",
  },
  {
    icon: MapPinned,
    title: "Consider the journey",
    body: "Put transport distance and selling decisions together.",
  },
  {
    icon: CloudSun,
    title: "Check the conditions",
    body: "See local weather and rain chances before planning.",
  },
] as const;

const CARD_BASE =
  "w-full rounded-2xl border border-slate-900/[0.08] bg-white shadow-[0_10px_25px_-6px_rgba(15,23,42,0.07),0_4px_10px_-4px_rgba(20,83,45,0.05),inset_0_1px_0_rgba(255,255,255,0.95)]";

function AboutPage() {
  return (
    <Screen className="!px-3.5 sm:!px-6 lg:!px-4">
      <TopBar title="About us" subtitle="MarketMitra" back="/home" />

      <div className="mx-auto w-full max-w-5xl space-y-5 pb-4 pt-3 md:space-y-10 md:pt-6 lg:space-y-12 lg:pt-8">
        {/* HERO */}
        <Reveal>
          <section
            className="relative w-full overflow-hidden rounded-2xl p-5 text-ink-foreground shadow-[0_18px_40px_-14px_rgba(11,46,27,0.45)] md:rounded-[2rem] md:p-10 lg:p-12"
            style={{
              backgroundImage: "var(--gradient-ink)",
            }}
          >
            <div className="pointer-events-none absolute -right-24 -top-24 size-[360px] rounded-full bg-primary/20 blur-[90px]" />
            <div className="pointer-events-none absolute -bottom-28 -left-20 size-[260px] rounded-full bg-primary/10 blur-[80px]" />

            <div className="relative flex flex-col justify-between gap-6 md:gap-10">
              <div>
                <span className="glass-dark inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em]">
                  <Sprout className="size-3.5" aria-hidden="true" />
                  Built around the farmer
                </span>

                <h1 className="mt-4 max-w-3xl font-display text-[26px] font-extrabold leading-[1.08] tracking-tight sm:text-4xl md:mt-6 lg:text-6xl">
                  The farmer has the crop.{" "}
                  <span className="text-primary-glow">
                    The question is what to do next.
                  </span>
                </h1>

                <p className="mt-3.5 max-w-2xl text-sm leading-relaxed opacity-85 md:mt-5 md:text-base lg:text-lg">
                  MarketMitra brings important agricultural information into one
                  place — so farmers can understand the situation before making
                  the next decision.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Link
                  to="/crops"
                  className="press grad-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-primary-foreground shadow-[var(--shadow-float)] md:h-12 md:rounded-2xl md:px-6"
                >
                  Explore MarketMitra
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>

                <div className="glass-dark inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold md:h-12 md:rounded-2xl md:px-5">
                  <Target className="size-4 shrink-0 text-primary-glow" aria-hidden="true" />
                  Sell Smarter. Earn Better.
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        {/* THE CORE IDEA */}
        <Reveal>
          <section className="flex w-full flex-col gap-3 px-0.5 md:flex-row md:items-end md:justify-between md:gap-6">
            <div className="max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                The idea
              </p>

              <h2 className="mt-1.5 font-display text-2xl font-extrabold leading-tight sm:text-3xl lg:text-4xl">
                Information already exists.{" "}
                <span className="text-muted-foreground">
                  The timing is what matters.
                </span>
              </h2>
            </div>

            <p className="max-w-md text-sm leading-relaxed text-muted-foreground md:text-[15px]">
              A farmer can have a good harvest and still face difficult
              decisions. Which market? What is happening with the weather? Does
              the crop need attention? MarketMitra is built around those
              moments.
            </p>
          </section>
        </Reveal>

        {/* BEFORE / AFTER */}
        <Reveal>
          <section className={`${CARD_BASE} overflow-hidden md:rounded-[2rem]`}>
            <div className="grid grid-cols-1 lg:grid-cols-2">
              {/* BEFORE */}
              <div className="bg-slate-50/80 p-4 sm:p-5 md:p-8 lg:border-r lg:border-slate-200/80 lg:p-10">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  Without the right information
                </p>

                <h3 className="mt-2 font-display text-xl font-extrabold leading-tight md:mt-3 md:text-2xl lg:text-3xl">
                  “Should I sell here?”
                </h3>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:mt-6 lg:grid-cols-1 lg:gap-3">
                  {questions.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] md:rounded-2xl md:p-4"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {item.label}
                      </p>
                      <p className="mt-1 text-sm font-bold leading-snug text-foreground">
                        {item.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* WITH MARKETMITRA */}
              <div className="border-t border-slate-200/80 bg-white p-4 sm:p-5 md:p-8 lg:border-t-0 lg:p-10">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                  With MarketMitra
                </p>

                <h3 className="mt-2 font-display text-xl font-extrabold leading-tight md:mt-3 md:text-2xl lg:text-3xl">
                  “Now I can check before I decide.”
                </h3>

                <div className="mt-4 space-y-2.5 lg:mt-6 lg:space-y-3">
                  {answers.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="flex items-center gap-3 rounded-xl border border-emerald-800/12 bg-emerald-50/55 p-3.5 md:gap-4 md:rounded-2xl md:p-4"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary md:size-10">
                          <Icon className="size-4.5 md:size-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold leading-snug text-foreground">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                            {item.body}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        {/* THREE DECISIONS */}
        <Reveal>
          <section className="w-full">
            <div className="flex flex-col gap-2 px-0.5 md:flex-row md:items-end md:justify-between md:gap-6">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                  One platform
                </p>

                <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl lg:text-4xl">
                  Three decisions. One place.
                </h2>
              </div>

              <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                MarketMitra is not designed to make agriculture more
                complicated. It is designed to make the next decision clearer.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:mt-6 md:grid-cols-3 md:gap-4">
              {decisions.map((item, index) => {
                const Icon = item.icon;
                return (
                  <Reveal key={item.number} delay={index * 70}>
                    <article
                      className={`${CARD_BASE} hover-lift group relative flex h-full flex-col overflow-hidden p-4 transition-all duration-200 hover:-translate-y-0.5 md:p-6`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition-transform duration-200 group-hover:scale-105 md:size-11 md:rounded-2xl">
                            <Icon className="size-4.5 md:size-5" aria-hidden="true" />
                          </span>
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-primary">
                            {item.label}
                          </span>
                        </div>

                        <span className="font-mono text-xs font-bold text-muted-foreground">
                          {item.number}
                        </span>
                      </div>

                      <h3 className="mt-3.5 font-display text-lg font-extrabold leading-snug text-foreground md:mt-5 md:text-xl">
                        {item.title}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {item.body}
                      </p>

                      <div className="absolute bottom-0 left-0 h-0.5 w-full origin-left scale-x-0 bg-primary transition-transform duration-300 group-hover:scale-x-100" />
                    </article>
                  </Reveal>
                );
              })}
            </div>
          </section>
        </Reveal>

        {/* WHY MARKETMITRA */}
        <Reveal>
          <section
            className="relative w-full overflow-hidden rounded-2xl p-5 shadow-[0_18px_40px_-14px_rgba(11,46,27,0.4)] md:rounded-[2rem] md:p-10 lg:p-12"
            style={{
              backgroundImage: "var(--gradient-ink)",
            }}
          >
            <div className="pointer-events-none absolute -right-32 -top-32 size-80 rounded-full bg-primary/15 blur-[90px]" />

            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
              <div className="max-w-xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary-glow">
                  Why MarketMitra
                </p>

                <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight text-ink-foreground sm:text-3xl lg:text-5xl">
                  Not another dashboard.{" "}
                  <span className="opacity-65">A clearer next move.</span>
                </h2>

                <p className="mt-3 max-w-lg text-sm leading-relaxed text-ink-foreground/75 md:mt-4 lg:text-base">
                  Agricultural information can be difficult to navigate when it
                  is spread across different places. MarketMitra brings the
                  pieces together around the decisions farmers actually make.
                </p>
              </div>

              <div className="grid w-full grid-cols-1 gap-2.5 lg:max-w-md lg:gap-3">
                {pillars.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="glass-dark flex items-center gap-3 rounded-xl p-3.5 transition-transform duration-200 hover:translate-x-0.5 md:gap-4 md:rounded-2xl md:p-4"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-glow">
                        <Icon className="size-4.5 md:size-5" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-ink-foreground">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-foreground/65">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </Reveal>

        {/* OUR PRINCIPLE */}
        <Reveal>
          <section className={`${CARD_BASE} flex items-start gap-3.5 p-4 sm:p-5 md:items-center md:gap-6 md:rounded-[2rem] md:p-8 lg:p-10`}>
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 md:size-16 md:rounded-2xl">
              <Target className="size-5 text-primary md:size-7" aria-hidden="true" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                Our principle
              </p>

              <h2 className="mt-1 font-display text-lg font-extrabold leading-snug md:mt-2 md:text-2xl lg:text-3xl">
                Useful information beats more information.
              </h2>

              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground md:mt-2.5">
                Every feature has to earn its place. If it does not help a
                farmer understand the market, protect the crop, plan the day, or
                make the next decision, it does not belong in the experience.
              </p>
            </div>
          </section>
        </Reveal>

        {/* ABOUT MARKETMITRA + POWERED BY VIONLY AI & CONTACT EMAIL */}
        <Reveal>
          <section className={`${CARD_BASE} overflow-hidden md:rounded-[2rem]`}>
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="p-4 sm:p-5 md:p-8 lg:col-span-7 lg:border-r lg:border-slate-200/80 lg:p-10">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                  About
                </p>

                <div className="mt-3.5 flex items-center gap-3.5 md:mt-5 md:gap-4">
                  <LogoMark className="size-12 md:size-14" />

                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-extrabold md:text-2xl">
                      MarketMitra
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
                      Agricultural technology
                    </p>
                  </div>
                </div>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground md:mt-5 lg:text-[15px]">
                  MarketMitra is an agriculture-focused digital technology
                  platform created to make useful agricultural information
                  easier to understand and act on.
                </p>

                {/* Powered by viONLY AI paired directly with MarketMitra contact email */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-slate-200/75 pt-4">
                  <PoweredByViOnly variant="card" />

                  <a
                    href="mailto:hello.marketmitra@gmail.com"
                    className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-emerald-900/12 bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-[#14532d] transition-colors hover:bg-emerald-100/80"
                  >
                    <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">hello.marketmitra@gmail.com</span>
                  </a>
                </div>
              </div>

              <div className="flex flex-col justify-center border-t border-slate-200/80 bg-slate-50/75 p-4 sm:p-5 md:p-8 lg:col-span-5 lg:border-t-0 lg:p-10">
                <p className="font-display text-xl font-extrabold leading-tight text-foreground md:text-2xl lg:text-[26px]">
                  “Build technology that makes the next decision easier.”
                </p>

                <div className="mt-4 flex flex-wrap gap-2 md:mt-6">
                  <span className="rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs">
                    Agriculture
                  </span>
                  <span className="rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs">
                    Technology
                  </span>
                  <span className="rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs">
                    Real-world decisions
                  </span>
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        {/* FINAL CTA */}
        <Reveal>
          <section className="px-1 py-4 text-center md:py-8">
            <div className="mx-auto max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                The next decision
              </p>

              <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl lg:text-5xl">
                Don&apos;t just know what is happening.{" "}
                <span className="text-muted-foreground">
                  Know what to look at next.
                </span>
              </h2>

              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground md:mt-4">
                MarketMitra is built to bring the right information closer to
                the moment it becomes useful.
              </p>

              <Link
                to="/home"
                className="press grad-primary mt-5 inline-flex h-11 items-center gap-2 rounded-xl px-6 text-sm font-bold text-primary-foreground shadow-[var(--shadow-float)] md:mt-7 md:h-12 md:rounded-2xl"
              >
                Open MarketMitra
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </Reveal>
      </div>
    </Screen>
  );
}
