import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Download, Upload, FileText, Search, X, AlertTriangle } from "lucide-react";
import {
  exportCsv,
  exportPdf,
  importCsvValidated,
  type ColumnDef,
  type CsvRowError,
  type CsvValidationConfig,
} from "@/lib/data-tools";

export type FilterDef = {
  name: string;
  label: string;
  options: { label: string; value: string }[];
};

export function DataToolbar<
  T extends Record<string, any>,
  TImport extends Record<string, unknown> = Record<string, unknown>,
>({
  search,
  onSearch,
  searchPlaceholder = "Search…",
  filters = [],
  filterValues = {},
  onFilterChange,
  rows,
  columns,
  exportName,
  exportSubtitle,
  importTable,
  importConfig,
  customImportInsert,
  canImport,
  onImportDone,
  extra,
}: {
  search: string;
  onSearch: (v: string) => void;
  searchPlaceholder?: string;
  filters?: FilterDef[];
  filterValues?: Record<string, string>;
  onFilterChange?: (name: string, value: string) => void;
  rows: T[];
  columns: ColumnDef<T>[];
  exportName: string;
  exportSubtitle?: string;
  importTable?: string;
  importConfig?: CsvValidationConfig<TImport>;
  customImportInsert?: (rows: TImport[]) => Promise<{ inserted: number; failed: number }>;
  canImport?: boolean;
  onImportDone?: () => void;
  extra?: ReactNode;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importErrors, setImportErrors] = useState<CsvRowError[]>([]);
  const [lastSummary, setLastSummary] = useState<{ inserted: number; failed: number } | null>(null);
  const [errorDialogOpen, setErrorDialogOpen] = useState(false);

  const hasFilters = filters.length > 0;
  const activeFilters = Object.values(filterValues).filter((v) => v && v !== "all").length;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 px-3 h-9 rounded-md border border-line bg-background min-w-[180px] flex-1 max-w-sm">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="bg-transparent text-sm flex-1 min-w-0 outline-none placeholder:text-muted-foreground"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearch("")}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {hasFilters &&
          filters.map((f) => (
            <Select
              key={f.name}
              value={filterValues[f.name] ?? "all"}
              onValueChange={(v) => onFilterChange?.(f.name, v)}
            >
              <SelectTrigger className="h-9 w-[140px] sm:w-[150px] text-sm">
                <SelectValue placeholder={f.label} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All {f.label.toLowerCase()}</SelectItem>
                {f.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}

        {activeFilters > 0 && (
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {rows.length} match{rows.length === 1 ? "" : "es"}
          </span>
        )}

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {extra}
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportCsv(exportName, rows, columns)}
            className="gap-1.5"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportPdf(exportName, rows, columns, { subtitle: exportSubtitle })}
            className="gap-1.5"
          >
            <FileText className="h-3.5 w-3.5" /> PDF
          </Button>
          {importTable && importConfig && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const outcome = await importCsvValidated(
                    importTable,
                    f,
                    importConfig,
                    customImportInsert,
                  );
                  if (fileRef.current) fileRef.current.value = "";
                  setLastSummary({ inserted: outcome.inserted, failed: outcome.failed });
                  setImportErrors(outcome.errors);
                  if (outcome.errors.length > 0) {
                    setErrorDialogOpen(true);
                  }
                  onImportDone?.();
                }}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!canImport}
                onClick={() => fileRef.current?.click()}
                className="gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" /> Import
              </Button>
            </>
          )}
        </div>
      </div>

      <Dialog open={errorDialogOpen} onOpenChange={setErrorDialogOpen}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-accent" />
              CSV Import Validation Report
            </DialogTitle>
            <DialogDescription>
              {lastSummary
                ? `Imported ${lastSummary.inserted} valid row(s). Rejected ${lastSummary.failed} row(s).`
                : "Review row-level validation errors below."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 mt-2">
            {importErrors.slice(0, 50).map((err, i) => (
              <div
                key={`${err.rowNumber}-${i}`}
                className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs"
              >
                <div className="font-mono font-medium text-destructive mb-1">
                  Row {err.rowNumber}
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-foreground">
                  {err.messages.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            ))}
            {importErrors.length > 50 && (
              <p className="text-xs text-muted-foreground">
                Showing first 50 of {importErrors.length} error rows.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
