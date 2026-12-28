import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck, ChevronRight, Settings, Trash2, Volume2 } from "lucide-react";
import { Screen, TopBar } from "@/components/app-shell";
import { navBridge } from "@/components/navigation/NavContext";
import { NotificationListSkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { useLang, type DictKey } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import {
  playMitraChime,
  readLocalNotificationSound,
  syncNotificationPreference,
  writeLocalNotificationSound,
} from "@/lib/native-notifications";
import type { NotificationSoundPreference } from "@/lib/notification-delivery-policy";
import { toast } from "sonner";

type NotificationItem = {
  id: string;
  category: "market" | "weather" | "scheme" | "updates" | "general";
  title: string;
  body: string;
  url: string;
  data?: { dedupe_key?: string | null; expanded_body?: string | null } | null;
  is_read: boolean;
  created_at: string;
};

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () =>
    buildPageHead({
      title: "Notifications | MarketMitra",
      description: "View your MarketMitra price, weather, and scheme alerts.",
      path: "/notifications",
      robots: "noindex, nofollow",
    }),
  component: NotificationsPage,
});

const categoryKeys: Record<NotificationItem["category"], DictKey> = {
  market: "categoryMarket",
  weather: "weather",
  scheme: "schemes",
  updates: "categoryUpdates",
  general: "categoryGeneral",
};

function formatAlertTitle(item: NotificationItem): string {
  const raw = item.title.trim();
  const isGenericGreeting = /^good\s*(morning|afternoon|evening)|^namaskar|^namaste/i.test(raw);
  if (!isGenericGreeting && raw.length > 0) return raw;

  const body = item.body || "";
  const cropMatch =
    /\b(Onion|Tomato|Potato|Wheat|Paddy|Cotton|Soyabean|Grapes|Banana|Chilli|Maize|Gram|Tur|Turmeric|Sugarcane|Bajra|Jowar|Groundnut)\b/i.exec(
      `${body} ${item.url}`,
    );
  if (item.category === "market" && cropMatch?.[1]) {
    const crop = cropMatch[1][0]!.toUpperCase() + cropMatch[1].slice(1).toLowerCase();
    return `${crop} · Best Market Rate`;
  }
  if (item.category === "weather") return "Farm Weather & Spray Alert";
  if (item.category === "scheme") return "Govt Scheme Update";
  return raw || "MarketMitra Alert";
}

function dedupeNotifications(list: NotificationItem[]): NotificationItem[] {
  const seen = new Set<string>();
  const out: NotificationItem[] = [];
  for (const item of list) {
    const dedupeKey =
      typeof item.data?.dedupe_key === "string" && item.data.dedupe_key.trim().length > 0
        ? item.data.dedupe_key.trim().toLowerCase()
        : null;
    const day = item.created_at.slice(0, 10);
    const titleKey = formatAlertTitle(item).toLowerCase();
    const bodyKey = item.body.trim().toLowerCase().slice(0, 96);
    const key = dedupeKey ? `dk|${dedupeKey}` : `${item.category}|${day}|${titleKey}|${bodyKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function NotificationsPage() {
  const { t } = useLang();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [category, setCategory] = useState("all");
  const [soundPref, setSoundPref] = useState<NotificationSoundPreference>(() =>
    readLocalNotificationSound(),
  );

  function updateSoundPreference(next: NotificationSoundPreference) {
    setSoundPref(next);
    writeLocalNotificationSound(next);
    if (next === "mitra_chime") {
      playMitraChime();
    }
    try {
      window.MarketMitraAndroidNotifications?.setSoundPreference(next);
    } catch {
      // Ignore if legacy bridge is absent.
    }
    void syncNotificationPreference({ sound: next });
  }

  const notifsQuery = useQuery({
    queryKey: ["notifications-history"],
    queryFn: async (): Promise<NotificationItem[]> => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.user) return [];
      const { data, error } = await supabase
        .from("notification_history")
        .select("id,category,title,body,url,data,is_read,created_at")
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) {
        toast.error(t("loadNotifsError"));
        throw error;
      }
      return (data ?? []) as NotificationItem[];
    },
    staleTime: 2 * 60 * 1000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });

  const items = useMemo(() => dedupeNotifications(notifsQuery.data ?? []), [notifsQuery.data]);
  const loading = notifsQuery.isPending && items.length === 0;

  const visible = items.filter(
    (item) =>
      (filter === "all" || !item.is_read) && (category === "all" || item.category === category),
  );

  async function markRead(id: string) {
    queryClient.setQueryData<NotificationItem[]>(["notifications-history"], (prev) =>
      (prev ?? []).map((item) => (item.id === id ? { ...item, is_read: true } : item)),
    );
    await supabase.from("notification_history").update({ is_read: true }).eq("id", id);
    void queryClient.invalidateQueries({ queryKey: ["home-unread-alerts"] });
  }

  async function remove(id: string) {
    queryClient.setQueryData<NotificationItem[]>(["notifications-history"], (prev) =>
      (prev ?? []).filter((item) => item.id !== id),
    );
    await supabase.from("notification_history").delete().eq("id", id);
    void queryClient.invalidateQueries({ queryKey: ["home-unread-alerts"] });
  }

  async function markAllRead() {
    queryClient.setQueryData<NotificationItem[]>(["notifications-history"], (prev) =>
      (prev ?? []).map((item) => ({ ...item, is_read: true })),
    );
    await supabase.from("notification_history").update({ is_read: true }).eq("is_read", false);
    void queryClient.invalidateQueries({ queryKey: ["home-unread-alerts"] });
    toast.success(t("markedAllRead"));
  }

  const clearAll = useCallback(async () => {
    if (!window.confirm(t("clearAllConfirm"))) return;
    queryClient.setQueryData<NotificationItem[]>(["notifications-history"], []);
    await supabase
      .from("notification_history")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    void queryClient.invalidateQueries({ queryKey: ["home-unread-alerts"] });
    toast.success(t("clearedAllNotifs"));
  }, [queryClient, t]);

  // Wire uniform top bar: [<] left, Notifications centered, [Trash] circular glass button right
  useEffect(() => {
    navBridge.setDetailNav({
      pathname: "/notifications",
      title: t("notificationsTitle"),
      ...(items.length > 0 ? { onClearAll: () => void clearAll() } : {}),
    });
    return () => {
      const current = navBridge.getSnapshot().detailNav;
      if (current?.pathname === "/notifications") {
        navBridge.setDetailNav(null);
      }
    };
  }, [clearAll, items.length, t]);

  return (
    <Screen>
      <TopBar title={t("notificationsTitle")} back="/home" />
      <main className="mx-auto w-full max-w-2xl space-y-3 px-0 pb-6 pt-0 md:space-y-4 md:px-4 md:pb-12">
        <div className="card-surface flex items-center justify-between gap-3 p-3.5 md:p-4">
          <div className="min-w-0">
            <p className="text-base font-extrabold md:text-lg">{t("yourUpdates")}</p>
            <p className="text-xs text-muted-foreground">
              {items.filter((item) => !item.is_read).length} {t("unreadSuffix")}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link
              to="/settings"
              className="press grid size-9 place-items-center rounded-xl border border-border bg-card text-foreground"
              aria-label={t("manageAlertSettings")}
            >
              <Settings className="size-4" />
            </Link>
            {items.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="press grid size-9 place-items-center rounded-xl border border-border bg-card"
                  aria-label={t("markedAllRead")}
                >
                  <CheckCheck className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void clearAll()}
                  className="press grid size-9 place-items-center rounded-xl border border-border bg-card text-destructive"
                  aria-label={t("clearAllConfirm")}
                >
                  <Trash2 className="size-4" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
          {(["all", "unread"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`press shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold md:px-4 md:py-2 ${
                filter === value ? "bg-primary text-primary-foreground" : "border bg-card"
              }`}
            >
              {value === "all" ? t("filterAll") : t("filterUnread")}
            </button>
          ))}
          {(["market", "weather"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setCategory(category === value ? "all" : value)}
              className={`press shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold md:px-4 md:py-2 ${
                category === value ? "bg-primary text-primary-foreground" : "border bg-card"
              }`}
            >
              {t(categoryKeys[value])}
            </button>
          ))}
        </div>

        <div className="card-surface flex flex-wrap items-center justify-between gap-2.5 p-3 md:p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <Volume2 className="size-4 text-primary" />
            <span>Alert sound</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "mitra_chime", label: "Mitra Chime" },
                { id: "default", label: "Phone Default" },
                { id: "silent", label: "Silent" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSoundPreference(opt.id)}
                className={`press rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  soundPref === opt.id
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => playMitraChime()}
              className="press inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground"
              aria-label="Preview notification chime"
            >
              <Volume2 className="size-3.5 text-primary" />
              <span>Preview</span>
            </button>
          </div>
        </div>

        {loading ? (
          <NotificationListSkeleton count={4} />
        ) : visible.length === 0 ? (
          <div className="card-surface px-4 py-12 text-center md:py-16">
            <Bell className="mx-auto mb-3 size-8 text-muted-foreground" />
            <p className="font-bold">{t("noAlertsYet")}</p>
            <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
              {t("noAlertsHint")}
            </p>
            <Link
              to="/settings"
              className="press mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
            >
              <Settings className="size-3.5" />
              {t("manageAlertSettings")}
            </Link>
          </div>
        ) : (
          visible.map((item) => (
            <article
              key={item.id}
              className={`card-surface flex items-start gap-3 p-3.5 md:p-4 ${
                item.is_read ? "" : "border-primary/30 bg-primary/[0.025]"
              }`}
            >
              <div className="min-w-0 flex-1" onClick={() => void markRead(item.id)}>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                    {t(categoryKeys[item.category])}
                  </span>
                  {!item.is_read && <span className="size-2 rounded-full bg-primary" />}
                </div>
                <p className="mt-1.5 text-sm font-bold md:text-base">{formatAlertTitle(item)}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground md:text-sm">
                  {item.body}
                </p>
                {typeof item.data?.expanded_body === "string" && item.data.expanded_body.trim() && (
                  <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-muted-foreground/85">
                    {item.data.expanded_body}
                  </p>
                )}
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  {new Date(item.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void markRead(item.id);
                  window.location.href = item.url;
                }}
                className="press rounded-xl border p-2"
                aria-label="Open notification"
              >
                <ChevronRight className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => void remove(item.id)}
                className="press rounded-xl border p-2 text-destructive"
                aria-label="Delete notification"
              >
                <Trash2 className="size-4" />
              </button>
            </article>
          ))
        )}
      </main>
    </Screen>
  );
}
