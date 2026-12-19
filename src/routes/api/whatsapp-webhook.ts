import { createFileRoute } from "@tanstack/react-router";

export const runtime = "nodejs";

type MetaWebhookPayload = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: {
            button_reply?: { title?: string };
            list_reply?: { title?: string };
          };
        }>;
      };
    }>;
  }>;
};

async function hashVerificationCode(code: string): Promise<string> {
  const pepper = process.env["OTP_PEPPER"] ?? "";
  const bytes = new TextEncoder().encode(`${code.toUpperCase()}:${pepper}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function extractVerificationCode(body: string): string | null {
  const match = body.match(/\bMM[- ]?(\d{4})\b/i);
  if (!match?.[1]) return null;
  return `MM-${match[1]}`;
}

function formatSenderPhone(from: string | undefined): string | null {
  const digits = (from ?? "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return `+${digits}`;
}

export const Route = createFileRoute("/api/whatsapp-webhook")({
  server: {
    handlers: {
      /**
       * Meta WhatsApp Webhook Verification (GET).
       * Responds with plain-text `hub.challenge` when `hub.mode=subscribe` and token matches.
       */
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const verifyToken = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");

        const expectedToken = (process.env["WHATSAPP_VERIFY_TOKEN"] ?? "").trim();

        if (
          mode === "subscribe" &&
          expectedToken.length > 0 &&
          verifyToken === expectedToken &&
          challenge !== null
        ) {
          return new Response(challenge, {
            status: 200,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }

        return new Response("Forbidden", {
          status: 403,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      },

      /**
       * Incoming WhatsApp Farmer Verification Message (POST — ₹0 cost, no outgoing reply).
       * Matches `MM-XXXX` against active codes in `phone_verification_codes` and verifies
       * the farmer's profile using the real WhatsApp sender number (`+<from>`).
       */
      POST: async ({ request }) => {
        let payload: MetaWebhookPayload;
        try {
          payload = (await request.json()) as MetaWebhookPayload;
        } catch {
          return Response.json({ ok: true }, { status: 200 });
        }

        const messages =
          payload.entry?.flatMap(
            (entry) =>
              entry.changes?.flatMap((change) => change.value?.messages ?? []) ?? [],
          ) ?? [];

        if (!messages.length) {
          return Response.json({ ok: true }, { status: 200 });
        }

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const nowIso = new Date().toISOString();

          for (const message of messages) {
            const verifiedPhone = formatSenderPhone(message.from);
            const rawBody =
              message.text?.body ??
              message.button?.text ??
              message.interactive?.button_reply?.title ??
              message.interactive?.list_reply?.title ??
              "";

            if (!verifiedPhone || !rawBody) continue;

            const code = extractVerificationCode(rawBody);
            if (!code) continue;

            const codeHash = await hashVerificationCode(code);

            const { data: rows, error: lookupError } = await supabaseAdmin
              .from("phone_verification_codes")
              .select("id, user_id, expires_at, consumed_at")
              .eq("code_hash", codeHash)
              .is("consumed_at", null)
              .gt("expires_at", nowIso)
              .order("created_at", { ascending: false })
              .limit(1);

            if (lookupError) {
              console.error("[api/whatsapp-webhook] Code lookup failed:", lookupError.message);
              continue;
            }

            const row = rows?.[0];
            if (!row) continue;

            // Atomically consume the matched code first to prevent duplicate processing
            const { data: consumedRow, error: consumeError } = await supabaseAdmin
              .from("phone_verification_codes")
              .update({ consumed_at: nowIso, phone: verifiedPhone } as never)
              .eq("id", row.id)
              .is("consumed_at", null)
              .select("id")
              .maybeSingle();

            if (consumeError || !consumedRow) {
              continue;
            }

            // Clear any other open codes for this user
            await supabaseAdmin
              .from("phone_verification_codes")
              .update({ consumed_at: nowIso } as never)
              .eq("user_id", row.user_id)
              .is("consumed_at", null);

            // Handle `profiles_reset_phone_verification` trigger safely when switching verified numbers
            const { data: existingProfile } = await supabaseAdmin
              .from("profiles")
              .select("phone, phone_verified")
              .eq("id", row.user_id)
              .maybeSingle();

            if (
              existingProfile?.phone_verified &&
              existingProfile.phone !== verifiedPhone
            ) {
              await supabaseAdmin
                .from("profiles")
                .update({ phone_verified: false, phone_verified_at: null } as never)
                .eq("id", row.user_id);
            }

            const { error: updateError } = await supabaseAdmin
              .from("profiles")
              .update({
                phone: verifiedPhone,
                phone_verified: true,
                phone_verified_at: nowIso,
              } as never)
              .eq("id", row.user_id);

            if (updateError) {
              console.error(
                "[api/whatsapp-webhook] Failed to update profile:",
                updateError.message,
              );
            }
          }
        } catch (error) {
          console.error(
            "[api/whatsapp-webhook] Unexpected webhook error:",
            error instanceof Error ? error.message : String(error),
          );
        }

        // Always return 200 OK immediately with zero outgoing WhatsApp messages (₹0 cost)
        return Response.json({ ok: true }, { status: 200 });
      },
    },
  },
});
