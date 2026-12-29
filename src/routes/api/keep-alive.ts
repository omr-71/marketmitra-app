import { createFileRoute } from "@tanstack/react-router";

export const runtime = "nodejs";

export const Route = createFileRoute("/api/keep-alive")({
  server: {
    handlers: {
      GET: async () => {
        const ts = new Date().toISOString();
        const headers = {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        };

        let db: "warm" | "degraded" | "unconfigured" = "unconfigured";
        let priceRowCount: number | null = null;

        try {
          if (process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { count, error } = await supabaseAdmin
              .from("market_prices")
              .select("id", { count: "exact", head: true });
            if (!error) {
              db = "warm";
              priceRowCount = count ?? 0;
            } else {
              db = "degraded";
            }
          }
        } catch {
          db = "degraded";
        }

        const agmarknetConfigured = Boolean(
          process.env["AGMARKNET_API_KEY"] && process.env["AGMARKNET_API_KEY"].trim().length > 0,
        );

        return Response.json(
          {
            ok: db !== "degraded",
            ts,
            db,
            priceRowCount,
            sources: {
              agmarknet: agmarknetConfigured ? "configured" : "missing",
            },
          },
          { status: 200, headers },
        );
      },
    },
  },
});
