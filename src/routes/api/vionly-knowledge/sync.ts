import { createFileRoute } from "@tanstack/react-router";
import { isAuthorizedCronRequest } from "@/lib/notification-cron-policy";
import { syncCompanyKnowledge } from "@/lib/vionly-knowledge.server";
import { createUserSupabaseClient } from "@/integrations/supabase/user-client.server";

async function isAuthorizedManualOrCronSync(request: Request): Promise<boolean> {
  const authorization = request.headers.get("authorization");
  const cronSecret = process.env["CRON_SECRET"];
  if (isAuthorizedCronRequest(authorization, cronSecret)) {
    return true;
  }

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
  const authorized = await isAuthorizedManualOrCronSync(request);
  if (!authorized) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const force = url.searchParams.get("force") === "1" || url.searchParams.get("force") === "true";

  const result = await syncCompanyKnowledge({ force });
  return Response.json(
    {
      ok: result.ok,
      changed: result.changed,
      sourceOrigin: result.sourceOrigin,
      syncedAt: result.syncedAt,
      pagesCount: result.pagesCount,
      productsCount: result.productsCount,
      addedProducts: result.addedProducts,
      removedProducts: result.removedProducts,
      updatedRoutes: result.updatedRoutes,
      persistedToDatabase: result.persistedToDatabase,
      warnings: result.warnings,
      ...(result.error ? { error: result.error } : {}),
    },
    { status: result.ok ? 200 : 503 },
  );
}

export const Route = createFileRoute("/api/vionly-knowledge/sync")({
  server: {
    handlers: {
      GET: ({ request }) => handleSync(request),
      POST: ({ request }) => handleSync(request),
    },
  },
});
