import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Panel, SectionHeader } from "@/components/ui-bits";
import {
  useFuelLogs,
  useVehicles,
  useFuelLogMutation,
  useDelete,
  type FuelLog,
} from "@/lib/data-hooks";
import { CreateButton, EditButton, DeleteButton, type FieldDef } from "@/components/crud";
import { DataToolbar } from "@/components/data-toolbar";
import { useAuth } from "@/lib/auth-context";
import { type ColumnDef } from "@/lib/data-tools";
import { parseCsvNumber } from "@/lib/csv-tools";
import { fuelLogSchema, type FuelLogInput } from "@/lib/schemas";
import { computeCostPerLiter, computeFuelEfficiencyKmPerL } from "@/lib/logistics";
import { AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/fuel")({
  head: () => ({ meta: [{ title: "Fuel — TransitOps" }] }),
  component: Fuel,
});

function Fuel() {
  const { isManager, isDriver, driverId, user } = useAuth();
  const { data = [], isLoading, error } = useFuelLogs();
  const vehicles = useVehicles().data ?? [];
  const upsertFuel = useFuelLogMutation();
  const del = useDelete("fuel_logs");
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});

  const fields: FieldDef[] = [
    {
      name: "vehicle_id",
      label: "Vehicle",
      type: "select",
      required: true,
      options: vehicles.map((v) => ({ label: `${v.registration_number} · ${v.name}`, value: v.id })),
    },
    { name: "date", label: "Date", type: "date", required: true },
    { name: "liters", label: "Liters", type: "number", required: true, min: 0.1 },
    { name: "cost", label: "Cost (₹)", type: "number", required: true, min: 0 },
    { name: "distance_km", label: "Distance covered (km)", type: "number", min: 0 },
    { name: "anomaly_reason", label: "Note (optional)", type: "text" },
  ];

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.filter((l) => {
      if (filters.vehicle && filters.vehicle !== "all" && l.vehicle_id !== filters.vehicle)
        return false;
      if (filters.flag === "anomaly" && !l.anomaly_flag) return false;
      if (filters.flag === "normal" && l.anomaly_flag) return false;
      if (q) {
        const v = vehicles.find((x) => x.id === l.vehicle_id);
        const hay =
          `${l.date} ${v?.registration_number ?? ""} ${v?.name ?? ""} ${l.anomaly_reason ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, vehicles, search, filters]);

  const totalCost = filtered.reduce((s, l) => s + l.cost, 0);
  const totalLiters = filtered.reduce((s, l) => s + l.liters, 0);
  const anomalies = filtered.filter((l) => l.anomaly_flag);

  const columns: ColumnDef<FuelLog>[] = [
    { key: "date", label: "Date" },
    {
      key: "vehicle_id",
      label: "Vehicle",
      format: (v) => vehicles.find((x) => x.id === v)?.registration_number ?? String(v ?? ""),
    },
    { key: "liters", label: "Liters" },
    { key: "cost", label: "Cost" },
    {
      key: "distance_km",
      label: "Distance (km)",
      format: (v) => (v != null ? String(v) : ""),
    },
    { key: "anomaly_flag", label: "Anomaly", format: (v) => (v ? "yes" : "no") },
    { key: "anomaly_reason", label: "Reason" },
  ];

  async function saveFuel(raw: Record<string, any>) {
    const parsed = fuelLogSchema.safeParse({
      vehicle_id: raw.vehicle_id ?? "",
      date: raw.date ?? "",
      liters: Number(raw.liters),
      cost: Number(raw.cost),
      distance_km: raw.distance_km != null ? Number(raw.distance_km) : null,
      anomaly_flag: false,
      anomaly_reason: raw.anomaly_reason || null,
    });
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid fuel log.");
    }
    await upsertFuel.mutateAsync(raw.id ? { ...parsed.data, id: raw.id } : parsed.data);
  }

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px]">
      <SectionHeader
        eyebrow="Consumption"
        title="Fuel intelligence"
        description={
          isDriver && !isManager
            ? "Fuel logs associated with your driver profile (read-only)."
            : "Refuel logs with rule-based efficiency and threshold anomaly checks (statistical rules, not AI)."
        }
        actions={
          <CreateButton
            title="Log refuel"
            fields={fields}
            disabled={!isManager}
            onSubmit={saveFuel}
          />
        }
      />

      {isDriver && !isManager && !driverId && (
        <Panel className="p-5 mb-5 border-warning/40 bg-warning/10 text-sm">
          Your account is not linked to a driver record yet. Contact an administrator to view your
          fuel logs.
        </Panel>
      )}

      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <Panel className="p-5">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            Total spend
          </div>
          <div className="font-display text-3xl mt-2 tabular">₹{(totalCost / 1000).toFixed(1)}k</div>
        </Panel>
        <Panel className="p-5">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Volume</div>
          <div className="font-display text-3xl mt-2 tabular">{totalLiters.toFixed(0)} L</div>
        </Panel>
        <Panel className="p-5">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            Rule-flagged anomalies
          </div>
          <div className="font-display text-3xl mt-2 tabular text-accent">{anomalies.length}</div>
        </Panel>
      </div>

      <DataToolbar<FuelLog, FuelLogInput>
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search vehicle, note…"
        filters={[
          ...(vehicles.length > 0
            ? [
                {
                  name: "vehicle",
                  label: "Vehicle",
                  options: vehicles.map((v) => ({ label: v.registration_number, value: v.id })),
                },
              ]
            : []),
          {
            name: "flag",
            label: "Flag",
            options: [
              { label: "Anomalies", value: "anomaly" },
              { label: "Normal", value: "normal" },
            ],
          },
        ]}
        filterValues={filters}
        onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
        rows={filtered}
        columns={columns}
        exportName="fuel_logs"
        importTable={isManager ? "fuel_logs" : undefined}
        canImport={isManager}
        importConfig={
          isManager
            ? {
                requiredColumns: ["Date", "Vehicle", "Liters", "Cost"],
                schema: fuelLogSchema,
                mapRow: (r) => {
                  const rawVeh = r["Vehicle"] ?? "";
                  const matched = vehicles.find(
                    (v) =>
                      v.id === rawVeh || v.registration_number.toLowerCase() === rawVeh.toLowerCase(),
                  );
                  return {
                    vehicle_id: matched?.id ?? rawVeh,
                    trip_id: r["Trip"] || null,
                    date: r["Date"] ?? "",
                    liters: parseCsvNumber(r["Liters"]),
                    cost: parseCsvNumber(r["Cost"]),
                    distance_km: parseCsvNumber(r["Distance (km)"]),
                    anomaly_flag: /^(yes|true|1)$/i.test(r["Anomaly"] ?? ""),
                    anomaly_reason: r["Reason"] || null,
                  };
                },
                referenceCheck: (row) =>
                  vehicles.some((v) => v.id === row.vehicle_id)
                    ? []
                    : [`vehicle_id: Referenced vehicle "${row.vehicle_id}" not found.`],
              }
            : undefined
        }
        onImportDone={() => qc.invalidateQueries({ queryKey: [user?.uid ?? "anon", "fuel_logs"] })}
      />

      {error ? (
        <Panel className="p-6 text-sm text-destructive">
          Failed to load fuel logs: {(error as Error).message}
        </Panel>
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-muted/50">
                <tr className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  <th className="text-left font-normal px-6 py-3">Date</th>
                  <th className="text-left font-normal px-4 py-3">Vehicle</th>
                  <th className="text-right font-normal px-4 py-3">Liters</th>
                  <th className="text-right font-normal px-4 py-3">Cost / ₹/L</th>
                  <th className="text-right font-normal px-4 py-3">km/L</th>
                  <th className="text-left font-normal px-4 py-3">Flag</th>
                  <th className="text-right font-normal px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-muted-foreground">
                      Loading…
                    </td>
                  </tr>
                ) : (
                  filtered.map((l) => {
                    const v = vehicles.find((x) => x.id === l.vehicle_id);
                    const cpl = computeCostPerLiter(l.cost, l.liters);
                    const eff = computeFuelEfficiencyKmPerL(l.distance_km, l.liters);
                    return (
                      <tr key={l.id} className="border-b border-line last:border-0 hover:bg-muted/30">
                        <td className="px-6 py-4 tabular text-xs">{l.date}</td>
                        <td className="px-4 py-4 font-mono text-xs">
                          {v?.registration_number ?? l.vehicle_id ?? "—"}
                        </td>
                        <td className="px-4 py-4 text-right tabular">{l.liters}</td>
                        <td className="px-4 py-4 text-right tabular">
                          ₹{l.cost.toLocaleString()}
                          {cpl != null && (
                            <div className="text-[10px] text-muted-foreground">₹{cpl}/L</div>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right tabular text-xs">
                          {eff != null ? `${eff}` : "—"}
                        </td>
                        <td className="px-4 py-4">
                          {l.anomaly_flag ? (
                            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-accent">
                              <AlertTriangle className="h-3 w-3 shrink-0" />{" "}
                              {l.anomaly_reason ?? "flagged"}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">normal</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right">
                          {isManager && (
                            <div className="inline-flex items-center gap-1">
                              <EditButton
                                title="Edit log"
                                fields={fields}
                                row={l}
                                disabled={!isManager}
                                onSubmit={saveFuel}
                              />
                              <DeleteButton
                                disabled={!isManager}
                                onConfirm={() => del.mutateAsync(l.id)}
                              />
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
                {!isLoading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-muted-foreground">
                      No fuel logs match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
