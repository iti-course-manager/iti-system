/**
 * Spreadsheet-style per-column filters for the Data Manager.
 *
 * Pure, UI-agnostic helpers: each column carries one condition, columns
 * combine with AND, and value-less conditions (empty / not empty) are always
 * active. The client renders header popovers + chips on top of these.
 */

export type ColumnFilterOp =
  | "contains"
  | "notContains"
  | "equals"
  | "startsWith"
  | "endsWith"
  | "gt"
  | "lt"
  | "numEquals"
  | "after"
  | "before"
  | "on"
  | "in"
  | "empty"
  | "notEmpty";

export type ColumnFilter = {
  col: number;
  op: ColumnFilterOp;
  value: string;
  /** Include-list for the "in" op (exact raw-cell membership). */
  values?: string[];
};

/** Column kind driving which conditions the popover offers. */
export type ColumnKind = "text" | "numeric" | "categorical" | "date";

export const COLUMN_FILTER_OPS: { value: ColumnFilterOp; label: string; needsValue: boolean; kinds: ColumnKind[] }[] = [
  { value: "contains", label: "Text contains", needsValue: true, kinds: ["text", "numeric"] },
  { value: "notContains", label: "Does not contain", needsValue: true, kinds: ["text"] },
  { value: "equals", label: "Text is exactly", needsValue: true, kinds: ["text"] },
  { value: "startsWith", label: "Starts with", needsValue: true, kinds: ["text"] },
  { value: "endsWith", label: "Ends with", needsValue: true, kinds: ["text"] },
  { value: "gt", label: "Greater than", needsValue: true, kinds: ["numeric"] },
  { value: "lt", label: "Less than", needsValue: true, kinds: ["numeric"] },
  { value: "numEquals", label: "Equals", needsValue: true, kinds: ["numeric"] },
  { value: "after", label: "On or after", needsValue: true, kinds: ["date"] },
  { value: "before", label: "On or before", needsValue: true, kinds: ["date"] },
  { value: "on", label: "Is on", needsValue: true, kinds: ["date"] },
  { value: "empty", label: "Is empty", needsValue: false, kinds: ["text", "numeric", "categorical", "date"] },
  { value: "notEmpty", label: "Is not empty", needsValue: false, kinds: ["text", "numeric", "categorical", "date"] },
];

export function opsForKind(kind: ColumnKind): typeof COLUMN_FILTER_OPS {
  return COLUMN_FILTER_OPS.filter((o) => o.kinds.includes(kind));
}

export function columnFilterOpLabel(op: ColumnFilterOp): string {
  return COLUMN_FILTER_OPS.find((o) => o.value === op)?.label ?? op;
}

/** A filter with a blank value is a no-op (except empty/notEmpty/in). */
export function isColumnFilterActive(filter: ColumnFilter): boolean {
  if (filter.op === "empty" || filter.op === "notEmpty" || filter.op === "in") return true;
  return filter.value.trim() !== "";
}

function parseMeasure(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Tolerant cell-date parser (UTC): ISO first, then DD/MM/YYYY (project
 * locale), then MM/DD/YYYY fallback for impossible DD/MM (e.g. 1/27/2026),
 * optional trailing time. Bare years and free text return null.
 */
export function parseCellDate(text: string): Date | null {
  const trimmed = String(text ?? "").trim();
  if (trimmed === "") return null;

  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (!validDate(y, m, d)) return null;
    return new Date(Date.UTC(y, m - 1, d, Number(iso[4] || 0), Number(iso[5] || 0), Number(iso[6] || 0)));
  }

  const slashed = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (slashed) {
    const a = Number(slashed[1]);
    const b = Number(slashed[2]);
    const y = Number(slashed[3]);
    const hh = Number(slashed[4] || 0);
    const mm = Number(slashed[5] || 0);
    const ss = Number(slashed[6] || 0);
    if (hh > 23 || mm > 59 || ss > 59) return null;
    // DD/MM first (project locale); fall back to MM/DD when impossible.
    if (validDate(y, b, a)) return new Date(Date.UTC(y, b - 1, a, hh, mm, ss));
    if (validDate(y, a, b)) return new Date(Date.UTC(y, a - 1, b, hh, mm, ss));
    return null;
  }

  return null;
}

function startOfDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Parse an op value (YYYY-MM-DD from <input type="date">) as UTC midnight. */
function parseOpDay(value: string): number | null {
  const m = String(value ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!validDate(y, mo, d)) return null;
  return Date.UTC(y, mo - 1, d);
}

export function matchesColumnFilter(cell: string | undefined, filter: ColumnFilter): boolean {
  const text = String(cell ?? "");
  const query = filter.value.trim().toLowerCase();
  switch (filter.op) {
    case "empty":
      return text.trim() === "";
    case "notEmpty":
      return text.trim() !== "";
    case "in":
      return (filter.values ?? []).includes(text);
    case "equals":
      return text.trim().toLowerCase() === query;
    case "notContains":
      return !text.toLowerCase().includes(query);
    case "startsWith":
      return text.toLowerCase().startsWith(query);
    case "endsWith":
      return text.toLowerCase().endsWith(query);
    case "gt":
    case "lt":
    case "numEquals": {
      const cellNum = parseMeasure(text);
      const queryNum = parseMeasure(filter.value);
      if (cellNum === null || queryNum === null) return false;
      if (filter.op === "gt") return cellNum > queryNum;
      if (filter.op === "lt") return cellNum < queryNum;
      return cellNum === queryNum;
    }
    case "after":
    case "before":
    case "on": {
      const cellDate = parseCellDate(text);
      const dayStart = parseOpDay(filter.value);
      if (cellDate === null || dayStart === null) return false;
      const cellTime = cellDate.getTime();
      if (filter.op === "after") return cellTime >= dayStart;
      if (filter.op === "before") return cellTime < dayStart + 86_400_000;
      return startOfDay(cellDate) === dayStart;
    }
    case "contains":
    default:
      return text.toLowerCase().includes(query);
  }
}

/** Global search predicate: matches across every cell (single implementation). */
export function matchesRowSearch(data: string[], query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return data.some((cell) => String(cell).toLowerCase().includes(q));
}
/** AND across all active column filters; inactive/empty input passes through. */
export function applyColumnFilters<T extends { data: string[] }>(
  rows: T[],
  filters: ColumnFilter[],
): T[] {
  const active = filters.filter(isColumnFilterActive);
  if (active.length === 0) return rows;
  return rows.filter((row) =>
    active.every((f) => matchesColumnFilter(row.data[f.col], f)),
  );
}

/** Sorted distinct values for a column (powers the popover suggestions). */
export function uniqueColumnValues(
  rows: { data: string[] }[],
  col: number,
  limit = 200,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const value = String(row.data[col] ?? "");
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
      if (out.length >= limit) break;
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/** Row-number gutter width; pinned data columns stack after it. */
export const PIN_GUTTER_WIDTH = 64;
/** Fixed width of a pinned data column (cells truncate to fit). */
export const PIN_COLUMN_WIDTH = 160;

/**
 * Sticky `left` offset for a pinned column: gutter + one slot per pinned
 * column before it. Null when the column is not pinned.
 */
export function pinLeftOffset(colIdx: number, pinnedCols: number[]): number | null {
  const rank = [...pinnedCols].sort((a, b) => a - b).indexOf(colIdx);
  if (rank === -1) return null;
  return PIN_GUTTER_WIDTH + rank * PIN_COLUMN_WIDTH;
}

const NUMERIC_PATTERN = /^-?\d+(\.\d+)?$/;
/** Digit-heavy identifiers (phones, national IDs, text-marked numbers). */
const DIGIT_HEAVY_PATTERN = /^[+'\d][\d\s.'+-]*$/;
const CATEGORICAL_MAX_DISTINCT = 15;
const ID_LIKE_MIN_LENGTH = 12;

/**
 * Classifies a column for the popover UI. Conservative by design: phone-like
 * strings (leading zeros, text markers), ID-like digit runs, and anything
 * non-numeric stay text; low-cardinality text becomes a checkbox list.
 */
export function detectColumnKind(cells: string[]): ColumnKind {
  const present = cells.map((c) => String(c ?? "").trim()).filter((c) => c !== "");
  if (present.length === 0) return "text";
  const looksNumeric = (v: string) =>
    NUMERIC_PATTERN.test(v) &&
    !(v.length > 1 && v.startsWith("0") && !v.startsWith("0.")) &&
    !(v.startsWith("-0") && !v.startsWith("-0.") && v !== "-0") &&
    v.replace(/[-.]/g, "").length < ID_LIKE_MIN_LENGTH;
  if (present.every(looksNumeric)) return "numeric";
  // Timestamp columns: every value parses as an explicit date (bare years
  // and free text never match the strict parser).
  if (present.every((v) => parseCellDate(v) !== null)) return "date";
  // Digit-heavy but not measures (phones, national IDs, text-marked
  // numbers): filtering by value list would be wrong, keep conditions.
  if (present.every((v) => DIGIT_HEAVY_PATTERN.test(v))) return "text";
  if (new Set(present).size <= CATEGORICAL_MAX_DISTINCT) return "categorical";
  return "text";
}
