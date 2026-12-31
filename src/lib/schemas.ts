import { z } from "zod";

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, { message: "Expected a valid date in YYYY-MM-DD format" });

export const VEHICLE_TYPES = ["Heavy Truck", "Medium Truck", "Light Truck"] as const;
export const REGIONS = ["West", "North", "South", "East"] as const;
export const VEHICLE_STATUSES = ["AVAILABLE", "ON_TRIP", "IN_SHOP", "RETIRED"] as const;
export const LICENSE_CATEGORIES = ["HGV", "MGV", "LGV"] as const;
export const DRIVER_STATUSES = ["AVAILABLE", "ON_TRIP", "OFF_DUTY", "SUSPENDED"] as const;
export const TRIP_STATUSES = ["DRAFT", "DISPATCHED", "COMPLETED", "CANCELLED"] as const;
export const MAINTENANCE_STATUSES = ["ACTIVE", "CLOSED"] as const;

export const APP_ROLES = [
  "admin",
  "fleet_manager",
  "financial_analyst",
  "driver",
  "viewer",
] as const;

export const ACCOUNT_STATUSES = ["pending", "approved", "rejected"] as const;

export const vehicleSchema = z.object({
  registration_number: z
    .string()
    .trim()
    .min(2, "Registration number is required")
    .max(32, "Registration number is too long"),
  name: z.string().trim().min(1, "Vehicle name is required").max(80),
  model: z.string().trim().max(100).nullable().optional(),
  type: z.enum(VEHICLE_TYPES),
  region: z.enum(REGIONS),
  max_load_capacity: z
    .number({ invalid_type_error: "Capacity must be a number" })
    .finite()
    .positive("Capacity must be greater than 0 kg"),
  odometer: z
    .number({ invalid_type_error: "Odometer must be a number" })
    .finite()
    .min(0, "Odometer cannot be negative"),
  acquisition_cost: z
    .number({ invalid_type_error: "Acquisition cost must be a number" })
    .finite()
    .min(0, "Acquisition cost cannot be negative"),
  status: z.enum(VEHICLE_STATUSES),
});

export const driverSchema = z.object({
  name: z.string().trim().min(1, "Driver name is required").max(100),
  license_number: z.string().trim().min(4, "License number must be at least 4 characters").max(40),
  license_category: z.enum(LICENSE_CATEGORIES),
  license_expiry_date: isoDateSchema,
  contact_number: z.string().trim().max(32).nullable().optional(),
  safety_score: z
    .number({ invalid_type_error: "Safety score must be a number" })
    .finite()
    .min(0, "Safety score must be between 0 and 100")
    .max(100, "Safety score must be between 0 and 100"),
  status: z.enum(DRIVER_STATUSES),
  user_id: z.string().trim().max(128).nullable().optional(),
});

export const tripSchema = z
  .object({
    source: z.string().trim().min(1, "Source location is required").max(100),
    source_region: z.enum(REGIONS).nullable().optional(),
    destination: z.string().trim().min(1, "Destination location is required").max(100),
    destination_region: z.enum(REGIONS).nullable().optional(),
    vehicle_id: z.string().trim().min(1).nullable().optional(),
    driver_id: z.string().trim().min(1).nullable().optional(),
    cargo_weight: z
      .number({ invalid_type_error: "Cargo weight must be a number" })
      .finite()
      .min(0, "Cargo weight cannot be negative"),
    planned_distance: z
      .number({ invalid_type_error: "Planned distance must be a number" })
      .finite()
      .positive("Planned distance must be greater than 0 km"),
    actual_distance: z
      .number({ invalid_type_error: "Actual distance must be a number" })
      .finite()
      .positive("Actual distance must be greater than 0 km")
      .nullable()
      .optional(),
    fuel_consumed: z
      .number({ invalid_type_error: "Fuel consumed must be a number" })
      .finite()
      .positive("Fuel consumed must be greater than 0 L")
      .nullable()
      .optional(),
    revenue: z
      .number({ invalid_type_error: "Revenue must be a number" })
      .finite()
      .min(0, "Revenue cannot be negative")
      .nullable()
      .optional(),
    status: z.enum(TRIP_STATUSES),
    dispatched_at: z.string().nullable().optional(),
    completed_at: z.string().nullable().optional(),
    cancelled_at: z.string().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.source.trim().toLowerCase() === data.destination.trim().toLowerCase() &&
      data.source.trim().length > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destination"],
        message: "Destination must differ from source",
      });
    }
    if (data.status === "DISPATCHED" || data.status === "COMPLETED") {
      if (!data.vehicle_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["vehicle_id"],
          message: `A vehicle must be assigned when status is ${data.status}`,
        });
      }
      if (!data.driver_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["driver_id"],
          message: `A driver must be assigned when status is ${data.status}`,
        });
      }
    }
  });

export const fuelLogSchema = z.object({
  vehicle_id: z.string().trim().min(1, "Vehicle is required"),
  trip_id: z.string().trim().min(1).nullable().optional(),
  driver_id: z.string().trim().min(1).nullable().optional(),
  date: isoDateSchema,
  liters: z
    .number({ invalid_type_error: "Liters must be a number" })
    .finite()
    .positive("Liters must be greater than 0"),
  cost: z
    .number({ invalid_type_error: "Cost must be a number" })
    .finite()
    .min(0, "Cost cannot be negative"),
  distance_km: z
    .number({ invalid_type_error: "Distance must be a number" })
    .finite()
    .min(0, "Distance cannot be negative")
    .nullable()
    .optional(),
  anomaly_flag: z.boolean().optional().default(false),
  anomaly_reason: z.string().trim().max(240).nullable().optional(),
});

export const maintenanceLogSchema = z
  .object({
    vehicle_id: z.string().trim().min(1, "Vehicle is required"),
    description: z.string().trim().min(1, "Description is required").max(240),
    cost: z
      .number({ invalid_type_error: "Cost must be a number" })
      .finite()
      .min(0, "Cost cannot be negative"),
    status: z.enum(MAINTENANCE_STATUSES),
    start_date: isoDateSchema,
    end_date: isoDateSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.end_date && data.end_date < data.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "End date cannot be earlier than start date",
      });
    }
    if (data.status === "CLOSED" && !data.end_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "End date is required when closing a maintenance work order",
      });
    }
  });

export type VehicleInput = z.infer<typeof vehicleSchema>;
export type DriverInput = z.infer<typeof driverSchema>;
export type TripInput = z.infer<typeof tripSchema>;
export type FuelLogInput = z.infer<typeof fuelLogSchema>;
export type MaintenanceLogInput = z.infer<typeof maintenanceLogSchema>;
