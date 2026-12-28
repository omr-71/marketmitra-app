import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const titleInputSchema = z.object({
  conversationId: z.string().uuid(),
  messageText: z.string().min(1).max(2000),
});

const JUNK_GENERATED_TITLE_RE =
  /^(greeting|whatsapp\s+greeting|casual\s+greeting|untitled(\s+chat)?|new\s+chat|hello|hi|hey)$/i;

/**
 * Generates a concise 3–5 word descriptive topic title for a chat session using Groq,
 * and saves it into the chat_conversations table for the authenticated user.
 */
export const generateThreadTitle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => titleInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ title: string }> => {
    let generatedTitle = "";
    const apiKey = process.env["GROQ_API_KEY"];

    if (apiKey) {
      try {
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            messages: [
              {
                role: "system",
                content:
                  "Generate a crisp 2 to 5 word plain-text topic summary for this conversation in the exact same language script as the user's message (English, Marathi, or Hindi). Always say 'Market' instead of 'Mandi' (and 'बाजार'/'बाज़ार' instead of 'मंडी'). Never output quotes, trailing periods, punctuation, markdown, emojis, 'Chat about', 'Greeting', 'Untitled', or 'New Chat'. Output ONLY the title.",
              },
              {
                role: "user",
                content: data.messageText,
              },
            ],
            reasoning_effort: "low",
            temperature: 0.2,
            max_tokens: 32,
          }),
        });

        if (response.ok) {
          const json = (await response.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const raw = json.choices?.[0]?.message?.content?.trim() || "";
          const cleaned = raw
            .replace(/^chat\s+about\s+/i, "")
            .replace(/\bmandis\b/gi, "Markets")
            .replace(/\bmandi\b/gi, "Market")
            .replace(/मंडी/g, "बाज़ार")
            .replace(/["'*_#`.,!?:;]/g, "")
            .trim();
          if (cleaned && !JUNK_GENERATED_TITLE_RE.test(cleaned)) {
            const words = cleaned.split(/\s+/).slice(0, 5).join(" ");
            if (words.length >= 3) {
              generatedTitle = words;
            }
          }
        }
      } catch (err) {
        console.warn("Groq title generation failed, falling back to word extraction:", err);
      }
    }

    if (!generatedTitle) {
      const words = data.messageText
        .trim()
        .replace(/[?!.,;:'"()]/g, "")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 5)
        .join(" ");
      generatedTitle = words || "Farm Market Check";
    }

    try {
      await context.supabase
        .from("chat_conversations")
        .update({ title: generatedTitle } as never)
        .eq("id", data.conversationId)
        .eq("user_id", context.userId);
    } catch (saveErr) {
      console.error("Failed to update thread title in database", saveErr);
    }

    return { title: generatedTitle };
  });
