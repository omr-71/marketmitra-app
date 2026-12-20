import { Link } from "@tanstack/react-router";
import { Bug, ChevronRight, MessageSquareHeart, MessageSquareText } from "lucide-react";
import { useLang } from "@/lib/i18n";

export function FeedbackCentre() {
  const { t } = useLang();

  return (
    <section
      aria-labelledby="feedback-centre-title"
      className="rounded-2xl border border-border/70 bg-card/85 p-4 shadow-[0_12px_36px_-28px_rgba(27,65,43,0.35)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none md:rounded-[2rem] md:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 max-w-xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary md:text-xs">
            {t("voiceMatters")}
          </p>
          <h2
            id="feedback-centre-title"
            className="mt-1 font-display text-lg font-extrabold tracking-tight text-foreground md:mt-1.5 md:text-2xl"
          >
            {t("loveFeedback")}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground md:text-sm">
            {t("feedbackSubtitle")}
          </p>
        </div>

        <Link
          to="/feedback"
          className="press hidden shrink-0 items-center gap-1.5 rounded-full border border-border/80 bg-background/80 px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/35 hover:bg-primary/[0.04] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] sm:inline-flex"
        >
          <MessageSquareText className="size-3.5 text-primary" aria-hidden="true" />
          <span>{t("feedbackAndReplies")}</span>
          <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Link>
      </div>

      {/* Compact 2-column quick entry actions (works cleanly on 360px mobile & desktop) */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5 md:mt-4 md:gap-3">
        <Link
          to="/feedback"
          search={{ type: "share_feedback" }}
          className="group flex flex-col items-start gap-2 rounded-2xl border border-border/70 bg-background/75 p-3.5 text-left transition duration-150 hover:border-primary/35 hover:bg-primary/[0.03] dark:border-white/10 dark:bg-[#1C2420] sm:flex-row sm:items-center sm:gap-3.5 sm:p-4"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary/15 sm:size-10">
            <MessageSquareHeart className="size-4 sm:size-4.5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold leading-snug text-foreground sm:text-sm">
              {t("shareFeedback")}
            </span>
            <span className="mt-0.5 hidden text-xs leading-snug text-muted-foreground sm:block">
              {t("shareFeedbackDesc")}
            </span>
          </span>
        </Link>

        <Link
          to="/feedback"
          search={{ type: "report_problem" }}
          className="group flex flex-col items-start gap-2 rounded-2xl border border-border/70 bg-background/75 p-3.5 text-left transition duration-150 hover:border-primary/35 hover:bg-primary/[0.03] dark:border-white/10 dark:bg-[#1C2420] sm:flex-row sm:items-center sm:gap-3.5 sm:p-4"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary/15 sm:size-10">
            <Bug className="size-4 sm:size-4.5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold leading-snug text-foreground sm:text-sm">
              {t("reportProblem")}
            </span>
            <span className="mt-0.5 hidden text-xs leading-snug text-muted-foreground sm:block">
              {t("reportProblemDesc")}
            </span>
          </span>
        </Link>
      </div>

      {/* Clean mobile entry row to open Feedback & Replies page directly */}
      <Link
        to="/feedback"
        className="press mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 px-3.5 py-2.5 text-xs font-semibold text-foreground transition hover:border-primary/30 hover:bg-primary/[0.03] dark:border-white/10 dark:bg-[#1C2420] sm:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <MessageSquareText className="size-4 text-primary" aria-hidden="true" />
          <span>{t("feedbackAndReplies")}</span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </section>
  );
}
