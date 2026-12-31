import Papa from "papaparse";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";
import { bulkInsert } from "@/lib/data-hooks";
import {
  buildSafeCsvRows,
  validateCsvImport,
  type CsvColumnDef,
  type CsvRowError,
  type CsvValidationConfig,
} from "@/lib/csv-tools";

export type ColumnDef<T> = CsvColumnDef<T>;
export type { CsvRowError, CsvValidationConfig };

export function exportCsv<T extends Record<string, any>>(
  filename: string,
  rows: T[],
  columns: ColumnDef<T>[],
) {
  const safeData = buildSafeCsvRows(rows, columns);
  const csv = Papa.unparse(safeData);
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${filename}.csv`);
}

export function exportPdf<T extends Record<string, any>>(
  title: string,
  rows: T[],
  columns: ColumnDef<T>[],
  options?: { subtitle?: string },
) {
  const doc = new jsPDF({ orientation: "landscape" });
  const now = new Date().toLocaleString();
  doc.setFontSize(16);
  doc.text("TransitOps", 14, 15);
  doc.setFontSize(11);
  doc.text(title, 14, 22);
  doc.setFontSize(8);
  doc.setTextColor(120);
  const metaLine = [
    `Generated ${now}`,
    `${rows.length} record(s)`,
    options?.subtitle,
  ]
    .filter(Boolean)
    .join(" · ");
  doc.text(metaLine, 14, 27);
  doc.setTextColor(0);
  autoTable(doc, {
    head: [columns.map((c) => c.label)],
    body: rows.map((r) =>
      columns.map((c) => String(c.format ? c.format(r[c.key], r) : (r[c.key] ?? ""))),
    ),
    startY: 32,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [23, 23, 23], textColor: 255 },
    alternateRowStyles: { fillColor: [245, 244, 240] },
  });
  doc.save(`${title.replace(/\s+/g, "_").toLowerCase()}.pdf`);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface CsvImportOutcome {
  inserted: number;
  failed: number;
  errors: CsvRowError[];
}

export async function importCsvValidated<T extends Record<string, unknown>>(
  table: string,
  file: File,
  config: CsvValidationConfig<T>,
  customInsert?: (rows: T[]) => Promise<{ inserted: number; failed: number }>,
): Promise<CsvImportOutcome> {
  if (!file.name.toLowerCase().endsWith(".csv") && !file.type.includes("csv")) {
    const err = { rowNumber: 1, messages: ["Invalid file type. Please upload a .csv file."] };
    toast.error(err.messages[0]);
    return { inserted: 0, failed: 1, errors: [err] };
  }

  return new Promise((resolve) => {
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (result) => {
        const headers = result.meta.fields ?? [];
        const validation = validateCsvImport(headers, result.data ?? [], config);

        if (validation.missingColumns.length > 0) {
          toast.error(`Missing required CSV column(s): ${validation.missingColumns.join(", ")}.`);
          resolve({ inserted: 0, failed: validation.totalRows, errors: validation.errors });
          return;
        }

        if (validation.validRows.length === 0) {
          const preview = validation.errors
            .slice(0, 2)
            .map((e) => `Row ${e.rowNumber}: ${e.messages[0]}`)
            .join(" | ");
          toast.error(
            preview
              ? `No valid rows imported. ${preview}`
              : "No valid data rows found in CSV file.",
          );
          resolve({ inserted: 0, failed: validation.errors.length, errors: validation.errors });
          return;
        }

        const insertFn = customInsert ?? ((rows: T[]) => bulkInsert(table, rows));
        const { inserted, failed } = await insertFn(validation.validRows);
        const rejectedCount = validation.errors.length + failed;

        if (inserted > 0 && rejectedCount === 0) {
          toast.success(`Imported ${inserted} valid row(s) into ${table}.`);
        } else if (inserted > 0) {
          toast.warning(
            `Imported ${inserted} row(s), rejected ${rejectedCount} invalid row(s). Review error details.`,
          );
        } else {
          toast.error(`Import failed — ${rejectedCount} row(s) rejected.`);
        }

        resolve({
          inserted,
          failed: rejectedCount,
          errors: validation.errors,
        });
      },
      error: (err) => {
        const rowErr = { rowNumber: 1, messages: [`CSV parse error: ${err.message}`] };
        toast.error(rowErr.messages[0]);
        resolve({ inserted: 0, failed: 1, errors: [rowErr] });
      },
    });
  });
}
