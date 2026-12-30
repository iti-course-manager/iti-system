"use client";

import { buildSpreadsheetML, toExcelFilename } from "@/lib/excelExport";
import { logDownloadAction } from "@/app/actions/audit";

/** Reusable: export ANY list to Excel (.xls SpreadsheetML; no external lib). */
export function ExcelExportButton({
  label = "Export to Excel",
  filename,
  sheetName = "Sheet1",
  headers,
  rows,
  className,
}: {
  label?: string;
  filename: string;
  sheetName?: string;
  headers: string[];
  rows: unknown[][];
  className?: string;
}) {
  const onClick = () => {
    const xml = buildSpreadsheetML(headers, rows, sheetName);
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = toExcelFilename(filename);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    // Audit who downloaded what (best-effort, never blocks the file).
    void logDownloadAction("excel", filename, { rowCount: rows.length, sheetName });
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={className ?? "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"}
    >
      ⬇ {label}
    </button>
  );
}
