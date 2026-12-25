"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useState, useMemo, useEffect, useRef, useTransition } from "react";
import { updateRowAction, deleteRowAction, addRowAction } from "./actions";
import { Database, Filter, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog } from "@/components/ui/dialog";
import { AnalyzePanel } from "./analyze-panel";
import { QuickFilterBar } from "./quick-filter-bar";
import { PresetManager } from "./preset-manager";
import { StudentNameButton } from "@/components/student/student-profile-modal";
import {
  ColumnResizeHandle,
  ResetColumnWidthsButton,
  useResizableColumns,
  type ColumnDef,
} from "@/components/ui/resizable-columns";
import {
  MAX_PRESETS,
  countPresetRows,
  createPreset,
  loadPresets,
  savePresets,
  type FilterPreset,
} from "@/lib/dataManagerPresets";
import {
  detectQuickDimensions,
  persistTabFilters,
  quickFilterFor,
  restoreTabFilters,
} from "@/lib/dataManagerQuickFilter";
import {
  applyColumnFilters,
  columnFilterOpLabel,
  detectColumnKind,
  isColumnFilterActive,
  matchesRowSearch,
  opsForKind,
  uniqueColumnValues,
  type ColumnFilter,
  type ColumnFilterOp,
  type ColumnKind,
} from "@/lib/dataManagerFilter";

export type RowData = {
  id: string; // unique key for react
  sheetRowNumber: number;
  data: string[];
};

export type TabDataset = {
  title: string;
  sheetId: number;
  rows: string[][];
  /** P6: which spreadsheet this tab lives in. */
  spreadsheetId?: string;
  /** P6: read-only vs editable. */
  readOnly?: boolean;
  source?: "main" | "settings";
};

type TabState = {
  rows: RowData[];
  maxCols: number;
  sheetId: number;
};

function normalizeTabRows(rawRows: string[][], tag: string): TabState {
  let max = 0;
  rawRows.forEach((r) => {
    if (r.length > max) max = r.length;
  });
  const maxCols = Math.max(max, 1);
  return {
    rows: rawRows.map((r, i) => ({
      id: `${tag}-row-${i}`,
      sheetRowNumber: i + 1, // Array index 0 -> Row 1
      data: Array.from({ length: maxCols }, (_, colIdx) => r[colIdx] || ""),
    })),
    maxCols,
    sheetId: 0,
  };
}

function AddRecordModal({ 
  activeTab, 
  headers, 
  onClose, 
  onSuccess 
}: { 
  activeTab: string; 
  headers: string[]; 
  onClose: () => void;
  onSuccess: (newRowData: string[]) => void;
}) {
  const [formData, setFormData] = useState<string[]>(Array(headers.length).fill(""));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSave = () => {
    setErrorMsg(null);
    startTransition(async () => {
      try {
        const res = await addRowAction(activeTab, formData);
        if (res.success) {
          onSuccess(formData);  
        } else {
          setErrorMsg(res.error || "Failed to add record");
        }
      } catch {
        setErrorMsg("Failed to add record. Please try again.");
      }
    });
  };

  return (
    <Dialog
      open={true}
      busy={isPending}
      onClose={() => {
        if (!isPending) onClose();
      }}
      title={`Add New Record to ${activeTab}`}
      className="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="btn-ghost-dark h-9 px-4"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className="btn-blood h-9 px-6"
          >
            {isPending && (
              <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            )}
            Save Record
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300 animate-pop">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {headers.map((header, idx) => (
            <div key={idx} className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">{header}</label>
              <input
                type="text"
                value={formData[idx]}
                onChange={e => {
                  const newForm = [...formData];
                  newForm[idx] = e.target.value;
                  setFormData(newForm);
                }}
                disabled={isPending}
                className="field-dark focus:field-dark-focus py-2"
              />
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

function ColumnFilterPopover({
  col,
  headerLabel,
  kind,
  initial,
  dataRows,
  pinned,
  onTogglePin,
  onApply,
}: {
  col: number;
  headerLabel: string;
  kind: ColumnKind;
  initial: ColumnFilter | undefined;
  dataRows: RowData[];
  pinned: boolean;
  onTogglePin: (col: number) => void;
  onApply: (filter: ColumnFilter | null) => void;
}) {
  const availableOps = useMemo(() => opsForKind(kind), [kind]);
  const [op, setOp] = useState<ColumnFilterOp>(
    initial && initial.op !== "in" ? initial.op : (availableOps[0]?.value ?? "contains"),
  );
  const [value, setValue] = useState(initial?.op === "in" ? "" : (initial?.value ?? ""));
  const needsValue = (availableOps.find((o) => o.value === op)?.needsValue ?? true);
  const suggestions = useMemo(() => uniqueColumnValues(dataRows, col), [dataRows, col]);
  const listId = `dm-filter-values-${col}`;

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    onApply({ col, op, value });
  };

  return (
    <div
      data-filter-popover
      className="absolute left-0 top-full z-30 w-64 animate-pop rounded-xl border border-white/10 bg-[var(--panel-solid)] p-3 normal-case shadow-2xl"
    >
      <p className="mb-2 truncate text-xs font-semibold text-zinc-300" title={headerLabel}>
        Filter: {headerLabel}
      </p>
      <button
        type="button"
        onClick={() => onTogglePin(col)}
        aria-pressed={pinned}
        title={pinned ? "Unpin column (stop freezing it)" : "Pin column (freeze it while scrolling)"}
        className={`mb-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
          pinned
            ? "border-itiAccent/40 bg-itiAccent/15 text-white"
            : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
        }`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" /></svg>
        {pinned ? "Pinned" : "Pin column"}
      </button>
      {kind === "categorical" ? (
        <CategoricalPicker
          dataRows={dataRows}
          col={col}
          initial={initial?.op === "in" ? initial.values : undefined}
          onApply={onApply}
        />
      ) : (
        <form onSubmit={submit} className="space-y-2">
          <select
            value={op}
            onChange={(e) => setOp(e.target.value as ColumnFilterOp)}
            aria-label="Filter condition"
            className="field-dark focus:field-dark-focus py-1.5 text-xs"
          >
            {availableOps.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          {needsValue && kind === "date" && (
            <input
              type="date"
              autoFocus
              value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ""}
              onChange={(e) => setValue(e.target.value)}
              aria-label="Filter date (YYYY-MM-DD)"
              className="field-dark focus:field-dark-focus py-1.5 text-xs"
            />
          )}
          {needsValue && kind !== "date" && (
            <input
              type="text"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              list={listId}
              placeholder="Filter value…"
              aria-label="Filter value"
              className="field-dark focus:field-dark-focus py-1.5 text-xs placeholder:text-zinc-600"
            />
          )}
          {needsValue && kind !== "date" && (
            <datalist id={listId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
          <div className="flex justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onApply(null)}
              className="btn-ghost-dark h-8 px-3 text-xs"
            >
              Clear
            </button>
            <button type="submit" className="btn-blood h-8 px-3 text-xs">
              Apply
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Sheets-style value checklist for low-cardinality columns. */
function CategoricalPicker({
  dataRows,
  col,
  initial,
  onApply,
}: {
  dataRows: RowData[];
  col: number;
  initial: string[] | undefined;
  onApply: (filter: ColumnFilter | null) => void;
}) {
  const distinct = useMemo(() => uniqueColumnValues(dataRows, col, 100), [dataRows, col]);
  const [selected, setSelected] = useState<string[]>(() => initial ?? distinct);
  const allChecked = selected.length === distinct.length && distinct.length > 0;

  const toggle = (v: string) => {
    setSelected((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <button
          type="button"
          onClick={() => setSelected(distinct)}
          className="font-medium text-zinc-400 transition-colors hover:text-zinc-200"
        >
          Select all
        </button>
        <button
          type="button"
          onClick={() => setSelected([])}
          className="font-medium text-zinc-400 transition-colors hover:text-zinc-200"
        >
          Select none
        </button>
      </div>
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-black/40 p-2">
        {distinct.map((v) => {
          const label = v === "" ? "(blank)" : v;
          return (
            <label
              key={v}
              title={label}
              className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs text-zinc-300 transition-colors hover:bg-white/[0.05] hover:text-white"
            >
              <input
                type="checkbox"
                checked={selected.includes(v)}
                onChange={() => toggle(v)}
                className="h-3.5 w-3.5 shrink-0 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-itiAccent checked:bg-itiAccent"
              />
              <span className="truncate">{label}</span>
            </label>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] text-zinc-500">
          {allChecked ? "Showing all values" : `${selected.length} of ${distinct.length} selected`}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onApply(null)}
            className="btn-ghost-dark h-8 px-3 text-xs"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => (allChecked ? onApply(null) : onApply({ col, op: "in", value: "", values: selected }))}
            className="btn-blood h-8 px-3 text-xs"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}

export function DataManagerClient({
  tabs,
  initialData,
  selectedTab,
}: {
  tabs: { title: string, sheetId: number, readOnly?: boolean, source?: "main" | "settings", spreadsheetId?: string }[],
  initialData: TabDataset[],
  selectedTab: string,
}) {
  const reduceMotion = useReducedMotion();
  // Single in-memory store for every tab, normalized once from the server
  // payload. Tab switches, filters, and analysis all read this — the sheet
  // is never re-read after page entry.
  const [tabsState, setTabsState] = useState<Record<string, TabState>>(() =>
    Object.fromEntries(
      initialData.map((d) => {
        const normalized = normalizeTabRows(d.rows, d.title);
        return [d.title, { ...normalized, sheetId: d.sheetId }];
      }),
    ),
  );
  const [activeTab, setActiveTab] = useState(() =>
    tabsState[selectedTab] ? selectedTab : (tabs[0]?.title || ""),
  );
  const [mode, setMode] = useState<"table" | "analyze">("table");
  const isAnalyze = mode === "analyze";

  const active = tabsState[activeTab] ?? { rows: [], maxCols: 1, sheetId: 0 };
  const { rows, maxCols } = active;
  // P6 read-only vs editable (server re-enforces on every write action).
  const activeTabInfo = tabs.find((t) => t.title === activeTab);
  const readOnly = activeTabInfo?.readOnly ?? false;

  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editBuffer, setEditBuffer] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rowQuery, setRowQuery] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFilter[]>([]);
  const [openFilterCol, setOpenFilterCol] = useState<number | null>(null);

  // User-controlled pinned (frozen) columns, per tab, persisted across
  // restarts. Nothing is pinned by default — not even Timestamp.
  const [pinnedCols, setPinnedCols] = useState<number[]>([]);
  const pinnedLoadedTabRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`dm-pinned:${activeTab}`);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage hydration on tab switch only
      setPinnedCols(
        Array.isArray(parsed) ? parsed.filter((c): c is number => Number.isInteger(c) && c >= 0) : [],
      );
    } catch {
      setPinnedCols([]);
    }
    pinnedLoadedTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    if (pinnedLoadedTabRef.current !== activeTab) return;
    try {
      localStorage.setItem(`dm-pinned:${activeTab}`, JSON.stringify(pinnedCols));
    } catch {
      // Storage unavailable — pinning still works in memory.
    }
  }, [activeTab, pinnedCols]);

  const togglePin = (col: number) => {
    setPinnedCols((prev) =>
      (prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]).sort((a, b) => a - b),
    );
  };

  const dmColumns = useMemo<ColumnDef[]>(() => {
    const cols: ColumnDef[] = [{ key: "row", defaultWidth: 68, minWidth: 56 }];
    for (let i = 0; i < maxCols; i++) {
      cols.push({ key: `col-${i}`, defaultWidth: 170, minWidth: 90 });
    }
    if (!isAnalyze && !readOnly) {
      cols.push({ key: "actions", defaultWidth: 115, minWidth: 90 });
    }
    return cols;
  }, [maxCols, isAnalyze, readOnly]);

  const {
    widths: dmWidths,
    totalWidth: dmTotalWidth,
    hasCustomWidths: dmHasCustomWidths,
    activeKey: dmActiveKey,
    startResize: dmStartResize,
    stepResize: dmStepResize,
    resetColumn: dmResetColumn,
    resetAll: dmResetAll,
    tableResizeProps: dmTableResizeProps,
  } = useResizableColumns(`data-manager:${activeTab}`, dmColumns);

  const pinLeftForCol = (colIdx: number): number | null => {
    const pos = pinnedCols.indexOf(colIdx);
    if (pos === -1) return null;
    let offset = dmWidths.row ?? 68;
    for (let i = 0; i < pos; i++) {
      offset += dmWidths[`col-${pinnedCols[i]}`] ?? 170;
    }
    return offset;
  };

  // Close the open filter popover on outside click or Escape.
  useEffect(() => {
    if (openFilterCol === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-filter-popover]")) {
        setOpenFilterCol(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenFilterCol(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openFilterCol]);

  const activeColumnFilters = useMemo(
    () => columnFilters.filter(isColumnFilterActive),
    [columnFilters],
  );

  const [filtersHydrated, setFiltersHydrated] = useState(false);
  const filtersLoadedTabRef = useRef<string | null>(null);
  // A preset applied across tabs wins over the session snapshot restore.
  const pendingPresetRef = useRef<FilterPreset | null>(null);
  // Restore the saved filter/search snapshot on mount + tab switch.
  useEffect(() => {
    const pending = pendingPresetRef.current;
    pendingPresetRef.current = null;
    if (pending) {
      setColumnFilters(pending.filters);
      setRowQuery(pending.rowQuery);
    } else {
      const saved = restoreTabFilters(activeTab);
      setColumnFilters(saved?.filters ?? []);
      setRowQuery(saved?.rowQuery ?? "");
    }
    setOpenFilterCol(null);
    filtersLoadedTabRef.current = activeTab;
    setFiltersHydrated(true);
  }, [activeTab]);
  // Persist snapshots (skipped until the restore above has run for this tab).
  useEffect(() => {
    if (!filtersHydrated || filtersLoadedTabRef.current !== activeTab) return;
    persistTabFilters(activeTab, { filters: columnFilters, rowQuery });
  }, [activeTab, columnFilters, rowQuery, filtersHydrated]);

  // Data rows (header excluded): column filters AND together, then the
  // global search matches across every cell.
  const dataRows = useMemo(() => rows.slice(1), [rows]);
  const filteredRows = useMemo(() => {
    const byColumns = applyColumnFilters(dataRows, columnFilters);
    return byColumns.filter((row) => matchesRowSearch(row.data, rowQuery));
  }, [dataRows, rowQuery, columnFilters]);

  // Per-column kinds drive the popover UI (conditions vs checkbox list).
  // Cheap: one pass over the unfiltered column values.
  const columnKinds = useMemo<ColumnKind[]>(
    () => Array.from({ length: maxCols }, (_, i) => detectColumnKind(dataRows.map((r) => r.data[i] ?? ""))),
    [dataRows, maxCols],
  );
  const headers = useMemo(
    () => Array.from({ length: maxCols }, (_, i) => rows[0]?.data[i] || `Col ${String.fromCharCode(65 + i)}`),
    [rows, maxCols],
  );

  // A report template applied across tabs wins over the clean-state remount.
  const pendingTemplateRef = useRef<string | null>(null);

  // Per-tab header/kind context for template resolution (cheap: one pass).
  const contextForTab = (tab: string) => {
    const t = tabsState[tab];
    if (!t) return null;
    const tabHeaders = Array.from(
      { length: t.maxCols },
      (_, i) => t.rows[0]?.data[i] || `Col ${String.fromCharCode(65 + i)}`,
    );
    const tabData = t.rows.slice(1);
    return {
      headers: tabHeaders,
      kinds: tabHeaders.map((_, i) => detectColumnKind(tabData.map((r) => r.data[i] ?? ""))),
    };
  };

  // Interview-style quick dimensions auto-mapped from header names.
  const dimensions = useMemo(() => detectQuickDimensions(headers), [headers]);

  // Phone/Name/NationalID columns power click-to-profile on the actual Name column
  // (never column 0 when column 0 is Timestamp).
  const phoneColIdx = useMemo(
    () => headers.findIndex((h) => /phone|mobile|الهاتف/i.test(String(h))),
    [headers],
  );
  const nationalIdColIdx = useMemo(
    () =>
      headers.findIndex((h) => {
        const l = String(h).toLowerCase().trim();
        return l === "id" || l.includes("national") || l.includes("الرقم القومي");
      }),
    [headers],
  );
  const nameColIdx = useMemo(() => {
    const idx = headers.findIndex((h) => {
      const l = String(h).toLowerCase().trim();
      return l.includes("name") || l.includes("الاسم");
    });
    if (idx !== -1) return idx;
    if (phoneColIdx !== -1 && headers.length > 3 && /time|date|تاريخ/i.test(String(headers[0] ?? ""))) {
      return 3;
    }
    return -1;
  }, [headers, phoneColIdx]);

  // Named presets live in localStorage (survive restarts). Guarded so the
  // initial empty state never wipes a stored list.
  const [presets, setPresets] = useState<FilterPreset[]>([]);
  const [presetsLoaded, setPresetsLoaded] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage hydration on mount only
    setPresets(loadPresets());
    setPresetsLoaded(true);
  }, []);
  useEffect(() => {
    if (!presetsLoaded) return;
    savePresets(presets);
  }, [presets, presetsLoaded]);

  const presetCounts = useMemo(() => {
    const entries = presets.map((p) => {
      const tabRows = p.tab === activeTab ? dataRows : (tabsState[p.tab]?.rows.slice(1) ?? []);
      return [p.id, countPresetRows(tabRows, p)] as const;
    });
    return Object.fromEntries(entries) as Record<string, number>;
  }, [presets, dataRows, activeTab, tabsState]);

  const applyPreset = (preset: FilterPreset) => {
    if (preset.tab !== activeTab && !tabsState[preset.tab]) return;
    if (preset.tab === activeTab) {
      setColumnFilters(preset.filters);
      setRowQuery(preset.rowQuery);
      setOpenFilterCol(null);
    } else {
      pendingPresetRef.current = preset;
      setActiveTab(preset.tab);
    }
  };

  const upsertColumnFilter = (filter: ColumnFilter | null, col: number) => {
    setColumnFilters((prev) => {
      const rest = prev.filter((f) => f.col !== col);
      return filter && isColumnFilterActive(filter) ? [...rest, filter] : rest;
    });
    setOpenFilterCol(null);
  };

  const headerLabel = (colIdx: number) =>
    rows[0]?.data[colIdx] || `Col ${String.fromCharCode(65 + colIdx)}`;

  const filterSummary = (f: ColumnFilter) => {
    if (f.op === "empty" || f.op === "notEmpty") return columnFilterOpLabel(f.op);
    if (f.op === "in") {
      const picked = f.values ?? [];
      if (picked.length === 0) return "matches nothing";
      const shown = picked.slice(0, 2).map((v) => (v === "" ? "(blank)" : v));
      return `is ${shown.join(", ")}${picked.length > 2 ? ` +${picked.length - 2} more` : ""}`;
    }
    return `${columnFilterOpLabel(f.op)} "${f.value.trim()}"`;
  };

  const handleTabChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    // Client-side switch against the once-loaded store — no sheet re-read.
    // Tab-scoped filter/search state restores (or clears) via the effect below.
    setActiveTab(e.target.value);
    try {
      window.history.replaceState(null, "", `?tab=${encodeURIComponent(e.target.value)}`);
    } catch {
      // Non-fatal: URL stays stale, state is still correct.
    }
  };

  const patchActiveRows = (updater: (prev: RowData[]) => RowData[]) => {
    setTabsState((prev) => {
      const tab = prev[activeTab];
      if (!tab) return prev;
      return { ...prev, [activeTab]: { ...tab, rows: updater(tab.rows) } };
    });
  };

  const startEdit = (row: RowData) => {
    if (readOnly) return; // P6: read-only tab
    setEditingRowId(row.id);
    setEditBuffer([...row.data]);
    setErrorMsg(null);
  };

  const cancelEdit = () => {
    setEditingRowId(null);
    setEditBuffer([]);
  };

  const saveEdit = async (row: RowData) => {
    if (readOnly || isProcessing) return; // P6: read-only tab (server re-enforces)
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const res = await updateRowAction(activeTab, row.sheetRowNumber, editBuffer);
      if (res.success) {
        patchActiveRows((prev) => prev.map(r => r.id === row.id ? { ...r, data: editBuffer } : r));
        setEditingRowId(null);
      } else {
        setErrorMsg(res.error || "Failed to update row");
      }
    } catch {
      setErrorMsg("Network error while updating row.");
    } finally {
      setIsProcessing(false);
    }
  };

  const deleteRow = async (row: RowData) => {
    if (readOnly || isProcessing) return; // P6: read-only tab
    // P6 DANGER ZONE: explicit destructive confirmation.
    if (!confirm("⚠ Danger zone: permanently delete this row? This cannot be undone.")) return;
    setIsProcessing(true);
    setErrorMsg(null);

    try {
      // Google Sheets API deleteDimension is 0-indexed for startIndex.
      // E.g., sheet row 1 is index 0. So startIndex = sheetRowNumber - 1.
      const res = await deleteRowAction(activeTab, active.sheetId, row.sheetRowNumber - 1);

      if (res.success) {
        // Re-map all sheetRowNumbers for the rows AFTER this one,
        // because they literally shift up in the actual Google Sheet.
        // Resolved by id (not visible index) so filtered views stay correct.
        const deletedNumber = row.sheetRowNumber;
        patchActiveRows((prev) =>
          prev
            .filter((r) => r.id !== row.id)
            .map((r) =>
              r.sheetRowNumber > deletedNumber ? { ...r, sheetRowNumber: r.sheetRowNumber - 1 } : r,
            ),
        );
        if (editingRowId === row.id) cancelEdit();
      } else {
        setErrorMsg(res.error || "Failed to delete row");
      }
    } catch {
      setErrorMsg("Network error while deleting row.");
    } finally {
      setIsProcessing(false);
    }
  };

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  return (
    <div className="space-y-6 text-sm">
      {isAddModalOpen && (
        <AddRecordModal 
          activeTab={activeTab} 
          headers={rows[0]?.data || Array.from({ length: maxCols }, (_, i) => `Col ${String.fromCharCode(65 + i)}`)}
          onClose={() => setIsAddModalOpen(false)}
          onSuccess={(newRowData) => {
            patchActiveRows((prev) => {
              const newSheetRowNumber = prev.length > 0 ? prev[prev.length - 1].sheetRowNumber + 1 : 1;
              return [
                ...prev, 
                { id: `new-${Date.now()}`, sheetRowNumber: newSheetRowNumber, data: newRowData }
              ];
            });
            setIsAddModalOpen(false);
          }}
        />
      )}

      <div className="glass-panel noise-overlay sticky top-16 z-10 flex flex-col gap-2.5 p-3 shadow-[0_8px_28px_-12px_rgb(0_0_0/0.8)] backdrop-blur-xl">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="flex items-center gap-2">
            <label className="shrink-0 text-xs font-semibold uppercase tracking-wider text-zinc-500">Target Sheet Tab</label>
            <select
              value={activeTab}
              onChange={handleTabChange}
              className="field-dark focus:field-dark-focus w-auto py-2"
            >
              {tabs.map(t => <option key={(t.source || 'main') + ':' + t.title} value={t.title}>{t.title}{(t.readOnly ? ' 🔒' : '')}</option>)}
            </select>
          </div>
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center lg:justify-end">
            <input
              type="text"
              placeholder="Search rows in this tab..."
              value={rowQuery}
              onChange={(e) => setRowQuery(e.target.value)}
              aria-label="Search rows in this tab"
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-sm text-zinc-200 outline-none transition-all duration-150 placeholder:text-zinc-600 hover:border-white/15 focus:border-white/20 focus:bg-white/[0.07] sm:max-w-xs"
            />
            <div className="isolate flex shrink-0 items-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]" role="tablist" aria-label="Data Manager view">
              {(["table", "analyze"] as const).map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMode(m)}
                    className={`relative px-3 py-2 text-xs font-semibold transition-colors ${active ? "text-white" : "text-zinc-400 hover:text-zinc-200"}`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="data-manager-view-pill"
                        className="absolute inset-0 -z-10 bg-itiAccent/25 shadow-[inset_0_0_12px_-4px_color-mix(in_srgb,var(--theme-accent)_60%,transparent)]"
                        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }}
                      />
                    ) : null}
                    {m === "table" ? "Table" : "Analyze"}
                  </button>
                );
              })}
            </div>
            {!isAnalyze && !readOnly && (
              <button
                onClick={() => setIsAddModalOpen(true)}
                className="btn-blood h-9 shrink-0 px-4"
              >
                + Add New Record
              </button>
            )}
            <ResetColumnWidthsButton show={dmHasCustomWidths} onReset={dmResetAll} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span className="shrink-0">
            {(rowQuery.trim() || activeColumnFilters.length > 0)
              ? `${filteredRows.length} of ${dataRows.length} row${dataRows.length === 1 ? "" : "s"} match`
              : `${dataRows.length} row${dataRows.length === 1 ? "" : "s"}`}
            {" · "}{activeTab}
            {pinnedCols.length > 0 && ` · ${pinnedCols.length} pinned`}
          </span>
          {activeColumnFilters.map((f) => (
            <span
              key={f.col}
              className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-itiAccent/30 bg-itiAccent/10 px-2 py-1 font-medium text-white"
              title={`${headerLabel(f.col)}: ${filterSummary(f)}`}
            >
              <span className="truncate">{headerLabel(f.col)}: {filterSummary(f)}</span>
              <button
                type="button"
                onClick={() => upsertColumnFilter(null, f.col)}
                aria-label={`Remove filter on ${headerLabel(f.col)}`}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-itiAccent/25 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {(rowQuery.trim() || activeColumnFilters.length > 0) && (
            <button
              onClick={() => { setRowQuery(""); setColumnFilters([]); }}
              className="ml-auto shrink-0 inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-sm text-rose-300 animate-pop">
          {errorMsg}
        </div>
      )}

      <QuickFilterBar
        dimensions={dimensions}
        dataRows={dataRows}
        filteredRows={filteredRows}
        columnFilters={columnFilters}
        onDimensionChange={(col, selected) => upsertColumnFilter(quickFilterFor(col, selected), col)}
      />

      <PresetManager
        presets={presets}
        counts={presetCounts}
        activeTab={activeTab}
        canSave={columnFilters.length > 0 || rowQuery.trim() !== ""}
        isFull={presets.length >= MAX_PRESETS}
        onSave={(name) =>
          setPresets((prev) =>
            prev.length >= MAX_PRESETS
              ? prev
              : [...prev, createPreset(name, activeTab, columnFilters, rowQuery)],
          )
        }
        onApply={applyPreset}
        onDelete={(id) => setPresets((prev) => prev.filter((p) => p.id !== id))}
      />

      {isAnalyze && (
        <AnalyzePanel
          key={activeTab}
          headers={headers}
          columnKinds={columnKinds}
          maxCols={maxCols}
          filteredRows={filteredRows}
          selectedTab={activeTab}
          availableTabs={tabs.map((t) => t.title)}
          contextFor={contextForTab}
          onSwitchTab={(t) => setActiveTab(t)}
          pendingTemplateRef={pendingTemplateRef}
        />
      )}

      <div className="glass-panel animate-rise overflow-hidden" style={{ animationDelay: "60ms" }}>
        <div className="relative max-h-[70vh] min-h-[320px] w-full overflow-x-auto overflow-y-auto">
          <table
            {...dmTableResizeProps}
            data-resizable-managed="true"
            className="table-shell table-fixed whitespace-nowrap text-left"
            style={{ width: dmTotalWidth, minWidth: "100%" }}
          >
            <colgroup>
              {dmColumns.map((col) => (
                <col key={col.key} style={{ width: dmWidths[col.key] }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-[var(--panel-solid)]/95 text-xs uppercase text-zinc-500 shadow-sm backdrop-blur-xl">
              <tr>
                <th className="sticky left-0 z-20 border-r border-white/[0.08] bg-[var(--panel-solid)] px-3 py-3 text-center font-semibold">
                  <span className="block truncate">Row</span>
                  <ColumnResizeHandle colKey="row" label="Row" active={dmActiveKey === "row"} onStartResize={dmStartResize} onReset={dmResetColumn} onStep={dmStepResize} />
                </th>
                {Array.from({ length: maxCols }).map((_, i) => {
                  const label = headerLabel(i);
                  const active = activeColumnFilters.find((f) => f.col === i);
                  const pinLeft = pinLeftForCol(i);
                  const pinned = pinLeft !== null;
                  const colKey = `col-${i}`;
                  return (
                    <th
                      key={i}
                      style={pinned ? { left: pinLeft } : undefined}
                      className={`${pinned ? "sticky z-20 border-r border-white/[0.08] bg-[var(--panel-solid)]" : "relative bg-[var(--panel-solid)]/95"} px-4 py-3 font-semibold`}
                    >
                      <span className="inline-flex w-full min-w-0 items-center gap-1 pr-2">
                        <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                        <button
                          type="button"
                          data-filter-popover
                          onClick={() => setOpenFilterCol(openFilterCol === i ? null : i)}
                          title={active ? `Filtered: ${filterSummary(active)} — click to edit` : `Filter ${label}`}
                          aria-label={`Filter column ${label}`}
                          aria-expanded={openFilterCol === i}
                          className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md p-1 transition-colors ${active ? "text-itiAccent drop-shadow-[0_0_6px_color-mix(in_srgb,var(--theme-accent)_90%,transparent)] hover:brightness-125" : "text-zinc-600 hover:bg-white/[0.06] hover:text-zinc-200"}`}
                        >
                          <Filter className="h-3.5 w-3.5" />
                        </button>
                      </span>
                      <ColumnResizeHandle colKey={colKey} label={label} active={dmActiveKey === colKey} onStartResize={dmStartResize} onReset={dmResetColumn} onStep={dmStepResize} />
                      {openFilterCol === i && (
                        <ColumnFilterPopover
                          key={i}
                          col={i}
                          headerLabel={label}
                          kind={columnKinds[i] ?? "text"}
                          initial={active}
                          dataRows={dataRows}
                          pinned={pinnedCols.includes(i)}
                          onTogglePin={togglePin}
                          onApply={(f) => upsertColumnFilter(f, i)}
                        />
                      )}
                    </th>
                  );
                })}
                {!isAnalyze && !readOnly && (
                  <th className="sticky right-0 z-30 border-l border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 text-right font-semibold shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.35)]">
                    <span className="block truncate">Actions</span>
                    <ColumnResizeHandle colKey="actions" label="Actions" active={dmActiveKey === "actions"} onStartResize={dmStartResize} onReset={dmResetColumn} onStep={dmStepResize} />
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                // Analyze mode is strictly read-only: no edit inputs render.
                const isEditing = editingRowId === row.id && !isAnalyze;
                return (
                  <tr key={row.id} className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 ${isEditing ? "bg-rose-950/20" : "hover:bg-white/[0.03]"}`}>
                    <td className="sticky left-0 z-10 overflow-hidden border-r border-white/[0.08] bg-[var(--panel-solid)] px-3 py-3 text-center font-mono text-zinc-600">{row.sheetRowNumber}</td>

                    {Array.from({ length: maxCols }).map((_, colIdx) => {
                      const pinLeft = pinLeftForCol(colIdx);
                      const pinned = pinLeft !== null;
                      return (
                      <td
                        key={colIdx}
                        style={pinned ? { left: pinLeft } : undefined}
                        className={`${pinned ? "sticky z-10 border-r border-white/[0.08] bg-[var(--panel-solid)]" : ""} overflow-hidden px-4 py-3 text-zinc-300`}
                      >
                        {isEditing ? (
                          <input
                            type="text"
                            value={editBuffer[colIdx] || ""}
                            onChange={e => {
                              const newBuf = [...editBuffer];
                              newBuf[colIdx] = e.target.value;
                              setEditBuffer(newBuf);
                            }}
                            className="w-full min-w-0 rounded-lg border border-itiAccent/40 bg-black/60 px-2 py-1 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-700 focus:border-itiAccent"
                          />
                        ) : colIdx === nameColIdx && nameColIdx !== -1 && (phoneColIdx !== -1 || nationalIdColIdx !== -1) ? (
                          <StudentNameButton
                            name={row.data[colIdx] || "—"}
                            phone={phoneColIdx !== -1 ? row.data[phoneColIdx] || "" : ""}
                            nationalId={nationalIdColIdx !== -1 ? row.data[nationalIdColIdx] || "" : undefined}
                            className="w-full min-w-0 text-zinc-300"
                          />
                        ) : (
                          <div className="w-full min-w-0 truncate" title={row.data[colIdx]}>
                            {row.data[colIdx]}
                          </div>
                        )}
                      </td>
                      );
                    })}

                    {!isAnalyze && !readOnly && (
                    <td className="sticky right-0 z-10 border-l border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 text-right shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.25)]">
                      <div className="flex items-center justify-end gap-2">
                        {isEditing ? (
                          <>
                            <button onClick={() => saveEdit(row)} disabled={isProcessing} className="inline-flex min-h-[44px] items-center rounded-md px-2 py-0.5 text-[13px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/15 disabled:opacity-50">Save</button>
                            <button onClick={cancelEdit} disabled={isProcessing} className="inline-flex min-h-[44px] items-center rounded-md px-2 py-0.5 text-[13px] font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-50">Cancel</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => startEdit(row)} disabled={isProcessing || editingRowId !== null} className="inline-flex min-h-[44px] items-center rounded-md px-2 py-0.5 text-[13px] font-semibold text-sky-400 transition-colors hover:bg-sky-500/15 disabled:opacity-50">Edit</button>
                            <button onClick={() => deleteRow(row)} disabled={isProcessing || editingRowId !== null} className="inline-flex min-h-[44px] items-center rounded-md px-2 py-0.5 font-medium text-rose-400 transition-colors hover:bg-rose-500/15 disabled:opacity-50" title="Delete Row">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 inline" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                    )}
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={dmColumns.length}>
                    <EmptyState
                      icon={Database}
                      title={dataRows.length === 0 ? "No records found in this sheet tab." : "No rows match the current filters."}
                      hint={dataRows.length === 0 ? undefined : "Try a different search term or column filter."}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}



