import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { ProfileSkeleton } from "@/components/skeletons";
import { UserAvatar } from "@/components/user-avatar";
import { buildPageHead } from "@/lib/seo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { useLocationContext } from "@/lib/location";
import { crops } from "@/lib/crops";
import { ensureApkNotificationSync, isNativeAndroidApp } from "@/lib/native-notifications";
import { readDeviceAlertPreferences } from "@/lib/web-push";
import {
  Bug,
  Camera,
  CheckCircle2,
  ChevronRight,
  Crosshair,
  Loader2,
  MapPin,
  MessageSquareHeart,
  MessageSquareText,
  PenLine,
  Phone,
  Sprout,
  User,
} from "lucide-react";

const LazyLocationDialog = lazy(() =>
  import("@/components/location-dialog").then((mod) => ({
    default: mod.LocationDialog,
  })),
);

const AVATAR_SIZE_PX = 256;
const AVATAR_CACHE_PREFIX = "mm-avatar:";
const OTP_RESEND_SECONDS = 45;

function readCachedAvatar(userId?: string | null): string | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${AVATAR_CACHE_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

function writeCachedAvatar(userId: string | null | undefined, url: string | null) {
  if (!userId || typeof window === "undefined") return;
  try {
    if (url) {
      window.localStorage.setItem(`${AVATAR_CACHE_PREFIX}${userId}`, url);
    } else {
      window.localStorage.removeItem(`${AVATAR_CACHE_PREFIX}${userId}`);
    }
  } catch {
    // Ignore storage quota issues in private browsing
  }
}

/** Extracts the trailing 10-digit Indian mobile number from any stored format (e.g. "+919876543210"). */
function extractIndianTenDigits(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("91")) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

function isValidIndianMobile(digits: string): boolean {
  return /^[6-9]\d{9}$/.test(digits);
}

function formatIndianPhoneDisplay(raw: string | null | undefined): string {
  const digits = extractIndianTenDigits(raw);
  if (digits.length !== 10) return raw?.trim() || "";
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

function friendlyOtpErrorMessage(rawMessage: string | undefined, stage: "send" | "verify"): string {
  const lower = (rawMessage ?? "").toLowerCase();
  if (
    lower.includes("provider") ||
    lower.includes("sms") ||
    lower.includes("twilio") ||
    lower.includes("not enabled") ||
    lower.includes("unsupported phone") ||
    lower.includes("not configured")
  ) {
    return "SMS OTP service is not enabled yet. Please try again later.";
  }
  if (lower.includes("rate limit") || lower.includes("too many") || lower.includes("60 seconds")) {
    return "Please wait a moment before requesting another OTP.";
  }
  if (stage === "verify") {
    if (lower.includes("expired")) {
      return "This OTP has expired. Tap Resend OTP to get a new code.";
    }
    return "Invalid OTP. Please check the 6-digit code and try again.";
  }
  return "Could not send OTP right now. Please check the number and try again.";
}

/** Center-crops and compresses a chosen image to a lightweight 256×256 JPEG. */
async function compressAvatarImage(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image"));
      el.src = objectUrl;
    });

    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, ((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.max(0, ((img.naturalHeight || img.height) - side) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Image compression failed"))),
        "image/jpeg",
        0.82,
      );
    });
    return { blob, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const Route = createFileRoute("/_authenticated/profile")({
  head: () =>
    buildPageHead({
      title: "Profile | MarketMitra",
      description: "Manage your MarketMitra profile, farming location, and saved crops.",
      path: "/profile",
      robots: "noindex, nofollow",
    }),
  component: ProfilePage,
});

function ProfilePage() {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const { profile, loading, updateProfile } = useSession();
  const { location, status, detect, setManual } = useLocationContext();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Mobile number + OTP verification state
  const [phoneDigits, setPhoneDigits] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const metaAvatar =
    (typeof user?.user_metadata?.["avatar_url"] === "string"
      ? user.user_metadata["avatar_url"]
      : null) ||
    (typeof user?.user_metadata?.["picture"] === "string"
      ? user.user_metadata["picture"]
      : null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    () => readCachedAvatar(user?.id) ?? metaAvatar,
  );

  useEffect(() => {
    const cached = readCachedAvatar(user?.id);
    if (metaAvatar) {
      setAvatarUrl(metaAvatar);
      writeCachedAvatar(user?.id, metaAvatar);
    } else if (cached) {
      setAvatarUrl(cached);
    }
  }, [user?.id, metaAvatar]);

  const displayName = profile.full_name?.trim() || "";
  const saved = useMemo(() => profile.saved_crops ?? [], [profile.saved_crops]);
  const storedPhoneDigits = extractIndianTenDigits(profile.phone || user?.phone);
  const formattedStoredPhone = formatIndianPhoneDisplay(profile.phone || user?.phone);
  const isStoredPhoneVerified = Boolean(profile.phone_verified && storedPhoneDigits.length === 10);

  const locationText =
    [profile.village, profile.district, profile.state]
      .filter(Boolean)
      .join(", ") ||
    (location
      ? [location.city, location.district, location.state]
          .filter(Boolean)
          .join(", ")
      : "");

  const incomplete = !displayName || !locationText;

  // Hydrate modal form state when opening
  useEffect(() => {
    if (!editing) return;
    setName(profile.full_name ?? "");
    setPhoneDigits(extractIndianTenDigits(profile.phone || user?.phone));
    setOtpSentTo(null);
    setOtpCode("");
    setOtpError(null);
    setResendCooldown(0);
  }, [editing, profile.full_name, profile.phone, user?.phone]);

  // Resend OTP cooldown countdown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const isCurrentInputVerified =
    isStoredPhoneVerified && phoneDigits === storedPhoneDigits;
  const phoneValid = isValidIndianMobile(phoneDigits);
  const showOtpInput = otpSentTo === phoneDigits && !isCurrentInputVerified;

  const handleSendOtp = async () => {
    if (!phoneValid || sendingOtp || resendCooldown > 0) return;
    setOtpError(null);
    setSendingOtp(true);

    const e164Phone = `+91${phoneDigits}`;
    try {
      const { error } = await supabase.auth.updateUser({ phone: e164Phone });
      if (error) {
        setOtpError(friendlyOtpErrorMessage(error.message, "send"));
        return;
      }

      setOtpSentTo(phoneDigits);
      setOtpCode("");
      setResendCooldown(OTP_RESEND_SECONDS);
      toast.success(`OTP sent to ${formatIndianPhoneDisplay(e164Phone)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      setOtpError(friendlyOtpErrorMessage(msg, "send"));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanToken = otpCode.replace(/\D/g, "");
    if (!phoneValid || cleanToken.length !== 6 || verifyingOtp) return;

    setOtpError(null);
    setVerifyingOtp(true);
    const e164Phone = `+91${phoneDigits}`;

    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: e164Phone,
        token: cleanToken,
        type: "phone_change",
      });
      if (error) {
        setOtpError(friendlyOtpErrorMessage(error.message, "verify"));
        return;
      }

      await updateProfile({
        phone: e164Phone,
        phone_verified: true,
        phone_verified_at: new Date().toISOString(),
      });

      setOtpSentTo(null);
      setOtpCode("");
      setResendCooldown(0);
      toast.success("Mobile number verified");
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      setOtpError(friendlyOtpErrorMessage(msg, "verify"));
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handlePhotoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const { blob, dataUrl } = await compressAvatarImage(file);
      let nextUrl = dataUrl;

      if (user?.id) {
        const storagePath = `${user.id}/avatar.jpg`;
        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(storagePath, blob, {
            upsert: true,
            contentType: "image/jpeg",
            cacheControl: "3600",
          });

        if (!uploadError) {
          const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(storagePath);
          if (urlData?.publicUrl) {
            nextUrl = `${urlData.publicUrl}?v=${Date.now()}`;
          }
        }
      }

      setAvatarUrl(nextUrl);
      writeCachedAvatar(user?.id, nextUrl);

      if (user?.id) {
        const { error: authMetaError } = await supabase.auth.updateUser({
          data: { avatar_url: nextUrl },
        });
        if (authMetaError) {
          console.warn("Avatar metadata sync skipped:", authMetaError.message);
        }
      }

      toast.success("Profile photo updated");
    } catch {
      toast.error("Could not update profile photo. Please try another image.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const saveDetails = async () => {
    setSaving(true);
    try {
      await updateProfile({
        full_name: name.trim(),
      });
      toast.success(t("save"));
      setEditing(false);
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const toggleCrop = (id: string) => {
    const next = saved.includes(id)
      ? saved.filter((c) => c !== id)
      : [...saved, id];

    void updateProfile({ saved_crops: next });

    if (isNativeAndroidApp()) {
      void ensureApkNotificationSync({
        savedCrops: next,
        state: location?.state ?? profile.state,
        district: location?.district ?? profile.district,
        defaultAlerts: readDeviceAlertPreferences(),
      });
    }
  };

  if (loading) {
    return (
      <Screen>
        <TopBar title={t("profile")} back="/home" settings />
        <ProfileSkeleton />
      </Screen>
    );
  }

  return (
    <Screen>
      <div className="page-enter">
        <TopBar title={t("profile")} back="/home" settings />

        <div className="mx-auto w-full max-w-4xl space-y-4 px-0 pb-28 pt-3 md:space-y-6 md:pb-12 md:pt-5">
          {/* CLEAN APPLE-MINIMALIST PROFILE HERO CARD */}
          <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-card dark:shadow-[0_12px_34px_rgba(0,0,0,0.34)] sm:p-6 md:bg-white/85 md:backdrop-blur-xl dark:md:bg-card/85">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-500/40 to-transparent" />

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                {/* Avatar + Camera Upload Badge */}
                <div className="relative shrink-0">
                  <UserAvatar
                    src={avatarUrl}
                    name={displayName}
                    className="size-16 rounded-2xl sm:size-20 sm:rounded-3xl"
                    textClassName="text-xl sm:text-2xl"
                  />

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(event) => void handlePhotoSelected(event)}
                    className="hidden"
                    aria-label="Upload profile photo"
                  />

                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="press absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-sm transition-transform hover:scale-105 disabled:opacity-60 dark:border-card sm:size-8"
                    aria-label="Change profile photo"
                    title="Change profile photo"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Camera className="size-3.5" />
                    )}
                  </button>
                </div>

                {/* Bold Farmer Name + Concise Location + Verified Phone */}
                <div className="min-w-0 flex-1">
                  <h1 className="line-clamp-2 break-words font-display text-xl font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl">
                    {displayName || t("welcomeToMarketMitra")}
                  </h1>

                  <p className="mt-1 flex items-start gap-1.5 font-sans text-xs font-medium leading-snug text-muted-foreground sm:text-sm">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="min-w-0 break-words">
                      {locationText || t("addFarmingLocation")}
                    </span>
                  </p>

                  {formattedStoredPhone && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                      <Phone className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{formattedStoredPhone}</span>
                      {isStoredPhoneVerified && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-sans text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          <CheckCircle2 className="size-3" />
                          Verified
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Sleek Light Action Buttons */}
              <div className="flex items-center gap-2 sm:shrink-0">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="press inline-flex h-9.5 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-50/60 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] sm:flex-none"
                >
                  <PenLine className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{t("editProfile")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLocationDialogOpen(true)}
                  className="press inline-flex h-9.5 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-50/60 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] sm:flex-none"
                >
                  <MapPin className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{t("changeLocation")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void detect()}
                  disabled={status === "locating"}
                  className="press grid size-9.5 shrink-0 place-items-center rounded-xl border border-slate-200/90 bg-slate-50/90 text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-50/60 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                  aria-label={t("useMyLocation")}
                  title={t("useMyLocation")}
                >
                  {status === "locating" ? (
                    <Loader2 className="size-4 animate-spin text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Crosshair className="size-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                </button>
              </div>
            </div>

            {incomplete && (
              <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3.5 dark:bg-emerald-500/12 sm:flex-row sm:items-center sm:justify-between">
                <p className="font-sans text-xs font-medium leading-relaxed text-foreground/85">
                  {t("completeProfileBody")}
                </p>

                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="press inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 font-sans text-xs font-semibold text-primary-foreground"
                >
                  <PenLine className="size-3.5" />
                  {t("completeAction")}
                </button>
              </div>
            )}
          </section>

          {/* SAVED CROPS — Compact 3-Col Mobile / 4-Col Desktop Grid */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_28px_rgba(0,0,0,0.3)] sm:p-5 md:bg-white/85 md:p-6 md:backdrop-blur-xl dark:md:bg-card/85">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Sprout className="size-4.5" />
                </span>
                <h2 className="font-display text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {t("savedCrops")}
                </h2>
              </div>

              <span className="inline-flex shrink-0 items-center rounded-full border border-border/60 bg-muted/60 px-2.5 py-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                {saved.length}{" "}
                {saved.length === 1 ? t("savedCropSingular") : t("savedCropPlural")}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {crops.map((c) => {
                const active = saved.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCrop(c.id)}
                    className={`press flex w-full min-w-0 items-center gap-1.5 rounded-xl border px-2 py-2 text-left font-sans transition-all ${
                      active
                        ? "border-emerald-500/55 bg-emerald-500/10 text-emerald-800 shadow-2xs dark:border-emerald-400/45 dark:bg-emerald-500/15 dark:text-emerald-200"
                        : "border-border/70 bg-background/80 text-foreground hover:border-emerald-500/30 hover:bg-muted/50 dark:bg-background/40"
                    }`}
                  >
                    <span className="shrink-0 text-sm leading-none">{c.emoji}</span>
                    <span className="min-w-0 truncate text-xs font-medium leading-tight">
                      {c.name[lang]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* HELP & FEEDBACK — Clean, Minimal Card */}
          <section
            aria-labelledby="profile-feedback-title"
            className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_28px_rgba(0,0,0,0.3)] sm:p-5 md:bg-white/85 md:p-6 md:backdrop-blur-xl dark:md:bg-card/85"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <MessageSquareText className="size-4.5" aria-hidden="true" />
                </span>
                <h2
                  id="profile-feedback-title"
                  className="font-display text-base font-bold tracking-tight text-foreground sm:text-lg"
                >
                  Help &amp; Feedback
                </h2>
              </div>

              <Link
                to="/feedback"
                className="press inline-flex shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/50 px-2.5 py-1 font-sans text-xs font-medium text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-500/10"
              >
                <span>Replies</span>
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <Link
                to="/feedback"
                search={{ type: "share_feedback" }}
                className="press flex h-11 items-center justify-center gap-2 rounded-xl border border-border/70 bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-500/[0.06] dark:bg-background/40"
              >
                <MessageSquareHeart
                  className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span className="truncate">{t("shareFeedback")}</span>
              </Link>

              <Link
                to="/feedback"
                search={{ type: "report_problem" }}
                className="press flex h-11 items-center justify-center gap-2 rounded-xl border border-border/70 bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-500/[0.06] dark:bg-background/40"
              >
                <Bug
                  className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span className="truncate">{t("reportProblem")}</span>
              </Link>
            </div>
          </section>
        </div>

        {/* CHANGE LOCATION DIALOG */}
        {locationDialogOpen && (
          <Suspense fallback={null}>
            <LazyLocationDialog
              open={locationDialogOpen}
              onOpenChange={setLocationDialogOpen}
              currentLocation={location}
              onSave={async (sel) => {
                await setManual({
                  state: sel.state,
                  district: sel.district,
                  city: sel.village || sel.taluka,
                  taluka: sel.taluka,
                  village: sel.village,
                  ...(sel.latitude != null && sel.longitude != null
                    ? { latitude: sel.latitude, longitude: sel.longitude }
                    : {}),
                });

                try {
                  await updateProfile({
                    village: sel.village || sel.taluka || null,
                    district: sel.district || null,
                    state: sel.state || null,
                    ...(sel.latitude != null && sel.longitude != null
                      ? { latitude: sel.latitude, longitude: sel.longitude }
                      : {}),
                  });
                  toast.success(t("save"));
                } catch {
                  // Location state updated locally
                }
              }}
            />
          </Suspense>
        )}

        {/* EDIT PROFILE SHEET — Portaled above floating bottom nav bar */}
        {editing &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
              onClick={() => !saving && !sendingOtp && !verifyingOtp && setEditing(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Edit profile"
                className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-border bg-background p-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[2rem] sm:pb-6"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border sm:hidden" />

                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-extrabold text-foreground">
                    {t("editYourDetails")}
                  </h2>

                  <button
                    type="button"
                    onClick={() => !saving && setEditing(false)}
                    disabled={saving}
                    className="grid size-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground"
                    aria-label="Close"
                  >
                    ×
                  </button>
                </div>

                {/* FULL NAME */}
                <label className="mt-5 block">
                  <span className="font-sans text-xs font-medium text-muted-foreground">
                    {t("fullName")}
                  </span>

                  <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-primary/20">
                    <User className="size-4 text-muted-foreground" />

                    <input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      autoFocus
                      placeholder={t("addYourName")}
                      className="h-11 w-full bg-transparent font-sans text-sm font-semibold outline-none"
                    />
                  </div>
                </label>

                {/* MOBILE NUMBER + OTP VERIFICATION */}
                <div className="mt-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-xs font-medium text-muted-foreground">
                      Mobile number
                    </span>
                    {isCurrentInputVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-sans text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        <CheckCircle2 className="size-3" />
                        Verified
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-primary/20">
                      <span className="shrink-0 font-sans text-sm font-semibold text-muted-foreground tabular-nums">
                        +91
                      </span>
                      <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phoneDigits}
                        onChange={(event) => {
                          const next = event.target.value.replace(/\D/g, "").slice(0, 10);
                          setPhoneDigits(next);
                          setOtpError(null);
                          if (otpSentTo && otpSentTo !== next) {
                            setOtpSentTo(null);
                            setOtpCode("");
                          }
                        }}
                        placeholder="9876543210"
                        aria-label="10-digit Indian mobile number"
                        className="h-11 w-full bg-transparent font-sans text-sm font-semibold tabular-nums outline-none"
                      />
                    </div>

                    {!isCurrentInputVerified && (
                      <button
                        type="button"
                        onClick={() => void handleSendOtp()}
                        disabled={!phoneValid || sendingOtp || resendCooldown > 0}
                        className="press inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-primary/30 bg-primary/10 px-3.5 font-sans text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-45"
                      >
                        {sendingOtp && <Loader2 className="size-3.5 animate-spin" />}
                        <span>
                          {otpSentTo === phoneDigits
                            ? resendCooldown > 0
                              ? `${resendCooldown}s`
                              : "Resend OTP"
                            : "Send OTP"}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* 6-DIGIT OTP INPUT + VERIFY BUTTON */}
                  {showOtpInput && (
                    <div className="mt-3 rounded-2xl border border-border/80 bg-muted/35 p-3">
                      <p className="font-sans text-xs font-medium text-muted-foreground">
                        Enter the 6-digit OTP sent to{" "}
                        <strong className="font-semibold text-foreground tabular-nums">
                          +91 {phoneDigits}
                        </strong>
                      </p>

                      <div className="mt-2.5 flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={otpCode}
                          onChange={(event) => {
                            setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                            setOtpError(null);
                          }}
                          placeholder="••••••"
                          aria-label="6-digit OTP code"
                          className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-center font-sans text-base font-bold tracking-[0.35em] tabular-nums outline-none focus:border-primary"
                        />

                        <button
                          type="button"
                          onClick={() => void handleVerifyOtp()}
                          disabled={otpCode.length !== 6 || verifyingOtp}
                          className="press inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 font-sans text-xs font-semibold text-white shadow-2xs transition-opacity hover:opacity-95 disabled:opacity-45"
                        >
                          {verifyingOtp && <Loader2 className="size-3.5 animate-spin" />}
                          <span>Verify OTP</span>
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                        <span>Didn&apos;t receive it?</span>
                        <button
                          type="button"
                          disabled={resendCooldown > 0 || sendingOtp}
                          onClick={() => void handleSendOtp()}
                          className="font-semibold text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
                        >
                          {resendCooldown > 0
                            ? `Resend OTP in ${resendCooldown}s`
                            : "Resend OTP"}
                        </button>
                      </div>
                    </div>
                  )}

                  {otpError && (
                    <p className="mt-2 font-sans text-xs font-medium text-destructive">
                      {otpError}
                    </p>
                  )}
                </div>

                {/* ACTION FOOTER — Always visible above bottom nav */}
                <div className="mt-6 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    disabled={saving}
                    className="press h-11 flex-1 rounded-2xl border border-border bg-card font-sans text-sm font-semibold text-foreground disabled:opacity-50"
                  >
                    {t("cancel")}
                  </button>

                  <button
                    type="button"
                    onClick={() => void saveDetails()}
                    disabled={saving}
                    className="press grad-primary flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl font-sans text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {saving && <Loader2 className="size-4 animate-spin" />}
                    <span>Save changes</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )}
      </div>
    </Screen>
  );
}
