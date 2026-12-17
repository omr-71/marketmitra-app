import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Clock,
  CloudSun,
  Download,
  Globe,
  Handshake,
  Landmark,
  MapPin,
  MessageSquare,
  RefreshCw,
  Search,
  Stethoscope,
  Store,
  User,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AdminCard,
  BottomSheet,
  EmptyState,
  KeyValueRow,
  SegmentedControl,
  SkeletonBlock,
  SlideDrawer,
  StatusPill,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import {
  getAdminUserDetail,
  getAdminUsers,
  getAdminUsersExport,
  type AdminUser,
  type AdminUserFeatureUsageItem,
} from "@/lib/admin.functions";

type SortKey = "active_now" | "last_active" | "created_at" | "name" | "email";
type ActivityFilter = "all" | "active_now" | "active_24h" | "has_chats";

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "No activity";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" });
}

function formatLanguageLabel(code: string | null | undefined): string {
  if (!code) return "Not set";
  switch (code.toLowerCase()) {
    case "en":
      return "English";
    case "mr":
      return "Marathi (मराठी)";
    case "hi":
      return "Hindi (हिंदी)";
    default:
      return code.toUpperCase();
  }
}

function FeatureIcon({ featureKey }: { featureKey: AdminUserFeatureUsageItem["key"] }) {
  const cls = "size-3.5 shrink-0";
  switch (featureKey) {
    case "markets":
      return <Store className={cls} />;
    case "weather":
      return <CloudSun className={cls} />;
    case "diagnose":
      return <Stethoscope className={cls} />;
    case "mitra_ai":
      return <MessageSquare className={cls} />;
    case "schemes":
      return <Landmark className={cls} />;
    case "mitra_link":
      return <Handshake className={cls} />;
  }
}

export function AdminUsers({
  initialSearch = "",
  mobile = false,
}: {
  initialSearch?: string;
  mobile?: boolean;
}) {
  const listUsers = useServerFn(getAdminUsers);
  const listUsersForExport = useServerFn(getAdminUsersExport);
  const [search, setSearch] = useState(initialSearch);
  const [settledSearch, setSettledSearch] = useState(initialSearch.trim());
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "user">("all");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [sort, setSort] = useState<SortKey>("last_active");
  const [ascending, setAscending] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);

  useEffect(() => {
    if (initialSearch) {
      setSearch(initialSearch);
      setSettledSearch(initialSearch.trim());
      setPage(1);
    }
  }, [initialSearch]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSettledSearch(search.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    const handleGlobalSearch = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      if (typeof value === "string") {
        setSearch(value);
        setSettledSearch(value.trim());
        setPage(1);
      }
    };
    window.addEventListener("marketmitra-admin-user-search", handleGlobalSearch);
    return () => window.removeEventListener("marketmitra-admin-user-search", handleGlobalSearch);
  }, []);

  const args = {
    search: settledSearch,
    sort,
    ascending,
    role: roleFilter,
    activityFilter,
    page,
    pageSize: mobile ? 15 : 25,
  };

  const users = useQuery({
    queryKey: ["admin", "users", args],
    queryFn: () => listUsers({ data: args }),
    retry: false,
    placeholderData: (previous) => previous,
  });

  const sortBy = (nextSort: SortKey) => {
    if (sort === nextSort) {
      setAscending((value) => !value);
    } else {
      setSort(nextSort);
      setAscending(nextSort === "name" || nextSort === "email");
    }
    setPage(1);
  };

  const exportSort: "created_at" | "name" | "email" =
    sort === "name" || sort === "email" ? sort : "created_at";

  const exportUsers = useMutation({
    mutationFn: () =>
      listUsersForExport({
        data: { search: settledSearch, sort: exportSort, ascending, role: roleFilter },
      }),
    onSuccess: (result) => {
      if (!result.users.length) {
        toast.info("No matching users were available to export.");
        return;
      }
      const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
      const header = [
        "Name",
        "Email",
        "User ID",
        "District",
        "State",
        "Registered",
        "Last sign-in",
        "Role",
      ];
      const rows = result.users.map((user) => [
        user.fullName || "",
        user.email || "",
        user.userId,
        user.district || "",
        user.state || "",
        user.createdAt,
        user.lastSignInAt || "",
        user.role,
      ]);
      const csv = [header, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "marketmitra-users.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`${result.total.toLocaleString("en-IN")} users exported.`);
    },
    onError: (error) => toast.error(error.message || "Could not export users."),
  });

  const totalPages = users.data
    ? Math.max(1, Math.ceil(users.data.total / users.data.pageSize))
    : 1;

  const activeNowCount = users.data?.activeNowCount ?? 0;

  return (
    <AdminCard
      title="Users & Activity Insights"
      subtitle="Presence, feature usage breakdown, and Mitra chat topics per account. Click any user to inspect details."
      icon={<Users className="size-4" />}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {users.data && (
            <>
              <StatusPill
                label={`${activeNowCount} active now`}
                tone={activeNowCount > 0 ? "success" : "neutral"}
                dot
              />
              <StatusPill
                label={`${users.data.total.toLocaleString("en-IN")} accounts`}
                tone="neutral"
              />
            </>
          )}
          <button
            type="button"
            onClick={() => void users.refetch()}
            disabled={users.isFetching}
            className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${users.isFetching ? "animate-spin" : ""}`} />
            {!mobile && <span>Refresh</span>}
          </button>
          {!mobile && (
            <button
              type="button"
              onClick={() => exportUsers.mutate()}
              disabled={!users.data?.total || exportUsers.isPending}
              className="adm-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-40"
            >
              <Download className="size-3.5" />
              <span>{exportUsers.isPending ? "Exporting…" : "Export CSV"}</span>
            </button>
          )}
        </div>
      }
    >
      {/* Search, Sort & Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              style={{ color: "var(--adm-text-muted)" }}
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email, district, or state…"
              className="adm-input h-10 w-full rounded-xl pr-3 pl-9 text-xs"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sort users"
              value={sort}
              onChange={(event) => {
                const next = event.target.value as SortKey;
                setSort(next);
                setAscending(next === "name" || next === "email");
                setPage(1);
              }}
              className="adm-input h-10 rounded-xl px-3 text-xs font-medium"
            >
              <option value="active_now">Sort: Active Now</option>
              <option value="last_active">Sort: Recently Active</option>
              <option value="created_at">Sort: Newest</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="email">Sort: Email (A–Z)</option>
            </select>

            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value as "all" | "admin" | "user");
                setPage(1);
              }}
              className="adm-input h-10 rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">All roles</option>
              <option value="admin">Admin</option>
              <option value="user">User</option>
            </select>

            {mobile && (
              <button
                type="button"
                onClick={() => exportUsers.mutate()}
                disabled={!users.data?.total || exportUsers.isPending}
                className="adm-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                aria-label="Export matching users CSV"
              >
                <Download className="size-3.5" />
                <span>CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Activity Filter Bar */}
        <div className="adm-no-scrollbar overflow-x-auto pb-0.5">
          <SegmentedControl<ActivityFilter>
            value={activityFilter}
            onChange={(next) => {
              setActivityFilter(next);
              setPage(1);
            }}
            options={[
              { value: "all", label: "All Users" },
              { value: "active_now", label: "Active Now", count: activeNowCount },
              { value: "active_24h", label: "Active 24h" },
              { value: "has_chats", label: "With Chats" },
            ]}
          />
        </div>
      </div>

      {/* Results */}
      <div className="mt-4">
        {users.isLoading ? (
          <SkeletonBlock rows={6} />
        ) : users.isError ? (
          <div
            role="alert"
            className="rounded-xl p-3.5 text-xs font-medium"
            style={{
              background: "var(--adm-danger-soft)",
              border: "1px solid var(--adm-danger-border)",
              color: "var(--adm-danger)",
            }}
          >
            Failed to load users: {users.error.message}
          </div>
        ) : !users.data || users.data.users.length === 0 ? (
          <EmptyState
            icon={<User className="size-6" />}
            title={
              settledSearch || activityFilter !== "all"
                ? "No matching users"
                : "No registered users found"
            }
            description={
              activityFilter === "active_now"
                ? "No users have recorded activity in the last 15 minutes."
                : "Try adjusting the search query, role, or activity filter."
            }
          />
        ) : mobile ? (
          /* Mobile-native stacked insight cards */
          <ul className="space-y-2.5">
            {users.data.users.map((user) => {
              const location = [user.district, user.state].filter(Boolean).join(", ");
              const topics = user.top_chat_topics ?? [];
              return (
                <li key={user.user_id}>
                  <button
                    type="button"
                    onClick={() => setSelectedUser(user)}
                    className="w-full rounded-2xl p-3.5 text-left transition-colors active:scale-[0.99]"
                    style={{
                      background: "var(--adm-surface-subtle)",
                      border: "1px solid var(--adm-border)",
                    }}
                  >
                    <div className="flex items-start gap-3">
                      <div className="relative shrink-0">
                        <span
                          className="grid size-10 place-items-center rounded-xl text-xs font-bold"
                          style={{
                            background:
                              user.role === "admin"
                                ? "var(--adm-accent-soft)"
                                : "var(--adm-surface-strong)",
                            color:
                              user.role === "admin"
                                ? "var(--adm-accent)"
                                : "var(--adm-text-secondary)",
                            border: "1px solid var(--adm-border)",
                          }}
                        >
                          {(user.full_name || user.email || "U").slice(0, 2).toUpperCase()}
                        </span>
                        {user.is_active_now && (
                          <span
                            title="Active now"
                            className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2"
                            style={{
                              background: "var(--adm-accent)",
                              borderColor: "var(--adm-surface-strong)",
                            }}
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p
                            className="truncate text-sm font-semibold"
                            style={{ color: "var(--adm-text)" }}
                          >
                            {user.full_name || "Unnamed account"}
                          </p>
                          {user.is_active_now && (
                            <StatusPill label="Active now" tone="success" dot />
                          )}
                          {user.role === "admin" && <StatusPill label="Admin" tone="info" />}
                        </div>

                        <p
                          className="truncate text-xs"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {user.email ?? "Email unavailable"}
                        </p>

                        <div
                          className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="size-3" />
                            {formatRelativeTime(user.last_active_at ?? user.last_sign_in_at)}
                          </span>
                          {location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3" />
                              {location}
                            </span>
                          )}
                          {user.language && (
                            <span className="inline-flex items-center gap-1">
                              <Globe className="size-3" />
                              {user.language.toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>

                      <ChevronRight
                        className="mt-1 size-4 shrink-0"
                        style={{ color: "var(--adm-text-muted)" }}
                      />
                    </div>

                    {/* Compact Mobile Activity & Chat Topic Row */}
                    <div
                      className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2.5 text-[11px]"
                      style={{ borderTop: "1px solid var(--adm-border)" }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {user.top_feature ? (
                          <StatusPill label={`Top: ${user.top_feature}`} tone="info" />
                        ) : (
                          <span style={{ color: "var(--adm-text-muted)" }}>
                            No usage recorded yet
                          </span>
                        )}
                        {topics[0] && (
                          <StatusPill label={topics[0].topic} tone="neutral" />
                        )}
                      </div>
                      <span
                        className="font-mono text-[10px] tabular-nums"
                        style={{ color: "var(--adm-text-muted)" }}
                      >
                        {user.conversation_count} chats · {user.diagnosis_count} scans
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          /* Desktop dense scannable table */
          <div
            className="overflow-x-auto rounded-xl"
            style={{ border: "1px solid var(--adm-border)" }}
          >
            <table className="w-full text-left text-xs">
              <thead
                style={{
                  background: "var(--adm-surface-subtle)",
                  borderBottom: "1px solid var(--adm-border)",
                  color: "var(--adm-text-muted)",
                }}
              >
                <tr>
                  <th className="px-4 py-3 font-semibold">
                    <SortButton
                      label="User & Profile"
                      sortKey="name"
                      current={sort}
                      ascending={ascending}
                      onSort={sortBy}
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <SortButton
                      label="Presence & Timing"
                      sortKey="last_active"
                      current={sort}
                      ascending={ascending}
                      onSort={sortBy}
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold">Top Feature & Topics</th>
                  <th className="px-4 py-3 font-semibold">Location & Lang</th>
                  <th className="px-4 py-3 font-semibold">
                    <SortButton
                      label="Registered"
                      sortKey="created_at"
                      current={sort}
                      ascending={ascending}
                      onSort={sortBy}
                    />
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Usage</th>
                </tr>
              </thead>
              <tbody>
                {users.data.users.map((user) => {
                  const location = [user.district, user.state].filter(Boolean).join(", ");
                  const topics = user.top_chat_topics ?? [];
                  const lastUsed = user.last_active_at ?? user.last_sign_in_at;

                  return (
                    <tr
                      key={user.user_id}
                      tabIndex={0}
                      onClick={() => setSelectedUser(user)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedUser(user);
                        }
                      }}
                      className="cursor-pointer transition-colors"
                      style={{ borderBottom: "1px solid var(--adm-border)" }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "var(--adm-surface-hover)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "transparent";
                      }}
                    >
                      {/* User & Profile */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-semibold"
                            style={{ color: "var(--adm-text)" }}
                          >
                            {user.full_name || "Name not set"}
                          </span>
                          <StatusPill
                            label={user.role}
                            tone={user.role === "admin" ? "info" : "neutral"}
                          />
                        </div>
                        <p
                          className="mt-0.5 text-[11px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {user.email ?? "Email unavailable"}
                        </p>
                      </td>

                      {/* Presence & Timing */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          {user.is_active_now ? (
                            <StatusPill label="Active now" tone="success" dot />
                          ) : (
                            <span
                              className="font-mono text-[11px] font-medium tabular-nums"
                              style={{ color: "var(--adm-text)" }}
                              title={lastUsed ? formatAdminDateTime(lastUsed) : undefined}
                            >
                              {formatRelativeTime(lastUsed)}
                            </span>
                          )}
                        </div>
                        <p
                          className="mt-1 font-mono text-[10px] whitespace-nowrap tabular-nums"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          Sign-in:{" "}
                          {user.last_sign_in_at
                            ? formatAdminDateTime(user.last_sign_in_at)
                            : "None"}
                        </p>
                      </td>

                      {/* Top Feature & Chat Topics */}
                      <td className="px-4 py-3">
                        {user.top_feature || topics.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {user.top_feature && (
                              <StatusPill label={user.top_feature} tone="info" />
                            )}
                            {topics.slice(0, 2).map((t) => (
                              <StatusPill
                                key={t.topic}
                                label={`${t.topic} (${t.count})`}
                                tone="neutral"
                              />
                            ))}
                          </div>
                        ) : (
                          <span
                            className="text-[11px]"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            No usage recorded yet
                          </span>
                        )}
                      </td>

                      {/* Location & Language */}
                      <td className="px-4 py-3">
                        <p style={{ color: "var(--adm-text-secondary)" }}>
                          {location || "—"}
                        </p>
                        <p
                          className="mt-0.5 text-[10px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {formatLanguageLabel(user.language)}
                        </p>
                      </td>

                      {/* Registered */}
                      <td
                        className="px-4 py-3 font-mono text-[11px] whitespace-nowrap tabular-nums"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        {formatAdminDateTime(user.created_at)}
                      </td>

                      {/* Usage Counts */}
                      <td className="px-4 py-3 text-right font-mono text-[11px] whitespace-nowrap tabular-nums">
                        <span style={{ color: "var(--adm-text)" }}>
                          {user.conversation_count} chats · {user.message_count ?? 0} q
                        </span>
                        <span className="block" style={{ color: "var(--adm-text-muted)" }}>
                          {user.diagnosis_count} scans · {user.link_activity_count ?? 0} link
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {users.data && users.data.users.length > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <p
              className="font-mono text-xs tabular-nums"
              style={{ color: "var(--adm-text-muted)" }}
            >
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1 || users.isFetching}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="adm-btn rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || users.isFetching}
                onClick={() => setPage((value) => value + 1)}
                className="adm-btn rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inspector: BottomSheet on mobile, SlideDrawer on desktop */}
      {selectedUser && (
        <UserDetailInspector
          user={selectedUser}
          mobile={mobile}
          onClose={() => setSelectedUser(null)}
        />
      )}
    </AdminCard>
  );
}

function SortButton({
  label,
  sortKey,
  current,
  ascending,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  current: SortKey;
  ascending: boolean;
  onSort: (sort: SortKey) => void;
}) {
  const active = sortKey === current;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className="inline-flex items-center gap-1 font-semibold transition-colors"
      style={{ color: active ? "var(--adm-text)" : "var(--adm-text-muted)" }}
    >
      {label}
      {active && (ascending ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
    </button>
  );
}

function UserDetailInspector({
  user,
  mobile,
  onClose,
}: {
  user: AdminUser;
  mobile: boolean;
  onClose: () => void;
}) {
  const loadDetail = useServerFn(getAdminUserDetail);
  const detail = useQuery({
    queryKey: ["admin", "user", user.user_id],
    queryFn: () => loadDetail({ data: { userId: user.user_id } }),
    retry: false,
  });

  const body = detail.isLoading ? (
    <SkeletonBlock rows={7} />
  ) : detail.isError ? (
    <p
      role="alert"
      className="rounded-xl p-3 text-xs font-medium"
      style={{
        background: "var(--adm-danger-soft)",
        color: "var(--adm-danger)",
      }}
    >
      Failed to load user details: {detail.error.message}
    </p>
  ) : detail.data ? (
    (() => {
      const data = detail.data;
      const totalFeatureCount = data.featureUsage.reduce((sum, item) => sum + item.count, 0);
      const maxFeatureCount = Math.max(...data.featureUsage.map((item) => item.count), 1);

      return (
        <div className="space-y-4">
          {/* 1. Presence & Timing Summary */}
          <DetailGroup
            title="Presence & Timing"
            badge={
              data.presence.isActiveNow ? (
                <StatusPill label="Active now" tone="success" dot />
              ) : (
                <StatusPill
                  label={formatRelativeTime(data.presence.lastActiveAt)}
                  tone="neutral"
                />
              )
            }
          >
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <MiniMetric
                label="Last Active"
                value={
                  data.presence.lastActiveAt
                    ? formatRelativeTime(data.presence.lastActiveAt)
                    : "None"
                }
                sub={data.presence.lastActiveSource ?? "No recorded activity"}
              />
              <MiniMetric
                label="Last Sign-In"
                value={
                  data.presence.lastSignInAt
                    ? formatRelativeTime(data.presence.lastSignInAt)
                    : "Never"
                }
                sub={
                  data.presence.lastSignInAt
                    ? formatAdminDateTime(data.presence.lastSignInAt)
                    : "No sign-in timestamp"
                }
              />
              <MiniMetric
                label="Registered"
                value={formatRelativeTime(data.presence.registeredAt)}
                sub={formatAdminDateTime(data.presence.registeredAt)}
                className="col-span-2 sm:col-span-1"
              />
            </div>
          </DetailGroup>

          {/* 2. Feature Usage Breakdown */}
          <DetailGroup
            title="Feature Usage Breakdown"
            badge={
              totalFeatureCount > 0 ? (
                <StatusPill label={`${totalFeatureCount} records`} tone="info" />
              ) : undefined
            }
          >
            {totalFeatureCount === 0 ? (
              <EmptyState
                icon={<Activity className="size-5" />}
                title="No usage recorded yet"
                description="Tracked account interactions across Markets, Weather, Diagnose, Mitra AI Chat, Schemes, and Mitra Link will appear here."
              />
            ) : (
              <ul className="space-y-3">
                {data.featureUsage.map((item) => {
                  const pct =
                    item.count > 0 ? Math.max(6, (item.count / maxFeatureCount) * 100) : 0;
                  return (
                    <li key={item.key}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className="inline-flex items-center gap-2 font-semibold"
                          style={{ color: "var(--adm-text)" }}
                        >
                          <span style={{ color: "var(--adm-accent)" }}>
                            <FeatureIcon featureKey={item.key} />
                          </span>
                          {item.label}
                        </span>
                        <span
                          className="font-mono text-[11px] font-semibold tabular-nums"
                          style={{
                            color:
                              item.count > 0 ? "var(--adm-text)" : "var(--adm-text-muted)",
                          }}
                        >
                          {item.count.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
                        style={{ background: "var(--adm-surface-hover)" }}
                      >
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            background: "var(--adm-accent)",
                          }}
                        />
                      </div>
                      <div
                        className="mt-1 flex items-center justify-between gap-2 text-[10px]"
                        style={{ color: "var(--adm-text-muted)" }}
                      >
                        <span className="truncate">{item.detail}</span>
                        {item.lastUsedAt && (
                          <span className="shrink-0 font-mono tabular-nums">
                            {formatRelativeTime(item.lastUsedAt)}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-[10px]" style={{ color: "var(--adm-text-muted)" }}>
              Based on user-linked records. Anonymous page-view analytics are not tied to accounts.
            </p>
          </DetailGroup>

          {/* 3. Chat Insights (Mitra AI) */}
          <DetailGroup
            title="Chat Insights · Mitra AI"
            badge={
              <StatusPill
                label={`${data.chatInsights.totalConversations} chats · ${data.chatInsights.totalUserMessages} questions`}
                tone={data.chatInsights.totalUserMessages > 0 ? "success" : "neutral"}
              />
            }
          >
            {data.chatInsights.totalUserMessages === 0 &&
            data.chatInsights.totalConversations === 0 ? (
              <EmptyState
                icon={<MessageSquare className="size-5" />}
                title="No chat activity recorded yet"
                description="Topics and frequent questions appear once this user chats with Mitra."
              />
            ) : (
              <div className="space-y-4">
                {/* Top Topics */}
                {data.chatInsights.topTopics.length > 0 && (
                  <div>
                    <p
                      className="mb-2 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      Top Topics
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.chatInsights.topTopics.map((topic) => (
                        <StatusPill
                          key={topic.topic}
                          label={`${topic.topic} · ${topic.count}`}
                          tone="info"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Frequent / Recent Questions */}
                {data.chatInsights.frequentQuestions.length > 0 && (
                  <div>
                    <p
                      className="mb-2 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      Top & Frequent Questions
                    </p>
                    <ul className="space-y-2">
                      {data.chatInsights.frequentQuestions.map((item, idx) => (
                        <li
                          key={`${item.lastAskedAt}-${idx}`}
                          className="rounded-xl p-3 text-xs"
                          style={{
                            background: "var(--adm-surface-strong)",
                            border: "1px solid var(--adm-border)",
                          }}
                        >
                          <p
                            className="break-words font-medium leading-relaxed"
                            style={{ color: "var(--adm-text)" }}
                          >
                            {item.question}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <StatusPill label={item.topic} tone="neutral" />
                              {item.count > 1 && (
                                <StatusPill label={`Asked ${item.count}×`} tone="success" />
                              )}
                            </div>
                            <span
                              className="font-mono text-[10px] tabular-nums"
                              style={{ color: "var(--adm-text-muted)" }}
                            >
                              {formatAdminDateTime(item.lastAskedAt)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Recent Conversations */}
                {data.chatInsights.recentConversations.length > 0 && (
                  <div>
                    <p
                      className="mb-2 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      Recent Sessions
                    </p>
                    <ul className="space-y-1.5 text-xs">
                      {data.chatInsights.recentConversations.slice(0, 5).map((conv) => (
                        <li
                          key={conv.id}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5"
                          style={{ background: "var(--adm-surface-strong)" }}
                        >
                          <span
                            className="truncate font-medium"
                            style={{ color: "var(--adm-text-secondary)" }}
                          >
                            {conv.title || `Session ${conv.id.slice(0, 8)}`}
                          </span>
                          <span
                            className="shrink-0 font-mono text-[10px] tabular-nums"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            {conv.lang.toUpperCase()} · {formatRelativeTime(conv.updatedAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </DetailGroup>

          {/* 4. Complete Profile Summary */}
          <DetailGroup title="Complete Profile Summary">
            <dl>
              <KeyValueRow label="Name" value={data.profile.fullName || "Not set"} />
              <KeyValueRow label="Email" value={data.profile.email ?? "Unavailable"} />
              <KeyValueRow
                label="Location"
                value={
                  [data.profile.village, data.profile.district, data.profile.state]
                    .filter(Boolean)
                    .join(", ") || "Not provided"
                }
              />
              <KeyValueRow
                label="Preferred Language"
                value={formatLanguageLabel(data.profile.language)}
              />
              <KeyValueRow label="Role" value={data.profile.role} />
              <KeyValueRow
                label="Saved Crops"
                value={
                  data.profile.savedCrops.length > 0
                    ? data.profile.savedCrops.join(", ")
                    : "None saved"
                }
              />
              <KeyValueRow label="User ID" value={data.profile.userId} mono />
            </dl>
          </DetailGroup>

          {/* 5. Recent Crop Diagnoses */}
          <DetailGroup
            title={`Crop Diagnoses · ${user.diagnosis_count} total`}
          >
            {data.diagnoses.length ? (
              <ul className="space-y-2 text-xs">
                {data.diagnoses.map((diagnosis) => (
                  <li
                    key={diagnosis.id}
                    className="rounded-xl p-3"
                    style={{
                      background: "var(--adm-surface-strong)",
                      border: "1px solid var(--adm-border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold" style={{ color: "var(--adm-text)" }}>
                        {diagnosis.crop || "Crop not recorded"} ·{" "}
                        {diagnosis.condition ?? "Result unavailable"}
                      </p>
                      <StatusPill
                        label={diagnosis.usable ? "Usable" : "Unusable"}
                        tone={diagnosis.usable ? "success" : "warning"}
                      />
                    </div>
                    <p className="mt-1 text-[11px]" style={{ color: "var(--adm-text-muted)" }}>
                      {diagnosis.provider ?? "Provider not recorded"} ·{" "}
                      {formatAdminDateTime(diagnosis.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs" style={{ color: "var(--adm-text-muted)" }}>
                No diagnoses recorded.
              </p>
            )}
          </DetailGroup>

          {/* 6. User-Linked Errors */}
          {data.errors.length > 0 && (
            <DetailGroup title={`Linked Errors · ${data.errors.length}`}>
              <ul className="space-y-2 text-xs">
                {data.errors.map((err) => (
                  <li
                    key={err.id}
                    className="rounded-xl p-3"
                    style={{
                      background: "var(--adm-surface-strong)",
                      border: "1px solid var(--adm-border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold" style={{ color: "var(--adm-text)" }}>
                        {err.service} · {err.errorType}
                      </span>
                      <StatusPill
                        label={err.resolvedAt ? "Resolved" : err.severity}
                        tone={
                          err.resolvedAt
                            ? "success"
                            : err.severity === "critical" || err.severity === "error"
                              ? "danger"
                              : "warning"
                        }
                      />
                    </div>
                    <p className="mt-1 break-words" style={{ color: "var(--adm-text-secondary)" }}>
                      {err.message}
                    </p>
                    <p
                      className="mt-1 font-mono text-[10px]"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {formatAdminDateTime(err.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </DetailGroup>
          )}
        </div>
      );
    })()
  ) : null;

  const title = user.full_name || user.email || "User Details";
  const subtitle = user.email ?? user.user_id;

  if (mobile) {
    return (
      <BottomSheet open title={title} subtitle={subtitle} onClose={onClose}>
        {body}
      </BottomSheet>
    );
  }

  return (
    <SlideDrawer open title={title} subtitle={subtitle} onClose={onClose}>
      {body}
    </SlideDrawer>
  );
}

function MiniMetric({
  label,
  value,
  sub,
  className = "",
}: {
  label: string;
  value: string;
  sub: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl p-2.5 ${className}`}
      style={{
        background: "var(--adm-surface-strong)",
        border: "1px solid var(--adm-border)",
      }}
    >
      <p className="text-[10px] font-semibold" style={{ color: "var(--adm-text-muted)" }}>
        {label}
      </p>
      <p
        className="mt-1 truncate font-mono text-xs font-bold tabular-nums"
        style={{ color: "var(--adm-text)" }}
      >
        {value}
      </p>
      <p
        className="mt-0.5 truncate text-[10px]"
        style={{ color: "var(--adm-text-muted)" }}
        title={sub}
      >
        {sub}
      </p>
    </div>
  );
}

function DetailGroup({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className="rounded-2xl p-4"
      style={{
        background: "var(--adm-surface-subtle)",
        border: "1px solid var(--adm-border)",
      }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3
          className="text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--adm-text-muted)" }}
        >
          {title}
        </h3>
        {badge}
      </div>
      {children}
    </section>
  );
}
