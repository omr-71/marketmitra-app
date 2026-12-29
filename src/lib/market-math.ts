/**
 * Single source of truth for MarketMitra mandi economics.
 *
 * Used identically across:
 *   - Home hero card & lists
 *   - Compare Markets (`/markets`)
 *   - Market Detail (`/market/$marketId`)
 *   - Mitra AI Net-in-Hand Calculator (`MitraInlineCards.tsx`, `mitra-tools.server.ts`, `mitra-live-tools.ts`)
 *
 * Guarantee: Given the same modalPrice, quintals, distanceKm, diesel price, and fee %,
 * every screen computes the EXACT SAME integer gross value, market fee, transport cost,
 * and Net in Hand (`₹` delta = 0).
 */

import {
  estimateFuelTransport,
  getTransportVehicle,
  type TransportEstimate,
  type VehicleTypeId,
} from "./transport";

export const DEFAULT_MARKET_FEE_PERCENT = 2;
export const DEFAULT_DIESEL_PRICE_PER_LITRE = 91.5;
export const DEFAULT_PETROL_PRICE_PER_LITRE = 105;

/** Capacity (in quintals) per single trip for automatic load-scaled vehicle selection. */
export const VEHICLE_CAPACITY_QUINTALS: Record<VehicleTypeId, number> = {
  two_wheeler: 2,
  pickup: 20,
  tractor: 50,
  truck: 100,
};

/**
 * Canonical weight-based vehicle recommendation shared across Home, `/markets`, and `/market/$marketId`:
 *   - `<= 12q`: Pickup / Tempo
 *   - `13q–35q`: Tractor Trolley
 *   - `>= 36q`: Truck
 */
export function recommendVehicleForQuintals(quintals: number): VehicleTypeId {
  const safeQty = Math.max(1, Number.isFinite(quintals) ? quintals : 20);
  if (safeQty <= 12) return "pickup";
  if (safeQty <= 35) return "tractor";
  return "truck";
}

/** Alias preserving existing imports while guaranteeing 100% identical tier math everywhere. */
export function autoSelectVehicleForLoad(quintals: number): VehicleTypeId {
  return recommendVehicleForQuintals(quintals);
}

/** Compute statistical median of positive finite prices (returns null if empty). */
export function computeMedianPrice(prices: readonly number[]): number | null {
  const valid = prices.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid]! : (valid[mid - 1]! + valid[mid]!) / 2;
}

/**
 * Price sanity & outlier guard:
 * Rejects any mandi row where `modalPrice <= 0` or (when a valid reference median exists)
 * `modalPrice > medianPrice * 2.5` or `modalPrice < medianPrice * 0.3`.
 */
export function isPlausibleMandiPrice(modalPrice: number, medianPrice: number | null): boolean {
  if (!Number.isFinite(modalPrice) || modalPrice <= 0) return false;
  if (medianPrice !== null && Number.isFinite(medianPrice) && medianPrice > 0) {
    if (modalPrice > medianPrice * 2.5) return false;
    if (modalPrice < medianPrice * 0.3) return false;
  }
  return true;
}

/**
 * Quarantines corrupt/outlier mandi records using the state or crop reference median.
 * Falls back to positive-price filtering if fewer than 3 reference records exist.
 */
export function filterPlausibleMandiRecords<T extends { modalPrice: number }>(
  records: readonly T[],
  referenceRecords?: readonly T[],
): T[] {
  const positive = records.filter((r) => Number.isFinite(r.modalPrice) && r.modalPrice > 0);
  const refPool =
    referenceRecords && referenceRecords.length >= 3
      ? referenceRecords
      : positive.length >= 3
        ? positive
        : null;
  const median = refPool ? computeMedianPrice(refPool.map((r) => r.modalPrice)) : null;
  if (median === null) return positive;
  const filtered = positive.filter((r) => isPlausibleMandiPrice(r.modalPrice, median));
  return filtered.length > 0 ? filtered : positive;
}

/**
 * Computes the number of round trips required for a load size & chosen vehicle.
 * E.g. 95q on a Truck = 1 trip; 45q on a Pickup = 3 trips (auto mode avoids this by upgrading to Tractor).
 */
export function computeTripCount(quintals: number, vehicleId: VehicleTypeId): number {
  const safeQty = Math.max(1, Number.isFinite(quintals) ? quintals : 20);
  const cap = VEHICLE_CAPACITY_QUINTALS[vehicleId] ?? 20;
  return Math.max(1, Math.ceil(safeQty / cap));
}

/**
 * Single consistent road-distance normalization (whole km, minimum 1 km).
 * Eliminates the ₹40–₹60 gap caused by rounding in Compare Markets (32 km)
 * while leaving fractional km (32.3 km) in Market Detail.
 */
export function normalizeRouteDistanceKm(distanceKm: number | null | undefined): number | null {
  if (distanceKm == null || !Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  return Math.max(1, Math.round(distanceKm));
}

export type MarketNetInput = {
  modalPrice: number;
  quintals: number;
  distanceKm: number | null | undefined;
  /** If omitted, auto-selects vehicle tier from `quintals` (<=20 Pickup, 21-50 Tractor, >50 Truck). */
  vehicleId?: VehicleTypeId;
  /** Override auto trip multiplier (defaults to ceil(quintals / vehicle capacity)). */
  trips?: number;
  fuelPricePerLitre?: number | null;
  mileageKmPerLitre?: number | null;
  feePercent?: number;
  durationMin?: number | null;
  isExactRoute?: boolean;
};

export type MarketNetResult = {
  modalPrice: number;
  quintals: number;
  distanceKm: number | null;
  vehicleId: VehicleTypeId;
  vehicleLabel: string;
  vehicleShortLabel: string;
  trips: number;
  grossValue: number;
  feePercent: number;
  marketFee: number;
  transport: TransportEstimate | null;
  transportCost: number;
  netInHand: number;
  netPerQuintal: number;
};

/**
 * Transparent, deterministic Net in Hand calculation:
 *   grossValue    = round(modalPrice * quintals)
 *   marketFee     = round(grossValue * feePercent / 100)
 *   transportCost = round(singleTripFuelCost * trips)
 *   netInHand     = max(0, grossValue - marketFee - transportCost)
 */
export function calculateMarketNet(input: MarketNetInput): MarketNetResult {
  const modalPrice = Math.max(0, Number.isFinite(input.modalPrice) ? input.modalPrice : 0);
  const quintals = Math.max(1, Math.round(Number.isFinite(input.quintals) ? input.quintals : 20));
  const vehicleId = input.vehicleId ?? autoSelectVehicleForLoad(quintals);
  const vehicle = getTransportVehicle(vehicleId);
  const trips = Math.max(
    1,
    input.trips != null && Number.isFinite(input.trips)
      ? Math.round(input.trips)
      : computeTripCount(quintals, vehicleId),
  );
  const feePercent =
    input.feePercent != null && Number.isFinite(input.feePercent) && input.feePercent >= 0
      ? input.feePercent
      : DEFAULT_MARKET_FEE_PERCENT;

  const grossValue = Math.round(modalPrice * quintals);
  const marketFee = Math.round((grossValue * feePercent) / 100);

  const normalizedKm = normalizeRouteDistanceKm(input.distanceKm);
  let transport: TransportEstimate | null = null;
  let transportCost = 0;

  if (normalizedKm !== null) {
    const defaultFuel =
      vehicle.fuelType === "petrol"
        ? DEFAULT_PETROL_PRICE_PER_LITRE
        : DEFAULT_DIESEL_PRICE_PER_LITRE;
    const fuelPrice =
      input.fuelPricePerLitre != null && Number.isFinite(input.fuelPricePerLitre)
        ? input.fuelPricePerLitre
        : defaultFuel;
    const mileage =
      input.mileageKmPerLitre != null &&
      Number.isFinite(input.mileageKmPerLitre) &&
      input.mileageKmPerLitre >= 1
        ? input.mileageKmPerLitre
        : vehicle.defaultMileageKmL;

    const singleTrip = estimateFuelTransport({
      distanceKm: normalizedKm,
      quintals,
      vehicleId,
      fuelPricePerLitre: fuelPrice,
      mileageKmPerLitre: mileage,
      durationMin: input.durationMin ?? null,
      isExactRoute: Boolean(input.isExactRoute),
    });

    transportCost = Math.round(singleTrip.totalCost * trips);
    transport = {
      ...singleTrip,
      roundTripKm: Number((singleTrip.roundTripKm * trips).toFixed(1)),
      litresNeeded: Number((singleTrip.litresNeeded * trips).toFixed(2)),
      totalCost: transportCost,
      perQuintal: Math.round(transportCost / quintals),
    };
  }

  const netInHand = Math.max(0, grossValue - marketFee - transportCost);
  const netPerQuintal = Math.round(netInHand / quintals);

  return {
    modalPrice: Math.round(modalPrice),
    quintals,
    distanceKm: normalizedKm,
    vehicleId: vehicle.id,
    vehicleLabel: vehicle.label,
    vehicleShortLabel: vehicle.shortLabel,
    trips,
    grossValue,
    feePercent,
    marketFee,
    transport,
    transportCost,
    netInHand,
    netPerQuintal,
  };
}

/** Canonical alias for single-source-of-truth net return calculation across Home, /markets, and /market/$marketId. */
export const calculateNetReturn = calculateMarketNet;

/**
 * Sanity guard preventing total load payouts (e.g., ₹32,389 net for 20q)
 * from ever being mislabeled as per-quintal unit prices (`₹32,389/q` / `~₹323.9/kg`).
 */
export function isNetOrTotalColumnLabel(header: string): boolean {
  const normalized = header.trim().toLowerCase();
  if (!normalized) return false;
  return /\b(net|total|payout|gross|profit|earnings?|in\s*hand|amount|value|cost|fuel|fee|transport|load)\b|निव्वळ|शुद्ध|एकूण|कुल|खर्च|वाहतूक|कमाई|रक्कम|रकम|\b\d{1,3}\s*q(?:tl|uintals?)?\b/i.test(
    normalized,
  );
}

/**
 * Validates whether a numeric cell looks like a realistic per-quintal APMC rate
 * (and optionally verifies it matches a known modal/min/max field if provided).
 */
export function isPlausiblePerQuintalRate(value: number, referenceModal?: number | null): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  if (referenceModal != null && Number.isFinite(referenceModal) && referenceModal > 0) {
    // Reject values that look like load totals (e.g. > 3.5x reference modal)
    return value <= referenceModal * 3.5 && value >= referenceModal * 0.25;
  }
  return value <= 25_000;
}
