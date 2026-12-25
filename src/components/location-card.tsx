import { lazy, memo, Suspense, useState } from "react";
import { MapPin, Crosshair, Loader2 } from "lucide-react";
import { useLocationContext } from "@/lib/location";
import { useLang } from "@/lib/i18n";
import { localizeLocationLine } from "@/lib/market-locale";
import { Button } from "@/components/ui/button";

const LazyLocationDialog = lazy(() =>
  import("./location-dialog").then((mod) => ({
    default: mod.LocationDialog,
  })),
);

const CHANGE_SHORT: Record<"en" | "mr" | "hi", string> = {
  en: "Change",
  mr: "बदला",
  hi: "बदलें",
};

export const LocationCard = memo(function LocationCard({
  className = "",
  compact = false,
  prefixLabel,
}: {
  className?: string;
  /** Single-row compact horizontal pill card used on `/crops` to keep more crop rows above the fold. */
  compact?: boolean;
  /** Optional prefix (e.g. "Near") so farmers clearly distinguish their village from the winning mandi. */
  prefixLabel?: string;
}) {
  const { t, lang } = useLang();
  const { location, status, error, detect, setManual } = useLocationContext();
  const [dialogOpen, setDialogOpen] = useState(false);

  // Format primary place (city / village / place) and secondary line (district, state)
  const localized = location
    ? localizeLocationLine(
        {
          place: location.city || location.place || location.district,
          district: location.district,
          state: location.state,
        },
        lang,
      )
    : null;
  const primaryPlace = localized?.primary || t("locationNeeded");
  const subPlace = localized?.secondary || "";

  if (compact) {
    return (
      <div
        className={`rounded-2xl border border-black/[0.06] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-[#141916] dark:shadow-none ${className}`}
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#059669]/12 text-[#059669] dark:bg-[#10B981]/16 dark:text-[#34D399]">
            <MapPin className="size-4.5" strokeWidth={2.2} />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <p
                className="truncate text-[14.5px] font-bold leading-snug text-foreground"
                title={primaryPlace}
              >
                {location && prefixLabel ? `${prefixLabel} ${primaryPlace}` : primaryPlace}
              </p>
              {location && (
                <span className="shrink-0 rounded-md bg-muted/80 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-muted-foreground dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                  {location.source === "gps" ? t("autoLocation") : t("manualLocation")}
                </span>
              )}
            </div>
            {subPlace ? (
              <p className="truncate text-[11.5px] font-medium leading-tight text-muted-foreground">
                {subPlace}
              </p>
            ) : !location ? (
              <p className="truncate text-[11.5px] text-muted-foreground">
                {t("tapChooseLocation")}
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="press h-8 rounded-full border border-border/80 bg-background px-3 text-[12px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-muted dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3]"
            >
              {location ? CHANGE_SHORT[lang] : t("enterLocationShort")}
            </button>
            <button
              type="button"
              onClick={() => void detect()}
              disabled={status === "locating"}
              className="press grid size-9 shrink-0 place-items-center rounded-full border border-border/70 bg-background text-foreground transition-colors hover:border-primary/40 hover:bg-muted disabled:opacity-60 dark:border-white/10 dark:bg-[#1C2420]"
              aria-label={t("useMyLocation")}
              title="Auto-detect current GPS location"
            >
              {status === "locating" ? (
                <Loader2 className="size-4 animate-spin text-primary" />
              ) : (
                <Crosshair className="size-4 text-primary" />
              )}
            </button>
          </div>
        </div>
        {error && (
          <p className="mt-1.5 text-[11px] font-medium leading-tight text-destructive">{error}</p>
        )}
        {dialogOpen && (
          <Suspense fallback={null}>
            <LazyLocationDialog
              open={dialogOpen}
              onOpenChange={setDialogOpen}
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
              }}
            />
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <div
      className={`group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07),0_2px_4px_-1px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.08),0_4px_6px_-2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none dark:hover:shadow-none md:p-6 ${className}`}
    >
      <div>
        {/* Top Header Row: Label & Source Badge + Dedicated GPS Refresh Icon */}
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2 md:pb-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              {t("yourLocation")}
            </span>
            {location && (
              <span className="inline-flex items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none tracking-normal text-muted-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
                {location.source === "gps" ? t("autoLocation") : t("manualLocation")}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void detect()}
            disabled={status === "locating"}
            className="press grid size-8 shrink-0 place-items-center rounded-xl border border-border/70 bg-background text-foreground transition-all duration-200 hover:border-primary/40 hover:bg-muted disabled:opacity-60 shadow-sm dark:border-white/10 dark:bg-[#1C2420] dark:shadow-none"
            aria-label={t("useMyLocation")}
            title="Auto-detect current GPS location"
          >
            {status === "locating" ? (
              <Loader2 className="size-4 animate-spin text-primary" />
            ) : (
              <Crosshair className="size-4 text-primary" />
            )}
          </button>
        </div>

        {/* Middle Row: Prominent, comfortable location text */}
        <div className="mt-2.5 flex items-start gap-2.5 md:mt-4 md:gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary mt-0.5 shadow-sm md:size-10">
            <MapPin className="size-4.5 md:size-5" />
          </span>

          <div className="min-w-0 flex-1">
            <p
              className="line-clamp-2 break-words text-base font-black leading-snug tracking-tight text-foreground sm:text-lg"
              title={primaryPlace}
            >
              {primaryPlace}
            </p>
            {subPlace ? (
              <p
                className="mt-0.5 line-clamp-2 break-words text-xs font-semibold leading-snug text-muted-foreground"
                title={subPlace}
              >
                {subPlace}
              </p>
            ) : !location ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">{t("tapChooseLocation")}</p>
            ) : null}
          </div>
        </div>

        {error && (
          <p className="mt-2.5 text-[11px] font-medium text-destructive leading-tight md:mt-3">
            {error}
          </p>
        )}
      </div>

      {/* Bottom Row: Clear, properly sized action button */}
      <div className="mt-3 border-t border-border/60 pt-2.5 md:mt-5 md:pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDialogOpen(true)}
          className="w-full h-9 rounded-xl text-xs font-bold gap-1.5 border-border bg-background hover:bg-muted hover:border-primary/40 transition-all shadow-sm dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:shadow-none dark:hover:bg-[#232D28]"
        >
          <MapPin className="size-3.5 text-primary" />
          <span>{location ? t("changeLocation") : t("enterLocationShort")}</span>
        </Button>
      </div>

      {/* Cascading Hierarchical Selection Modal (lazy-loaded on demand) */}
      {dialogOpen && (
        <Suspense fallback={null}>
          <LazyLocationDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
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
            }}
          />
        </Suspense>
      )}
    </div>
  );
});
