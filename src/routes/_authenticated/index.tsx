import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ref, get } from "firebase/database";
import { rtdb } from "@/integrations/firebase/client";
import { Panel, StatCard, StatusPill } from "@/components/ui-bits";
import {
  useVehicles,
  useDrivers,
  useTrips,
  useFuelLogs,
  useMaintenance,
  useOwnDriverRecord,
} from "@/lib/data-hooks";
import { useAuth } from "@/lib/auth-context";
import {
  buildDailySeries,
  computeFinancialSummary,
  isLicenseExpired,
  isLicenseExpiringSoon,
} from "@/lib/logistics";
import {
  AlertTriangle,
  Truck,
  Activity,
  Users,
  Fuel,
  Wrench,
  Shield,
  ClipboardList,
  Info,
} from "lucide-react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
  Bar,
  BarChart,
  Cell,
} from "recharts";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({ meta: [{ title: "Overview — TransitOps" }] }),
  component: Overview,
});

const inr = (n: number) => "₹" + (n / 1000).toFixed(1) + "k";
const inrL = (n: number) => "₹" + (n / 100000).toFixed(2) + "L";

function RevCostChart({
  days,
}: {
  days: { day: string; revenue: number; operatingCost: number }[];
}) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={days} margin={{ left: -10, right: 8, top: 8, bottom: 0 }}>
          <defs>
            <linearGradient id="rev" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="cost" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--ink)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--ink)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="day"
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={inr}
            width={52}
          />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              fontSize: 12,
            }}
            formatter={(v: number, name: string) => [
              inr(v),
              name === "revenue" ? "Completed Revenue" : "Fuel + Maint. Cost",
            ]}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="var(--accent)"
            strokeWidth={2}
            fill="url(#rev)"
          />
          <Area
            type="monotone"
            dataKey="operatingCost"
            stroke="var(--ink)"
            strokeWidth={1.5}
            fill="url(#cost)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function AdminOverview() {
  const { user } = useAuth();
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const trips = useTrips();
  const fuel = useFuelLogs();
  const maintenance = useMaintenance();

  const pendingUsersQuery = useQuery({
    queryKey: [user?.uid ?? "anon", "pending_user_count"],
    enabled: Boolean(user),
    queryFn: async () => {
      const snap = await get(ref(rtdb, "user_profiles"));
      const val = snap.val() as Record<string, { status?: string; roles?: unknown }> | null;
      if (!val) return { otherPending: 0, ownProfileNeedsSync: false };
      let otherPending = 0;
      let ownProfileNeedsSync = false;
      for (const [uid, u] of Object.entries(val)) {
        const rolesArr = Array.isArray(u.roles) ? u.roles : [];
        if (uid === user?.uid) {
          if (u.status !== "approved" || !rolesArr.includes("admin")) {
            ownProfileNeedsSync = true;
          }
          continue;
        }
        if (u.status === "pending" && !rolesArr.includes("admin")) {
          otherPending++;
        }
      }
      return { otherPending, ownProfileNeedsSync };
    },
  });

  const V = vehicles.data ?? [];
  const D = drivers.data ?? [];
  const T = trips.data ?? [];
  const F = fuel.data ?? [];
  const M = maintenance.data ?? [];

  const summary = computeFinancialSummary(V, T, F, M);
  const days = buildDailySeries(T, F, M, 7);
  const pendingUsers = pendingUsersQuery.data?.otherPending ?? 0;
  const ownProfileNeedsSync = pendingUsersQuery.data?.ownProfileNeedsSync ?? false;
  const anomalies = F.filter((f) => f.anomaly_flag).slice(0, 3);
  const active = T.filter((t) => t.status === "DISPATCHED");

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px] space-y-8">
      <div className="relative overflow-hidden border border-line rounded-xl bg-paper p-6 sm:p-8 grid-lines">
        <div className="relative">
          <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground mb-2">
            Admin ·{" "}
            {new Date().toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
          <h1 className="font-display text-3xl sm:text-5xl leading-[0.98] mb-3">
            System command
            <br />
            <span className="text-accent">centre.</span>
          </h1>
          <p className="text-sm text-ink-soft max-w-xl">
            Governance view across fleet, users, dispatch lifecycle, fuel anomaly rules, and
            recorded operating costs.
          </p>
          <div className="flex flex-wrap gap-3 mt-5">
            <Link
              to="/users"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-ink text-background text-sm font-medium hover:bg-ink/90"
            >
              <Users className="h-4 w-4" /> Manage Users
            </Link>
            <Link
              to="/audit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-line text-sm font-medium hover:bg-muted"
            >
              <ClipboardList className="h-4 w-4" /> Audit Log
            </Link>
          </div>
        </div>
      </div>

      {ownProfileNeedsSync && (
        <Panel className="p-4 flex flex-wrap items-center justify-between gap-3 border-warning/40 bg-warning/10">
          <div className="flex items-start gap-2.5 text-xs">
            <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
            <span>
              Your own admin profile record in RTDB is still marked <strong>pending</strong> (or
              missing the <code>admin</code> display role) even though your custom claim is verified.
              Unrelated accounts are not affected.
            </span>
          </div>
          <Link
            to="/users"
            className="text-xs font-medium underline underline-offset-2 text-accent shrink-0"
          >
            Sync my profile in Users →
          </Link>
        </Panel>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pending approvals"
          value={pendingUsersQuery.isLoading ? "…" : pendingUsers}
          sub="other accounts awaiting review"
          accent={pendingUsers > 0}
        />
        <StatCard
          label="Active vehicles"
          value={V.filter((v) => v.status !== "RETIRED").length}
          sub={`of ${V.length} total`}
        />
        <StatCard
          label="Drivers on trip"
          value={D.filter((d) => d.status === "ON_TRIP").length}
          sub={`${D.filter((d) => d.status === "AVAILABLE").length} available`}
        />
        <StatCard label="Active dispatches" value={active.length} sub="currently dispatched" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel className="p-6">
          <div className="mb-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Last 7 days
            </div>
            <h3 className="font-display text-2xl">Completed revenue vs fuel &amp; maintenance</h3>
          </div>
          <RevCostChart days={days} />
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            <span>
              Realized revenue (completed trips):{" "}
              <span className="text-ink font-medium">{inrL(summary.realizedRevenue)}</span>
            </span>
            <span>
              Pipeline (draft/dispatched):{" "}
              <span className="text-ink font-medium">{inrL(summary.pipelineRevenue)}</span>
            </span>
          </div>
        </Panel>
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                Rule-Based Flags
              </div>
              <h3 className="font-display text-2xl">Fuel anomalies</h3>
            </div>
            <div className="h-8 w-8 rounded-full bg-accent-soft text-accent grid place-items-center">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="space-y-3">
            {anomalies.map((a) => {
              const v = V.find((x) => x.id === a.vehicle_id);
              return (
                <div key={a.id} className="p-3 border border-line rounded-md">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-mono truncate">
                      {v?.registration_number ?? a.vehicle_id ?? "—"}
                    </span>
                    <span className="text-muted-foreground shrink-0">
                      {a.liters}L · ₹{a.cost.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-ink-soft">{a.anomaly_reason}</div>
                </div>
              );
            })}
            {anomalies.length === 0 && (
              <div className="text-sm text-muted-foreground">No flagged fuel anomalies.</div>
            )}
          </div>
          <Link to="/fuel" className="block mt-4 text-xs uppercase tracking-widest text-accent">
            View all fuel logs →
          </Link>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {[
          {
            to: "/fleet",
            icon: Truck,
            title: "Fleet register",
            desc: `${V.filter((v) => v.status === "AVAILABLE").length} available · ${V.filter((v) => v.status === "IN_SHOP").length} in shop`,
          },
          {
            to: "/drivers",
            icon: Users,
            title: "Driver roster",
            desc: `${D.filter((d) => d.status === "ON_TRIP").length} on trip · ${D.filter((d) => d.status === "AVAILABLE").length} available`,
          },
          {
            to: "/analytics",
            icon: Activity,
            title: "Analytics",
            desc: "Contribution margin, utilization & breakdowns",
          },
        ].map(({ to, icon: Icon, title, desc }) => (
          <Panel key={to} className="p-6">
            <Icon className="h-5 w-5 text-accent mb-3" />
            <h4 className="font-display text-xl mb-1">{title}</h4>
            <p className="text-sm text-muted-foreground mb-4">{desc}</p>
            <Link to={to} className="text-xs uppercase tracking-widest text-accent">
              Open →
            </Link>
          </Panel>
        ))}
      </div>
    </div>
  );
}

function ManagerOverview() {
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const trips = useTrips();
  const fuel = useFuelLogs();
  const maintenance = useMaintenance();

  const V = vehicles.data ?? [];
  const D = drivers.data ?? [];
  const T = trips.data ?? [];
  const F = fuel.data ?? [];
  const M = maintenance.data ?? [];

  const active = T.filter((t) => t.status === "DISPATCHED");
  const anomalies = F.filter((f) => f.anomaly_flag).slice(0, 4);
  const openMaint = M.filter((m) => m.status === "ACTIVE");
  const expiredLicenses = D.filter((d) => isLicenseExpired(d.license_expiry_date));
  const expiringLicenses = D.filter((d) => isLicenseExpiringSoon(d.license_expiry_date, 90));

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px] space-y-8">
      <div className="relative overflow-hidden border border-line rounded-xl bg-paper p-6 sm:p-8 grid-lines">
        <div className="relative grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-end">
          <div>
            <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground mb-2">
              Fleet Ops ·{" "}
              {new Date().toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </div>
            <h1 className="font-display text-3xl sm:text-5xl leading-[0.98] mb-3">
              Every asset accounted for,
              <br />
              <span className="text-accent">every kilometre earned.</span>
            </h1>
            <p className="text-sm text-ink-soft">
              {active.length} active dispatches · {anomalies.length} fuel anomalies ·{" "}
              {openMaint.length} open maintenance jobs.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-px bg-line border border-line rounded-md overflow-hidden">
            {[
              {
                k: "Vehicles",
                v: V.length,
                s: `${V.filter((v) => v.status === "AVAILABLE").length} avail.`,
              },
              {
                k: "Drivers",
                v: D.length,
                s: `${D.filter((d) => d.status === "AVAILABLE").length} avail.`,
              },
              { k: "Dispatched", v: active.length, s: "active" },
            ].map((x) => (
              <div key={x.k} className="bg-paper p-3 sm:p-4">
                <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  {x.k}
                </div>
                <div className="font-display text-2xl mt-1 tabular">{x.v}</div>
                <div className="text-[11px] text-muted-foreground mt-1">{x.s}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Available vehicles"
          value={V.filter((v) => v.status === "AVAILABLE").length}
          sub={`of ${V.length} fleet`}
        />
        <StatCard
          label="Drivers available"
          value={D.filter((d) => d.status === "AVAILABLE").length}
          sub={`${D.filter((d) => d.status === "ON_TRIP").length} on trip`}
        />
        <StatCard
          label="Open maintenance"
          value={openMaint.length}
          sub="active jobs"
          accent={openMaint.length > 0}
        />
        <StatCard
          label="Expired licenses"
          value={expiredLicenses.length}
          sub="dispatch blocked"
          accent={expiredLicenses.length > 0}
        />
      </div>

      <Panel className="overflow-hidden">
        <div className="p-6 pb-4">
          <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            Dispatched
          </div>
          <h3 className="font-display text-2xl">Active dispatches</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-line bg-muted/50">
              <tr className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                <th className="text-left font-normal px-6 py-3">Route</th>
                <th className="text-left font-normal px-4 py-3">Vehicle</th>
                <th className="text-right font-normal px-4 py-3">Cargo</th>
                <th className="text-right font-normal px-4 py-3">Distance</th>
                <th className="text-left font-normal px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {active.map((t) => {
                const v = V.find((x) => x.id === t.vehicle_id);
                return (
                  <tr key={t.id} className="border-b border-line last:border-0 hover:bg-muted/30">
                    <td className="px-6 py-4">
                      <div className="font-medium">
                        {t.source} → {t.destination}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {t.source_region ?? "—"} · {t.destination_region ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-4 font-mono text-xs">
                      {v?.registration_number ?? t.vehicle_id ?? "—"}
                    </td>
                    <td className="px-4 py-4 text-right tabular">
                      {((t.cargo_weight ?? 0) / 1000).toFixed(1)}t
                    </td>
                    <td className="px-4 py-4 text-right tabular">
                      {t.actual_distance ?? t.planned_distance} km
                    </td>
                    <td className="px-4 py-4">
                      <StatusPill status={t.status} />
                    </td>
                  </tr>
                );
              })}
              {active.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-muted-foreground">
                    No active dispatches recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl">Fuel anomaly queue</h3>
            <AlertTriangle className="h-4 w-4 text-accent" />
          </div>
          <div className="space-y-3">
            {anomalies.map((a) => {
              const v = V.find((x) => x.id === a.vehicle_id);
              return (
                <div key={a.id} className="p-3 border border-line rounded-md text-sm">
                  <div className="flex justify-between text-xs mb-1 gap-2">
                    <span className="font-mono truncate">
                      {v?.registration_number ?? a.vehicle_id ?? "—"}
                    </span>
                    <span className="text-muted-foreground shrink-0">
                      {a.liters}L · ₹{a.cost.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-xs text-ink-soft">{a.anomaly_reason}</div>
                </div>
              );
            })}
            {anomalies.length === 0 && (
              <p className="text-sm text-muted-foreground">All refuels within rule thresholds.</p>
            )}
          </div>
        </Panel>
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl">Compliance alerts</h3>
            <Shield className="h-4 w-4 text-accent" />
          </div>
          <div className="space-y-3">
            <div className="p-3 border border-line rounded-md flex justify-between items-center">
              <span className="text-sm">Expired driver licenses</span>
              <span
                className={`font-display text-xl ${expiredLicenses.length > 0 ? "text-destructive" : "text-ink"}`}
              >
                {expiredLicenses.length}
              </span>
            </div>
            <div className="p-3 border border-line rounded-md flex justify-between items-center">
              <span className="text-sm">Licenses expiring in 90 days</span>
              <span
                className={`font-display text-xl ${expiringLicenses.length > 0 ? "text-accent" : "text-ink"}`}
              >
                {expiringLicenses.length}
              </span>
            </div>
            <div className="p-3 border border-line rounded-md flex justify-between items-center">
              <span className="text-sm">Vehicles in shop</span>
              <span className="font-display text-xl">
                {V.filter((v) => v.status === "IN_SHOP").length}
              </span>
            </div>
          </div>
          <Link to="/drivers" className="block mt-4 text-xs uppercase tracking-widest text-accent">
            Review roster →
          </Link>
        </Panel>
      </div>
    </div>
  );
}

function FinancialOverview() {
  const vehicles = useVehicles();
  const trips = useTrips();
  const fuel = useFuelLogs();
  const maintenance = useMaintenance();

  const V = vehicles.data ?? [];
  const T = trips.data ?? [];
  const F = fuel.data ?? [];
  const M = maintenance.data ?? [];

  const summary = computeFinancialSummary(V, T, F, M);
  const days = buildDailySeries(T, F, M, 7);
  const anomaliesCost = F.filter((f) => f.anomaly_flag).reduce((s, f) => s + f.cost, 0);
  const heavyMaint = M.filter((m) => (m.cost ?? 0) > 10000).slice(0, 4);

  const typeBreakdown = ["Heavy Truck", "Medium Truck", "Light Truck"].map((type) => ({
    type,
    cost: V.filter((v) => v.type === type).reduce((s, v) => s + (v.acquisition_cost ?? 0), 0),
  }));

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px] space-y-8">
      <div className="relative overflow-hidden border border-line rounded-xl bg-paper p-6 sm:p-8 grid-lines">
        <div className="relative">
          <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground mb-2">
            Financial ·{" "}
            {new Date().toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
          <h1 className="font-display text-3xl sm:text-5xl leading-[0.98] mb-3">
            Financial performance
            <br />
            <span className="text-accent">at a glance.</span>
          </h1>
          <p className="text-sm text-ink-soft max-w-2xl">
            Gross operating contribution margin of{" "}
            <strong>
              {summary.contributionMarginPct != null ? `${summary.contributionMarginPct}%` : "N/A"}
            </strong>{" "}
            (fuel &amp; maintenance only) · {inrL(anomaliesCost)} in flagged fuel spend ·{" "}
            {M.length} maintenance events recorded.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Fleet capital basis"
          value={inrL(summary.fleetAssetBasis)}
          sub="acquisition cost"
        />
        <StatCard
          label="Realized revenue"
          value={inrL(summary.realizedRevenue)}
          sub={`${summary.completedTripsCount} completed trips`}
        />
        <StatCard
          label="Direct fuel + maint."
          value={inrL(summary.directOperatingCosts)}
          sub={`Fuel ${inrL(summary.fuelCost)} · Maint ${inrL(summary.maintenanceCost)}`}
          accent
        />
        <StatCard
          label="Gross contribution"
          value={inrL(summary.grossContribution)}
          sub={
            summary.contributionMarginPct != null
              ? `${summary.contributionMarginPct}% (excl. overhead)`
              : "no completed revenue"
          }
        />
      </div>

      <Panel className="p-4 flex items-start gap-3 bg-muted/40">
        <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground leading-relaxed">
          <strong className="text-foreground">Accounting scope disclosure:</strong> Gross
          contribution equals <em>completed trip revenue</em> minus{" "}
          {summary.includedExpenses.join(" and ").toLowerCase()}. It is{" "}
          <strong>not true net profit</strong> because it excludes:{" "}
          {summary.excludedExpenses.join(", ").toLowerCase()}.
        </p>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel className="p-6">
          <div className="mb-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Last 7 days
            </div>
            <h3 className="font-display text-2xl">Completed revenue vs fuel &amp; maintenance</h3>
          </div>
          <RevCostChart days={days} />
        </Panel>
        <Panel className="p-6">
          <div className="mb-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Asset cost
            </div>
            <h3 className="font-display text-2xl">By vehicle class</h3>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeBreakdown} margin={{ left: -10 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="type" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={inr}
                  width={52}
                />
                <Tooltip
                  formatter={(v: number) => inrL(v)}
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="cost" radius={[4, 4, 0, 0]}>
                  {typeBreakdown.map((_, i) => (
                    <Cell
                      key={i}
                      fill={
                        i === 0
                          ? "var(--accent)"
                          : i === 1
                            ? "var(--ink)"
                            : "var(--muted-foreground)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl">Heavy maintenance spends</h3>
            <Wrench className="h-4 w-4 text-accent" />
          </div>
          <div className="space-y-3">
            {heavyMaint.map((m) => {
              const v = V.find((x) => x.id === m.vehicle_id);
              return (
                <div
                  key={m.id}
                  className="p-3 border border-line rounded-md flex justify-between items-center text-sm gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-medium font-mono text-xs truncate">
                      {v?.registration_number ?? m.vehicle_id ?? "—"}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{m.description}</div>
                  </div>
                  <div className="font-display text-lg text-accent shrink-0">
                    ₹{(m.cost ?? 0).toLocaleString()}
                  </div>
                </div>
              );
            })}
            {heavyMaint.length === 0 && (
              <p className="text-sm text-muted-foreground">No high-cost maintenance events.</p>
            )}
          </div>
          <Link
            to="/maintenance"
            className="block mt-4 text-xs uppercase tracking-widest text-accent"
          >
            View all maintenance →
          </Link>
        </Panel>
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl">Flagged fuel spends</h3>
            <Fuel className="h-4 w-4 text-accent" />
          </div>
          <div className="space-y-3">
            {F.filter((f) => f.anomaly_flag)
              .slice(0, 4)
              .map((f) => {
                const v = V.find((x) => x.id === f.vehicle_id);
                return (
                  <div
                    key={f.id}
                    className="p-3 border border-line rounded-md flex justify-between items-center text-sm gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs truncate">
                        {v?.registration_number ?? f.vehicle_id ?? "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {f.date} · {f.liters}L
                      </div>
                    </div>
                    <div className="font-display text-lg text-accent shrink-0">
                      ₹{f.cost.toLocaleString()}
                    </div>
                  </div>
                );
              })}
            {F.filter((f) => f.anomaly_flag).length === 0 && (
              <p className="text-sm text-muted-foreground">No flagged fuel anomalies.</p>
            )}
          </div>
          <Link to="/fuel" className="block mt-4 text-xs uppercase tracking-widest text-accent">
            View all fuel logs →
          </Link>
        </Panel>
      </div>
    </div>
  );
}

function DriverOverview() {
  const { displayName, user, driverId } = useAuth();
  const trips = useTrips();
  const fuel = useFuelLogs();
  const ownDriver = useOwnDriverRecord();

  const T = trips.data ?? [];
  const F = fuel.data ?? [];
  const activeTrips = T.filter((t) => t.status === "DISPATCHED" || t.status === "DRAFT");
  const myFuel = F.slice(0, 5);
  const name = ownDriver.data?.name ?? displayName ?? user?.email?.split("@")[0] ?? "Driver";

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px] space-y-8">
      <div className="relative overflow-hidden border border-line rounded-xl bg-paper p-6 sm:p-8 grid-lines">
        <div className="relative">
          <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground mb-2">
            Driver Portal ·{" "}
            {new Date().toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
          <h1 className="font-display text-3xl sm:text-5xl leading-[0.98] mb-3">
            Good shift, <span className="text-accent">{name}.</span>
          </h1>
          <p className="text-sm text-ink-soft">
            {driverId
              ? `${activeTrips.filter((t) => t.status === "DISPATCHED").length} active assigned trip(s). Data is scoped strictly to your driver profile.`
              : "Your account is approved, but not yet linked to a driver record. Ask an administrator to link your driver ID."}
          </p>
          <div className="flex flex-wrap gap-3 mt-5">
            <Link
              to="/trips"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-ink text-background text-sm font-medium hover:bg-ink/90"
            >
              <ClipboardList className="h-4 w-4" /> My Trips
            </Link>
            <Link
              to="/fuel"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-line text-sm font-medium hover:bg-muted"
            >
              <Fuel className="h-4 w-4" /> My Fuel Logs
            </Link>
          </div>
        </div>
      </div>

      {!driverId && (
        <Panel className="p-6 border-warning/40 bg-warning/10">
          <p className="text-sm">
            No driver record is linked to your account yet. Administrators can assign your mapping
            in <strong>Users</strong> to unlock your scoped trips and fuel logs.
          </p>
        </Panel>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Trips in progress"
          value={activeTrips.filter((t) => t.status === "DISPATCHED").length}
          sub="assigned to you"
        />
        <StatCard
          label="Planned trips"
          value={activeTrips.filter((t) => t.status === "DRAFT").length}
          sub="awaiting dispatch"
        />
        <StatCard
          label="Completed trips"
          value={T.filter((t) => t.status === "COMPLETED").length}
          sub="assigned history"
        />
      </div>

      <Panel className="overflow-hidden">
        <div className="p-6 pb-4">
          <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            Scoped
          </div>
          <h3 className="font-display text-2xl">Your assigned dispatches</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-line bg-muted/50">
              <tr className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                <th className="text-left font-normal px-6 py-3">Route</th>
                <th className="text-right font-normal px-4 py-3">Cargo</th>
                <th className="text-right font-normal px-4 py-3">Distance</th>
                <th className="text-left font-normal px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {activeTrips.map((t) => (
                <tr key={t.id} className="border-b border-line last:border-0 hover:bg-muted/30">
                  <td className="px-6 py-4">
                    <div className="font-medium">
                      {t.source} → {t.destination}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {t.source_region ?? "—"} · {t.destination_region ?? "—"}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-right tabular">
                    {((t.cargo_weight ?? 0) / 1000).toFixed(1)}t
                  </td>
                  <td className="px-4 py-4 text-right tabular">{t.planned_distance} km</td>
                  <td className="px-4 py-4">
                    <StatusPill status={t.status} />
                  </td>
                </tr>
              ))}
              {activeTrips.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-10 text-center text-sm text-muted-foreground">
                    {driverId ? "No trips currently assigned." : "Link a driver profile to view trips."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl">Your compliance record</h3>
            <Shield className="h-4 w-4 text-accent" />
          </div>
          {ownDriver.data ? (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-line">
                <span className="text-muted-foreground">License class</span>
                <span className="font-mono">{ownDriver.data.license_category}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-line">
                <span className="text-muted-foreground">Expiry date</span>
                <span
                  className={`tabular ${
                    isLicenseExpired(ownDriver.data.license_expiry_date) ? "text-destructive" : ""
                  }`}
                >
                  {ownDriver.data.license_expiry_date}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-muted-foreground">Safety score</span>
                <span className="tabular font-medium">{ownDriver.data.safety_score}/100</span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No linked driver record available.</p>
          )}
        </Panel>
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl">Your recent refuels</h3>
            <Fuel className="h-4 w-4 text-accent" />
          </div>
          <div className="space-y-3">
            {myFuel.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between py-2 border-b border-line last:border-0 text-sm"
              >
                <div>
                  <div className="font-mono text-xs">{f.date}</div>
                  <div className="text-xs text-muted-foreground">{f.liters}L recorded</div>
                </div>
                <div className="text-right tabular">₹{f.cost.toLocaleString()}</div>
              </div>
            ))}
            {myFuel.length === 0 && (
              <p className="text-sm text-muted-foreground">No fuel logs associated with your account.</p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ViewerOverview() {
  const vehicles = useVehicles();
  const trips = useTrips();
  const fuel = useFuelLogs();
  const maintenance = useMaintenance();
  const summary = computeFinancialSummary(
    vehicles.data ?? [],
    trips.data ?? [],
    fuel.data ?? [],
    maintenance.data ?? [],
  );

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px] space-y-6">
      <div className="border border-line rounded-xl bg-paper p-6 sm:p-8 grid-lines">
        <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground mb-2">
          Read-Only Viewer
        </div>
        <h1 className="font-display text-3xl sm:text-4xl mb-2">Operational snapshot</h1>
        <p className="text-sm text-muted-foreground max-w-xl">
          Read-only visibility across fleet status, dispatches, fuel, and maintenance. Driver PII,
          user management, and audit logs are restricted.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Fleet size" value={(vehicles.data ?? []).length} sub="registered assets" />
        <StatCard label="Active trips" value={summary.activeTripsCount} sub="dispatched" />
        <StatCard label="Completed trips" value={summary.completedTripsCount} sub="total" />
        <StatCard
          label="Realized revenue"
          value={inrL(summary.realizedRevenue)}
          sub="completed trips only"
        />
      </div>
    </div>
  );
}

function Overview() {
  const { isAdmin, isFleetManager, isFinancialAnalyst, isDriver, isViewer } = useAuth();

  if (isAdmin) return <AdminOverview />;
  if (isFleetManager) return <ManagerOverview />;
  if (isFinancialAnalyst) return <FinancialOverview />;
  if (isDriver) return <DriverOverview />;
  if (isViewer) return <ViewerOverview />;

  return (
    <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground text-sm px-4 text-center">
      Your account does not have an assigned role. Contact an administrator.
    </div>
  );
}
