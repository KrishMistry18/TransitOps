import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Clock, ShieldX, ShieldAlert, LogOut, Compass } from "lucide-react";
import { useEffect } from "react";

export const Route = createFileRoute("/pending")({
  head: () => ({ meta: [{ title: "Account Status — TransitOps" }] }),
  component: PendingPage,
});

const ROLE_LABELS: Record<string, string> = {
  driver: "Driver",
  fleet_manager: "Fleet Manager",
  financial_analyst: "Financial Analyst",
  viewer: "Viewer",
  admin: "Admin",
};

function PendingPage() {
  const {
    user,
    roles,
    requestedRole,
    status,
    loading,
    profileLoaded,
    profileError,
    isAuthorized,
    signOut,
  } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate({ to: "/auth", replace: true });
      return;
    }
    // Strictly require verified approval before allowing entry into operational routes.
    // Missing, null, unknown, pending, or rejected status stays blocked here.
    if (profileLoaded && isAuthorized) {
      navigate({ to: "/", replace: true });
    }
  }, [user, loading, profileLoaded, isAuthorized, navigate]);

  async function handleSignOut() {
    await signOut();
    navigate({ to: "/auth", replace: true });
  }

  const isRejected = status === "rejected";
  const isMissing = profileLoaded && status === null;
  const roleKey = requestedRole ?? roles[0] ?? "viewer";
  const roleLabel = ROLE_LABELS[roleKey] ?? roleKey;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 py-12">
      <div className="max-w-md w-full text-center">
        <div
          className={`mx-auto mb-6 h-20 w-20 rounded-full grid place-items-center ${
            isRejected || isMissing || profileError ? "bg-destructive/10" : "bg-accent-soft"
          }`}
        >
          {isRejected ? (
            <ShieldX className="h-9 w-9 text-destructive" />
          ) : isMissing || profileError ? (
            <ShieldAlert className="h-9 w-9 text-destructive" />
          ) : (
            <Clock className="h-9 w-9 text-accent" />
          )}
        </div>

        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="h-7 w-7 rounded-md bg-ink text-background grid place-items-center font-display text-base">
            T
          </div>
          <span className="font-display text-xl">TransitOps</span>
        </div>

        {isRejected ? (
          <>
            <h1 className="font-display text-3xl mb-2">Access Denied</h1>
            <p className="text-muted-foreground text-sm mb-2">
              Your account request was not approved.
            </p>
            <p className="text-muted-foreground text-sm mb-8">
              Please contact your fleet administrator for assistance.
            </p>
          </>
        ) : profileError || isMissing ? (
          <>
            <h1 className="font-display text-3xl mb-2">Account Incomplete</h1>
            <p className="text-muted-foreground text-sm mb-2">
              Your account profile is missing, invalid, or could not be verified. Operational data
              access is denied by default.
            </p>
            {profileError && (
              <p className="text-xs text-destructive mb-6 font-mono break-words">{profileError}</p>
            )}
            <p className="text-muted-foreground text-sm mb-8">
              Contact an administrator to provision and approve your account.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl mb-2">Pending Approval</h1>
            <p className="text-muted-foreground text-sm mb-2">
              Your account has been created and is awaiting administrator approval.
            </p>
            <p className="text-muted-foreground text-sm mb-8">
              Operational data cannot be accessed until an administrator approves your account and
              assigns a role.
            </p>
          </>
        )}

        <div className="border border-line rounded-lg p-5 mb-6 text-left bg-paper space-y-3">
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground shrink-0">Email</span>
            <span className="font-mono text-xs truncate">{user?.email}</span>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground shrink-0">Requested role</span>
            <span className="text-xs uppercase tracking-wider px-2 py-0.5 rounded bg-accent-soft text-accent">
              {roleLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground shrink-0">Status</span>
            <span
              className={`text-xs uppercase tracking-wider px-2 py-0.5 rounded ${
                isRejected || isMissing
                  ? "bg-destructive/10 text-destructive"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {status ?? "missing"}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <Button asChild variant="default" className="w-full gap-2">
            <Link to="/demo">
              <Compass className="h-4 w-4" /> Explore Public Demo
            </Link>
          </Button>
          <Button variant="outline" onClick={handleSignOut} className="w-full gap-2">
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
