import { readFileSync } from "fs";
import { resolve } from "path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  ref,
  get,
  set,
  update,
  remove,
  query,
  orderByChild,
  equalTo,
  serverTimestamp,
} from "firebase/database";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "transitops-security-test";
const DB_URL = `http://127.0.0.1:9000/?ns=${PROJECT_ID}`;

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), "database.rules.json"), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      host: "127.0.0.1",
      port: 9000,
      rules,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearDatabase();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.database(DB_URL);
    await set(ref(db), {
      user_profiles: {
        "uid-admin": {
          uid: "uid-admin",
          email: "admin@test.invalid",
          display_name: "Admin Test",
          roles: ["admin"],
          status: "approved",
        },
        "uid-fm": {
          uid: "uid-fm",
          email: "fm@test.invalid",
          display_name: "Fleet Manager",
          roles: ["fleet_manager"],
          status: "approved",
        },
        "uid-fa": {
          uid: "uid-fa",
          email: "fa@test.invalid",
          display_name: "Financial Analyst",
          roles: ["financial_analyst"],
          status: "approved",
        },
        "uid-drv1": {
          uid: "uid-drv1",
          email: "drv1@test.invalid",
          display_name: "Driver One",
          roles: ["driver"],
          status: "approved",
          driver_id: "drv-1",
        },
        "uid-drv2": {
          uid: "uid-drv2",
          email: "drv2@test.invalid",
          display_name: "Driver Two",
          roles: ["driver"],
          status: "approved",
          driver_id: "drv-2",
        },
        "uid-viewer": {
          uid: "uid-viewer",
          email: "viewer@test.invalid",
          display_name: "Viewer",
          roles: ["viewer"],
          status: "approved",
        },
        "uid-pending": {
          uid: "uid-pending",
          email: "pending@test.invalid",
          display_name: "Pending User",
          roles: ["viewer"],
          requested_role: "fleet_manager",
          status: "pending",
        },
        "uid-rejected": {
          uid: "uid-rejected",
          email: "rejected@test.invalid",
          display_name: "Rejected User",
          roles: ["fleet_manager"],
          status: "rejected",
        },
      },
      vehicles: {
        "veh-1": {
          registration_number: "MH-01-XX-1001",
          name: "Alpha",
          type: "Heavy Truck",
          region: "West",
          max_load_capacity: 25000,
          odometer: 10000,
          acquisition_cost: 3000000,
          status: "AVAILABLE",
        },
      },
      drivers: {
        "drv-1": {
          name: "Driver One",
          license_number: "SYN-0001",
          license_category: "HGV",
          license_expiry_date: "2028-01-01",
          contact_number: "+91 90000 00001",
          safety_score: 92,
          status: "AVAILABLE",
          user_id: "uid-drv1",
        },
        "drv-2": {
          name: "Driver Two",
          license_number: "SYN-0002",
          license_category: "HGV",
          license_expiry_date: "2028-02-01",
          contact_number: "+91 90000 00002",
          safety_score: 88,
          status: "AVAILABLE",
          user_id: "uid-drv2",
        },
      },
      trips: {
        "trp-1": {
          source: "Mumbai",
          destination: "Pune",
          vehicle_id: "veh-1",
          driver_id: "drv-1",
          cargo_weight: 10000,
          planned_distance: 150,
          status: "DISPATCHED",
        },
        "trp-2": {
          source: "Delhi",
          destination: "Jaipur",
          vehicle_id: "veh-1",
          driver_id: "drv-2",
          cargo_weight: 12000,
          planned_distance: 280,
          status: "DISPATCHED",
        },
      },
      fuel_logs: {
        "fl-1": {
          vehicle_id: "veh-1",
          driver_id: "drv-1",
          date: "2026-12-30",
          liters: 100,
          cost: 9500,
        },
        "fl-2": {
          vehicle_id: "veh-1",
          driver_id: "drv-2",
          date: "2026-12-30",
          liters: 120,
          cost: 11400,
        },
      },
      maintenance_logs: {
        "mnt-1": {
          vehicle_id: "veh-1",
          description: "Oil change",
          start_date: "2026-12-25",
          cost: 8000,
          status: "CLOSED",
        },
      },
      audit_logs: {
        "aud-1": {
          table_name: "vehicles",
          action: "INSERT",
          record_id: "veh-1",
          actor_id: "uid-admin",
          created_at: "2026-12-30T00:00:00.000Z",
          created_ts: 1735516800000,
        },
      },
    });
  });
});

describe("Firebase RTDB Security Rules", () => {
  it("denies unauthenticated access to root and all collections", async () => {
    const db = testEnv.unauthenticatedContext().database(DB_URL);
    await assertFails(get(ref(db, "/")));
    await assertFails(get(ref(db, "vehicles")));
    await assertFails(get(ref(db, "drivers")));
    await assertFails(get(ref(db, "trips")));
    await assertFails(get(ref(db, "fuel_logs")));
    await assertFails(get(ref(db, "maintenance_logs")));
    await assertFails(get(ref(db, "user_profiles")));
    await assertFails(get(ref(db, "audit_logs")));
    await assertFails(set(ref(db, "vehicles/v-bad"), { name: "X" }));
  });

  it("denies pending, rejected, and missing-profile users all operational access", async () => {
    for (const uid of ["uid-pending", "uid-rejected", "uid-missing"]) {
      const db = testEnv.authenticatedContext(uid).database(DB_URL);
      await assertFails(get(ref(db, "vehicles")));
      await assertFails(get(ref(db, "drivers")));
      await assertFails(get(ref(db, "trips")));
      await assertFails(get(ref(db, "fuel_logs")));
      await assertFails(get(ref(db, "maintenance_logs")));
      await assertFails(get(ref(db, "audit_logs")));
      await assertFails(get(ref(db, "user_profiles")));
    }
  });

  it("prevents self-approval, role escalation, and driver_id spoofing", async () => {
    // New user trying to self-approve as admin
    const newDb = testEnv.authenticatedContext("uid-attacker").database(DB_URL);
    await assertFails(
      set(ref(newDb, "user_profiles/uid-attacker"), {
        uid: "uid-attacker",
        roles: ["admin"],
        status: "approved",
      }),
    );
    await assertFails(
      set(ref(newDb, "user_profiles/uid-attacker"), {
        uid: "uid-attacker",
        roles: ["viewer"],
        status: "pending",
        driver_id: "drv-1",
      }),
    );
    // Allowed pending viewer creation
    await assertSucceeds(
      set(ref(newDb, "user_profiles/uid-attacker"), {
        uid: "uid-attacker",
        roles: ["viewer"],
        requested_role: "driver",
        status: "pending",
      }),
    );
    // Cannot escalate role or status after creation
    await assertFails(set(ref(newDb, "user_profiles/uid-attacker/status"), "approved"));
    await assertFails(set(ref(newDb, "user_profiles/uid-attacker/roles/0"), "fleet_manager"));
    await assertFails(set(ref(newDb, "user_profiles/uid-attacker/driver_id"), "drv-1"));
    // Can update own display_name safely
    await assertSucceeds(set(ref(newDb, "user_profiles/uid-attacker/display_name"), "Safe Name"));
  });

  it("enforces strict cross-driver isolation and PII protection", async () => {
    const drv1 = testEnv.authenticatedContext("uid-drv1").database(DB_URL);
    // Cannot list entire collections
    await assertFails(get(ref(drv1, "vehicles")));
    await assertFails(get(ref(drv1, "drivers")));
    await assertFails(get(ref(drv1, "trips")));
    await assertFails(get(ref(drv1, "fuel_logs")));
    await assertFails(get(ref(drv1, "maintenance_logs")));
    // Cannot read another driver's PII, trip, or fuel log
    await assertFails(get(ref(drv1, "drivers/drv-2")));
    await assertFails(get(ref(drv1, "trips/trp-2")));
    await assertFails(get(ref(drv1, "fuel_logs/fl-2")));
    await assertFails(
      get(query(ref(drv1, "trips"), orderByChild("driver_id"), equalTo("drv-2"))),
    );
    // Can read ONLY own mapped driver record, trip, and fuel log
    await assertSucceeds(get(ref(drv1, "drivers/drv-1")));
    await assertSucceeds(get(ref(drv1, "trips/trp-1")));
    await assertSucceeds(
      get(query(ref(drv1, "trips"), orderByChild("driver_id"), equalTo("drv-1"))),
    );
    await assertSucceeds(
      get(query(ref(drv1, "fuel_logs"), orderByChild("driver_id"), equalTo("drv-1"))),
    );
    // Cannot write operational records
    await assertFails(set(ref(drv1, "trips/trp-1/status"), "COMPLETED"));
  });

  it("protects driver PII and write operations from financial analysts and viewers", async () => {
    for (const uid of ["uid-fa", "uid-viewer"]) {
      const db = testEnv.authenticatedContext(uid).database(DB_URL);
      await assertSucceeds(get(ref(db, "vehicles")));
      await assertSucceeds(get(ref(db, "trips")));
      await assertSucceeds(get(ref(db, "fuel_logs")));
      await assertSucceeds(get(ref(db, "maintenance_logs")));
      // Cannot access driver PII or audit logs or user directory
      await assertFails(get(ref(db, "drivers")));
      await assertFails(get(ref(db, "audit_logs")));
      await assertFails(get(ref(db, "user_profiles")));
      // Read-only: cannot mutate operational data
      await assertFails(set(ref(db, "vehicles/veh-1/status"), "RETIRED"));
    }
  });

  it("grants fleet managers operational CRUD without user-admin or audit-read access", async () => {
    const fm = testEnv.authenticatedContext("uid-fm").database(DB_URL);
    await assertSucceeds(get(ref(fm, "drivers")));
    await assertFails(get(ref(fm, "audit_logs")));
    await assertFails(get(ref(fm, "user_profiles")));
    await assertFails(set(ref(fm, "user_profiles/uid-pending/status"), "approved"));
    await assertSucceeds(
      set(ref(fm, "vehicles/veh-2"), {
        registration_number: "GJ-01-XX-4444",
        name: "Fleet Add",
        type: "Light Truck",
        region: "West",
        max_load_capacity: 1200,
        odometer: 0,
        acquisition_cost: 650000,
        status: "AVAILABLE",
      }),
    );
  });

  it("rejects invalid operational records via RTDB schema validation", async () => {
    const fm = testEnv.authenticatedContext("uid-fm").database(DB_URL);
    // Negative capacity
    await assertFails(
      set(ref(fm, "vehicles/veh-bad"), {
        registration_number: "XX-01",
        name: "Bad",
        type: "Heavy Truck",
        region: "West",
        max_load_capacity: -100,
        odometer: 0,
        acquisition_cost: 1000,
        status: "AVAILABLE",
      }),
    );
    // Safety score > 100
    await assertFails(
      set(ref(fm, "drivers/drv-bad"), {
        name: "Bad",
        license_number: "BAD-1234",
        license_category: "HGV",
        license_expiry_date: "2028-01-01",
        safety_score: 150,
        status: "AVAILABLE",
      }),
    );
    // Invalid date format
    await assertFails(
      set(ref(fm, "fuel_logs/fl-bad"), {
        vehicle_id: "veh-1",
        date: "31-12-2026",
        liters: 50,
        cost: 5000,
      }),
    );
    // Zero liters
    await assertFails(
      set(ref(fm, "fuel_logs/fl-zero"), {
        vehicle_id: "veh-1",
        date: "2026-12-31",
        liters: 0,
        cost: 0,
      }),
    );
  });

  it("enforces trusted admin custom claim and immutable actor-bound audit logs", async () => {
    // Profile role "admin" WITHOUT custom claim MUST NOT grant admin access
    const fakeAdmin = testEnv.authenticatedContext("uid-admin").database(DB_URL);
    await assertFails(get(ref(fakeAdmin, "user_profiles")));
    await assertFails(get(ref(fakeAdmin, "audit_logs")));

    // Verified admin custom claim succeeds
    const realAdmin = testEnv
      .authenticatedContext("uid-admin", { admin: true })
      .database(DB_URL);
    await assertSucceeds(get(ref(realAdmin, "user_profiles")));
    await assertSucceeds(get(ref(realAdmin, "audit_logs")));
    await assertSucceeds(update(ref(realAdmin, "user_profiles/uid-pending"), { status: "approved" }));

    // Audit log is append-only (even admin cannot update or delete!)
    await assertFails(set(ref(realAdmin, "audit_logs/aud-1/action"), "DELETE"));
    await assertFails(remove(ref(realAdmin, "audit_logs/aud-1")));

    // Spoofed actor_id rejected
    await assertFails(
      set(ref(realAdmin, "audit_logs/aud-spoof"), {
        table_name: "vehicles",
        action: "INSERT",
        record_id: "veh-1",
        actor_id: "uid-someone-else",
        created_at: "2026-12-31T00:00:00.000Z",
        created_ts: serverTimestamp(),
      }),
    );

    // Valid actor-bound + server-timestamped append succeeds
    await assertSucceeds(
      set(ref(realAdmin, "audit_logs/aud-ok"), {
        table_name: "vehicles",
        action: "INSERT",
        record_id: "veh-1",
        actor_id: "uid-admin",
        created_at: "2026-12-31T00:00:00.000Z",
        created_ts: serverTimestamp(),
      }),
    );
  });
});
