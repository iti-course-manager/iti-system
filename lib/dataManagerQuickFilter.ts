import {
  COLUMN_FILTER_OPS,
  type ColumnFilter,
  type ColumnFilterOp,
} from "@/lib/dataManagerFilter";

/**
 * Interview-style quick filters for the Data Manager: Course / University /
 * Faculty / Status dropdowns auto-mapped from header names. Selections are
 * plain `in`-op entries in the shared columnFilters array, so popovers,
 * chips, analyzer, and reports stay consistent with zero sync logic.
 */

export type QuickDimension = "course" | "university" | "faculty" | "status";

export type DimensionMatch = {
  dimension: QuickDimension;
  col: number;
  header: string;
};

export const QUICK_DIMENSIONS: { value: QuickDimension; label: string }[] = [
  { value: "course", label: "Course" },
  { value: "university", label: "University" },
  { value: "faculty", label: "Faculty" },
  { value: "status", label: "Status" },
];

const DIMENSION_SYNONYMS: Record<QuickDimension, string[]> = {
  course: ["course"],
  university: ["univers"],
  faculty: ["facult", "college", "school", "institute", "academy"],
  status: ["final status", "interview", "status", "result", "decision"],
};

/** First matching column per dimension; a column is never claimed twice. */
export function detectQuickDimensions(headers: string[]): DimensionMatch[] {
  const claimed = new Set<number>();
  const out: DimensionMatch[] = [];
  for (const dimension of QUICK_DIMENSIONS.map((d) => d.value)) {
    const synonyms = DIMENSION_SYNONYMS[dimension];
    for (let col = 0; col < headers.length; col++) {
      if (claimed.has(col)) continue;
      const lowered = String(headers[col] ?? "").toLowerCase().trim();
      if (lowered !== "" && synonyms.some((s) => lowered.includes(s))) {
        claimed.add(col);
        out.push({ dimension, col, header: String(headers[col]) });
        break;
      }
    }
  }
  return out;
}

/** Builds the quick-bar selection for a dimension ("All" clears it). */
export function quickFilterFor(col: number, selected: string[]): ColumnFilter | null {
  if (selected.length === 0) return null;
  return { col, op: "in", value: "", values: selected };
}

/** Reads the quick-bar selection back from the shared filter array. */
export function quickSelectionFor(filters: ColumnFilter[], col: number): string[] {
  const entry = filters.find((f) => f.col === col && f.op === "in");
  return entry?.values ? [...entry.values] : [];
}

export type TabFilterState = {
  filters: ColumnFilter[];
  rowQuery: string;
};

export function serializeTabFilterState(state: TabFilterState): string {
  return JSON.stringify(state);
}

function isValidOp(op: unknown): op is ColumnFilterOp {
  return COLUMN_FILTER_OPS.some((o) => o.value === op) || op === "in";
}

/** Strict parse — corrupt payloads fail closed to null, unknown ops drop. */
export function parseTabFilterState(raw: string): TabFilterState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { filters, rowQuery } = parsed as Record<string, unknown>;
  if (!Array.isArray(filters) || typeof rowQuery !== "string") return null;
  const clean: ColumnFilter[] = [];
  for (const f of filters) {
    if (typeof f !== "object" || f === null) continue;
    const { col, op, value, values } = f as Record<string, unknown>;
    if (typeof col !== "number" || !isValidOp(op) || typeof value !== "string") continue;
    const entry: ColumnFilter = { col, op, value };
    if (op === "in") {
      if (values !== undefined && (!Array.isArray(values) || !values.every((v) => typeof v === "string"))) {
        continue;
      }
      entry.values = (values as string[] | undefined) ?? [];
    }
    clean.push(entry);
  }
  return { filters: clean, rowQuery };
}

const STORAGE_PREFIX = "dm-tab-filters:";

export function persistTabFilters(tab: string, state: TabFilterState): void {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + tab, serializeTabFilterState(state));
  } catch {
    // Storage unavailable — filtering still works in memory.
  }
}

export function restoreTabFilters(tab: string): TabFilterState | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + tab);
    return raw ? parseTabFilterState(raw) : null;
  } catch {
    return null;
  }
}
