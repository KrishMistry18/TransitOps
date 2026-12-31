import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Truck,
  Users,
  Route as RouteIcon,
  Fuel,
  Wrench,
  BarChart3,
  Moon,
  Sun,
  LogOut,
  ScrollText,
  User,
  UserCog,
  Menu,
  Compass,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTheme } from "@/lib/theme";
import { useAuth } from "@/lib/auth-context";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ALL_NAV = [
  {
    to: "/",
    label: "Overview",
    icon: LayoutDashboard,
    exact: true,
    roles: ["admin", "fleet_manager", "financial_analyst", "driver", "viewer"],
  },
  {
    to: "/fleet",
    label: "Fleet",
    icon: Truck,
    exact: false,
    roles: ["admin", "fleet_manager", "financial_analyst", "viewer"],
  },
  {
    to: "/drivers",
    label: "Drivers",
    icon: Users,
    exact: false,
    roles: ["admin", "fleet_manager"],
  },
  {
    to: "/trips",
    label: "Dispatch",
    icon: RouteIcon,
    exact: false,
    roles: ["admin", "fleet_manager", "financial_analyst", "driver", "viewer"],
  },
  {
    to: "/fuel",
    label: "Fuel",
    icon: Fuel,
    exact: false,
    roles: ["admin", "fleet_manager", "financial_analyst", "driver", "viewer"],
  },
  {
    to: "/maintenance",
    label: "Maintenance",
    icon: Wrench,
    exact: false,
    roles: ["admin", "fleet_manager", "financial_analyst", "viewer"],
  },
  {
    to: "/analytics",
    label: "Analytics",
    icon: BarChart3,
    exact: false,
    roles: ["admin", "fleet_manager", "financial_analyst", "viewer"],
  },
  {
    to: "/audit",
    label: "Audit log",
    icon: ScrollText,
    exact: false,
    roles: ["admin"],
  },
  {
    to: "/users",
    label: "Users",
    icon: UserCog,
    exact: false,
    roles: ["admin"],
  },
] as const;

export function AppShell({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const { theme, toggle } = useTheme();
  const { displayName, user, roles, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems = ALL_NAV.filter((n) =>
    roles.some((r) => (n.roles as readonly string[]).includes(r)),
  );
  const activeLabel =
    ALL_NAV.find((n) => (n.exact ? pathname === n.to : pathname.startsWith(n.to)))?.label ??
    "Overview";
  const primaryRole = roles[0] ?? "viewer";
  const name = displayName ?? user?.email?.split("@")[0] ?? "User";
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("") || "U";

  async function onSignOut() {
    await signOut();
    navigate({ to: "/auth", replace: true });
  }

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-paper">
      <div className="px-6 pt-8 pb-8 border-b border-line">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-md bg-ink text-background grid place-items-center font-display text-xl shrink-0">
            T
          </div>
          <div className="leading-tight min-w-0">
            <div className="font-display text-xl truncate">TransitOps</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Logistics Command
            </div>
          </div>
        </Link>
      </div>
      <nav className="flex-1 px-3 py-6 space-y-0.5 overflow-y-auto" aria-label="Main navigation">
        {navItems.map(({ to, label, icon: Icon, exact }) => {
          const active = exact ? pathname === to : pathname.startsWith(to);
          return (
            <Link
              key={to}
              to={to}
              onClick={onNavigate}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                active ? "bg-ink text-background" : "text-ink-soft hover:bg-muted hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="px-4 py-4 border-t border-line space-y-3">
        <Link
          to="/demo"
          onClick={onNavigate}
          className="flex items-center gap-2 px-3 py-2 rounded-md border border-line text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <Compass className="h-3.5 w-3.5 text-accent shrink-0" />
          <span>Public Demo Sandbox</span>
        </Link>
        <div className="px-2">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-1">
            Operations
          </div>
          <div className="text-xs text-muted-foreground">India Regional Fleet · IST</div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground overflow-x-clip">
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-line bg-paper">
        {sidebarContent()}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-line bg-paper/80 backdrop-blur-sm sticky top-0 z-10 flex items-center px-4 sm:px-6 gap-3">
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="lg:hidden h-9 w-9 grid place-items-center rounded-md border border-line hover:bg-muted shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-64">
              {sidebarContent(() => setMobileNavOpen(false))}
            </SheetContent>
          </Sheet>

          <div className="flex-1 flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 flex items-baseline gap-2.5">
              <span className="hidden sm:inline text-[10px] uppercase tracking-[0.22em] text-muted-foreground shrink-0">
                Module
              </span>
              <h1 className="font-display text-xl sm:text-2xl truncate">{activeLabel}</h1>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggle}
                className="h-9 w-9 grid place-items-center rounded-md border border-line hover:bg-muted"
                aria-label="Toggle theme"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="h-9 pl-1 pr-2 sm:pr-3 rounded-md border border-line flex items-center gap-2 hover:bg-muted"
                    aria-label="Account menu"
                  >
                    <div className="h-7 w-7 rounded-sm bg-accent-soft text-accent grid place-items-center text-xs font-medium">
                      {initials}
                    </div>
                    <div className="hidden sm:block leading-tight text-left">
                      <div className="text-xs max-w-[120px] truncate">{name}</div>
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {primaryRole.replace(/_/g, " ")}
                      </div>
                    </div>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <div className="text-sm truncate">{name}</div>
                    <div className="text-[10px] tracking-wider text-muted-foreground truncate">
                      {user?.email}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Roles
                  </DropdownMenuLabel>
                  <div className="px-2 pb-2 flex flex-wrap gap-1">
                    {roles.length ? (
                      roles.map((r) => (
                        <span
                          key={r}
                          className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-accent-soft text-accent"
                        >
                          {r.replace(/_/g, " ")}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">viewer</span>
                    )}
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate({ to: "/profile" })}>
                    <User className="h-4 w-4 mr-2" /> Profile
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onSignOut}>
                    <LogOut className="h-4 w-4 mr-2" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0">{children}</main>

        <footer className="border-t border-line px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
          <span>TransitOps · v3.0</span>
          <span className="tabular">Manual records · Firebase RTDB</span>
        </footer>
      </div>
    </div>
  );
}
