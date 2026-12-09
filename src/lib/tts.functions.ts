import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { synthesizeEdgeSpeech } from "./tts.server";

const schema = z.object({
  text: z.string().trim().min(1).max(2000),
  /** Mitra voice identity chosen in Settings. */
  voiceId: z.string().trim().min(1).optional(),
  mood: z
    .enum(["friendly", "informative", "concerned", "reassuring", "happy"])
    .default("informative"),
  /** Farmer speed preference (0.7–1.4). */
  speed: z.number().min(0.7).max(1.4).default(1),
  /** UI language mapped to Microsoft Edge Indian neural voices (mr-IN / hi-IN / en-IN). */
  lang: z.enum(["en", "hi", "mr"]).default("en"),
});

export type MitraSpeech = { audio: string; mime: "audio/mpeg"; voiceId: string; voiceName: string };

/**
 * Speaks a Mitra answer using Microsoft Edge Neural TTS (msedge-tts).
 */
export const synthesizeMitraSpeech = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<MitraSpeech> => {
    const result = await synthesizeEdgeSpeech({
      text: data.text,
      lang: data.lang,
      ...(data.voiceId ? { voiceId: data.voiceId } : {}),
      mood: data.mood,
      speed: data.speed,
    });

    return {
      audio: result.audio.toString("base64"),
      mime: result.mime,
      voiceId: result.voiceId,
      voiceName: result.voiceName,
    };
  });
