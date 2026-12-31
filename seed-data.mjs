/**
 * seed-data.mjs
 * ─────────────────────────────────────────────────────────────────
 * Non-destructive, schema-validated synthetic data initializer for TransitOps.
 *
 * Authentication modes (operator-only, NEVER embeds credentials):
 *   1. Custom token via Firebase Admin SDK (`--admin-uid <uid>`) — recommended
 *      for Google Sign-In-only administrator accounts. Requires
 *      GOOGLE_APPLICATION_CREDENTIALS in production pointing to a local
 *      service account JSON stored OUTSIDE the repository.
 *      The short-lived custom token lives strictly in memory and is never
 *      printed, logged, or persisted.
 *   2. Email/password (`TRANSITOPS_ADMIN_EMAIL` + `TRANSITOPS_ADMIN_PASSWORD`)
 *      — for password-based accounts or local emulator testing.
 *
 * Safety guarantees:
 *   - NEVER deletes, clears, or overwrites existing operational records.
 *   - Refuses to seed if ANY target collection already contains data.
 *   - Validates every record, enum, numeric bound, date, uniqueness rule,
 *     foreign-key link, capacity limit, license eligibility, and active
 *     assignment conflict BEFORE writing a single record.
 *   - Verifies explicit target project `transitops-9d250` (and service account
 *     `project_id` when using `--admin-uid`) for production writes.
 *   - Confirms the existing Auth user already holds `admin: true` custom claim.
 *   - Writes records AND actor-bound `audit_logs` atomically via multi-path
 *     RTDB update, compatible with deployed strict `database.rules.json`.
 *
 * Flags:
 *   --admin-uid <uid>      Authenticate via short-lived Admin SDK custom token
 *   --dry-run              Validate target & records without writing anything
 *   --confirm-production   Required to initialize production (`transitops-9d250`)
 *
 * Usage (Production — Google Sign-In-only admin, transitops-9d250 ONLY):
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\path\service-account.json"
 *   node seed-data.mjs --admin-uid <your-admin-uid> --dry-run --confirm-production
 *   node seed-data.mjs --admin-uid <your-admin-uid> --confirm-production
 *
 * Usage (Local Emulator test):
 *   $env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"
 *   $env:FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9000"
 *   node seed-data.mjs --admin-uid <emulator-admin-uid>
 * ─────────────────────────────────────────────────────────────────
 */

import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  connectAuthEmulator,
} from "firebase/auth";
import {
  getDatabase,
  ref,
  get,
  push,
  update,
  serverTimestamp,
  connectDatabaseEmulator,
} from "firebase/database";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const EXPECTED_PRODUCTION_PROJECT_ID = "transitops-9d250";
const OPERATIONAL_TABLES = [
  "vehicles",
  "drivers",
  "trips",
  "fuel_logs",
  "maintenance_logs",
];

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx < 0) return null;
  const val = process.argv[idx + 1];
  return val && !val.startsWith("--") ? val.trim() : null;
}

// ── Load .env safely (without overriding explicit shell env vars) ──
const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, ".env");
try {
  const envContent = readFileSync(envPath, "utf8");
  for (const line of envContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (k && v && !process.env[k]) process.env[k] = v;
  }
} catch {
  // .env optional when env vars are exported directly
}

const confirmProd = process.argv.includes("--confirm-production");
const dryRun = process.argv.includes("--dry-run");
const adminUidFlagPresent = process.argv.includes("--admin-uid");
const adminUid = getArgValue("--admin-uid");

if (adminUidFlagPresent && !adminUid) {
  console.error("Missing UID value after --admin-uid.");
  process.exit(1);
}

const usingEmulator = Boolean(
  process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_DATABASE_EMULATOR_HOST,
);

const projectId = usingEmulator
  ? process.env.TRANSITOPS_EMULATOR_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    "demo-transitops"
  : process.env.VITE_FIREBASE_PROJECT_ID || "";

const databaseURL = usingEmulator
  ? `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1:9000"}?ns=${projectId}`
  : process.env.VITE_FIREBASE_DATABASE_URL || "";

// ── Strict Target Verification ─────────────────────────────────────
if (!usingEmulator) {
  if (!confirmProd) {
    console.error("Refusing to target a non-emulator database without --confirm-production.");
    console.error(
      "Test against local emulators first by setting FIREBASE_AUTH_EMULATOR_HOST and FIREBASE_DATABASE_EMULATOR_HOST.",
    );
    process.exit(1);
  }
  if (projectId !== EXPECTED_PRODUCTION_PROJECT_ID) {
    console.error(
      `Refusing to seed: VITE_FIREBASE_PROJECT_ID is "${projectId || "(unset)"}", expected "${EXPECTED_PRODUCTION_PROJECT_ID}".`,
    );
    process.exit(1);
  }
  if (!databaseURL.includes(EXPECTED_PRODUCTION_PROJECT_ID)) {
    console.error(
      `Refusing to seed: VITE_FIREBASE_DATABASE_URL does not target "${EXPECTED_PRODUCTION_PROJECT_ID}".`,
    );
    process.exit(1);
  }
}

// ── Shared Domain Validation Schemas (mirrors src/lib/schemas.ts) ──
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isValidIsoDate(value) {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const isoDateSchema = z.string().trim().refine(isValidIsoDate, "Invalid YYYY-MM-DD date");

const vehicleSchema = z.object({
  registration_number: z.string().trim().min(2).max(32),
  name: z.string().trim().min(1).max(80),
  model: z.string().trim().max(100).nullable(),
  type: z.enum(["Heavy Truck", "Medium Truck", "Light Truck"]),
  region: z.enum(["West", "North", "South", "East"]),
  max_load_capacity: z.number().finite().positive(),
  odometer: z.number().finite().min(0),
  acquisition_cost: z.number().finite().min(0),
  status: z.enum(["AVAILABLE", "ON_TRIP", "IN_SHOP", "RETIRED"]),
});

const driverSchema = z.object({
  name: z.string().trim().min(1).max(100),
  license_number: z.string().trim().min(4).max(40),
  license_category: z.enum(["HGV", "MGV", "LGV"]),
  license_expiry_date: isoDateSchema,
  contact_number: z.string().trim().max(32).nullable(),
  safety_score: z.number().finite().min(0).max(100),
  status: z.enum(["AVAILABLE", "ON_TRIP", "OFF_DUTY", "SUSPENDED"]),
});

const tripSchema = z.object({
  source: z.string().trim().min(1).max(100),
  source_region: z.enum(["West", "North", "South", "East"]).nullable(),
  destination: z.string().trim().min(1).max(100),
  destination_region: z.enum(["West", "North", "South", "East"]).nullable(),
  vehicle_id: z.string().trim().min(1).nullable(),
  driver_id: z.string().trim().min(1).nullable(),
  cargo_weight: z.number().finite().min(0),
  planned_distance: z.number().finite().positive(),
  actual_distance: z.number().finite().positive().nullable(),
  fuel_consumed: z.number().finite().positive().nullable(),
  revenue: z.number().finite().min(0).nullable(),
  status: z.enum(["DRAFT", "DISPATCHED", "COMPLETED", "CANCELLED"]),
  dispatched_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  cancelled_at: z.string().nullable().optional(),
});

const fuelLogSchema = z.object({
  vehicle_id: z.string().trim().min(1),
  trip_id: z.string().trim().min(1).nullable(),
  driver_id: z.string().trim().min(1).nullable(),
  date: isoDateSchema,
  liters: z.number().finite().positive(),
  cost: z.number().finite().min(0),
  distance_km: z.number().finite().min(0).nullable(),
  anomaly_flag: z.boolean(),
  anomaly_reason: z.string().trim().max(240).nullable(),
});

const maintenanceLogSchema = z.object({
  vehicle_id: z.string().trim().min(1),
  description: z.string().trim().min(1).max(240),
  cost: z.number().finite().min(0),
  status: z.enum(["ACTIVE", "CLOSED"]),
  start_date: isoDateSchema,
  end_date: isoDateSchema.nullable(),
});

const LICENSE_COMPATIBILITY = {
  "Heavy Truck": ["HGV"],
  "Medium Truck": ["HGV", "MGV"],
  "Light Truck": ["HGV", "MGV", "LGV"],
};

function daysOffsetIso(offsetDays, refDate = new Date()) {
  const dt = new Date(
    Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate() + offsetDays),
  );
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Generates a coherent, fully linked synthetic Indian regional logistics dataset.
 * Uses synthetic registration plates, license numbers, and placeholder phone numbers.
 */
function buildSyntheticDataset(refDate = new Date()) {
  const d = (offset) => daysOffsetIso(offset, refDate);
  const ts = (offset) => `${d(offset)}T09:30:00.000Z`;

  const vehicles = [
    { key: "veh-1", registration_number: "MH-01-XX-1001", name: "Falcon 01 (Seed)", model: "Tata Prima 4028.S", type: "Heavy Truck", region: "West", max_load_capacity: 28000, odometer: 124500, acquisition_cost: 3800000, status: "ON_TRIP" },
    { key: "veh-2", registration_number: "MH-04-XX-1002", name: "Falcon 02 (Seed)", model: "Ashok Leyland 3520", type: "Heavy Truck", region: "West", max_load_capacity: 35000, odometer: 89230, acquisition_cost: 4200000, status: "AVAILABLE" },
    { key: "veh-3", registration_number: "DL-08-XX-2001", name: "Kestrel 01 (Seed)", model: "Eicher Pro 6028", type: "Medium Truck", region: "North", max_load_capacity: 18000, odometer: 56100, acquisition_cost: 2400000, status: "ON_TRIP" },
    { key: "veh-4", registration_number: "KA-05-XX-3001", name: "Kestrel 02 (Seed)", model: "BharatBenz 1617R", type: "Medium Truck", region: "South", max_load_capacity: 16000, odometer: 72400, acquisition_cost: 2200000, status: "IN_SHOP" },
    { key: "veh-5", registration_number: "TN-11-XX-3002", name: "Sparrow 01 (Seed)", model: "Tata Ace Gold", type: "Light Truck", region: "South", max_load_capacity: 1200, odometer: 34200, acquisition_cost: 650000, status: "AVAILABLE" },
    { key: "veh-6", registration_number: "HR-26-XX-2002", name: "Cargo 01 (Seed)", model: "Volvo FM 460", type: "Heavy Truck", region: "North", max_load_capacity: 40000, odometer: 156800, acquisition_cost: 5200000, status: "AVAILABLE" },
    { key: "veh-7", registration_number: "WB-02-XX-4001", name: "Cargo 02 (Seed)", model: "Scania G410", type: "Heavy Truck", region: "East", max_load_capacity: 38000, odometer: 198700, acquisition_cost: 5400000, status: "RETIRED" },
  ];

  const drivers = [
    { key: "drv-1", name: "Arjun Demo", license_number: "SYN-MH01-0001", license_category: "HGV", license_expiry_date: d(420), contact_number: "+91 90000 00001", safety_score: 94, status: "ON_TRIP" },
    { key: "drv-2", name: "Meera Sample", license_number: "SYN-DL08-0002", license_category: "HGV", license_expiry_date: d(45), contact_number: "+91 90000 00002", safety_score: 89, status: "AVAILABLE" },
    { key: "drv-3", name: "Rohan Test", license_number: "SYN-KA05-0003", license_category: "MGV", license_expiry_date: d(310), contact_number: "+91 90000 00003", safety_score: 91, status: "ON_TRIP" },
    { key: "drv-4", name: "Ananya Fixture", license_number: "SYN-TN11-0004", license_category: "LGV", license_expiry_date: d(500), contact_number: "+91 90000 00004", safety_score: 96, status: "AVAILABLE" },
    { key: "drv-5", name: "Vikram Mock", license_number: "SYN-HR26-0005", license_category: "HGV", license_expiry_date: d(-14), contact_number: "+91 90000 00005", safety_score: 76, status: "OFF_DUTY" },
    { key: "drv-6", name: "Kavya Placeholder", license_number: "SYN-GJ01-0006", license_category: "HGV", license_expiry_date: d(260), contact_number: "+91 90000 00006", safety_score: 84, status: "SUSPENDED" },
  ];

  const trips = [
    { key: "trp-1", source: "Mumbai", source_region: "West", destination: "Pune", destination_region: "West", vehicle_id: "veh-1", driver_id: "drv-1", cargo_weight: 22000, planned_distance: 148, actual_distance: 152, fuel_consumed: 41, revenue: 68000, status: "COMPLETED", dispatched_at: ts(-6), completed_at: ts(-5), cancelled_at: null },
    { key: "trp-2", source: "Mumbai", source_region: "West", destination: "Ahmedabad", destination_region: "West", vehicle_id: "veh-2", driver_id: "drv-2", cargo_weight: 26000, planned_distance: 524, actual_distance: 530, fuel_consumed: 148, revenue: 162000, status: "COMPLETED", dispatched_at: ts(-4), completed_at: ts(-3), cancelled_at: null },
    { key: "trp-3", source: "Pune", source_region: "West", destination: "Nashik", destination_region: "West", vehicle_id: "veh-6", driver_id: "drv-1", cargo_weight: 18500, planned_distance: 210, actual_distance: 214, fuel_consumed: 58, revenue: 89000, status: "COMPLETED", dispatched_at: ts(-2), completed_at: ts(-1), cancelled_at: null },
    { key: "trp-4", source: "Surat", source_region: "West", destination: "Indore", destination_region: "West", vehicle_id: "veh-1", driver_id: "drv-1", cargo_weight: 21000, planned_distance: 448, actual_distance: null, fuel_consumed: null, revenue: 134000, status: "DISPATCHED", dispatched_at: ts(0), completed_at: null, cancelled_at: null },
    { key: "trp-5", source: "Delhi", source_region: "North", destination: "Jaipur", destination_region: "North", vehicle_id: "veh-3", driver_id: "drv-3", cargo_weight: 14000, planned_distance: 281, actual_distance: null, fuel_consumed: null, revenue: 78000, status: "DISPATCHED", dispatched_at: ts(-1), completed_at: null, cancelled_at: null },
    { key: "trp-6", source: "Chennai", source_region: "South", destination: "Mysuru", destination_region: "South", vehicle_id: "veh-5", driver_id: "drv-4", cargo_weight: 950, planned_distance: 482, actual_distance: null, fuel_consumed: null, revenue: 36000, status: "DRAFT", dispatched_at: null, completed_at: null, cancelled_at: null },
    { key: "trp-7", source: "Delhi", source_region: "North", destination: "Chandigarh", destination_region: "North", vehicle_id: "veh-6", driver_id: "drv-2", cargo_weight: 24000, planned_distance: 244, actual_distance: null, fuel_consumed: null, revenue: 64000, status: "CANCELLED", dispatched_at: null, completed_at: null, cancelled_at: ts(-3) },
  ];

  const fuel_logs = [
    { key: "fl-1", vehicle_id: "veh-1", trip_id: "trp-1", driver_id: "drv-1", date: d(-5), liters: 110, cost: 10450, distance_km: 410, anomaly_flag: false, anomaly_reason: null },
    { key: "fl-2", vehicle_id: "veh-2", trip_id: "trp-2", driver_id: "drv-2", date: d(-3), liters: 120, cost: 11400, distance_km: 432, anomaly_flag: false, anomaly_reason: null },
    { key: "fl-3", vehicle_id: "veh-6", trip_id: "trp-3", driver_id: "drv-1", date: d(-2), liters: 115, cost: 10925, distance_km: 405, anomaly_flag: false, anomaly_reason: null },
    { key: "fl-4", vehicle_id: "veh-3", trip_id: "trp-5", driver_id: "drv-3", date: d(-1), liters: 95, cost: 9025, distance_km: 390, anomaly_flag: false, anomaly_reason: null },
    { key: "fl-5", vehicle_id: "veh-1", trip_id: "trp-4", driver_id: "drv-1", date: d(0), liters: 225, cost: 21375, distance_km: 420, anomaly_flag: true, anomaly_reason: "Refill volume (225L) is >1.5x baseline median (115.0L); Fuel efficiency (1.87 km/L) is <70% of baseline median (3.60 km/L)" },
  ];

  const maintenance_logs = [
    { key: "mnt-1", vehicle_id: "veh-2", description: "Scheduled 20,000 km preventive service", cost: 18500, status: "CLOSED", start_date: d(-6), end_date: d(-5) },
    { key: "mnt-2", vehicle_id: "veh-5", description: "Tyre alignment & balancing", cost: 6200, status: "CLOSED", start_date: d(-4), end_date: d(-4) },
    { key: "mnt-3", vehicle_id: "veh-4", description: "Brake system inspection & pad replacement", cost: 12400, status: "ACTIVE", start_date: d(-1), end_date: null },
  ];

  return { vehicles, drivers, trips, fuel_logs, maintenance_logs };
}

function validateDataset(ds, refDate = new Date()) {
  const errors = [];
  const todayIso = daysOffsetIso(0, refDate);
  const vehMap = new Map();
  const drvMap = new Map();
  const trpMap = new Map();
  const regSeen = new Set();
  const licSeen = new Set();

  for (const row of ds.vehicles) {
    const { key, ...payload } = row;
    const parsed = vehicleSchema.safeParse(payload);
    if (!parsed.success) errors.push(`vehicles/${key}: ${parsed.error.issues[0].message}`);
    const regKey = payload.registration_number.toLowerCase();
    if (regSeen.has(regKey)) errors.push(`vehicles/${key}: duplicate registration ${payload.registration_number}`);
    regSeen.add(regKey);
    vehMap.set(key, parsed.data ?? payload);
  }

  for (const row of ds.drivers) {
    const { key, ...payload } = row;
    const parsed = driverSchema.safeParse(payload);
    if (!parsed.success) errors.push(`drivers/${key}: ${parsed.error.issues[0].message}`);
    const licKey = payload.license_number.toLowerCase();
    if (licSeen.has(licKey)) errors.push(`drivers/${key}: duplicate license ${payload.license_number}`);
    licSeen.add(licKey);
    drvMap.set(key, parsed.data ?? payload);
  }

  const activeVeh = new Set();
  const activeDrv = new Set();
  for (const row of ds.trips) {
    const { key, ...payload } = row;
    const parsed = tripSchema.safeParse(payload);
    if (!parsed.success) errors.push(`trips/${key}: ${parsed.error.issues[0].message}`);
    if (payload.source.toLowerCase() === payload.destination.toLowerCase()) {
      errors.push(`trips/${key}: source and destination cannot match`);
    }
    const v = payload.vehicle_id ? vehMap.get(payload.vehicle_id) : null;
    const d = payload.driver_id ? drvMap.get(payload.driver_id) : null;
    if ((payload.status === "DISPATCHED" || payload.status === "COMPLETED") && (!v || !d)) {
      errors.push(`trips/${key}: ${payload.status} trip requires valid vehicle_id and driver_id`);
    }
    if (v && payload.cargo_weight > v.max_load_capacity) {
      errors.push(`trips/${key}: cargo_weight exceeds ${payload.vehicle_id} max_load_capacity`);
    }
    if (v && d && !LICENSE_COMPATIBILITY[v.type]?.includes(d.license_category)) {
      errors.push(`trips/${key}: driver license ${d.license_category} incompatible with ${v.type}`);
    }
    if (payload.status === "DISPATCHED") {
      if (v && v.status !== "ON_TRIP") errors.push(`trips/${key}: dispatched vehicle must have status ON_TRIP`);
      if (d && d.status !== "ON_TRIP") errors.push(`trips/${key}: dispatched driver must have status ON_TRIP`);
      if (d && d.license_expiry_date < todayIso) errors.push(`trips/${key}: dispatched driver has expired license`);
      if (activeVeh.has(payload.vehicle_id)) errors.push(`trips/${key}: duplicate active vehicle ${payload.vehicle_id}`);
      if (activeDrv.has(payload.driver_id)) errors.push(`trips/${key}: duplicate active driver ${payload.driver_id}`);
      activeVeh.add(payload.vehicle_id);
      activeDrv.add(payload.driver_id);
    }
    trpMap.set(key, payload);
  }

  for (const row of ds.fuel_logs) {
    const { key, ...payload } = row;
    const parsed = fuelLogSchema.safeParse(payload);
    if (!parsed.success) errors.push(`fuel_logs/${key}: ${parsed.error.issues[0].message}`);
    if (!vehMap.has(payload.vehicle_id)) errors.push(`fuel_logs/${key}: missing vehicle ${payload.vehicle_id}`);
    if (payload.trip_id && !trpMap.has(payload.trip_id)) errors.push(`fuel_logs/${key}: missing trip ${payload.trip_id}`);
    if (payload.driver_id && !drvMap.has(payload.driver_id)) errors.push(`fuel_logs/${key}: missing driver ${payload.driver_id}`);
  }

  for (const row of ds.maintenance_logs) {
    const { key, ...payload } = row;
    const parsed = maintenanceLogSchema.safeParse(payload);
    if (!parsed.success) errors.push(`maintenance_logs/${key}: ${parsed.error.issues[0].message}`);
    if (payload.end_date && payload.end_date < payload.start_date) {
      errors.push(`maintenance_logs/${key}: end_date precedes start_date`);
    }
    if (payload.status === "CLOSED" && !payload.end_date) {
      errors.push(`maintenance_logs/${key}: CLOSED work order requires end_date`);
    }
    const v = vehMap.get(payload.vehicle_id);
    if (!v) errors.push(`maintenance_logs/${key}: missing vehicle ${payload.vehicle_id}`);
    if (payload.status === "ACTIVE" && v && v.status !== "IN_SHOP") {
      errors.push(`maintenance_logs/${key}: ACTIVE maintenance requires vehicle status IN_SHOP`);
    }
  }

  return errors;
}

/**
 * Mints a short-lived custom token strictly in memory for an EXISTING verified
 * administrator UID via modular Firebase Admin SDK. Never logs or persists the token.
 */
async function mintAdminCustomToken(targetUid) {
  const {
    initializeApp: initAdminApp,
    getApps: getAdminApps,
    getApp: getAdminApp,
    cert,
  } = await import("firebase-admin/app");
  const { getAuth: getAdminAuth } = await import("firebase-admin/auth");

  let adminApp;
  if (usingEmulator && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    adminApp = getAdminApps().length
      ? getAdminApp()
      : initAdminApp({ projectId }, "seed-admin");
  } else {
    const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
    if (!credPath) {
      throw new Error(
        "Missing GOOGLE_APPLICATION_CREDENTIALS pointing to a local Firebase service account JSON file (outside this repo).",
      );
    }
    const sa = JSON.parse(readFileSync(resolve(credPath), "utf8"));
    if (sa.project_id !== EXPECTED_PRODUCTION_PROJECT_ID) {
      throw new Error(
        `Service account project_id "${sa.project_id ?? "unknown"}" does not match expected project "${EXPECTED_PRODUCTION_PROJECT_ID}".`,
      );
    }
    if (!sa.private_key || !sa.client_email) {
      throw new Error("Service account JSON is missing required credential fields.");
    }
    adminApp = getAdminApps().length
      ? getAdminApp()
      : initAdminApp({ credential: cert(sa), projectId: sa.project_id }, "seed-admin");
  }

  const adminAuth = getAdminAuth(adminApp);
  const existingUser = await adminAuth.getUser(targetUid);
  if (existingUser.disabled) {
    throw new Error(`Refusing to seed: Auth user uid=${targetUid} is disabled.`);
  }
  if (existingUser.customClaims?.admin !== true) {
    throw new Error(
      `Refusing to seed: Auth user uid=${targetUid} does not already have custom claim admin: true.`,
    );
  }

  // Create short-lived custom token in memory only (never logged or saved to disk).
  return adminAuth.createCustomToken(targetUid);
}

async function main() {
  console.log("TransitOps — Non-Destructive Synthetic Data Initializer");
  console.log("─────────────────────────────────────────────────────────");
  console.log(`Mode:    ${dryRun ? "DRY RUN (no writes)" : "WRITE"}`);
  console.log(`Target:  ${usingEmulator ? "Local Firebase Emulator" : `PRODUCTION (${projectId})`}`);
  console.log(`Auth:    ${adminUid ? "Local Admin SDK custom token (--admin-uid)" : "Email/password env"}`);

  const dataset = buildSyntheticDataset();
  const validationErrors = validateDataset(dataset);
  if (validationErrors.length > 0) {
    console.error("Validation failed — refusing to seed:");
    for (const err of validationErrors) console.error("  -", err);
    process.exit(1);
  }
  console.log(
    `Validated dataset: ${dataset.vehicles.length} vehicles, ${dataset.drivers.length} drivers, ${dataset.trips.length} trips, ${dataset.fuel_logs.length} fuel_logs, ${dataset.maintenance_logs.length} maintenance_logs (0 errors).`,
  );

  const hasEmailCreds = Boolean(
    process.env.TRANSITOPS_ADMIN_EMAIL?.trim() && process.env.TRANSITOPS_ADMIN_PASSWORD,
  );
  if (dryRun && !adminUid && !hasEmailCreds) {
    console.log("Dry run complete (no auth credentials supplied; skipped remote emptiness check).");
    process.exit(0);
  }

  const firebaseConfig = {
    apiKey: process.env.VITE_FIREBASE_API_KEY || "demo-api-key",
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || "localhost",
    databaseURL,
    projectId,
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.VITE_FIREBASE_APP_ID,
  };

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const rtdb = getDatabase(app);

  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, {
      disableWarnings: true,
    });
  }
  if (process.env.FIREBASE_DATABASE_EMULATOR_HOST) {
    const [host, portStr] = process.env.FIREBASE_DATABASE_EMULATOR_HOST.split(":");
    connectDatabaseEmulator(rtdb, host, Number(portStr));
  }

  let cred;
  if (adminUid) {
    let customToken = await mintAdminCustomToken(adminUid);
    cred = await signInWithCustomToken(auth, customToken);
    customToken = null;
  } else {
    const adminEmail = process.env.TRANSITOPS_ADMIN_EMAIL?.trim();
    const adminPassword = process.env.TRANSITOPS_ADMIN_PASSWORD;
    if (!adminEmail || !adminPassword) {
      console.error(
        "Provide either --admin-uid <uid> (with GOOGLE_APPLICATION_CREDENTIALS) or TRANSITOPS_ADMIN_EMAIL/TRANSITOPS_ADMIN_PASSWORD.",
      );
      process.exit(1);
    }
    cred = await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
  }

  const tokenRes = await cred.user.getIdTokenResult(true);
  if (tokenRes.claims.admin !== true) {
    console.error(
      `Refusing to seed: signed-in user (uid=${cred.user.uid}) does not have the trusted admin custom claim.`,
    );
    process.exit(1);
  }
  console.log(`Authenticated verified admin (uid=${cred.user.uid}).`);

  // Non-destructive guard: inspect every target table and refuse if ANY is non-empty.
  const existingCounts = {};
  for (const table of OPERATIONAL_TABLES) {
    const snap = await get(ref(rtdb, table));
    const val = snap.val();
    existingCounts[table] = val && typeof val === "object" ? Object.keys(val).length : 0;
  }

  const nonEmpty = Object.entries(existingCounts).filter(([, count]) => count > 0);
  if (nonEmpty.length > 0) {
    console.error("Non-destructive safety stop — existing operational records detected:");
    for (const [table, count] of Object.entries(existingCounts)) {
      console.error(`  ${table}: ${count} existing record(s)`);
    }
    console.error("Refusing to overwrite or duplicate existing data. No writes were performed.");
    process.exit(1);
  }

  if (dryRun) {
    console.log("Dry run complete: all target operational collections are empty and ready to seed.");
    process.exit(0);
  }

  // Atomic multi-path write with actor-bound, server-timestamped audit_logs
  const nowIso = new Date().toISOString();
  const updates = {};
  let auditCount = 0;

  for (const table of OPERATIONAL_TABLES) {
    for (const row of dataset[table]) {
      const { key, ...payload } = row;
      const cleanRecord = { ...payload, created_at: nowIso, updated_at: nowIso };
      updates[`${table}/${key}`] = cleanRecord;

      const auditKey = push(ref(rtdb, "audit_logs")).key;
      updates[`audit_logs/${auditKey}`] = {
        table_name: table,
        action: "INSERT",
        record_id: key,
        actor_id: cred.user.uid,
        actor_email: cred.user.email ?? null,
        old_data: null,
        new_data: { ...cleanRecord, id: key },
        created_at: nowIso,
        created_ts: serverTimestamp(),
      };
      auditCount++;
    }
  }

  await update(ref(rtdb), updates);
  console.log("Atomic non-destructive initialization complete:");
  for (const table of OPERATIONAL_TABLES) {
    console.log(`  ${table}: inserted ${dataset[table].length}`);
  }
  console.log(`  audit_logs: appended ${auditCount}`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
