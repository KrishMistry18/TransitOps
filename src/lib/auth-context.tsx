import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signOut as fbSignOut,
  updateProfile as fbUpdateProfile,
  type User,
} from "firebase/auth";
import { ref, onValue, update } from "firebase/database";
import { auth, rtdb } from "@/integrations/firebase/client";

export type AppRole = "admin" | "fleet_manager" | "financial_analyst" | "driver" | "viewer";
export type AccountStatus = "pending" | "approved" | "rejected";

const VALID_ROLES = new Set<string>([
  "admin",
  "fleet_manager",
  "financial_analyst",
  "driver",
  "viewer",
]);
const VALID_STATUSES = new Set<string>(["pending", "approved", "rejected"]);

type AuthCtx = {
  user: User | null;
  loading: boolean;
  profileLoaded: boolean;
  profileError: string | null;
  roles: AppRole[];
  requestedRole: AppRole | null;
  status: AccountStatus | null;
  driverId: string | null;
  isAuthorized: boolean; // strictly approved (or verified admin custom claim)
  isManager: boolean; // verified admin claim OR approved fleet_manager
  isAdmin: boolean; // strictly from Firebase Admin SDK custom claim `admin === true`
  isFleetManager: boolean;
  isFinancialAnalyst: boolean;
  isDriver: boolean;
  isViewer: boolean;
  isPending: boolean;
  isRejected: boolean;
  isMissingOrInvalidStatus: boolean;
  displayName: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  profileLoaded: false,
  profileError: null,
  roles: [],
  requestedRole: null,
  status: null,
  driverId: null,
  isAuthorized: false,
  isManager: false,
  isAdmin: false,
  isFleetManager: false,
  isFinancialAnalyst: false,
  isDriver: false,
  isViewer: false,
  isPending: false,
  isRejected: false,
  isMissingOrInvalidStatus: false,
  displayName: null,
  refreshProfile: async () => {},
  signOut: async () => {},
});

function normalizeRoles(raw: unknown): AppRole[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is AppRole => typeof r === "string" && VALID_ROLES.has(r));
}

function normalizeStatus(raw: unknown): AccountStatus | null {
  if (typeof raw !== "string") return null;
  return VALID_STATUSES.has(raw) ? (raw as AccountStatus) : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [hasAdminClaim, setHasAdminClaim] = useState(false);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [requestedRole, setRequestedRole] = useState<AppRole | null>(null);
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [driverId, setDriverId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const resetProfileState = useCallback(() => {
    setHasAdminClaim(false);
    setRoles([]);
    setRequestedRole(null);
    setStatus(null);
    setDriverId(null);
    setDisplayName(null);
    setProfileError(null);
    setProfileLoaded(false);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      if (!u) {
        resetProfileState();
      } else {
        // Reset previous user's claims/profile immediately on account switch
        resetProfileState();
      }
    });
    return () => unsub();
  }, [resetProfileState]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    let tokenResolved = false;
    let profileResolved = false;

    const markLoaded = () => {
      if (active && tokenResolved && profileResolved) {
        setProfileLoaded(true);
      }
    };

    // 1. Trusted administrator authorization via Firebase Admin SDK custom claim ONLY.
    //    No hardcoded email bypass exists anywhere in the client.
    user
      .getIdTokenResult(refreshTick > 0)
      .then((res) => {
        if (!active) return;
        setHasAdminClaim(res.claims.admin === true);
        tokenResolved = true;
        markLoaded();
      })
      .catch((err) => {
        if (!active) return;
        console.error("Failed to verify auth token claims", err);
        setHasAdminClaim(false);
        setProfileError("Could not verify authorization token.");
        tokenResolved = true;
        markLoaded();
      });

    // 2. Live-sync account profile from RTDB user_profiles/{uid}
    const profileRef = ref(rtdb, `user_profiles/${user.uid}`);
    const unsub = onValue(
      profileRef,
      (snap) => {
        if (!active) return;
        const d = snap.val() as {
          display_name?: string;
          roles?: unknown;
          requested_role?: string;
          status?: unknown;
          driver_id?: string | null;
        } | null;

        setProfileError(null);
        setDisplayName(d?.display_name ?? user.displayName ?? null);
        setRoles(normalizeRoles(d?.roles));
        setRequestedRole(
          d?.requested_role && VALID_ROLES.has(d.requested_role)
            ? (d.requested_role as AppRole)
            : null,
        );
        setStatus(normalizeStatus(d?.status));
        setDriverId(typeof d?.driver_id === "string" && d.driver_id.trim() ? d.driver_id : null);
        profileResolved = true;
        markLoaded();
      },
      (err) => {
        if (!active) return;
        console.error("Profile read error", err);
        setRoles([]);
        setStatus(null);
        setDriverId(null);
        setProfileError(err.message || "Unable to read user profile.");
        profileResolved = true;
        markLoaded();
      },
    );

    return () => {
      active = false;
      unsub();
    };
  }, [user, refreshTick]);

  const refreshProfile = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  // Trusted admin derives EXCLUSIVELY from Firebase Auth custom claim.
  const isAdmin = hasAdminClaim;
  const effectiveStatus: AccountStatus | null = isAdmin ? "approved" : status;
  const effectiveRoles: AppRole[] = isAdmin
    ? Array.from(new Set<AppRole>(["admin", ...roles]))
    : effectiveStatus === "approved"
      ? roles
      : [];

  const isFleetManager = effectiveRoles.includes("fleet_manager");
  const isFinancialAnalyst = effectiveRoles.includes("financial_analyst");
  const isDriver = effectiveRoles.includes("driver");
  const isViewer = effectiveRoles.includes("viewer");
  const isAuthorized =
    profileLoaded &&
    !profileError &&
    (isAdmin || (effectiveStatus === "approved" && effectiveRoles.length > 0));
  const isPending = !isAdmin && effectiveStatus === "pending";
  const isRejected = !isAdmin && effectiveStatus === "rejected";
  const isMissingOrInvalidStatus = !isAdmin && profileLoaded && effectiveStatus === null;

  const value: AuthCtx = {
    user,
    loading,
    profileLoaded,
    profileError,
    roles: effectiveRoles,
    requestedRole,
    status: effectiveStatus,
    driverId,
    isAuthorized,
    isManager: isAdmin || isFleetManager,
    isAdmin,
    isFleetManager,
    isFinancialAnalyst,
    isDriver,
    isViewer,
    isPending,
    isRejected,
    isMissingOrInvalidStatus,
    displayName,
    refreshProfile,
    signOut: async () => {
      resetProfileState();
      await fbSignOut(auth);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export async function updateDisplayName(user: User, name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 120) {
    throw new Error("Display name must be between 1 and 120 characters.");
  }
  await fbUpdateProfile(user, { displayName: trimmed });
  await update(ref(rtdb, `user_profiles/${user.uid}`), {
    display_name: trimmed,
    updated_at: new Date().toISOString(),
  });
}
