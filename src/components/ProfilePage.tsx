import { Link } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { ProfileSkeleton } from "@/components/skeletons";
import { UserAvatar } from "@/components/user-avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { useLocationContext } from "@/lib/location";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import { crops } from "@/lib/crops";
import { localizeLocationLine } from "@/lib/market-locale";
import { ensureApkNotificationSync, isNativeAndroidApp } from "@/lib/native-notifications";
import {
  extractIndianPhoneDigits,
  formatIndianPhoneDisplay,
  validateIndianMobileNumber,
} from "@/lib/phone-validation";
import { saveProfileContactDetails } from "@/lib/phone-verify.functions";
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

export function ProfilePage() {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const { profile, loading, updateProfile, applyPersistedProfile } = useSession();
  const { location, status, detect, setManual } = useLocationContext();
  const { updateMemory: updateFarmMemory } = useSyncedFarmMemory();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [phoneDigits, setPhoneDigits] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [phoneServerError, setPhoneServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const metaAvatar =
    (typeof user?.user_metadata?.["avatar_url"] === "string"
      ? user.user_metadata["avatar_url"]
      : null) ||
    (typeof user?.user_metadata?.["picture"] === "string" ? user.user_metadata["picture"] : null);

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
  const storedPhoneRaw = profile.phone || user?.phone || "";
  const formattedStoredPhone = formatIndianPhoneDisplay(storedPhoneRaw);
  const isStoredPhoneVerified = Boolean(
    profile.phone_verified && storedPhoneRaw.replace(/\D/g, "").length >= 10,
  );

  const localizedLoc = localizeLocationLine(
    {
      place: profile.village || location?.city || location?.place || null,
      district: profile.district || location?.district || null,
      state: profile.state || location?.state || null,
    },
    lang,
  );
  const locationText = [localizedLoc.primary, localizedLoc.secondary]
    .filter((part, idx, arr) => Boolean(part) && (idx === 0 || !arr[0]?.includes(part)))
    .join(", ");

  const incomplete = !displayName || !locationText;

  // Hydrate modal form state when opening
  useEffect(() => {
    if (!editing) return;
    setName(profile.full_name ?? "");
    setPhoneDigits(extractIndianPhoneDigits(profile.phone || user?.phone).slice(0, 10));
    setPhoneTouched(false);
    setPhoneServerError(null);
  }, [editing, profile.full_name, profile.phone, user?.phone]);

  const phoneValidation = useMemo(
    () => (phoneDigits.length > 0 ? validateIndianMobileNumber(phoneDigits) : null),
    [phoneDigits],
  );

  const showLivePhoneError =
    Boolean(phoneServerError) ||
    Boolean(
      phoneValidation &&
      !phoneValidation.valid &&
      (phoneDigits.length === 10 || !/^[6-9]/.test(phoneDigits) || phoneTouched),
    );

  const livePhoneErrorMessage =
    phoneServerError ?? (phoneValidation && !phoneValidation.valid ? phoneValidation.error : null);

  const canSaveDetails = !saving && (phoneDigits.length === 0 || Boolean(phoneValidation?.valid));

  const handlePhotoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error(
        lang === "mr"
          ? "कृपया फोटो फाइल निवडा."
          : lang === "hi"
            ? "कृपया कोई फ़ोटो फ़ाइल चुनें।"
            : "Please select an image file.",
      );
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

      toast.success(
        lang === "mr"
          ? "प्रोफाइल फोटो अपडेट झाला"
          : lang === "hi"
            ? "प्रोफ़ाइल फ़ोटो अपडेट हो गई"
            : "Profile photo updated",
      );
    } catch {
      toast.error(
        lang === "mr"
          ? "प्रोफाइल फोटो बदलता आला नाही. कृपया दुसरा फोटो निवडा."
          : lang === "hi"
            ? "प्रोफ़ाइल फ़ोटो अपडेट नहीं हो सकी। कृपया दूसरी फ़ोटो चुनें।"
            : "Could not update profile photo. Please try another image.",
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const saveDetails = async () => {
    setPhoneServerError(null);
    if (phoneDigits.length > 0) {
      const check = validateIndianMobileNumber(phoneDigits);
      if (!check.valid) {
        setPhoneTouched(true);
        setPhoneServerError(check.error);
        return;
      }
    }

    setSaving(true);
    try {
      const savedRow = await saveProfileContactDetails({
        data: {
          full_name: name.trim(),
          phone: phoneDigits.length > 0 ? `+91${phoneDigits}` : null,
        },
      });
      applyPersistedProfile({
        full_name: savedRow.full_name,
        phone: savedRow.phone,
        phone_verified: savedRow.phone_verified,
        phone_verified_at: savedRow.phone_verified_at,
      });
      toast.success(
        phoneDigits.length > 0
          ? lang === "mr"
            ? "प्रोफाइल आणि मोबाइल नंबर सेव्ह झाला"
            : lang === "hi"
              ? "प्रोफ़ाइल और मोबाइल नंबर सेव हो गया"
              : "Profile & mobile number saved"
          : t("save"),
      );
      setEditing(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : t("saveFailed");
      setPhoneServerError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const toggleCrop = (id: string) => {
    const next = saved.includes(id) ? saved.filter((c) => c !== id) : [...saved, id];

    void updateProfile({ saved_crops: next });
    updateFarmMemory({ pinnedCrops: next.length > 0 ? next : ["onion"] });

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

        <div className="mx-auto w-full max-w-4xl space-y-4 px-0 pb-28 pt-0 md:space-y-6 md:pb-12 lg:max-w-none lg:pb-12">
          {/* CLEAN APPLE-MINIMALIST PROFILE HERO CARD */}
          <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-6 md:bg-white/85 md:backdrop-blur-xl dark:md:bg-[#141A17] lg:p-7">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-500/40 to-transparent" />

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between lg:gap-6">
              <div className="flex min-w-0 items-center gap-4 lg:gap-5">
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
                          {t("verifiedLabel")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Sleek Light Action Buttons */}
              <div className="flex items-center gap-2 sm:shrink-0 lg:gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="press inline-flex h-9.5 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-50/60 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:bg-[#232D28] sm:flex-none lg:h-10 lg:whitespace-nowrap lg:px-4 lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-emerald-500/40"
                >
                  <PenLine className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{t("editProfile")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLocationDialogOpen(true)}
                  className="press inline-flex h-9.5 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-50/60 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:bg-[#232D28] sm:flex-none lg:h-10 lg:whitespace-nowrap lg:px-4 lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-emerald-500/40"
                >
                  <MapPin className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{t("changeLocation")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void detect()}
                  disabled={status === "locating"}
                  className="press grid size-9.5 shrink-0 place-items-center rounded-xl border border-slate-200/90 bg-slate-50/90 text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-50/60 disabled:opacity-60 dark:border-white/10 dark:bg-[#1C2420] dark:hover:bg-[#232D28] lg:size-10 lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-emerald-500/40"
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
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-5 md:bg-white/85 md:p-6 md:backdrop-blur-xl dark:md:bg-[#141A17]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Sprout className="size-4.5" />
                </span>
                <h2 className="font-display text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {t("savedCrops")}
                </h2>
              </div>

              <span className="inline-flex shrink-0 items-center rounded-full border border-border/60 bg-muted/60 px-2.5 py-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                {saved.length} {saved.length === 1 ? t("savedCropSingular") : t("savedCropPlural")}
              </span>
            </div>

            <div className="mt-3.5 flex flex-wrap gap-2">
              {crops.map((c) => {
                const active = saved.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCrop(c.id)}
                    className={`press inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-left font-sans transition-all ${
                      active
                        ? "border-emerald-500/55 bg-emerald-500/10 text-emerald-800 shadow-2xs dark:border-[1.5px] dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#F2F5F3] dark:shadow-none"
                        : "border-border/70 bg-background/80 text-foreground hover:border-emerald-500/30 hover:bg-muted/50 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                    }`}
                  >
                    <span className="shrink-0 text-sm leading-none">{c.emoji}</span>
                    <span className="whitespace-nowrap text-xs font-medium leading-tight">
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
            className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:p-5 md:bg-white/85 md:p-6 md:backdrop-blur-xl dark:md:bg-[#141A17]"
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
                  {t("helpAndFeedback")}
                </h2>
              </div>

              <Link
                to="/feedback"
                className="press inline-flex shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/50 px-2.5 py-1 font-sans text-xs font-medium text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-500/10 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:border-emerald-500/40 dark:hover:bg-[#10261B]"
              >
                <span>{t("repliesLabel")}</span>
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <Link
                to="/feedback"
                search={{ type: "share_feedback" }}
                className="press flex h-11 items-center justify-center gap-2 rounded-xl border border-border/70 bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-500/[0.06] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:bg-[#232D28]"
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
                className="press flex h-11 items-center justify-center gap-2 rounded-xl border border-border/70 bg-background/80 px-3 font-sans text-xs font-semibold text-foreground transition-colors hover:border-emerald-500/35 hover:bg-emerald-500/[0.06] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:bg-[#232D28]"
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
              className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-sm dark:bg-[#050807]/80 sm:items-center sm:p-4"
              onClick={() => !saving && setEditing(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Edit profile"
                className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-border bg-background p-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none sm:rounded-[2rem] sm:pb-6"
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

                {/* MOBILE NUMBER — DIRECT VALIDATED INDIAN MOBILE INPUT */}
                <label className="mt-5 block">
                  <span className="font-sans text-xs font-medium text-muted-foreground">
                    {t("mobileNumberLabel")}
                  </span>

                  <div
                    className={`mt-1.5 flex items-center gap-2 rounded-2xl border bg-card px-3 transition-colors focus-within:ring-2 ${
                      showLivePhoneError
                        ? "border-destructive/70 focus-within:ring-destructive/20"
                        : phoneValidation?.valid
                          ? "border-emerald-500/50 focus-within:ring-emerald-500/20"
                          : "border-border focus-within:ring-primary/20"
                    }`}
                  >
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
                        const next = extractIndianPhoneDigits(event.target.value).slice(0, 10);
                        setPhoneDigits(next);
                        setPhoneServerError(null);
                      }}
                      onPaste={(event) => {
                        event.preventDefault();
                        const pasted = event.clipboardData.getData("text");
                        setPhoneDigits(extractIndianPhoneDigits(pasted).slice(0, 10));
                        setPhoneTouched(true);
                        setPhoneServerError(null);
                      }}
                      onBlur={() => setPhoneTouched(true)}
                      placeholder="9823451789"
                      aria-label="10-digit Indian mobile number"
                      aria-invalid={showLivePhoneError}
                      className="h-11 w-full bg-transparent font-sans text-sm font-semibold tabular-nums outline-none"
                    />
                    {phoneValidation?.valid && (
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </div>

                  {showLivePhoneError && livePhoneErrorMessage && (
                    <p className="mt-1.5 font-sans text-xs font-medium text-destructive">
                      {livePhoneErrorMessage}
                    </p>
                  )}
                </label>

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
                    disabled={!canSaveDetails}
                    className="press grad-primary flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl font-sans text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {saving && <Loader2 className="size-4 animate-spin" />}
                    <span>{t("saveChanges")}</span>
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
