import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { MACHINE_TYPES, RESOURCE_TYPES, type LinkCategory } from "@/lib/link-types";

export const runtime = "nodejs";

const VALID_MACHINE_SET = new Set<string>(MACHINE_TYPES);
const VALID_RESOURCE_SET = new Set<string>(RESOURCE_TYPES);
const VALID_UNITS = new Set(["per_hour", "per_acre", "per_day", "negotiable"]);
const DETECT_MODELS = ["openai/gpt-oss-20b", "llama-3.1-8b-instant"] as const;

const requestSchema = z.object({
  text: z.string().trim().min(6).max(200),
});

function readGroqKey(): string | null {
  const clean = (v: unknown) => (typeof v === "string" && v.trim().length > 8 ? v.trim() : null);
  const fromProc = clean(process.env["GROQ_API_KEY"]) ?? clean(process.env["GROQ_SPRAY_API_KEY"]);
  if (fromProc) return fromProc;
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  if (metaEnv) {
    return clean(metaEnv["GROQ_API_KEY"]) ?? clean(metaEnv["GROQ_SPRAY_API_KEY"]);
  }
  return null;
}

const SYSTEM_PROMPT = [
  "Classify an Indian farmer's equipment/service input into strict minified JSON.",
  `Machines: ${MACHINE_TYPES.join(", ")}.`,
  `Resources: ${RESOURCE_TYPES.join(", ")}.`,
  "If the item is specialized/custom (e.g. Drone Sprayer, JCB Excavator, Chaff Cutter, Solar Dryer), use other_machine or other_resource and provide a concise 2-3 word customLabel.",
  'Return ONLY JSON: {"category":"machine"|"resource","resourceType":"...","customLabel":string|null,"unit":"per_hour"|"per_acre"|"per_day"|"negotiable"|null,"rate":number|null,"specs":string[],"tags":string[]}',
].join(" ");

export const Route = createFileRoute("/api/link-detect")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const authorization = request.headers.get("authorization");
          const token = authorization?.startsWith("Bearer ")
            ? authorization.slice("Bearer ".length).trim()
            : "";
          if (!token) {
            return Response.json({ ok: false }, { status: 401 });
          }

          const { createUserSupabaseClient } =
            await import("@/integrations/supabase/user-client.server");
          const supabase = createUserSupabaseClient(token);
          const { data: authData, error: authError } = await supabase.auth.getUser(token);
          if (authError || !authData.user) {
            return Response.json({ ok: false }, { status: 401 });
          }

          const body = await request.json().catch(() => null);
          const parsed = requestSchema.safeParse(body);
          if (!parsed.success) {
            return Response.json({ ok: false }, { status: 400 });
          }

          const apiKey = readGroqKey();
          if (!apiKey) {
            return Response.json({ ok: false });
          }

          for (const model of DETECT_MODELS) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 3200);
            try {
              const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                signal: controller.signal,
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model,
                  temperature: 0,
                  max_tokens: 90,
                  response_format: { type: "json_object" },
                  messages: [
                    { role: "system", content: SYSTEM_PROMPT },
                    { role: "user", content: parsed.data.text },
                  ],
                }),
              });
              clearTimeout(timer);
              if (!res.ok) continue;

              const payload = (await res.json()) as {
                choices?: Array<{ message?: { content?: string } }>;
              };
              const content = payload.choices?.[0]?.message?.content?.trim();
              if (!content) continue;

              const raw = JSON.parse(content) as Record<string, unknown>;
              const rawType = typeof raw["resourceType"] === "string" ? raw["resourceType"] : "";
              let category: LinkCategory = "machine";
              let resourceType = "other_machine";

              if (VALID_MACHINE_SET.has(rawType)) {
                category = "machine";
                resourceType = rawType;
              } else if (VALID_RESOURCE_SET.has(rawType)) {
                category = "resource";
                resourceType = rawType;
              } else if (raw["category"] === "resource") {
                category = "resource";
                resourceType = "other_resource";
              }

              const customLabel =
                typeof raw["customLabel"] === "string" && raw["customLabel"].trim().length >= 2
                  ? raw["customLabel"].trim().slice(0, 40)
                  : null;
              const unit =
                typeof raw["unit"] === "string" && VALID_UNITS.has(raw["unit"])
                  ? raw["unit"]
                  : null;
              const rate =
                typeof raw["rate"] === "number" &&
                Number.isFinite(raw["rate"]) &&
                raw["rate"] >= 20 &&
                raw["rate"] <= 500_000
                  ? Math.round(raw["rate"])
                  : null;
              const specs = Array.isArray(raw["specs"])
                ? raw["specs"]
                    .filter((s): s is string => typeof s === "string" && s.trim().length >= 2)
                    .map((s) => s.trim().slice(0, 24))
                    .slice(0, 4)
                : [];
              const tags = Array.isArray(raw["tags"])
                ? raw["tags"]
                    .filter((s): s is string => typeof s === "string" && s.trim().length >= 2)
                    .map((s) => s.trim().slice(0, 24))
                    .slice(0, 3)
                : [];

              return Response.json({
                ok: true,
                result: { category, resourceType, customLabel, unit, rate, specs, tags },
              });
            } catch {
              clearTimeout(timer);
            }
          }

          return Response.json({ ok: false });
        } catch {
          return Response.json({ ok: false });
        }
      },
    },
  },
});
