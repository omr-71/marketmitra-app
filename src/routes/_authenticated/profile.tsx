import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { CardSkeleton, ProfileSkeleton } from "@/components/skeletons";
import { UserAvatar } from "@/components/user-avatar";
import { buildPageHead } from "@/lib/seo";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { useLocationContext } from "@/lib/location";
import { crops } from "@/lib/crops";
import { ensureApkNotificationSync, isNativeAndroidApp } from "@/lib/native-notifications";
import { readDeviceAlertPreferences } from "@/lib/web-push";
import {
  Check,
  Crosshair,
  Loader2,
  MapPin,
  PenLine,
  Sprout,
  User,
} from "lucide-react";

const LazyFeedbackCentre = lazy(() =>
  import("@/components/feedback-centre").then((mod) => ({
    default: mod.FeedbackCentre,
  })),
);

const LazyLocationDialog = lazy(() =>
  import("@/components/location-dialog").then((mod) => ({
    default: mod.LocationDialog,
  })),
);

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

  const [editing, setEditing] = useState(false);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [village, setVillage] = useState("");
  const [saving, setSaving] = useState(false);

  const displayName = profile.full_name?.trim() || "";
  const avatarSeed = [user?.id, displayName].filter(Boolean).join(":");
  const saved = useMemo(() => profile.saved_crops ?? [], [profile.saved_crops]);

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

  useEffect(() => {
    if (!editing) return;

    setName(profile.full_name ?? "");
    setVillage(profile.village ?? "");
  }, [editing, profile.full_name, profile.village]);

  const saveDetails = async () => {
    setSaving(true);

    try {
      await updateProfile({
        full_name: name.trim(),
        village: village.trim() || null,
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
          {/* PROFILE HERO (Single source of truth for Name + Location) */}
          <section
            className="relative overflow-hidden rounded-3xl p-5 text-ink-foreground shadow-[0_12px_32px_rgba(15,23,42,0.14)] md:p-7"
            style={{
              backgroundImage: "var(--gradient-ink)",
            }}
          >
            <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-primary/20 blur-[90px]" />

            <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 items-center gap-3.5 md:gap-4">
                <UserAvatar
                  seed={avatarSeed}
                  name={displayName}
                  className="size-14 rounded-2xl md:size-18 md:rounded-3xl"
                  textClassName="text-lg md:text-2xl"
                />

                <div className="min-w-0 flex-1">
                  <h1 className="line-clamp-2 break-words font-display text-xl font-extrabold leading-tight md:text-3xl">
                    {displayName || t("welcomeToMarketMitra")}
                  </h1>

                  <p className="mt-1 flex items-start gap-1.5 font-sans text-xs font-medium leading-snug text-ink-foreground/75 md:text-sm">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary-glow" />
                    <span className="min-w-0 break-words">
                      {locationText || t("addFarmingLocation")}
                    </span>
                  </p>
                </div>
              </div>

              {/* Clean direct actions: Edit Name, Change Location, GPS Detect */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="press glass-dark inline-flex h-9.5 flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 font-sans text-xs font-semibold md:h-10 md:flex-none md:px-4"
                >
                  <PenLine className="size-3.5 shrink-0 text-primary-glow" />
                  <span>{t("editProfile")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLocationDialogOpen(true)}
                  className="press glass-dark inline-flex h-9.5 flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 font-sans text-xs font-semibold md:h-10 md:flex-none md:px-4"
                >
                  <MapPin className="size-3.5 shrink-0 text-primary-glow" />
                  <span>{t("changeLocation")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void detect()}
                  disabled={status === "locating"}
                  className="press glass-dark grid size-9.5 shrink-0 place-items-center rounded-xl disabled:opacity-60 md:size-10"
                  aria-label={t("useMyLocation")}
                  title={t("useMyLocation")}
                >
                  {status === "locating" ? (
                    <Loader2 className="size-4 animate-spin text-primary-glow" />
                  ) : (
                    <Crosshair className="size-4 text-primary-glow" />
                  )}
                </button>
              </div>
            </div>

            {incomplete && (
              <div className="glass-dark relative mt-4 flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="font-sans text-xs font-medium leading-relaxed text-ink-foreground/85">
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

          {/* SAVED CROPS (Moved from Settings into Profile) */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_28px_rgba(0,0,0,0.3)] md:bg-white/85 md:p-6 md:backdrop-blur-xl dark:md:bg-card/85">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Sprout className="size-4.5" />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold tracking-tight text-foreground sm:text-lg">
                    {t("savedCrops")}
                  </h2>
                </div>
              </div>

              <span className="inline-flex shrink-0 items-center rounded-full border border-border/60 bg-muted/60 px-2.5 py-0.5 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                {saved.length} {saved.length === 1 ? t("savedCropSingular") : t("savedCropPlural")}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {crops.map((c) => {
                const active = saved.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCrop(c.id)}
                    className={`press inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-sans text-xs font-medium transition-all ${
                      active
                        ? "border-primary/40 bg-primary/10 text-primary shadow-2xs"
                        : "border-border/70 bg-background/80 text-foreground hover:border-primary/30 hover:bg-muted/50 dark:bg-background/40"
                    }`}
                  >
                    <span className="text-sm leading-none">{c.emoji}</span>
                    <span>{c.name[lang]}</span>
                    {active && <Check className="size-3.5 text-primary" strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* FEEDBACK / HELP */}
          <Suspense fallback={<CardSkeleton lines={3} />}>
            <LazyFeedbackCentre />
          </Suspense>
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

        {/* EDIT PROFILE SHEET */}
        {editing && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center"
            onClick={() => !saving && setEditing(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Edit profile"
              className="w-full max-w-md rounded-t-[2rem] border border-border bg-background p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[2rem]"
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

              <label className="mt-4 block">
                <span className="font-sans text-xs font-medium text-muted-foreground">
                  {t("village")}
                </span>

                <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-primary/20">
                  <MapPin className="size-4 text-muted-foreground" />

                  <input
                    value={village}
                    onChange={(event) => setVillage(event.target.value)}
                    placeholder={t("villageOrTown")}
                    className="h-11 w-full bg-transparent font-sans text-sm font-semibold outline-none"
                  />
                </div>
              </label>

              <div className="mt-6 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  disabled={saving}
                  className="press h-11 flex-1 rounded-2xl border border-border bg-card font-sans text-sm font-semibold disabled:opacity-50"
                >
                  {t("cancel")}
                </button>

                <button
                  type="button"
                  onClick={saveDetails}
                  disabled={saving}
                  className="press grad-primary flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl font-sans text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  {t("save")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Screen>
  );
}
