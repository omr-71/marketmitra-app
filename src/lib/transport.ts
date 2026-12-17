/**
 * Transport & fuel-based route estimation for MarketMitra mandi comparison.
 *
 * Combines real OSRM driving road distances (when available) with vehicle mileage
 * and live state/district petrol or diesel rates. Farmers can switch vehicle type
 * or tweak fuel price / mileage at any time.
 */

/** Default fallback hire rate (legacy helper). */
export const DEFAULT_RATE_PER_KM = 35;

/** Straight-line km inflated ONLY when OSRM road route is unavailable. */
const ROAD_FACTOR = 1.25;

export type Coords = { latitude: number; longitude: number };

export type FuelType = "petrol" | "diesel";

export type VehicleTypeId = "two_wheeler" | "pickup" | "tractor" | "truck";

export type TransportVehicle = {
  id: VehicleTypeId;
  label: string;
  shortLabel: string;
  fuelType: FuelType;
  defaultMileageKmL: number;
  capacityHint: string;
};

export const TRANSPORT_VEHICLES: readonly TransportVehicle[] = [
  {
    id: "two_wheeler",
    label: "Two-Wheeler",
    shortLabel: "Bike",
    fuelType: "petrol",
    defaultMileageKmL: 45,
    capacityHint: "1–2 q",
  },
  {
    id: "pickup",
    label: "Pickup / Tempo",
    shortLabel: "Pickup",
    fuelType: "diesel",
    defaultMileageKmL: 14,
    capacityHint: "10–30 q",
  },
  {
    id: "tractor",
    label: "Tractor Trolley",
    shortLabel: "Tractor",
    fuelType: "diesel",
    defaultMileageKmL: 6,
    capacityHint: "30–60 q",
  },
  {
    id: "truck",
    label: "Truck",
    shortLabel: "Truck",
    fuelType: "diesel",
    defaultMileageKmL: 5,
    capacityHint: "60+ q",
  },
] as const;

export function getTransportVehicle(id: VehicleTypeId): TransportVehicle {
  return TRANSPORT_VEHICLES.find((v) => v.id === id) ?? TRANSPORT_VEHICLES[1]!;
}

export function haversineKm(a: Coords, b: Coords) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Fallback road distance approximation in km (used only while/if OSRM is unavailable). */
export function roadDistanceKm(from: Coords, to: Coords) {
  return Math.max(1, Number((haversineKm(from, to) * ROAD_FACTOR).toFixed(1)));
}

export type TransportEstimate = {
  distanceKm: number;
  roundTripKm: number;
  durationMin: number | null;
  isExactRoute: boolean;
  vehicleId: VehicleTypeId;
  vehicleLabel: string;
  fuelType: FuelType;
  fuelPricePerLitre: number;
  mileageKmPerLitre: number;
  litresNeeded: number;
  ratePerKm: number;
  /** Round trip fuel cost: the vehicle has to go and return. */
  totalCost: number;
  perQuintal: number;
};

/**
 * Transparent round-trip fuel transport cost calculation:
 *   roundTripKm = distanceKm * 2
 *   litresNeeded = roundTripKm / mileageKmPerLitre
 *   totalCost = round(litresNeeded * fuelPricePerLitre)
 */
export function estimateFuelTransport(input: {
  distanceKm: number;
  quintals: number;
  vehicleId: VehicleTypeId;
  fuelPricePerLitre: number;
  mileageKmPerLitre?: number;
  durationMin?: number | null;
  isExactRoute?: boolean;
}): TransportEstimate {
  const vehicle = getTransportVehicle(input.vehicleId);
  const oneWayKm = Math.max(0.5, Number(input.distanceKm.toFixed(1)));
  const roundTripKm = Number((oneWayKm * 2).toFixed(1));
  const mileage = Math.max(1, input.mileageKmPerLitre ?? vehicle.defaultMileageKmL);
  const fuelPrice = Math.max(1, input.fuelPricePerLitre);
  const litresNeeded = Number((roundTripKm / mileage).toFixed(2));
  const totalCost = Math.round(litresNeeded * fuelPrice);
  const effectiveRatePerKm = Number((fuelPrice / mileage).toFixed(2));

  return {
    distanceKm: oneWayKm,
    roundTripKm,
    durationMin: input.durationMin ?? null,
    isExactRoute: Boolean(input.isExactRoute),
    vehicleId: vehicle.id,
    vehicleLabel: vehicle.label,
    fuelType: vehicle.fuelType,
    fuelPricePerLitre: Number(fuelPrice.toFixed(2)),
    mileageKmPerLitre: mileage,
    litresNeeded,
    ratePerKm: effectiveRatePerKm,
    totalCost,
    perQuintal: input.quintals > 0 ? Math.round(totalCost / input.quintals) : totalCost,
  };
}

/** Legacy per-km estimator preserved for backwards compatibility. */
export function estimateTransport(
  distanceKm: number,
  quintals: number,
  ratePerKm = DEFAULT_RATE_PER_KM,
): TransportEstimate {
  const oneWayKm = Math.max(1, Math.round(distanceKm));
  const totalCost = Math.round(oneWayKm * 2 * ratePerKm);
  return {
    distanceKm: oneWayKm,
    roundTripKm: oneWayKm * 2,
    durationMin: null,
    isExactRoute: false,
    vehicleId: "pickup",
    vehicleLabel: "Pickup / Tempo",
    fuelType: "diesel",
    fuelPricePerLitre: 91.5,
    mileageKmPerLitre: 14,
    litresNeeded: Number(((oneWayKm * 2) / 14).toFixed(2)),
    ratePerKm,
    totalCost,
    perQuintal: quintals > 0 ? Math.round(totalCost / quintals) : totalCost,
  };
}
