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
import { useLang, type DictKey } from "@/lib/i18n";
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

function formatFeedbackDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getStatusLabel(status: UserFeedbackItem["status"]): string {
  switch (status) {
    case "resolved":
      return "Resolved";
    case "in_review":
      return "In review";
    case "rejected":
      return "Closed";
    default:
      return "Submitted";
  }
}

function FeedbackPage() {
  const { t } = useLang();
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
      setError("We couldn't send your feedback. Please try again.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <div className="page-enter">
        <TopBar title="Feedback & Replies" back="/profile" />

        <main className="mx-auto w-full max-w-3xl space-y-4 px-1 pb-8 pt-2.5 sm:px-5 md:space-y-6 md:pb-12 md:pt-5">
          {/* Compact Submission Entry + Expandable Form */}
          <section className="rounded-2xl border border-border/70 bg-card/85 p-4 shadow-[0_12px_36px_-28px_rgba(27,65,43,0.3)] md:rounded-[1.75rem] md:p-6">
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight md:text-2xl">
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
                        ? "border-primary/45 bg-primary/[0.07] shadow-sm"
                        : "border-border/70 bg-background/70 hover:border-primary/30 hover:bg-primary/[0.03]"
                    }`}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary sm:size-10">
                      <Icon className="size-4 sm:size-4.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold leading-snug sm:text-sm">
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
              <div className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-background/75">
                {submitted ? (
                  <div className="px-5 py-6 text-center sm:px-8">
                    <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                      <CheckCircle2 className="size-5" aria-hidden="true" />
                    </span>
                    <h2 className="mt-3 text-sm font-extrabold sm:text-base">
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
                      Done
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-3.5 p-3.5 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold sm:text-sm">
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
                        aria-label="Close form"
                        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:opacity-50"
                      >
                        <X className="size-4" />
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-xs font-semibold">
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
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                        >
                          <option value="" disabled>
                            {t("chooseCategory")}
                          </option>
                          {ADMIN_FEEDBACK_CATEGORIES.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-xs font-semibold">
                          {t("subjectLabel")} <span aria-hidden="true">*</span>
                        </span>
                        <input
                          required
                          maxLength={160}
                          value={subject}
                          onChange={(event) => setSubject(event.target.value)}
                          placeholder={t("shortSummaryPlaceholder")}
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                        />
                      </label>
                    </div>

                    {category === "Custom Category" && (
                      <label className="block">
                        <span className="text-xs font-semibold">
                          {t("yourCategory")} <span aria-hidden="true">*</span>
                        </span>
                        <input
                          required
                          maxLength={80}
                          value={customCategory}
                          onChange={(event) => setCustomCategory(event.target.value)}
                          placeholder={t("shortSummaryPlaceholder")}
                          className="mt-1 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                        />
                      </label>
                    )}

                    <label className="block">
                      <span className="text-xs font-semibold">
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
                        className="mt-1 min-h-24 w-full resize-y rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-relaxed outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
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
                        className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:min-w-40"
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
                <MessageSquareText className="size-4 text-primary" aria-hidden="true" />
                <h2
                  id="submitted-feedback-heading"
                  className="text-sm font-bold tracking-tight md:text-base"
                >
                  Recent submissions
                </h2>
              </div>
              {sortedItems.length > 0 && (
                <span className="rounded-full border border-border/70 bg-card px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  {sortedItems.length}
                </span>
              )}
            </div>

            {historyQuery.isLoading ? (
              <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card/70 px-4 py-5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                <span>Loading your feedback…</span>
              </div>
            ) : historyQuery.isError ? (
              <div className="rounded-2xl border border-border/60 bg-card/70 px-4 py-5 text-xs text-muted-foreground">
                Could not load your feedback right now.
              </div>
            ) : sortedItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/70 bg-card/50 px-5 py-8 text-center">
                <p className="text-sm font-semibold text-foreground">No feedback submitted yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose Share Feedback or Report a Problem above to send a note to the team.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {sortedItems.map((item) => {
                  const categoryLabel = item.customCategory?.trim() || item.category;

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-border/70 bg-card/85 p-4 md:p-5"
                    >
                      {/* 1. Header metadata */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              item.feedbackType === "report_problem"
                                ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                : "border-primary/25 bg-primary/10 text-primary"
                            }`}
                          >
                            {item.feedbackType === "report_problem" ? "Problem" : "Feedback"}
                          </span>
                          <span className="inline-flex items-center rounded-full border border-border/70 bg-background/70 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {categoryLabel}
                          </span>
                        </div>

                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="size-3" aria-hidden="true" />
                          {formatFeedbackDate(item.createdAt)}
                        </span>
                      </div>

                      {/* 2. Primary content: User's submitted feedback FIRST */}
                      <div className="mt-2.5">
                        <h3 className="text-sm font-bold leading-snug text-foreground md:text-[15px]">
                          {item.subject}
                        </h3>
                        <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85 md:text-sm">
                          {item.message}
                        </p>
                      </div>

                      {/* 3. Secondary footer: Admin reply LAST / lowest visual priority */}
                      {item.replyText ? (
                        <div className="mt-3.5 border-t border-border/50 pt-2.5">
                          <div className="rounded-xl bg-muted/45 px-3 py-2.5 dark:bg-white/[0.035]">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="inline-flex items-center gap-1 font-medium">
                                <CornerDownRight className="size-3 opacity-75" aria-hidden="true" />
                                Team reply
                              </span>
                              {item.repliedAt && (
                                <span className="text-[10px] opacity-80">
                                  {formatFeedbackDate(item.repliedAt)}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                              {item.replyText}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 border-t border-border/40 pt-2">
                          <span className="text-[11px] text-muted-foreground/75">
                            {getStatusLabel(item.status)}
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
