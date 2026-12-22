import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Download,
  Globe,
  History,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  EmptyState,
  SkeletonBlock,
  StatusPill,
  type StatusTone,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import { LogoMark } from "@/components/brand";
import { sanitizeNoticeActionUrl } from "@/lib/admin-content-payloads";
import {
  getAdminBroadcastAudienceSummary,
  getAdminBroadcastHistory,
  polishAdminBroadcastWithAi,
  sendAdminBroadcast,
  type BroadcastAudience,
  type BroadcastCategory,
  type BroadcastLanguageFilter,
  type BroadcastPolishLanguage,
  type BroadcastTone,
  type LocalizedCopyBundle,
  type SendBroadcastResult,
} from "@/lib/admin-broadcast.functions";

const CATEGORIES: readonly {
  id: BroadcastCategory;
  label: string;
  tone: StatusTone;
}[] = [
  { id: "app_update", label: "App Update", tone: "info" },
  { id: "important_notice", label: "Important Notice", tone: "warning" },
  { id: "market_alert", label: "Market Alert", tone: "success" },
  { id: "general", label: "General", tone: "neutral" },
];

const AUDIENCES: readonly { id: BroadcastAudience; label: string; hint: string }[] = [
  { id: "all", label: "All Users", hint: "Android FCM push + in-app inbox" },
  { id: "android_fcm", label: "Android App (FCM)", hint: "Registered Android APK devices" },
  { id: "web_pwa", label: "Web / PWA", hint: "In-app notice & inbox (Web Push off)" },
];

const LANGUAGE_FILTERS: readonly { id: BroadcastLanguageFilter; label: string }[] = [
  { id: "all", label: "All Languages" },
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
  { id: "mr", label: "मराठी" },
];

const AI_TONES: readonly { id: BroadcastTone; label: string }[] = [
  { id: "friendly", label: "Friendly & Clear" },
  { id: "official", label: "Official" },
  { id: "short", label: "Short Update" },
  { id: "urgent", label: "Urgent" },
];

const AI_LANGUAGES: readonly { id: BroadcastPolishLanguage; label: string }[] = [
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
  { id: "mr", label: "मराठी" },
  { id: "all", label: "Generate EN + HI + MR" },
];

const QUICK_LINKS: readonly { label: string; url: string; actionLabel: string; isApk?: boolean }[] =
  [
    { label: "Home", url: "/home", actionLabel: "Open" },
    { label: "Markets", url: "/markets", actionLabel: "View rates" },
    { label: "Weather", url: "/weather", actionLabel: "Check weather" },
    { label: "Schemes", url: "/schemes", actionLabel: "View schemes" },
    {
      label: "Android APK",
      url: "/downloads/MarketMitra.apk",
      actionLabel: "Download APK",
      isApk: true,
    },
  ];

type PreviewLang = "en" | "hi" | "mr";

type UndoSnapshot = {
  title: string;
  body: string;
  localized: LocalizedCopyBundle | null;
};

function categoryMeta(category: BroadcastCategory) {
  return CATEGORIES.find((item) => item.id === category) ?? CATEGORIES[3]!;
}

function audienceLabel(audience: BroadcastAudience): string {
  return AUDIENCES.find((item) => item.id === audience)?.label ?? audience;
}

function languageFilterLabel(lang: BroadcastLanguageFilter): string {
  return LANGUAGE_FILTERS.find((item) => item.id === lang)?.label ?? lang;
}

export function AdminBroadcastComposer() {
  const queryClient = useQueryClient();
  const loadAudienceFn = useServerFn(getAdminBroadcastAudienceSummary);
  const loadHistoryFn = useServerFn(getAdminBroadcastHistory);
  const polishFn = useServerFn(polishAdminBroadcastWithAi);
  const sendBroadcastFn = useServerFn(sendAdminBroadcast);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<BroadcastCategory>("app_update");
  const [audience, setAudience] = useState<BroadcastAudience>("all");
  const [languageFilter, setLanguageFilter] = useState<BroadcastLanguageFilter>("all");
  const [actionUrl, setActionUrl] = useState("/home");
  const [actionLabel, setActionLabel] = useState("Open");
  const [deliverPush, setDeliverPush] = useState(true);
  const [deliverInApp, setDeliverInApp] = useState(true);
  const [publishPopupNotice, setPublishPopupNotice] = useState(true);

  // AI Polish controls
  const [aiTone, setAiTone] = useState<BroadcastTone>("friendly");
  const [aiLang, setAiLang] = useState<BroadcastPolishLanguage>("en");
  const [localized, setLocalized] = useState<LocalizedCopyBundle | null>(null);
  const [activePreviewLang, setActivePreviewLang] = useState<PreviewLang>("en");
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Confirmation modal + latest delivery summary
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmDark, setConfirmDark] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SendBroadcastResult | null>(null);

  const audienceQuery = useQuery({
    queryKey: ["admin", "broadcast-audience", audience, languageFilter],
    queryFn: () => loadAudienceFn({ data: { audience, language: languageFilter } }),
    staleTime: 30_000,
    retry: false,
  });

  const historyQuery = useQuery({
    queryKey: ["admin", "broadcast-history"],
    queryFn: () => loadHistoryFn({ data: {} }),
    retry: false,
  });

  const polishMutation = useMutation({
    mutationFn: () =>
      polishFn({
        data: {
          title: title.trim() || undefined,
          body: body.trim(),
          category,
          tone: aiTone,
          language: aiLang,
        },
      }),
    onMutate: () => {
      setAiError(null);
    },
    onSuccess: (result) => {
      setUndoSnapshot({ title, body, localized });
      setTitle(result.title);
      setBody(result.body);
      if (
        result.language === "all" &&
        result.variants.en &&
        result.variants.hi &&
        result.variants.mr
      ) {
        setLocalized({
          en: result.variants.en,
          hi: result.variants.hi,
          mr: result.variants.mr,
        });
        setActivePreviewLang("en");
        toast.success("Polished in English, Hindi, and Marathi. Review tabs before sending.");
      } else {
        setLocalized(null);
        setActivePreviewLang(result.language === "all" ? "en" : result.language);
        toast.success("Notification polished. Review or undo anytime.");
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not polish notification right now.";
      setAiError(msg);
    },
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      sendBroadcastFn({
        data: {
          title: title.trim(),
          body: body.trim(),
          ...(localized ? { localized } : {}),
          category,
          audience,
          language: languageFilter,
          actionUrl: actionUrl.trim() || "/home",
          actionLabel: actionLabel.trim() || "Open",
          deliverPush: audience === "web_pwa" ? false : deliverPush,
          deliverInApp,
          publishPopupNotice: deliverInApp && publishPopupNotice,
        },
      }),
    onMutate: () => {
      setSendError(null);
    },
    onSuccess: async (result) => {
      setSendError(null);
      setConfirmOpen(false);
      setLastResult(result);
      toast.success(
        result.sent > 0
          ? `Broadcast dispatched to ${result.sent} Android device${result.sent === 1 ? "" : "s"}${result.inAppSaved > 0 ? ` and ${result.inAppSaved} in-app inbox${result.inAppSaved === 1 ? "" : "es"}` : ""}.`
          : result.inAppSaved > 0
            ? `Saved in-app notification for ${result.inAppSaved} user${result.inAppSaved === 1 ? "" : "s"}.`
            : "Broadcast completed — no eligible recipients matched.",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "broadcast-history"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "notices"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "audit"] }),
        queryClient.invalidateQueries({ queryKey: ["system-notices"] }),
      ]);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not send broadcast.";
      setSendError(msg);
      toast.error(msg);
    },
  });

  const hasMultilingual = Boolean(localized?.en && localized?.hi && localized?.mr);

  const previewCopy = useMemo(() => {
    if (hasMultilingual && localized?.[activePreviewLang]) {
      return localized[activePreviewLang]!;
    }
    return {
      title: title.trim() || "MarketMitra update",
      body: body.trim() || "Your message preview will appear here as farmers see it on Android.",
    };
  }, [activePreviewLang, body, hasMultilingual, localized, title]);

  const effectivePushEnabled = deliverPush && audience !== "web_pwa";
  const canOpenConfirm =
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    (effectivePushEnabled || deliverInApp) &&
    (!actionUrl.trim() || Boolean(sanitizeNoticeActionUrl(actionUrl)));

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (hasMultilingual && localized) {
      setLocalized({
        ...localized,
        [activePreviewLang]: {
          title: nextTitle,
          body: localized[activePreviewLang]?.body ?? body,
        },
      });
    }
  };

  const handleBodyChange = (nextBody: string) => {
    setBody(nextBody);
    if (hasMultilingual && localized) {
      setLocalized({
        ...localized,
        [activePreviewLang]: {
          title: localized[activePreviewLang]?.title ?? title,
          body: nextBody,
        },
      });
    }
  };

  const handleSwitchPreviewLang = (lang: PreviewLang) => {
    setActivePreviewLang(lang);
    if (localized?.[lang]) {
      setTitle(localized[lang]!.title);
      setBody(localized[lang]!.body);
    }
  };

  const handleUndoPolish = () => {
    if (!undoSnapshot) return;
    setTitle(undoSnapshot.title);
    setBody(undoSnapshot.body);
    setLocalized(undoSnapshot.localized);
    setUndoSnapshot(null);
    setAiError(null);
    toast.info("Restored original draft.");
  };

  const handleRequestSend = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast.error("Enter both a title and a message.");
      return;
    }
    if (actionUrl.trim() && !sanitizeNoticeActionUrl(actionUrl)) {
      toast.error("Action link must start with / (e.g. /home) or https://");
      return;
    }
    if (!effectivePushEnabled && !deliverInApp) {
      toast.error("Enable at least one delivery channel.");
      return;
    }
    setSendError(null);
    if (typeof document !== "undefined") {
      const adminEl = document.querySelector(".mm-admin");
      const themeAttr = adminEl?.getAttribute("data-admin-theme");
      setConfirmDark(
        themeAttr === "dark" ||
          (themeAttr !== "light" && document.documentElement.classList.contains("dark")),
      );
    }
    setConfirmOpen(true);
  };

  const audienceStats = audienceQuery.data;
  const catMeta = categoryMeta(category);

  return (
    <div className="space-y-5">
      <AdminCard
        title="Send Notification / Notice"
        subtitle="Dispatch a live FCM push notification to registered Android devices and/or save an in-app update notice."
        icon={<Send className="size-4" />}
        action={
          <div className="flex items-center gap-2">
            {audienceStats && (
              <StatusPill
                label={`${audienceStats.androidPushDevices} FCM · ${audienceStats.totalUsers} users`}
                tone={audienceStats.androidPushDevices > 0 ? "success" : "neutral"}
                dot={audienceStats.androidPushDevices > 0}
              />
            )}
          </div>
        }
      >
        <form onSubmit={handleRequestSend} className="space-y-4">
          {/* Row 1: Category & Audience */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <span
                className="block text-[11px] font-semibold"
                style={{ color: "var(--adm-text-muted)" }}
              >
                Category / Type
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CATEGORIES.map((item) => {
                  const active = category === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategory(item.id)}
                      className={`rounded-xl px-2.5 py-1.5 text-[11.5px] font-semibold transition-all ${
                        active ? "adm-btn-primary" : "adm-btn"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span
                className="block text-[11px] font-semibold"
                style={{ color: "var(--adm-text-muted)" }}
              >
                Audience & Language
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <select
                  aria-label="Target audience"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as BroadcastAudience)}
                  className="adm-input h-9 rounded-xl px-2.5 text-xs"
                >
                  {AUDIENCES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Target language"
                  value={languageFilter}
                  onChange={(e) => setLanguageFilter(e.target.value as BroadcastLanguageFilter)}
                  className="adm-input h-9 rounded-xl px-2.5 text-xs"
                >
                  {LANGUAGE_FILTERS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <p
                className="mt-1.5 flex items-center gap-1.5 text-[11px]"
                style={{ color: "var(--adm-text-muted)" }}
              >
                <Users className="size-3 shrink-0" />
                {audienceQuery.isLoading ? (
                  <span>Calculating real audience…</span>
                ) : audienceStats ? (
                  <span>
                    {audience === "web_pwa"
                      ? `${audienceStats.inAppRecipients} Web/PWA users (in-app notice only; browser Web Push is off)`
                      : `${audienceStats.androidPushDevices} Android push devices (${audienceStats.uniquePushUsers} users) · ${audienceStats.inAppRecipients} in-app accounts`}
                  </span>
                ) : (
                  <span>Audience count ready on send</span>
                )}
              </p>
            </div>
          </div>

          {/* Multilingual Preview / Edit Tabs when "Generate EN + HI + MR" was used */}
          {hasMultilingual && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2"
              style={{
                background: "var(--adm-accent-soft)",
                border: "1px solid var(--adm-accent-border)",
              }}
            >
              <div className="flex items-center gap-1.5">
                <Globe className="size-3.5" style={{ color: "var(--adm-accent)" }} />
                <span className="text-[11px] font-semibold" style={{ color: "var(--adm-accent)" }}>
                  Multilingual ready — each user receives their saved language
                </span>
              </div>
              <div className="flex items-center gap-1">
                {(["en", "hi", "mr"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSwitchPreviewLang(code)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      activePreviewLang === code ? "adm-btn-primary" : "adm-btn"
                    }`}
                  >
                    {code === "en" ? "EN" : code === "hi" ? "हिन्दी" : "मराठी"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Row 2: Title + Message + Polish with AI */}
          <div className="space-y-3">
            <label className="block">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[11px] font-semibold"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  Title
                </span>
                <span
                  className="font-mono text-[10.5px]"
                  style={{
                    color: title.length > 56 ? "var(--adm-warn)" : "var(--adm-text-muted)",
                  }}
                >
                  {title.length}/80 {title.length > 56 ? "· may truncate on narrow trays" : ""}
                </span>
              </div>
              <input
                required
                maxLength={80}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Mitra Voice mic fix — update MarketMitra"
                className="adm-input mt-1 block h-10 w-full rounded-xl px-3 text-xs"
              />
            </label>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="admin-broadcast-body"
                  className="text-[11px] font-semibold"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  Message (rough English, Hinglish, or Marathi draft works)
                </label>
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono text-[10.5px]"
                    style={{
                      color: body.length > 180 ? "var(--adm-warn)" : "var(--adm-text-muted)",
                    }}
                  >
                    {body.length}/320
                  </span>
                  {undoSnapshot && (
                    <button
                      type="button"
                      onClick={handleUndoPolish}
                      className="adm-btn inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold"
                    >
                      <Undo2 className="size-3" />
                      <span>Undo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={polishMutation.isPending || body.trim().length < 3}
                    onClick={() => polishMutation.mutate()}
                    className="adm-btn-primary inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-45"
                  >
                    {polishMutation.isPending ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3" />
                    )}
                    <span>{polishMutation.isPending ? "Polishing…" : "Polish with AI"}</span>
                  </button>
                </div>
              </div>

              <textarea
                id="admin-broadcast-body"
                required
                maxLength={320}
                rows={3}
                value={body}
                onChange={(e) => handleBodyChange(e.target.value)}
                placeholder='e.g. "new update aya hai mic fix kr diya sab update kro"'
                className="adm-input mt-1.5 block w-full resize-y rounded-xl p-3 text-xs leading-relaxed"
              />

              {/* AI Tone & Output Language Controls */}
              <div
                className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2"
                style={{
                  background: "var(--adm-surface-subtle)",
                  border: "1px solid var(--adm-border)",
                }}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="mr-0.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    Tone:
                  </span>
                  {AI_TONES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAiTone(t.id)}
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all ${
                        aiTone === t.id ? "adm-btn-primary" : "adm-btn"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="mr-0.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    Output:
                  </span>
                  <select
                    aria-label="AI Polish output language"
                    value={aiLang}
                    onChange={(e) => setAiLang(e.target.value as BroadcastPolishLanguage)}
                    className="adm-input h-7 rounded-lg px-2 text-[11px] font-semibold"
                  >
                    {AI_LANGUAGES.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {aiError && (
                <div
                  role="alert"
                  className="mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-[11.5px]"
                  style={{
                    background: "var(--adm-danger-soft)",
                    border: "1px solid var(--adm-danger-border)",
                    color: "var(--adm-danger)",
                  }}
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{aiError} (Your draft was preserved.)</span>
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Optional Deep Link / Action URL */}
          <div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="block sm:col-span-2">
                <span
                  className="flex items-center gap-1 text-[11px] font-semibold"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  <Link2 className="size-3" />
                  Action / Deep Link (optional)
                </span>
                <input
                  type="text"
                  maxLength={240}
                  value={actionUrl}
                  onChange={(e) => setActionUrl(e.target.value)}
                  placeholder="/home, /markets, /downloads/MarketMitra.apk, or https://…"
                  className="adm-input mt-1 block h-9 w-full rounded-xl px-3 font-mono text-xs"
                />
              </label>

              <label className="block">
                <span
                  className="block text-[11px] font-semibold"
                  style={{ color: "var(--adm-text-muted)" }}
                >
                  Button label
                </span>
                <input
                  type="text"
                  maxLength={24}
                  value={actionLabel}
                  onChange={(e) => setActionLabel(e.target.value)}
                  placeholder="Open"
                  className="adm-input mt-1 block h-9 w-full rounded-xl px-3 text-xs"
                />
              </label>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {QUICK_LINKS.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => {
                    setActionUrl(item.url);
                    setActionLabel(item.actionLabel);
                  }}
                  className="adm-btn inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold"
                >
                  {item.isApk && <Download className="size-2.5" />}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Row 4: Delivery Channel Toggles */}
          <div
            className="grid gap-2.5 rounded-2xl p-3 sm:grid-cols-2"
            style={{
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
            }}
          >
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={effectivePushEnabled}
                disabled={audience === "web_pwa"}
                onChange={(e) => setDeliverPush(e.target.checked)}
                className="mt-0.5 size-4 accent-emerald-600 disabled:opacity-40"
              />
              <div>
                <p className="font-semibold" style={{ color: "var(--adm-text)" }}>
                  Direct Push Notification (FCM)
                </p>
                <p className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                  {audience === "web_pwa"
                    ? "Unavailable for Web/PWA (browser Web Push is disabled)"
                    : "Sends real Android push tray alerts via Firebase Admin in 500-token batches"}
                </p>
              </div>
            </label>

            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={deliverInApp}
                  onChange={(e) => setDeliverInApp(e.target.checked)}
                  className="mt-0.5 size-4 accent-emerald-600"
                />
                <div>
                  <p className="font-semibold" style={{ color: "var(--adm-text)" }}>
                    Save In-App Notification & Notice
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                    Visible in Notifications inbox even if push is dismissed
                  </p>
                </div>
              </label>

              {deliverInApp && (
                <label className="ml-6 flex cursor-pointer items-center gap-2 text-[11px]">
                  <input
                    type="checkbox"
                    checked={publishPopupNotice}
                    onChange={(e) => setPublishPopupNotice(e.target.checked)}
                    className="size-3.5 accent-emerald-600"
                  />
                  <span style={{ color: "var(--adm-text-secondary)" }}>
                    Also display as live floating popup in System Notices
                  </span>
                </label>
              )}
            </div>
          </div>

          {/* Live Android Notification-Tray Preview */}
          <div
            className="rounded-2xl p-3.5"
            style={{
              background: "var(--adm-surface-subtle)",
              border: "1px dashed var(--adm-border-strong)",
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <span
                className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--adm-text-muted)" }}
              >
                <Smartphone className="size-3" />
                Mobile Notification-Tray Preview
              </span>
              <StatusPill label={catMeta.label} tone={catMeta.tone} />
            </div>

            <div
              className="mx-auto max-w-md rounded-2xl p-3.5 shadow-sm"
              style={{
                background: "var(--adm-surface-strong)",
                border: "1px solid var(--adm-border-strong)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid size-5 place-items-center rounded-md bg-emerald-600/15">
                    <LogoMark className="size-3.5" />
                  </span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    MarketMitra · now
                  </span>
                </div>
                {actionUrl.trim() && (
                  <span
                    className="max-w-[140px] truncate font-mono text-[10px]"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    {actionUrl.trim()}
                  </span>
                )}
              </div>
              <p
                className="mt-1.5 line-clamp-1 text-[13px] font-bold"
                style={{ color: "var(--adm-text)" }}
              >
                {previewCopy.title}
              </p>
              <p
                className="mt-0.5 line-clamp-2 text-[12px] leading-snug"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {previewCopy.body}
              </p>
            </div>
          </div>

          {/* Submit Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
              Protected by Admin RBAC. Confirmation required before sending.
            </p>
            <button
              type="submit"
              disabled={!canOpenConfirm || sendMutation.isPending}
              className="adm-btn-primary inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold disabled:opacity-45"
            >
              {sendMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-3.5" />
              )}
              <span>Review & Send Broadcast</span>
            </button>
          </div>
        </form>

        {/* Real Delivery Result Banner */}
        {lastResult && (
          <div
            role="status"
            className="mt-4 rounded-2xl p-3.5 text-xs"
            style={{
              background: lastResult.pushError ? "var(--adm-warn-soft)" : "var(--adm-accent-soft)",
              border: `1px solid ${
                lastResult.pushError ? "var(--adm-warn-border)" : "var(--adm-accent-border)"
              }`,
              color: lastResult.pushError ? "var(--adm-warn)" : "var(--adm-accent)",
            }}
          >
            <div className="flex items-start gap-2.5">
              {lastResult.pushError ? (
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              )}
              <div className="space-y-1">
                <p className="font-semibold">
                  Broadcast finished · Targets: {lastResult.totalTargets} · Push sent:{" "}
                  {lastResult.sent} · Failed: {lastResult.failed} · In-app saved:{" "}
                  {lastResult.inAppSaved}
                </p>
                {(lastResult.disabledTokens > 0 ||
                  lastResult.skippedByPreferences > 0 ||
                  lastResult.noticeCreated) && (
                  <p className="text-[11px] opacity-90">
                    {[
                      lastResult.noticeCreated ? "Live System Notice popup published" : null,
                      lastResult.skippedByPreferences > 0
                        ? `${lastResult.skippedByPreferences} skipped by user preferences`
                        : null,
                      lastResult.disabledTokens > 0
                        ? `${lastResult.disabledTokens} stale FCM token(s) auto-disabled`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {lastResult.pushError && (
                  <p className="text-[11px] font-medium">FCM warning: {lastResult.pushError}</p>
                )}
              </div>
            </div>
          </div>
        )}
      </AdminCard>

      {/* Recent Sent Broadcast History */}
      <AdminCard
        title="Recent Broadcast History"
        subtitle="Real sent delivery logs recorded per broadcast (no simulated counts)."
        icon={<History className="size-4" />}
        action={
          <button
            type="button"
            onClick={() => void historyQuery.refetch()}
            disabled={historyQuery.isFetching}
            className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
            aria-label="Refresh broadcast history"
          >
            <RefreshCw className={`size-3.5 ${historyQuery.isFetching ? "animate-spin" : ""}`} />
          </button>
        }
      >
        {historyQuery.isLoading ? (
          <SkeletonBlock rows={3} />
        ) : historyQuery.isError ? (
          <p
            role="alert"
            className="rounded-xl p-3 text-xs font-medium"
            style={{ background: "var(--adm-danger-soft)", color: "var(--adm-danger)" }}
          >
            Failed to load broadcast history: {historyQuery.error.message}
          </p>
        ) : !historyQuery.data?.length ? (
          <EmptyState
            icon={<Bell className="size-5" />}
            title="No broadcasts sent yet"
            description="Your direct push notifications and update broadcasts will appear here with real delivery counts."
          />
        ) : (
          <ul className="space-y-2.5">
            {historyQuery.data.map((item) => {
              const meta = categoryMeta(item.category);
              return (
                <li
                  key={item.id}
                  className="rounded-2xl p-3.5"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill label={meta.label} tone={meta.tone} />
                      <StatusPill label={audienceLabel(item.audience)} tone="neutral" />
                      <StatusPill
                        label={
                          item.multilingual ? "EN + HI + MR" : languageFilterLabel(item.language)
                        }
                        tone="info"
                      />
                    </div>
                    <span
                      className="font-mono text-[10.5px]"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {formatAdminDateTime(item.createdAt)}
                    </span>
                  </div>

                  <p className="mt-2 text-xs font-semibold" style={{ color: "var(--adm-text)" }}>
                    {item.title}
                  </p>
                  <p
                    className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    {item.body}
                  </p>

                  <div
                    className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[10.5px]"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    <span>Targets: {item.totalTargets}</span>
                    {item.deliverPush && (
                      <span>
                        Push: {item.sent} sent / {item.failed} failed
                      </span>
                    )}
                    {item.deliverInApp && <span>In-app: {item.inAppSaved} saved</span>}
                    {item.actionUrl && <span>Link: {item.actionUrl}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </AdminCard>

      {/* Confirmation Dialog before Dispatch — portaled to document.body without `.mm-admin`
          (avoiding `.mm-admin { position: relative; min-height: 100dvh }` overriding `fixed`). */}
      <DialogPrimitive.Root
        open={confirmOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && sendMutation.isPending) return;
          setConfirmOpen(nextOpen);
        }}
      >
        <DialogPrimitive.Portal
          container={typeof document !== "undefined" ? document.body : undefined}
        >
          <DialogPrimitive.Overlay
            className="fixed inset-0 bg-black/60 backdrop-blur-[3px]"
            style={{ position: "fixed", inset: 0, zIndex: 9990 }}
          />
          <DialogPrimitive.Content
            onInteractOutside={(event) => {
              if (sendMutation.isPending) event.preventDefault();
            }}
            onEscapeKeyDown={(event) => {
              if (sendMutation.isPending) event.preventDefault();
            }}
            className={`fixed top-1/2 left-1/2 max-h-[85vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border p-5 opacity-100 shadow-2xl outline-none ${
              confirmDark
                ? "border-white/15 bg-[#12161b] text-slate-50"
                : "border-slate-200 bg-white text-slate-950"
            }`}
            style={{
              position: "fixed",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              zIndex: 9999,
              opacity: 1,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <DialogPrimitive.Title className="text-base font-bold tracking-tight">
                  Confirm Broadcast Send
                </DialogPrimitive.Title>
                <DialogPrimitive.Description
                  className={`mt-1 text-xs leading-relaxed ${
                    confirmDark ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Review the live audience and preview before dispatching.
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close
                disabled={sendMutation.isPending}
                aria-label="Close"
                className={`grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border transition-colors disabled:opacity-40 ${
                  confirmDark
                    ? "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                }`}
              >
                <X className="size-4" />
              </DialogPrimitive.Close>
            </div>

            <div
              className={`mt-4 space-y-1.5 rounded-2xl border p-3 text-xs ${
                confirmDark
                  ? "border-white/10 bg-white/[0.04]"
                  : "border-slate-200/80 bg-slate-50/90"
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className={confirmDark ? "text-slate-400" : "text-slate-500"}>Audience</span>
                <span className="font-semibold">
                  {audienceLabel(audience)} ({languageFilterLabel(languageFilter)})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={confirmDark ? "text-slate-400" : "text-slate-500"}>
                  Direct Push (FCM)
                </span>
                <span className="font-semibold">
                  {effectivePushEnabled
                    ? `${audienceStats?.androidPushDevices ?? 0} Android devices`
                    : "Off"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={confirmDark ? "text-slate-400" : "text-slate-500"}>
                  In-App Inbox / Notice
                </span>
                <span className="font-semibold">
                  {deliverInApp
                    ? `${audienceStats?.inAppRecipients ?? 0} users${publishPopupNotice ? " + popup" : ""}`
                    : "Off"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={confirmDark ? "text-slate-400" : "text-slate-500"}>
                  Action Link
                </span>
                <span className="max-w-[190px] truncate font-mono text-[11px]">
                  {actionUrl.trim() || "/home"}
                </span>
              </div>
            </div>

            <div
              className={`mt-3 rounded-2xl border p-3 ${
                confirmDark
                  ? "border-white/10 bg-white/[0.04]"
                  : "border-slate-200/80 bg-slate-50/90"
              }`}
            >
              <p className="text-[12.5px] font-bold">{previewCopy.title}</p>
              <p
                className={`mt-1 text-xs leading-relaxed ${
                  confirmDark ? "text-slate-300" : "text-slate-600"
                }`}
              >
                {previewCopy.body}
              </p>
              {hasMultilingual && (
                <p
                  className={`mt-1.5 text-[10.5px] font-semibold ${
                    confirmDark ? "text-emerald-400" : "text-emerald-700"
                  }`}
                >
                  Includes EN + हिन्दी + मराठी localized variants.
                </p>
              )}
            </div>

            {sendError && (
              <div
                role="alert"
                className={`mt-3 flex items-start gap-2 rounded-2xl border p-3 text-xs ${
                  confirmDark
                    ? "border-red-500/35 bg-red-500/15 text-red-200"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Broadcast failed</p>
                  <p className="mt-0.5 break-words text-[11.5px] opacity-90">{sendError}</p>
                </div>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={sendMutation.isPending}
                onClick={() => setConfirmOpen(false)}
                className={`h-9 cursor-pointer rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-45 ${
                  confirmDark
                    ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendMutation.isPending}
                onClick={() => sendMutation.mutate()}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 ${
                  confirmDark
                    ? "bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
              >
                {sendMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                <span>{sendMutation.isPending ? "Sending…" : "Confirm & Send"}</span>
              </button>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
