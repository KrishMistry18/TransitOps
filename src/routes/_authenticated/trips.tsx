import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Panel, SectionHeader, StatusPill } from "@/components/ui-bits";
import {
  useTrips,
  useVehicles,
  useDrivers,
  useOwnDriverRecord,
  useTripMutation,
  useDelete,
  type Trip,
} from "@/lib/data-hooks";
import { CreateButton, EditButton, DeleteButton, type FieldDef } from "@/components/crud";
import { DataToolbar } from "@/components/data-toolbar";
import { useAuth } from "@/lib/auth-context";
import { type ColumnDef } from "@/lib/data-tools";
import { parseCsvNumber } from "@/lib/csv-tools";
import { tripSchema, type TripInput } from "@/lib/schemas";

export const Route = createFileRoute("/_authenticated/trips")({
  head: () => ({ meta: [{ title: "Dispatch — TransitOps" }] }),
  component: Trips,
});

function Trips() {
  const { isManager, isDriver, driverId, user } = useAuth();
  const { data = [], isLoading, error } = useTrips();
  const vehicles = useVehicles().data ?? [];
  const drivers = useDrivers().data ?? [];
  const ownDriver = useOwnDriverRecord().data;
  const upsertTrip = useTripMutation();
  const del = useDelete("trips");
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});

  const fields: FieldDef[] = [
    { name: "source", label: "Source", type: "text", required: true },
    { name: "destination", label: "Destination", type: "text", required: true },
    {
      name: "source_region",
      label: "Source region",
      type: "select",
      options: ["West", "North", "South", "East"].map((x) => ({ label: x, value: x })),
    },
    {
      name: "destination_region",
      label: "Dest. region",
      type: "select",
      options: ["West", "North", "South", "East"].map((x) => ({ label: x, value: x })),
    },
    {
      name: "vehicle_id",
      label: "Vehicle",
      type: "select",
      options: vehicles.map((v) => ({
        label: `${v.registration_number} · ${v.name} (${v.status}, ${(v.max_load_capacity / 1000).toFixed(1)}t)`,
        value: v.id,
      })),
    },
    {
      name: "driver_id",
      label: "Driver",
      type: "select",
      options: drivers.map((d) => ({
        label: `${d.name} (${d.license_category}, ${d.status})`,
        value: d.id,
      })),
    },
    { name: "cargo_weight", label: "Cargo (kg)", type: "number", required: true, min: 0 },
    {
      name: "planned_distance",
      label: "Planned distance (km)",
      type: "number",
      required: true,
      min: 1,
    },
    { name: "actual_distance", label: "Actual distance (km)", type: "number", min: 1 },
    { name: "fuel_consumed", label: "Fuel consumed (L)", type: "number", min: 0.1 },
    { name: "revenue", label: "Revenue (₹)", type: "number", min: 0 },
    {
      name: "status",
      label: "Status",
      type: "select",
      options: [
        { label: "Draft", value: "DRAFT" },
        { label: "Dispatched", value: "DISPATCHED" },
        { label: "Completed", value: "COMPLETED" },
        { label: "Cancelled", value: "CANCELLED" },
      ],
      required: true,
    },
  ];

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.filter((t) => {
      if (filters.status && filters.status !== "all" && t.status !== filters.status) return false;
      if (
        filters.region &&
        filters.region !== "all" &&
        t.source_region !== filters.region &&
        t.destination_region !== filters.region
      )
        return false;
      if (
        q &&
        !`${t.source} ${t.destination} ${t.source_region ?? ""} ${t.destination_region ?? ""}`
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    });
  }, [data, search, filters]);

  const columns: { title: string; status: Trip["status"] }[] = [
    { title: "Draft", status: "DRAFT" },
    { title: "Dispatched", status: "DISPATCHED" },
    { title: "Completed", status: "COMPLETED" },
    { title: "Cancelled", status: "CANCELLED" },
  ];

  const exportColumns: ColumnDef<Trip>[] = [
    { key: "source", label: "Source" },
    { key: "destination", label: "Destination" },
    { key: "source_region", label: "From region" },
    { key: "destination_region", label: "To region" },
    { key: "cargo_weight", label: "Cargo (kg)" },
    { key: "planned_distance", label: "Distance (km)" },
    { key: "actual_distance", label: "Actual (km)" },
    { key: "revenue", label: "Revenue" },
    { key: "status", label: "Status" },
  ];

  async function saveTrip(raw: Record<string, any>) {
    const parsed = tripSchema.safeParse({
      source: raw.source ?? "",
      destination: raw.destination ?? "",
      source_region: raw.source_region || null,
      destination_region: raw.destination_region || null,
      vehicle_id: raw.vehicle_id || null,
      driver_id: raw.driver_id || null,
      cargo_weight: Number(raw.cargo_weight),
      planned_distance: Number(raw.planned_distance),
      actual_distance: raw.actual_distance != null ? Number(raw.actual_distance) : null,
      fuel_consumed: raw.fuel_consumed != null ? Number(raw.fuel_consumed) : null,
      revenue: raw.revenue != null ? Number(raw.revenue) : null,
      status: raw.status,
    });
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid trip data.");
    }
    await upsertTrip.mutateAsync(raw.id ? { ...parsed.data, id: raw.id } : parsed.data);
  }

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px]">
      <SectionHeader
        eyebrow="Operations"
        title="Dispatch board"
        description={
          isDriver && !isManager
            ? "Trips assigned to your driver profile (read-only)."
            : "Trip lifecycle with capacity, license expiry, conflict, and transition checks."
        }
        actions={
          <CreateButton
            title="Plan trip"
            fields={fields}
            disabled={!isManager}
            onSubmit={saveTrip}
          />
        }
      />

      {isDriver && !isManager && !driverId && (
        <Panel className="p-5 mb-5 border-warning/40 bg-warning/10 text-sm">
          Your account is not linked to a driver record yet. Contact an administrator to map your
          driver ID before viewing assigned trips.
        </Panel>
      )}

      <DataToolbar<Trip, TripInput>
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search source, destination…"
        filters={[
          {
            name: "status",
            label: "Status",
            options: columns.map((c) => ({ label: c.title, value: c.status })),
          },
          {
            name: "region",
            label: "Region",
            options: ["West", "North", "South", "East"].map((x) => ({ label: x, value: x })),
          },
        ]}
        filterValues={filters}
        onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
        rows={filtered}
        columns={exportColumns}
        exportName="trips"
        importTable={isManager ? "trips" : undefined}
        canImport={isManager}
        importConfig={
          isManager
            ? {
                requiredColumns: ["Source", "Destination", "Cargo (kg)", "Distance (km)", "Status"],
                schema: tripSchema,
                mapRow: (r) => ({
                  source: r["Source"] ?? "",
                  source_region: r["From region"] || null,
                  destination: r["Destination"] ?? "",
                  destination_region: r["To region"] || null,
                  vehicle_id:
                    vehicles.find(
                      (v) =>
                        v.id === r["Vehicle"] ||
                        v.registration_number.toLowerCase() ===
                          (r["Vehicle"] ?? "").toLowerCase(),
                    )?.id ?? (r["Vehicle"] || null),
                  driver_id:
                    drivers.find(
                      (d) =>
                        d.id === r["Driver"] ||
                        d.name.toLowerCase() === (r["Driver"] ?? "").toLowerCase(),
                    )?.id ?? (r["Driver"] || null),
                  cargo_weight: parseCsvNumber(r["Cargo (kg)"]),
                  planned_distance: parseCsvNumber(r["Distance (km)"]),
                  actual_distance: parseCsvNumber(r["Actual (km)"]),
                  fuel_consumed: parseCsvNumber(r["Fuel (L)"]),
                  revenue: parseCsvNumber(r["Revenue"]),
                  status: (r["Status"] ?? "").toUpperCase(),
                }),
                referenceCheck: (row) => {
                  const errs: string[] = [];
                  if (row.vehicle_id && !vehicles.some((v) => v.id === row.vehicle_id)) {
                    errs.push(`vehicle_id: Referenced vehicle "${row.vehicle_id}" not found.`);
                  }
                  if (row.driver_id && !drivers.some((d) => d.id === row.driver_id)) {
                    errs.push(`driver_id: Referenced driver "${row.driver_id}" not found.`);
                  }
                  return errs;
                },
              }
            : undefined
        }
        onImportDone={() => qc.invalidateQueries({ queryKey: [user?.uid ?? "anon", "trips"] })}
      />

      {error ? (
        <Panel className="p-6 text-sm text-destructive">
          Failed to load trips: {(error as Error).message}
        </Panel>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {columns.map((col) => {
            const items = filtered.filter((t) => t.status === col.status);
            return (
              <div key={col.status} className="min-w-0">
                <div className="flex items-baseline justify-between mb-3">
                  <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    {col.title}
                  </div>
                  <div className="text-xs tabular text-muted-foreground">{items.length}</div>
                </div>
                <div className="space-y-3">
                  {items.map((t) => {
                    const v = vehicles.find((x) => x.id === t.vehicle_id);
                    const d =
                      drivers.find((x) => x.id === t.driver_id) ??
                      (ownDriver?.id === t.driver_id ? ownDriver : null);
                    return (
                      <Panel key={t.id} className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {t.source} → {t.destination}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {t.source_region ?? "—"} · {t.destination_region ?? "—"}
                            </div>
                          </div>
                          <StatusPill status={t.status} />
                        </div>
                        <div className="mt-3 flex items-center justify-between text-xs gap-2">
                          <div className="tabular text-muted-foreground">
                            {(t.cargo_weight / 1000).toFixed(1)}t ·{" "}
                            {t.actual_distance ?? t.planned_distance}km
                          </div>
                          {t.revenue != null && (
                            <div className="tabular">₹{(t.revenue / 1000).toFixed(1)}k</div>
                          )}
                        </div>
                        <div className="mt-3 pt-3 border-t border-line flex items-center justify-between text-[11px] gap-2">
                          <div className="min-w-0 truncate">
                            <div className="text-muted-foreground truncate">{d?.name ?? "—"}</div>
                            <div className="font-mono text-muted-foreground truncate">
                              {v?.registration_number ?? t.vehicle_id ?? "—"}
                            </div>
                          </div>
                          {isManager && (
                            <div className="flex items-center gap-1 shrink-0">
                              <EditButton
                                title="Edit trip"
                                fields={fields}
                                row={t}
                                disabled={!isManager}
                                onSubmit={saveTrip}
                              />
                              <DeleteButton
                                disabled={!isManager}
                                onConfirm={() => del.mutateAsync(t.id)}
                              />
                            </div>
                          )}
                        </div>
                      </Panel>
                    );
                  })}
                  {items.length === 0 && (
                    <div className="border border-dashed border-line rounded-md p-6 text-center text-xs text-muted-foreground">
                      None
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
