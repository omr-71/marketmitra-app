/**
 * Mitra Link — client-safe Live Trip & Two-Way Navigation types, privacy gates,
 * town-accurate geocoding fallback, and pure geo/animation helpers.
 * Intentionally free of `maplibre-gl` imports so `/link` stays fast and loads map JS lazily.
 */
import type { PricingModel } from "./link-types";

export type LinkTripPhase =
  "accepted" | "on_the_way" | "arrived" | "working" | "completed" | "cancelled";

export type TripLatLng = {
  lat: number;
  lng: number;
};

export type TripLivePing = {
  lat: number;
  lng: number;
  heading: number | null;
  speedMps: number | null;
  accuracyM?: number | null;
  ts: number;
};

export type TripQuickPing = "5 min away" | "At main road" | "At farm gate" | "Call me";

export const TRIP_QUICK_PINGS: readonly TripQuickPing[] = [
  "5 min away",
  "At main road",
  "At farm gate",
  "Call me",
] as const;

export type LinkTripMeta = {
  phase: LinkTripPhase;
  sharingActive: boolean;
  /** Timestamp (ms) when owner started work — powers live Job Timer & hourly estimate. */
  workStartedAt: number | null;
  /** Server-issued HMAC token scoping the `link-trip:${matchId}` broadcast channel. */
  tripToken: string;
  /** Exact farm gate waypoint (Pin B) set by farmer/requester or from `link_requests` coords. */
  destination: TripLatLng | null;
  /** Human label for destination (e.g. "Farm Gate Pin"). */
  destinationLabel: string | null;
  /** Optional owner starting pin (Pin A) from listing coords (only non-null when real). */
  origin: TripLatLng | null;
  /** Last known owner live GPS ping (cleared automatically on stop/complete/cancel). */
  lastPing: TripLivePing | null;
  /** Optional live ping from the farmer/requester side (cleared on stop/complete/cancel). */
  farmerPing: TripLivePing | null;
  /** Real listing pricing metadata (used ONLY for live running estimate when `per_hour`). */
  pricingModel: PricingModel | null;
  price: number | null;
  /** Town/taluka hint used to geocode an honest approximate center (never wrong city). */
  areaHint: string | null;
  updatedAt: string | null;
};

export type StoredTripReasonState = {
  phase?: LinkTripPhase;
  sharingActive?: boolean;
  workStartedAt?: number | null;
  dest?: TripLatLng | null;
  destLabel?: string | null;
  lastPing?: TripLivePing | null;
  farmerPing?: TripLivePing | null;
  updatedAt?: string | null;
};

export type TripBroadcastPayload = {
  token: string;
  senderId: string;
  kind: "ping" | "farmer_ping" | "stopped" | "farmer_stopped" | "phase" | "dest" | "quick_ping";
  ping?: TripLivePing | null;
  phase?: LinkTripPhase;
  sharingActive?: boolean;
  workStartedAt?: number | null;
  dest?: TripLatLng | null;
  destLabel?: string | null;
  quickPing?: TripQuickPing;
  senderRole?: "owner" | "farmer";
  ts: number;
};

export const TRIP_SIGNAL_STALE_MS = 30_000;
export const TRIP_SIGNAL_LIVE_MS = 20_000;
export const TRIP_PING_INTERVAL_MS = 4_000;
export const TRIP_PING_MIN_MOVE_METERS = 10;
export const TRIP_ROUTE_REFETCH_METERS = 250;

/**
 * Strict privacy gate: live trip UI, map chunk loading, and GPS access are
 * allowed ONLY on accepted/active bookings — NEVER on `requested`, `rejected`,
 * `completed`, or `cancelled`.
 */
export function isLiveTripEligibleStatus(status: string | null | undefined): boolean {
  return (
    status === "accepted" ||
    status === "scheduled" ||
    status === "in_progress" ||
    status === "on_the_way" ||
    status === "arrived"
  );
}

/** Unique, match-scoped Realtime Broadcast channel name. Never global/public. */
export function getTripChannelName(matchId: string): string {
  return `link-trip:${matchId}`;
}

const TRIP_PREFIX = "[trip:";

function isFiniteLatLng(v: unknown): v is TripLatLng {
  if (!v || typeof v !== "object") return false;
  const { lat, lng } = v as { lat?: unknown; lng?: unknown };
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function parsePing(raw: unknown): TripLivePing | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const lat = rec["lat"];
  const lng = rec["lng"];
  const ts = rec["ts"];
  const heading = rec["h"];
  const speed = rec["sp"];
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    typeof ts !== "number" ||
    !Number.isFinite(ts)
  ) {
    return null;
  }
  return {
    lat,
    lng,
    heading: typeof heading === "number" && Number.isFinite(heading) ? heading : null,
    speedMps: typeof speed === "number" && Number.isFinite(speed) ? speed : null,
    ts,
  };
}

function encodePing(ping: TripLivePing) {
  return {
    lat: roundCoord(ping.lat),
    lng: roundCoord(ping.lng),
    ...(ping.heading != null ? { h: Math.round(ping.heading) } : {}),
    ...(ping.speedMps != null ? { sp: Math.round(ping.speedMps * 10) / 10 } : {}),
    ts: Math.round(ping.ts),
  };
}

function isValidPhase(v: unknown): v is LinkTripPhase {
  return (
    v === "accepted" ||
    v === "on_the_way" ||
    v === "arrived" ||
    v === "working" ||
    v === "completed" ||
    v === "cancelled"
  );
}

/**
 * Non-destructively reads compact trip metadata stored inside `link_matches.reason`
 * (`[trip:{...}]`), returning clean defaults if absent or malformed.
 */
export function parseTripStateFromReason(reason: string | null | undefined): StoredTripReasonState {
  if (!reason || !reason.startsWith(TRIP_PREFIX)) return {};
  const endIdx = reason.lastIndexOf("]");
  if (endIdx <= TRIP_PREFIX.length) return {};
  try {
    const raw = JSON.parse(reason.slice(TRIP_PREFIX.length, endIdx)) as Record<string, unknown>;
    const out: StoredTripReasonState = {};
    if (isValidPhase(raw["p"])) out.phase = raw["p"];
    if (typeof raw["s"] === "boolean") out.sharingActive = raw["s"];
    if (typeof raw["w"] === "number" && Number.isFinite(raw["w"])) out.workStartedAt = raw["w"];
    if (typeof raw["dl"] === "string" && raw["dl"].trim())
      out.destLabel = raw["dl"].trim().slice(0, 48);
    if (typeof raw["u"] === "string") out.updatedAt = raw["u"];
    if (isFiniteLatLng(raw["d"])) out.dest = { lat: raw["d"].lat, lng: raw["d"].lng };
    const lp = parsePing(raw["l"]);
    if (lp) out.lastPing = lp;
    const fp = parsePing(raw["f"]);
    if (fp) out.farmerPing = fp;
    return out;
  } catch {
    return {};
  }
}

export function serializeTripStateToReason(state: StoredTripReasonState): string {
  const compact: Record<string, unknown> = {};
  if (state.phase) compact["p"] = state.phase;
  if (typeof state.sharingActive === "boolean") compact["s"] = state.sharingActive;
  if (typeof state.workStartedAt === "number" && Number.isFinite(state.workStartedAt)) {
    compact["w"] = Math.round(state.workStartedAt);
  }
  if (state.dest && isFiniteLatLng(state.dest)) {
    compact["d"] = {
      lat: roundCoord(state.dest.lat),
      lng: roundCoord(state.dest.lng),
    };
  }
  if (state.destLabel && state.destLabel.trim()) {
    compact["dl"] = state.destLabel.trim().slice(0, 48);
  }
  if (state.lastPing && isFiniteLatLng(state.lastPing)) {
    compact["l"] = encodePing(state.lastPing);
  }
  if (state.farmerPing && isFiniteLatLng(state.farmerPing)) {
    compact["f"] = encodePing(state.farmerPing);
  }
  compact["u"] = state.updatedAt ?? new Date().toISOString();
  return `${TRIP_PREFIX}${JSON.stringify(compact)}]`;
}

function roundCoord(value: number): number {
  return Math.round(value * 100_000) / 100_000;
}

/** Great-circle distance in meters. */
export function haversineDistanceMeters(a: TripLatLng, b: TripLatLng): number {
  const R = 6_371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatTripDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/**
 * Calm ETA estimate using real GPS speed when moving (> ~5.4 km/h),
 * otherwise assuming ~22 km/h typical rural farm equipment transit speed.
 */
export function estimateEtaMinutes(
  meters: number | null | undefined,
  speedMps?: number | null,
): number | null {
  if (meters == null || !Number.isFinite(meters) || meters <= 0) return null;
  if (meters < 80) return 1;
  const effectiveSpeedMps =
    speedMps != null && Number.isFinite(speedMps) && speedMps >= 1.5 && speedMps <= 28
      ? speedMps
      : 6.1;
  return Math.max(1, Math.round(meters / effectiveSpeedMps / 60));
}

/** Initial compass bearing from `from` to `to` in degrees [0, 360). */
export function computeBearingDeg(from: TripLatLng, to: TripLatLng): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  return (fromDeg + shortestAngleDeltaDeg(fromDeg, toDeg) * t + 360) % 360;
}

/**
 * Generates a sleek gently-curved geodesic GeoJSON LineString between two points
 * used immediately before OSRM resolves or whenever offline / rate-limited.
 */
export function buildGeodesicCurveCoordinates(
  from: TripLatLng,
  to: TripLatLng,
  segments = 24,
): [number, number][] {
  const midLat = (from.lat + to.lat) / 2;
  const midLng = (from.lng + to.lng) / 2;
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const dist = Math.hypot(dLat, dLng);
  const offsetScale = dist > 0.0005 ? 0.12 : 0;
  const ctrlLat = midLat - dLng * offsetScale;
  const ctrlLng = midLng + dLat * offsetScale;

  const coords: [number, number][] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const inv = 1 - t;
    const lat = inv * inv * from.lat + 2 * inv * t * ctrlLat + t * t * to.lat;
    const lng = inv * inv * from.lng + 2 * inv * t * ctrlLng + t * t * to.lng;
    coords.push([lng, lat]);
  }
  return coords;
}

export function formatSignalAge(
  lastPingTs: number | null | undefined,
  nowMs: number,
): {
  status: "live" | "recent" | "stale" | "waiting";
  stale: boolean;
  label: string;
} {
  if (!lastPingTs || !Number.isFinite(lastPingTs)) {
    return { status: "waiting", stale: true, label: "Waiting for signal" };
  }
  const ageMs = Math.max(0, nowMs - lastPingTs);
  if (ageMs <= TRIP_SIGNAL_LIVE_MS) {
    const secs = Math.floor(ageMs / 1000);
    return {
      status: "live",
      stale: false,
      label: secs <= 6 ? "Live" : `Updated ${secs}s ago`,
    };
  }
  if (ageMs <= TRIP_SIGNAL_STALE_MS) {
    return {
      status: "recent",
      stale: false,
      label: `Updated ${Math.floor(ageMs / 1000)}s ago`,
    };
  }
  const mins = Math.max(1, Math.floor(ageMs / 60_000));
  if (mins < 60) {
    return { status: "stale", stale: true, label: `Last seen ${mins}m ago` };
  }
  const hrs = Math.floor(mins / 60);
  return { status: "stale", stale: true, label: `Last seen ${hrs}h ago` };
}

/** 5-step progress rail index: Accepted(0) → On the way(1) → Arrived(2) → Working(3) → Done(4). */
export function phaseStepIndex(phase: LinkTripPhase): 0 | 1 | 2 | 3 | 4 {
  if (phase === "completed") return 4;
  if (phase === "working") return 3;
  if (phase === "arrived") return 2;
  if (phase === "on_the_way") return 1;
  return 0;
}

export function formatJobElapsed(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** Computes a calm real running estimate ONLY when the listing has a fixed `per_hour` rate. */
export function computeRunningEstimateInr(
  elapsedMs: number,
  pricingModel: PricingModel | null | undefined,
  price: number | null | undefined,
): number | null {
  if (pricingModel !== "per_hour" || price == null || !Number.isFinite(price) || price <= 0) {
    return null;
  }
  const hours = Math.max(0, elapsedMs) / 3_600_000;
  return Math.max(1, Math.round(hours * price));
}

export function buildSafetyWhatsappHref(input: {
  ownerName: string;
  equipmentName: string;
  taluka?: string | null | undefined;
  statusLabel: string;
  etaMinutes?: number | null | undefined;
  distanceLabel?: string | null | undefined;
}): string {
  const lines = [
    `Mitra Link Trip Update`,
    `Machine: ${input.equipmentName}`,
    `Owner: ${input.ownerName}`,
    ...(input.taluka ? [`Area: ${input.taluka}`] : []),
    `Status: ${input.statusLabel}`,
    ...(input.etaMinutes != null
      ? [
          `ETA: ~${input.etaMinutes} min${
            input.distanceLabel && input.distanceLabel !== "—"
              ? ` (${input.distanceLabel} away)`
              : ""
          }`,
        ]
      : []),
    `Shared via MarketMitra for safety (no live tracking link included).`,
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

/* ---------------- Town-accurate geocoding fallback (never wrong city) ---------------- */

const TOWN_CENTER_MEMO = new Map<string, { lat: number; lng: number; label: string } | null>();
const TOWN_CACHE_PREFIX = "mm-trip-town-geo:v1:";

/**
 * Resolves the real coordinates of the booking's taluka/town (e.g. "Yeola, Nashik")
 * via keyless Open-Meteo India geocoding so the map NEVER falls back to central
 * Nashik / Panchavati when a booking is in Yeola or another taluka.
 */
export async function resolveBookingTownCenter(
  areaHint: string | null | undefined,
  signal?: AbortSignal,
): Promise<{ lat: number; lng: number; label: string } | null> {
  if (!areaHint || !areaHint.trim()) return null;
  const parts = areaHint
    .split(/[,|]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const primaryTown = parts[0] ?? "";
  if (primaryTown.length < 2) return null;
  const cacheKey = primaryTown.toLowerCase();

  if (TOWN_CENTER_MEMO.has(cacheKey)) {
    return TOWN_CENTER_MEMO.get(cacheKey) ?? null;
  }

  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(`${TOWN_CACHE_PREFIX}${cacheKey}`);
      if (saved) {
        const parsed = JSON.parse(saved) as { lat: number; lng: number; label: string };
        if (isFiniteLatLng(parsed) && typeof parsed.label === "string") {
          TOWN_CENTER_MEMO.set(cacheKey, parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(primaryTown)}&count=5&language=en&format=json&countryCode=IN`;
    const res = await fetch(url, { ...(signal ? { signal } : {}) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: {
        name: string;
        admin1?: string;
        admin2?: string;
        latitude: number;
        longitude: number;
      }[];
    };
    const results = json.results ?? [];
    if (!results.length) {
      TOWN_CENTER_MEMO.set(cacheKey, null);
      return null;
    }

    const districtHint = (parts[1] ?? "").toLowerCase();
    const matched =
      (districtHint
        ? results.find(
            (r) =>
              (r.admin2 ?? "").toLowerCase().includes(districtHint) ||
              (r.admin1 ?? "").toLowerCase().includes(districtHint),
          )
        : undefined) ?? results[0]!;

    const out = {
      lat: matched.latitude,
      lng: matched.longitude,
      label: matched.name || primaryTown,
    };
    TOWN_CENTER_MEMO.set(cacheKey, out);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`${TOWN_CACHE_PREFIX}${cacheKey}`, JSON.stringify(out));
      } catch {
        // Ignore quota errors
      }
    }
    return out;
  } catch {
    return null;
  }
}
