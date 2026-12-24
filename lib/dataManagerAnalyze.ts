/**
 * Range Analyzer + Report Builder math for the Data Manager.
 *
 * Pure functions over already-filtered in-memory rows: unique counting
 * (=COUNTUNIQUE semantics — blanks excluded), frequency ranking, pivot
 * aggregation, and RFC-4180-ish CSV serialization.
 */

export type AnalyzerStats = {
  total: number;
  /** Distinct non-blank values (=COUNTUNIQUE equivalent). */
  unique: number;
  empty: number;
  top: { value: string; count: number }[];
};

export function analyzeColumn(cells: string[], topN = 5): AnalyzerStats {
  const counts = new Map<string, number>();
  let empty = 0;
  for (const raw of cells) {
    const cell = String(raw ?? "").trim();
    if (cell === "") {
      empty += 1;
      continue;
    }
    counts.set(cell, (counts.get(cell) ?? 0) + 1);
  }
  const top = [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, Math.max(topN, 0));
  return { total: cells.length, unique: counts.size, empty, top };
}

export type ReportAgg = "count" | "sum" | "average" | "min" | "max";

export const REPORT_AGGS: { value: ReportAgg; label: string; needsValue: boolean }[] = [
  { value: "count", label: "Count of rows", needsValue: false },
  { value: "sum", label: "Sum", needsValue: true },
  { value: "average", label: "Average", needsValue: true },
  { value: "min", label: "Minimum", needsValue: true },
  { value: "max", label: "Maximum", needsValue: true },
];

export type PivotCell = { group: string; val: number | null };
export type ReportRow = { group: string; value: number; count: number };

export const BLANK_GROUP_LABEL = "(blank)";

function parseMeasure(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** Groups rows by raw group value (blank → "(blank)"), aggregates, sorts metric desc. */
export function buildPivot(cells: PivotCell[], agg: ReportAgg): ReportRow[] {
  const groups = new Map<string, number[]>();
  const counts = new Map<string, number>();
  for (const { group, val } of cells) {
    const key = group.trim() === "" ? BLANK_GROUP_LABEL : group;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (typeof val === "number" && Number.isFinite(val)) {
      const list = groups.get(key) ?? [];
      list.push(val);
      groups.set(key, list);
    }
  }
  const rows: ReportRow[] = [...counts.entries()].map(([group, count]) => {
    const nums = groups.get(group) ?? [];
    let value: number;
    switch (agg) {
      case "count":
        value = count;
        break;
      case "sum":
        value = nums.reduce((a, b) => a + b, 0);
        break;
      case "average":
        value = nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : NaN;
        break;
      case "min": {
        if (nums.length === 0) {
          value = NaN;
        } else {
          let m = nums[0];
          for (let i = 1; i < nums.length; i++) if (nums[i] < m) m = nums[i];
          value = m;
        }
        break;
      }
      case "max": {
        if (nums.length === 0) {
          value = NaN;
        } else {
          let m = nums[0];
          for (let i = 1; i < nums.length; i++) if (nums[i] > m) m = nums[i];
          value = m;
        }
        break;
      }
    }
    return { group, value, count };
  });
  // NaN (no numeric cells) sinks; "(blank)" pins last on ties.
  return rows.sort((a, b) => {
    const av = Number.isNaN(a.value) ? -Infinity : a.value;
    const bv = Number.isNaN(b.value) ? -Infinity : b.value;
    if (bv !== av) return bv - av;
    if (a.group === BLANK_GROUP_LABEL) return 1;
    if (b.group === BLANK_GROUP_LABEL) return -1;
    return a.group.localeCompare(b.group);
  });
}

/** Parses a raw cell for pivot math (null when not a measure). */
export function pivotMeasure(cell: string | undefined): number | null {
  return parseMeasure(String(cell ?? ""));
}

function neutralizeCsvFormula(cell: string): string {
  const stripped = cell.replace(/^[\s\u0000-\u001F\uFEFF\u200B]+/, "");
  if (/^[=+@\t\r\n]/.test(cell) || /^[=+@]/.test(stripped)) return `'${cell}`;
  if (stripped.startsWith("-") && !/^-\d+(\.\d+)?$/.test(stripped)) return `'${cell}`;
  return cell;
}

function escapeCsvCell(cell: string): string {
  const safe = neutralizeCsvFormula(cell);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Serializes headers + rows to CSV (CRLF line endings). */
export function toCsv(headers: string[], rows: string[][]): string {
  if (headers.length === 0 && rows.length === 0) return "";
  const lines = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(","));
  return lines.join("\r\n");
}

/** Triggers a client-side file download (DOM — call from event handlers). */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
