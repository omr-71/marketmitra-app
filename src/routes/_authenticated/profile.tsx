import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { Screen, TopBar } from "@/components/app-shell";
import { CardSkeleton, ProfileSkeleton } from "@/components/skeletons";
import { UserAvatar } from "@/components/user-avatar";
import { buildPageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { useLocationContext } from "@/lib/location";
import {
  Crosshair,
  Loader2,
  MapPin,
  PenLine,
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
      description: "Manage your MarketMitra profile and farming location.",
      path: "/profile",
      robots: "noindex, nofollow",
    }),
  component: ProfilePage,
});

function ProfilePage() {
  const { t } = useLang();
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

        <div className="mx-auto w-full max-w-5xl space-y-3.5 px-1 pb-5 pt-2.5 sm:px-5 md:space-y-8 md:pb-10 md:pt-6 lg:space-y-10 lg:pt-8">
          {/* PROFILE HERO */}
          <section
            className="relative overflow-hidden rounded-2xl p-4 text-ink-foreground md:rounded-[2rem] md:p-7 lg:p-10"
            style={{
              backgroundImage: "var(--gradient-ink)",
            }}
          >
            <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-primary/20 blur-[90px]" />

            <div className="relative flex flex-col gap-3.5 md:gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
              <div className="flex min-w-0 items-center gap-3.5 md:gap-5">
                <UserAvatar
                  seed={avatarSeed}
                  name={displayName}
                  className="size-13 rounded-2xl md:size-20 md:rounded-[1.75rem]"
                  textClassName="text-base md:text-2xl"
                />

                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary-glow">
                    {t("marketMitraProfile")}
                  </p>

                  <h1 className="mt-0.5 line-clamp-2 break-words font-display text-lg font-extrabold leading-tight md:mt-1 md:text-3xl lg:text-4xl">
                    {displayName || t("welcomeToMarketMitra")}
                  </h1>

                  <p className="mt-1 flex items-start gap-1.5 text-xs leading-snug text-ink-foreground/70 md:mt-2 md:text-sm">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary-glow" />
                    <span className="min-w-0 break-words">
                      {locationText || t("addFarmingLocation")}
                    </span>
                  </p>
                </div>
              </div>

              <button
                onClick={() => setEditing(true)}
                className="press glass-dark inline-flex h-9.5 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold md:h-11 md:rounded-2xl md:px-5"
              >
                <PenLine className="size-3.5 shrink-0 text-primary-glow" />
                <span>{t("editProfile")}</span>
              </button>
            </div>

            {incomplete && (
              <div className="glass-dark relative mt-4 flex flex-col gap-3 rounded-2xl p-3.5 md:mt-8 md:flex-row md:items-center md:justify-between md:gap-4 md:p-4">
                <div>
                  <p className="text-sm font-bold">
                    {t("completeProfile")}
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-ink-foreground/60">
                    {t("completeProfileBody")}
                  </p>
                </div>

                <button
                  onClick={() => setEditing(true)}
                  className="press inline-flex h-9.5 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground md:h-10"
                >
                  <PenLine className="size-3.5" />
                  {t("completeAction")}
                </button>
              </div>
            )}
          </section>

          {/* YOUR PROFILE */}
          <section>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary md:text-xs">
                {t("yourProfile")}
              </p>

              <h2 className="mt-1 font-display text-xl font-extrabold md:mt-2 md:text-2xl lg:text-3xl">
                {t("yourInformation")}
              </h2>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 md:mt-5 md:gap-4 lg:grid-cols-2">
              {/* NAME */}
              <div className="card-surface hover-lift flex flex-row items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] md:gap-4 md:p-5">
                <div className="flex min-w-0 flex-1 items-center gap-3 md:gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 md:size-12 md:rounded-2xl">
                    <User className="size-4.5 text-primary md:size-5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                      {t("fullName")}
                    </p>

                    <p className="mt-0.5 line-clamp-2 break-words text-sm font-extrabold leading-snug text-foreground md:mt-1">
                      {displayName || t("notAddedYet")}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditing(true)}
                  className="h-8.5 shrink-0 rounded-xl px-3 text-xs font-bold gap-1.5 border-border bg-background hover:bg-muted hover:border-primary/40 transition-all shadow-xs md:h-9"
                >
                  <PenLine className="size-3.5 text-primary" />
                  <span>{t("editAction")}</span>
                </Button>
              </div>

              {/* LOCATION */}
              <div className="card-surface hover-lift flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] md:flex-row md:items-center md:gap-4 md:p-5">
                <div className="flex min-w-0 items-center gap-3 md:gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 md:size-12 md:rounded-2xl">
                    <MapPin className="size-4.5 text-primary md:size-5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                        {t("farmingLocation")}
                      </p>
                      {location && (
                        <span className="shrink-0 rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[9px] font-bold text-muted-foreground">
                          {location.source === "gps" ? t("autoLocation") : t("manualLocation")}
                        </span>
                      )}
                    </div>

                    <p
                      className="mt-0.5 line-clamp-2 break-words text-sm font-extrabold leading-snug text-foreground md:mt-1"
                      title={locationText}
                    >
                      {locationText || t("notAddedYet")}
                    </p>
                  </div>

                  {/* Mobile inline GPS locate button directly alongside the location text */}
                  <button
                    type="button"
                    onClick={() => void detect()}
                    disabled={status === "locating"}
                    className="press grid size-8.5 shrink-0 place-items-center rounded-xl border border-border/80 bg-background text-foreground transition-all hover:border-primary/40 hover:bg-muted disabled:opacity-60 shadow-xs md:hidden"
                    aria-label={t("useMyLocation")}
                    title={t("useMyLocation")}
                  >
                    {status === "locating" ? (
                      <Loader2 className="size-4 animate-spin text-primary" />
                    ) : (
                      <Crosshair className="size-4 text-primary" />
                    )}
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-2 md:justify-end">
                  <button
                    type="button"
                    onClick={() => void detect()}
                    disabled={status === "locating"}
                    className="press hidden size-9 shrink-0 place-items-center rounded-xl border border-border/80 bg-background text-foreground transition-all hover:border-primary/40 hover:bg-muted disabled:opacity-60 shadow-xs md:grid"
                    aria-label={t("useMyLocation")}
                    title={t("useMyLocation")}
                  >
                    {status === "locating" ? (
                      <Loader2 className="size-4 animate-spin text-primary" />
                    ) : (
                      <Crosshair className="size-4 text-primary" />
                    )}
                  </button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setLocationDialogOpen(true)}
                    className="h-8.5 w-full rounded-xl px-3 text-xs font-bold gap-1.5 border-border bg-background hover:bg-muted hover:border-primary/40 transition-all shadow-xs md:h-9 md:w-auto"
                  >
                    <MapPin className="size-3.5 text-primary" />
                    <span>{t("changeLocation")}</span>
                  </Button>
                </div>
              </div>
            </div>
          </section>

          {/* FEEDBACK CENTRE */}
          <Suspense fallback={<CardSkeleton lines={4} />}>
            <LazyFeedbackCentre />
          </Suspense>
        </div>

        {/* CHANGE LOCATION DIALOG (lazy-loaded on demand) */}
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
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                    {t("profile")}
                  </p>

                  <h2 className="mt-1 text-lg font-extrabold">
                    {t("editYourDetails")}
                  </h2>
                </div>

                <button
                  onClick={() => !saving && setEditing(false)}
                  disabled={saving}
                  className="grid size-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground"
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <label className="mt-6 block">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("fullName")}
                </span>

                <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-primary/20">
                  <User className="size-4 text-muted-foreground" />

                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoFocus
                    placeholder={t("addYourName")}
                    className="h-12 w-full bg-transparent text-sm font-semibold outline-none"
                  />
                </div>
              </label>

              <label className="mt-4 block">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("village")}
                </span>

                <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-primary/20">
                  <MapPin className="size-4 text-muted-foreground" />

                  <input
                    value={village}
                    onChange={(event) => setVillage(event.target.value)}
                    placeholder={t("villageOrTown")}
                    className="h-12 w-full bg-transparent text-sm font-semibold outline-none"
                  />
                </div>
              </label>

              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {t("preciseLocationHint")}
              </p>

              <div className="mt-6 flex gap-2">
                <button
                  onClick={() => setEditing(false)}
                  disabled={saving}
                  className="press h-12 flex-1 rounded-2xl border border-border bg-card text-sm font-bold disabled:opacity-50"
                >
                  {t("cancel")}
                </button>

                <button
                  onClick={saveDetails}
                  disabled={saving}
                  className="press grad-primary flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-bold text-primary-foreground disabled:opacity-50"
                >
                  {saving && (
                    <Loader2 className="size-4 animate-spin" />
                  )}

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