"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Download, FileSpreadsheet } from "lucide-react";
import {
  REPORT_AGGS,
  analyzeColumn,
  buildPivot,
  downloadCsv,
  pivotMeasure,
  toCsv,
  type ReportAgg,
} from "@/lib/dataManagerAnalyze";
import type { ColumnKind } from "@/lib/dataManagerFilter";
import { logDownloadAction } from "@/app/actions/audit";
import {
  REPORT_TEMPLATES,
  resolveTemplate,
  type ResolvedTemplate,
  type TabContext,
  type TemplateId,
} from "@/lib/dataManagerReportTemplates";
import type { RowData } from "./data-manager-client";
import { ReportPreviewModal, type PreviewReport } from "./report-preview-modal";
import { ReportTemplates } from "./report-templates";

function fmtMetric(value: number): string {
  if (Number.isNaN(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function MiniStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/40 px-3 py-2.5">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
        {label}
      </p>
      <p
        className={`mt-1 truncate font-mono text-xl font-bold tabular-nums ${accent ? "text-rose-300" : "text-zinc-100"}`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

/**
 * Read-only analytics over the currently filtered rows: Range Analyzer
 * (unique counting + frequency) and Report Builder (pivot + CSV export).
 * Remounted per tab (key={activeTab}) so column indexes never go stale.
 */
export function AnalyzePanel({
  headers,
  columnKinds,
  maxCols,
  filteredRows,
  selectedTab,
  availableTabs,
  contextFor,
  onSwitchTab,
  pendingTemplateRef,
}: {
  headers: string[];
  columnKinds: ColumnKind[];
  maxCols: number;
  filteredRows: RowData[];
  selectedTab: string;
  availableTabs: string[];
  contextFor: (tab: string) => TabContext | null;
  onSwitchTab: (tab: string) => void;
  pendingTemplateRef: { current: string | null };
}) {
  const [analyzerCol, setAnalyzerCol] = useState<number | null>(null);
  const [groupBy, setGroupBy] = useState<number | null>(null);
  const [agg, setAgg] = useState<ReportAgg>("count");
  const [aggCol, setAggCol] = useState<number>(() => {
    const firstNumeric = columnKinds.findIndex((k) => k === "numeric");
    return firstNumeric === -1 ? 0 : firstNumeric;
  });
  const [preview, setPreview] = useState<PreviewReport | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const metricLabel = (a: ReportAgg, ac: number | null) => {
    const base = REPORT_AGGS.find((x) => x.value === a)?.label ?? a;
    const needsValue = REPORT_AGGS.find((x) => x.value === a)?.needsValue ?? false;
    return needsValue && ac !== null ? `${base} of ${headers[ac]}` : base;
  };

  const openPreview = (templateId: TemplateId, gb: number, a: ReportAgg, ac: number | null) => {
    const needsValue = REPORT_AGGS.find((x) => x.value === a)?.needsValue ?? false;
    const rows = buildPivot(
      filteredRows.map((r) => ({
        group: r.data[gb] ?? "",
        val: needsValue ? pivotMeasure(ac !== null ? r.data[ac] : undefined) : null,
      })),
      a,
    );
    const meta = REPORT_TEMPLATES.find((t) => t.id === templateId);
    setPreview({
      title: meta?.title ?? "Custom Report",
      subtitle: `${selectedTab} · ${filteredRows.length} filtered rows · ${today}`,
      columns: [headers[gb] ?? `Column ${gb + 1}`, metricLabel(a, ac), "Rows"],
      rows: rows.map((r) => [r.group, fmtMetric(r.value), String(r.count)]),
      summary: [
        { label: "Total rows", value: String(filteredRows.length) },
        { label: "Groups", value: String(rows.length) },
        ...(rows[0]
          ? [{ label: "Top group", value: `${rows[0].group} (${fmtMetric(rows[0].value)})` }]
          : []),
      ],
      filename: `${selectedTab}-${templateId}-${today}`,
    });
  };

  // Cross-tab template handoff: the gallery stashes the template id, the tab
  // switch remounts this panel, and the choice applies here on arrival.
  useEffect(() => {
    const id = pendingTemplateRef.current;
    if (!id) return;
    pendingTemplateRef.current = null;
    const tabs = Object.fromEntries(
      availableTabs.flatMap((t) => {
        const ctx = contextFor(t);
        return ctx ? [[t, ctx] as const] : [];
      }),
    );
    const resolved = resolveTemplate(id as TemplateId, { tabs, activeTab: selectedTab });
    if (resolved.ready && resolved.groupBy !== null) {
      setGroupBy(resolved.groupBy);
      setAgg(resolved.agg);
      setAggCol(resolved.aggCol ?? 0);
      openPreview(id as TemplateId, resolved.groupBy, resolved.agg, resolved.aggCol);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyTemplate = (resolved: ResolvedTemplate) => {
    if (!resolved.ready || resolved.groupBy === null) return;
    if (resolved.targetTab !== selectedTab) {
      pendingTemplateRef.current = resolved.id;
      onSwitchTab(resolved.targetTab);
      return;
    }
    setGroupBy(resolved.groupBy);
    setAgg(resolved.agg);
    setAggCol(resolved.aggCol ?? 0);
    openPreview(resolved.id, resolved.groupBy, resolved.agg, resolved.aggCol);
  };

  const stats = useMemo(
    () =>
      analyzerCol === null
        ? null
        : analyzeColumn(filteredRows.map((r) => r.data[analyzerCol] ?? "")),
    [filteredRows, analyzerCol],
  );

  const aggNeedsValue = REPORT_AGGS.find((a) => a.value === agg)?.needsValue ?? false;
  const reportRows = useMemo(() => {
    if (groupBy === null) return [];
    return buildPivot(
      filteredRows.map((r) => ({
        group: r.data[groupBy] ?? "",
        val: aggNeedsValue ? pivotMeasure(r.data[aggCol]) : null,
      })),
      agg,
    );
  }, [filteredRows, groupBy, agg, aggNeedsValue, aggCol]);

  const exportFiltered = () => {
    const csv = toCsv(
      headers,
      filteredRows.map((r) => Array.from({ length: maxCols }, (_, i) => r.data[i] ?? "")),
    );
    downloadCsv(`${selectedTab}-filtered-${today}`, csv);
    void logDownloadAction("csv", `${selectedTab} filtered rows`);
  };

  const exportReport = () => {
    if (groupBy === null) return;
    const metricLabel = REPORT_AGGS.find((a) => a.value === agg)?.label ?? agg;
    const csv = toCsv(
      ["Group", `${metricLabel}${aggNeedsValue ? ` of ${headers[aggCol]}` : ""}`, "Row count"],
      reportRows.map((r) => [r.group, fmtMetric(r.value), String(r.count)]),
    );
    downloadCsv(`${selectedTab}-report-${today}`, csv);
    void logDownloadAction("report-csv", `${selectedTab} grouped report`);
  };

  const panels = (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {/* Range Analyzer */}
      <section className="glass-panel hud-ring noise-overlay mesh-violet animate-rise space-y-4 p-4 md:p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-itiAccent/25 bg-itiAccent/15 text-white">
            <BarChart3 className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold tracking-tight text-zinc-100">Range Analyzer</h3>
            <p className="text-[11px] text-zinc-500">
              Computed over the {filteredRows.length} currently filtered row{filteredRows.length === 1 ? "" : "s"} in {selectedTab}
            </p>
          </div>
        </div>

        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500" htmlFor="analyzer-column">
            Column to analyze
          </label>
          <select
            id="analyzer-column"
            value={analyzerCol === null ? "" : analyzerCol}
            onChange={(e) => setAnalyzerCol(e.target.value === "" ? null : Number(e.target.value))}
            className="field-dark focus:field-dark-focus py-2"
          >
            <option value="">Select a column…</option>
            {headers.map((h, i) => (
              <option key={i} value={i}>{h}</option>
            ))}
          </select>
        </div>

        {stats === null ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-zinc-500">
            Pick a column above to see unique counts and frequency.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat label="Total rows" value={String(stats.total)} />
              <MiniStat label="Unique" value={String(stats.unique)} accent />
              <MiniStat label="Empty" value={String(stats.empty)} />
              <MiniStat
                label="Top value"
                value={stats.top[0] ? `${stats.top[0].value} (${stats.top[0].count})` : "—"}
              />
            </div>
            {stats.top.length > 0 && (
              <div className="space-y-1.5">
                {stats.top.map((t) => (
                  <div key={t.value} className="flex items-center gap-2 text-xs">
                    <span className="w-32 shrink-0 truncate text-zinc-400" title={t.value}>{t.value}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/50">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-itiAccent/70 via-itiAccent to-white transition-all duration-500"
                        style={{ width: `${Math.round((t.count / (stats.top[0]?.count || 1)) * 100)}%` }}
                      />
                    </div>
                    <span className="w-8 shrink-0 text-right font-mono tabular-nums text-zinc-300">{t.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Report Builder */}
      <section className="glass-panel hud-ring noise-overlay mesh-crimson animate-rise space-y-4 p-4 md:p-5" style={{ animationDelay: "60ms" }}>
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-itiAccent/25 bg-itiAccent/15 text-white">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold tracking-tight text-zinc-100">Report Builder</h3>
            <p className="text-[11px] text-zinc-500">
              Pivot the {filteredRows.length} filtered row{filteredRows.length === 1 ? "" : "s"} — updates live
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500" htmlFor="report-group">
              Group by
            </label>
            <select
              id="report-group"
              value={groupBy === null ? "" : groupBy}
              onChange={(e) => setGroupBy(e.target.value === "" ? null : Number(e.target.value))}
              className="field-dark focus:field-dark-focus py-2 text-xs"
            >
              <option value="">Select…</option>
              {headers.map((h, i) => (
                <option key={i} value={i}>{h}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500" htmlFor="report-agg">
              Calculate
            </label>
            <select
              id="report-agg"
              value={agg}
              onChange={(e) => setAgg(e.target.value as ReportAgg)}
              className="field-dark focus:field-dark-focus py-2 text-xs"
            >
              {REPORT_AGGS.map((a) => (
                <option key={a.value} value={a.value}>{a.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500" htmlFor="report-value">
              Value column
            </label>
            <select
              id="report-value"
              value={aggCol}
              onChange={(e) => setAggCol(Number(e.target.value))}
              disabled={!aggNeedsValue}
              className="field-dark focus:field-dark-focus py-2 text-xs disabled:opacity-40"
            >
              {headers.map((h, i) => (
                <option key={i} value={i}>{h}{columnKinds[i] === "numeric" ? " · 123" : ""}</option>
              ))}
            </select>
          </div>
        </div>

        {groupBy === null ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-zinc-500">
            Choose a Group-by column to generate the report.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-white/[0.07]">
            <div className="max-h-64 overflow-auto">
              <table className="table-shell text-left">
                <thead className="sticky top-0 z-10 bg-black/60 text-[11px] uppercase text-zinc-500 backdrop-blur-xl">
                  <tr>
                    <th className="bg-black/60 px-3 py-2 font-semibold">{headers[groupBy]}</th>
                    <th className="bg-black/60 px-3 py-2 text-right font-semibold text-rose-300">
                      {REPORT_AGGS.find((a) => a.value === agg)?.label}
                    </th>
                    <th className="bg-black/60 px-3 py-2 text-right font-semibold">Rows</th>
                  </tr>
                </thead>
                <tbody>
                  {reportRows.map((r) => (
                    <tr key={r.group} className="border-b border-white/[0.05] last:border-0 hover:bg-white/[0.03]">
                      <td className="px-3 py-2 text-zinc-200" title={r.group}>
                        <span className="block max-w-[220px] truncate">{r.group}</span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-100">{fmtMetric(r.value)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-500">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={exportFiltered}
            disabled={filteredRows.length === 0}
            className="btn-ghost-dark h-9 px-4 text-xs disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export filtered rows CSV
          </button>
          <button
            type="button"
            onClick={exportReport}
            disabled={groupBy === null || reportRows.length === 0}
            className="btn-ghost-dark h-9 px-4 text-xs disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export report CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (groupBy !== null) openPreview("custom", groupBy, agg, aggNeedsValue ? aggCol : null);
            }}
            disabled={groupBy === null || reportRows.length === 0}
            className="btn-blood h-9 px-4 text-xs disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Preview & PDF
          </button>
        </div>
      </section>
    </div>
  );

  return (
    <>
      {panels}
      <ReportTemplates
        activeTab={selectedTab}
        availableTabs={availableTabs}
        contextFor={contextFor}
        onSelect={applyTemplate}
      />
      <ReportPreviewModal report={preview} onClose={() => setPreview(null)} />
    </>
  );
}
