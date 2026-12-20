import { createFileRoute } from "@tanstack/react-router";

import { createUserSupabaseClient } from "@/integrations/supabase/user-client.server";
import { verifyCronRequest } from "@/lib/notification-cron-policy";
import { runFarmerSchemesSync, seedSchemesCatalogToDatabase } from "@/lib/schemes-sync.server";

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
    console.warn(`[schemes/sync] unauthorized reason=${auth.reason}`);
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const forceOverwriteSeed = url.searchParams.get("refresh_seed") === "1";

  let refreshedSeed: { ok: boolean; upserted: number; error?: string } | null = null;
  if (forceOverwriteSeed) {
    refreshedSeed = await seedSchemesCatalogToDatabase({ overwriteExisting: true });
  }

  // `runFarmerSchemesSync` automatically ensures missing seed schemes exist (idempotent, zero push)
  // before scanning live official feeds, auto-publishing high-confidence matches, and sending
  // up to 3 deduplicated FCM push alerts per day.
  const result = await runFarmerSchemesSync();
  console.info(
    `[schemes/sync] via=${auth.via} seeded=${result.seededCount} feeds=${result.sourcesChecked} fetched=${result.fetchedCount} autoPublished=${result.autoPublishedCount} pending=${result.pendingQueuedCount} pushes=${result.pushesSentCount} portals=${result.portalsChecked} errors=${result.errors.length}`,
  );

  return Response.json(
    {
      ...result,
      ...(refreshedSeed ? { refreshedSeed } : {}),
    },
    { status: result.ok ? 200 : 503 },
  );
}

export const Route = createFileRoute("/api/schemes/sync")({
  server: {
    handlers: {
      GET: ({ request }) => handleSync(request),
      POST: ({ request }) => handleSync(request),
    },
  },
});
