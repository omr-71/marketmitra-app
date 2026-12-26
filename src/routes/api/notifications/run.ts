import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runNotificationIntelligence } from "@/lib/notification-intelligence.server";
import { verifyCronRequest } from "@/lib/notification-cron-policy";

const JOB_TYPES = ["daily_summary", "market_monitor", "weather_monitor"] as const;
const SUPPORTED_JOBS = [...JOB_TYPES, "intraday_price_alerts"] as const;
type JobType = (typeof SUPPORTED_JOBS)[number];

async function recordJobStart(jobType: JobType) {
  const { data, error } = await supabaseAdmin
    .from("notification_intelligence_runs")
    .insert({ job_type: jobType, started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error || !data) return { error: "Run start could not be recorded" };
  return { run: data };
}

async function executeJob(
  jobType: JobType,
  options?: { testUserId?: string; forceWindow?: boolean },
) {
  let runId: string | undefined;
  try {
    const start = await recordJobStart(jobType);
    if ("error" in start) {
      console.error(`[notifications/run] job=${jobType} stage=record_start error=${start.error}`);
      return { jobType, status: "failed", error: start.error };
    }
    runId = start.run.id;

    const result = await runNotificationIntelligence(jobType, options);
    const { error: finishError } = await supabaseAdmin
      .from("notification_intelligence_runs")
      .update({
        completed_at: new Date().toISOString(),
        users_evaluated: result.usersEvaluated,
        alerts_generated: result.generated,
        notifications_accepted: result.accepted,
        failed_deliveries: result.failedDeliveries,
        provider_freshness: {
          observation_dates: result.freshness.filter(Boolean),
          failures: result.providerFailures ?? {},
        },
        details: {
          matched_users: result.matchedUsers,
          users_from_preferences: result.usersFromPreferences,
          users_from_active_devices_without_prefs: result.usersFromActiveDevicesWithoutPrefs,
          users_missing_profile: result.usersMissingProfile ?? 0,
          eligible_users: result.eligibleUsers,
          eligible_devices: result.eligibleDevices,
          attempted_sends: result.attemptedSends,
          users_skipped_quiet_hours: result.skippedQuietHours ?? 0,
          skipped_outside_window: result.skippedOutsideWindow ?? false,
          ist_time: result.istTime ?? null,
          skip_reasons: result.skipReasons,
          failure_reasons: result.failureReasons,
          provider_failures: result.providerFailures ?? {},
          processing_failures: result.processingFailures ?? {},
        },
      })
      .eq("id", runId);
    console.info(
      `[notifications/run] job=${jobType} matched=${result.matchedUsers} evaluated=${result.usersEvaluated} eligibleUsers=${result.eligibleUsers} eligibleDevices=${result.eligibleDevices} generated=${result.generated} attempted=${result.attemptedSends} accepted=${result.accepted} failed=${result.failedDeliveries} skips=${JSON.stringify(result.skipReasons)} failures=${JSON.stringify(result.failureReasons)}`,
    );
    if (finishError) {
      return { jobType, status: "failed", error: "Run completion could not be recorded" };
    }
    return { status: "completed", ...result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown job error";
    console.error(
      `[notifications/run] job=${jobType} stage=execute error=${message.slice(0, 160)}`,
    );
    let finishError = false;
    if (runId) {
      try {
        const finish = await supabaseAdmin
          .from("notification_intelligence_runs")
          .update({
            completed_at: new Date().toISOString(),
            failed_deliveries: 1,
            error: message.slice(0, 500),
          })
          .eq("id", runId);
        finishError = Boolean(finish.error);
      } catch {
        finishError = true;
      }
    }
    return {
      jobType,
      status: "failed",
      error:
        finishError || !runId
          ? "Notification intelligence job failed and run failure could not be recorded"
          : "Notification intelligence job failed",
    };
  }
}

async function handleCron(request: Request) {
  const auth = verifyCronRequest({
    authorization: request.headers.get("authorization"),
    xCronSecret: request.headers.get("x-cron-secret"),
    cronSecret: process.env["CRON_SECRET"],
  });
  if (!auth.authorized) {
    const d = auth.diagnostics;
    console.warn(
      `[notifications/run] unauthorized reason=${auth.reason} hasCronSecret=${d.hasCronSecret} envLen=${d.envLength} envRawLen=${d.envRawLength} envWs=${d.envHadWhitespace} envQuotes=${d.envHadQuotes} envBearer=${d.envHadBearerPrefix} hasAuthHeader=${d.hasAuthHeader} hasXCronHeader=${d.hasXCronSecretHeader} authScheme=${d.authScheme} tokenLen=${d.tokenLength} tokenRawLen=${d.tokenRawLength} tokenQuotes=${d.tokenHadQuotes}`,
    );
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const jobType = url.searchParams.get("job");
  if (jobType !== "all" && !SUPPORTED_JOBS.includes(jobType as JobType)) {
    return Response.json({ error: "Invalid job" }, { status: 400 });
  }

  const isControlledTest = url.searchParams.get("test") === "1";
  const forceWindow = url.searchParams.get("force") === "1";
  const configuredTestUserId = process.env["NOTIFICATION_CRON_TEST_USER_ID"];
  const requestedTestUserId = url.searchParams.get("test_user_id");
  if (isControlledTest && (!configuredTestUserId || requestedTestUserId !== configuredTestUserId)) {
    return Response.json({ error: "Controlled test is not configured" }, { status: 403 });
  }

  const jobOptions = {
    ...(isControlledTest && configuredTestUserId ? { testUserId: configuredTestUserId } : {}),
    ...(forceWindow ? { forceWindow: true } : {}),
  };

  const requestedJobs = jobType === "all" ? JOB_TYPES : [jobType as JobType];
  console.info(
    `[notifications/run] authorized mode=${auth.matchMode} job=${jobType} force=${forceWindow} test=${isControlledTest}`,
  );
  const results = await Promise.all(
    requestedJobs.map((job) =>
      executeJob(job, Object.keys(jobOptions).length > 0 ? jobOptions : undefined),
    ),
  );

  // Piggyback a bounded, error-isolated daily All-India market sync on the existing
  // Vercel Cron (`job=all`) so all Indian districts & crops stay fresh without needing
  // an extra cron slot in `vercel.json` or affecting push notification delivery.
  let marketSync: Record<string, unknown> | undefined;
  if (jobType === "all" && !isControlledTest) {
    try {
      const { syncAllIndiaMarketPrices } = await import("@/lib/market-sync.server");
      const syncResult = await syncAllIndiaMarketPrices({ timeBudgetMs: 20_000 });
      marketSync = {
        ok: syncResult.ok,
        skipped: Boolean(syncResult.skipped),
        persistedRows: syncResult.persistedRows,
        distinctMarkets: syncResult.distinctMarkets,
        statesCovered: syncResult.statesCovered,
        cropsCovered: syncResult.cropsCovered,
        latestArrivalDate: syncResult.latestArrivalDate,
        durationMs: syncResult.durationMs,
      };
      console.info(`[notifications/run] market_sync=${JSON.stringify(marketSync)}`);
    } catch (error) {
      marketSync = {
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 160) : "market sync failed",
      };
      console.warn("[notifications/run] market_sync failed (isolated)", marketSync);
    }
  }

  return Response.json({
    status: results.every((result) => result.status === "completed") ? "completed" : "partial",
    jobs: results,
    ...(marketSync ? { marketSync } : {}),
  });
}

export const Route = createFileRoute("/api/notifications/run")({
  server: {
    handlers: {
      GET: ({ request }) => handleCron(request),
      POST: ({ request }) => handleCron(request),
    },
  },
});
