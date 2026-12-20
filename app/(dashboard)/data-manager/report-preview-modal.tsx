"use client";

import { useState } from "react";
import { Download, FileDown } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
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
    <Dialog
      open={Boolean(report)}
      busy={isBuilding}
      onClose={() => {
        if (!isBuilding) onClose();
      }}
      title={report.title}
      className="max-w-4xl"
      footer={
        <>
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
        </>
      }
    >
      {report.subtitle && (
        <p className="mb-3 text-xs text-[var(--muted)]">{report.subtitle}</p>
      )}
      <div className="space-y-3">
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
          <div className="max-h-[40vh] overflow-auto">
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
    </Dialog>
  );
}
