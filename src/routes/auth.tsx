import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { ref, set, get } from "firebase/database";
import { auth, rtdb, googleProvider, isFirebaseConfigured } from "@/integrations/firebase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ArrowRight, Compass, ShieldCheck } from "lucide-react";
import type { AppRole } from "@/lib/auth-context";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Sign in — TransitOps" }] }),
  component: AuthPage,
});

const SIGNUP_ROLES: { label: string; value: AppRole; description: string }[] = [
  { label: "Driver", value: "driver", description: "Request access to assigned trips" },
  {
    label: "Fleet Manager",
    value: "fleet_manager",
    description: "Request fleet, driver & dispatch access",
  },
  {
    label: "Financial Analyst",
    value: "financial_analyst",
    description: "Request revenue, cost & fuel insights",
  },
  { label: "Viewer", value: "viewer", description: "Request read-only operational visibility" },
];

type AuthMode = "signin" | "signup";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [requestedRole, setRequestedRole] = useState<AppRole>("driver");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsub = auth.onAuthStateChanged((u) => {
      if (u) navigate({ to: "/" });
    });
    return () => unsub();
  }, [navigate]);

  async function createPendingProfile(
    uid: string,
    userEmail: string | null,
    displayName: string | null,
    desiredRole: AppRole,
  ) {
    // New accounts ALWAYS start as unprivileged viewer + pending.
    // Only a trusted admin (custom claim `admin: true`) can approve accounts or grant roles.
    const now = new Date().toISOString();
    await set(ref(rtdb, `user_profiles/${uid}`), {
      uid,
      email: userEmail,
      display_name: displayName || "User",
      roles: ["viewer"],
      requested_role: desiredRole,
      status: "pending",
      created_at: now,
      updated_at: now,
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isFirebaseConfigured) {
      toast.error("Firebase is not configured in this environment. Use Explore Public Demo.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signin") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        toast.success("Signed in");
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const dn = name.trim() || email.split("@")[0] || "User";
        await updateProfile(cred.user, { displayName: dn });
        await createPendingProfile(cred.user.uid, cred.user.email, dn, requestedRole);
        toast.success("Access requested — awaiting administrator approval.");
      }
      navigate({ to: "/" });
    } catch (err: any) {
      const code = err?.code as string | undefined;
      if (
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password" ||
        code === "auth/user-not-found"
      ) {
        toast.error("Invalid email or password.");
      } else {
        toast.error(err?.message ?? "Authentication failed");
      }
    } finally {
      setLoading(false);
    }
  }

  async function onGoogle() {
    if (!isFirebaseConfigured) {
      toast.error("Firebase is not configured in this environment. Use Explore Public Demo.");
      return;
    }
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const snap = await get(ref(rtdb, `user_profiles/${cred.user.uid}`));
      if (!snap.exists()) {
        await createPendingProfile(
          cred.user.uid,
          cred.user.email,
          cred.user.displayName ?? cred.user.email?.split("@")[0] ?? "User",
          "viewer",
        );
      }
      navigate({ to: "/" });
    } catch (err: any) {
      toast.error(err?.message ?? "Google sign-in failed");
    }
  }

  function switchMode(m: AuthMode) {
    setMode(m);
    setEmail("");
    setPassword("");
    setName("");
    setRequestedRole("driver");
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Left panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-paper border-r border-line grid-lines">
        <Link to="/demo" className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-md bg-ink text-background grid place-items-center font-display text-xl">
            T
          </div>
          <div>
            <div className="font-display text-2xl">TransitOps</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              Logistics Command
            </div>
          </div>
        </Link>

        <div>
          <h1 className="font-display text-5xl leading-tight mb-4">
            Every asset accounted for.
            <br />
            <span className="text-accent">Every kilometre earned.</span>
          </h1>
          <p className="text-sm text-muted-foreground max-w-md mb-8">
            Fleet register, driver compliance, dispatch lifecycle validation, fuel anomaly flags,
            and cost analytics — secured with Firebase Auth custom claims and default-deny RTDB
            rules.
          </p>

          <div className="p-5 border border-accent/40 rounded-xl bg-card max-w-md">
            <div className="flex items-center gap-2 mb-2">
              <Compass className="h-4 w-4 text-accent" />
              <span className="text-xs font-medium uppercase tracking-widest text-accent">
                Recruiter &amp; Portfolio Preview
              </span>
            </div>
            <p className="text-sm text-ink-soft mb-4">
              Explore every workflow — including role-specific views and interactive CRUD — with
              isolated synthetic data. No account or production credentials required.
            </p>
            <Button asChild className="w-full gap-2">
              <Link to="/demo">
                Explore Public Demo <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>TransitOps · Security-Hardened Release</span>
        </div>
      </div>

      {/* Right panel */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          {/* Mobile demo CTA */}
          <div className="lg:hidden mb-6 p-4 border border-accent/40 rounded-lg bg-card">
            <div className="flex items-center gap-2 mb-1.5">
              <Compass className="h-4 w-4 text-accent" />
              <span className="text-[11px] font-medium uppercase tracking-widest text-accent">
                Interactive Preview
              </span>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Try TransitOps instantly with isolated synthetic logistics data.
            </p>
            <Button asChild size="sm" className="w-full gap-2">
              <Link to="/demo">
                Explore Public Demo <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="mb-8">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground mb-2">
              {mode === "signin" ? "Return to console" : "Request access"}
            </div>
            <h2 className="font-display text-3xl">
              {mode === "signin" ? "Sign in" : "Create account"}
            </h2>
            {mode === "signup" && (
              <p className="text-sm text-muted-foreground mt-1">
                New accounts start as pending and require administrator approval before accessing
                operational data.
              </p>
            )}
          </div>

          {!isFirebaseConfigured && (
            <div className="mb-4 p-3 rounded-md border border-warning/40 bg-warning/10 text-xs text-foreground">
              Firebase credentials are not configured in this build. Use{" "}
              <Link to="/demo" className="underline font-medium">
                Explore Public Demo
              </Link>{" "}
              instead.
            </div>
          )}

          <Button
            variant="outline"
            className="w-full h-10 mb-4"
            onClick={onGoogle}
            type="button"
            disabled={!isFirebaseConfigured}
          >
            <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continue with Google
          </Button>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-line" />
            </div>
            <div className="relative flex justify-center text-[10px] uppercase tracking-[0.2em]">
              <span className="bg-background px-2 text-muted-foreground">or</span>
            </div>
          </div>

          <form onSubmit={onSubmit} className="space-y-3">
            {mode === "signup" && (
              <>
                <div>
                  <Label htmlFor="name">Full name</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Asha Kulkarni"
                    autoComplete="name"
                    required
                  />
                </div>

                <div>
                  <Label className="mb-2 block">Requested role (subject to admin approval)</Label>
                  <div className="grid grid-cols-1 gap-2">
                    {SIGNUP_ROLES.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => setRequestedRole(r.value)}
                        className={`text-left px-4 py-2.5 rounded-md border transition-all ${
                          requestedRole === r.value
                            ? "border-ink bg-ink text-background"
                            : "border-line bg-background hover:bg-muted"
                        }`}
                      >
                        <div className="text-sm font-medium">{r.label}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            requestedRole === r.value
                              ? "text-background/70"
                              : "text-muted-foreground"
                          }`}
                        >
                          {r.description}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading || !isFirebaseConfigured}>
              {loading ? "…" : mode === "signin" ? "Sign in" : "Request access"}
            </Button>
          </form>

          <div className="mt-6 text-center text-xs text-muted-foreground">
            {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
            <button
              type="button"
              className="underline hover:text-foreground"
              onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin" ? "Request access" : "Sign in instead"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
