import { describe, expect, it } from "vitest";
import {
  buildSafeCsvRows,
  parseCsvNumber,
  sanitizeCsvCell,
  validateCsvImport,
} from "@/lib/csv-tools";
import { fuelLogSchema, vehicleSchema } from "@/lib/schemas";

describe("CSV export formula injection protection", () => {
  it("neutralizes spreadsheet formula prefixes including leading whitespace", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+1+2")).toBe("'+1+2");
    expect(sanitizeCsvCell("-10+20")).toBe("'-10+20");
    expect(sanitizeCsvCell("@SUM(A1:A5)")).toBe("'@SUM(A1:A5)");
    expect(sanitizeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(sanitizeCsvCell("\r=1+1")).toBe("'\r=1+1");
    expect(sanitizeCsvCell("   =HYPERLINK('evil')")).toBe("'   =HYPERLINK('evil')");
    expect(sanitizeCsvCell("Mumbai Central")).toBe("Mumbai Central");
    expect(sanitizeCsvCell(null)).toBe("");
    expect(sanitizeCsvCell(undefined)).toBe("");
  });

  it("sanitizes both headers and cell values via buildSafeCsvRows", () => {
    const out = buildSafeCsvRows(
      [{ name: "=EVIL()", city: "Pune", amount: 500 }],
      [
        { key: "name", label: "Name" },
        { key: "city", label: "City" },
        { key: "amount", label: "Amount" },
      ],
    );
    expect(out[0]).toEqual({ Name: "'=EVIL()", City: "Pune", Amount: "500" });
  });
});

describe("CSV import validation", () => {
  const requiredCols = [
    "Registration",
    "Name",
    "Type",
    "Region",
    "Capacity (kg)",
    "Odometer",
    "Cost",
    "Status",
  ];

  it("requires ALL required columns (not merely one matching column)", () => {
    const res = validateCsvImport(["Registration", "Name"], [{ Registration: "MH-01", Name: "X" }], {
      requiredColumns: requiredCols,
      schema: vehicleSchema,
      mapRow: (r) => ({ registration_number: r["Registration"] }),
    });
    expect(res.validRows).toHaveLength(0);
    expect(res.missingColumns).toContain("Type");
    expect(res.missingColumns).toContain("Status");
    expect(res.errors[0].messages[0]).toContain("Missing required column");
  });

  it("validates types, negative values, enums, and duplicates with 1-based row numbers", () => {
    const rows = [
      {
        Registration: "MH-01-AA-1111",
        Name: "Good Truck",
        Type: "Heavy Truck",
        Region: "West",
        "Capacity (kg)": "28000",
        Odometer: "12000",
        Cost: "3500000",
        Status: "AVAILABLE",
      },
      {
        Registration: "MH-01-AA-1111", // duplicate inside CSV
        Name: "Dup Truck",
        Type: "Heavy Truck",
        Region: "West",
        "Capacity (kg)": "28000",
        Odometer: "1000",
        Cost: "3000000",
        Status: "AVAILABLE",
      },
      {
        Registration: "MH-02-BB-2222",
        Name: "Bad Numbers",
        Type: "Space Ship",
        Region: "West",
        "Capacity (kg)": "-500",
        Odometer: "not-a-num",
        Cost: "-10",
        Status: "BROKEN",
      },
      {
        Registration: "MH-99-EXISTING", // exists already
        Name: "Existing Truck",
        Type: "Light Truck",
        Region: "South",
        "Capacity (kg)": "1000",
        Odometer: "5000",
        Cost: "600000",
        Status: "AVAILABLE",
      },
    ];

    const res = validateCsvImport(requiredCols, rows, {
      requiredColumns: requiredCols,
      schema: vehicleSchema,
      uniqueField: {
        field: "registration_number",
        label: "Registration",
        existingValues: ["MH-99-EXISTING"],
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
    });

    expect(res.validRows).toHaveLength(1);
    expect(res.validRows[0].registration_number).toBe("MH-01-AA-1111");
    expect(res.errors).toHaveLength(3);
    expect(res.errors[0].rowNumber).toBe(3); // duplicate
    expect(res.errors[0].messages[0]).toContain("Duplicate");
    expect(res.errors[1].rowNumber).toBe(4); // invalid enum + negative values
    expect(res.errors[1].messages.length).toBeGreaterThanOrEqual(4);
    expect(res.errors[2].rowNumber).toBe(5); // existing duplicate
  });

  it("rejects invalid dates and broken foreign-key references in fuel logs", () => {
    const knownVehicles = new Set(["veh-1"]);
    const res = validateCsvImport(
      ["Date", "Vehicle", "Liters", "Cost"],
      [
        { Date: "2026-02-31", Vehicle: "veh-1", Liters: "100", Cost: "9500" }, // impossible calendar date
        { Date: "2026-12-30", Vehicle: "veh-missing", Liters: "100", Cost: "9500" }, // broken ref
        { Date: "2026-12-30", Vehicle: "veh-1", Liters: "100", Cost: "9500" }, // valid
      ],
      {
        requiredColumns: ["Date", "Vehicle", "Liters", "Cost"],
        schema: fuelLogSchema,
        mapRow: (r) => ({
          date: r["Date"] ?? "",
          vehicle_id: r["Vehicle"] ?? "",
          liters: parseCsvNumber(r["Liters"]),
          cost: parseCsvNumber(r["Cost"]),
        }),
        referenceCheck: (row) =>
          knownVehicles.has(row.vehicle_id) ? [] : [`vehicle_id: Unknown vehicle ${row.vehicle_id}`],
      },
    );

    expect(res.validRows).toHaveLength(1);
    expect(res.errors).toHaveLength(2);
    expect(res.errors[0].rowNumber).toBe(2);
    expect(res.errors[1].messages[0]).toContain("Unknown vehicle");
  });
});
