"use client";

import { useState } from "react";
import { Download, FileDown, X } from "lucide-react";
import { downloadCsv, toCsv } from "@/lib/dataManagerAnalyze";

export type PreviewReport = {
  title: string;
  subtitle: string;
  columns: string[];
  rows: string[][];
  summary: { label: string; value: string }[];
  filename: string;
};

/**
 * Print-ready preview of a generated report with one-click PDF (branded,
 * via jspdf — dynamically imported so it never enters the SSR bundle) and
 * CSV downloads.
 */
export function ReportPreviewModal({
  report,
  onClose,
}: {
  report: PreviewReport | null;
  onClose: () => void;
}) {
  const [isBuilding, setIsBuilding] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  if (!report) return null;

  const downloadPdf = async () => {
    setIsBuilding(true);
    setPdfError(null);
    try {
      const { buildReportPdf } = await import("@/lib/dataManagerPdf");
      const doc = buildReportPdf({
        title: report.title,
        subtitle: report.subtitle,
        columns: report.columns,
        rows: report.rows,
        summary: report.summary,
      });
      doc.save(report.filename.endsWith(".pdf") ? report.filename : `${report.filename}.pdf`);
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : "Failed to build the PDF.");
    } finally {
      setIsBuilding(false);
    }
  };

  const downloadCsvFile = () => {
    downloadCsv(report.filename, toCsv(report.columns, report.rows));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-4">
      <div className="glass-panel hud-ring noise-overlay mesh-ghost flex max-h-[92dvh] w-full max-w-2xl animate-pop flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-black/40 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-zinc-100">{report.title}</h3>
            <p className="truncate text-[11px] text-zinc-500">{report.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="shrink-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {report.summary.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {report.summary.map((s) => (
                <div key={s.label} className="rounded-xl border border-white/[0.07] bg-black/40 px-3 py-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                    {s.label}
                  </p>
                  <p className="mt-1 truncate font-mono text-base font-bold tabular-nums text-zinc-100" title={s.value}>
                    {s.value}
                  </p>
                </div>
              ))}
            </div>
          )}
          <div className="overflow-hidden rounded-xl border border-white/[0.07]">
            <div className="max-h-[40vh] overflow-y-auto">
              <table className="table-shell text-left">
                <thead className="sticky top-0 z-10 bg-black/60 text-[11px] uppercase text-zinc-500 backdrop-blur-xl">
                  <tr>
                    {report.columns.map((c) => (
                      <th key={c} className="bg-black/60 px-3 py-2 font-semibold">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.slice(0, 50).map((r, i) => (
                    <tr key={i} className="border-b border-white/[0.05] last:border-0">
                      {r.map((cell, j) => (
                        <td key={j} className={`px-3 py-2 ${j === 0 ? "text-zinc-200" : "text-right font-mono tabular-nums text-zinc-300"}`}>
                          <span className="block max-w-[280px] truncate" title={cell}>{cell}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {report.rows.length > 50 && (
              <p className="border-t border-white/[0.06] bg-black/40 px-3 py-2 text-center text-[11px] text-zinc-500">
                Preview shows 50 of {report.rows.length} rows — the PDF and CSV contain all rows.
              </p>
            )}
          </div>
          {pdfError && (
            <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 animate-pop">
              {pdfError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-white/[0.06] bg-black/40 p-4">
          <button type="button" onClick={downloadCsvFile} className="btn-ghost-dark h-9 px-4 text-xs">
            <FileDown className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={downloadPdf}
            disabled={isBuilding}
            className="btn-blood h-9 px-5 text-xs disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> {isBuilding ? "Building…" : "Download PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}
