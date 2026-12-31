import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Truck,
  Users,
  Route as RouteIcon,
  Fuel,
  Wrench,
  BarChart3,
  ScrollText,
  RotateCcw,
  Moon,
  Sun,
  Menu,
  LogIn,
  AlertTriangle,
  Info,
  Shield,
  Lock,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Panel, SectionHeader, StatCard, StatusPill } from "@/components/ui-bits";
import { CreateButton, EditButton, DeleteButton, type FieldDef } from "@/components/crud";
import { DataToolbar } from "@/components/data-toolbar";
import { useTheme } from "@/lib/theme";
import {
  DEMO_DRIVER_PERSONA_ID,
  createInitialDemoDataset,
  type DemoDataset,
  type DemoDriver,
  type DemoFuelLog,
  type DemoMaintenanceLog,
  type DemoRole,
  type DemoTrip,
  type DemoVehicle,
} from "@/lib/demo-data";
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
} from "@/lib/logistics";
import {
  driverSchema,
  fuelLogSchema,
  maintenanceLogSchema,
  tripSchema,
  vehicleSchema,
  type DriverInput,
  type FuelLogInput,
  type MaintenanceLogInput,
  type TripInput,
  type VehicleInput,
} from "@/lib/schemas";
import { parseCsvNumber } from "@/lib/csv-tools";
import type { ColumnDef } from "@/lib/data-tools";

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [{ title: "Public Demo (Synthetic Data) — TransitOps" }],
  }),
  component: PublicDemoPage,
});

type DemoSection =
  | "overview"
  | "fleet"
  | "drivers"
  | "trips"
  | "fuel"
  | "maintenance"
  | "analytics"
  | "audit";

const STORAGE_KEY = "transitops_demo_state_v1";

const ROLE_OPTIONS: { value: DemoRole; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "fleet_manager", label: "Fleet Manager" },
  { value: "financial_analyst", label: "Financial Analyst" },
  { value: "driver", label: "Driver (Arjun Demo)" },
  { value: "viewer", label: "Viewer (Read-Only)" },
];

const DEMO_NAV: {
  id: DemoSection;
  label: string;
  icon: typeof LayoutDashboard;
  roles: DemoRole[];
}[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    roles: ["admin", "fleet_manager", "financial_analyst", "driver", "viewer"],
  },
  {
    id: "fleet",
    label: "Fleet",
    icon: Truck,
    roles: ["admin", "fleet_manager", "financial_analyst", "viewer"],
  },
  {
    id: "drivers",
    label: "Drivers",
    icon: Users,
    roles: ["admin", "fleet_manager"],
  },
  {
    id: "trips",
    label: "Dispatch",
    icon: RouteIcon,
    roles: ["admin", "fleet_manager", "financial_analyst", "driver", "viewer"],
  },
  {
    id: "fuel",
    label: "Fuel",
    icon: Fuel,
    roles: ["admin", "fleet_manager", "financial_analyst", "driver", "viewer"],
  },
  {
    id: "maintenance",
    label: "Maintenance",
    icon: Wrench,
    roles: ["admin", "fleet_manager", "financial_analyst", "viewer"],
  },
  {
    id: "analytics",
    label: "Analytics",
    icon: BarChart3,
    roles: ["admin", "fleet_manager", "financial_analyst", "viewer"],
  },
  {
    id: "audit",
    label: "Audit log",
    icon: ScrollText,
    roles: ["admin"],
  },
];

const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

const inr = (n: number) => "₹" + (n / 1000).toFixed(1) + "k";
const inrL = (n: number) => "₹" + (n / 100000).toFixed(2) + "L";

function loadDemoState(): DemoDataset {
  if (typeof window === "undefined") return createInitialDemoDataset();
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialDemoDataset();
    const parsed = JSON.parse(raw) as DemoDataset;
    if (Array.isArray(parsed.vehicles) && Array.isArray(parsed.trips)) return parsed;
  } catch {
    // Ignore corrupted sessionStorage
  }
  return createInitialDemoDataset();
}

function nextId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function PublicDemoPage() {
  const { theme, toggle } = useTheme();
  const [role, setRole] = useState<DemoRole>("admin");
  const [section, setSection] = useState<DemoSection>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [data, setData] = useState<DemoDataset>(() => createInitialDemoDataset());
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});

  useEffect(() => {
    setData(loadDemoState());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // sessionStorage quota or privacy mode
    }
  }, [data, hydrated]);

  const allowedNav = DEMO_NAV.filter((n) => n.roles.includes(role));
  const isManager = role === "admin" || role === "fleet_manager";
  const isDriver = role === "driver";

  useEffect(() => {
    if (!allowedNav.some((n) => n.id === section)) {
      setSection("overview");
    }
    setSearch("");
    setFilters({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  function changeSection(next: DemoSection) {
    setSection(next);
    setSearch("");
    setFilters({});
    setMobileNavOpen(false);
  }

  function resetDemo() {
    const fresh = createInitialDemoDataset();
    setData(fresh);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    toast.success("Demo dataset reset to defaults.");
  }

  function appendAudit(
    table: string,
    action: "INSERT" | "UPDATE" | "DELETE" | "RESET",
    summary: string,
  ) {
    return {
      id: nextId("aud"),
      created_at: new Date().toISOString(),
      actor_role: role,
      table_name: table,
      action,
      summary,
    };
  }

  // Scoped views mirroring production RTDB security rules
  const visibleTrips = useMemo(
    () => (isDriver ? data.trips.filter((t) => t.driver_id === DEMO_DRIVER_PERSONA_ID) : data.trips),
    [data.trips, isDriver],
  );
  const visibleFuel = useMemo(
    () =>
      isDriver
        ? data.fuel_logs.filter((f) => f.driver_id === DEMO_DRIVER_PERSONA_ID)
        : data.fuel_logs,
    [data.fuel_logs, isDriver],
  );
  const ownDriver = data.drivers.find((d) => d.id === DEMO_DRIVER_PERSONA_ID) ?? null;

  const summary = useMemo(
    () => computeFinancialSummary(data.vehicles, data.trips, data.fuel_logs, data.maintenance_logs),
    [data],
  );
  const dailySeries = useMemo(
    () => buildDailySeries(data.trips, data.fuel_logs, data.maintenance_logs, 7),
    [data],
  );

  // ── Simulated CRUD handlers using shared domain validators ────────
  async function saveVehicle(raw: Record<string, any>) {
    const parsed = vehicleSchema.safeParse({
      registration_number: raw.registration_number ?? "",
      name: raw.name ?? "",
      model: raw.model ?? null,
      type: raw.type,
      region: raw.region,
      max_load_capacity: Number(raw.max_load_capacity),
      odometer: Number(raw.odometer),
      acquisition_cost: Number(raw.acquisition_cost),
      status: raw.status,
    });
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid vehicle.");

    const dup = data.vehicles.find(
      (v) =>
        v.id !== raw.id &&
        v.registration_number.toLowerCase() === parsed.data.registration_number.toLowerCase(),
    );
    if (dup) throw new Error(`Duplicate registration number: ${parsed.data.registration_number}`);

    setData((prev) => {
      const nextVehicles = raw.id
        ? prev.vehicles.map((v) =>
            v.id === raw.id
              ? { ...v, ...parsed.data, model: parsed.data.model ?? null }
              : v,
          )
        : [
            { id: nextId("veh"), ...parsed.data, model: parsed.data.model ?? null },
            ...prev.vehicles,
          ];
      return {
        ...prev,
        vehicles: nextVehicles,
        audit_logs: [
          appendAudit(
            "vehicles",
            raw.id ? "UPDATE" : "INSERT",
            `${raw.id ? "Updated" : "Added"} ${parsed.data.registration_number}`,
          ),
          ...prev.audit_logs,
        ],
      };
    });
  }

  async function saveDriver(raw: Record<string, any>) {
    const parsed = driverSchema.safeParse({
      name: raw.name ?? "",
      license_number: raw.license_number ?? "",
      license_category: raw.license_category,
      license_expiry_date: raw.license_expiry_date ?? "",
      contact_number: raw.contact_number ?? null,
      safety_score: Number(raw.safety_score),
      status: raw.status,
    });
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid driver.");

    const dup = data.drivers.find(
      (d) =>
        d.id !== raw.id &&
        d.license_number.toLowerCase() === parsed.data.license_number.toLowerCase(),
    );
    if (dup) throw new Error(`Duplicate license number: ${parsed.data.license_number}`);

    setData((prev) => {
      const nextDrivers = raw.id
        ? prev.drivers.map((d) =>
            d.id === raw.id
              ? { ...d, ...parsed.data, contact_number: parsed.data.contact_number ?? null }
              : d,
          )
        : [
            {
              id: nextId("drv"),
              ...parsed.data,
              contact_number: parsed.data.contact_number ?? null,
            },
            ...prev.drivers,
          ];
      return {
        ...prev,
        drivers: nextDrivers,
        audit_logs: [
          appendAudit(
            "drivers",
            raw.id ? "UPDATE" : "INSERT",
            `${raw.id ? "Updated" : "Added"} ${parsed.data.name}`,
          ),
          ...prev.audit_logs,
        ],
      };
    });
  }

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
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid trip.");

    const previousTrip = raw.id ? data.trips.find((t) => t.id === raw.id) ?? null : null;
    const validation = validateTripDispatch({
      tripId: raw.id ?? null,
      previousStatus: previousTrip?.status ?? null,
      nextStatus: parsed.data.status,
      vehicleId: parsed.data.vehicle_id ?? null,
      driverId: parsed.data.driver_id ?? null,
      cargoWeight: parsed.data.cargo_weight,
      plannedDistance: parsed.data.planned_distance,
      actualDistance: parsed.data.actual_distance ?? null,
      fuelConsumed: parsed.data.fuel_consumed ?? null,
      revenue: parsed.data.revenue ?? null,
      vehicles: data.vehicles,
      drivers: data.drivers,
      trips: data.trips,
    });
    if (!validation.valid) throw new Error(validation.errors[0]);

    const sideEffects = computeTripSideEffects({
      previousTrip,
      nextStatus: parsed.data.status,
      vehicleId: parsed.data.vehicle_id ?? null,
      driverId: parsed.data.driver_id ?? null,
      actualDistance: parsed.data.actual_distance ?? null,
      vehicles: data.vehicles,
    });

    setData((prev) => {
      const id = raw.id ?? nextId("trp");
      const nextTrip: DemoTrip = {
        id,
        source: parsed.data.source,
        source_region: parsed.data.source_region ?? null,
        destination: parsed.data.destination,
        destination_region: parsed.data.destination_region ?? null,
        vehicle_id: parsed.data.vehicle_id ?? null,
        driver_id: parsed.data.driver_id ?? null,
        cargo_weight: parsed.data.cargo_weight,
        planned_distance: parsed.data.planned_distance,
        actual_distance: parsed.data.actual_distance ?? null,
        fuel_consumed: parsed.data.fuel_consumed ?? null,
        revenue: parsed.data.revenue ?? null,
        status: parsed.data.status,
        dispatched_at: sideEffects.tripTimestamps.dispatched_at ?? previousTrip?.dispatched_at ?? null,
        completed_at: sideEffects.tripTimestamps.completed_at ?? previousTrip?.completed_at ?? null,
        cancelled_at: sideEffects.tripTimestamps.cancelled_at ?? previousTrip?.cancelled_at ?? null,
      };
      return {
        ...prev,
        trips: raw.id
          ? prev.trips.map((t) => (t.id === raw.id ? nextTrip : t))
          : [nextTrip, ...prev.trips],
        vehicles: sideEffects.vehiclePatch
          ? prev.vehicles.map((v) =>
              v.id === sideEffects.vehiclePatch!.id
                ? {
                    ...v,
                    status: sideEffects.vehiclePatch!.status as DemoVehicle["status"],
                    odometer: sideEffects.vehiclePatch!.odometer ?? v.odometer,
                  }
                : v,
            )
          : prev.vehicles,
        drivers: sideEffects.driverPatch
          ? prev.drivers.map((d) =>
              d.id === sideEffects.driverPatch!.id
                ? { ...d, status: sideEffects.driverPatch!.status as DemoDriver["status"] }
                : d,
            )
          : prev.drivers,
        audit_logs: [
          appendAudit(
            "trips",
            raw.id ? "UPDATE" : "INSERT",
            `${nextTrip.source} → ${nextTrip.destination} (${nextTrip.status})`,
          ),
          ...prev.audit_logs,
        ],
      };
    });
  }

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
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid fuel log.");

    const veh = data.vehicles.find((v) => v.id === parsed.data.vehicle_id);
    if (!veh) throw new Error("Selected vehicle does not exist.");

    const assessment = assessFuelLogAnomaly(
      {
        id: raw.id,
        vehicle_id: parsed.data.vehicle_id,
        liters: parsed.data.liters,
        cost: parsed.data.cost,
        distance_km: parsed.data.distance_km ?? null,
      },
      data.fuel_logs,
      veh.type,
    );

    setData((prev) => {
      const nextLog: DemoFuelLog = {
        id: raw.id ?? nextId("fl"),
        vehicle_id: parsed.data.vehicle_id,
        trip_id: null,
        driver_id: null,
        date: parsed.data.date,
        liters: parsed.data.liters,
        cost: parsed.data.cost,
        distance_km: parsed.data.distance_km ?? null,
        anomaly_flag: assessment.anomaly_flag || Boolean(parsed.data.anomaly_reason),
        anomaly_reason: assessment.anomaly_reason ?? parsed.data.anomaly_reason ?? null,
      };
      return {
        ...prev,
        fuel_logs: raw.id
          ? prev.fuel_logs.map((f) => (f.id === raw.id ? nextLog : f))
          : [nextLog, ...prev.fuel_logs],
        audit_logs: [
          appendAudit(
            "fuel_logs",
            raw.id ? "UPDATE" : "INSERT",
            `${veh.registration_number} · ${nextLog.liters}L${nextLog.anomaly_flag ? " (flagged)" : ""}`,
          ),
          ...prev.audit_logs,
        ],
      };
    });
  }

  async function saveMaintenance(raw: Record<string, any>) {
    const parsed = maintenanceLogSchema.safeParse({
      vehicle_id: raw.vehicle_id ?? "",
      description: raw.description ?? "",
      cost: Number(raw.cost),
      start_date: raw.start_date ?? "",
      end_date: raw.end_date || null,
      status: raw.status,
    });
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid maintenance record.");
    }
    const prevLog = raw.id ? data.maintenance_logs.find((m) => m.id === raw.id) ?? null : null;
    const validation = validateMaintenanceOrder({
      vehicleId: parsed.data.vehicle_id,
      status: parsed.data.status,
      startDate: parsed.data.start_date,
      endDate: parsed.data.end_date ?? null,
      cost: parsed.data.cost,
      vehicles: data.vehicles,
      previousStatus: prevLog?.status ?? null,
    });
    if (!validation.valid) throw new Error(validation.errors[0]);

    const nextVehStatus = computeMaintenanceVehicleStatus({
      vehicleId: parsed.data.vehicle_id,
      currentLogId: raw.id ?? null,
      nextStatus: parsed.data.status,
      maintenanceLogs: data.maintenance_logs,
      vehicles: data.vehicles,
    });

    setData((prev) => {
      const nextLog: DemoMaintenanceLog = {
        id: raw.id ?? nextId("mnt"),
        vehicle_id: parsed.data.vehicle_id,
        description: parsed.data.description,
        cost: parsed.data.cost,
        start_date: parsed.data.start_date,
        end_date: parsed.data.end_date ?? null,
        status: parsed.data.status,
      };
      return {
        ...prev,
        maintenance_logs: raw.id
          ? prev.maintenance_logs.map((m) => (m.id === raw.id ? nextLog : m))
          : [nextLog, ...prev.maintenance_logs],
        vehicles: nextVehStatus
          ? prev.vehicles.map((v) =>
              v.id === parsed.data.vehicle_id
                ? { ...v, status: nextVehStatus as DemoVehicle["status"] }
                : v,
            )
          : prev.vehicles,
        audit_logs: [
          appendAudit(
            "maintenance_logs",
            raw.id ? "UPDATE" : "INSERT",
            `${parsed.data.description} (${parsed.data.status})`,
          ),
          ...prev.audit_logs,
        ],
      };
    });
  }

  // ── Field & Column definitions ────────────────────────────────────
  const vehicleFields: FieldDef[] = [
    { name: "registration_number", label: "Registration", type: "text", required: true },
    { name: "name", label: "Name", type: "text", required: true },
    { name: "model", label: "Model", type: "text" },
    {
      name: "type",
      label: "Type",
      type: "select",
      required: true,
      options: ["Heavy Truck", "Medium Truck", "Light Truck"].map((v) => ({ label: v, value: v })),
    },
    {
      name: "region",
      label: "Region",
      type: "select",
      required: true,
      options: ["West", "North", "South", "East"].map((v) => ({ label: v, value: v })),
    },
    { name: "max_load_capacity", label: "Capacity (kg)", type: "number", required: true, min: 1 },
    { name: "odometer", label: "Odometer (km)", type: "number", required: true, min: 0 },
    { name: "acquisition_cost", label: "Cost basis (₹)", type: "number", required: true, min: 0 },
    {
      name: "status",
      label: "Status",
      type: "select",
      required: true,
      options: [
        { label: "Available", value: "AVAILABLE" },
        { label: "On trip", value: "ON_TRIP" },
        { label: "In shop", value: "IN_SHOP" },
        { label: "Retired", value: "RETIRED" },
      ],
    },
  ];

  const driverFields: FieldDef[] = [
    { name: "name", label: "Full name", type: "text", required: true },
    { name: "license_number", label: "License #", type: "text", required: true },
    {
      name: "license_category",
      label: "Category",
      type: "select",
      required: true,
      options: ["HGV", "MGV", "LGV"].map((v) => ({ label: v, value: v })),
    },
    { name: "license_expiry_date", label: "License expiry", type: "date", required: true },
    { name: "contact_number", label: "Contact (synthetic)", type: "text" },
    {
      name: "safety_score",
      label: "Safety score (0–100)",
      type: "number",
      required: true,
      min: 0,
      max: 100,
    },
    {
      name: "status",
      label: "Status",
      type: "select",
      required: true,
      options: [
        { label: "Available", value: "AVAILABLE" },
        { label: "On trip", value: "ON_TRIP" },
        { label: "Off duty", value: "OFF_DUTY" },
        { label: "Suspended", value: "SUSPENDED" },
      ],
    },
  ];

  const tripFields: FieldDef[] = [
    { name: "source", label: "Source", type: "text", required: true },
    { name: "destination", label: "Destination", type: "text", required: true },
    {
      name: "source_region",
      label: "Source region",
      type: "select",
      options: ["West", "North", "South", "East"].map((v) => ({ label: v, value: v })),
    },
    {
      name: "destination_region",
      label: "Dest. region",
      type: "select",
      options: ["West", "North", "South", "East"].map((v) => ({ label: v, value: v })),
    },
    {
      name: "vehicle_id",
      label: "Vehicle",
      type: "select",
      options: data.vehicles.map((v) => ({
        label: `${v.registration_number} (${v.status}, ${(v.max_load_capacity / 1000).toFixed(1)}t)`,
        value: v.id,
      })),
    },
    {
      name: "driver_id",
      label: "Driver",
      type: "select",
      options: data.drivers.map((d) => ({
        label: `${d.name} (${d.license_category}, ${d.status})`,
        value: d.id,
      })),
    },
    { name: "cargo_weight", label: "Cargo (kg)", type: "number", required: true, min: 0 },
    { name: "planned_distance", label: "Planned distance (km)", type: "number", required: true, min: 1 },
    { name: "actual_distance", label: "Actual distance (km)", type: "number", min: 1 },
    { name: "revenue", label: "Revenue (₹)", type: "number", min: 0 },
    {
      name: "status",
      label: "Status",
      type: "select",
      required: true,
      options: [
        { label: "Draft", value: "DRAFT" },
        { label: "Dispatched", value: "DISPATCHED" },
        { label: "Completed", value: "COMPLETED" },
        { label: "Cancelled", value: "CANCELLED" },
      ],
    },
  ];

  const fuelFields: FieldDef[] = [
    {
      name: "vehicle_id",
      label: "Vehicle",
      type: "select",
      required: true,
      options: data.vehicles.map((v) => ({ label: `${v.registration_number} · ${v.name}`, value: v.id })),
    },
    { name: "date", label: "Date", type: "date", required: true },
    { name: "liters", label: "Liters", type: "number", required: true, min: 0.1 },
    { name: "cost", label: "Cost (₹)", type: "number", required: true, min: 0 },
    { name: "distance_km", label: "Distance covered (km)", type: "number", min: 0 },
    { name: "anomaly_reason", label: "Note (optional)", type: "text" },
  ];

  const maintFields: FieldDef[] = [
    {
      name: "vehicle_id",
      label: "Vehicle",
      type: "select",
      required: true,
      options: data.vehicles.map((v) => ({ label: `${v.registration_number} (${v.status})`, value: v.id })),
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

  const sidebar = (
    <div className="flex flex-col h-full bg-paper">
      <div className="px-6 pt-7 pb-6 border-b border-line">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-md bg-ink text-background grid place-items-center font-display text-xl shrink-0">
            T
          </div>
          <div className="leading-tight min-w-0">
            <div className="font-display text-xl truncate">TransitOps</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-accent">Public Demo</div>
          </div>
        </div>
      </div>

      <div className="px-4 py-4 border-b border-line">
        <label
          htmlFor="demo-role-select"
          className="block text-[10px] uppercase tracking-[0.18em] text-muted-foreground mb-1.5"
        >
          Preview Role
        </label>
        <select
          id="demo-role-select"
          value={role}
          onChange={(e) => setRole(e.target.value as DemoRole)}
          className="w-full h-9 text-xs rounded-md border border-line bg-background px-2.5 text-foreground"
        >
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-0.5 overflow-y-auto" aria-label="Demo navigation">
        {allowedNav.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => changeSection(id)}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
              section === id
                ? "bg-ink text-background"
                : "text-ink-soft hover:bg-muted hover:text-ink"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-line space-y-2">
        <Button variant="outline" size="sm" onClick={resetDemo} className="w-full gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
        </Button>
        <Button asChild variant="ghost" size="sm" className="w-full gap-1.5">
          <Link to="/auth">
            <LogIn className="h-3.5 w-3.5" /> Operator Sign In
          </Link>
        </Button>
      </div>
    </div>
  );

  // ── Filtered collections for current section ──────────────────────
  const filteredVehicles = useMemo(() => {
    const q = search.toLowerCase();
    return data.vehicles.filter((v) => {
      if (filters.status && filters.status !== "all" && v.status !== filters.status) return false;
      if (filters.region && filters.region !== "all" && v.region !== filters.region) return false;
      if (q && !`${v.registration_number} ${v.name} ${v.model ?? ""}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [data.vehicles, search, filters]);

  const filteredDrivers = useMemo(() => {
    const q = search.toLowerCase();
    return data.drivers.filter((d) => {
      if (filters.status && filters.status !== "all" && d.status !== filters.status) return false;
      if (q && !`${d.name} ${d.license_number}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.drivers, search, filters]);

  const filteredTrips = useMemo(() => {
    const q = search.toLowerCase();
    return visibleTrips.filter((t) => {
      if (filters.status && filters.status !== "all" && t.status !== filters.status) return false;
      if (q && !`${t.source} ${t.destination}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [visibleTrips, search, filters]);

  const filteredFuel = useMemo(() => {
    const q = search.toLowerCase();
    return visibleFuel.filter((f) => {
      if (filters.flag === "anomaly" && !f.anomaly_flag) return false;
      if (filters.flag === "normal" && f.anomaly_flag) return false;
      const v = data.vehicles.find((x) => x.id === f.vehicle_id);
      if (q && !`${f.date} ${v?.registration_number ?? ""} ${f.anomaly_reason ?? ""}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [visibleFuel, data.vehicles, search, filters]);

  const filteredMaint = useMemo(() => {
    const q = search.toLowerCase();
    return data.maintenance_logs.filter((m) => {
      if (filters.status && filters.status !== "all" && m.status !== filters.status) return false;
      const v = data.vehicles.find((x) => x.id === m.vehicle_id);
      if (q && !`${m.description} ${v?.registration_number ?? ""}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [data.maintenance_logs, data.vehicles, search, filters]);

  const vehicleColumns: ColumnDef<DemoVehicle>[] = [
    { key: "registration_number", label: "Registration" },
    { key: "name", label: "Name" },
    { key: "type", label: "Type" },
    { key: "region", label: "Region" },
    { key: "max_load_capacity", label: "Capacity (kg)" },
    { key: "odometer", label: "Odometer" },
    { key: "acquisition_cost", label: "Cost" },
    { key: "status", label: "Status" },
  ];

  const driverColumns: ColumnDef<DemoDriver>[] = [
    { key: "name", label: "Name" },
    { key: "license_number", label: "License" },
    { key: "license_category", label: "Category" },
    { key: "license_expiry_date", label: "Expiry" },
    { key: "safety_score", label: "Safety" },
    { key: "status", label: "Status" },
  ];

  const tripColumns: ColumnDef<DemoTrip>[] = [
    { key: "source", label: "Source" },
    { key: "destination", label: "Destination" },
    { key: "cargo_weight", label: "Cargo (kg)" },
    { key: "planned_distance", label: "Distance (km)" },
    { key: "revenue", label: "Revenue" },
    { key: "status", label: "Status" },
  ];

  const fuelColumns: ColumnDef<DemoFuelLog>[] = [
    { key: "date", label: "Date" },
    {
      key: "vehicle_id",
      label: "Vehicle",
      format: (v) => data.vehicles.find((x) => x.id === v)?.registration_number ?? "",
    },
    { key: "liters", label: "Liters" },
    { key: "cost", label: "Cost" },
    { key: "distance_km", label: "Distance (km)" },
    { key: "anomaly_flag", label: "Anomaly", format: (v) => (v ? "yes" : "no") },
    { key: "anomaly_reason", label: "Reason" },
  ];

  const maintColumns: ColumnDef<DemoMaintenanceLog>[] = [
    {
      key: "vehicle_id",
      label: "Vehicle",
      format: (v) => data.vehicles.find((x) => x.id === v)?.registration_number ?? "",
    },
    { key: "description", label: "Description" },
    { key: "start_date", label: "Start" },
    { key: "end_date", label: "End" },
    { key: "cost", label: "Cost" },
    { key: "status", label: "Status" },
  ];

  const activeNavLabel = allowedNav.find((n) => n.id === section)?.label ?? "Overview";

  return (
    <div className="min-h-screen flex bg-background text-foreground overflow-x-clip">
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-line bg-paper">
        {sidebar}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {/* Persistent Synthetic Demo Disclosure Banner */}
        <div
          role="status"
          className="bg-ink text-background px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-[11px]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-block px-1.5 py-0.5 rounded bg-accent text-accent-foreground font-mono uppercase tracking-wider text-[10px] shrink-0">
              Demo Mode
            </span>
            <span className="truncate">
              <span className="hidden sm:inline">
                Synthetic demonstration data · Isolated in browser session · Zero production
                database connection.
              </span>
              <span className="sm:hidden">Synthetic data · Session-isolated</span>
            </span>
          </div>
          <button
            type="button"
            onClick={resetDemo}
            className="underline underline-offset-2 text-[10px] uppercase tracking-wider shrink-0 hover:text-accent"
          >
            Reset
          </button>
        </div>

        <header className="h-16 border-b border-line bg-paper/80 backdrop-blur-sm sticky top-0 z-10 flex items-center px-4 sm:px-6 gap-3">
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="lg:hidden h-9 w-9 grid place-items-center rounded-md border border-line hover:bg-muted shrink-0"
                aria-label="Open demo navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-64">
              {sidebar}
            </SheetContent>
          </Sheet>

          <div className="flex-1 flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 flex items-baseline gap-2.5">
              <span className="hidden sm:inline text-[10px] uppercase tracking-[0.22em] text-muted-foreground shrink-0">
                Sandbox
              </span>
              <h1 className="font-display text-xl sm:text-2xl truncate">{activeNavLabel}</h1>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden md:inline-block text-[10px] uppercase tracking-wider px-2 py-1 rounded bg-accent-soft text-accent">
                {role.replace(/_/g, " ")}
              </span>
              <button
                type="button"
                onClick={toggle}
                className="h-9 w-9 grid place-items-center rounded-md border border-line hover:bg-muted"
                aria-label="Toggle theme"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 sm:px-6 py-8 max-w-[1600px] w-full">
          {section === "overview" && (
            <div className="space-y-8">
              <div className="relative overflow-hidden border border-line rounded-xl bg-paper p-6 sm:p-8 grid-lines">
                <div className="relative">
                  <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground mb-2">
                    Synthetic Portfolio Sandbox · Role: {role.replace(/_/g, " ")}
                  </div>
                  <h2 className="font-display text-3xl sm:text-5xl leading-[0.98] mb-3">
                    {isDriver ? (
                      <>
                        Driver Portal · <span className="text-accent">Arjun Demo.</span>
                      </>
                    ) : (
                      <>
                        Every asset accounted for.
                        <br />
                        <span className="text-accent">Every kilometre earned.</span>
                      </>
                    )}
                  </h2>
                  <p className="text-sm text-ink-soft max-w-2xl">
                    {isDriver
                      ? "This scoped view mirrors production RTDB rules: drivers see only their own assigned trips, compliance card, and associated refuels."
                      : "Try switching roles in the sidebar, dispatching trips (try an overloaded truck or expired license!), logging fuel spikes, and exporting formula-safe CSV/PDF reports."}
                  </p>
                </div>
              </div>

              {isDriver ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <StatCard
                      label="Your active trips"
                      value={visibleTrips.filter((t) => t.status === "DISPATCHED").length}
                      sub="scoped to drv-1"
                    />
                    <StatCard
                      label="Your completed trips"
                      value={visibleTrips.filter((t) => t.status === "COMPLETED").length}
                      sub="history"
                    />
                    <StatCard
                      label="Safety score"
                      value={`${ownDriver?.safety_score ?? 0}/100`}
                      sub={ownDriver?.license_category ?? "HGV"}
                    />
                  </div>
                  <Panel className="p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-display text-xl">Your assigned dispatches</h3>
                      <Shield className="h-4 w-4 text-accent" />
                    </div>
                    <div className="space-y-2">
                      {visibleTrips.map((t) => (
                        <div
                          key={t.id}
                          className="p-3 border border-line rounded-md flex items-center justify-between gap-3 text-sm"
                        >
                          <div>
                            <div className="font-medium">
                              {t.source} → {t.destination}
                            </div>
                            <div className="text-xs text-muted-foreground tabular">
                              {(t.cargo_weight / 1000).toFixed(1)}t ·{" "}
                              {t.actual_distance ?? t.planned_distance} km
                            </div>
                          </div>
                          <StatusPill status={t.status} />
                        </div>
                      ))}
                    </div>
                  </Panel>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard
                      label="Realized revenue"
                      value={inrL(summary.realizedRevenue)}
                      sub={`${summary.completedTripsCount} completed trips`}
                    />
                    <StatCard
                      label="Direct fuel + maint."
                      value={inrL(summary.directOperatingCosts)}
                      sub={`Fuel ${inr(summary.fuelCost)} · Maint ${inr(summary.maintenanceCost)}`}
                      accent
                    />
                    <StatCard
                      label="Gross contribution"
                      value={inrL(summary.grossContribution)}
                      sub={
                        summary.contributionMarginPct != null
                          ? `${summary.contributionMarginPct}% (excl. overhead)`
                          : "—"
                      }
                    />
                    <StatCard
                      label="Fleet & active trips"
                      value={`${data.vehicles.length} / ${summary.activeTripsCount}`}
                      sub="vehicles / dispatched"
                    />
                  </div>

                  <Panel className="p-4 flex items-start gap-3 bg-muted/40">
                    <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      <strong className="text-foreground">Disclosure:</strong> Gross contribution
                      reflects <em>completed trip revenue minus fuel and maintenance only</em> — not
                      true net profit. Excluded: {summary.excludedExpenses.join(", ").toLowerCase()}.
                    </p>
                  </Panel>

                  <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <Panel className="p-6">
                      <div className="mb-4">
                        <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                          Last 7 days (synthetic)
                        </div>
                        <h3 className="font-display text-2xl">
                          Completed revenue vs fuel &amp; maintenance
                        </h3>
                      </div>
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={dailySeries}
                            margin={{ left: -10, right: 8, top: 8, bottom: 0 }}
                          >
                            <CartesianGrid stroke="var(--line)" vertical={false} />
                            <XAxis
                              dataKey="day"
                              fontSize={11}
                              stroke="var(--muted-foreground)"
                              tickLine={false}
                              axisLine={false}
                            />
                            <YAxis
                              fontSize={11}
                              stroke="var(--muted-foreground)"
                              tickLine={false}
                              axisLine={false}
                              tickFormatter={inr}
                              width={52}
                            />
                            <Tooltip
                              formatter={(v: number, name: string) => [
                                inr(v),
                                name === "revenue" ? "Completed Revenue" : "Fuel + Maint. Cost",
                              ]}
                              contentStyle={{
                                background: "var(--card)",
                                border: "1px solid var(--line)",
                                borderRadius: 8,
                                fontSize: 12,
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="revenue"
                              stroke="var(--accent)"
                              strokeWidth={2}
                              fill="var(--accent-soft)"
                            />
                            <Area
                              type="monotone"
                              dataKey="operatingCost"
                              stroke="var(--ink)"
                              strokeWidth={1.5}
                              fill="var(--muted)"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </Panel>
                    <Panel className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-display text-xl">Flagged fuel anomalies</h3>
                        <AlertTriangle className="h-4 w-4 text-accent" />
                      </div>
                      <div className="space-y-3">
                        {data.fuel_logs
                          .filter((f) => f.anomaly_flag)
                          .slice(0, 3)
                          .map((a) => {
                            const v = data.vehicles.find((x) => x.id === a.vehicle_id);
                            return (
                              <div key={a.id} className="p-3 border border-line rounded-md text-xs">
                                <div className="flex justify-between font-mono mb-1">
                                  <span>{v?.registration_number ?? "—"}</span>
                                  <span>
                                    {a.liters}L · ₹{a.cost.toLocaleString()}
                                  </span>
                                </div>
                                <div className="text-ink-soft">{a.anomaly_reason}</div>
                              </div>
                            );
                          })}
                      </div>
                    </Panel>
                  </div>
                </>
              )}
            </div>
          )}

          {section === "fleet" && (
            <div>
              <SectionHeader
                eyebrow="Assets (Demo)"
                title="Fleet register"
                description="Simulated vehicle register — changes persist only in this browser session."
                actions={
                  <CreateButton
                    title="Add demo vehicle"
                    fields={vehicleFields}
                    disabled={!isManager}
                    onSubmit={saveVehicle}
                  />
                }
              />
              <DataToolbar<DemoVehicle, VehicleInput>
                search={search}
                onSearch={setSearch}
                searchPlaceholder="Search registration, name…"
                filters={[
                  {
                    name: "status",
                    label: "Status",
                    options: ["AVAILABLE", "ON_TRIP", "IN_SHOP", "RETIRED"].map((v) => ({
                      label: v.replace(/_/g, " "),
                      value: v,
                    })),
                  },
                  {
                    name: "region",
                    label: "Region",
                    options: ["West", "North", "South", "East"].map((v) => ({
                      label: v,
                      value: v,
                    })),
                  },
                ]}
                filterValues={filters}
                onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
                rows={filteredVehicles}
                columns={vehicleColumns}
                exportName="transitops_demo_fleet"
                exportSubtitle="Synthetic Demonstration Data"
                importTable="vehicles"
                canImport={isManager}
                importConfig={{
                  requiredColumns: [
                    "Registration",
                    "Name",
                    "Type",
                    "Region",
                    "Capacity (kg)",
                    "Odometer",
                    "Cost",
                    "Status",
                  ],
                  schema: vehicleSchema,
                  uniqueField: {
                    field: "registration_number",
                    label: "Registration",
                    existingValues: data.vehicles.map((v) => v.registration_number),
                  },
                  mapRow: (r) => ({
                    registration_number: r["Registration"] ?? "",
                    name: r["Name"] ?? "",
                    model: r["Model"] || null,
                    type: r["Type"] ?? "",
                    region: r["Region"] ?? "",
                    max_load_capacity: parseCsvNumber(r["Capacity (kg)"]),
                    odometer: parseCsvNumber(r["Odometer"]),
                    acquisition_cost: parseCsvNumber(r["Cost"]),
                    status: (r["Status"] ?? "").toUpperCase(),
                  }),
                }}
                customImportInsert={async (rows) => {
                  setData((prev) => ({
                    ...prev,
                    vehicles: [
                      ...rows.map((r) => ({ id: nextId("veh"), ...r, model: r.model ?? null })),
                      ...prev.vehicles,
                    ],
                    audit_logs: [
                      appendAudit("vehicles", "INSERT", `Imported ${rows.length} CSV vehicle row(s)`),
                      ...prev.audit_logs,
                    ],
                  }));
                  return { inserted: rows.length, failed: 0 };
                }}
              />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredVehicles.map((v) => (
                  <Panel key={v.id} className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                          {v.type} · {v.region}
                        </div>
                        <div className="font-display text-2xl mt-1 truncate">{v.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {v.registration_number}
                        </div>
                      </div>
                      <StatusPill status={v.status} />
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Odometer</div>
                        <div className="tabular">{(v.odometer / 1000).toFixed(1)}k km</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Capacity</div>
                        <div className="tabular">{(v.max_load_capacity / 1000).toFixed(1)}t</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Basis</div>
                        <div className="tabular">₹{(v.acquisition_cost / 100000).toFixed(1)}L</div>
                      </div>
                    </div>
                    {isManager && (
                      <div className="mt-4 pt-3 border-t border-line flex justify-end gap-1">
                        <EditButton
                          title="Edit vehicle"
                          fields={vehicleFields}
                          row={v}
                          onSubmit={saveVehicle}
                        />
                        <DeleteButton
                          onConfirm={async () =>
                            setData((prev) => ({
                              ...prev,
                              vehicles: prev.vehicles.filter((x) => x.id !== v.id),
                              audit_logs: [
                                appendAudit("vehicles", "DELETE", `Removed ${v.registration_number}`),
                                ...prev.audit_logs,
                              ],
                            }))
                          }
                        />
                      </div>
                    )}
                  </Panel>
                ))}
              </div>
            </div>
          )}

          {section === "drivers" && isManager && (
            <div>
              <SectionHeader
                eyebrow="People (Synthetic PII)"
                title="Driver roster"
                description="Notice Vikram Mock has an expired license — attempting to dispatch him is blocked."
                actions={
                  <CreateButton
                    title="Add demo driver"
                    fields={driverFields}
                    onSubmit={saveDriver}
                  />
                }
              />
              <DataToolbar<DemoDriver, DriverInput>
                search={search}
                onSearch={setSearch}
                searchPlaceholder="Search name, license…"
                filters={[
                  {
                    name: "status",
                    label: "Status",
                    options: ["AVAILABLE", "ON_TRIP", "OFF_DUTY", "SUSPENDED"].map((v) => ({
                      label: v.replace(/_/g, " "),
                      value: v,
                    })),
                  },
                ]}
                filterValues={filters}
                onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
                rows={filteredDrivers}
                columns={driverColumns}
                exportName="transitops_demo_drivers"
                exportSubtitle="Synthetic Demonstration Data"
              />
              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-line bg-muted/50 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      <tr>
                        <th className="text-left font-normal px-6 py-3">Driver</th>
                        <th className="text-left font-normal px-4 py-3">License</th>
                        <th className="text-left font-normal px-4 py-3">Expiry</th>
                        <th className="text-right font-normal px-4 py-3">Safety</th>
                        <th className="text-left font-normal px-4 py-3">Status</th>
                        <th className="text-right font-normal px-4 py-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDrivers.map((d) => {
                        const expired = isLicenseExpired(d.license_expiry_date);
                        const soon = !expired && isLicenseExpiringSoon(d.license_expiry_date, 90);
                        return (
                          <tr key={d.id} className="border-b border-line last:border-0">
                            <td className="px-6 py-3">
                              <div className="font-medium">{d.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {d.contact_number}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs">
                              {d.license_number} · {d.license_category}
                            </td>
                            <td
                              className={`px-4 py-3 text-xs tabular ${
                                expired
                                  ? "text-destructive font-medium"
                                  : soon
                                    ? "text-warning font-medium"
                                    : ""
                              }`}
                            >
                              {d.license_expiry_date}
                              {expired ? " (Expired)" : soon ? " (Soon)" : ""}
                            </td>
                            <td className="px-4 py-3 text-right tabular">{d.safety_score}</td>
                            <td className="px-4 py-3">
                              <StatusPill status={d.status} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex gap-1">
                                <EditButton
                                  title="Edit driver"
                                  fields={driverFields}
                                  row={d}
                                  onSubmit={saveDriver}
                                />
                                <DeleteButton
                                  onConfirm={async () =>
                                    setData((prev) => ({
                                      ...prev,
                                      drivers: prev.drivers.filter((x) => x.id !== d.id),
                                      audit_logs: [
                                        appendAudit("drivers", "DELETE", `Removed ${d.name}`),
                                        ...prev.audit_logs,
                                      ],
                                    }))
                                  }
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {section === "trips" && (
            <div>
              <SectionHeader
                eyebrow="Operations (Demo)"
                title="Dispatch board"
                description={
                  isDriver
                    ? "Scoped to Arjun Demo (drv-1) — other drivers' trips are hidden."
                    : "Enforces real capacity, availability, duplicate-assignment, license expiry, and lifecycle transition rules."
                }
                actions={
                  <CreateButton
                    title="Plan demo trip"
                    fields={tripFields}
                    disabled={!isManager}
                    onSubmit={saveTrip}
                  />
                }
              />
              <DataToolbar<DemoTrip, TripInput>
                search={search}
                onSearch={setSearch}
                searchPlaceholder="Search route…"
                filters={[
                  {
                    name: "status",
                    label: "Status",
                    options: ["DRAFT", "DISPATCHED", "COMPLETED", "CANCELLED"].map((v) => ({
                      label: v,
                      value: v,
                    })),
                  },
                ]}
                filterValues={filters}
                onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
                rows={filteredTrips}
                columns={tripColumns}
                exportName="transitops_demo_trips"
                exportSubtitle="Synthetic Demonstration Data"
              />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {(["DRAFT", "DISPATCHED", "COMPLETED", "CANCELLED"] as const).map((status) => {
                  const items = filteredTrips.filter((t) => t.status === status);
                  return (
                    <div key={status} className="min-w-0">
                      <div className="flex justify-between text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
                        <span>{status}</span>
                        <span className="tabular">{items.length}</span>
                      </div>
                      <div className="space-y-3">
                        {items.map((t) => {
                          const v = data.vehicles.find((x) => x.id === t.vehicle_id);
                          const d = data.drivers.find((x) => x.id === t.driver_id);
                          return (
                            <Panel key={t.id} className="p-4">
                              <div className="flex justify-between items-start gap-2">
                                <div className="font-medium text-sm truncate">
                                  {t.source} → {t.destination}
                                </div>
                                <StatusPill status={t.status} />
                              </div>
                              <div className="mt-2 flex justify-between text-xs text-muted-foreground tabular">
                                <span>
                                  {(t.cargo_weight / 1000).toFixed(1)}t ·{" "}
                                  {t.actual_distance ?? t.planned_distance}km
                                </span>
                                {t.revenue != null && <span>{inr(t.revenue)}</span>}
                              </div>
                              <div className="mt-3 pt-2.5 border-t border-line flex justify-between items-center text-[11px]">
                                <div className="truncate text-muted-foreground">
                                  <div>{d?.name ?? "—"}</div>
                                  <div className="font-mono">{v?.registration_number ?? "—"}</div>
                                </div>
                                {isManager && (
                                  <div className="flex gap-1 shrink-0">
                                    <EditButton
                                      title="Edit trip"
                                      fields={tripFields}
                                      row={t}
                                      onSubmit={saveTrip}
                                    />
                                    <DeleteButton
                                      onConfirm={async () =>
                                        setData((prev) => ({
                                          ...prev,
                                          trips: prev.trips.filter((x) => x.id !== t.id),
                                          audit_logs: [
                                            appendAudit(
                                              "trips",
                                              "DELETE",
                                              `Deleted ${t.source} → ${t.destination}`,
                                            ),
                                            ...prev.audit_logs,
                                          ],
                                        }))
                                      }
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
            </div>
          )}

          {section === "fuel" && (
            <div>
              <SectionHeader
                eyebrow="Consumption (Demo)"
                title="Fuel intelligence"
                description="Deterministic rule-based anomaly detection (median volume, price band, km/L drop)."
                actions={
                  <CreateButton
                    title="Log demo refuel"
                    fields={fuelFields}
                    disabled={!isManager}
                    onSubmit={saveFuel}
                  />
                }
              />
              <DataToolbar<DemoFuelLog, FuelLogInput>
                search={search}
                onSearch={setSearch}
                searchPlaceholder="Search vehicle, note…"
                filters={[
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
                rows={filteredFuel}
                columns={fuelColumns}
                exportName="transitops_demo_fuel"
                exportSubtitle="Synthetic Demonstration Data"
              />
              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-line bg-muted/50 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      <tr>
                        <th className="text-left font-normal px-6 py-3">Date</th>
                        <th className="text-left font-normal px-4 py-3">Vehicle</th>
                        <th className="text-right font-normal px-4 py-3">Liters</th>
                        <th className="text-right font-normal px-4 py-3">Cost / ₹/L</th>
                        <th className="text-right font-normal px-4 py-3">km/L</th>
                        <th className="text-left font-normal px-4 py-3">Rule Flag</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFuel.map((f) => {
                        const v = data.vehicles.find((x) => x.id === f.vehicle_id);
                        const eff = computeFuelEfficiencyKmPerL(f.distance_km, f.liters);
                        const cpl = computeCostPerLiter(f.cost, f.liters);
                        return (
                          <tr key={f.id} className="border-b border-line last:border-0">
                            <td className="px-6 py-3 text-xs tabular">{f.date}</td>
                            <td className="px-4 py-3 font-mono text-xs">
                              {v?.registration_number ?? "—"}
                            </td>
                            <td className="px-4 py-3 text-right tabular">{f.liters}</td>
                            <td className="px-4 py-3 text-right tabular">
                              ₹{f.cost.toLocaleString()}
                              {cpl != null && (
                                <div className="text-[10px] text-muted-foreground">₹{cpl}/L</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right tabular text-xs">
                              {eff != null ? eff : "—"}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              {f.anomaly_flag ? (
                                <span className="inline-flex items-center gap-1 text-accent">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  {f.anomaly_reason}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">normal</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {section === "maintenance" && (
            <div>
              <SectionHeader
                eyebrow="Service (Demo)"
                title="Maintenance ledger"
                description="Opening an active work order moves an available vehicle to IN SHOP automatically."
                actions={
                  <CreateButton
                    title="Open demo work order"
                    fields={maintFields}
                    disabled={!isManager}
                    onSubmit={saveMaintenance}
                  />
                }
              />
              <DataToolbar<DemoMaintenanceLog, MaintenanceLogInput>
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
                ]}
                filterValues={filters}
                onFilterChange={(k, v) => setFilters((s) => ({ ...s, [k]: v }))}
                rows={filteredMaint}
                columns={maintColumns}
                exportName="transitops_demo_maintenance"
                exportSubtitle="Synthetic Demonstration Data"
              />
              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-line bg-muted/50 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      <tr>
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
                      {filteredMaint.map((m) => {
                        const v = data.vehicles.find((x) => x.id === m.vehicle_id);
                        return (
                          <tr key={m.id} className="border-b border-line last:border-0">
                            <td className="px-6 py-3 font-mono text-xs">
                              {v?.registration_number ?? "—"}
                            </td>
                            <td className="px-4 py-3">{m.description}</td>
                            <td className="px-4 py-3 text-xs tabular">{m.start_date}</td>
                            <td className="px-4 py-3 text-xs tabular">{m.end_date ?? "—"}</td>
                            <td className="px-4 py-3 text-right tabular">
                              ₹{m.cost.toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <StatusPill status={m.status} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isManager && (
                                <EditButton
                                  title="Edit work order"
                                  fields={maintFields}
                                  row={m}
                                  onSubmit={saveMaintenance}
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {section === "analytics" && (
            <div className="space-y-6">
              <SectionHeader
                eyebrow="Intelligence (Synthetic Data)"
                title="Analytics"
                description="Completed-trip revenue minus recorded fuel and maintenance costs only."
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Realized revenue"
                  value={inrL(summary.realizedRevenue)}
                  sub={`${summary.completedTripsCount} completed`}
                />
                <StatCard
                  label="Pipeline revenue"
                  value={inrL(summary.pipelineRevenue)}
                  sub="draft / dispatched (excl.)"
                />
                <StatCard
                  label="Avg efficiency"
                  value={summary.avgEfficiencyKmPerL != null ? `${summary.avgEfficiencyKmPerL} km/L` : "—"}
                  sub="from distance-tagged refuels"
                />
                <StatCard
                  label="Gross contribution"
                  value={inrL(summary.grossContribution)}
                  sub={
                    summary.contributionMarginPct != null
                      ? `${summary.contributionMarginPct}% (not net profit)`
                      : "—"
                  }
                  accent
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Panel className="p-6">
                  <h3 className="font-display text-2xl mb-4">Vehicles by region</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={Array.from(
                          data.vehicles.reduce(
                            (m, v) => m.set(v.region, (m.get(v.region) ?? 0) + 1),
                            new Map<string, number>(),
                          ),
                        ).map(([name, value]) => ({ name, value }))}
                      >
                        <CartesianGrid stroke="var(--line)" vertical={false} />
                        <XAxis dataKey="name" fontSize={11} stroke="var(--muted-foreground)" />
                        <YAxis fontSize={11} allowDecimals={false} stroke="var(--muted-foreground)" />
                        <Tooltip />
                        <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>
                <Panel className="p-6">
                  <h3 className="font-display text-2xl mb-4">Vehicle lifecycle</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={Array.from(
                            data.vehicles.reduce(
                              (m, v) => m.set(v.status, (m.get(v.status) ?? 0) + 1),
                              new Map<string, number>(),
                            ),
                          ).map(([name, value]) => ({ name, value }))}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={50}
                          outerRadius={90}
                          isAnimationActive={false}
                        >
                          {["a", "b", "c", "d"].map((_, i) => (
                            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Legend />
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>
              </div>

              {!isManager && (
                <Panel className="p-5 flex items-center gap-3 text-sm text-muted-foreground">
                  <Lock className="h-4 w-4 shrink-0" />
                  Driver-level leaderboard is hidden for {role.replace(/_/g, " ")} to mirror PII
                  isolation rules. Switch to Admin or Fleet Manager to inspect it.
                </Panel>
              )}
            </div>
          )}

          {section === "audit" && role === "admin" && (
            <div>
              <SectionHeader
                eyebrow="Session Compliance Log"
                title="Audit log (Demo)"
                description="Captures every simulated mutation performed in your browser session."
              />
              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      <tr>
                        <th className="text-left px-4 py-3">When</th>
                        <th className="text-left px-4 py-3">Role</th>
                        <th className="text-left px-4 py-3">Table</th>
                        <th className="text-left px-4 py-3">Action</th>
                        <th className="text-left px-4 py-3">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.audit_logs.map((a) => (
                        <tr key={a.id}>
                          <td className="px-4 py-3 text-xs tabular whitespace-nowrap text-muted-foreground">
                            {new Date(a.created_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-xs uppercase">{a.actor_role}</td>
                          <td className="px-4 py-3 text-xs font-mono">{a.table_name}</td>
                          <td className="px-4 py-3 text-xs">{a.action}</td>
                          <td className="px-4 py-3 text-xs">{a.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}
        </main>

        <footer className="border-t border-line px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
          <span>TransitOps · Public Demo (Synthetic Data)</span>
          <span>No Firebase Connection · Session-Isolated</span>
        </footer>
      </div>
    </div>
  );
}
