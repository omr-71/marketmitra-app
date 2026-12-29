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
import { Capacitor } from "@capacitor/core";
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
/** Stage 1 warm-start cache validity window (24 hours). */
const WARM_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Throttle automatic background/foreground refreshes to max once per 5 minutes. */
const REFRESH_THROTTLE_MS = 5 * 60 * 1000;
/** Reverse-geocode timeout per attempt (6s, with 1 automatic retry). */
const REVERSE_GEOCODE_TIMEOUT_MS = 6000;
/** Background refinement watch window when initial fix is coarse (> 500m). */
const REFINE_COARSE_THRESHOLD_M = 500;
const REFINE_TARGET_ACCURACY_M = 150;
const REFINE_WINDOW_MS = 6000;

type GeoFix = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

type NativeGeoPlugin = {
  checkPermissions?: () => Promise<{ location?: string; coarseLocation?: string }>;
  requestPermissions?: () => Promise<{ location?: string; coarseLocation?: string }>;
  getCurrentPosition?: (options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }) => Promise<{ coords: { latitude: number; longitude: number; accuracy?: number } }>;
};

const LocationContext = createContext<Ctx>({
  location: null,
  status: "idle",
  error: null,
  detect: async () => {},
  setManual: async () => {},
});

function isValidCoords(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function getNativeGeoPlugin(): NativeGeoPlugin | null {
  if (typeof window === "undefined") return null;
  try {
    if (!Capacitor.isNativePlatform()) return null;
    const cap = (window as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
    const plugin = cap?.Plugins?.["Geolocation"] as NativeGeoPlugin | undefined;
    return plugin && typeof plugin.getCurrentPosition === "function" ? plugin : null;
  } catch {
    return null;
  }
}

function normalize(raw: unknown): FarmLocation | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<FarmLocation>;
  const hasCoords = isValidCoords(value.latitude, value.longitude);
  if (!value.state && !value.district && !value.city && !hasCoords) return null;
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
    latitude: hasCoords ? (value.latitude as number) : null,
    longitude: hasCoords ? (value.longitude as number) : null,
    source: value.source === "manual" ? "manual" : "gps",
    updatedAt: value.updatedAt ?? new Date(0).toISOString(),
  };
}

function readSavedLocation(): FarmLocation | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = normalize(JSON.parse(raw));
    if (!parsed) return null;
    // Stage 1: Warm start from cached GPS only if < 24h old (manual selections always stay valid)
    if (parsed.source === "gps") {
      const ageMs = Date.now() - Date.parse(parsed.updatedAt);
      if (!Number.isFinite(ageMs) || ageMs > WARM_CACHE_MAX_AGE_MS) {
        return null;
      }
    }
    return parsed;
  } catch {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage may be unavailable in private browsing.
    }
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function reverseGeocodeWithRetry(latitude: number, longitude: number) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await withTimeout(
        reverseGeocode({ data: { latitude, longitude } }),
        REVERSE_GEOCODE_TIMEOUT_MS,
      );
      if (result) return result;
    } catch {
      // Retry once after a brief backoff
      if (attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 400));
      }
    }
  }
  return null;
}

async function readWebPosition(options: PositionOptions): Promise<GeoFix> {
  return new Promise<GeoFix>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
        }),
      reject,
      options,
    );
  });
}

async function readUnifiedPosition(options: {
  enableHighAccuracy: boolean;
  timeout: number;
  maximumAge: number;
}): Promise<GeoFix> {
  const nativeGeo = getNativeGeoPlugin();
  if (nativeGeo?.getCurrentPosition) {
    if (nativeGeo.checkPermissions) {
      const perms = await nativeGeo.checkPermissions().catch(() => null);
      const state = perms?.location ?? perms?.coarseLocation;
      if (state === "denied") {
        const deniedErr = new Error("Location permission denied") as Error & { code: number };
        deniedErr.code = 1;
        throw deniedErr;
      }
      if (state !== "granted" && nativeGeo.requestPermissions) {
        const req = await nativeGeo.requestPermissions().catch(() => null);
        const reqState = req?.location ?? req?.coarseLocation;
        if (reqState === "denied") {
          const deniedErr = new Error("Location permission denied") as Error & { code: number };
          deniedErr.code = 1;
          throw deniedErr;
        }
      }
    }
    const pos = await nativeGeo.getCurrentPosition(options);
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy:
        typeof pos.coords.accuracy === "number" && Number.isFinite(pos.coords.accuracy)
          ? pos.coords.accuracy
          : null,
    };
  }

  return readWebPosition(options);
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const { profile, loading: profileLoading, updateProfile } = useSession();
  const [location, setLocation] = useState<FarmLocation | null>(null);
  const [status, setStatus] = useState<Ctx["status"]>("idle");
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locationRef = useRef<FarmLocation | null>(null);
  const detectGenRef = useRef(0);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const lastAutoAttemptRef = useRef<number>(0);
  const refineWatchIdRef = useRef<number | null>(null);
  const refineTimerRef = useRef<number | null>(null);

  locationRef.current = location;

  const stopRefinementWatch = useCallback(() => {
    if (refineTimerRef.current !== null) {
      window.clearTimeout(refineTimerRef.current);
      refineTimerRef.current = null;
    }
    if (
      refineWatchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      "geolocation" in navigator
    ) {
      try {
        navigator.geolocation.clearWatch(refineWatchIdRef.current);
      } catch {
        // ignore
      }
      refineWatchIdRef.current = null;
    }
  }, []);

  useEffect(() => stopRefinementWatch, [stopRefinementWatch]);

  // Stage 1: Instant warm start from localStorage (< 24h) after mount.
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

  // Hydrate from profile when no local cache is present yet.
  useEffect(() => {
    if (!profile.state && !profile.district && !profile.village) return;
    setLocation((current) => {
      if (current) return current;
      const validCoords = isValidCoords(profile.latitude, profile.longitude);
      const fromProfile: FarmLocation = {
        state: normalizeIndianPlaceName(profile.state ?? ""),
        district: normalizeIndianPlaceName(profile.district ?? ""),
        city: normalizeIndianPlaceName(profile.village ?? ""),
        place: normalizeIndianPlaceName(profile.village || profile.district || profile.state || ""),
        latitude: validCoords ? (profile.latitude as number) : null,
        longitude: validCoords ? (profile.longitude as number) : null,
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
      // Never overwrite valid cached coordinates with invalid (0,0) or NaN GPS coordinates
      if (next.source === "gps" && !isValidCoords(next.latitude, next.longitude)) {
        return;
      }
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

  const startCoarseRefinement = useCallback(
    (gen: number, automatic: boolean, initialAccuracy: number) => {
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
      stopRefinementWatch();

      let bestAccuracy = initialAccuracy;
      const finish = () => stopRefinementWatch();

      refineTimerRef.current = window.setTimeout(finish, REFINE_WINDOW_MS);
      try {
        refineWatchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            if (gen !== detectGenRef.current) {
              finish();
              return;
            }
            if (automatic && locationRef.current?.source === "manual") {
              finish();
              return;
            }
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : Infinity;
            if (!isValidCoords(lat, lng) || acc >= bestAccuracy) return;

            bestAccuracy = acc;
            if (acc <= REFINE_TARGET_ACCURACY_M) {
              finish();
            }

            void reverseGeocodeWithRetry(lat, lng).then((place) => {
              if (gen !== detectGenRef.current) return;
              if (automatic && locationRef.current?.source === "manual") return;
              const prev = locationRef.current;
              persist({
                state: place?.state || prev?.state || "",
                district: place?.district || prev?.district || "",
                city: place?.name || prev?.city || "",
                place: place?.name || place?.district || prev?.place || "Current location",
                latitude: lat,
                longitude: lng,
                source: "gps",
                updatedAt: new Date().toISOString(),
              });
            });
          },
          () => {
            // Silently ignore refinement watch errors; Stage 2/3 fix is already active
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: REFINE_WINDOW_MS },
        );
      } catch {
        finish();
      }
    },
    [persist, stopRefinementWatch],
  );

  const runDetect = useCallback(
    async (automatic: boolean) => {
      // Prevent duplicate concurrent fetches
      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      // Respect manual user overrides during automatic background refreshes when coords already exist
      const cur = locationRef.current;
      const hasValidCurCoords = cur ? isValidCoords(cur.latitude, cur.longitude) : false;
      if (automatic && cur?.source === "manual" && hasValidCurCoords) {
        return;
      }

      const nativeGeo = getNativeGeoPlugin();
      const hasWebGeo = typeof navigator !== "undefined" && "geolocation" in navigator;
      if (!nativeGeo && !hasWebGeo) {
        if (!automatic) {
          setStatus("error");
          setError("This device cannot share its location. Enter your city and district instead.");
        }
        return;
      }
      if (!nativeGeo && typeof window !== "undefined" && !window.isSecureContext) {
        if (!automatic) {
          setStatus("error");
          setError(
            "Auto-location isn't available on this connection. Choose your village or district manually below.",
          );
        }
        return;
      }

      if (automatic) {
        lastAutoAttemptRef.current = Date.now();
      }

      const gen = ++detectGenRef.current;
      stopRefinementWatch();

      // Keep UI in "ready" during silent background refresh when warm cache is already displayed
      if (!automatic || !cur) {
        setStatus("locating");
      }
      setError(null);

      const task = (async () => {
        try {
          let fix: GeoFix;
          try {
            // Stage 2: High-accuracy GPS fix (10s timeout, 60s cache)
            fix = await readUnifiedPosition({
              enableHighAccuracy: true,
              timeout: 10000,
              maximumAge: 60000,
            });
          } catch (firstError) {
            const code = (firstError as GeolocationPositionError)?.code;
            if (code === 1) throw firstError; // Permission denied: do not retry
            if (gen !== detectGenRef.current) return;
            if (automatic && locationRef.current?.source === "manual" && hasValidCurCoords) return;

            // Stage 3: Automatic coarse/network fallback (12s timeout, 5m cache)
            fix = await readUnifiedPosition({
              enableHighAccuracy: false,
              timeout: 12000,
              maximumAge: 300000,
            });
          }

          if (gen !== detectGenRef.current) return;
          if (automatic && locationRef.current?.source === "manual" && hasValidCurCoords) return;

          if (!isValidCoords(fix.latitude, fix.longitude)) {
            throw new Error("Invalid coordinates");
          }

          const place = await reverseGeocodeWithRetry(fix.latitude, fix.longitude);

          if (gen !== detectGenRef.current) return;
          if (automatic && locationRef.current?.source === "manual" && hasValidCurCoords) return;

          const prev = locationRef.current;
          persist({
            state: place?.state || prev?.state || "",
            district: place?.district || prev?.district || "",
            city: place?.name || prev?.city || "",
            place: place?.name || place?.district || prev?.place || "Current location",
            latitude: fix.latitude,
            longitude: fix.longitude,
            source: "gps",
            updatedAt: new Date().toISOString(),
          });

          if (!place && !automatic) {
            setError(
              "We found your location, but could not match the place name. Weather still works; add your district manually if needed.",
            );
          }

          // Optional short 6s background refinement when fix is coarse (> 500m)
          if (fix.accuracy !== null && fix.accuracy > REFINE_COARSE_THRESHOLD_M) {
            startCoarseRefinement(gen, automatic, fix.accuracy);
          }
        } catch (err) {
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
      })();

      const trackedTask = task.finally(() => {
        if (inFlightRef.current === trackedTask) {
          inFlightRef.current = null;
        }
      });

      inFlightRef.current = trackedTask;
      return trackedTask;
    },
    [persist, startCoarseRefinement, stopRefinementWatch],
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
      detectGenRef.current += 1;
      stopRefinementWatch();
      const village = next.village?.trim() ?? "";
      const taluka = next.taluka?.trim() ?? "";
      const city = next.city?.trim() ?? "";
      const primaryPlace = village || taluka || city;
      const displayPlace = [village, taluka || city, next.district]
        .filter((part, index, all) => Boolean(part) && all.indexOf(part) === index)
        .join(", ");

      setStatus("locating");
      setError(null);

      const hasExactCoords = isValidCoords(next.latitude, next.longitude);

      const hit = hasExactCoords
        ? null
        : await geocodePlace({
            city: primaryPlace,
            taluka,
            district: next.district,
            state: next.state,
          });

      const resolvedLat = hasExactCoords
        ? next.latitude!
        : isValidCoords(hit?.latitude, hit?.longitude)
          ? (hit?.latitude ?? null)
          : null;
      const resolvedLon = hasExactCoords
        ? next.longitude!
        : isValidCoords(hit?.latitude, hit?.longitude)
          ? (hit?.longitude ?? null)
          : null;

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
    [persist, stopRefinementWatch],
  );

  // Auto-trigger live location fetch on mount (when permission is granted/prompt)
  const autoTried = useRef(false);
  useEffect(() => {
    if (!hydrated || profileLoading || autoTried.current) return;
    autoTried.current = true;

    const cur = locationRef.current;
    const hasCoords = cur ? isValidCoords(cur.latitude, cur.longitude) : false;
    const ageMs = cur ? Date.now() - Date.parse(cur.updatedAt) : Infinity;

    // Skip auto-GPS if user chose a manual location with valid coordinates, or if fresh GPS (<5m) exists
    if (cur?.source === "manual" && hasCoords) return;
    if (cur?.source === "gps" && hasCoords && ageMs < REFRESH_THROTTLE_MS) return;

    const nativeGeo = getNativeGeoPlugin();
    if (nativeGeo) {
      void runDetect(true);
      return;
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;

    if (!("permissions" in navigator) || typeof navigator.permissions?.query !== "function") {
      void runDetect(true);
      return;
    }

    void navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((result) => {
        if (result.state === "granted" || result.state === "prompt") {
          void runDetect(true);
        }
      })
      .catch(() => {
        // Permissions API unsupported (iOS Safari / WebView) — proceed directly
        void runDetect(true);
      });
  }, [hydrated, profileLoading, runDetect]);

  // Re-check cleanly on foreground return (visibilitychange / focus), throttled to max once per 5 min
  useEffect(() => {
    const maybeRefresh = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const cur = locationRef.current;
      const hasCoords = cur ? isValidCoords(cur.latitude, cur.longitude) : false;
      if (cur?.source === "manual" && hasCoords) return;

      const sinceLastAttempt = Date.now() - lastAutoAttemptRef.current;
      const ageMs = cur ? Date.now() - Date.parse(cur.updatedAt) : Infinity;
      if (hasCoords && (sinceLastAttempt < REFRESH_THROTTLE_MS || ageMs < REFRESH_THROTTLE_MS)) {
        return;
      }
      void runDetect(true);
    };

    document.addEventListener("visibilitychange", maybeRefresh);
    window.addEventListener("focus", maybeRefresh);
    return () => {
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.removeEventListener("focus", maybeRefresh);
    };
  }, [runDetect]);

  const value = useMemo(
    () => ({ location, status, error, detect, setManual }),
    [location, status, error, detect, setManual],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export const useLocationContext = () => useContext(LocationContext);
