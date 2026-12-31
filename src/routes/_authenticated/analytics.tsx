import { createFileRoute } from "@tanstack/react-router";
import { Panel, SectionHeader, StatCard } from "@/components/ui-bits";
import {
  useVehicles,
  useDrivers,
  useTrips,
  useFuelLogs,
  useMaintenance,
} from "@/lib/data-hooks";
import { computeFinancialSummary } from "@/lib/logistics";
import {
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
import { useAuth } from "@/lib/auth-context";
import { Info, Lock } from "lucide-react";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({ meta: [{ title: "Analytics — TransitOps" }] }),
  component: AnalyticsRoute,
});

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

function AnalyticsRoute() {
  const { isAdmin, isFleetManager, isFinancialAnalyst, isViewer } = useAuth();
  if (!(isAdmin || isFleetManager || isFinancialAnalyst || isViewer)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground text-sm px-4 text-center">
        Access Denied. Analytics are restricted from driver accounts.
      </div>
    );
  }
  return <AnalyticsContent />;
}

function AnalyticsContent() {
  const { isManager } = useAuth();
  const V = useVehicles().data ?? [];
  const D = useDrivers().data ?? [];
  const T = useTrips().data ?? [];
  const F = useFuelLogs().data ?? [];
  const M = useMaintenance().data ?? [];

  const summary = computeFinancialSummary(V, T, F, M);

  const byRegion = Array.from(
    V.reduce((m, v) => m.set(v.region, (m.get(v.region) ?? 0) + 1), new Map<string, number>()),
  ).map(([name, value]) => ({ name, value }));

  const byStatus = Array.from(
    V.reduce((m, v) => m.set(v.status, (m.get(v.status) ?? 0) + 1), new Map<string, number>()),
  ).map(([name, value]) => ({ name, value }));

  const topDrivers = [...D].sort((a, b) => b.safety_score - a.safety_score).slice(0, 5);

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1600px]">
      <SectionHeader
        eyebrow="Intelligence"
        title="Analytics"
        description="Completed-trip revenue, recorded direct costs (fuel & maintenance), and fleet breakdown."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard
          label="Realized revenue"
          value={`₹${(summary.realizedRevenue / 100000).toFixed(2)}L`}
          sub={`${summary.completedTripsCount} completed trips`}
        />
        <StatCard
          label="Fuel cost"
          value={`₹${(summary.fuelCost / 1000).toFixed(1)}k`}
          sub={`${summary.totalFuelLiters.toFixed(0)} L total`}
        />
        <StatCard
          label="Maintenance cost"
          value={`₹${(summary.maintenanceCost / 1000).toFixed(1)}k`}
          sub={`${M.length} work orders`}
        />
        <StatCard
          label="Gross contribution"
          value={`₹${(summary.grossContribution / 1000).toFixed(1)}k`}
          sub={
            summary.contributionMarginPct != null
              ? `${summary.contributionMarginPct}% (excl. overhead)`
              : "no completed revenue"
          }
          accent
        />
      </div>

      <Panel className="p-4 mb-8 flex items-start gap-3 bg-muted/40">
        <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
        <div className="text-xs text-muted-foreground leading-relaxed space-y-1">
          <p>
            <strong className="text-foreground">Cost-basis disclosure:</strong> Gross contribution
            is <em>not</em> net profit. It subtracts only{" "}
            {summary.includedExpenses.join(" and ").toLowerCase()} from realized completed-trip
            revenue (pipeline revenue of{" "}
            <strong className="text-foreground">
              ₹{(summary.pipelineRevenue / 100000).toFixed(2)}L
            </strong>{" "}
            from draft/dispatched trips is excluded).
          </p>
          <p>
            <strong className="text-foreground">Excluded expenses:</strong>{" "}
            {summary.excludedExpenses.join(" · ")}.
          </p>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2 mb-8">
        <Panel className="p-6">
          <div className="mb-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Fleet
            </div>
            <h3 className="font-display text-2xl">Vehicles by region</h3>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byRegion}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="name" fontSize={11} stroke="var(--muted-foreground)" />
                <YAxis fontSize={11} stroke="var(--muted-foreground)" allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-6">
          <div className="mb-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Status
            </div>
            <h3 className="font-display text-2xl">Vehicle lifecycle</h3>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={byStatus}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={90}
                  isAnimationActive={false}
                >
                  {byStatus.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {isManager ? (
        <Panel className="overflow-hidden">
          <div className="p-6 pb-4">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Top performers
            </div>
            <h3 className="font-display text-2xl">Safety leaderboard</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-y border-line bg-muted/50">
                <tr className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  <th className="text-left font-normal px-6 py-3">Driver</th>
                  <th className="text-left font-normal px-4 py-3">License</th>
                  <th className="text-right font-normal px-4 py-3">Safety</th>
                </tr>
              </thead>
              <tbody>
                {topDrivers.map((d) => (
                  <tr key={d.id} className="border-b border-line last:border-0 hover:bg-muted/30">
                    <td className="px-6 py-3 font-medium">{d.name}</td>
                    <td className="px-4 py-3 font-mono text-xs">{d.license_category}</td>
                    <td className="px-4 py-3 text-right tabular font-medium">{d.safety_score}</td>
                  </tr>
                ))}
                {topDrivers.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-6 py-8 text-center text-muted-foreground">
                      No driver records available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel className="p-6 flex items-center gap-3 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Driver-level safety leaderboard is restricted to Administrators and Fleet Managers to
            protect driver personal information.
          </span>
        </Panel>
      )}
    </div>
  );
}
