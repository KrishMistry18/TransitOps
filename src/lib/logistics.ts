import { isValidIsoDate } from "@/lib/schemas";

export interface VehicleLike {
  id: string;
  registration_number: string;
  name: string;
  type: string;
  max_load_capacity: number;
  odometer: number;
  acquisition_cost: number;
  status: string;
  region: string;
}

export interface DriverLike {
  id: string;
  name: string;
  license_number: string;
  license_category: string;
  license_expiry_date: string;
  safety_score: number;
  status: string;
}

export interface TripLike {
  id: string;
  source: string;
  destination: string;
  vehicle_id: string | null;
  driver_id: string | null;
  cargo_weight: number;
  planned_distance: number;
  actual_distance?: number | null;
  fuel_consumed?: number | null;
  revenue?: number | null;
  status: string;
  dispatched_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
}

export interface FuelLogLike {
  id: string;
  vehicle_id: string | null;
  liters: number;
  cost: number;
  date: string;
  distance_km?: number | null;
  anomaly_flag?: boolean;
  anomaly_reason?: string | null;
}

export interface MaintenanceLogLike {
  id: string;
  vehicle_id: string | null;
  description: string;
  cost: number;
  status: string;
  start_date: string;
  end_date?: string | null;
}

export const ALLOWED_TRIP_TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ["DRAFT", "DISPATCHED", "CANCELLED"],
  DISPATCHED: ["DISPATCHED", "COMPLETED", "CANCELLED"],
  COMPLETED: ["COMPLETED"],
  CANCELLED: ["CANCELLED"],
};

export const LICENSE_COMPATIBILITY: Record<string, readonly string[]> = {
  "Heavy Truck": ["HGV"],
  "Medium Truck": ["HGV", "MGV"],
  "Light Truck": ["HGV", "MGV", "LGV"],
};

export const MAX_REASONABLE_REFILL_LITERS: Record<string, number> = {
  "Light Truck": 120,
  "Medium Truck": 300,
  "Heavy Truck": 600,
};

export const INCLUDED_EXPENSES = [
  "Recorded fuel logs (all refuels)",
  "Recorded maintenance work orders (active & closed)",
] as const;

export const EXCLUDED_EXPENSES = [
  "Driver wages, allowances & benefits",
  "Insurance, road permits & taxes",
  "Tolls, parking & route surcharges",
  "Tire replacement (if not logged as maintenance)",
  "Vehicle depreciation & financing/lease interest",
  "Depot overhead, software & administration",
] as const;

export function toIsoDateOnly(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isLicenseExpired(expiryDate: string, asOfDate: Date = new Date()): boolean {
  if (!expiryDate || !isValidIsoDate(expiryDate)) return true;
  return expiryDate < toIsoDateOnly(asOfDate);
}

export function isLicenseExpiringSoon(
  expiryDate: string,
  days = 90,
  asOfDate: Date = new Date(),
): boolean {
  if (!expiryDate || !isValidIsoDate(expiryDate)) return false;
  const today = toIsoDateOnly(asOfDate);
  const horizon = new Date(
    Date.UTC(asOfDate.getUTCFullYear(), asOfDate.getUTCMonth(), asOfDate.getUTCDate() + days),
  );
  const horizonIso = toIsoDateOnly(horizon);
  return expiryDate >= today && expiryDate <= horizonIso;
}

export function validateTripTransition(fromStatus: string, toStatus: string): string | null {
  const allowed = ALLOWED_TRIP_TRANSITIONS[fromStatus];
  if (!allowed) return `Unknown current trip status: ${fromStatus}.`;
  if (!allowed.includes(toStatus)) {
    return `Invalid trip transition: ${fromStatus} → ${toStatus}. ${
      fromStatus === "COMPLETED" || fromStatus === "CANCELLED"
        ? `${fromStatus} trips are terminal and cannot be reopened.`
        : `Allowed next states: ${allowed.join(", ")}.`
    }`;
  }
  return null;
}

export interface DispatchValidationInput {
  tripId?: string | null;
  previousStatus?: string | null;
  nextStatus: string;
  vehicleId?: string | null;
  driverId?: string | null;
  cargoWeight: number;
  plannedDistance: number;
  actualDistance?: number | null;
  fuelConsumed?: number | null;
  revenue?: number | null;
  vehicles: VehicleLike[];
  drivers: DriverLike[];
  trips: TripLike[];
  asOfDate?: Date;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateTripDispatch(input: DispatchValidationInput): ValidationResult {
  const errors: string[] = [];
  const asOf = input.asOfDate ?? new Date();

  if (!Number.isFinite(input.cargoWeight) || input.cargoWeight < 0) {
    errors.push("Cargo weight must be a non-negative number.");
  }
  if (!Number.isFinite(input.plannedDistance) || input.plannedDistance <= 0) {
    errors.push("Planned distance must be greater than 0 km.");
  }
  if (
    input.actualDistance != null &&
    (!Number.isFinite(input.actualDistance) || input.actualDistance <= 0)
  ) {
    errors.push("Actual distance must be greater than 0 km.");
  }
  if (
    input.fuelConsumed != null &&
    (!Number.isFinite(input.fuelConsumed) || input.fuelConsumed <= 0)
  ) {
    errors.push("Fuel consumed must be greater than 0 L.");
  }
  if (input.revenue != null && (!Number.isFinite(input.revenue) || input.revenue < 0)) {
    errors.push("Revenue cannot be negative.");
  }

  if (input.previousStatus) {
    const transErr = validateTripTransition(input.previousStatus, input.nextStatus);
    if (transErr) errors.push(transErr);
  }

  const existingTrip = input.tripId
    ? input.trips.find((t) => t.id === input.tripId) ?? null
    : null;
  const isTransitioningToDispatched =
    input.nextStatus === "DISPATCHED" && input.previousStatus !== "DISPATCHED";

  const vehicle = input.vehicleId
    ? input.vehicles.find((v) => v.id === input.vehicleId) ?? null
    : null;
  const driver = input.driverId
    ? input.drivers.find((d) => d.id === input.driverId) ?? null
    : null;

  if (input.nextStatus === "DISPATCHED" || input.nextStatus === "COMPLETED") {
    if (!input.vehicleId) errors.push(`A vehicle is required for ${input.nextStatus} trips.`);
    else if (!vehicle) errors.push("Selected vehicle does not exist.");

    if (!input.driverId) errors.push(`A driver is required for ${input.nextStatus} trips.`);
    else if (!driver) errors.push("Selected driver does not exist.");
  }

  if (vehicle) {
    if (input.cargoWeight > vehicle.max_load_capacity) {
      errors.push(
        `Cargo weight (${input.cargoWeight.toLocaleString()} kg) exceeds ${vehicle.registration_number} max capacity (${vehicle.max_load_capacity.toLocaleString()} kg).`,
      );
    }

    if (input.nextStatus === "DISPATCHED") {
      const sameVehicleAlreadyDispatched =
        existingTrip?.status === "DISPATCHED" && existingTrip.vehicle_id === vehicle.id;

      if (!sameVehicleAlreadyDispatched) {
        if (vehicle.status !== "AVAILABLE") {
          errors.push(
            `Vehicle ${vehicle.registration_number} is currently ${vehicle.status.replace(/_/g, " ")} and cannot be dispatched.`,
          );
        }
        const conflict = input.trips.find(
          (t) => t.id !== input.tripId && t.status === "DISPATCHED" && t.vehicle_id === vehicle.id,
        );
        if (conflict) {
          errors.push(
            `Vehicle ${vehicle.registration_number} is already assigned to active trip ${conflict.source} → ${conflict.destination}.`,
          );
        }
      }
    } else if (isTransitioningToDispatched && vehicle.status !== "AVAILABLE") {
      errors.push(`Vehicle ${vehicle.registration_number} is not available.`);
    }
  }

  if (driver) {
    if (input.nextStatus === "DISPATCHED") {
      const sameDriverAlreadyDispatched =
        existingTrip?.status === "DISPATCHED" && existingTrip.driver_id === driver.id;

      if (isLicenseExpired(driver.license_expiry_date, asOf)) {
        errors.push(
          `Driver ${driver.name}'s license expired on ${driver.license_expiry_date}. Renew before dispatch.`,
        );
      }

      if (!sameDriverAlreadyDispatched) {
        if (driver.status !== "AVAILABLE") {
          errors.push(
            `Driver ${driver.name} is currently ${driver.status.replace(/_/g, " ")} and cannot be dispatched.`,
          );
        }
        const conflict = input.trips.find(
          (t) => t.id !== input.tripId && t.status === "DISPATCHED" && t.driver_id === driver.id,
        );
        if (conflict) {
          errors.push(
            `Driver ${driver.name} is already assigned to active trip ${conflict.source} → ${conflict.destination}.`,
          );
        }
      }
    }

    if (vehicle && (input.nextStatus === "DISPATCHED" || input.nextStatus === "DRAFT")) {
      const allowedCats = LICENSE_COMPATIBILITY[vehicle.type];
      if (allowedCats && !allowedCats.includes(driver.license_category)) {
        errors.push(
          `Driver ${driver.name} holds ${driver.license_category} license, which is not eligible for ${vehicle.type} (${allowedCats.join("/")} required).`,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface MaintenanceValidationInput {
  vehicleId: string;
  status: string;
  startDate: string;
  endDate?: string | null;
  cost: number;
  vehicles: VehicleLike[];
  previousStatus?: string | null;
}

export function validateMaintenanceOrder(input: MaintenanceValidationInput): ValidationResult {
  const errors: string[] = [];
  const vehicle = input.vehicles.find((v) => v.id === input.vehicleId);
  if (!vehicle) {
    errors.push("Selected vehicle does not exist.");
    return { valid: false, errors };
  }
  if (!Number.isFinite(input.cost) || input.cost < 0) {
    errors.push("Maintenance cost cannot be negative.");
  }
  if (!isValidIsoDate(input.startDate)) {
    errors.push("Start date must be a valid YYYY-MM-DD date.");
  }
  if (input.endDate) {
    if (!isValidIsoDate(input.endDate)) {
      errors.push("End date must be a valid YYYY-MM-DD date.");
    } else if (input.endDate < input.startDate) {
      errors.push("End date cannot be earlier than start date.");
    }
  }
  if (input.status === "CLOSED" && !input.endDate) {
    errors.push("End date is required to close a maintenance work order.");
  }
  if (
    input.status === "ACTIVE" &&
    input.previousStatus !== "ACTIVE" &&
    (vehicle.status === "ON_TRIP" || vehicle.status === "RETIRED")
  ) {
    errors.push(
      `Cannot open active maintenance for ${vehicle.registration_number} while status is ${vehicle.status.replace(/_/g, " ")}.`,
    );
  }
  return { valid: errors.length === 0, errors };
}

export interface TripSideEffects {
  vehiclePatch?: { id: string; status: string; odometer?: number };
  driverPatch?: { id: string; status: string };
  tripTimestamps: {
    dispatched_at?: string | null;
    completed_at?: string | null;
    cancelled_at?: string | null;
  };
}

export function computeTripSideEffects(params: {
  previousTrip?: TripLike | null;
  nextStatus: string;
  vehicleId?: string | null;
  driverId?: string | null;
  actualDistance?: number | null;
  vehicles: VehicleLike[];
  nowIso?: string;
}): TripSideEffects {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const prevStatus = params.previousTrip?.status ?? null;
  const timestamps: TripSideEffects["tripTimestamps"] = {};
  let vehiclePatch: TripSideEffects["vehiclePatch"];
  let driverPatch: TripSideEffects["driverPatch"];

  if (params.nextStatus === "DISPATCHED" && prevStatus !== "DISPATCHED") {
    timestamps.dispatched_at = params.previousTrip?.dispatched_at ?? nowIso;
    if (params.vehicleId) vehiclePatch = { id: params.vehicleId, status: "ON_TRIP" };
    if (params.driverId) driverPatch = { id: params.driverId, status: "ON_TRIP" };
  } else if (params.nextStatus === "COMPLETED" && prevStatus !== "COMPLETED") {
    timestamps.completed_at = params.previousTrip?.completed_at ?? nowIso;
    if (params.vehicleId) {
      const v = params.vehicles.find((x) => x.id === params.vehicleId);
      const addedKm =
        params.actualDistance != null && Number.isFinite(params.actualDistance) && params.actualDistance > 0
          ? params.actualDistance
          : 0;
      vehiclePatch = {
        id: params.vehicleId,
        status: "AVAILABLE",
        ...(v && addedKm > 0 ? { odometer: Math.round(v.odometer + addedKm) } : {}),
      };
    }
    if (params.driverId) driverPatch = { id: params.driverId, status: "AVAILABLE" };
  } else if (params.nextStatus === "CANCELLED" && prevStatus === "DISPATCHED") {
    timestamps.cancelled_at = nowIso;
    if (params.vehicleId) vehiclePatch = { id: params.vehicleId, status: "AVAILABLE" };
    if (params.driverId) driverPatch = { id: params.driverId, status: "AVAILABLE" };
  } else if (params.nextStatus === "CANCELLED" && prevStatus !== "CANCELLED") {
    timestamps.cancelled_at = nowIso;
  }

  return { vehiclePatch, driverPatch, tripTimestamps: timestamps };
}

export function computeMaintenanceVehicleStatus(params: {
  vehicleId: string;
  currentLogId?: string | null;
  nextStatus: string;
  maintenanceLogs: MaintenanceLogLike[];
  vehicles: VehicleLike[];
}): string | null {
  const vehicle = params.vehicles.find((v) => v.id === params.vehicleId);
  if (!vehicle || vehicle.status === "RETIRED") return null;

  if (params.nextStatus === "ACTIVE") {
    return vehicle.status === "AVAILABLE" ? "IN_SHOP" : null;
  }
  if (params.nextStatus === "CLOSED" && vehicle.status === "IN_SHOP") {
    const otherActive = params.maintenanceLogs.some(
      (m) =>
        m.id !== params.currentLogId && m.vehicle_id === params.vehicleId && m.status === "ACTIVE",
    );
    return otherActive ? null : "AVAILABLE";
  }
  return null;
}

export function median(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
}

export function computeFuelEfficiencyKmPerL(
  distanceKm: number | null | undefined,
  liters: number | null | undefined,
): number | null {
  if (distanceKm == null || liters == null) return null;
  if (!Number.isFinite(distanceKm) || !Number.isFinite(liters)) return null;
  if (distanceKm <= 0 || liters <= 0) return null;
  return Number((distanceKm / liters).toFixed(2));
}

export function computeCostPerLiter(
  cost: number | null | undefined,
  liters: number | null | undefined,
): number | null {
  if (cost == null || liters == null) return null;
  if (!Number.isFinite(cost) || !Number.isFinite(liters)) return null;
  if (cost < 0 || liters <= 0) return null;
  return Number((cost / liters).toFixed(2));
}

export interface AnomalyAssessment {
  anomaly_flag: boolean;
  anomaly_reason: string | null;
  implied_efficiency_km_per_l: number | null;
  cost_per_liter: number | null;
}

/**
 * Deterministic rule-based fuel anomaly detection (statistical thresholds, NOT AI/ML).
 */
export function assessFuelLogAnomaly(
  candidate: {
    id?: string;
    vehicle_id: string | null;
    liters: number;
    cost: number;
    distance_km?: number | null;
  },
  existingLogs: FuelLogLike[],
  vehicleType?: string | null,
): AnomalyAssessment {
  const eff = computeFuelEfficiencyKmPerL(candidate.distance_km, candidate.liters);
  const cpl = computeCostPerLiter(candidate.cost, candidate.liters);

  if (!Number.isFinite(candidate.liters) || candidate.liters <= 0) {
    return {
      anomaly_flag: true,
      anomaly_reason: "Invalid fuel volume (must be > 0 L)",
      implied_efficiency_km_per_l: null,
      cost_per_liter: null,
    };
  }
  if (!Number.isFinite(candidate.cost) || candidate.cost < 0) {
    return {
      anomaly_flag: true,
      anomaly_reason: "Invalid fuel cost (cannot be negative)",
      implied_efficiency_km_per_l: eff,
      cost_per_liter: null,
    };
  }

  const reasons: string[] = [];

  // Rule 1: Absolute tank-capacity ceiling by vehicle class
  if (vehicleType && MAX_REASONABLE_REFILL_LITERS[vehicleType]) {
    const ceiling = MAX_REASONABLE_REFILL_LITERS[vehicleType];
    if (candidate.liters > ceiling) {
      reasons.push(`Refill volume (${candidate.liters}L) exceeds ${vehicleType} ceiling (${ceiling}L)`);
    }
  }

  const peers = existingLogs.filter((l) => l.id !== candidate.id && l.liters > 0 && l.cost >= 0);
  const vehiclePeers = candidate.vehicle_id
    ? peers.filter((l) => l.vehicle_id === candidate.vehicle_id)
    : [];
  const volumeBaselinePool = vehiclePeers.length >= 3 ? vehiclePeers : peers;

  // Rule 2: Volume spike (> 1.5x median when >= 3 comparable samples exist)
  if (volumeBaselinePool.length >= 3) {
    const medVol = median(volumeBaselinePool.map((l) => l.liters));
    if (medVol != null && medVol > 0 && candidate.liters > medVol * 1.5) {
      reasons.push(
        `Refill volume (${candidate.liters}L) is >1.5× baseline median (${medVol.toFixed(1)}L)`,
      );
    }
  }

  // Rule 3: Unit price deviation (> ±25% from fleet median when >= 3 samples exist)
  if (cpl != null && peers.length >= 3) {
    const medCpl = median(
      peers.map((l) => computeCostPerLiter(l.cost, l.liters)).filter((x): x is number => x != null && x > 0),
    );
    if (medCpl != null && medCpl > 0) {
      if (cpl > medCpl * 1.25) {
        reasons.push(`Unit price (₹${cpl}/L) exceeds median (₹${medCpl.toFixed(2)}/L) by >25%`);
      } else if (cpl > 0 && cpl < medCpl * 0.75) {
        reasons.push(`Unit price (₹${cpl}/L) is >25% below median (₹${medCpl.toFixed(2)}/L)`);
      }
    }
  }

  // Rule 4: Efficiency drop (< 70% of median km/L when distance_km is recorded)
  if (eff != null) {
    const effPool = (vehiclePeers.length >= 3 ? vehiclePeers : peers)
      .map((l) => computeFuelEfficiencyKmPerL(l.distance_km, l.liters))
      .filter((x): x is number => x != null);
    if (effPool.length >= 3) {
      const medEff = median(effPool);
      if (medEff != null && medEff > 0 && eff < medEff * 0.7) {
        reasons.push(
          `Fuel efficiency (${eff} km/L) is <70% of baseline median (${medEff.toFixed(2)} km/L)`,
        );
      }
    }
  }

  return {
    anomaly_flag: reasons.length > 0,
    anomaly_reason: reasons.length > 0 ? reasons.join("; ") : null,
    implied_efficiency_km_per_l: eff,
    cost_per_liter: cpl,
  };
}

export interface FinancialSummary {
  realizedRevenue: number;
  pipelineRevenue: number;
  fuelCost: number;
  maintenanceCost: number;
  directOperatingCosts: number;
  /** Realized revenue minus recorded fuel and maintenance costs ONLY (NOT true net profit). */
  grossContribution: number;
  /** Percentage of realized revenue remaining after fuel & maintenance costs, or null if zero revenue. */
  contributionMarginPct: number | null;
  completedTripsCount: number;
  activeTripsCount: number;
  totalFuelLiters: number;
  fleetAssetBasis: number;
  avgEfficiencyKmPerL: number | null;
  includedExpenses: readonly string[];
  excludedExpenses: readonly string[];
}

function safeNonNegative(n: number | null | undefined): number {
  return n != null && Number.isFinite(n) && n > 0 ? n : 0;
}

export function computeFinancialSummary(
  vehicles: VehicleLike[],
  trips: TripLike[],
  fuelLogs: FuelLogLike[],
  maintenanceLogs: MaintenanceLogLike[],
): FinancialSummary {
  const completedTrips = trips.filter((t) => t.status === "COMPLETED");
  const activeTrips = trips.filter((t) => t.status === "DISPATCHED");
  const pipelineTrips = trips.filter((t) => t.status === "DRAFT" || t.status === "DISPATCHED");

  const realizedRevenue = completedTrips.reduce((s, t) => s + safeNonNegative(t.revenue), 0);
  const pipelineRevenue = pipelineTrips.reduce((s, t) => s + safeNonNegative(t.revenue), 0);
  const fuelCost = fuelLogs.reduce((s, f) => s + safeNonNegative(f.cost), 0);
  const totalFuelLiters = fuelLogs.reduce((s, f) => s + safeNonNegative(f.liters), 0);
  const maintenanceCost = maintenanceLogs.reduce((s, m) => s + safeNonNegative(m.cost), 0);
  const directOperatingCosts = fuelCost + maintenanceCost;
  const grossContribution = realizedRevenue - directOperatingCosts;
  const contributionMarginPct =
    realizedRevenue > 0 ? Number(((grossContribution / realizedRevenue) * 100).toFixed(1)) : null;
  const fleetAssetBasis = vehicles.reduce((s, v) => s + safeNonNegative(v.acquisition_cost), 0);

  // Average efficiency across fuel logs or completed trips that provide BOTH distance and liters
  let distSum = 0;
  let literSum = 0;
  for (const f of fuelLogs) {
    if (
      f.distance_km != null &&
      Number.isFinite(f.distance_km) &&
      f.distance_km > 0 &&
      Number.isFinite(f.liters) &&
      f.liters > 0
    ) {
      distSum += f.distance_km;
      literSum += f.liters;
    }
  }
  if (literSum === 0) {
    for (const t of completedTrips) {
      const dist = t.actual_distance ?? t.planned_distance;
      if (
        dist != null &&
        Number.isFinite(dist) &&
        dist > 0 &&
        t.fuel_consumed != null &&
        Number.isFinite(t.fuel_consumed) &&
        t.fuel_consumed > 0
      ) {
        distSum += dist;
        literSum += t.fuel_consumed;
      }
    }
  }

  return {
    realizedRevenue,
    pipelineRevenue,
    fuelCost,
    maintenanceCost,
    directOperatingCosts,
    grossContribution,
    contributionMarginPct,
    completedTripsCount: completedTrips.length,
    activeTripsCount: activeTrips.length,
    totalFuelLiters,
    fleetAssetBasis,
    avgEfficiencyKmPerL: computeFuelEfficiencyKmPerL(distSum, literSum),
    includedExpenses: INCLUDED_EXPENSES,
    excludedExpenses: EXCLUDED_EXPENSES,
  };
}

export interface DailySeriesPoint {
  date: string;
  day: string;
  revenue: number;
  fuelCost: number;
  maintenanceCost: number;
  operatingCost: number;
}

export function buildDailySeries(
  trips: TripLike[],
  fuelLogs: FuelLogLike[],
  maintenanceLogs: MaintenanceLogLike[],
  numDays = 7,
  asOfDate: Date = new Date(),
): DailySeriesPoint[] {
  return Array.from({ length: numDays }).map((_, i) => {
    const dt = new Date(
      Date.UTC(
        asOfDate.getUTCFullYear(),
        asOfDate.getUTCMonth(),
        asOfDate.getUTCDate() - (numDays - 1 - i),
      ),
    );
    const key = toIsoDateOnly(dt);
    const revenue = trips
      .filter((t) => t.status === "COMPLETED" && (t.completed_at ?? "").slice(0, 10) === key)
      .reduce((s, t) => s + safeNonNegative(t.revenue), 0);
    const fuelCost = fuelLogs
      .filter((f) => f.date === key)
      .reduce((s, f) => s + safeNonNegative(f.cost), 0);
    const maintenanceCost = maintenanceLogs
      .filter((m) => m.start_date === key)
      .reduce((s, m) => s + safeNonNegative(m.cost), 0);
    return {
      date: key,
      day: dt.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
      revenue,
      fuelCost,
      maintenanceCost,
      operatingCost: fuelCost + maintenanceCost,
    };
  });
}
