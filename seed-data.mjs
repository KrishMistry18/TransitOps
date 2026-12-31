/**
 * seed-data.mjs
 * ─────────────────────────────────────────────────────────────────
 * Seeds a Firebase RTDB instance (recommended: local Emulator!) with the
 * synthetic CSV files in ./data/*.csv.
 *
 * Security requirements:
 *   - NEVER embeds credentials.
 *   - Requires TRANSITOPS_ADMIN_EMAIL and TRANSITOPS_ADMIN_PASSWORD in env.
 *   - Refuses to wipe/seed production unless --confirm-production is passed.
 *   - Connects to the local RTDB/Auth emulators automatically when
 *     FIREBASE_AUTH_EMULATOR_HOST / FIREBASE_DATABASE_EMULATOR_HOST are set.
 *
 * Usage (local emulator example):
 *   $env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"
 *   $env:FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9000"
 *   $env:TRANSITOPS_ADMIN_EMAIL="admin@local.test"
 *   $env:TRANSITOPS_ADMIN_PASSWORD="<your-temp-emulator-password>"
 *   node seed-data.mjs
 * ─────────────────────────────────────────────────────────────────
 */

import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, connectAuthEmulator } from "firebase/auth";
import { getDatabase, ref, set, remove, get, push, connectDatabaseEmulator } from "firebase/database";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, ".env");
let envContent = "";
try {
  envContent = readFileSync(envPath, "utf8");
} catch {
  // .env optional
}
for (const line of envContent.split("\n")) {
  const [key, ...rest] = line.split("=");
  const k = key?.trim();
  const v = rest.join("=").trim().replace(/^["']|["']$/g, "");
  if (k && !k.startsWith("#") && v && !process.env[k]) process.env[k] = v;
}

const adminEmail = process.env.TRANSITOPS_ADMIN_EMAIL?.trim();
const adminPassword = process.env.TRANSITOPS_ADMIN_PASSWORD;
const confirmProd = process.argv.includes("--confirm-production");
const usingEmulator = Boolean(
  process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_DATABASE_EMULATOR_HOST,
);

if (!adminEmail || !adminPassword) {
  console.error(
    "Missing required environment variables: TRANSITOPS_ADMIN_EMAIL and TRANSITOPS_ADMIN_PASSWORD.",
  );
  process.exit(1);
}

if (!usingEmulator && !confirmProd) {
  console.error(
    "Refusing to modify a non-emulator database without --confirm-production flag.",
  );
  console.error(
    "Set FIREBASE_AUTH_EMULATOR_HOST and FIREBASE_DATABASE_EMULATOR_HOST to seed the local emulator safely.",
  );
  process.exit(1);
}

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY || "demo-api-key",
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || "localhost",
  databaseURL:
    process.env.VITE_FIREBASE_DATABASE_URL ||
    `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1:9000"}?ns=transitops-demo`,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || "transitops-demo",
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

function splitCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuote = !inQuote;
    else if (ch === "," && !inQuote) {
      result.push(cur);
      cur = "";
    } else cur += ch;
  }
  result.push(cur);
  return result;
}

function parseCsv(content) {
  const lines = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitCsvLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h.trim()] = (vals[i] ?? "").trim();
    });
    return row;
  });
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function bool(v) {
  return /^(yes|true|1)$/i.test(String(v));
}
function nullable(v) {
  return v === "" || v == null ? null : v;
}

async function clearTable(table) {
  const snap = await get(ref(rtdb, table));
  const val = snap.val();
  if (!val) return 0;
  const keys = Object.keys(val);
  await remove(ref(rtdb, table));
  return keys.length;
}

async function main() {
  console.log("TransitOps — Synthetic Data Seeder");
  console.log(usingEmulator ? "Target: Local Firebase Emulator" : "Target: PRODUCTION (--confirm-production)");

  await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
  const now = new Date().toISOString();

  // Map vehicles first so fuel_logs and maintenance_logs link by real ID
  const vehicleIdByReg = new Map();

  const tables = [
    {
      file: "fleet.csv",
      table: "vehicles",
      mapFn: (r) => ({
        registration_number: r["Registration"],
        name: r["Name"],
        model: nullable(r["Model"]),
        type: r["Type"],
        region: r["Region"],
        max_load_capacity: num(r["Capacity (kg)"]),
        odometer: num(r["Odometer"]),
        acquisition_cost: num(r["Cost"]),
        status: r["Status"] || "AVAILABLE",
      }),
    },
    {
      file: "drivers.csv",
      table: "drivers",
      mapFn: (r) => ({
        name: r["Name"],
        license_number: r["License"],
        license_category: r["Category"],
        license_expiry_date: r["Expiry"],
        contact_number: nullable(r["Contact"]),
        safety_score: num(r["Safety"]),
        status: r["Status"] || "AVAILABLE",
      }),
    },
    {
      file: "trips.csv",
      table: "trips",
      mapFn: (r) => ({
        source: r["Source"],
        source_region: nullable(r["From region"]),
        destination: r["Destination"],
        destination_region: nullable(r["To region"]),
        vehicle_id: null,
        driver_id: null,
        cargo_weight: num(r["Cargo (kg)"]),
        planned_distance: num(r["Distance (km)"]),
        actual_distance: nullable(r["Actual (km)"]) ? num(r["Actual (km)"]) : null,
        fuel_consumed: null,
        revenue: nullable(r["Revenue"]) ? num(r["Revenue"]) : null,
        status: r["Status"] || "DRAFT",
        dispatched_at: null,
        completed_at: null,
      }),
    },
    {
      file: "fuel_logs.csv",
      table: "fuel_logs",
      mapFn: (r) => ({
        vehicle_id: vehicleIdByReg.get(r["Vehicle"]) ?? nullable(r["Vehicle"]),
        trip_id: null,
        driver_id: null,
        date: r["Date"],
        liters: num(r["Liters"]),
        cost: num(r["Cost"]),
        anomaly_flag: bool(r["Anomaly"]),
        anomaly_reason: nullable(r["Reason"]),
      }),
    },
    {
      file: "maintenance.csv",
      table: "maintenance_logs",
      mapFn: (r) => ({
        vehicle_id: vehicleIdByReg.get(r["Vehicle"]) ?? nullable(r["Vehicle"]),
        description: r["Description"],
        start_date: r["Start"],
        end_date: nullable(r["End"]),
        cost: num(r["Cost"]),
        status: r["Status"] || "ACTIVE",
      }),
    },
  ];

  for (const { file, table, mapFn } of tables) {
    const filePath = resolve(__dirname, "data", file);
    let content;
    try {
      content = readFileSync(filePath, "utf8");
    } catch {
      console.warn(`  Skipping missing ${file}`);
      continue;
    }
    const rows = parseCsv(content);
    if (rows.length === 0) continue;

    const cleared = await clearTable(table);
    let inserted = 0;
    for (const r of rows) {
      const mapped = mapFn(r);
      const node = push(ref(rtdb, table));
      await set(node, { ...mapped, created_at: now, updated_at: now });
      if (table === "vehicles" && mapped.registration_number) {
        vehicleIdByReg.set(mapped.registration_number, node.key);
      }
      inserted++;
    }
    console.log(`  ${table}: cleared ${cleared}, inserted ${inserted}`);
  }

  console.log("Seeding complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
