import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateIndianMobileNumber } from "./phone-validation";

const phoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

async function hashCode(code: string) {
  const pepper = process.env["OTP_PEPPER"] ?? "";
  const bytes = new TextEncoder().encode(`${code}:${pepper}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function normalise(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return `+91${digits.slice(-10)}`;
}

/** Emails a 6-digit code to the signed-in account so the owner proves the number is theirs. */
export const sendPhoneVerificationCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ phone: phoneSchema }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;
    const email = (claims as { email?: string }).email;
    if (!email) throw new Error("Your account has no email address to send the code to.");

    const phone = normalise(data.phone);
    const code = String(Math.floor(100000 + Math.random() * 900000));

    const { error: profileError } = await supabase
      .from("profiles")
      .update({ phone } as never)
      .eq("id", userId);
    if (profileError) throw new Error(profileError.message);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const codeHash = await hashCode(code);
    const { error: invalidateError } = await supabaseAdmin
      .from("phone_verification_codes")
      .update({ consumed_at: new Date().toISOString() } as never)
      .eq("user_id", userId)
      .is("consumed_at", null);
    if (invalidateError) throw new Error(invalidateError.message);

    const { data: otpRow, error } = await supabaseAdmin
      .from("phone_verification_codes")
      .insert({
        user_id: userId,
        phone,
        code_hash: codeHash,
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      } as never)
      .select("id, created_at")
      .single();
    if (error) throw new Error(error.message);

    const { sendTemplateEmail } = await import("./email-templates/send-email");
    const result = await sendTemplateEmail("phone-code", email, {
      templateData: { code, phone },
    });

    return { sent: result.sent, maskedEmail: email.replace(/^(.).*(@.*)$/, "$1***$2"), phone };
  });

export const confirmPhoneVerificationCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ code: z.string().trim().regex(/^\d{6}$/) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: rows } = await supabaseAdmin
      .from("phone_verification_codes")
      .select("id, code_hash, attempts, expires_at, consumed_at, created_at, phone")
      .eq("user_id", userId)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1);

    const row = (rows ?? [])[0];
    if (!row) throw new Error("Request a new code first.");
    if (row.attempts >= 5) throw new Error("Too many attempts. Request a new code.");

    const enteredCodeHash = await hashCode(data.code);
    if (enteredCodeHash !== row.code_hash) {
      await supabaseAdmin
        .from("phone_verification_codes")
        .update({ attempts: row.attempts + 1 } as never)
        .eq("id", row.id);
      throw new Error("That code is incorrect.");
    }

    await supabaseAdmin
      .from("phone_verification_codes")
      .update({ consumed_at: new Date().toISOString() } as never)
      .eq("id", row.id);

    const { data: updatedProfile, error } = await supabase
      .from("profiles")
      .update({
        phone: row.phone,
        phone_verified: true,
        phone_verified_at: new Date().toISOString(),
      } as never)
      .eq("id", userId)
      .select("id, phone, phone_verified, phone_verified_at")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!updatedProfile) {
      throw new Error("Your profile could not be found. Phone verification was not saved.");
    }

    return updatedProfile;
  });

const profileContactSchema = z.object({
  full_name: z.string().trim().max(120),
  phone: z.string().trim().max(32).optional().nullable(),
});

/**
 * Validates and saves the farmer's full name and optional Indian mobile number (`+91XXXXXXXXXX`)
 * directly on `public.profiles` using the shared strict fake-number validator.
 */
export const saveProfileContactDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => profileContactSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const nowIso = new Date().toISOString();

    let normalizedPhone: string | null = null;
    if (data.phone && data.phone.trim().length > 0) {
      const check = validateIndianMobileNumber(data.phone);
      if (!check.valid) {
        throw new Error(check.error);
      }
      normalizedPhone = check.normalized;
    }

    // Safely handle `profiles_reset_phone_verification` trigger when switching from one
    // already-verified number to a new valid number so `phone_verified` always stays `true`.
    if (normalizedPhone) {
      const { data: existing } = await supabase
        .from("profiles")
        .select("phone, phone_verified")
        .eq("id", userId)
        .maybeSingle();

      if (existing?.phone_verified && existing.phone !== normalizedPhone) {
        await supabase
          .from("profiles")
          .update({ phone_verified: false, phone_verified_at: null } as never)
          .eq("id", userId);
      }
    }

    const updatePayload = normalizedPhone
      ? {
          full_name: data.full_name,
          phone: normalizedPhone,
          phone_verified: true,
          phone_verified_at: nowIso,
        }
      : {
          full_name: data.full_name,
          phone: null,
          phone_verified: false,
          phone_verified_at: null,
        };

    const { data: updated, error } = await supabase
      .from("profiles")
      .update(updatePayload as never)
      .eq("id", userId)
      .select("full_name, phone, phone_verified, phone_verified_at")
      .maybeSingle();

    if (error) {
      if (error.code === "23505" || error.message.toLowerCase().includes("duplicate key")) {
        throw new Error("This mobile number is already linked to another account.");
      }
      throw new Error(error.message);
    }

    return {
      full_name: updated?.full_name ?? data.full_name,
      phone: updated?.phone ?? normalizedPhone,
      phone_verified: Boolean(updated?.phone_verified ?? Boolean(normalizedPhone)),
      phone_verified_at: updated?.phone_verified_at ?? (normalizedPhone ? nowIso : null),
    };
  });
