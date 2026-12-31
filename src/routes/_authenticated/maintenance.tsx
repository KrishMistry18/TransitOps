import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Panel, SectionHeader, StatusPill } from "@/components/ui-bits";
import {
  useMaintenance,
  useVehicles,
  useMaintenanceMutation,
  useDelete,
  type MaintenanceLog,
} from "@/lib/data-hooks";
import { CreateButton, EditButton, DeleteButton, type FieldDef } from "@/components/crud";
import { DataToolbar } from "@/components/data-toolbar";
import { useAuth } from "@/lib/auth-context";
import { type ColumnDef } from "@/lib/data-tools";
import { parseCsvNumber } from "@/lib/csv-tools";
import { maintenanceLogSchema, type MaintenanceLogInput } from "@/lib/schemas";

export const Route = createFileRoute("/_authenticated/maintenance")({
  head: () => ({ meta: [{ title: "Maintenance — TransitOps" }] }),
  component: MaintenanceRoute,
});

function MaintenanceRoute() {
  const { isAdmin, isFleetManager, isFinancialAnalyst, isViewer } = useAuth();
  if (!(isAdmin || isFleetManager || isFinancialAnalyst || isViewer)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground text-sm px-4 text-center">
        Access Denied. Maintenance work orders are restricted from driver accounts.
      </div>
    );
  }
  return <MaintenanceContent />;
}

function MaintenanceContent() {
  const { isManager, user } = useAuth();
  const { data = [], isLoading, error } = useMaintenance();
  const vehicles = useVehicles().data ?? [];
  const upsertMaint = useMaintenanceMutation();
  const del = useDelete("maintenance_logs");
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});

  const fields: FieldDef[] = [
    {
      name: "vehicle_id",
      label: "Vehicle",
      type: "select",
      required: true,
      options: vehicles.map((v) => ({
        label: `${v.registration_number} · ${v.name} (${v.status})`,
        value: v.id,
      })),
    },
    { name: "description", label: "Description", type: "text", required: true },
    { name: "cost", label: "Cost (₹)", type: "number", required: true, min: 0 },
    { name: "start_date", label: "Start date", type: "date", required: true },
    { name: "end_date", label: "End date", type: "date" },
    {
      name: "status",
      label: "Status",
      type: "select",
      required: true,
      options: [
        { label: "Active", value: "ACTIVE" },
        { label: "Closed", value: "CLOSED" },
      ],
    },
  ];

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.filter((m) => {
      if (filters.status && filters.status !== "all" && m.status !== filters.status) return false;
      if (filters.vehicle && filters.vehicle !== "all" && m.vehicle_id !== filters.vehicle)
        return false;
      if (q) {
        const v = vehicles.find((x) => x.id === m.vehicle_id);
        const hay =
          `${m.description} ${v?.registration_number ?? ""} ${v?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, vehicles, search, filters]);

  const columns: ColumnDef<MaintenanceLog>[] = [
    {
      key: "vehicle_id",
      label: "Vehicle",
      format: (v) => vehicles.find((x) => x.id === v)?.registration_number ?? String(v ?? ""),
    },
    { key: "description", label: "Description" },
    { key: "start_date", label: "Start" },
    { key: "end_date", label: "End" },
    { key: "cost", label: "Cost" },
    { key: "status", label: "Status" },
  ];

  async function saveMaint(raw: Record<string, any>) {
    const parsed = maintenanceLogSchema.safeParse({
      vehicle_id: raw.vehicle_id ?? "",
      description: raw.description ?? "",
      cost: Number(raw.cost),
      start_date: raw.start_date ?? "",
      end_date: raw.end_date || null,
      status: raw.status,
    });
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid maintenance work order.");
    }
    await upsertMaint.mutateAsync(raw.id ? { ...parsed.data, id: raw.id } : parsed.data);
  }

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px]">
      <SectionHeader
        eyebrow="Service"
        title="Maintenance ledger"
        description="Recorded workshop events, costs, and vehicle shop status synchronization."
        actions={
          <CreateButton
            title="Open work order"
            fields={fields}
            disabled={!isManager}
            onSubmit={saveMaint}
          />
        }
      />

      <DataToolbar<MaintenanceLog, MaintenanceLogInput>
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search description, vehicle…"
        filters={[
          {
            name: "status",
            label: "Status",
            options: [
              { label: "Active", value: "ACTIVE" },
              { label: "Closed", value: "CLOSED" },
            ],
          },
          {
            name: "vehicle",
            label: "Vehicle",
            options: vehicles.map((v) => ({ label: v.registration_number, value: v.id })),
          },
        ]}
        filterValues={filters}
        onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
        rows={filtered}
        columns={columns}
        exportName="maintenance"
        importTable={isManager ? "maintenance_logs" : undefined}
        canImport={isManager}
        importConfig={
          isManager
            ? {
                requiredColumns: ["Vehicle", "Description", "Start", "Cost", "Status"],
                schema: maintenanceLogSchema,
                mapRow: (r) => {
                  const rawVeh = r["Vehicle"] ?? "";
                  const matched = vehicles.find(
                    (v) =>
                      v.id === rawVeh || v.registration_number.toLowerCase() === rawVeh.toLowerCase(),
                  );
                  return {
                    vehicle_id: matched?.id ?? rawVeh,
                    description: r["Description"] ?? "",
                    start_date: r["Start"] ?? "",
                    end_date: r["End"] || null,
                    cost: parseCsvNumber(r["Cost"]),
                    status: (r["Status"] ?? "").toUpperCase(),
                  };
                },
                referenceCheck: (row) =>
                  vehicles.some((v) => v.id === row.vehicle_id)
                    ? []
                    : [`vehicle_id: Referenced vehicle "${row.vehicle_id}" not found.`],
              }
            : undefined
        }
        onImportDone={() =>
          qc.invalidateQueries({ queryKey: [user?.uid ?? "anon", "maintenance_logs"] })
        }
      />

      {error ? (
        <Panel className="p-6 text-sm text-destructive">
          Failed to load maintenance logs: {(error as Error).message}
        </Panel>
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-muted/50">
                <tr className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  <th className="text-left font-normal px-6 py-3">Vehicle</th>
                  <th className="text-left font-normal px-4 py-3">Description</th>
                  <th className="text-left font-normal px-4 py-3">Start</th>
                  <th className="text-left font-normal px-4 py-3">End</th>
                  <th className="text-right font-normal px-4 py-3">Cost</th>
                  <th className="text-left font-normal px-4 py-3">Status</th>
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
                  filtered.map((m) => {
                    const v = vehicles.find((x) => x.id === m.vehicle_id);
                    return (
                      <tr key={m.id} className="border-b border-line last:border-0 hover:bg-muted/30">
                        <td className="px-6 py-4 font-mono text-xs">
                          {v?.registration_number ?? m.vehicle_id ?? "—"}
                        </td>
                        <td className="px-4 py-4">{m.description}</td>
                        <td className="px-4 py-4 tabular text-xs">{m.start_date}</td>
                        <td className="px-4 py-4 tabular text-xs">{m.end_date ?? "—"}</td>
                        <td className="px-4 py-4 text-right tabular">
                          ₹{m.cost.toLocaleString()}
                        </td>
                        <td className="px-4 py-4">
                          <StatusPill status={m.status} />
                        </td>
                        <td className="px-4 py-4 text-right">
                          {isManager && (
                            <div className="inline-flex items-center gap-1">
                              <EditButton
                                title="Edit work order"
                                fields={fields}
                                row={m}
                                disabled={!isManager}
                                onSubmit={saveMaint}
                              />
                              <DeleteButton
                                disabled={!isManager}
                                onConfirm={() => del.mutateAsync(m.id)}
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
                      No work orders match.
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
