import {
  BookOpen,
  ExternalLink,
  Handshake,
  MessageSquare,
  ScanLine,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";

import {
  AdminCard,
  BarList,
  EmptyState,
  KeyValueRow,
  SegmentedControl,
  SkeletonBlock,
  StatTile,
  StatusPill,
} from "@/components/admin/admin-primitives";
import { formatAdminDateTime } from "@/components/admin/admin-types";
import type { AdminOperations, AdminScheme } from "@/lib/admin.functions";

export function AdminDiagnosticsSchemesView({
  operations,
  operationsLoading,
  operationsError,
  schemesData,
  schemesLoading,
}: {
  operations: AdminOperations | undefined;
  operationsLoading: boolean;
  operationsError: string | null;
  schemesData: { source: string; schemes: AdminScheme[] } | undefined;
  schemesLoading: boolean;
}) {
  const [schemeQuery, setSchemeQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | "Central" | "State">("all");

  const filteredSchemes = useMemo(() => {
    const items = schemesData?.schemes ?? [];
    const q = schemeQuery.trim().toLowerCase();
    return items.filter((scheme) => {
      if (levelFilter !== "all" && scheme.level !== levelFilter) return false;
      if (!q) return true;
      return (
        scheme.name.toLowerCase().includes(q) ||
        scheme.category.toLowerCase().includes(q) ||
        scheme.description.toLowerCase().includes(q) ||
        scheme.benefit.toLowerCase().includes(q)
      );
    });
  }, [schemesData, schemeQuery, levelFilter]);

  return (
    <div className="adm-view-enter space-y-5">
      {operationsError && (
        <div
          role="alert"
          className="rounded-2xl p-4 text-xs font-medium"
          style={{
            background: "var(--adm-danger-soft)",
            border: "1px solid var(--adm-danger-border)",
            color: "var(--adm-danger)",
          }}
        >
          Could not load operational records: {operationsError}
        </div>
      )}

      {/* Operational KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <StatTile
          label="Crop Diagnoses"
          value={operations ? operations.diagnose.total : operationsLoading ? "…" : "—"}
          sublabel="Total scans stored"
          icon={<ScanLine className="size-4" />}
          tone="success"
        />
        <StatTile
          label="Advisory Sessions"
          value={operations ? operations.mitraAi.conversations : operationsLoading ? "…" : "—"}
          sublabel={
            operations
              ? `${operations.mitraAi.uniqueUsers.toLocaleString("en-IN")} unique farmers`
              : "Mitra conversations"
          }
          icon={<MessageSquare className="size-4" />}
          tone="info"
        />
        <StatTile
          label="Messages Processed"
          value={operations ? operations.mitraAi.messages : operationsLoading ? "…" : "—"}
          sublabel={
            operations
              ? `${operations.mitraAi.errors} recorded errors`
              : "User & assistant turns"
          }
          icon={<MessageSquare className="size-4" />}
          tone={operations && operations.mitraAi.errors > 0 ? "warning" : "neutral"}
        />
        <StatTile
          label="Mitra Link Matches"
          value={operations ? operations.mitraLink.matches : operationsLoading ? "…" : "—"}
          sublabel={
            operations
              ? `${operations.mitraLink.listings} listings · ${operations.mitraLink.requests} requests`
              : "Marketplace links"
          }
          icon={<Handshake className="size-4" />}
          tone="neutral"
        />
      </div>

      {/* Diagnostics + Advisory & Mitra Link */}
      <div className="grid gap-5 lg:grid-cols-12">
        <AdminCard
          className="lg:col-span-6"
          title="Recent Crop Diagnoses"
          subtitle="Latest 15 diagnosis outcomes recorded in crop_diagnoses"
          icon={<ScanLine className="size-4" />}
          action={
            operations ? (
              <StatusPill
                label={`${operations.diagnose.total.toLocaleString("en-IN")} total`}
                tone="neutral"
              />
            ) : undefined
          }
        >
          {operationsLoading ? (
            <SkeletonBlock rows={5} />
          ) : !operations?.diagnose.recent.length ? (
            <EmptyState
              icon={<ScanLine className="size-5" />}
              title="No diagnosis records yet"
              description="Crop image analyses will appear here once farmers run scans."
            />
          ) : (
            <ul className="space-y-2">
              {operations.diagnose.recent.slice(0, 10).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="min-w-0">
                    <p
                      className="truncate font-mono text-[11px] font-medium"
                      style={{ color: "var(--adm-text)" }}
                    >
                      {item.id}
                    </p>
                    <p
                      className="mt-0.5 font-mono text-[10px] tabular-nums"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {formatAdminDateTime(item.createdAt)}
                    </p>
                  </div>
                  <StatusPill
                    label={item.status ?? "unknown"}
                    tone={
                      item.status === "usable"
                        ? "success"
                        : item.status === "unusable"
                          ? "warning"
                          : "neutral"
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <div className="space-y-5 lg:col-span-6">
          <AdminCard
            title="Advisory Question Categories"
            subtitle="Aggregate topic breakdown from farmer questions (no message text stored in admin)"
            icon={<MessageSquare className="size-4" />}
            action={
              operations?.mitraAi.averageMessagesPerConversation != null ? (
                <StatusPill
                  label={`${operations.mitraAi.averageMessagesPerConversation} msg/session`}
                  tone="neutral"
                />
              ) : undefined
            }
          >
            {operationsLoading ? (
              <SkeletonBlock rows={4} />
            ) : (
              <BarList
                rows={operations?.mitraAi.categories ?? []}
                emptyTitle="No farmer questions categorized yet"
              />
            )}
          </AdminCard>

          <AdminCard
            title="Mitra Link Network"
            subtitle="Direct farmer-to-buyer listing, request, and match counts"
            icon={<Handshake className="size-4" />}
          >
            {operationsLoading ? (
              <SkeletonBlock rows={3} />
            ) : !operations ? (
              <EmptyState title="Mitra Link metrics unavailable" />
            ) : (
              <dl>
                <KeyValueRow
                  label="Active listings"
                  value={operations.mitraLink.listings.toLocaleString("en-IN")}
                  mono
                />
                <KeyValueRow
                  label="Buyer requests"
                  value={operations.mitraLink.requests.toLocaleString("en-IN")}
                  mono
                />
                <KeyValueRow
                  label="Completed matches"
                  value={operations.mitraLink.matches.toLocaleString("en-IN")}
                  mono
                />
              </dl>
            )}
          </AdminCard>
        </div>
      </div>

      {/* Government Schemes Catalogue */}
      <AdminCard
        title="Government Schemes Catalogue"
        subtitle={
          schemesData?.source ??
          "Verified Central and State farmer welfare schemes served in the app"
        }
        icon={<BookOpen className="size-4" />}
        action={
          schemesData ? (
            <StatusPill label={`${filteredSchemes.length} schemes`} tone="info" />
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              style={{ color: "var(--adm-text-muted)" }}
            />
            <input
              type="search"
              value={schemeQuery}
              onChange={(e) => setSchemeQuery(e.target.value)}
              placeholder="Search scheme name, benefit, or category…"
              className="adm-input h-9 w-full rounded-xl pr-3 pl-9 text-xs"
            />
          </label>

          <SegmentedControl
            value={levelFilter}
            onChange={setLevelFilter}
            options={[
              { value: "all", label: "All" },
              { value: "Central", label: "Central" },
              { value: "State", label: "State" },
            ]}
          />
        </div>

        <div className="mt-4">
          {schemesLoading ? (
            <SkeletonBlock rows={4} />
          ) : !filteredSchemes.length ? (
            <EmptyState
              icon={<BookOpen className="size-5" />}
              title="No matching government schemes"
              description="Adjust your search keyword or Central/State filter."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredSchemes.map((scheme) => (
                <article
                  key={scheme.id}
                  className="flex flex-col justify-between rounded-2xl p-4"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill
                        label={scheme.level}
                        tone={scheme.level === "Central" ? "info" : "success"}
                      />
                      <StatusPill label={scheme.category} tone="neutral" />
                    </div>
                    <h3
                      className="mt-2.5 text-sm font-semibold"
                      style={{ color: "var(--adm-text)" }}
                    >
                      {scheme.name}
                    </h3>
                    <p
                      className="mt-1 line-clamp-2 text-xs leading-relaxed"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {scheme.description}
                    </p>
                    <p
                      className="mt-2 text-xs font-medium"
                      style={{ color: "var(--adm-accent)" }}
                    >
                      Benefit: {scheme.benefit}
                    </p>
                  </div>

                  <div
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2.5 text-[11px]"
                    style={{
                      borderTop: "1px solid var(--adm-border)",
                      color: "var(--adm-text-muted)",
                    }}
                  >
                    <span className="truncate">
                      {scheme.source ?? "Official portal"}
                      {scheme.lastUpdated ? ` · Verified ${scheme.lastUpdated}` : ""}
                    </span>
                    {scheme.applicationUrl && (
                      <a
                        href={scheme.applicationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"
                        style={{ color: "var(--adm-accent)" }}
                      >
                        <span>Portal</span>
                        <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </AdminCard>
    </div>
  );
}
