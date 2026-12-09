import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { synthesizeEdgeSpeech } from "@/lib/tts.server";

export const runtime = "nodejs";

const ttsRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  lang: z.enum(["en", "hi", "mr"]).default("en"),
  voiceId: z.string().trim().min(1).optional(),
  mood: z
    .enum(["friendly", "informative", "concerned", "reassuring", "happy"])
    .default("informative"),
  speed: z.number().min(0.7).max(1.4).default(1),
});

export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const authorization = request.headers.get("authorization");
          const token = authorization?.startsWith("Bearer ")
            ? authorization.slice("Bearer ".length).trim()
            : "";
          if (!token) {
            return Response.json({ error: "Authentication is required." }, { status: 401 });
          }

          const { createUserSupabaseClient } =
            await import("@/integrations/supabase/user-client.server");
          const supabase = createUserSupabaseClient(token);
          const { data: authData, error: authError } = await supabase.auth.getUser(token);
          if (authError || !authData.user) {
            return Response.json({ error: "Authentication is required." }, { status: 401 });
          }

          let rawBody: unknown;
          try {
            rawBody = await request.json();
          } catch {
            return Response.json({ error: "Invalid request payload." }, { status: 400 });
          }

          const parsed = ttsRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            return Response.json({ error: "Invalid speech request." }, { status: 400 });
          }

          const result = await synthesizeEdgeSpeech({
            text: parsed.data.text,
            lang: parsed.data.lang,
            ...(parsed.data.voiceId ? { voiceId: parsed.data.voiceId } : {}),
            mood: parsed.data.mood,
            speed: parsed.data.speed,
          });

          return new Response(new Uint8Array(result.audio), {
            status: 200,
            headers: {
              "Content-Type": result.mime,
              "Content-Length": String(result.audio.byteLength),
              "Cache-Control": "no-store",
              "X-Voice-Name": result.voiceName,
            },
          });
        } catch (error) {
          console.error(
            "[api/tts] Edge TTS synthesis failed:",
            error instanceof Error ? error.message : String(error),
          );
          return Response.json(
            { error: "Speech synthesis is temporarily unavailable." },
            { status: 502 },
          );
        }
      },
    },
  },
});
