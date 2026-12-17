import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bug,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquareHeart,
  MessageSquareText,
  Send,
} from "lucide-react";
import {
  ADMIN_FEEDBACK_CATEGORIES,
  getMyFeedbackAndReplies,
  submitUserFeedback,
  type UserFeedbackItem,
} from "@/lib/admin.functions";
import { useLang, type DictKey } from "@/lib/i18n";

type FeedbackType = "share_feedback" | "report_problem";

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

function getFeedbackStatusMeta(item: UserFeedbackItem): {
  label: string;
  className: string;
} {
  if (item.replyText) {
    return {
      label: "Replied",
      className:
        "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    };
  }
  switch (item.status) {
    case "resolved":
      return {
        label: "Resolved",
        className:
          "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "in_review":
      return {
        label: "In review",
        className: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
      };
    case "rejected":
      return {
        label: "Closed",
        className: "border-border bg-muted/60 text-muted-foreground",
      };
    default:
      return {
        label: "Submitted",
        className: "border-border bg-muted/50 text-muted-foreground",
      };
  }
}

export function FeedbackCentre() {
  const { t } = useLang();
  const qc = useQueryClient();
  const submitFeedback = useServerFn(submitUserFeedback);
  const loadMyFeedback = useServerFn(getMyFeedbackAndReplies);
  const submitLock = useRef(false);
  const [feedbackType, setFeedbackType] = useState<FeedbackType | null>(null);
  const [category, setCategory] = useState("");
  const [customCategory, setCustomCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const historyQuery = useQuery({
    queryKey: ["my-feedback"],
    queryFn: () => loadMyFeedback(),
    retry: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === "#your-feedback") {
      const el = document.getElementById("your-feedback");
      if (el) {
        window.setTimeout(() => {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 120);
      }
    }
  }, [historyQuery.data]);

  const reset = () => {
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
          pageContext: window.location.pathname,
        },
      });
      setSubmitted(true);
      void qc.invalidateQueries({ queryKey: ["my-feedback"] });
    } catch {
      setError("We couldn't send your feedback. Please try again.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const feedbackItems = historyQuery.data ?? [];

  return (
    <section
      aria-labelledby="feedback-centre-title"
      className="rounded-2xl border border-border/70 bg-card/80 p-4 shadow-[0_12px_36px_-28px_rgba(27,65,43,0.35)] md:rounded-[2rem] md:p-7"
    >
      <div className="max-w-2xl">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary md:text-xs">
          {t("voiceMatters")}
        </p>
        <h2
          id="feedback-centre-title"
          className="mt-1 font-display text-lg font-extrabold md:mt-2 md:text-3xl"
        >
          {t("loveFeedback")}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground md:mt-2 md:text-sm">
          {t("feedbackSubtitle")}
        </p>
      </div>

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 md:mt-5 md:gap-3">
        {feedbackOptions.map(({ type, titleKey, descriptionKey, Icon }) => {
          const selected = feedbackType === type;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={selected}
              onClick={() => {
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
              className={`group flex items-center gap-3 rounded-2xl border p-3.5 text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:min-h-24 md:gap-4 md:p-4 ${
                selected
                  ? "border-primary/45 bg-primary/[0.07] shadow-sm"
                  : "border-border/70 bg-background/70 hover:border-primary/30 hover:bg-primary/[0.03]"
              }`}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary/15 md:size-11 md:rounded-2xl">
                <Icon className="size-4.5 md:size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold leading-snug">{t(titleKey)}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground md:mt-1 md:leading-relaxed">
                  {t(descriptionKey)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {feedbackType && (
        <div className="mt-5 overflow-hidden rounded-2xl border border-border/70 bg-background/75">
          {submitted ? (
            <div className="px-5 py-8 text-center sm:px-8">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <CheckCircle2 className="size-6" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-extrabold">
                {t("feedbackThanks")}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("feedbackReceived")}
              </p>
              <button
                type="button"
                onClick={reset}
                className="press mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground"
              >
                {t("submitAnother")}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold">
                    {feedbackType === "share_feedback"
                      ? t("shareYourThoughts")
                      : t("tellUsWhatWentWrong")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("requiredFieldsNote")}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setFeedbackType(null);
                    setError(null);
                  }}
                  className="min-h-10 shrink-0 rounded-xl px-3 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-50"
                >
                  {t("changeType")}
                </button>
              </div>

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
                  className="mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                  />
                </label>
              )}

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
                  className="mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold">
                  {t("detailedDescription")} <span aria-hidden="true">*</span>
                </span>
                <textarea
                  required
                  minLength={1}
                  maxLength={4000}
                  rows={5}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder={t("feedbackPlaceholder")}
                  className="mt-1.5 min-h-32 w-full resize-y rounded-xl border border-border bg-card px-3 py-3 text-sm leading-relaxed outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                />
                <span className="mt-1 block text-right text-[11px] text-muted-foreground">
                  {message.length}/4000
                </span>
              </label>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="press inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:min-w-44"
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
            </form>
          )}
        </div>
      )}

      {/* Your Feedback & Replies History */}
      <div
        id="your-feedback"
        className="mt-6 scroll-mt-24 border-t border-border/70 pt-5 md:mt-7 md:pt-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareText className="size-4 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-bold tracking-tight md:text-base">
              Your feedback &amp; replies
            </h3>
          </div>
          {feedbackItems.length > 0 && (
            <span className="rounded-full border border-border/70 bg-background/70 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {feedbackItems.length}
            </span>
          )}
        </div>

        <div className="mt-3">
          {historyQuery.isLoading ? (
            <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-background/50 px-4 py-4 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              <span>Loading your feedback…</span>
            </div>
          ) : historyQuery.isError ? (
            <p className="rounded-2xl border border-border/60 bg-background/50 px-4 py-3.5 text-xs text-muted-foreground">
              Could not load past feedback right now.
            </p>
          ) : feedbackItems.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border/70 bg-background/40 px-4 py-4 text-xs text-muted-foreground">
              You haven&apos;t submitted any feedback yet. Any replies from the MarketMitra team
              will appear right here.
            </p>
          ) : (
            <div className="space-y-3">
              {feedbackItems.map((item) => {
                const statusMeta = getFeedbackStatusMeta(item);
                const categoryLabel = item.customCategory?.trim() || item.category;

                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-border/70 bg-background/70 p-3.5 md:p-4"
                  >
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
                        <span className="inline-flex items-center rounded-full border border-border/70 bg-card px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {categoryLabel}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="size-3" aria-hidden="true" />
                        {formatFeedbackDate(item.createdAt)}
                      </span>
                    </div>

                    <h4 className="mt-2 text-sm font-bold leading-snug text-foreground">
                      {item.subject}
                    </h4>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground md:text-[13px]">
                      {item.message}
                    </p>

                    {item.replyText ? (
                      <div className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-3 dark:border-emerald-400/25 dark:bg-emerald-500/[0.11]">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="size-3.5" aria-hidden="true" />
                            MarketMitra Reply
                          </span>
                          {item.repliedAt && (
                            <span className="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                              {formatFeedbackDate(item.repliedAt)}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-foreground md:text-[13px]">
                          {item.replyText}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2.5 text-[11px] text-muted-foreground/80">
                        Awaiting reply from the MarketMitra team.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
