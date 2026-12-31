import type { ZodType } from "zod";

export type CsvColumnDef<T> = {
  key: keyof T & string;
  label: string;
  format?: (v: unknown, row: T) => string | number | boolean | null | undefined;
};

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV Injection).
 * Prefixes cells whose trimmed/leading value starts with =, +, -, @, TAB, or CR
 * with a single quote so Excel / LibreOffice / Google Sheets treat them as literal text.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.length === 0) return "";
  const firstChar = str[0];
  const leadingTrimmed = str.replace(/^[ ]+/, "");
  const dangerousFirst = ["=", "+", "-", "@", "\t", "\r"];
  if (
    dangerousFirst.includes(firstChar) ||
    (leadingTrimmed.length > 0 && dangerousFirst.includes(leadingTrimmed[0]))
  ) {
    return `'${str}`;
  }
  return str;
}

export function buildSafeCsvRows<T extends Record<string, unknown>>(
  rows: T[],
  columns: CsvColumnDef<T>[],
): Record<string, string>[] {
  return rows.map((row) => {
    const out: Record<string, string> = {};
    for (const col of columns) {
      const raw = col.format ? col.format(row[col.key], row) : row[col.key];
      out[sanitizeCsvCell(col.label)] = sanitizeCsvCell(raw);
    }
    return out;
  });
}

export interface CsvRowError {
  /** 1-based row number matching spreadsheet view (header is row 1, first data row is row 2). */
  rowNumber: number;
  messages: string[];
}

export interface CsvValidationConfig<T extends Record<string, unknown>> {
  requiredColumns: string[];
  schema: ZodType<T, any, any>;
  mapRow: (cleaned: Record<string, string>) => Record<string, unknown>;
  uniqueField?: {
    field: keyof T & string;
    label: string;
    existingValues?: Iterable<string>;
  };
  referenceCheck?: (row: T) => string[];
}

export interface CsvValidationResult<T> {
  validRows: T[];
  errors: CsvRowError[];
  missingColumns: string[];
  totalRows: number;
}

export function parseCsvNumber(raw: string | undefined): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : NaN;
}

export function validateCsvImport<T extends Record<string, unknown>>(
  headers: string[],
  rawRows: Record<string, unknown>[],
  config: CsvValidationConfig<T>,
): CsvValidationResult<T> {
  const normalizedHeaders = new Set(headers.map((h) => h.trim().toLowerCase()).filter(Boolean));
  if (normalizedHeaders.size === 0) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, messages: ["CSV file has no column headers."] }],
      missingColumns: [...config.requiredColumns],
      totalRows: 0,
    };
  }

  // Require ALL required columns — not merely one matching column.
  const missingColumns = config.requiredColumns.filter(
    (col) => !normalizedHeaders.has(col.trim().toLowerCase()),
  );
  if (missingColumns.length > 0) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          messages: [`Missing required column(s): ${missingColumns.join(", ")}.`],
        },
      ],
      missingColumns,
      totalRows: rawRows.length,
    };
  }

  const seenUnique = new Set<string>();
  if (config.uniqueField?.existingValues) {
    for (const v of config.uniqueField.existingValues) {
      if (v) seenUnique.add(v.trim().toLowerCase());
    }
  }

  const validRows: T[] = [];
  const errors: CsvRowError[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      const key = k.trim();
      if (!key) continue;
      const lower = key.toLowerCase();
      if (lower === "id" || lower === "created_at" || lower === "updated_at") continue;
      if (v === null || v === undefined) continue;
      cleaned[key] = String(v).trim();
    }

    const mapped = config.mapRow(cleaned);
    const parsed = config.schema.safeParse(mapped);
    const rowMessages: string[] = [];

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path.join(".") || "row";
        rowMessages.push(`${field}: ${issue.message}`);
      }
    } else {
      const data = parsed.data;
      if (config.uniqueField) {
        const val = data[config.uniqueField.field];
        const norm = val == null ? "" : String(val).trim().toLowerCase();
        if (norm) {
          if (seenUnique.has(norm)) {
            rowMessages.push(
              `${config.uniqueField.label}: Duplicate value "${String(val)}" detected.`,
            );
          } else {
            seenUnique.add(norm);
          }
        }
      }
      if (config.referenceCheck) {
        rowMessages.push(...config.referenceCheck(data));
      }
      if (rowMessages.length === 0) {
        validRows.push(data);
        return;
      }
    }

    if (rowMessages.length > 0) {
      errors.push({ rowNumber, messages: rowMessages });
    }
  });

  return {
    validRows,
    errors,
    missingColumns: [],
    totalRows: rawRows.length,
  };
}
