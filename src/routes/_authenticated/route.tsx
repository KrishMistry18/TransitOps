import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: AuthGate,
});

function AuthGate() {
  const { user, loading, profileLoaded, isAuthorized } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate({ to: "/auth", replace: true });
      return;
    }
    // Fail closed: pending, rejected, missing, invalid, or role-less accounts are blocked.
    if (profileLoaded && !isAuthorized) {
      navigate({ to: "/pending", replace: true });
    }
  }, [loading, user, profileLoaded, isAuthorized, navigate]);

  if (loading || !user) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          Verifying session…
        </div>
      </div>
    );
  }

  if (!profileLoaded || !isAuthorized) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          Loading profile…
        </div>
      </div>
    );
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
