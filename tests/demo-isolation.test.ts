import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { createInitialDemoDataset, DEMO_DRIVER_PERSONA_ID } from "@/lib/demo-data";

// Construct legacy pattern signatures dynamically so this test file itself
// never embeds compromised credential literals.
const LEGACY_SECRET_SIG = ["Admin", "@", "123"].join("");
const LEGACY_EMAIL_SIG = ["admin", "@", "transitops.com"].join("");

describe("Public demo isolation & security hygiene", () => {
  it("demo modules have ZERO Firebase imports or credentials", () => {
    const files = ["src/lib/demo-data.ts", "src/routes/demo.tsx"];
    for (const rel of files) {
      const content = readFileSync(resolve(process.cwd(), rel), "utf8");
      expect(content).not.toMatch(/from\s+["']firebase\//);
      expect(content).not.toMatch(/integrations\/firebase/);
      expect(content).not.toMatch(/\brtdb\b/);
      expect(content).not.toContain(LEGACY_SECRET_SIG);
      expect(content).not.toContain(LEGACY_EMAIL_SIG);
    }
  });

  it("removes hardcoded admin credentials and email bypass from app & scripts", () => {
    const checkedFiles = [
      "src/lib/auth-context.tsx",
      "src/routes/auth.tsx",
      "setup-admin.mjs",
      "seed-data.mjs",
      "src/routes/_authenticated/users.tsx",
    ];
    for (const rel of checkedFiles) {
      const content = readFileSync(resolve(process.cwd(), rel), "utf8");
      expect(content).not.toContain(LEGACY_SECRET_SIG);
      expect(content).not.toMatch(/\b(const|let|var)\s+ADMIN_EMAIL\s*=/);
      expect(content).not.toContain(LEGACY_EMAIL_SIG);
    }
  });

  it("produces fresh isolated synthetic datasets with valid cross-references", () => {
    const a = createInitialDemoDataset(new Date("2026-12-31T00:00:00Z"));
    const b = createInitialDemoDataset(new Date("2026-12-31T00:00:00Z"));
    a.vehicles[0].name = "Mutated";
    expect(b.vehicles[0].name).not.toBe("Mutated");

    const vehicleIds = new Set(b.vehicles.map((v) => v.id));
    const driverIds = new Set(b.drivers.map((d) => d.id));
    expect(driverIds.has(DEMO_DRIVER_PERSONA_ID)).toBe(true);
    for (const t of b.trips) {
      if (t.vehicle_id) expect(vehicleIds.has(t.vehicle_id)).toBe(true);
      if (t.driver_id) expect(driverIds.has(t.driver_id)).toBe(true);
    }
    for (const f of b.fuel_logs) {
      if (f.vehicle_id) expect(vehicleIds.has(f.vehicle_id)).toBe(true);
    }
  });
});
