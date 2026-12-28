import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  Crosshair,
  ExternalLink,
  MapPin,
  Search,
  Sparkles,
  X,
} from "lucide-react";

import type { Lang } from "@/lib/crops";
import type { FarmActionTile } from "@/lib/farm-insights";
import type { FarmLocation } from "@/lib/location";

export type WeatherSkyTheme = "day" | "sunset" | "night" | "rain" | "pearl";
export type WeatherSkyPreference = "auto" | WeatherSkyTheme;
export type ActiveWeatherSheet = null | "locations" | "crop" | "work" | "imd";

const DISMISS_PX = 96;
const DISMISS_VEL = 0.52;

function openValidatedExternalUrl(url: string): void {
  if (typeof window === "undefined") return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
    const win = window.open(parsed.toString(), "_blank", "noopener,noreferrer");
    if (!win) {
      window.location.assign(parsed.toString());
    }
  } catch {
    // Ignore malformed URL
  }
}

function SolidSheetFrame({
  open,
  title,
  activeSky,
  lang,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  activeSky: WeatherSkyTheme;
  lang: Lang;
  onClose: () => void;
  children: ReactNode;
}) {
  const [entered, setEntered] = useState(false);
  const sheetRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number;
    startY: number;
    startTime: number;
  }>({ active: false, dragging: false, pointerId: -1, startY: 0, startTime: 0 });

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const rafId = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(rafId);
  }, [open]);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = {
      active: true,
      dragging: false,
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: performance.now(),
    };
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const dy = e.clientY - st.startY;
    if (dy <= 0) {
      if (st.dragging && sheetRef.current) {
        sheetRef.current.style.transform = "";
      }
      return;
    }
    if (!st.dragging && dy > 6) {
      st.dragging = true;
      sheetRef.current?.classList.add("dragging");
    }
    if (dy > 6 && sheetRef.current) {
      sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
    }
  }, []);

  const endDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const st = dragRef.current;
      if (!st.active || st.pointerId !== e.pointerId) return;
      const dy = Math.max(0, e.clientY - st.startY);
      const dt = Math.max(1, performance.now() - st.startTime);
      st.active = false;
      st.dragging = false;
      st.pointerId = -1;
      if (sheetRef.current) {
        sheetRef.current.classList.remove("dragging");
        sheetRef.current.style.transform = "";
      }
      if (!cancelled && (dy >= DISMISS_PX || (dy > 40 && dy / dt >= DISMISS_VEL))) {
        onClose();
      }
    },
    [onClose],
  );

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="mm-weather-portal" data-sky={activeSky} data-lang={lang}>
      <div aria-hidden="true" className={`scrim${entered ? " open" : ""}`} onClick={onClose} />
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sheet${entered ? " open" : ""}`}
      >
        <div
          className="grab"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endDrag(e, false)}
          onPointerCancel={(e) => endDrag(e, true)}
        >
          <div className="grab-pill" />
        </div>
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="sheet-close">
            <X className="size-4" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </section>
    </div>,
    document.body,
  );
}

export function WeatherSheets({
  activeSheet,
  activeSky,
  skyPref,
  lang,
  currentLocation,
  recentLocations,
  cropOptions,
  selectedCrop,
  readinessTiles,
  nextBestWindow,
  severeBanner,
  onClose,
  onSelectSky,
  onDetectGps,
  onOpenLocationSearch,
  onSelectRecentLocation,
  onSelectCrop,
  labels,
}: {
  activeSheet: ActiveWeatherSheet;
  activeSky: WeatherSkyTheme;
  skyPref: WeatherSkyPreference;
  lang: Lang;
  currentLocation: FarmLocation | null;
  recentLocations: readonly FarmLocation[];
  cropOptions: ReadonlyArray<{ id: string; label: Record<Lang, string> }>;
  selectedCrop: string;
  readinessTiles: readonly FarmActionTile[];
  nextBestWindow: string | null;
  severeBanner: string | null;
  onClose: () => void;
  onSelectSky: (pref: WeatherSkyPreference) => void;
  onDetectGps: () => void;
  onOpenLocationSearch: () => void;
  onSelectRecentLocation: (loc: FarmLocation) => void;
  onSelectCrop: (cropId: string) => void;
  labels: {
    locationsTitle: string;
    skyThemeHeading: string;
    skyAuto: string;
    skyDay: string;
    skySunset: string;
    skyNight: string;
    skyRain: string;
    skyPearl: string;
    useGps: string;
    searchPlace: string;
    recentPlaces: string;
    cropSheetTitle: string;
    workSheetTitle: string;
    nextBestPrefix: string;
    imdSheetTitle: string;
    imdNormalNote: string;
    openImdBtn: string;
  };
}) {
  const skyOptions: ReadonlyArray<{ id: WeatherSkyPreference; label: string }> = [
    { id: "auto", label: labels.skyAuto },
    { id: "day", label: labels.skyDay },
    { id: "sunset", label: labels.skySunset },
    { id: "night", label: labels.skyNight },
    { id: "rain", label: labels.skyRain },
    { id: "pearl", label: labels.skyPearl },
  ];

  return (
    <>
      <SolidSheetFrame
        open={activeSheet === "locations"}
        title={labels.locationsTitle}
        activeSky={activeSky}
        lang={lang}
        onClose={onClose}
      >
        <div className="sheet-card">
          <div className="sheet-section-lbl">{labels.skyThemeHeading}</div>
          <div className="sky-grid">
            {skyOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectSky(opt.id)}
                className={`sky-chip${skyPref === opt.id ? " active" : ""}`}
              >
                {opt.id === "auto" && <Sparkles className="size-3" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onDetectGps();
            }}
            className="sheet-btn-primary"
          >
            <Crosshair className="size-4" />
            <span>{labels.useGps}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLocationSearch();
            }}
            className="sheet-list-row"
          >
            <span className="flex items-center gap-2">
              <Search className="size-4 opacity-70" />
              <span>{labels.searchPlace}</span>
            </span>
          </button>
        </div>

        {recentLocations.length > 0 && (
          <div>
            <div className="sheet-section-lbl">{labels.recentPlaces}</div>
            <div className="flex flex-col gap-2">
              {recentLocations.map((loc) => {
                const key = `${loc.place}-${loc.district}-${loc.state}`;
                const isCurrent =
                  currentLocation?.place === loc.place &&
                  currentLocation?.district === loc.district;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onSelectRecentLocation(loc);
                      onClose();
                    }}
                    className={`sheet-list-row${isCurrent ? " active" : ""}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin className="size-4 shrink-0 opacity-70" />
                      <span className="truncate">
                        {loc.city || loc.place || loc.district}
                        {loc.district && loc.district !== (loc.city || loc.place)
                          ? `, ${loc.district}`
                          : ""}
                      </span>
                    </span>
                    {isCurrent && (
                      <Check className="size-4 shrink-0" style={{ color: "var(--sheet-accent)" }} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </SolidSheetFrame>

      <SolidSheetFrame
        open={activeSheet === "crop"}
        title={labels.cropSheetTitle}
        activeSky={activeSky}
        lang={lang}
        onClose={onClose}
      >
        <div className="grid grid-cols-2 gap-2">
          {cropOptions.map((crop) => {
            const active = crop.id === selectedCrop;
            return (
              <button
                key={crop.id}
                type="button"
                onClick={() => {
                  onSelectCrop(crop.id);
                  onClose();
                }}
                className={`sheet-list-row${active ? " active" : ""}`}
              >
                <span className="truncate">{crop.label[lang]}</span>
                {active && (
                  <Check className="size-4 shrink-0" style={{ color: "var(--sheet-accent)" }} />
                )}
              </button>
            );
          })}
        </div>
      </SolidSheetFrame>

      <SolidSheetFrame
        open={activeSheet === "work"}
        title={labels.workSheetTitle}
        activeSky={activeSky}
        lang={lang}
        onClose={onClose}
      >
        {nextBestWindow && (
          <div className="sheet-card">
            <div className="sheet-section-lbl">{labels.nextBestPrefix}</div>
            <div className="text-[14px] font-bold" style={{ color: "var(--sheet-accent)" }}>
              {nextBestWindow}
            </div>
          </div>
        )}
        {readinessTiles.map((tile) => (
          <div key={tile.id} className="sheet-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold">{tile.title}</span>
              <span className="text-[12.5px] font-bold" style={{ color: "var(--sheet-accent)" }}>
                {tile.status}
              </span>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: "var(--sheet-mut)" }}>
              {tile.detail}
            </p>
            {tile.bestWindow && (
              <p
                className="mt-1.5 text-[12px] font-semibold"
                style={{ color: "var(--sheet-accent)" }}
              >
                {labels.nextBestPrefix}: {tile.bestWindow}
              </p>
            )}
          </div>
        ))}
      </SolidSheetFrame>

      <SolidSheetFrame
        open={activeSheet === "imd"}
        title={labels.imdSheetTitle}
        activeSky={activeSky}
        lang={lang}
        onClose={onClose}
      >
        <div className="sheet-card flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-500" />
          <p className="text-[13.5px] leading-relaxed">{severeBanner || labels.imdNormalNote}</p>
        </div>
        <button
          type="button"
          onClick={() => openValidatedExternalUrl("https://mausam.imd.gov.in/")}
          className="sheet-btn-primary"
        >
          <span>{labels.openImdBtn}</span>
          <ExternalLink className="size-4" />
        </button>
      </SolidSheetFrame>
    </>
  );
}
