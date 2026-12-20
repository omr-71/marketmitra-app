import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  CircleHelp,
  ExternalLink,
  FileCheck2,
  Globe,
  IndianRupee,
  Landmark,
  ListChecks,
  Phone,
  Share2,
  Smartphone,
  Users,
  XCircle,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { track } from "@/lib/analytics";
import type { Lang } from "@/lib/crops";
import { useLang } from "@/lib/i18n";
import { buildPageHead } from "@/lib/seo";
import {
  ALL_SEED_SCHEMES,
  buildSchemeWhatsAppUrl,
  findSeedSchemeBySlug,
  formatSchemeHumanDate,
  formatSchemeLevelBadge,
  isRecentlyAddedScheme,
  type FarmerScheme,
} from "@/lib/schemes";
import {
  publishedSchemesQueryOptions,
  useSavedSchemes,
  useSchemeDocChecklist,
} from "@/lib/schemes-client";

export const Route = createFileRoute("/_authenticated/schemes/$schemeId")({
  head: ({ params }) => {
    const scheme = findSeedSchemeBySlug(params.schemeId);
    const title = scheme
      ? `${scheme.shortTitle.en} | MarketMitra`
      : "Government Scheme Details | MarketMitra";
    const description = scheme
      ? scheme.summary.en
      : "Eligibility, benefits, documents checklist, and official portal steps for this Indian agriculture scheme.";
    return buildPageHead({
      title,
      description,
      path: `/schemes/${params.schemeId}`,
    });
  },
  component: SchemeDetailsPage,
});

const DETAIL_COPY: Record<
  Lang,
  {
    backTitle: string;
    notFound: string;
    backToSchemes: string;
    newBadge: string;
    seasonalBadge: string;
    benefitTile: string;
    whoTile: string;
    whenTile: string;
    modeTile: string;
    checkPortal: string;
    lastChecked: string;
    sourceLabel: string;
    howItWorks: string;
    amIEligible: string;
    canApplyIf: string;
    notEligibleIf: string;
    verifyRuleNote: string;
    documentsTitle: string;
    docsReady: (done: number, total: number) => string;
    docsHint: string;
    howToApply: string;
    officialApp: string;
    helplineLabel: string;
    callNow: string;
    faqTitle: string;
    relatedTitle: string;
    save: string;
    saved: string;
    whatsapp: string;
    applyOfficially: string;
  }
> = {
  en: {
    backTitle: "Scheme Details",
    notFound: "We could not find this scheme.",
    backToSchemes: "Back to all schemes",
    newBadge: "NEW",
    seasonalBadge: "SEASONAL",
    benefitTile: "Benefit",
    whoTile: "Who gets it",
    whenTile: "When to apply",
    modeTile: "Apply mode",
    checkPortal: "Check Portal",
    lastChecked: "Last checked",
    sourceLabel: "Source",
    howItWorks: "How this scheme helps",
    amIEligible: "Am I eligible?",
    canApplyIf: "You can apply if",
    notEligibleIf: "Not eligible if",
    verifyRuleNote: "Final approval follows the latest official circular on the government portal.",
    documentsTitle: "Documents Checklist",
    docsReady: (done, total) => `${done}/${total} ready`,
    docsHint: "Tap each item as you pack it for CSC, bank, or online upload.",
    howToApply: "How to apply",
    officialApp: "Official app",
    helplineLabel: "Toll-free helpline",
    callNow: "Call",
    faqTitle: "Common Questions",
    relatedTitle: "Related Schemes",
    save: "Save",
    saved: "Saved",
    whatsapp: "WhatsApp",
    applyOfficially: "Apply Officially",
  },
  mr: {
    backTitle: "योजनेचा तपशील",
    notFound: "ही योजना सापडली नाही.",
    backToSchemes: "सर्व योजनांवर परत जा",
    newBadge: "नवीन",
    seasonalBadge: "हंगामी",
    benefitTile: "फायदा",
    whoTile: "कोणाला मिळेल",
    whenTile: "कधी अर्ज कराल",
    modeTile: "अर्ज पद्धत",
    checkPortal: "पोर्टल उघडा",
    lastChecked: "शेवटची तपासणी",
    sourceLabel: "स्रोत",
    howItWorks: "योजनेबद्दल थोडक्यात",
    amIEligible: "मी पात्र आहे का?",
    canApplyIf: "तुम्ही अर्ज करू शकता जर",
    notEligibleIf: "पात्र नाही जर",
    verifyRuleNote: "अंतिम मंजुरी शासकीय पोर्टलवरील अद्ययावत शासन निर्णयानुसार होते.",
    documentsTitle: "लागणारी कागदपत्रे (चेकलिस्ट)",
    docsReady: (done, total) => `${done}/${total} तयार`,
    docsHint: "CSC किंवा बँकेत जाताना तयार असलेली कागदपत्रे टिक करून ठेवा.",
    howToApply: "कुठे व कसा अर्ज कराल?",
    officialApp: "अधिकृत अ‍ॅप",
    helplineLabel: "हेल्पलाइन क्रमांक",
    callNow: "कॉल करा",
    faqTitle: "शेतकऱ्यांचे सामान्य प्रश्न",
    relatedTitle: "संबंधित योजना",
    save: "जतन",
    saved: "जतन केले",
    whatsapp: "WhatsApp",
    applyOfficially: "अधिकृत अर्ज करा",
  },
  hi: {
    backTitle: "योजना विवरण",
    notFound: "यह योजना नहीं मिल सकी।",
    backToSchemes: "सभी योजनाओं पर वापस जाएँ",
    newBadge: "नई",
    seasonalBadge: "मौसमी",
    benefitTile: "लाभ",
    whoTile: "किसे मिलेगा",
    whenTile: "कब आवेदन करें",
    modeTile: "आवेदन का तरीका",
    checkPortal: "पोर्टल खोलें",
    lastChecked: "आखिरी जाँच",
    sourceLabel: "स्रोत",
    howItWorks: "योजना कैसे मदद करती है",
    amIEligible: "क्या मैं पात्र हूँ?",
    canApplyIf: "आप आवेदन कर सकते हैं यदि",
    notEligibleIf: "पात्र नहीं यदि",
    verifyRuleNote: "अंतिम स्वीकृति सरकारी पोर्टल के नवीनतम आदेश के अनुसार होती है।",
    documentsTitle: "ज़रूरी कागज़ात (चेकलिस्ट)",
    docsReady: (done, total) => `${done}/${total} तैयार`,
    docsHint: "CSC या बैंक जाने से पहले तैयार कागज़ात पर टिक लगा लें।",
    howToApply: "आवेदन कैसे करें",
    officialApp: "आधिकारिक ऐप",
    helplineLabel: "हेल्पलाइन नंबर",
    callNow: "कॉल करें",
    faqTitle: "अक्सर पूछे जाने वाले सवाल",
    relatedTitle: "मिलती-जुलती योजनाएँ",
    save: "सेव",
    saved: "सेव है",
    whatsapp: "WhatsApp",
    applyOfficially: "आधिकारिक आवेदन",
  },
};

function SchemeDetailsPage() {
  const { lang } = useLang();
  const { schemeId } = Route.useParams();
  const copy = DETAIL_COPY[lang];

  const schemesQuery = useQuery(publishedSchemesQueryOptions());
  const allSchemes = schemesQuery.data?.schemes ?? [...ALL_SEED_SCHEMES];

  const scheme = useMemo(
    () =>
      allSchemes.find(
        (item) =>
          item.slug.toLowerCase() === schemeId.toLowerCase() ||
          item.id.toLowerCase() === schemeId.toLowerCase(),
      ) ?? findSeedSchemeBySlug(schemeId),
    [allSchemes, schemeId],
  );

  const { isSaved, toggleSaved } = useSavedSchemes();
  const { checkedIds, toggleDoc } = useSchemeDocChecklist(scheme?.slug ?? schemeId);

  const relatedSchemes = useMemo<FarmerScheme[]>(() => {
    if (!scheme) return [];
    const bySlug = new Map(allSchemes.map((s) => [s.slug, s]));
    const explicit = (scheme.relatedSlugs ?? [])
      .map((slug) => bySlug.get(slug))
      .filter((s): s is FarmerScheme => Boolean(s && s.slug !== scheme.slug));
    if (explicit.length >= 2) return explicit.slice(0, 4);
    const sameCategory = allSchemes.filter(
      (s) =>
        s.slug !== scheme.slug &&
        !explicit.some((e) => e.slug === s.slug) &&
        (s.category === scheme.category || (scheme.level === "state" && s.stateCode === scheme.stateCode)),
    );
    return [...explicit, ...sameCategory].slice(0, 4);
  }, [allSchemes, scheme]);

  if (!scheme) {
    return (
      <Screen>
        <TopBar title={copy.backTitle} back="/schemes" settings={false} />
        <div className="mt-6 rounded-2xl border border-slate-200/80 bg-white p-6 text-center dark:border-white/[0.08] dark:bg-[#141A17]">
          <p className="text-sm font-bold text-foreground dark:text-[#F2F5F3]">{copy.notFound}</p>
          <Link
            to="/schemes"
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
          >
            {copy.backToSchemes}
          </Link>
        </div>
      </Screen>
    );
  }

  const saved = isSaved(scheme.slug);
  const isNew = scheme.status === "new" || isRecentlyAddedScheme(scheme.publishedAt);
  const levelBadge = formatSchemeLevelBadge(scheme, lang);
  const verifiedDate = formatSchemeHumanDate(scheme.verifiedAt, lang);
  const whatsappUrl = buildSchemeWhatsAppUrl(scheme, lang);
  const docsTotal = scheme.documents.length;
  const docsDone = scheme.documents.filter((d) => checkedIds.includes(d.id)).length;
  const docsPct = docsTotal > 0 ? Math.round((docsDone / docsTotal) * 100) : 0;

  const onPortalClick = () => track("scheme_portal_clicked", { label: scheme.title.en });

  return (
    <Screen>
      <TopBar title={scheme.shortTitle[lang]} back="/schemes" settings={false} />
      <main className="select-none pb-28 pt-2 [-webkit-tap-highlight-color:transparent] lg:pb-12">
        {/* 1. HERO SUMMARY CARD + 4-TILE QUICK FACTS */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-border/80 bg-muted/60 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]">
              {levelBadge}
            </span>
            {isNew && (
              <span className="rounded-full bg-[#15803D] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white dark:bg-[#10B981] dark:text-[#051A11]">
                {copy.newBadge}
              </span>
            )}
            {!isNew && scheme.status === "seasonal" && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
                {copy.seasonalBadge}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-[#10261B] dark:text-[#34D399]">
              <BadgeCheck className="size-3" />
              {scheme.sourceName}
            </span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-black leading-tight tracking-tight text-foreground dark:text-[#F2F5F3] sm:text-3xl">
            {scheme.shortTitle[lang]}
          </h1>
          {scheme.title[lang] !== scheme.shortTitle[lang] && (
            <p className="mt-1 text-xs font-medium text-muted-foreground dark:text-[#9AA8A0]">
              {scheme.title[lang]} · {scheme.dept[lang]}
            </p>
          )}

          {/* 4-Tile Quick Facts Grid */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-[#15803D]/20 bg-[#15803D]/[0.05] p-3 dark:border-[#22C55E]/25 dark:bg-[#10261B]">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#15803D] dark:text-[#34D399]">
                <IndianRupee className="size-3.5" />
                <span>{copy.benefitTile}</span>
              </div>
              <p className="mt-1 text-sm font-bold leading-snug text-foreground dark:text-[#F2F5F3]">
                {scheme.benefitHeadline[lang]}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/30 p-3 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                <Users className="size-3.5" />
                <span>{copy.whoTile}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs font-semibold leading-relaxed text-foreground dark:text-[#F2F5F3]">
                {scheme.whoEligible[lang][0] ?? "—"}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/30 p-3 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                <Calendar className="size-3.5" />
                <span>{copy.whenTile}</span>
              </div>
              <p className="mt-1 text-xs font-bold text-foreground dark:text-[#F2F5F3]">
                {scheme.deadlineText[lang]}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/30 p-3 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                <Globe className="size-3.5" />
                <span>{copy.modeTile}</span>
              </div>
              <p className="mt-1 text-xs font-bold text-foreground dark:text-[#F2F5F3]">
                {scheme.applyMode[lang]}
              </p>
            </div>
          </div>

          {/* Primary Portal CTA + Last Checked Date */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4 dark:border-white/[0.08]">
            <a
              href={scheme.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onPortalClick}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-extrabold text-primary-foreground shadow-xs transition-transform duration-150 active:scale-[0.98]"
            >
              <span>{copy.checkPortal}</span>
              <ExternalLink className="size-3.5" />
            </a>

            <p className="text-[11px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
              {copy.lastChecked}: {verifiedDate}
            </p>
          </div>
        </section>

        {/* 2. PRACTICAL BREAKDOWN (distinct info — no repeating benefit headline!) */}
        <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#141A17] sm:p-5">
          <div className="flex items-center gap-2">
            <Landmark className="size-4 text-[#15803D] dark:text-[#34D399]" />
            <h2 className="font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
              {copy.howItWorks}
            </h2>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground dark:text-[#9AA8A0]">
            {scheme.summary[lang]}
          </p>
        </section>

        {/* 3. AM I ELIGIBLE? (Two clear sections: You can apply / Not eligible) */}
        <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#141A17] sm:p-5">
          <h2 className="font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
            {copy.amIEligible}
          </h2>

          <div className={`mt-3 grid gap-3 ${scheme.whoExcluded[lang].length > 0 ? "md:grid-cols-2" : ""}`}>
            <div className="rounded-xl border border-emerald-600/20 bg-emerald-50/50 p-3.5 dark:border-[#22C55E]/25 dark:bg-[#10261B]/70">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#15803D] dark:text-[#34D399]">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{copy.canApplyIf}</span>
              </p>
              <ul className="mt-2.5 space-y-2">
                {scheme.whoEligible[lang].map((line) => (
                  <li
                    key={line}
                    className="flex gap-2 text-xs leading-relaxed text-foreground dark:text-[#F2F5F3]"
                  >
                    <Check className="mt-0.5 size-3.5 shrink-0 text-[#15803D] dark:text-[#34D399]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            {scheme.whoExcluded[lang].length > 0 && (
              <div className="rounded-xl border border-rose-500/20 bg-rose-50/50 p-3.5 dark:border-rose-400/20 dark:bg-rose-950/25">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                  <XCircle className="size-4 shrink-0" />
                  <span>{copy.notEligibleIf}</span>
                </p>
                <ul className="mt-2.5 space-y-2">
                  {scheme.whoExcluded[lang].map((line) => (
                    <li
                      key={line}
                      className="flex gap-2 text-xs leading-relaxed text-foreground dark:text-[#F2F5F3]"
                    >
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-rose-500 dark:bg-rose-400" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground dark:text-[#9AA8A0]">
            {copy.verifyRuleNote}
          </p>
        </section>

        {/* 4. INTERACTIVE DOCUMENTS CHECKLIST (persisted in localStorage) */}
        {docsTotal > 0 && (
          <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#141A17] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="size-4 text-[#15803D] dark:text-[#34D399]" />
                <h2 className="font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
                  {copy.documentsTitle}
                </h2>
              </div>
              <span className="rounded-full bg-[#15803D]/10 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]">
                {copy.docsReady(docsDone, docsTotal)}
              </span>
            </div>

            {/* Mini Progress Bar */}
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted dark:bg-[#1C2420]">
              <div
                className="h-full rounded-full bg-[#15803D] transition-all duration-200 dark:bg-[#10B981]"
                style={{ width: `${docsPct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground dark:text-[#9AA8A0]">
              {copy.docsHint}
            </p>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {scheme.documents.map((doc) => {
                const checked = checkedIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleDoc(doc.id)}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left text-xs font-semibold transition-transform duration-150 active:scale-[0.985] ${
                      checked
                        ? "border-[#22C55E] bg-[#15803D]/[0.07] text-foreground dark:bg-[#10261B] dark:text-[#F2F5F3]"
                        : "border-border/80 bg-muted/25 text-foreground dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                    }`}
                  >
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-md border ${
                        checked
                          ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#051A11]"
                          : "border-border bg-white dark:border-white/20 dark:bg-[#141A17]"
                      }`}
                    >
                      {checked && <Check className="size-3.5" strokeWidth={3} />}
                    </span>
                    <span className={checked ? "line-through opacity-75" : ""}>
                      {doc.label[lang]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 5. HOW TO APPLY + HELPLINE + OFFICIAL APP */}
        <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#141A17] sm:p-5">
          <div className="flex items-center gap-2">
            <ListChecks className="size-4 text-[#15803D] dark:text-[#34D399]" />
            <h2 className="font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
              {copy.howToApply}
            </h2>
          </div>

          <ol className="mt-3.5 space-y-3">
            {scheme.applySteps[lang].map((step, idx) => (
              <li
                key={step}
                className="flex items-start gap-3 text-xs leading-relaxed text-foreground dark:text-[#F2F5F3] sm:text-sm"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-extrabold tabular-nums text-primary-foreground">
                  {idx + 1}
                </span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>

          {/* Direct Portal, Official App & Click-to-Call Helpline Chips */}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border/70 pt-3.5 dark:border-white/[0.08]">
            <a
              href={scheme.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onPortalClick}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/35 px-3 py-2 text-xs font-bold text-[#15803D] transition-transform duration-150 active:scale-[0.97] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#34D399]"
            >
              <Globe className="size-3.5" />
              <span className="max-w-[200px] truncate">{scheme.portalUrl.replace(/^https?:\/\//, "")}</span>
              <ExternalLink className="size-3" />
            </a>

            {scheme.appName && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/35 px-3 py-2 text-xs font-semibold text-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]">
                <Smartphone className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
                <span>
                  {copy.officialApp}: {scheme.appName}
                </span>
              </span>
            )}

            {scheme.helpline && (
              <a
                href={`tel:${scheme.helpline.replace(/[^0-9+]/g, "")}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#15803D]/30 bg-[#15803D]/10 px-3 py-2 text-xs font-extrabold tabular-nums text-[#15803D] transition-transform duration-150 active:scale-[0.97] dark:border-[#22C55E]/35 dark:bg-[#10261B] dark:text-[#34D399]"
              >
                <Phone className="size-3.5" />
                <span>
                  {copy.callNow} {scheme.helpline}
                </span>
              </a>
            )}
          </div>
        </section>

        {/* 6. REAL PRACTICAL FAQs (hidden completely if scheme has no verified FAQs) */}
        {scheme.faqs.length > 0 && (
          <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#141A17] sm:p-5">
            <div className="flex items-center gap-2">
              <CircleHelp className="size-4 text-[#15803D] dark:text-[#34D399]" />
              <h2 className="font-display text-base font-extrabold text-foreground dark:text-[#F2F5F3]">
                {copy.faqTitle}
              </h2>
            </div>
            <Accordion type="single" collapsible className="mt-2">
              {scheme.faqs.map((faq, idx) => (
                <AccordionItem key={idx} value={`faq-${idx}`} className="border-border/70 dark:border-white/[0.08]">
                  <AccordionTrigger className="text-left text-xs font-bold leading-snug text-foreground dark:text-[#F2F5F3] sm:text-sm">
                    {faq.q[lang]}
                  </AccordionTrigger>
                  <AccordionContent className="text-xs leading-relaxed text-muted-foreground dark:text-[#9AA8A0] sm:text-sm">
                    {faq.a[lang]}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        )}

        {/* 7. RELATED SCHEMES ROW */}
        {relatedSchemes.length > 0 && (
          <section className="mt-4">
            <h2 className="font-display text-sm font-extrabold text-foreground dark:text-[#F2F5F3]">
              {copy.relatedTitle}
            </h2>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
              {relatedSchemes.map((rel) => (
                <Link
                  key={rel.slug}
                  to="/schemes/$schemeId"
                  params={{ schemeId: rel.slug }}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-transform duration-150 active:scale-[0.985] dark:border-white/[0.08] dark:bg-[#141A17]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-xs font-extrabold text-foreground dark:text-[#F2F5F3]">
                      {rel.shortTitle[lang]}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] font-semibold text-[#15803D] dark:text-[#34D399]">
                      {rel.benefitHeadline[lang]}
                    </p>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* 8. COMPACT STICKY BOTTOM ACTION BAR (positioned cleanly above bottom nav on mobile) */}
      <div
        data-no-tab-swipe="true"
        className="fixed inset-x-0 bottom-[calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+76px)] z-30 mx-auto w-full max-w-[520px] px-3.5 lg:bottom-4 lg:left-[18rem] lg:right-4 lg:max-w-2xl"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/96 p-2 shadow-[0_10px_28px_-10px_rgba(15,23,42,0.22)] dark:border-white/12 dark:bg-[#141A17]/96 dark:shadow-none">
          <button
            type="button"
            onClick={() => toggleSaved(scheme.slug)}
            aria-label={saved ? copy.saved : copy.save}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-transform duration-150 active:scale-[0.97] ${
              saved
                ? "border-[#22C55E] bg-[#15803D]/10 text-[#15803D] dark:bg-[#10261B] dark:text-[#34D399]"
                : "border-border bg-muted/40 text-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
            }`}
          >
            <Bookmark className={`size-4 ${saved ? "fill-current" : ""}`} />
            <span className="hidden sm:inline">{saved ? copy.saved : copy.save}</span>
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={copy.whatsapp}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-3 text-xs font-bold text-foreground transition-transform duration-150 active:scale-[0.97] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
          >
            <Share2 className="size-4 text-[#15803D] dark:text-[#34D399]" />
            <span className="hidden sm:inline">{copy.whatsapp}</span>
          </a>

          <a
            href={scheme.portalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onPortalClick}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground transition-transform duration-150 active:scale-[0.98]"
          >
            <span>{copy.applyOfficially}</span>
            <ExternalLink className="size-3.5" />
          </a>
        </div>
      </div>
    </Screen>
  );
}
