/**
 * Synthetic, non-production logistics dataset for the public /demo sandbox.
 * Zero Firebase imports and zero real personal information.
 */

export interface DemoVehicle {
  id: string;
  registration_number: string;
  name: string;
  model: string | null;
  type: "Heavy Truck" | "Medium Truck" | "Light Truck";
  region: "West" | "North" | "South" | "East";
  max_load_capacity: number;
  odometer: number;
  acquisition_cost: number;
  status: "AVAILABLE" | "ON_TRIP" | "IN_SHOP" | "RETIRED";
}

export interface DemoDriver {
  id: string;
  name: string;
  license_number: string;
  license_category: "HGV" | "MGV" | "LGV";
  license_expiry_date: string;
  contact_number: string | null;
  safety_score: number;
  status: "AVAILABLE" | "ON_TRIP" | "OFF_DUTY" | "SUSPENDED";
}

export interface DemoTrip {
  id: string;
  source: string;
  source_region: "West" | "North" | "South" | "East" | null;
  destination: string;
  destination_region: "West" | "North" | "South" | "East" | null;
  vehicle_id: string | null;
  driver_id: string | null;
  cargo_weight: number;
  planned_distance: number;
  actual_distance: number | null;
  fuel_consumed: number | null;
  revenue: number | null;
  status: "DRAFT" | "DISPATCHED" | "COMPLETED" | "CANCELLED";
  dispatched_at: string | null;
  completed_at: string | null;
  cancelled_at?: string | null;
}

export interface DemoFuelLog {
  id: string;
  vehicle_id: string | null;
  trip_id: string | null;
  driver_id: string | null;
  date: string;
  liters: number;
  cost: number;
  distance_km: number | null;
  anomaly_flag: boolean;
  anomaly_reason: string | null;
}

export interface DemoMaintenanceLog {
  id: string;
  vehicle_id: string | null;
  description: string;
  cost: number;
  status: "ACTIVE" | "CLOSED";
  start_date: string;
  end_date: string | null;
}

export interface DemoAuditEvent {
  id: string;
  created_at: string;
  actor_role: string;
  table_name: string;
  action: "INSERT" | "UPDATE" | "DELETE" | "RESET";
  summary: string;
}

export interface DemoDataset {
  vehicles: DemoVehicle[];
  drivers: DemoDriver[];
  trips: DemoTrip[];
  fuel_logs: DemoFuelLog[];
  maintenance_logs: DemoMaintenanceLog[];
  audit_logs: DemoAuditEvent[];
}

export type DemoRole = "admin" | "fleet_manager" | "financial_analyst" | "driver" | "viewer";

export const DEMO_DRIVER_PERSONA_ID = "drv-1";

function daysOffsetIso(offsetDays: number, refDate: Date = new Date()): string {
  const dt = new Date(
    Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate() + offsetDays),
  );
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createInitialDemoDataset(refDate: Date = new Date()): DemoDataset {
  const d = (offset: number) => daysOffsetIso(offset, refDate);
  const ts = (offset: number) => `${d(offset)}T09:30:00.000Z`;

  return {
    vehicles: [
      {
        id: "veh-1",
        registration_number: "MH-01-XX-1001",
        name: "Falcon 01 (Demo)",
        model: "Tata Prima 4028.S",
        type: "Heavy Truck",
        region: "West",
        max_load_capacity: 28000,
        odometer: 124500,
        acquisition_cost: 3800000,
        status: "ON_TRIP",
      },
      {
        id: "veh-2",
        registration_number: "MH-04-XX-1002",
        name: "Falcon 02 (Demo)",
        model: "Ashok Leyland 3520",
        type: "Heavy Truck",
        region: "West",
        max_load_capacity: 35000,
        odometer: 89230,
        acquisition_cost: 4200000,
        status: "AVAILABLE",
      },
      {
        id: "veh-3",
        registration_number: "DL-08-XX-2001",
        name: "Kestrel 01 (Demo)",
        model: "Eicher Pro 6028",
        type: "Medium Truck",
        region: "North",
        max_load_capacity: 18000,
        odometer: 56100,
        acquisition_cost: 2400000,
        status: "ON_TRIP",
      },
      {
        id: "veh-4",
        registration_number: "KA-05-XX-3001",
        name: "Kestrel 02 (Demo)",
        model: "BharatBenz 1617R",
        type: "Medium Truck",
        region: "South",
        max_load_capacity: 16000,
        odometer: 72400,
        acquisition_cost: 2200000,
        status: "IN_SHOP",
      },
      {
        id: "veh-5",
        registration_number: "TN-11-XX-3002",
        name: "Sparrow 01 (Demo)",
        model: "Tata Ace Gold",
        type: "Light Truck",
        region: "South",
        max_load_capacity: 1200,
        odometer: 34200,
        acquisition_cost: 650000,
        status: "AVAILABLE",
      },
      {
        id: "veh-6",
        registration_number: "HR-26-XX-2002",
        name: "Cargo 01 (Demo)",
        model: "Volvo FM 460",
        type: "Heavy Truck",
        region: "North",
        max_load_capacity: 40000,
        odometer: 156800,
        acquisition_cost: 5200000,
        status: "AVAILABLE",
      },
      {
        id: "veh-7",
        registration_number: "WB-02-XX-4001",
        name: "Cargo 02 (Demo)",
        model: "Scania G410",
        type: "Heavy Truck",
        region: "East",
        max_load_capacity: 38000,
        odometer: 198700,
        acquisition_cost: 5400000,
        status: "RETIRED",
      },
    ],
    drivers: [
      {
        id: "drv-1",
        name: "Arjun Demo",
        license_number: "SYN-MH01-0001",
        license_category: "HGV",
        license_expiry_date: d(420),
        contact_number: "+91 90000 00001",
        safety_score: 94,
        status: "ON_TRIP",
      },
      {
        id: "drv-2",
        name: "Meera Sample",
        license_number: "SYN-DL08-0002",
        license_category: "HGV",
        license_expiry_date: d(45), // Expiring soon (compliance alert!)
        contact_number: "+91 90000 00002",
        safety_score: 89,
        status: "AVAILABLE",
      },
      {
        id: "drv-3",
        name: "Rohan Test",
        license_number: "SYN-KA05-0003",
        license_category: "MGV",
        license_expiry_date: d(310),
        contact_number: "+91 90000 00003",
        safety_score: 91,
        status: "ON_TRIP",
      },
      {
        id: "drv-4",
        name: "Ananya Fixture",
        license_number: "SYN-TN11-0004",
        license_category: "LGV",
        license_expiry_date: d(500),
        contact_number: "+91 90000 00004",
        safety_score: 96,
        status: "AVAILABLE",
      },
      {
        id: "drv-5",
        name: "Vikram Mock",
        license_number: "SYN-HR26-0005",
        license_category: "HGV",
        license_expiry_date: d(-14), // Expired (blocks dispatch!)
        contact_number: "+91 90000 00005",
        safety_score: 76,
        status: "OFF_DUTY",
      },
      {
        id: "drv-6",
        name: "Kavya Placeholder",
        license_number: "SYN-GJ01-0006",
        license_category: "HGV",
        license_expiry_date: d(260),
        contact_number: "+91 90000 00006",
        safety_score: 84,
        status: "SUSPENDED",
      },
    ],
    trips: [
      {
        id: "trp-1",
        source: "Mumbai",
        source_region: "West",
        destination: "Pune",
        destination_region: "West",
        vehicle_id: "veh-1",
        driver_id: "drv-1",
        cargo_weight: 22000,
        planned_distance: 148,
        actual_distance: 152,
        fuel_consumed: 41,
        revenue: 68000,
        status: "COMPLETED",
        dispatched_at: ts(-6),
        completed_at: ts(-5),
      },
      {
        id: "trp-2",
        source: "Mumbai",
        source_region: "West",
        destination: "Ahmedabad",
        destination_region: "West",
        vehicle_id: "veh-2",
        driver_id: "drv-2",
        cargo_weight: 26000,
        planned_distance: 524,
        actual_distance: 530,
        fuel_consumed: 148,
        revenue: 162000,
        status: "COMPLETED",
        dispatched_at: ts(-4),
        completed_at: ts(-3),
      },
      {
        id: "trp-3",
        source: "Pune",
        source_region: "West",
        destination: "Nashik",
        destination_region: "West",
        vehicle_id: "veh-6",
        driver_id: "drv-1",
        cargo_weight: 18500,
        planned_distance: 210,
        actual_distance: 214,
        fuel_consumed: 58,
        revenue: 89000,
        status: "COMPLETED",
        dispatched_at: ts(-2),
        completed_at: ts(-1),
      },
      {
        id: "trp-4",
        source: "Surat",
        source_region: "West",
        destination: "Indore",
        destination_region: "West",
        vehicle_id: "veh-1",
        driver_id: "drv-1",
        cargo_weight: 21000,
        planned_distance: 448,
        actual_distance: null,
        fuel_consumed: null,
        revenue: 134000,
        status: "DISPATCHED",
        dispatched_at: ts(0),
        completed_at: null,
      },
      {
        id: "trp-5",
        source: "Delhi",
        source_region: "North",
        destination: "Jaipur",
        destination_region: "North",
        vehicle_id: "veh-3",
        driver_id: "drv-3",
        cargo_weight: 14000,
        planned_distance: 281,
        actual_distance: null,
        fuel_consumed: null,
        revenue: 78000,
        status: "DISPATCHED",
        dispatched_at: ts(-1),
        completed_at: null,
      },
      {
        id: "trp-6",
        source: "Chennai",
        source_region: "South",
        destination: "Mysuru",
        destination_region: "South",
        vehicle_id: "veh-5",
        driver_id: "drv-4",
        cargo_weight: 950,
        planned_distance: 482,
        actual_distance: null,
        fuel_consumed: null,
        revenue: 36000,
        status: "DRAFT",
        dispatched_at: null,
        completed_at: null,
      },
      {
        id: "trp-7",
        source: "Delhi",
        source_region: "North",
        destination: "Chandigarh",
        destination_region: "North",
        vehicle_id: "veh-6",
        driver_id: "drv-2",
        cargo_weight: 24000,
        planned_distance: 244,
        actual_distance: null,
        fuel_consumed: null,
        revenue: 64000,
        status: "CANCELLED",
        dispatched_at: null,
        completed_at: null,
        cancelled_at: ts(-3),
      },
    ],
    fuel_logs: [
      {
        id: "fl-1",
        vehicle_id: "veh-1",
        trip_id: "trp-1",
        driver_id: "drv-1",
        date: d(-5),
        liters: 110,
        cost: 10450,
        distance_km: 410,
        anomaly_flag: false,
        anomaly_reason: null,
      },
      {
        id: "fl-2",
        vehicle_id: "veh-2",
        trip_id: "trp-2",
        driver_id: "drv-2",
        date: d(-3),
        liters: 120,
        cost: 11400,
        distance_km: 432,
        anomaly_flag: false,
        anomaly_reason: null,
      },
      {
        id: "fl-3",
        vehicle_id: "veh-6",
        trip_id: "trp-3",
        driver_id: "drv-1",
        date: d(-2),
        liters: 115,
        cost: 10925,
        distance_km: 405,
        anomaly_flag: false,
        anomaly_reason: null,
      },
      {
        id: "fl-4",
        vehicle_id: "veh-3",
        trip_id: "trp-5",
        driver_id: "drv-3",
        date: d(-1),
        liters: 95,
        cost: 9025,
        distance_km: 390,
        anomaly_flag: false,
        anomaly_reason: null,
      },
      {
        id: "fl-5",
        vehicle_id: "veh-1",
        trip_id: "trp-4",
        driver_id: "drv-1",
        date: d(0),
        liters: 225,
        cost: 21375,
        distance_km: 420,
        anomaly_flag: true,
        anomaly_reason:
          "Refill volume (225L) is >1.5× baseline median (115.0L); Fuel efficiency (1.87 km/L) is <70% of baseline median (3.60 km/L)",
      },
    ],
    maintenance_logs: [
      {
        id: "mnt-1",
        vehicle_id: "veh-2",
        description: "Scheduled 20,000 km preventive service",
        cost: 18500,
        status: "CLOSED",
        start_date: d(-6),
        end_date: d(-5),
      },
      {
        id: "mnt-2",
        vehicle_id: "veh-5",
        description: "Tyre alignment & balancing",
        cost: 6200,
        status: "CLOSED",
        start_date: d(-4),
        end_date: d(-4),
      },
      {
        id: "mnt-3",
        vehicle_id: "veh-4",
        description: "Brake system inspection & pad replacement",
        cost: 12400,
        status: "ACTIVE",
        start_date: d(-1),
        end_date: null,
      },
    ],
    audit_logs: [
      {
        id: "aud-1",
        created_at: ts(-6),
        actor_role: "fleet_manager",
        table_name: "maintenance_logs",
        action: "INSERT",
        summary: "Opened preventive service for MH-04-XX-1002",
      },
      {
        id: "aud-2",
        created_at: ts(-1),
        actor_role: "fleet_manager",
        table_name: "trips",
        action: "UPDATE",
        summary: "Completed Pune → Nashik trip (veh-6 / drv-1 returned to AVAILABLE)",
      },
      {
        id: "aud-3",
        created_at: ts(0),
        actor_role: "admin",
        table_name: "fuel_logs",
        action: "INSERT",
        summary: "Flagged statistical anomaly on MH-01-XX-1001 (225L / 1.87 km/L)",
      },
    ],
  };
}
