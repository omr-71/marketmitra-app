import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { reverseGeocode } from "./weather.functions";
import { geocodePlace } from "./geocode";
import { normalizeIndianPlaceName } from "./place-normalize";
import { useSession } from "./session";

export type FarmLocation = {
  state: string;
  district: string;
  city: string;
  place: string;
  latitude: number | null;
  longitude: number | null;
  /** "gps" = detected from the device, "manual" = typed by the farmer. */
  source: "gps" | "manual";
  updatedAt: string;
};

type Ctx = {
  location: FarmLocation | null;
  status: "idle" | "locating" | "ready" | "denied" | "error";
  error: string | null;
  detect: () => Promise<void>;
  setManual: (next: {
    state: string;
    district: string;
    city?: string;
    village?: string;
    taluka?: string;
    latitude?: number | null;
    longitude?: number | null;
  }) => Promise<void>;
};

const STORAGE_KEY = "mm-location";
/** Re-read GPS when the saved fix is older than this. */
const STALE_MS = 20 * 60 * 1000;

const LocationContext = createContext<Ctx>({
  location: null,
  status: "idle",
  error: null,
  detect: async () => {},
  setManual: async () => {},
});

function normalize(raw: unknown): FarmLocation | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<FarmLocation>;
  if (!value.state && !value.district && !value.city) return null;
  const state = normalizeIndianPlaceName(value.state ?? "");
  const district = normalizeIndianPlaceName(value.district ?? "");
  const city = normalizeIndianPlaceName(value.city ?? "");
  const place = normalizeIndianPlaceName(
    value.place ?? value.city ?? value.district ?? value.state ?? "",
  );
  return {
    state,
    district,
    city,
    place,
    latitude: typeof value.latitude === "number" ? value.latitude : null,
    longitude: typeof value.longitude === "number" ? value.longitude : null,
    source: value.source === "manual" ? "manual" : "gps",
    updatedAt: value.updatedAt ?? new Date(0).toISOString(),
  };
}

function readSavedLocation(): FarmLocation | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage may be unavailable in private browsing.
    }
    return null;
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const { profile, loading: profileLoading, updateProfile } = useSession();
  const [location, setLocation] = useState<FarmLocation | null>(null);
  const [status, setStatus] = useState<Ctx["status"]>("idle");
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locationRef = useRef<FarmLocation | null>(null);
  const detectGenRef = useRef(0);

  locationRef.current = location;

  // Hydrate saved location after mount so SSR and initial client render match deterministically.
  useEffect(() => {
    const saved = readSavedLocation();
    if (saved) {
      locationRef.current = saved;
      setLocation(saved);
      setStatus("ready");
      setError(null);
    }
    setHydrated(true);
  }, []);

  // Fall back to whatever the profile already knows, and cancel any pending auto-GPS attempt.
  useEffect(() => {
    if (!profile.state && !profile.district && !profile.village) return;
    setLocation((current) => {
      if (current) return current;
      const fromProfile: FarmLocation = {
        state: normalizeIndianPlaceName(profile.state ?? ""),
        district: normalizeIndianPlaceName(profile.district ?? ""),
        city: normalizeIndianPlaceName(profile.village ?? ""),
        place: normalizeIndianPlaceName(profile.village || profile.district || profile.state || ""),
        latitude: profile.latitude ?? null,
        longitude: profile.longitude ?? null,
        source: "manual",
        updatedAt: new Date().toISOString(),
      };
      detectGenRef.current += 1;
      locationRef.current = fromProfile;
      setStatus("ready");
      setError(null);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fromProfile));
      } catch {
        /* storage may be unavailable in private mode */
      }
      return fromProfile;
    });
  }, [profile]);

  const persist = useCallback(
    (next: FarmLocation) => {
      locationRef.current = next;
      setLocation(next);
      setStatus("ready");
      setError(null);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage may be unavailable in private mode */
      }
      void updateProfile({
        state: next.state,
        district: next.district,
        village: next.city || null,
        latitude: next.latitude,
        longitude: next.longitude,
      }).catch((cause: unknown) => console.error("Unable to save the farm location", cause));
    },
    [updateProfile],
  );

  const runDetect = useCallback(
    async (automatic: boolean) => {
      // Never auto-run GPS when a manual or saved location already exists.
      if (automatic && locationRef.current) return;

      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        if (!automatic) {
          setStatus("error");
          setError("This device cannot share its location. Enter your city and district instead.");
        }
        return;
      }
      if (typeof window !== "undefined" && !window.isSecureContext) {
        if (!automatic) {
          setStatus("error");
          setError(
            "Auto-location isn't available on this connection. Choose your village or district manually below.",
          );
        }
        return;
      }

      const gen = ++detectGenRef.current;
      setStatus("locating");
      setError(null);

      const getPosition = (options: PositionOptions) =>
        new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, options);
        });

      try {
        let position: GeolocationPosition;
        try {
          // Try a precise fix first; fall back to a faster, cached, coarse fix.
          position = await getPosition({
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 60000,
          });
        } catch (firstError) {
          if ((firstError as GeolocationPositionError)?.code === 1) throw firstError;
          if (gen !== detectGenRef.current) return;
          if (automatic && locationRef.current?.source === "manual") return;
          position = await getPosition({
            enableHighAccuracy: false,
            timeout: 15000,
            maximumAge: 300000,
          });
        }

        if (gen !== detectGenRef.current) return;
        if (automatic && locationRef.current?.source === "manual") return;

        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const place = await reverseGeocode({ data: { latitude, longitude } });

        if (gen !== detectGenRef.current) return;
        if (automatic && locationRef.current?.source === "manual") return;

        persist({
          state: place?.state ?? "",
          district: place?.district ?? "",
          city: place?.name ?? "",
          place: place?.name || place?.district || "Current location",
          latitude,
          longitude,
          source: "gps",
          updatedAt: new Date().toISOString(),
        });
        if (!place) {
          setError(
            "We found your location, but could not match the place name. Weather still works; add your district manually if needed.",
          );
        }
      } catch (err) {
        // Ignore stale or automatic failures once a manual/saved location is present.
        if (gen !== detectGenRef.current) return;
        if (automatic && locationRef.current) {
          setStatus("ready");
          setError(null);
          return;
        }
        const code = (err as GeolocationPositionError)?.code;
        setStatus(code === 1 ? "denied" : "error");
        setError(
          code === 1
            ? "Location permission is blocked. Allow location in your browser settings, or enter your city, district and state below — it works without GPS."
            : code === 3
              ? "Location is taking too long. Move to an open area and try again, or enter your city, district and state below."
              : "Could not read your location right now. Try again, or enter your city, district and state below.",
        );
      }
    },
    [persist],
  );

  const detect = useCallback(() => runDetect(false), [runDetect]);

  const setManual = useCallback(
    async (next: {
      state: string;
      district: string;
      city?: string;
      village?: string;
      taluka?: string;
      latitude?: number | null;
      longitude?: number | null;
    }) => {
      // Invalidate any in-flight GPS lookup so its late timeout cannot show an error banner.
      detectGenRef.current += 1;
      const village = next.village?.trim() ?? "";
      const taluka = next.taluka?.trim() ?? "";
      const city = next.city?.trim() ?? "";
      const primaryPlace = village || taluka || city;
      const displayPlace = [village, taluka || city, next.district]
        .filter((part, index, all) => Boolean(part) && all.indexOf(part) === index)
        .join(", ");

      setStatus("locating");
      setError(null);

      const hasExactCoords =
        typeof next.latitude === "number" &&
        Number.isFinite(next.latitude) &&
        typeof next.longitude === "number" &&
        Number.isFinite(next.longitude);

      const hit = hasExactCoords
        ? null
        : await geocodePlace({
            city: primaryPlace,
            taluka,
            district: next.district,
            state: next.state,
          });

      const resolvedLat = hasExactCoords ? next.latitude! : (hit?.latitude ?? null);
      const resolvedLon = hasExactCoords ? next.longitude! : (hit?.longitude ?? null);

      persist({
        state: next.state || hit?.state || "",
        district: next.district || hit?.district || "",
        city: primaryPlace,
        place: displayPlace || primaryPlace || next.district || next.state,
        latitude: resolvedLat,
        longitude: resolvedLon,
        source: "manual",
        updatedAt: new Date().toISOString(),
      });
      if (resolvedLat === null || resolvedLon === null) {
        setError(
          "Saved, but we could not pinpoint that exact place for weather coordinates. District-level weather will be used.",
        );
      }
    },
    [persist],
  );

  // First load: wait for profile hydration and ONLY ask GPS when the farmer has no saved location at all.
  const autoTried = useRef(false);
  useEffect(() => {
    if (!hydrated || profileLoading || autoTried.current) return;
    const hasSavedProfileLocation = Boolean(profile.state || profile.district || profile.village);
    if (location || hasSavedProfileLocation || status !== "idle") {
      autoTried.current = true;
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    autoTried.current = true;
    if (!("permissions" in navigator)) {
      void runDetect(true);
      return;
    }
    void navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((result) => {
        if (result.state !== "denied" && !locationRef.current) {
          void runDetect(true);
        }
      })
      .catch(() => {});
  }, [
    hydrated,
    profileLoading,
    profile.state,
    profile.district,
    profile.village,
    location,
    status,
    runDetect,
  ]);

  // Keep an automatic (GPS) location fresh when the farmer returns to the app.
  useEffect(() => {
    if (!location || location.source !== "gps") return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - new Date(location.updatedAt).getTime() < STALE_MS) return;
      void runDetect(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [location, runDetect]);

  const value = useMemo(
    () => ({ location, status, error, detect, setManual }),
    [location, status, error, detect, setManual],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export const useLocationContext = () => useContext(LocationContext);
