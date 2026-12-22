import { CalendarClock, CloudSun, LineChart, Sun } from "lucide-react";

import { AdminBroadcastComposer } from "@/components/admin-broadcast-composer";
import { AdminFcmTest } from "@/components/admin-fcm-test";
import { AdminNotices } from "@/components/admin-notices";
import { AdminCard, KeyValueRow, StatusPill } from "@/components/admin/admin-primitives";

const SCHEDULED_JOBS = [
  {
    id: "daily_summary",
    title: "Morning Market Summary",
    window: "06:00 – 12:00 IST",
    description:
      "Evaluates active farmer devices & preferences and delivers daily verified mandi rates.",
    icon: Sun,
  },
  {
    id: "market_monitor",
    title: "Market Movement Monitor",
    window: "Triggered with daily cron",
    description: "Detects verified AGMARKNET modal price movements for tracked crops and markets.",
    icon: LineChart,
  },
  {
    id: "weather_monitor",
    title: "Weather Advisory Monitor",
    window: "Triggered with daily cron",
    description:
      "Checks Open-Meteo rainfall, heat, and wind thresholds for registered farmer locations.",
    icon: CloudSun,
  },
] as const;

export function AdminPushAlertsView() {
  return (
    <div className="adm-view-enter grid gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left: Direct Push Broadcast + System Notices CRUD */}
      <div className="space-y-5 lg:col-span-7">
        <AdminBroadcastComposer />
        <AdminNotices />
      </div>

      {/* Right: FCM Test + Push Schedule Reference */}
      <div className="space-y-5 lg:col-span-5">
        <AdminFcmTest />

        <AdminCard
          title="Automated Push Schedule"
          subtitle="Production cron configuration for notification intelligence (read-only)"
          icon={<CalendarClock className="size-4" />}
          action={<StatusPill label="07:00 IST daily" tone="info" />}
        >
          <dl className="mb-4">
            <KeyValueRow label="Endpoint" value="/api/notifications/run?job=all" mono />
            <KeyValueRow label="Cron expression" value="30 1 * * * (UTC)" mono />
            <KeyValueRow label="IST execution" value="07:00 AM IST" mono />
            <KeyValueRow label="Auth guard" value="CRON_SECRET header" />
          </dl>

          <ul className="space-y-2.5">
            {SCHEDULED_JOBS.map((job) => {
              const Icon = job.icon;
              return (
                <li
                  key={job.id}
                  className="rounded-xl p-3"
                  style={{
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="size-3.5" style={{ color: "var(--adm-accent)" }} />
                      <span className="text-xs font-semibold" style={{ color: "var(--adm-text)" }}>
                        {job.title}
                      </span>
                    </div>
                    <span
                      className="font-mono text-[10px]"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {job.window}
                    </span>
                  </div>
                  <p
                    className="mt-1 text-[11px] leading-relaxed"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    {job.description}
                  </p>
                </li>
              );
            })}
          </ul>
        </AdminCard>
      </div>
    </div>
  );
}
