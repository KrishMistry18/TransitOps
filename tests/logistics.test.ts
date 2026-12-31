import { describe, expect, it } from "vitest";
import {
  assessFuelLogAnomaly,
  buildDailySeries,
  computeCostPerLiter,
  computeFinancialSummary,
  computeFuelEfficiencyKmPerL,
  computeMaintenanceVehicleStatus,
  computeTripSideEffects,
  isLicenseExpired,
  isLicenseExpiringSoon,
  validateMaintenanceOrder,
  validateTripDispatch,
  validateTripTransition,
  type DriverLike,
  type FuelLogLike,
  type MaintenanceLogLike,
  type TripLike,
  type VehicleLike,
} from "@/lib/logistics";

const refDate = new Date("2026-12-31T00:00:00.000Z");

const vehicles: VehicleLike[] = [
  {
    id: "v-avail",
    registration_number: "MH-01-XX-1001",
    name: "Truck A",
    type: "Heavy Truck",
    max_load_capacity: 25000,
    odometer: 100000,
    acquisition_cost: 3000000,
    status: "AVAILABLE",
    region: "West",
  },
  {
    id: "v-trip",
    registration_number: "MH-02-XX-1002",
    name: "Truck B",
    type: "Heavy Truck",
    max_load_capacity: 30000,
    odometer: 80000,
    acquisition_cost: 3500000,
    status: "ON_TRIP",
    region: "West",
  },
  {
    id: "v-shop",
    registration_number: "DL-01-XX-2001",
    name: "Truck C",
    type: "Medium Truck",
    max_load_capacity: 15000,
    odometer: 50000,
    acquisition_cost: 2000000,
    status: "IN_SHOP",
    region: "North",
  },
  {
    id: "v-retired",
    registration_number: "KA-01-XX-3001",
    name: "Truck D",
    type: "Light Truck",
    max_load_capacity: 1000,
    odometer: 250000,
    acquisition_cost: 500000,
    status: "RETIRED",
    region: "South",
  },
];

const drivers: DriverLike[] = [
  {
    id: "d-avail",
    name: "Valid HGV",
    license_number: "SYN-001",
    license_category: "HGV",
    license_expiry_date: "2028-01-01",
    safety_score: 92,
    status: "AVAILABLE",
  },
  {
    id: "d-expired",
    name: "Expired HGV",
    license_number: "SYN-002",
    license_category: "HGV",
    license_expiry_date: "2026-12-01",
    safety_score: 85,
    status: "AVAILABLE",
  },
  {
    id: "d-lgv",
    name: "LGV Only",
    license_number: "SYN-003",
    license_category: "LGV",
    license_expiry_date: "2028-06-01",
    safety_score: 90,
    status: "AVAILABLE",
  },
  {
    id: "d-trip",
    name: "Busy Driver",
    license_number: "SYN-004",
    license_category: "HGV",
    license_expiry_date: "2028-06-01",
    safety_score: 88,
    status: "ON_TRIP",
  },
  {
    id: "d-suspended",
    name: "Suspended Driver",
    license_number: "SYN-005",
    license_category: "HGV",
    license_expiry_date: "2028-06-01",
    safety_score: 70,
    status: "SUSPENDED",
  },
];

const existingTrips: TripLike[] = [
  {
    id: "t-active",
    source: "Mumbai",
    destination: "Pune",
    vehicle_id: "v-trip",
    driver_id: "d-trip",
    cargo_weight: 20000,
    planned_distance: 150,
    revenue: 90000,
    status: "DISPATCHED",
  },
  {
    id: "t-done",
    source: "Pune",
    destination: "Nashik",
    vehicle_id: "v-avail",
    driver_id: "d-avail",
    cargo_weight: 18000,
    planned_distance: 200,
    actual_distance: 210,
    fuel_consumed: 60,
    revenue: 100000,
    status: "COMPLETED",
    completed_at: "2026-12-30T10:00:00.000Z",
  },
  {
    id: "t-cancelled",
    source: "Delhi",
    destination: "Agra",
    vehicle_id: "v-avail",
    driver_id: "d-avail",
    cargo_weight: 10000,
    planned_distance: 230,
    revenue: 75000,
    status: "CANCELLED",
  },
];

describe("Trip lifecycle & dispatch validation", () => {
  it("allows valid lifecycle transitions and blocks reopening terminal states", () => {
    expect(validateTripTransition("DRAFT", "DISPATCHED")).toBeNull();
    expect(validateTripTransition("DRAFT", "CANCELLED")).toBeNull();
    expect(validateTripTransition("DISPATCHED", "COMPLETED")).toBeNull();
    expect(validateTripTransition("DISPATCHED", "CANCELLED")).toBeNull();
    expect(validateTripTransition("COMPLETED", "DRAFT")).toMatch(/terminal/i);
    expect(validateTripTransition("COMPLETED", "DISPATCHED")).toMatch(/terminal/i);
    expect(validateTripTransition("CANCELLED", "COMPLETED")).toMatch(/terminal/i);
  });

  it("permits dispatching an available vehicle and eligible driver within capacity", () => {
    const res = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-avail",
      driverId: "d-avail",
      cargoWeight: 20000,
      plannedDistance: 300,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it("rejects overloaded cargo weight", () => {
    const res = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-avail",
      driverId: "d-avail",
      cargoWeight: 30000, // exceeds 25000 kg
      plannedDistance: 300,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes("exceeds"))).toBe(true);
  });

  it("rejects unavailable/in-shop/retired vehicles and suspended/busy drivers", () => {
    const shopRes = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-shop",
      driverId: "d-avail",
      cargoWeight: 5000,
      plannedDistance: 200,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(shopRes.valid).toBe(false);
    expect(shopRes.errors.some((e) => e.includes("IN SHOP"))).toBe(true);

    const retiredRes = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-retired",
      driverId: "d-lgv",
      cargoWeight: 500,
      plannedDistance: 100,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(retiredRes.valid).toBe(false);
    expect(retiredRes.errors.some((e) => e.includes("RETIRED"))).toBe(true);

    const suspRes = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-avail",
      driverId: "d-suspended",
      cargoWeight: 5000,
      plannedDistance: 100,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(suspRes.valid).toBe(false);
    expect(suspRes.errors.some((e) => e.includes("SUSPENDED"))).toBe(true);
  });

  it("rejects duplicate assignments and expired/incompatible driver licenses", () => {
    const dupRes = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-trip",
      driverId: "d-trip",
      cargoWeight: 5000,
      plannedDistance: 100,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(dupRes.valid).toBe(false);
    expect(dupRes.errors.some((e) => e.includes("already assigned"))).toBe(true);

    const expRes = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-avail",
      driverId: "d-expired",
      cargoWeight: 5000,
      plannedDistance: 100,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(expRes.valid).toBe(false);
    expect(expRes.errors.some((e) => e.includes("expired"))).toBe(true);

    const classRes = validateTripDispatch({
      nextStatus: "DISPATCHED",
      vehicleId: "v-avail",
      driverId: "d-lgv",
      cargoWeight: 5000,
      plannedDistance: 100,
      vehicles,
      drivers,
      trips: existingTrips,
      asOfDate: refDate,
    });
    expect(classRes.valid).toBe(false);
    expect(classRes.errors.some((e) => e.includes("not eligible"))).toBe(true);
  });

  it("rejects negative distances, cargo, fuel, and revenue", () => {
    const res = validateTripDispatch({
      nextStatus: "DRAFT",
      cargoWeight: -10,
      plannedDistance: 0,
      actualDistance: -5,
      fuelConsumed: 0,
      revenue: -100,
      vehicles,
      drivers,
      trips: [],
      asOfDate: refDate,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(5);
  });

  it("computes vehicle/driver lifecycle side effects on dispatch and completion", () => {
    const disp = computeTripSideEffects({
      previousTrip: { ...existingTrips[0], status: "DRAFT" },
      nextStatus: "DISPATCHED",
      vehicleId: "v-avail",
      driverId: "d-avail",
      vehicles,
      nowIso: "2026-12-31T10:00:00.000Z",
    });
    expect(disp.vehiclePatch).toEqual({ id: "v-avail", status: "ON_TRIP" });
    expect(disp.driverPatch).toEqual({ id: "d-avail", status: "ON_TRIP" });

    const done = computeTripSideEffects({
      previousTrip: existingTrips[0],
      nextStatus: "COMPLETED",
      vehicleId: "v-avail",
      driverId: "d-avail",
      actualDistance: 250,
      vehicles,
      nowIso: "2026-12-31T12:00:00.000Z",
    });
    expect(done.vehiclePatch).toEqual({ id: "v-avail", status: "AVAILABLE", odometer: 100250 });
    expect(done.driverPatch).toEqual({ id: "d-avail", status: "AVAILABLE" });
  });

  it("evaluates license expiry and expiring-soon windows accurately", () => {
    expect(isLicenseExpired("2026-12-30", refDate)).toBe(true);
    expect(isLicenseExpired("2026-12-31", refDate)).toBe(false);
    expect(isLicenseExpired("not-a-date", refDate)).toBe(true);
    expect(isLicenseExpiringSoon("2027-02-01", 90, refDate)).toBe(true);
    expect(isLicenseExpiringSoon("2027-06-01", 90, refDate)).toBe(false);
  });
});

describe("Maintenance validation & vehicle shop sync", () => {
  it("blocks end_date earlier than start_date and active maintenance on ON_TRIP vehicle", () => {
    const dateErr = validateMaintenanceOrder({
      vehicleId: "v-avail",
      status: "CLOSED",
      startDate: "2026-12-20",
      endDate: "2026-12-10",
      cost: 5000,
      vehicles,
    });
    expect(dateErr.valid).toBe(false);

    const onTripErr = validateMaintenanceOrder({
      vehicleId: "v-trip",
      status: "ACTIVE",
      startDate: "2026-12-31",
      cost: 5000,
      vehicles,
    });
    expect(onTripErr.valid).toBe(false);
  });

  it("syncs vehicle status between AVAILABLE and IN_SHOP when work orders open/close", () => {
    expect(
      computeMaintenanceVehicleStatus({
        vehicleId: "v-avail",
        nextStatus: "ACTIVE",
        maintenanceLogs: [],
        vehicles,
      }),
    ).toBe("IN_SHOP");

    const oneActive: MaintenanceLogLike[] = [
      {
        id: "m-1",
        vehicle_id: "v-shop",
        description: "Brakes",
        cost: 8000,
        status: "ACTIVE",
        start_date: "2026-12-28",
      },
    ];
    expect(
      computeMaintenanceVehicleStatus({
        vehicleId: "v-shop",
        currentLogId: "m-1",
        nextStatus: "CLOSED",
        maintenanceLogs: oneActive,
        vehicles,
      }),
    ).toBe("AVAILABLE");
  });
});

describe("Fuel efficiency & statistical anomaly detection", () => {
  const baseline: FuelLogLike[] = [
    { id: "f1", vehicle_id: "v-avail", date: "2026-12-20", liters: 100, cost: 9500, distance_km: 360 },
    { id: "f2", vehicle_id: "v-avail", date: "2026-12-22", liters: 105, cost: 9975, distance_km: 378 },
    { id: "f3", vehicle_id: "v-avail", date: "2026-12-24", liters: 110, cost: 10450, distance_km: 396 },
  ];

  it("handles valid, zero, and negative inputs safely without NaN/Infinity", () => {
    expect(computeFuelEfficiencyKmPerL(360, 100)).toBe(3.6);
    expect(computeFuelEfficiencyKmPerL(360, 0)).toBeNull();
    expect(computeFuelEfficiencyKmPerL(-10, 50)).toBeNull();
    expect(computeCostPerLiter(9500, 100)).toBe(95);
    expect(computeCostPerLiter(-10, 100)).toBeNull();
    expect(computeCostPerLiter(100, 0)).toBeNull();
  });

  it("flags volume spikes, efficiency drops, price deviations, and tank ceilings", () => {
    const normal = assessFuelLogAnomaly(
      { vehicle_id: "v-avail", liters: 108, cost: 10260, distance_km: 380 },
      baseline,
      "Heavy Truck",
    );
    expect(normal.anomaly_flag).toBe(false);

    const anomaly = assessFuelLogAnomaly(
      { vehicle_id: "v-avail", liters: 210, cost: 28000, distance_km: 380 },
      baseline,
      "Heavy Truck",
    );
    expect(anomaly.anomaly_flag).toBe(true);
    expect(anomaly.anomaly_reason).toContain("1.5×");
    expect(anomaly.anomaly_reason).toContain("median");
    expect(anomaly.anomaly_reason).toContain("70%");

    const lightCeiling = assessFuelLogAnomaly(
      { vehicle_id: "v-retired", liters: 180, cost: 17100 },
      [],
      "Light Truck",
    );
    expect(lightCeiling.anomaly_flag).toBe(true);
    expect(lightCeiling.anomaly_reason).toContain("ceiling");
  });
});

describe("Financial summary & daily series integrity", () => {
  const fuelLogs: FuelLogLike[] = [
    { id: "f1", vehicle_id: "v-avail", date: "2026-12-30", liters: 100, cost: 10000, distance_km: 350 },
    { id: "f2", vehicle_id: "v-avail", date: "2026-12-31", liters: 50, cost: 5000, distance_km: 150 },
  ];
  const maintLogs: MaintenanceLogLike[] = [
    { id: "m1", vehicle_id: "v-shop", description: "Service", cost: 15000, status: "CLOSED", start_date: "2026-12-30", end_date: "2026-12-31" },
  ];

  it("counts ONLY completed trips as realized revenue and separates pipeline revenue", () => {
    const summary = computeFinancialSummary(vehicles, existingTrips, fuelLogs, maintLogs);
    expect(summary.realizedRevenue).toBe(100000);
    expect(summary.pipelineRevenue).toBe(90000); // dispatched trip; cancelled excluded from both!
    expect(summary.fuelCost).toBe(15000);
    expect(summary.maintenanceCost).toBe(15000);
    expect(summary.directOperatingCosts).toBe(30000);
    expect(summary.grossContribution).toBe(70000);
    expect(summary.contributionMarginPct).toBe(70);
    expect(summary.avgEfficiencyKmPerL).toBe(3.33);
    expect(summary.excludedExpenses.length).toBeGreaterThanOrEqual(5);
  });

  it("builds UTC-safe 7-day series summing fuel and maintenance accurately", () => {
    const series = buildDailySeries(existingTrips, fuelLogs, maintLogs, 7, refDate);
    expect(series).toHaveLength(7);
    const dec30 = series.find((d) => d.date === "2026-12-30");
    expect(dec30?.revenue).toBe(100000);
    expect(dec30?.fuelCost).toBe(10000);
    expect(dec30?.maintenanceCost).toBe(15000);
    expect(dec30?.operatingCost).toBe(25000);
  });
});
