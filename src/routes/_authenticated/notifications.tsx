import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, ChevronRight, Settings, Trash2 } from "lucide-react";
import { Screen, TopBar } from "@/components/app-shell";
import { NotificationListSkeleton } from "@/components/skeletons";
import { buildPageHead } from "@/lib/seo";
import { useLang, type DictKey } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type NotificationItem = {
  id: string;
  category: "market" | "weather" | "scheme" | "updates" | "general";
  title: string;
  body: string;
  url: string;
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

function NotificationsPage() {
  const { t } = useLang();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.user) {
      setItems([]);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("notification_history")
      .select("id,category,title,body,url,is_read,created_at")
      .order("created_at", { ascending: false });
    if (error) toast.error(t("loadNotifsError"));
    else setItems((data ?? []) as NotificationItem[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  const visible = items.filter((item) =>
    (filter === "all" || !item.is_read) &&
    (category === "all" || item.category === category),
  );

  async function markRead(id: string) {
    await supabase.from("notification_history").update({ is_read: true }).eq("id", id);
    setItems((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item));
  }

  async function remove(id: string) {
    await supabase.from("notification_history").delete().eq("id", id);
    setItems((current) => current.filter((item) => item.id !== id));
  }

  async function markAllRead() {
    await supabase.from("notification_history").update({ is_read: true }).eq("is_read", false);
    setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    toast.success(t("markedAllRead"));
  }

  async function clearAll() {
    if (!window.confirm(t("clearAllConfirm"))) return;
    await supabase.from("notification_history").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    setItems([]);
    toast.success(t("clearedAllNotifs"));
  }

  return (
    <Screen>
      <TopBar title={t("notificationsTitle")} back="/home" />
      <main className="mx-auto w-full max-w-2xl space-y-3.5 px-0 pb-6 pt-2.5 md:space-y-4 md:px-4 md:pb-12 md:pt-4">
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
        ) : visible.map((item) => (
          <article key={item.id} className={`card-surface flex items-start gap-3 p-3.5 md:p-4 ${item.is_read ? "" : "border-primary/30 bg-primary/[0.025]"}`}>
            <div className="min-w-0 flex-1" onClick={() => void markRead(item.id)}>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">{t(categoryKeys[item.category])}</span>
                {!item.is_read && <span className="size-2 rounded-full bg-primary" />}
              </div>
              <p className="mt-1.5 text-sm font-bold md:text-base">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground md:text-sm">{item.body}</p>
              <p className="mt-1.5 text-[10px] text-muted-foreground">{new Date(item.created_at).toLocaleString()}</p>
            </div>
            <button type="button" onClick={() => { void markRead(item.id); window.location.href = item.url; }} className="press rounded-xl border p-2" aria-label="Open notification"><ChevronRight className="size-4" /></button>
            <button type="button" onClick={() => void remove(item.id)} className="press rounded-xl border p-2 text-destructive" aria-label="Delete notification"><Trash2 className="size-4" /></button>
          </article>
        ))}
      </main>
    </Screen>
  );
}
