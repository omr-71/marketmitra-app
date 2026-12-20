import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bug,
  CheckCircle2,
  Clock,
  CornerDownRight,
  Loader2,
  MessageSquareHeart,
  MessageSquareText,
  Send,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Screen, TopBar } from "@/components/app-shell";
import {
  ADMIN_FEEDBACK_CATEGORIES,
  getMyFeedbackAndReplies,
  submitUserFeedback,
  type UserFeedbackItem,
} from "@/lib/admin.functions";
import { useLang, type DictKey, type Lang } from "@/lib/i18n";
import { buildPageHead } from "@/lib/seo";

type FeedbackType = "share_feedback" | "report_problem";

type FeedbackSearch = {
  type?: FeedbackType | undefined;
};

export const Route = createFileRoute("/_authenticated/feedback")({
  validateSearch: (search: Record<string, unknown>): FeedbackSearch => {
    const raw = search["type"];
    if (raw === "share_feedback" || raw === "report_problem") {
      return { type: raw };
    }
    return {};
  },
  head: () =>
    buildPageHead({
      title: "Feedback & Replies | MarketMitra",
      description: "Share feedback, report a problem, and view team replies.",
      path: "/feedback",
      robots: "noindex, nofollow",
    }),
  component: FeedbackPage,
});

const feedbackOptions: {
  type: FeedbackType;
  titleKey: DictKey;
  descriptionKey: DictKey;
  Icon: typeof MessageSquareHeart;
}[] = [
  {
    type: "share_feedback",
    titleKey: "shareFeedback",
    descriptionKey: "shareFeedbackDesc",
    Icon: MessageSquareHeart,
  },
  {
    type: "report_problem",
    titleKey: "reportProblem",
    descriptionKey: "reportProblemDesc",
    Icon: Bug,
  },
];

const FEEDBACK_CATEGORY_LABELS: Record<string, Record<Lang, string>> = {
  "Bug Report": { en: "Bug Report", mr: "तांत्रिक बिघाड", hi: "तकनीकी समस्या" },
  "Feature Request": { en: "Feature Request", mr: "नवीन सुविधा मागणी", hi: "नई सुविधा की मांग" },
  "General Suggestion": { en: "General Suggestion", mr: "सामान्य सूचना", hi: "सामान्य सुझाव" },
  "Incorrect Market Prices": {
    en: "Incorrect Market Prices",
    mr: "चुकीचे बाजारभाव",
    hi: "गलत मंडी भाव",
  },
  "Weather Information Issue": {
    en: "Weather Information Issue",
    mr: "हवामान माहितीतील अडचण",
    hi: "मौसम जानकारी की समस्या",
  },
  "Crop Diagnosis Issue": {
    en: "Crop Diagnosis Issue",
    mr: "पीक रोग तपासणी अडचण",
    hi: "फसल रोग जाँच समस्या",
  },
  "Location or Data Issue": {
    en: "Location or Data Issue",
    mr: "ठिकाण किंवा डेटा अडचण",
    hi: "लोकेशन या डेटा समस्या",
  },
  "Account or Login Issue": {
    en: "Account or Login Issue",
    mr: "खाते किंवा लॉगिन अडचण",
    hi: "खाता या लॉगिन समस्या",
  },
  Other: { en: "Other", mr: "इतर", hi: "अन्य" },
  "Custom Category": { en: "Custom Category", mr: "इतर विषय प्रकार", hi: "अन्य श्रेणी" },
  feedback: { en: "General Suggestion", mr: "सामान्य सूचना", hi: "सामान्य सुझाव" },
  bug_report: { en: "Bug Report", mr: "तांत्रिक बिघाड", hi: "तकनीकी समस्या" },
};

function localizeFeedbackCategory(raw: string, lang: Lang): string {
  const mapped = FEEDBACK_CATEGORY_LABELS[raw];
  return mapped ? mapped[lang] : raw;
}

function formatFeedbackDate(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  const locale = lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN";
  return parsed.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getStatusLabel(
  status: UserFeedbackItem["status"],
  t: (key: DictKey) => string,
): string {
  switch (status) {
    case "resolved":
      return t("feedbackStatusResolved");
    case "in_review":
      return t("feedbackStatusInReview");
    case "rejected":
      return t("feedbackStatusClosed");
    default:
      return t("feedbackStatusSubmitted");
  }
}

function FeedbackPage() {
  const { t, lang } = useLang();
  const { type: initialType } = Route.useSearch();
  const qc = useQueryClient();
  const submitFeedback = useServerFn(submitUserFeedback);
  const loadMyFeedback = useServerFn(getMyFeedbackAndReplies);
  const submitLock = useRef(false);

  const [feedbackType, setFeedbackType] = useState<FeedbackType | null>(
    initialType ?? null,
  );
  const [category, setCategory] = useState("");
  const [customCategory, setCustomCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialType) {
      setFeedbackType(initialType);
      setSubmitted(false);
      setError(null);
    }
  }, [initialType]);

  const historyQuery = useQuery({
    queryKey: ["my-feedback"],
    queryFn: () => loadMyFeedback(),
    retry: false,
  });

  // Strict priority order: newest submitted feedback always first.
  const sortedItems = [...(historyQuery.data ?? [])].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  const resetForm = () => {
    setFeedbackType(null);
    setCategory("");
    setCustomCategory("");
    setSubject("");
    setMessage("");
    setSubmitted(false);
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!feedbackType || submitLock.current) return;

    submitLock.current = true;
    setSubmitting(true);
    setError(null);

    try {
      await submitFeedback({
        data: {
          feedbackType,
          category,
          customCategory,
          subject,
          message,
          pageContext: "/feedback",
        },
      });
      setSubmitted(true);
      setCategory("");
      setCustomCategory("");
      setSubject("");
      setMessage("");
      void qc.invalidateQueries({ queryKey: ["my-feedback"] });
    } catch {
      setError(t("sendFeedbackError"));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <div className="page-enter">
        <TopBar title={t("feedbackAndReplies")} back="/profile" />

        <main className="mx-auto w-full max-w-3xl space-y-4 px-1 pb-8 pt-2.5 sm:px-5 md:space-y-6 md:pb-12 md:pt-5">
          {/* Compact Submission Entry + Expandable Form */}
          <section className="rounded-2xl border border-border/70 bg-card/85 p-4 shadow-[0_12px_36px_-28px_rgba(27,65,43,0.3)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:rounded-[1.75rem] md:p-6">
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-foreground md:text-2xl">
                {t("loveFeedback")}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground md:text-sm">
                {t("feedbackSubtitle")}
              </p>
            </div>

            {/* Compact 2-column choice row even on 360px mobile */}
            <div className="mt-3.5 grid grid-cols-2 gap-2.5 md:mt-4 md:gap-3">
              {feedbackOptions.map(({ type, titleKey, descriptionKey, Icon }) => {
                const selected = feedbackType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (feedbackType === type && !submitted) {
                        setFeedbackType(null);
                        setError(null);
                        return;
                      }
                      if (feedbackType !== type) {
                        setCategory("");
                        setCustomCategory("");
                        setSubject("");
                        setMessage("");
                      }
                      setFeedbackType(type);
                      setSubmitted(false);
                      setError(null);
                    }}
                    className={`flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition duration-150 sm:flex-row sm:items-center sm:gap-3.5 sm:p-4 ${
                      selected
                        ? "border-primary/45 bg-primary/[0.07] shadow-sm dark:border-[1.5px] dark:border-[#22C55E] dark:bg-[#10261B] dark:shadow-none"
                        : "border-border/70 bg-background/70 hover:border-primary/30 hover:bg-primary/[0.03] dark:border-white/10 dark:bg-[#1C2420] dark:hover:bg-[#232D28]"
                    }`}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:bg-emerald-500/15 dark:text-[#34D399] sm:size-10">
                      <Icon className="size-4 sm:size-4.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold leading-snug text-foreground sm:text-sm">
                        {t(titleKey)}
                      </span>
                      <span className="mt-0.5 hidden text-xs leading-snug text-muted-foreground sm:block">
                        {t(descriptionKey)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {feedbackType && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-background/75 dark:border-white/10 dark:bg-[#111714]">
                {submitted ? (
                  <div className="px-5 py-6 text-center sm:px-8">
                    <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                      <CheckCircle2 className="size-5" aria-hidden="true" />
                    </span>
                    <h2 className="mt-3 text-sm font-extrabold text-foreground sm:text-base">
                      {t("feedbackThanks")}
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                      {t("feedbackReceived")}
                    </p>
                    <button
                      type="button"
                      onClick={resetForm}
                      className="press mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground sm:text-sm"
                    >
                      {t("doneLabel")}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-3.5 p-3.5 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-foreground sm:text-sm">
                        {feedbackType === "share_feedback"
                          ? t("shareYourThoughts")
                          : t("tellUsWhatWentWrong")}
                      </p>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setFeedbackType(null);
                          setError(null);
                        }}
                        aria-label={t("closeFormLabel")}
                        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:opacity-50"
                      >
                        <X className="size-4" />
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-xs font-semibold text-foreground">
                          {t("categoryLabel")} <span aria-hidden="true">*</span>
                        </span>
                        <select
                          required
                          value={category}
                          onChange={(event) => {
                            setCategory(event.target.value);
                            if (event.target.value !== "Custom Category") {
                              setCustomCategory("");
                            }
                          }}
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                        >
                          <option value="" disabled>
                            {t("chooseCategory")}
                          </option>
                          {ADMIN_FEEDBACK_CATEGORIES.map((item) => (
                            <option key={item} value={item}>
                              {localizeFeedbackCategory(item, lang)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-xs font-semibold text-foreground">
                          {t("subjectLabel")} <span aria-hidden="true">*</span>
                        </span>
                        <input
                          required
                          maxLength={160}
                          value={subject}
                          onChange={(event) => setSubject(event.target.value)}
                          placeholder={t("shortSummaryPlaceholder")}
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                        />
                      </label>
                    </div>

                    {category === "Custom Category" && (
                      <label className="block">
                        <span className="text-xs font-semibold text-foreground">
                          {t("yourCategory")} <span aria-hidden="true">*</span>
                        </span>
                        <input
                          required
                          maxLength={80}
                          value={customCategory}
                          onChange={(event) => setCustomCategory(event.target.value)}
                          placeholder={t("shortSummaryPlaceholder")}
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                        />
                      </label>
                    )}

                    <label className="block">
                      <span className="text-xs font-semibold text-foreground">
                        {t("detailedDescription")} <span aria-hidden="true">*</span>
                      </span>
                      <textarea
                        required
                        minLength={1}
                        maxLength={4000}
                        rows={4}
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        placeholder={t("feedbackPlaceholder")}
                        className="mt-1 min-h-24 w-full resize-y rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-relaxed text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                      />
                    </label>

                    {error && (
                      <p
                        role="alert"
                        className="rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                      >
                        {error}
                      </p>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 dark:shadow-none sm:w-auto sm:min-w-40"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="size-4 animate-spin" />
                            {t("sendingFeedback")}
                          </>
                        ) : (
                          <>
                            <Send className="size-4" />
                            {t("sendFeedback")}
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>

          {/* Submitted Feedback Feed — Newest Feedback First, Admin Reply Last & Understated */}
          <section aria-labelledby="submitted-feedback-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <MessageSquareText className="size-4 text-primary dark:text-[#34D399]" aria-hidden="true" />
                <h2
                  id="submitted-feedback-heading"
                  className="text-sm font-bold tracking-tight text-foreground dark:text-[#F2F5F3] md:text-base"
                >
                  {t("recentSubmissions")}
                </h2>
              </div>
              {sortedItems.length > 0 && (
                <span className="rounded-full border border-border/70 bg-card px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                  {sortedItems.length}
                </span>
              )}
            </div>

            {historyQuery.isLoading ? (
              <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card/70 px-4 py-5 text-xs text-muted-foreground dark:border-white/[0.08] dark:bg-[#141A17]">
                <Loader2 className="size-3.5 animate-spin" />
                <span>{t("loadingFeedback")}</span>
              </div>
            ) : historyQuery.isError ? (
              <div className="rounded-2xl border border-border/60 bg-card/70 px-4 py-5 text-xs text-muted-foreground dark:border-white/[0.08] dark:bg-[#141A17]">
                {t("loadFeedbackError")}
              </div>
            ) : sortedItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/70 bg-card/50 px-5 py-8 text-center dark:border-white/10 dark:bg-[#141A17]">
                <p className="text-sm font-semibold text-foreground">{t("noFeedbackYet")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("noFeedbackYetDesc")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {sortedItems.map((item) => {
                  const categoryLabel =
                    item.customCategory?.trim() || localizeFeedbackCategory(item.category, lang);

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-border/70 bg-card/85 p-4 dark:border-white/[0.08] dark:bg-[#141A17] md:p-5"
                    >
                      {/* 1. Header metadata */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              item.feedbackType === "report_problem"
                                ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300"
                                : "border-primary/25 bg-primary/10 text-primary dark:border-emerald-400/30 dark:bg-[#10261B] dark:text-[#34D399]"
                            }`}
                          >
                            {item.feedbackType === "report_problem"
                              ? t("problemBadge")
                              : t("feedbackBadge")}
                          </span>
                          <span className="inline-flex items-center rounded-full border border-border/70 bg-background/70 px-2 py-0.5 text-[10px] font-medium text-muted-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                            {categoryLabel}
                          </span>
                        </div>

                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="size-3" aria-hidden="true" />
                          {formatFeedbackDate(item.createdAt, lang)}
                        </span>
                      </div>

                      {/* 2. Primary content: User's submitted feedback FIRST (user prose untouched) */}
                      <div className="mt-2.5">
                        <h3 className="text-sm font-bold leading-snug text-foreground md:text-[15px]">
                          {item.subject}
                        </h3>
                        <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85 md:text-sm">
                          {item.message}
                        </p>
                      </div>

                      {/* 3. Secondary footer: Admin reply LAST / lowest visual priority (reply prose untouched) */}
                      {item.replyText ? (
                        <div className="mt-3.5 border-t border-border/50 pt-2.5">
                          <div className="rounded-xl bg-muted/45 px-3 py-2.5 dark:border dark:border-white/[0.08] dark:bg-[#1C2420]">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="inline-flex items-center gap-1 font-medium dark:text-[#34D399]">
                                <CornerDownRight className="size-3 opacity-75" aria-hidden="true" />
                                {t("teamReply")}
                              </span>
                              {item.repliedAt && (
                                <span className="text-[10px] opacity-80">
                                  {formatFeedbackDate(item.repliedAt, lang)}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground dark:text-[#F2F5F3]/85">
                              {item.replyText}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 border-t border-border/40 pt-2">
                          <span className="text-[11px] text-muted-foreground/80">
                            {getStatusLabel(item.status, t)}
                          </span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>
    </Screen>
  );
}
