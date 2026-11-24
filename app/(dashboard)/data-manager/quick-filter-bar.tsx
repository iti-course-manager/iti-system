"use client";

import { analyzeColumn } from "@/lib/dataManagerAnalyze";
import { uniqueColumnValues, type ColumnFilter } from "@/lib/dataManagerFilter";
import {
  QUICK_DIMENSIONS,
  quickSelectionFor,
  type DimensionMatch,
} from "@/lib/dataManagerQuickFilter";
import type { RowData } from "./data-manager-client";

/**
 * Interview-style quick filters: labeled dropdowns auto-mapped from header
 * names plus a live status tally over the filtered rows. Every selection
 * writes into the shared columnFilters array — no parallel filter universe.
 */
export function QuickFilterBar({
  dimensions,
  dataRows,
  filteredRows,
  columnFilters,
  onDimensionChange,
}: {
  dimensions: DimensionMatch[];
  dataRows: RowData[];
  filteredRows: RowData[];
  columnFilters: ColumnFilter[];
  onDimensionChange: (col: number, selected: string[]) => void;
}) {
  if (dimensions.length === 0) return null;

  const statusDim = dimensions.find((d) => d.dimension === "status");
  const tallies =
    statusDim !== undefined
      ? analyzeColumn(
          filteredRows.map((r) => r.data[statusDim.col] ?? ""),
          6,
        ).top
      : [];

  return (
    <div className="glass-panel hud-ring noise-overlay mesh-ghost space-y-3 p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {dimensions.map((dim) => {
          const label = QUICK_DIMENSIONS.find((d) => d.value === dim.dimension)?.label ?? dim.dimension;
          const options = uniqueColumnValues(dataRows, dim.col, 200);
          const selection = quickSelectionFor(columnFilters, dim.col);
          const value = selection.length === 1 ? selection[0] : selection.length === 0 ? "" : "__multi";
          return (
            <div key={dim.dimension} className="flex flex-col">
              <label
                className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500"
                htmlFor={`quick-filter-${dim.dimension}`}
              >
                {label}
              </label>
              <select
                id={`quick-filter-${dim.dimension}`}
                value={value}
                onChange={(e) =>
                  onDimensionChange(dim.col, e.target.value === "" || e.target.value === "__multi" ? [] : [e.target.value])
                }
                className="field-dark focus:field-dark-focus py-1.5 text-xs"
              >
                <option value="">All {label}s</option>
                {value === "__multi" && (
                  <option value="__multi" disabled>
                    {selection.length} selected (custom)
                  </option>
                )}
                {options.map((v) => (
                  <option key={v} value={v}>{v === "" ? "(blank)" : v}</option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
      {tallies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5" aria-live="polite">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {statusDim?.header}:
          </span>
          {tallies.map((t) => (
            <span
              key={t.value}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-300"
            >
              <span className="max-w-[140px] truncate" title={t.value}>{t.value}</span>
              <span className="rounded-md bg-itiAccent/25 px-1.5 py-0.5 font-mono tabular-nums text-white">
                {t.count}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
