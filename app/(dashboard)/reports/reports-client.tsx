"use client";

import { useMemo, useState } from "react";
import type { CareerApplication } from "@/lib/studentCareer";
import { acceptanceRateBy, performanceBreakdown, type ReportDimension } from "@/lib/studentReports";
import { ExcelExportButton } from "@/components/ui/excel-export-button";

const DIMENSIONS: { value: ReportDimension; label: string }[] = [
  { value: "university", label: "University" },
  { value: "college", label: "College (university)" },
  { value: "faculty", label: "Faculty" },
  { value: "course", label: "Course" },
];

export function ReportsClient({ applications, loadError = false }: { applications: CareerApplication[]; loadError?: boolean }) {
  const [dimension, setDimension] = useState<ReportDimension>("university");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter((a) =>
      [a.name, a.university, a.faculty, a.course].some((v) => String(v ?? "").toLowerCase().includes(q)),
    );
  }, [applications, query]);

  const acceptance = useMemo(() => acceptanceRateBy(filtered, dimension), [filtered, dimension]);
  const performance = useMemo(() => performanceBreakdown(filtered, dimension), [filtered, dimension]);

  // Filtered raw list (export any list).
  const rawRows = filtered.map((a) => [a.name, a.course, a.university, a.faculty, a.interviewStatus, a.round, a.finalStatus, a.timestamp]);

  return (
    <div className="space-y-5">
      {loadError && <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">Failed to load reports. Retry.</p>}

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
        <label className="text-xs text-zinc-400">
          Break down by
          <select value={dimension} onChange={(e) => setDimension(e.target.value as ReportDimension)} className="field-dark mt-1 block w-48 py-1.5">
            {DIMENSIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter…" className="field-dark w-56 py-1.5" />
        <p className="ms-auto text-xs text-zinc-500">{filtered.length} of {applications.length}</p>
      </div>

      {/* Acceptance rates */}
      <section className="glass-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Acceptance rates</h2>
          <ExcelExportButton label="Export" filename={`acceptance-by-${dimension}`} sheetName="Acceptance" headers={["Group", "Total", "Accepted", "Rate %"]} rows={acceptance.map((g) => [g.group, g.total, g.accepted, g.rate])} />
        </div>
        <p className="mt-1 text-xs text-zinc-500">Share of applicants whose interview status is Pass / Approved.</p>
        <Table headers={["Group", "Total", "Accepted", "Rate %"]} rows={acceptance.map((g) => [g.group, g.total, g.accepted, g.rate])} />
      </section>

      {/* Performance breakdown */}
      <section className="glass-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Performance breakdown</h2>
          <ExcelExportButton label="Export" filename={`performance-by-${dimension}`} sheetName="Performance" headers={["Group", "Total", "Passed", "Failed", "Pending", "Pass %"]} rows={performance.map((g) => [g.group, g.total, g.passed, g.failed, g.pending, g.rate])} />
        </div>
        <p className="mt-1 text-xs text-zinc-500">Final status: passed / failed / pending per group.</p>
        <Table headers={["Group", "Total", "Passed", "Failed", "Pending", "Pass %"]} rows={performance.map((g) => [g.group, g.total, g.passed, g.failed, g.pending, g.rate])} />
      </section>

      {/* Full list */}
      <section className="glass-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Applicants</h2>
          <ExcelExportButton label="Export" filename="applicants-filtered" sheetName="Applicants" headers={["Name", "Course", "University", "Faculty", "Interview", "Round", "Final", "Timestamp"]} rows={rawRows} />
        </div>
        <Table headers={["Name", "Course", "University", "Faculty", "Interview", "Round", "Final", "Timestamp"]} rows={rawRows} />
      </section>
    </div>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: unknown[][] }) {
  if (rows.length === 0) return <p className="mt-3 text-sm text-zinc-500">No data</p>;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-zinc-500"><tr>{headers.map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-white/[0.05]">
              {r.map((c, j) => <td key={j} className="p-2 text-zinc-300">{String(c ?? "")}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
