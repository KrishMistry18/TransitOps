import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ref, onValue } from "firebase/database";
import { rtdb } from "@/integrations/firebase/client";
import { useAuth, type AppRole, type AccountStatus } from "@/lib/auth-context";
import { adminUpdateUserProfile, useDrivers } from "@/lib/data-hooks";
import { SectionHeader, Panel } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CheckCircle, XCircle, Clock, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: [{ title: "User Management — TransitOps" }] }),
  component: UsersRoute,
});

type AppUser = {
  uid: string;
  email: string | null;
  display_name: string | null;
  roles: AppRole[];
  requested_role: AppRole | null;
  status: AccountStatus | null;
  driver_id: string | null;
  created_at: string | null;
};

const ROLE_LABELS: Record<string, string> = {
  driver: "Driver",
  fleet_manager: "Fleet Manager",
  financial_analyst: "Financial Analyst",
  admin: "Admin",
  viewer: "Viewer",
};

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-muted text-muted-foreground",
  approved: "bg-success/10 text-success",
  rejected: "bg-destructive/10 text-destructive",
};

function UsersRoute() {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground text-sm px-4 text-center">
        Access Denied. User management requires a verified Administrator custom claim.
      </div>
    );
  }
  return <UserManagement />;
}

function UserManagement() {
  const { user: currentUser } = useAuth();
  const drivers = useDrivers().data ?? [];
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const profilesRef = ref(rtdb, "user_profiles");
    const unsub = onValue(
      profilesRef,
      (snap) => {
        const val = snap.val() as Record<string, Omit<AppUser, "uid">> | null;
        setLoadError(null);
        if (!val) {
          setUsers([]);
          setLoading(false);
          return;
        }
        const list: AppUser[] = Object.entries(val).map(([uid, d]) => ({
          uid,
          email: d.email ?? null,
          display_name: d.display_name ?? null,
          roles: Array.isArray(d.roles) ? d.roles : [],
          requested_role: d.requested_role ?? null,
          status: d.status ?? null,
          driver_id: d.driver_id ?? null,
          created_at: d.created_at ?? null,
        }));
        list.sort((a, b) => {
          const order: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };
          return (order[a.status ?? "pending"] ?? 0) - (order[b.status ?? "pending"] ?? 0);
        });
        setUsers(list);
        setLoading(false);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      },
    );
    return () => unsub();
  }, []);

  async function setStatus(target: AppUser, status: AccountStatus) {
    setBusy(target.uid + status);
    try {
      await adminUpdateUserProfile({
        uid: target.uid,
        action: status === "approved" ? "APPROVE" : "REJECT",
        patch: { status },
      });
      toast.success(`User ${status === "approved" ? "approved" : "rejected"}.`);
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function changeRole(target: AppUser, role: AppRole) {
    setBusy(target.uid + "role");
    try {
      await adminUpdateUserProfile({
        uid: target.uid,
        action: "ROLE_CHANGE",
        patch: { roles: [role] },
      });
      toast.success("Role updated.");
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function linkDriver(target: AppUser, nextDriverId: string | null) {
    setBusy(target.uid + "driver");
    try {
      await adminUpdateUserProfile({
        uid: target.uid,
        action: "LINK_DRIVER",
        patch: { driver_id: nextDriverId },
        driverLink: { previousDriverId: target.driver_id, nextDriverId },
      });
      toast.success(nextDriverId ? "Driver record linked." : "Driver link removed.");
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function syncOwnAdminProfile(target: AppUser) {
    if (target.uid !== currentUser?.uid) return;
    setBusy(target.uid + "sync");
    try {
      await adminUpdateUserProfile({
        uid: target.uid,
        action: "APPROVE",
        patch: { status: "approved", roles: ["admin"] },
      });
      toast.success("Your own admin profile record is now marked approved.");
    } catch (e: any) {
      toast.error(e.message ?? "Failed to sync own profile");
    } finally {
      setBusy(null);
    }
  }

  const pending = users.filter((u) => u.status === "pending");
  const others = users.filter((u) => u.status !== "pending");

  return (
    <div className="px-4 sm:px-6 py-8 max-w-[1200px]">
      <SectionHeader
        eyebrow="Admin"
        title="User management"
        description="Approve accounts, assign operational roles, and link driver profiles for scoped RTDB access."
      />

      {loadError && (
        <Panel className="p-4 mb-6 text-sm text-destructive border-destructive/30 bg-destructive/5">
          Failed to load user profiles: {loadError}
        </Panel>
      )}

      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium uppercase tracking-widest text-muted-foreground">
            Pending Approval
          </span>
          {pending.length > 0 && (
            <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-accent text-background font-medium">
              {pending.length}
            </span>
          )}
        </div>

        {loading ? (
          <Panel className="p-8 text-center text-sm text-muted-foreground">Loading…</Panel>
        ) : pending.length === 0 ? (
          <Panel className="p-8 text-center text-sm text-muted-foreground">
            No pending accounts. All caught up.
          </Panel>
        ) : (
          <div className="space-y-3">
            {pending.map((u) => (
              <UserRow
                key={u.uid}
                user={u}
                drivers={drivers}
                isSelf={u.uid === currentUser?.uid}
                busy={busy}
                onApprove={() => setStatus(u, "approved")}
                onReject={() => setStatus(u, "rejected")}
                onRoleChange={(role) => changeRole(u, role)}
                onDriverLink={(id) => linkDriver(u, id)}
                onSyncSelf={() => syncOwnAdminProfile(u)}
              />
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium uppercase tracking-widest text-muted-foreground">
            All Accounts
          </span>
        </div>
        {!loading && others.length === 0 ? (
          <Panel className="p-8 text-center text-sm text-muted-foreground">No other accounts yet.</Panel>
        ) : (
          <div className="space-y-3">
            {others.map((u) => (
              <UserRow
                key={u.uid}
                user={u}
                drivers={drivers}
                isSelf={u.uid === currentUser?.uid}
                busy={busy}
                onApprove={() => setStatus(u, "approved")}
                onReject={() => setStatus(u, "rejected")}
                onRoleChange={(role) => changeRole(u, role)}
                onDriverLink={(id) => linkDriver(u, id)}
                onSyncSelf={() => syncOwnAdminProfile(u)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function UserRow({
  user,
  drivers,
  isSelf,
  busy,
  onApprove,
  onReject,
  onRoleChange,
  onDriverLink,
  onSyncSelf,
}: {
  user: AppUser;
  drivers: { id: string; name: string; license_number: string }[];
  isSelf: boolean;
  busy: string | null;
  onApprove: () => void;
  onReject: () => void;
  onRoleChange: (role: AppRole) => void;
  onDriverLink: (driverId: string | null) => void;
  onSyncSelf: () => void;
}) {
  const isApproved = user.status === "approved";
  const isAdminAccount = user.roles.includes("admin") || isSelf;
  const selfNeedsSync = isSelf && (user.status !== "approved" || !user.roles.includes("admin"));
  const roleLabel = ROLE_LABELS[user.roles[0]] ?? user.roles[0] ?? "viewer";
  const statusStyle = STATUS_STYLES[user.status ?? "pending"] ?? "bg-muted text-muted-foreground";

  return (
    <Panel className="p-4">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="h-9 w-9 rounded-full bg-accent-soft text-accent grid place-items-center text-sm font-medium shrink-0">
          {(user.display_name ?? user.email ?? "U")[0].toUpperCase()}
        </div>
        <div className="flex-1 min-w-[180px]">
          <div className="font-medium text-sm truncate">{user.display_name ?? "Unnamed"}</div>
          <div className="text-xs text-muted-foreground font-mono truncate">{user.email}</div>
          {user.requested_role && user.status === "pending" && (
            <div className="text-[10px] text-accent mt-0.5">
              Requested: {ROLE_LABELS[user.requested_role] ?? user.requested_role}
            </div>
          )}
        </div>

        <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded bg-muted text-muted-foreground shrink-0">
          {roleLabel}
        </span>
        <span className={`text-[10px] uppercase tracking-wider px-2 py-1 rounded shrink-0 ${statusStyle}`}>
          {user.status ?? "missing"}
        </span>

        {!isAdminAccount && (
          <>
            <select
              aria-label={`Assign role for ${user.email}`}
              className="text-xs border border-line rounded px-2 py-1.5 bg-background text-foreground"
              value={user.roles[0] ?? "viewer"}
              onChange={(e) => onRoleChange(e.target.value as AppRole)}
              disabled={!!busy}
            >
              <option value="viewer">Viewer</option>
              <option value="driver">Driver</option>
              <option value="fleet_manager">Fleet Manager</option>
              <option value="financial_analyst">Financial Analyst</option>
            </select>

            {user.roles[0] === "driver" && (
              <select
                aria-label={`Link driver record for ${user.email}`}
                className="text-xs border border-line rounded px-2 py-1.5 bg-background text-foreground max-w-[180px]"
                value={user.driver_id ?? ""}
                onChange={(e) => onDriverLink(e.target.value || null)}
                disabled={!!busy}
              >
                <option value="">Unlinked driver</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.license_number})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-2 shrink-0">
              {!isApproved && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-success border-success/30 hover:bg-success/10"
                  disabled={!!busy}
                  onClick={onApprove}
                >
                  <CheckCircle className="h-3.5 w-3.5" /> Approve
                </Button>
              )}
              {user.status !== "rejected" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
                  disabled={!!busy}
                  onClick={onReject}
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </Button>
              )}
            </div>
          </>
        )}

        {isAdminAccount && selfNeedsSync && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-accent border-accent/40 hover:bg-accent-soft shrink-0"
            disabled={!!busy}
            onClick={onSyncSelf}
          >
            <CheckCircle className="h-3.5 w-3.5" /> Mark my profile approved
          </Button>
        )}

        {isAdminAccount && !selfNeedsSync && (
          <span className="text-[10px] uppercase tracking-wider text-accent shrink-0">
            {isSelf ? "You (claim-managed)" : "Claim-managed"}
          </span>
        )}
      </div>
    </Panel>
  );
}
