/**
 * Server-only helpers for Mitra Link Live Trip & Two-Way Navigation.
 * Derives match-scoped HMAC channel tokens for `link-trip:${matchId}`.
 * (Zero PIN/OTP generation or storage — frictionless mutual-trust trip flow.)
 */
import crypto from "node:crypto";
import type { PricingModel } from "./link-types";
import {
  isLiveTripEligibleStatus,
  parseTripStateFromReason,
  type LinkTripMeta,
  type LinkTripPhase,
  type TripLatLng,
} from "./link-trip";

const PROCESS_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");

function getTripHmacSecret(): string {
  return (
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_SECRET_KEY"] ||
    process.env["SESSION_SECRET"] ||
    PROCESS_FALLBACK_SECRET
  );
}

/** Server-issued HMAC token scoping `link-trip:${matchId}` Realtime Broadcast payloads. */
export function deriveTripChannelToken(matchId: string, createdAt: string): string {
  return crypto
    .createHmac("sha256", getTripHmacSecret())
    .update(`mm-link-trip-token:v1:${matchId}:${createdAt}`)
    .digest("hex")
    .slice(0, 32);
}

export function buildAuthorizedTripMeta(input: {
  matchId: string;
  createdAt: string;
  matchStatus: string;
  reason: string | null | undefined;
  requestCoords: TripLatLng | null;
  listingCoords: TripLatLng | null;
  pricingModel: PricingModel | null;
  price: number | null;
  areaHint: string | null;
}): LinkTripMeta | null {
  // Strict privacy gate: NEVER attach trip metadata or coordinates outside accepted/active matches
  if (!isLiveTripEligibleStatus(input.matchStatus)) {
    return null;
  }

  const stored = parseTripStateFromReason(input.reason);
  const phase: LinkTripPhase =
    stored.phase && stored.phase !== "completed" && stored.phase !== "cancelled"
      ? stored.phase
      : input.matchStatus === "in_progress"
        ? "on_the_way"
        : "accepted";

  const destination = stored.dest ?? input.requestCoords ?? null;
  const origin = input.listingCoords ?? null;

  return {
    phase,
    sharingActive: Boolean(stored.sharingActive),
    workStartedAt: phase === "working" ? (stored.workStartedAt ?? null) : null,
    tripToken: deriveTripChannelToken(input.matchId, input.createdAt),
    destination,
    destinationLabel: stored.destLabel ?? (destination ? "Farm Gate Pin" : null),
    origin,
    lastPing: stored.sharingActive ? (stored.lastPing ?? null) : null,
    farmerPing: stored.farmerPing ?? null,
    pricingModel: input.pricingModel,
    price: input.price,
    areaHint: input.areaHint,
    updatedAt: stored.updatedAt ?? null,
  };
}
