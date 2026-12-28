import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  Globe,
  Phone,
  RotateCcw,
  Share2,
  Smartphone,
  Sparkles,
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
import { useLocationContext } from "@/lib/location";
import { recordMitraActivity } from "@/lib/mitraActivity";
import { buildPageHead } from "@/lib/seo";
import { useSession } from "@/lib/session";
import {
  ALL_SEED_SCHEMES,
  buildMissingDocsWhatsAppUrl,
  buildSchemeWhatsAppUrl,
  extractCleanDomain,
  extractSchemeShortMetric,
  findSeedSchemeBySlug,
  formatCompactCardTitle,
  formatSchemeHumanDate,
  getDocumentMicroTip,
  getRelatedSchemesWithReason,
  getStateNameByCode,
  isMacroPackageScheme,
  isRecentlyAddedScheme,
  resolveStateCode,
  type FarmerScheme,
  type RelatedSchemeItem,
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
    centralLabel: string;
    newBadge: string;
    seasonalBadge: string;
    benefitLabel: string;
    districtPackageLabel: string;
    whoTile: string;
    whenTile: string;
    modeTile: string;
    verifiedTile: string;
    howItHelps: string;
    amIEligible: string;
    canApply: string;
    notEligible: string;
    documentsTitle: string;
    docsReady: (done: number, total: number) => string;
    allReady: string;
    shareMissing: string;
    shareReady: string;
    reset: string;
    howToApply: string;
    officialApp: string;
    helplineLabel: string;
    faqTitle: string;
    relatedTitle: string;
    save: string;
    saved: string;
    share: string;
    applyOfficially: string;
    sourceNote: (source: string) => string;
  }
> = {
  en: {
    backTitle: "Scheme Guide",
    notFound: "We could not find this scheme.",
    backToSchemes: "Back to all schemes",
    centralLabel: "Central",
    newBadge: "New",
    seasonalBadge: "Seasonal",
    benefitLabel: "Key benefit",
    districtPackageLabel: "District package",
    whoTile: "Who gets it",
    whenTile: "When to apply",
    modeTile: "Apply mode",
    verifiedTile: "Verified",
    howItHelps: "How it helps",
    amIEligible: "Am I eligible?",
    canApply: "You can apply",
    notEligible: "Not eligible",
    documentsTitle: "Documents Checklist",
    docsReady: (done, total) => `${done}/${total} ready`,
    allReady: "All ready!",
    shareMissing: "Share missing",
    shareReady: "Share ready status",
    reset: "Reset",
    howToApply: "How to apply",
    officialApp: "App",
    helplineLabel: "Helpline",
    faqTitle: "Common questions",
    relatedTitle: "Related Schemes",
    save: "Save",
    saved: "Saved",
    share: "Share",
    applyOfficially: "Apply Officially",
    sourceNote: (src) => `Source: ${src} · Final approval follows the official portal circular.`,
  },
  mr: {
    backTitle: "योजनेची माहिती",
    notFound: "ही योजना सापडली नाही.",
    backToSchemes: "सर्व योजनांवर परत जा",
    centralLabel: "केंद्र",
    newBadge: "नवीन",
    seasonalBadge: "हंगामी",
    benefitLabel: "मुख्य फायदा",
    districtPackageLabel: "जिल्हा पॅकेज",
    whoTile: "कोणाला मिळेल",
    whenTile: "कधी अर्ज कराल",
    modeTile: "अर्ज पद्धत",
    verifiedTile: "तपासले",
    howItHelps: "ही योजना कशी मदत करते",
    amIEligible: "मी पात्र आहे का?",
    canApply: "तुम्ही अर्ज करू शकता",
    notEligible: "पात्र नाही",
    documentsTitle: "कागदपत्रांची चेकलिस्ट",
    docsReady: (done, total) => `${done}/${total} तयार`,
    allReady: "सर्व तयार!",
    shareMissing: "बाकी शेअर करा",
    shareReady: "तयार स्थिती शेअर करा",
    reset: "रीसेट",
    howToApply: "अर्ज कसा कराल",
    officialApp: "अ‍ॅप",
    helplineLabel: "हेल्पलाइन",
    faqTitle: "सामान्य प्रश्न",
    relatedTitle: "संबंधित योजना",
    save: "जतन",
    saved: "जतन",
    share: "शेअर",
    applyOfficially: "अधिकृत अर्ज",
    sourceNote: (src) => `स्रोत: ${src} · अंतिम मंजुरी अधिकृत शासन निर्णयानुसार होते.`,
  },
  hi: {
    backTitle: "योजना गाइड",
    notFound: "यह योजना नहीं मिल सकी।",
    backToSchemes: "सभी योजनाओं पर वापस जाएँ",
    centralLabel: "केंद्र",
    newBadge: "नई",
    seasonalBadge: "मौसमी",
    benefitLabel: "मुख्य लाभ",
    districtPackageLabel: "ज़िला पैकेज",
    whoTile: "किसे मिलेगा",
    whenTile: "कब आवेदन करें",
    modeTile: "आवेदन का तरीका",
    verifiedTile: "सत्यापित",
    howItHelps: "यह कैसे मदद करती है",
    amIEligible: "क्या मैं पात्र हूँ?",
    canApply: "आप आवेदन कर सकते हैं",
    notEligible: "पात्र नहीं",
    documentsTitle: "कागज़ात चेकलिस्ट",
    docsReady: (done, total) => `${done}/${total} तैयार`,
    allReady: "सब तैयार!",
    shareMissing: "बाकी शेयर करें",
    shareReady: "तैयार स्टेटस शेयर करें",
    reset: "रीसेट",
    howToApply: "आवेदन कैसे करें",
    officialApp: "ऐप",
    helplineLabel: "हेल्पलाइन",
    faqTitle: "अक्सर पूछे जाने वाले सवाल",
    relatedTitle: "मिलती-जुलती योजनाएँ",
    save: "सेव",
    saved: "सेव",
    share: "शेयर",
    applyOfficially: "आधिकारिक आवेदन",
    sourceNote: (src) => `स्रोत: ${src} · अंतिम स्वीकृति आधिकारिक पोर्टल आदेश के अनुसार होती है।`,
  },
};

function getReasonPillClasses(tone: RelatedSchemeItem["reasonTone"]): string {
  switch (tone) {
    case "emerald":
      return "bg-[#15803D]/10 text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]";
    case "amber":
      return "bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300";
    case "blue":
      return "bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300";
    default:
      return "bg-muted text-muted-foreground dark:bg-[#1C2420] dark:text-[#9AA8A0]";
  }
}

function summarizeWhoBrief(raw: string, lang: Lang): string {
  const lower = raw.toLowerCase();
  if (
    /any farmer with (?:agricultural )?land|all farmers? with land|every farmer with land/i.test(
      lower,
    )
  ) {
    return lang === "mr"
      ? "जमीन असलेले सर्व शेतकरी"
      : lang === "hi"
        ? "ज़मीन वाले सभी किसान"
        : "Any farmer with land";
  }
  if (/land[- ]owning farmer|cultivable land/i.test(lower)) {
    return lang === "mr"
      ? "जमीनधारक शेतकरी"
      : lang === "hi"
        ? "भूमिधारक किसान"
        : "Land-owning farmers";
  }
  if (/active.*pm-kisan|approved.*pm-kisan/i.test(lower)) {
    return lang === "mr"
      ? "सक्रिय पीएम-किसान शेतकरी"
      : lang === "hi"
        ? "सक्रिय पीएम-किसान किसान"
        : "Active PM-KISAN farmers";
  }
  const firstClause = raw.split(/[.;(—–]/)[0]?.trim() || raw;
  if (firstClause.length <= 36) return firstClause;
  // Trim cleanly at word boundary without dangling words
  const words = firstClause.split(/\s+/);
  let out = "";
  for (const w of words) {
    if ((out ? `${out} ${w}` : w).length > 34) break;
    out = out ? `${out} ${w}` : w;
  }
  return out || firstClause.slice(0, 34).trim();
}

function SchemeDetailsPage() {
  const { schemeId } = Route.useParams();
  const { lang } = useLang();
  const { profile } = useSession();
  const { location } = useLocationContext();
  const copy = DETAIL_COPY[lang];

  const userStateCode = useMemo(() => {
    const raw = profile?.state || location?.state || "Maharashtra";
    const code = resolveStateCode(raw);
    return code === "IN" ? "MH" : code;
  }, [profile?.state, location?.state]);

  const schemesQuery = useQuery(publishedSchemesQueryOptions());
  const allSchemes = schemesQuery.data?.schemes ?? [...ALL_SEED_SCHEMES];

  const scheme: FarmerScheme | undefined = useMemo(() => {
    const clean = schemeId.trim().toLowerCase();
    return (
      allSchemes.find((s) => s.slug.toLowerCase() === clean || s.id.toLowerCase() === clean) ??
      findSeedSchemeBySlug(schemeId)
    );
  }, [allSchemes, schemeId]);

  const { isSaved, toggleSaved } = useSavedSchemes();
  const { checkedIds, toggleDoc, resetDocs } = useSchemeDocChecklist(scheme?.slug ?? schemeId);

  useEffect(() => {
    if (!scheme) return;
    recordMitraActivity({
      kind: "scheme",
      key: `scheme:${scheme.slug}`,
      scheme: scheme.shortTitle.en || scheme.title.en,
    });
  }, [scheme]);

  const hasAgristackInCatalog = useMemo(
    () => allSchemes.some((s) => s.slug.toLowerCase() === "agristack-farmer-id"),
    [allSchemes],
  );

  const relatedItems = useMemo(() => {
    if (!scheme) return [];
    return getRelatedSchemesWithReason(scheme, allSchemes, userStateCode, lang, 4);
  }, [allSchemes, lang, scheme, userStateCode]);

  if (!scheme) {
    return (
      <Screen className="bg-background dark:bg-[#0B0F0D]">
        <TopBar title={copy.backTitle} back="/schemes" />
        <div className="rounded-2xl border border-border/75 bg-card p-6 text-center dark:border-white/[0.08] dark:bg-[#141A17]">
          <p className="text-[15px] font-semibold text-foreground dark:text-[#F2F5F3]">
            {copy.notFound}
          </p>
          <Link
            to="/schemes"
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-[#15803D] px-4 text-[13.5px] font-semibold text-white dark:bg-[#10B981] dark:text-[#04140B]"
          >
            {copy.backToSchemes}
          </Link>
        </div>
      </Screen>
    );
  }

  const saved = isSaved(scheme.slug);
  const isNew = scheme.status === "new" || isRecentlyAddedScheme(scheme.publishedAt);
  const isSeasonal = !isNew && scheme.status === "seasonal";
  const isMacro = isMacroPackageScheme(scheme);

  const originLabel =
    scheme.level === "central" ? copy.centralLabel : getStateNameByCode(scheme.stateCode, lang);

  const shortHeading = scheme.shortTitle[lang] || scheme.title[lang];
  const fullOfficialName = scheme.title[lang];
  const showOfficialSubtitle =
    fullOfficialName.trim().toLowerCase() !== shortHeading.trim().toLowerCase();

  const totalDocs = scheme.documents.length;
  const doneDocs = scheme.documents.filter((d) => checkedIds.includes(d.id)).length;
  const missingDocs = scheme.documents.filter((d) => !checkedIds.includes(d.id));
  const allDocsReady = totalDocs > 0 && doneDocs === totalDocs;
  const docProgressPct = totalDocs > 0 ? Math.round((doneDocs / totalDocs) * 100) : 0;

  const eligibleList = scheme.whoEligible[lang];
  const excludedList = scheme.whoExcluded[lang];
  const applySteps = scheme.applySteps[lang];
  const cleanDomain = extractCleanDomain(scheme.portalUrl);

  const whatsappShareUrl = buildSchemeWhatsAppUrl(scheme, lang);
  const missingDocsShareUrl = buildMissingDocsWhatsAppUrl(scheme, missingDocs, lang);

  return (
    <Screen className="bg-background dark:bg-[#0B0F0D]">
      <TopBar title={copy.backTitle} back="/schemes" />

      {/* Generous bottom padding for the single floating bottom action bar */}
      <div className="space-y-3.5 pb-28">
        {/* 1. Compact Hero Card + Strict 2×2 Quick Facts Grid (No redundant Check Portal CTA!) */}
        <section className="rounded-2xl border border-border/75 bg-card p-4 dark:border-white/[0.08] dark:bg-[#141A17]">
          {/* Single-line clean meta header */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-foreground/85 dark:bg-[#1C2420] dark:text-[#F2F5F3]">
              <span>{originLabel}</span>
              {isNew && (
                <>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="text-[#15803D] dark:text-[#34D399]">{copy.newBadge}</span>
                </>
              )}
              {isSeasonal && (
                <>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="text-amber-700 dark:text-amber-300">{copy.seasonalBadge}</span>
                </>
              )}
            </span>
            <span className="min-w-0 truncate font-normal text-muted-foreground dark:text-[#9AA8A0]">
              {scheme.dept[lang]}
            </span>
          </div>

          <h1 className="mt-2.5 text-[19px] font-bold leading-snug tracking-tight text-foreground dark:text-[#F2F5F3]">
            {shortHeading}
          </h1>
          {showOfficialSubtitle && (
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground dark:text-[#9AA8A0]">
              {fullOfficialName}
            </p>
          )}

          {/* ONE crisp emerald benefit callout (labelled clearly as District package for macro schemes) */}
          <div className="mt-3 rounded-xl border border-[#15803D]/20 bg-[#15803D]/[0.06] px-3.5 py-2.5 dark:border-[#22C55E]/25 dark:bg-[#10261B]">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#15803D] dark:text-[#34D399]">
              {isMacro ? copy.districtPackageLabel : copy.benefitLabel}
            </p>
            <p className="mt-0.5 text-[14.5px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
              {scheme.benefitHeadline[lang]}
            </p>
          </div>

          {/* Strict 2×2 Compact Quick Facts Grid */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-border/65 bg-muted/35 p-2.5 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground dark:text-[#9AA8A0]">
                <Users className="size-3 shrink-0 text-[#15803D] dark:text-[#34D399]" />
                <span>{copy.whoTile}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-[12px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
                {summarizeWhoBrief(eligibleList[0] ?? "—", lang)}
              </p>
            </div>

            <div className="rounded-xl border border-border/65 bg-muted/35 p-2.5 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground dark:text-[#9AA8A0]">
                <Calendar className="size-3 shrink-0 text-[#15803D] dark:text-[#34D399]" />
                <span>{copy.whenTile}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-[12px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
                {scheme.deadlineText[lang]}
              </p>
            </div>

            <div className="rounded-xl border border-border/65 bg-muted/35 p-2.5 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground dark:text-[#9AA8A0]">
                <Globe className="size-3 shrink-0 text-[#15803D] dark:text-[#34D399]" />
                <span>{copy.modeTile}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-[12px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
                {scheme.applyMode[lang]}
              </p>
            </div>

            <div className="rounded-xl border border-border/65 bg-muted/35 p-2.5 dark:border-white/[0.08] dark:bg-[#1C2420]">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground dark:text-[#9AA8A0]">
                <BadgeCheck className="size-3 shrink-0 text-[#15803D] dark:text-[#34D399]" />
                <span>{copy.verifiedTile}</span>
              </div>
              <p className="mt-1 text-[12px] font-semibold tabular-nums leading-snug text-foreground dark:text-[#F2F5F3]">
                {formatSchemeHumanDate(scheme.verifiedAt, lang)}
              </p>
            </div>
          </div>
        </section>

        {/* 2. Concise "How it helps" (Zero repetition with Hero headline) */}
        <section className="rounded-2xl border border-border/75 bg-card p-4 dark:border-white/[0.08] dark:bg-[#141A17]">
          <h2 className="text-[14.5px] font-bold text-foreground dark:text-[#F2F5F3]">
            {copy.howItHelps}
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/85 dark:text-[#F2F5F3]/85">
            {scheme.summary[lang]}
          </p>
        </section>

        {/* 3. Compact "Am I eligible?" (omitted only if single short bullet is already fully shown in Hero 2x2 tile) */}
        {eligibleList.length > 0 &&
          (eligibleList.length > 1 ||
            excludedList.length > 0 ||
            (eligibleList[0]?.trim().length ?? 0) >
              summarizeWhoBrief(eligibleList[0] ?? "", lang).length + 10) && (
            <section className="rounded-2xl border border-border/75 bg-card p-4 dark:border-white/[0.08] dark:bg-[#141A17]">
              <h2 className="text-[14.5px] font-bold text-foreground dark:text-[#F2F5F3]">
                {copy.amIEligible}
              </h2>

              <div className="mt-2.5 space-y-2">
                <p className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wide text-[#15803D] dark:text-[#34D399]">
                  <CheckCircle2 className="size-3.5" />
                  <span>{copy.canApply}</span>
                </p>
                <ul className="space-y-1.5 pl-0.5">
                  {eligibleList.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-[13px] leading-snug text-foreground/90 dark:text-[#F2F5F3]/90"
                    >
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#15803D] dark:bg-[#34D399]" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {excludedList.length > 0 && (
                <div className="mt-3.5 space-y-2 border-t border-border/65 pt-3 dark:border-white/[0.08]">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-400">
                    <XCircle className="size-3.5" />
                    <span>{copy.notEligible}</span>
                  </p>
                  <ul className="space-y-1.5 pl-0.5">
                    {excludedList.map((point, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[13px] leading-snug text-foreground/85 dark:text-[#F2F5F3]/85"
                      >
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-rose-500" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

        {/* 4. STAR FEATURE: Upgraded Documents Checklist (Micro-tips + AgriStack Link + Share Missing + Reset) */}
        {totalDocs > 0 && (
          <section className="rounded-2xl border border-border/75 bg-card p-4 dark:border-white/[0.08] dark:bg-[#141A17]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="size-4 text-[#15803D] dark:text-[#34D399]" />
                <h2 className="text-[14.5px] font-bold text-foreground dark:text-[#F2F5F3]">
                  {copy.documentsTitle}
                </h2>
              </div>

              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold tabular-nums transition-colors duration-200 ${
                  allDocsReady
                    ? "bg-[#15803D] text-white dark:bg-[#10B981] dark:text-[#04140B]"
                    : "bg-[#15803D]/10 text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]"
                }`}
              >
                {allDocsReady && <Sparkles className="size-3" />}
                <span>{allDocsReady ? copy.allReady : copy.docsReady(doneDocs, totalDocs)}</span>
              </span>
            </div>

            {/* Smooth animated progress bar */}
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted dark:bg-[#1C2420]">
              <div
                className="h-full rounded-full bg-[#15803D] transition-all duration-300 ease-out dark:bg-[#34D399]"
                style={{ width: `${docProgressPct}%` }}
              />
            </div>

            {/* Interactive Document Rows with Smart Micro-Tips */}
            <div className="mt-3 space-y-2">
              {scheme.documents.map((doc) => {
                const checked = checkedIds.includes(doc.id);
                const tipInfo = getDocumentMicroTip(doc, lang);
                const showAgriLink =
                  Boolean(tipInfo?.linkSlug) &&
                  hasAgristackInCatalog &&
                  scheme.slug.toLowerCase() !== tipInfo?.linkSlug;

                return (
                  <div
                    key={doc.id}
                    className={`rounded-xl border transition-colors duration-150 ${
                      checked
                        ? "border-[#15803D]/35 bg-[#15803D]/[0.06] dark:border-[#22C55E]/40 dark:bg-[#10261B]"
                        : "border-border/70 bg-muted/25 dark:border-white/[0.08] dark:bg-[#1C2420]"
                    }`}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleDoc(doc.id)}
                      className="flex w-full items-start gap-3 px-3 py-2.5 text-left transition-transform duration-150 active:scale-[0.99]"
                      style={{ WebkitTapHighlightColor: "transparent" }}
                    >
                      <span
                        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 ${
                          checked
                            ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#04140B]"
                            : "border-border bg-card dark:border-white/25 dark:bg-[#141A17]"
                        }`}
                      >
                        {checked && <Check className="size-3.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[13.5px] font-medium leading-snug ${
                            checked
                              ? "text-muted-foreground line-through dark:text-[#9AA8A0]"
                              : "text-foreground dark:text-[#F2F5F3]"
                          }`}
                        >
                          {doc.label[lang]}
                        </p>
                        {tipInfo && (
                          <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground dark:text-[#9AA8A0]">
                            {tipInfo.tip}
                          </p>
                        )}
                      </div>
                    </button>

                    {/* 1-Tap AgriStack Farmer ID Helper Link */}
                    {showAgriLink && tipInfo?.linkSlug && (
                      <div className="border-t border-border/50 px-3 py-1.5 pl-11 dark:border-white/[0.06]">
                        <Link
                          to="/schemes/$schemeId"
                          params={{ schemeId: tipInfo.linkSlug }}
                          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#15803D] dark:text-[#34D399]"
                        >
                          <span>{tipInfo.linkLabel}</span>
                          <ArrowUpRight className="size-3" />
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Checklist Action Row: Share Missing on WhatsApp + Reset */}
            <div className="mt-3 flex items-center justify-between gap-2 pt-0.5">
              <a
                href={missingDocsShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  track("scheme_portal_clicked", { label: `${scheme.slug}:missing-docs` })
                }
                className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-[#15803D]/30 bg-[#15803D]/[0.06] px-3 text-[12px] font-semibold text-[#15803D] transition-transform duration-150 active:scale-[0.97] dark:border-[#22C55E]/30 dark:bg-[#10261B] dark:text-[#34D399]"
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                <Share2 className="size-3.5" />
                <span>{allDocsReady ? copy.shareReady : copy.shareMissing}</span>
              </a>

              {doneDocs > 0 && (
                <button
                  type="button"
                  onClick={resetDocs}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-muted-foreground transition-colors hover:text-foreground dark:text-[#9AA8A0] dark:hover:text-[#F2F5F3]"
                  style={{ WebkitTapHighlightColor: "transparent" }}
                >
                  <RotateCcw className="size-3" />
                  <span>{copy.reset}</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* 5. Crisp Numbered "How to apply" + Domain & Helpline Chips */}
        {applySteps.length > 0 && (
          <section className="rounded-2xl border border-border/75 bg-card p-4 dark:border-white/[0.08] dark:bg-[#141A17]">
            <h2 className="text-[14.5px] font-bold text-foreground dark:text-[#F2F5F3]">
              {copy.howToApply}
            </h2>

            <ol className="mt-3 space-y-2.5">
              {applySteps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#15803D]/12 text-[11px] font-bold tabular-nums text-[#15803D] dark:bg-emerald-500/18 dark:text-[#34D399]">
                    {idx + 1}
                  </span>
                  <p className="text-[13px] leading-snug text-foreground/90 dark:text-[#F2F5F3]/90">
                    {step}
                  </p>
                </li>
              ))}
            </ol>

            {/* Clean inline action chips: Domain + Helpline + Official App */}
            <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-border/65 pt-3 dark:border-white/[0.08]">
              <a
                href={scheme.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("scheme_portal_clicked", { label: scheme.slug })}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-muted/40 px-2.5 text-[12px] font-semibold text-foreground transition-transform duration-150 active:scale-95 dark:border-white/[0.10] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
              >
                <Globe className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
                <span>{cleanDomain}</span>
                <ArrowUpRight className="size-3 opacity-70" />
              </a>

              {scheme.helpline && (
                <a
                  href={`tel:${scheme.helpline.replace(/[^0-9+]/g, "")}`}
                  onClick={() =>
                    track("scheme_portal_clicked", { label: `${scheme.slug}:helpline` })
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#15803D]/30 bg-[#15803D]/[0.06] px-2.5 text-[12px] font-semibold tabular-nums text-[#15803D] transition-transform duration-150 active:scale-95 dark:border-[#22C55E]/30 dark:bg-[#10261B] dark:text-[#34D399]"
                >
                  <Phone className="size-3.5" />
                  <span>
                    {copy.helplineLabel}: {scheme.helpline}
                  </span>
                </a>
              )}

              {scheme.appName && (
                <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/75 bg-muted/35 px-2.5 text-[12px] font-medium text-muted-foreground dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                  <Smartphone className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
                  <span>
                    {copy.officialApp}: {scheme.appName}
                  </span>
                </span>
              )}
            </div>
          </section>
        )}

        {/* 6. Real Verified FAQs (Collapsed by default; hidden completely if empty) */}
        {scheme.faqs.length > 0 && (
          <section className="rounded-2xl border border-border/75 bg-card px-4 py-3 dark:border-white/[0.08] dark:bg-[#141A17]">
            <h2 className="text-[14.5px] font-bold text-foreground dark:text-[#F2F5F3]">
              {copy.faqTitle}
            </h2>
            <Accordion type="single" collapsible className="mt-1">
              {scheme.faqs.map((faq, idx) => (
                <AccordionItem
                  key={idx}
                  value={`faq-${idx}`}
                  className="border-border/65 last:border-b-0 dark:border-white/[0.08]"
                >
                  <AccordionTrigger className="py-3 text-left text-[13px] font-semibold leading-snug text-foreground hover:no-underline dark:text-[#F2F5F3]">
                    {faq.q[lang]}
                  </AccordionTrigger>
                  <AccordionContent className="pb-3 text-[13px] leading-relaxed text-muted-foreground dark:text-[#9AA8A0]">
                    {faq.a[lang]}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        )}

        {/* 7. STAR FEATURE: Smart Related Schemes (Relationship Pills + Short Metric Badges, Zero Truncation) */}
        {relatedItems.length > 0 && (
          <section className="space-y-2">
            <h2 className="px-0.5 text-[14.5px] font-bold text-foreground dark:text-[#F2F5F3]">
              {copy.relatedTitle}
            </h2>
            <div className="space-y-2">
              {relatedItems.map(({ scheme: rel, reasonLabel, reasonTone }) => (
                <Link
                  key={rel.slug}
                  to="/schemes/$schemeId"
                  params={{ schemeId: rel.slug }}
                  onClick={() => track("scheme_viewed", { label: rel.slug })}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/75 bg-card px-3.5 py-3 transition-transform duration-150 ease-out active:scale-[0.985] dark:border-white/[0.08] dark:bg-[#141A17]"
                  style={{ WebkitTapHighlightColor: "transparent" }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[10.5px] font-bold ${getReasonPillClasses(reasonTone)}`}
                      >
                        {reasonLabel}
                      </span>
                      <span className="truncate text-[11px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
                        {rel.level === "central"
                          ? copy.centralLabel
                          : getStateNameByCode(rel.stateCode, lang)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[14px] font-semibold text-foreground dark:text-[#F2F5F3]">
                      {formatCompactCardTitle(rel, lang)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="whitespace-nowrap rounded-md bg-[#15803D]/10 px-2 py-0.5 text-[11.5px] font-bold tabular-nums text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]">
                      {extractSchemeShortMetric(rel, lang)}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground/60 dark:text-[#9AA8A0]" />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Quiet source footer */}
        <p className="px-1 text-center text-[11px] leading-relaxed text-muted-foreground dark:text-[#9AA8A0]">
          {copy.sourceNote(scheme.sourceName)}
        </p>
      </div>

      {/* SINGLE Sleek Floating Bottom Action Bar (Global BottomNav hidden on /schemes/$schemeId) */}
      <div
        data-no-tab-swipe
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border/75 bg-background/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/[0.08] dark:bg-[#0B0F0D]/95 lg:left-[18rem]"
      >
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <button
            type="button"
            onClick={() => toggleSaved(scheme.slug)}
            aria-pressed={saved}
            className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[13px] font-semibold transition-transform duration-150 active:scale-[0.97] ${
              saved
                ? "border-[#15803D]/40 bg-[#15803D]/10 text-[#15803D] dark:border-[#22C55E]/40 dark:bg-[#10261B] dark:text-[#34D399]"
                : "border-border/80 bg-card text-foreground dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3]"
            }`}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <Bookmark className={`size-4 ${saved ? "fill-current" : ""}`} />
            <span>{saved ? copy.saved : copy.save}</span>
          </button>

          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("scheme_portal_clicked", { label: `${scheme.slug}:whatsapp` })}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-card px-3.5 text-[13px] font-semibold text-foreground transition-transform duration-150 active:scale-[0.97] dark:border-white/[0.10] dark:bg-[#141A17] dark:text-[#F2F5F3]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <Share2 className="size-4 text-[#15803D] dark:text-[#34D399]" />
            <span>{copy.share}</span>
          </a>

          <a
            href={scheme.portalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("scheme_portal_clicked", { label: scheme.slug })}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-4 text-[13.5px] font-semibold text-white transition-transform duration-150 active:scale-[0.98] dark:bg-[#10B981] dark:text-[#04140B]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <span className="truncate">{copy.applyOfficially}</span>
            <ExternalLink className="size-4 shrink-0" />
          </a>
        </div>
      </div>
    </Screen>
  );
}
