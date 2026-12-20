import { createFileRoute } from "@tanstack/react-router";

import { createUserSupabaseClient } from "@/integrations/supabase/user-client.server";
import { verifyCronRequest } from "@/lib/notification-cron-policy";
import { syncAllIndiaMarketPrices } from "@/lib/market-sync.server";

async function authorizeRequest(request: Request): Promise<
  | { authorized: true; via: "cron" | "admin" }
  | { authorized: false; reason: string }
> {
  const cronAuth = verifyCronRequest({
    authorization: request.headers.get("authorization"),
    xCronSecret: request.headers.get("x-cron-secret"),
    cronSecret: process.env["CRON_SECRET"],
  });
  if (cronAuth.authorized) {
    return { authorized: true, via: "cron" };
  }

  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  if (!token || token.split(".").length !== 3) {
    return { authorized: false, reason: cronAuth.reason };
  }

  try {
    const supabase = createUserSupabaseClient(token);
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) {
      return { authorized: false, reason: "invalid_user_token" };
    }

    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: authData.user.id,
      _role: "admin",
    });
    if (isAdmin === true) {
      return { authorized: true, via: "admin" };
    }
    return { authorized: false, reason: "not_admin" };
  } catch {
    return { authorized: false, reason: "auth_error" };
  }
}

async function handleSync(request: Request) {
  const auth = await authorizeRequest(request);
  if (!auth.authorized) {
    console.warn(`[markets/sync] unauthorized reason=${auth.reason}`);
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const force = url.searchParams.get("force") === "1";

  const result = await syncAllIndiaMarketPrices({
    timeBudgetMs: 45_000,
    force,
  });

  console.info(
    `[markets/sync] via=${auth.via} ok=${result.ok} fetched=${result.fetchedRows} persisted=${result.persistedRows} markets=${result.distinctMarkets} states=${result.statesCovered} crops=${result.cropsCovered} latest=${result.latestArrivalDate ?? "none"} ms=${result.durationMs} errors=${result.errors.length}`,
  );

  return Response.json(result, { status: result.ok ? 200 : 503 });
}

export const Route = createFileRoute("/api/markets/sync")({
  server: {
    handlers: {
      GET: ({ request }) => handleSync(request),
      POST: ({ request }) => handleSync(request),
    },
  },
});
