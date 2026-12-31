import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ref,
  get,
  push,
  update,
  query,
  orderByChild,
  equalTo,
  serverTimestamp,
} from "firebase/database";
import { rtdb, auth } from "@/integrations/firebase/client";
import { useAuth } from "@/lib/auth-context";
import {
  assessFuelLogAnomaly,
  computeMaintenanceVehicleStatus,
  computeTripSideEffects,
  validateMaintenanceOrder,
  validateTripDispatch,
} from "@/lib/logistics";

export type Vehicle = {
  id: string;
  registration_number: string;
  name: string;
  model: string | null;
  type: string;
  max_load_capacity: number;
  odometer: number;
  acquisition_cost: number;
  status: string;
  region: string;
};

export type Driver = {
  id: string;
  name: string;
  license_number: string;
  license_category: string;
  license_expiry_date: string;
  contact_number: string | null;
  safety_score: number;
  status: string;
  user_id?: string | null;
};

export type Trip = {
  id: string;
  source: string;
  source_region: string | null;
  destination: string;
  destination_region: string | null;
  vehicle_id: string | null;
  driver_id: string | null;
  cargo_weight: number;
  planned_distance: number;
  actual_distance: number | null;
  fuel_consumed: number | null;
  revenue: number | null;
  status: string;
  dispatched_at: string | null;
  completed_at: string | null;
  cancelled_at?: string | null;
};

export type FuelLog = {
  id: string;
  vehicle_id: string | null;
  trip_id: string | null;
  driver_id?: string | null;
  liters: number;
  cost: number;
  distance_km?: number | null;
  date: string;
  anomaly_flag: boolean;
  anomaly_reason: string | null;
};

export type MaintenanceLog = {
  id: string;
  vehicle_id: string | null;
  description: string;
  cost: number;
  status: string;
  start_date: string;
  end_date: string | null;
};

export type AuditAction =
  | "INSERT"
  | "UPDATE"
  | "DELETE"
  | "APPROVE"
  | "REJECT"
  | "ROLE_CHANGE"
  | "LINK_DRIVER";

function mapSnapshot<T>(val: Record<string, Omit<T, "id">> | null, sortKey?: string): T[] {
  if (!val) return [];
  const rows = Object.entries(val).map(([id, v]) => ({ id, ...(v as any) })) as T[];
  const key = (sortKey ?? "created_at") as keyof T;
  return rows.sort((a: any, b: any) => {
    const av = a[key] ?? a.id;
    const bv = b[key] ?? b.id;
    return String(bv).localeCompare(String(av));
  });
}

async function readTable<T>(table: string, sortKey?: string): Promise<T[]> {
  const snap = await get(ref(rtdb, table));
  return mapSnapshot<T>(snap.val() as Record<string, Omit<T, "id">> | null, sortKey);
}

function buildAuditEntry(
  table: string,
  action: AuditAction,
  recordId: string,
  oldData: unknown,
  newData: unknown,
) {
  const u = auth.currentUser;
  if (!u) {
    throw new Error("Authentication required to record audit entry.");
  }
  const auditKey = push(ref(rtdb, "audit_logs")).key;
  if (!auditKey) {
    throw new Error("Failed to generate audit record key.");
  }
  return {
    path: `audit_logs/${auditKey}`,
    entry: {
      table_name: table,
      action,
      record_id: recordId,
      actor_id: u.uid,
      actor_email: u.email ?? null,
      old_data: oldData ?? null,
      new_data: newData ?? null,
      created_at: new Date().toISOString(),
      created_ts: serverTimestamp(),
    },
  };
}

/**
 * Queries vehicles only for roles authorized by RTDB rules
 * (admin, fleet_manager, financial_analyst, viewer). Drivers are excluded.
 */
export function useVehicles() {
  const { user, isAuthorized, isAdmin, isFleetManager, isFinancialAnalyst, isViewer } = useAuth();
  const canRead = isAuthorized && (isAdmin || isFleetManager || isFinancialAnalyst || isViewer);
  return useQuery({
    queryKey: [user?.uid ?? "anon", "vehicles"],
    enabled: canRead && Boolean(user),
    queryFn: () => readTable<Vehicle>("vehicles"),
  });
}

/**
 * Full drivers collection is restricted to Admin and Fleet Manager (protects PII).
 */
export function useDrivers() {
  const { user, isAuthorized, isAdmin, isFleetManager } = useAuth();
  const canReadAll = isAuthorized && (isAdmin || isFleetManager);
  return useQuery({
    queryKey: [user?.uid ?? "anon", "drivers"],
    enabled: canReadAll && Boolean(user),
    queryFn: () => readTable<Driver>("drivers"),
  });
}

/**
 * Allows a driver to fetch ONLY their own mapped driver record.
 */
export function useOwnDriverRecord() {
  const { user, isAuthorized, isDriver, driverId } = useAuth();
  return useQuery({
    queryKey: [user?.uid ?? "anon", "own_driver", driverId],
    enabled: Boolean(user && isAuthorized && isDriver && driverId),
    queryFn: async () => {
      const snap = await get(ref(rtdb, `drivers/${driverId}`));
      if (!snap.exists()) return null;
      return { id: driverId!, ...(snap.val() as Omit<Driver, "id">) } as Driver;
    },
  });
}

/**
 * Scopes trips server-side via RTDB query rules for drivers.
 * Drivers query ONLY trips where driver_id == their admin-mapped driverId.
 */
export function useTrips() {
  const {
    user,
    isAuthorized,
    isAdmin,
    isFleetManager,
    isFinancialAnalyst,
    isViewer,
    isDriver,
    driverId,
  } = useAuth();
  const canReadAll = isAuthorized && (isAdmin || isFleetManager || isFinancialAnalyst || isViewer);
  const canReadScoped = isAuthorized && isDriver && !canReadAll && Boolean(driverId);

  return useQuery({
    queryKey: [user?.uid ?? "anon", "trips", canReadAll ? "all" : driverId ?? "unlinked"],
    enabled: Boolean(user && (canReadAll || canReadScoped)),
    queryFn: async () => {
      if (canReadAll) return readTable<Trip>("trips", "dispatched_at");
      const q = query(ref(rtdb, "trips"), orderByChild("driver_id"), equalTo(driverId!));
      const snap = await get(q);
      return mapSnapshot<Trip>(
        snap.val() as Record<string, Omit<Trip, "id">> | null,
        "dispatched_at",
      );
    },
  });
}

/**
 * Scopes fuel logs server-side via RTDB query rules for drivers.
 */
export function useFuelLogs() {
  const {
    user,
    isAuthorized,
    isAdmin,
    isFleetManager,
    isFinancialAnalyst,
    isViewer,
    isDriver,
    driverId,
  } = useAuth();
  const canReadAll = isAuthorized && (isAdmin || isFleetManager || isFinancialAnalyst || isViewer);
  const canReadScoped = isAuthorized && isDriver && !canReadAll && Boolean(driverId);

  return useQuery({
    queryKey: [user?.uid ?? "anon", "fuel_logs", canReadAll ? "all" : driverId ?? "unlinked"],
    enabled: Boolean(user && (canReadAll || canReadScoped)),
    queryFn: async () => {
      if (canReadAll) return readTable<FuelLog>("fuel_logs", "date");
      const q = query(ref(rtdb, "fuel_logs"), orderByChild("driver_id"), equalTo(driverId!));
      const snap = await get(q);
      return mapSnapshot<FuelLog>(snap.val() as Record<string, Omit<FuelLog, "id">> | null, "date");
    },
  });
}

/**
 * Maintenance logs restricted from drivers.
 */
export function useMaintenance() {
  const { user, isAuthorized, isAdmin, isFleetManager, isFinancialAnalyst, isViewer } = useAuth();
  const canRead = isAuthorized && (isAdmin || isFleetManager || isFinancialAnalyst || isViewer);
  return useQuery({
    queryKey: [user?.uid ?? "anon", "maintenance_logs"],
    enabled: canRead && Boolean(user),
    queryFn: () => readTable<MaintenanceLog>("maintenance_logs", "start_date"),
  });
}

/**
 * Atomic upsert: writes operational record AND audit log in a single RTDB multi-path update.
 */
export function useUpsert<T extends { id?: string }>(table: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (row: Partial<T>) => {
      const now = new Date().toISOString();
      const uid = user?.uid;
      if (!uid) throw new Error("You must be signed in to modify records.");

      const updates: Record<string, unknown> = {};
      if ((row as any).id) {
        const { id, ...rest } = row as Record<string, unknown> & { id: string };
        const prev = (await get(ref(rtdb, `${table}/${id}`))).val() as Record<
          string,
          unknown
        > | null;
        if (!prev) throw new Error("Record no longer exists.");
        const nextPayload = { ...prev, ...rest, updated_at: now };
        for (const [k, v] of Object.entries(rest)) {
          updates[`${table}/${id}/${k}`] = v === undefined ? null : v;
        }
        updates[`${table}/${id}/updated_at`] = now;

        const audit = buildAuditEntry(table, "UPDATE", id, prev, nextPayload);
        updates[audit.path] = audit.entry;
        await update(ref(rtdb), updates);
        return id;
      } else {
        const createdKey = push(ref(rtdb, table)).key;
        if (!createdKey) throw new Error("Failed to allocate record key.");
        const nextPayload = { ...row, created_at: now, updated_at: now };
        updates[`${table}/${createdKey}`] = nextPayload;
        const audit = buildAuditEntry(table, "INSERT", createdKey, null, {
          ...nextPayload,
          id: createdKey,
        });
        updates[audit.path] = audit.entry;
        await update(ref(rtdb), updates);
        return createdKey;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [user?.uid ?? "anon", table] }),
  });
}

/**
 * Atomic trip upsert enforcing state machine, capacity, availability, license expiry,
 * duplicate assignment prevention, vehicle/driver status sync, and audit logging.
 */
export function useTripMutation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (row: Partial<Trip>) => {
      if (!user?.uid) throw new Error("Authentication required.");
      const [vehicles, drivers, trips] = await Promise.all([
        readTable<Vehicle>("vehicles"),
        readTable<Driver>("drivers"),
        readTable<Trip>("trips"),
      ]);

      const previousTrip = row.id ? trips.find((t) => t.id === row.id) ?? null : null;
      const nextStatus = row.status ?? previousTrip?.status ?? "DRAFT";
      const validation = validateTripDispatch({
        tripId: row.id ?? null,
        previousStatus: previousTrip?.status ?? null,
        nextStatus,
        vehicleId: row.vehicle_id ?? null,
        driverId: row.driver_id ?? null,
        cargoWeight: Number(row.cargo_weight ?? 0),
        plannedDistance: Number(row.planned_distance ?? 0),
        actualDistance: row.actual_distance ?? null,
        fuelConsumed: row.fuel_consumed ?? null,
        revenue: row.revenue ?? null,
        vehicles,
        drivers,
        trips,
      });
      if (!validation.valid) {
        throw new Error(validation.errors[0]);
      }

      const now = new Date().toISOString();
      const sideEffects = computeTripSideEffects({
        previousTrip,
        nextStatus,
        vehicleId: row.vehicle_id ?? null,
        driverId: row.driver_id ?? null,
        actualDistance: row.actual_distance ?? null,
        vehicles,
        nowIso: now,
      });

      const updates: Record<string, unknown> = {};
      const recordId = row.id ?? push(ref(rtdb, "trips")).key!;
      const payload = {
        source: row.source?.trim() ?? "",
        source_region: row.source_region ?? null,
        destination: row.destination?.trim() ?? "",
        destination_region: row.destination_region ?? null,
        vehicle_id: row.vehicle_id ?? null,
        driver_id: row.driver_id ?? null,
        cargo_weight: Number(row.cargo_weight ?? 0),
        planned_distance: Number(row.planned_distance ?? 0),
        actual_distance: row.actual_distance ?? null,
        fuel_consumed: row.fuel_consumed ?? null,
        revenue: row.revenue ?? null,
        status: nextStatus,
        dispatched_at: sideEffects.tripTimestamps.dispatched_at ?? previousTrip?.dispatched_at ?? null,
        completed_at: sideEffects.tripTimestamps.completed_at ?? previousTrip?.completed_at ?? null,
        cancelled_at: sideEffects.tripTimestamps.cancelled_at ?? previousTrip?.cancelled_at ?? null,
        updated_at: now,
        ...(previousTrip ? {} : { created_at: now }),
      };

      if (previousTrip) {
        for (const [k, v] of Object.entries(payload)) {
          updates[`trips/${recordId}/${k}`] = v;
        }
      } else {
        updates[`trips/${recordId}`] = payload;
      }

      if (sideEffects.vehiclePatch) {
        updates[`vehicles/${sideEffects.vehiclePatch.id}/status`] = sideEffects.vehiclePatch.status;
        updates[`vehicles/${sideEffects.vehiclePatch.id}/updated_at`] = now;
        if (sideEffects.vehiclePatch.odometer !== undefined) {
          updates[`vehicles/${sideEffects.vehiclePatch.id}/odometer`] =
            sideEffects.vehiclePatch.odometer;
        }
      }
      if (sideEffects.driverPatch) {
        updates[`drivers/${sideEffects.driverPatch.id}/status`] = sideEffects.driverPatch.status;
        updates[`drivers/${sideEffects.driverPatch.id}/updated_at`] = now;
      }

      const audit = buildAuditEntry(
        "trips",
        previousTrip ? "UPDATE" : "INSERT",
        recordId,
        previousTrip,
        { ...payload, id: recordId },
      );
      updates[audit.path] = audit.entry;

      await update(ref(rtdb), updates);
      return recordId;
    },
    onSuccess: () => {
      const uid = user?.uid ?? "anon";
      qc.invalidateQueries({ queryKey: [uid, "trips"] });
      qc.invalidateQueries({ queryKey: [uid, "vehicles"] });
      qc.invalidateQueries({ queryKey: [uid, "drivers"] });
    },
  });
}

/**
 * Atomic fuel log upsert with deterministic rule-based anomaly assessment.
 */
export function useFuelLogMutation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (row: Partial<FuelLog>) => {
      if (!user?.uid) throw new Error("Authentication required.");
      const [vehicles, existing] = await Promise.all([
        readTable<Vehicle>("vehicles"),
        readTable<FuelLog>("fuel_logs"),
      ]);
      const vehicle = vehicles.find((v) => v.id === row.vehicle_id);
      if (!vehicle) throw new Error("Selected vehicle does not exist.");

      const assessment = assessFuelLogAnomaly(
        {
          id: row.id,
          vehicle_id: row.vehicle_id ?? null,
          liters: Number(row.liters),
          cost: Number(row.cost),
          distance_km: row.distance_km ?? null,
        },
        existing,
        vehicle.type,
      );

      const now = new Date().toISOString();
      const recordId = row.id ?? push(ref(rtdb, "fuel_logs")).key!;
      const prev = row.id ? existing.find((l) => l.id === row.id) ?? null : null;
      const manualNote = row.anomaly_reason?.trim() || null;

      const payload = {
        vehicle_id: row.vehicle_id ?? null,
        trip_id: row.trip_id ?? null,
        driver_id: row.driver_id ?? prev?.driver_id ?? null,
        date: row.date ?? "",
        liters: Number(row.liters),
        cost: Number(row.cost),
        distance_km: row.distance_km ?? null,
        anomaly_flag: assessment.anomaly_flag || Boolean(manualNote),
        anomaly_reason: assessment.anomaly_reason ?? manualNote,
        updated_at: now,
        ...(prev ? {} : { created_at: now }),
      };

      const updates: Record<string, unknown> = {};
      if (prev) {
        for (const [k, v] of Object.entries(payload)) {
          updates[`fuel_logs/${recordId}/${k}`] = v;
        }
      } else {
        updates[`fuel_logs/${recordId}`] = payload;
      }

      const audit = buildAuditEntry("fuel_logs", prev ? "UPDATE" : "INSERT", recordId, prev, {
        ...payload,
        id: recordId,
      });
      updates[audit.path] = audit.entry;

      await update(ref(rtdb), updates);
      return { id: recordId, assessment };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [user?.uid ?? "anon", "fuel_logs"] }),
  });
}

/**
 * Atomic maintenance work order upsert that syncs vehicle IN_SHOP / AVAILABLE state.
 */
export function useMaintenanceMutation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (row: Partial<MaintenanceLog>) => {
      if (!user?.uid) throw new Error("Authentication required.");
      const [vehicles, logs] = await Promise.all([
        readTable<Vehicle>("vehicles"),
        readTable<MaintenanceLog>("maintenance_logs"),
      ]);
      const prev = row.id ? logs.find((m) => m.id === row.id) ?? null : null;
      const nextStatus = row.status ?? prev?.status ?? "ACTIVE";

      const validation = validateMaintenanceOrder({
        vehicleId: row.vehicle_id ?? "",
        status: nextStatus,
        startDate: row.start_date ?? "",
        endDate: row.end_date ?? null,
        cost: Number(row.cost ?? 0),
        vehicles,
        previousStatus: prev?.status ?? null,
      });
      if (!validation.valid) throw new Error(validation.errors[0]);

      const now = new Date().toISOString();
      const recordId = row.id ?? push(ref(rtdb, "maintenance_logs")).key!;
      const payload = {
        vehicle_id: row.vehicle_id ?? null,
        description: row.description?.trim() ?? "",
        cost: Number(row.cost ?? 0),
        start_date: row.start_date ?? "",
        end_date: row.end_date ?? null,
        status: nextStatus,
        updated_at: now,
        ...(prev ? {} : { created_at: now }),
      };

      const updates: Record<string, unknown> = {};
      if (prev) {
        for (const [k, v] of Object.entries(payload)) {
          updates[`maintenance_logs/${recordId}/${k}`] = v;
        }
      } else {
        updates[`maintenance_logs/${recordId}`] = payload;
      }

      const nextVehicleStatus = computeMaintenanceVehicleStatus({
        vehicleId: row.vehicle_id!,
        currentLogId: recordId,
        nextStatus,
        maintenanceLogs: logs,
        vehicles,
      });
      if (nextVehicleStatus) {
        updates[`vehicles/${row.vehicle_id}/status`] = nextVehicleStatus;
        updates[`vehicles/${row.vehicle_id}/updated_at`] = now;
      }

      const audit = buildAuditEntry(
        "maintenance_logs",
        prev ? "UPDATE" : "INSERT",
        recordId,
        prev,
        { ...payload, id: recordId },
      );
      updates[audit.path] = audit.entry;

      await update(ref(rtdb), updates);
      return recordId;
    },
    onSuccess: () => {
      const uid = user?.uid ?? "anon";
      qc.invalidateQueries({ queryKey: [uid, "maintenance_logs"] });
      qc.invalidateQueries({ queryKey: [uid, "vehicles"] });
    },
  });
}

export function useDelete(table: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!user?.uid) throw new Error("Authentication required.");
      const prev = (await get(ref(rtdb, `${table}/${id}`))).val();
      if (!prev) throw new Error("Record does not exist.");

      const updates: Record<string, unknown> = {};
      updates[`${table}/${id}`] = null;
      const audit = buildAuditEntry(table, "DELETE", id, prev, null);
      updates[audit.path] = audit.entry;
      await update(ref(rtdb), updates);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [user?.uid ?? "anon", table] }),
  });
}

/**
 * Atomic admin-only helper for writing a user management mutation + audit log.
 */
export async function adminUpdateUserProfile(params: {
  uid: string;
  action: "APPROVE" | "REJECT" | "ROLE_CHANGE" | "LINK_DRIVER";
  patch: Record<string, unknown>;
  driverLink?: { nextDriverId: string | null; previousDriverId: string | null };
}) {
  const prevSnap = await get(ref(rtdb, `user_profiles/${params.uid}`));
  const prev = prevSnap.val() as Record<string, unknown> | null;
  if (!prev) throw new Error("User profile not found.");

  const now = new Date().toISOString();
  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params.patch)) {
    updates[`user_profiles/${params.uid}/${k}`] = v;
  }
  updates[`user_profiles/${params.uid}/updated_at`] = now;

  if (params.driverLink) {
    if (
      params.driverLink.previousDriverId &&
      params.driverLink.previousDriverId !== params.driverLink.nextDriverId
    ) {
      updates[`drivers/${params.driverLink.previousDriverId}/user_id`] = null;
    }
    if (params.driverLink.nextDriverId) {
      updates[`drivers/${params.driverLink.nextDriverId}/user_id`] = params.uid;
    }
  }

  const audit = buildAuditEntry("user_profiles", params.action, params.uid, prev, {
    ...prev,
    ...params.patch,
  });
  updates[audit.path] = audit.entry;
  await update(ref(rtdb), updates);
}

/**
 * Bulk atomic insert for validated CSV rows (each row commits atomically with its audit entry).
 */
export async function bulkInsert(
  table: string,
  rows: Record<string, unknown>[],
): Promise<{ inserted: number; failed: number }> {
  let inserted = 0;
  let failed = 0;
  const now = new Date().toISOString();
  for (const row of rows) {
    try {
      const createdKey = push(ref(rtdb, table)).key;
      if (!createdKey) throw new Error("Could not generate record key.");
      const payload = { ...row, created_at: now, updated_at: now };
      const updates: Record<string, unknown> = {};
      updates[`${table}/${createdKey}`] = payload;
      const audit = buildAuditEntry(table, "INSERT", createdKey, null, {
        ...payload,
        id: createdKey,
      });
      updates[audit.path] = audit.entry;
      await update(ref(rtdb), updates);
      inserted++;
    } catch (e) {
      console.error("bulk insert failed", e);
      failed++;
    }
  }
  return { inserted, failed };
}
