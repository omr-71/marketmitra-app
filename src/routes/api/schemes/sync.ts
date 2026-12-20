import { createFileRoute } from "@tanstack/react-router";

import { createUserSupabaseClient } from "@/integrations/supabase/user-client.server";
import { verifyCronRequest } from "@/lib/notification-cron-policy";
import { runFarmerSchemesSync, seedSchemesCatalogToDatabase } from "@/lib/schemes-sync.server";

async function isAuthorizedRequest(request: Request): Promise<boolean> {
  const cronAuth = verifyCronRequest({
    authorization: request.headers.get("authorization"),
    xCronSecret: request.headers.get("x-cron-secret"),
    cronSecret: process.env["CRON_SECRET"],
  });
  if (cronAuth.authorized) return true;

  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  if (!token) return false;

  try {
    const supabase = createUserSupabaseClient(token);
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) return false;

    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: authData.user.id,
      _role: "admin",
    });
    return isAdmin === true;
  } catch {
    return false;
  }
}

async function handleSync(request: Request) {
  const authorized = await isAuthorizedRequest(request);
  if (!authorized) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const shouldSeed = url.searchParams.get("seed") === "1";

  let seeded: { ok: boolean; upserted: number; error?: string } | null = null;
  if (shouldSeed) {
    seeded = await seedSchemesCatalogToDatabase();
  }

  const result = await runFarmerSchemesSync();
  return Response.json(
    {
      ...result,
      ...(seeded ? { seeded } : {}),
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
