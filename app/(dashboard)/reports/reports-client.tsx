"use client";

import { useMemo, useState } from "react";
import type { CareerApplication } from "@/lib/studentCareer";
import { acceptanceRateBy, performanceBreakdown, type ReportDimension } from "@/lib/studentReports";
import { ExcelExportButton } from "@/components/ui/excel-export-button";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";

const DIMENSIONS: { value: ReportDimension; label: string }[] = [
  { value: "university", label: "University" },
  { value: "college", label: "College (university)" },
  { value: "faculty", label: "Faculty" },
  { value: "course", label: "Course" },
];

export function ReportsClient({
  applications,
  loadError = false,
  canExport = true,
}: {
  applications: CareerApplication[];
  loadError?: boolean;
  canExport?: boolean;
  canExportPii?: boolean;
}) {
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

  const buildAnalyticsReport = (): EntityReportSpec => ({
    filename: `program-analytics-${dimension}`,
    category: "Program Analytics Report",
    title: "Reports & Program Analytics",
    subtitle: `Breakdown by ${DIMENSIONS.find((d) => d.value === dimension)?.label ?? dimension}${query.trim() ? ` · Filter: "${query.trim()}"` : ""}`,
    kpis: [
      { label: "Total Records", value: String(applications.length) },
      { label: "Filtered", value: String(filtered.length) },
      { label: "Groups", value: String(acceptance.length) },
    ],
    tables: [
      {
        title: `Acceptance Rates by ${dimension} (${acceptance.length})`,
        headers: ["Group", "Total", "Accepted", "Rate %"],
        rows: acceptance.map((g) => [g.group, String(g.total), String(g.accepted), `${g.rate}%`]),
      },
      {
        title: `Performance Breakdown by ${dimension} (${performance.length})`,
        headers: ["Group", "Total", "Passed", "Failed", "Pending", "Pass %"],
        rows: performance.map((g) => [
          g.group,
          String(g.total),
          String(g.passed),
          String(g.failed),
          String(g.pending),
          `${g.rate}%`,
        ]),
      },
      {
        title:
          filtered.length > 500
            ? `Filtered Applicants (Top 500 of ${filtered.length})`
            : `Filtered Applicants (${filtered.length})`,
        headers: ["Name", "Course", "University", "Faculty", "Interview", "Round", "Final", "Timestamp"],
        rows: rawRows.slice(0, 500).map((r) => r.map((c) => String(c ?? ""))),
      },
    ],
  });

  return (
    <div className="space-y-5">
      <div className="glass-panel hud-brackets mesh-crimson p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              ANALYTICS &amp; REPORTING // ENGINE
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
              Reports &amp; Program Analytics
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Slice acceptance and completion metrics by university, college, faculty, or course.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-[var(--text)]">{applications.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Total</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-[var(--telemetry)]">{filtered.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Filtered</p>
              </div>
            </div>
            {canExport && <EntityReportMenu label="Full Analytics Report" buildSpec={buildAnalyticsReport} />}
          </div>
        </div>
      </div>

      {loadError && <p role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300">Failed to load reports. Retry.</p>}

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
        <label className="text-xs text-zinc-400">
          Break down by
          <select value={dimension} onChange={(e) => setDimension(e.target.value as ReportDimension)} className="field-dark mt-1 block w-48 py-1.5">
            {DIMENSIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
        <input aria-label="Filter applicants" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter…" className="field-dark w-56 py-1.5" />
        <p className="ms-auto text-xs text-zinc-500">{filtered.length} of {applications.length}</p>
      </div>

      {/* Acceptance rates */}
      <section className="glass-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Acceptance rates</h2>
          {canExport && <ExcelExportButton label="Export" filename={`acceptance-by-${dimension}`} sheetName="Acceptance" headers={["Group", "Total", "Accepted", "Rate %"]} rows={acceptance.map((g) => [g.group, g.total, g.accepted, g.rate])} />}
        </div>
        <p className="mt-1 text-xs text-zinc-500">Share of applicants whose interview status is Pass / Approved.</p>
        <Table headers={["Group", "Total", "Accepted", "Rate %"]} rows={acceptance.map((g) => [g.group, g.total, g.accepted, g.rate])} />
      </section>

      {/* Performance breakdown */}
      <section className="glass-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Performance breakdown</h2>
          {canExport && <ExcelExportButton label="Export" filename={`performance-by-${dimension}`} sheetName="Performance" headers={["Group", "Total", "Passed", "Failed", "Pending", "Pass %"]} rows={performance.map((g) => [g.group, g.total, g.passed, g.failed, g.pending, g.rate])} />}
        </div>
        <p className="mt-1 text-xs text-zinc-500">Final status: passed / failed / pending per group.</p>
        <Table headers={["Group", "Total", "Passed", "Failed", "Pending", "Pass %"]} rows={performance.map((g) => [g.group, g.total, g.passed, g.failed, g.pending, g.rate])} />
      </section>

      {/* Full list */}
      <section className="glass-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Applicants</h2>
          {canExport && <ExcelExportButton label="Export" filename="applicants-filtered" sheetName="Applicants" headers={["Name", "Course", "University", "Faculty", "Interview", "Round", "Final", "Timestamp"]} rows={rawRows} />}
        </div>
        {rawRows.length > 100 && (
          <p className="mt-1 text-xs text-[var(--muted)]">
            Showing first 100 of {rawRows.length} matching rows{canExport ? " — use Export for the full dataset." : "."}
          </p>
        )}
        <Table headers={["Name", "Course", "University", "Faculty", "Interview", "Round", "Final", "Timestamp"]} rows={rawRows.slice(0, 100)} />
      </section>
    </div>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: unknown[][] }) {
  if (rows.length === 0) return <p className="mt-3 text-sm text-[var(--muted)]">No data</p>;
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
      <table className="table-shell text-left">
        <thead className="border-b border-[var(--border-subtle)] bg-[var(--panel-solid)]/95 text-xs uppercase text-[var(--muted)]">
          <tr>{headers.map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="row-glow border-b border-[var(--border-subtle)] last:border-0">
              {r.map((c, j) => <td key={j} className="px-3 py-2.5 text-[var(--text)]">{String(c ?? "")}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
