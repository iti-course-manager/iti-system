import {
  applyColumnFilters,
  matchesRowSearch,
  type ColumnFilter,
} from "@/lib/dataManagerFilter";

/**
 * Named, reusable filter snapshots for the Data Manager. Persisted in
 * localStorage (they should survive restarts, unlike the per-tab session
 * snapshots). Counts evaluate with the exact grid predicates.
 */

export type FilterPreset = {
  id: string;
  name: string;
  tab: string;
  filters: ColumnFilter[];
  rowQuery: string;
  createdAt: number;
};

export const PRESETS_STORAGE_KEY = "dm-filter-presets";
export const MAX_PRESETS = 30;

export function createPreset(
  name: string,
  tab: string,
  filters: ColumnFilter[],
  rowQuery: string,
): FilterPreset {
  return {
    id: `preset-${crypto.randomUUID()}`,
    name: name.trim(),
    tab,
    filters: filters.map((f) => ({ ...f, values: f.values ? [...f.values] : undefined })),
    rowQuery,
    createdAt: Date.now(),
  };
}

function isValidPreset(p: unknown): p is FilterPreset {
  if (typeof p !== "object" || p === null) return false;
  const { id, name, tab, filters, rowQuery, createdAt } = p as Record<string, unknown>;
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof tab === "string" &&
    Array.isArray(filters) &&
    filters.every(
      (f) =>
        typeof f === "object" &&
        f !== null &&
        typeof (f as ColumnFilter).col === "number" &&
        typeof (f as ColumnFilter).op === "string" &&
        typeof (f as ColumnFilter).value === "string",
    ) &&
    typeof rowQuery === "string" &&
    typeof createdAt === "number"
  );
}

/** Fail closed: corrupt payloads yield an empty list, bad entries drop. */
export function parsePresets(raw: string): FilterPreset[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidPreset);
}

export function serializePresets(presets: FilterPreset[]): string {
  return JSON.stringify(presets);
}

export function loadPresets(): FilterPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    return raw ? parsePresets(raw) : [];
  } catch {
    return [];
  }
}

export function savePresets(presets: FilterPreset[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, serializePresets(presets));
  } catch {
    // Storage unavailable — presets live in memory for this session.
  }
}

/** Row count a preset would produce — identical predicates to the grid. */
export function countPresetRows(
  rows: { data: string[] }[],
  preset: Pick<FilterPreset, "filters" | "rowQuery">,
): number {
  return applyColumnFilters(rows, preset.filters).filter((r) =>
    matchesRowSearch(r.data, preset.rowQuery),
  ).length;
}
