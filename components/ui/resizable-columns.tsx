"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { RotateCcw } from "lucide-react";

export interface ColumnDef {
  key: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
}

const DEFAULT_MIN_WIDTH = 72;
const DEFAULT_MAX_WIDTH = 720;
const SEAM_PX = 6;
const STORAGE_PREFIX = "iti-col-widths:";

const storeListeners = new Map<string, Set<() => void>>();

function subscribeKey(storageKey: string, cb: () => void): () => void {
  let set = storeListeners.get(storageKey);
  if (!set) {
    set = new Set();
    storeListeners.set(storageKey, set);
  }
  set.add(cb);

  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey || e.key === null) cb();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }

  return () => {
    set?.delete(cb);
    if (set?.size === 0) storeListeners.delete(storageKey);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function readRawWidths(storageKey: string): string {
  if (typeof window === "undefined") return "{}";
  try {
    return window.localStorage.getItem(storageKey) ?? "{}";
  } catch {
    return "{}";
  }
}

function writeWidths(storageKey: string, map: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
  const listeners = storeListeners.get(storageKey);
  listeners?.forEach((cb) => cb());
}

function parseOverrides(raw: string): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = Object.create(null);
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function clampWidth(col: ColumnDef, rawWidth: number): number {
  const min = col.minWidth ?? DEFAULT_MIN_WIDTH;
  const max = col.maxWidth ?? DEFAULT_MAX_WIDTH;
  return Math.round(Math.max(min, Math.min(max, rawWidth)));
}

export interface CellWallHit {
  targetIndex: number;
  side: "left" | "right";
}

export function detectCellWall(
  cell: HTMLTableCellElement,
  clientX: number,
  isRtl: boolean,
  colCount: number,
): CellWallHit | null {
  if (cell.colSpan > 1) return null;
  const colIndex = cell.cellIndex;
  if (colIndex < 0 || colIndex >= colCount) return null;
  const rect = cell.getBoundingClientRect();
  if (rect.width < 14) return null;

  if (!isRtl) {
    if (rect.right - clientX <= SEAM_PX) {
      return { targetIndex: colIndex, side: "right" };
    }
    if (colIndex > 0 && clientX - rect.left <= SEAM_PX) {
      return { targetIndex: colIndex - 1, side: "left" };
    }
    return null;
  }

  if (clientX - rect.left <= SEAM_PX) {
    return { targetIndex: colIndex, side: "left" };
  }
  if (colIndex > 0 && rect.right - clientX <= SEAM_PX) {
    return { targetIndex: colIndex - 1, side: "right" };
  }
  return null;
}

function isTableRtl(table: HTMLTableElement): boolean {
  if (table.dir === "rtl") return true;
  if (table.dir === "ltr") return false;
  if (typeof window !== "undefined" && typeof getComputedStyle === "function") {
    return getComputedStyle(table).direction === "rtl";
  }
  return typeof document !== "undefined" && document.documentElement.dir === "rtl";
}

function findOwnedTableCell(
  target: EventTarget | null,
  table: HTMLTableElement,
): HTMLTableCellElement | null {
  if (!(target instanceof Element)) return null;
  if (
    target.closest(
      '[role="separator"], [data-filter-popover], [role="dialog"], [role="menu"], [role="listbox"]',
    )
  ) {
    return null;
  }
  const cell = target.closest("td, th");
  if (!(cell instanceof HTMLTableCellElement)) return null;
  if (cell.closest("table") !== table) return null;
  if (
    cell.tagName === "TD" &&
    target.closest("input, select, textarea, button, a, label")
  ) {
    return null;
  }
  return cell;
}

function getGuideBounds(table: HTMLTableElement, cell: HTMLTableCellElement, isRtl: boolean) {
  const tableRect = table.getBoundingClientRect();
  const cellRect = cell.getBoundingClientRect();
  const scrollParent = table.parentElement?.getBoundingClientRect();
  const top = Math.max(0, Math.round(scrollParent ? Math.max(tableRect.top, scrollParent.top) : tableRect.top));
  const bottom = Math.min(
    window.innerHeight,
    Math.round(scrollParent ? Math.min(tableRect.bottom, scrollParent.bottom) : tableRect.bottom),
  );
  return {
    left: Math.round(isRtl ? cellRect.left : cellRect.right),
    top,
    height: Math.max(32, bottom - top),
  };
}

export function useResizableColumns(tableId: string, columns: readonly ColumnDef[]) {
  const storageKey = `${STORAGE_PREFIX}${tableId}`;

  const subscribe = useCallback(
    (cb: () => void) => subscribeKey(storageKey, cb),
    [storageKey],
  );
  const getSnapshot = useCallback(() => readRawWidths(storageKey), [storageKey]);
  const rawStored = useSyncExternalStore(subscribe, getSnapshot, () => "{}");

  const storedOverrides = useMemo(() => parseOverrides(rawStored), [rawStored]);
  const [dragging, setDragging] = useState<{ key: string; width: number } | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const hoveredCellRef = useRef<HTMLTableCellElement | null>(null);
  const isResizingRef = useRef(false);

  const clearHoveredCell = useCallback(() => {
    if (hoveredCellRef.current) {
      delete hoveredCellRef.current.dataset.resizeHover;
      hoveredCellRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoveredCell();
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [clearHoveredCell]);

  const colMap = useMemo(() => {
    const map = new Map<string, ColumnDef>();
    for (const col of columns) map.set(col.key, col);
    return map;
  }, [columns]);

  const colIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    columns.forEach((col, idx) => map.set(col.key, idx));
    return map;
  }, [columns]);

  const widths = useMemo(() => {
    const out: Record<string, number> = Object.create(null);
    for (const col of columns) {
      const override = storedOverrides[col.key];
      const base = override !== undefined ? clampWidth(col, override) : col.defaultWidth;
      out[col.key] = dragging?.key === col.key ? clampWidth(col, dragging.width) : base;
    }
    return out;
  }, [columns, storedOverrides, dragging]);

  const totalWidth = useMemo(
    () => columns.reduce((sum, col) => sum + (widths[col.key] ?? col.defaultWidth), 0),
    [columns, widths],
  );

  const hasCustomWidths = useMemo(
    () => columns.some((col) => storedOverrides[col.key] !== undefined),
    [columns, storedOverrides],
  );

  const startResize = useCallback(
    (key: string, e: ReactPointerEvent) => {
      const col = colMap.get(key);
      if (!col) return;

      e.preventDefault();
      e.stopPropagation();

      cleanupRef.current?.();
      clearHoveredCell();

      const targetEl = e.target instanceof Element ? e.target : null;
      const table = targetEl?.closest("table");
      const isRtl =
        table instanceof HTMLTableElement && window.getComputedStyle(table).direction === "rtl";
      const targetIndex = colIndexMap.get(key) ?? -1;
      const headerRow = table instanceof HTMLTableElement ? table.tHead?.rows[0] : null;
      const guideTh =
        headerRow && targetIndex >= 0 && headerRow.cells[targetIndex] instanceof HTMLTableCellElement
          ? (headerRow.cells[targetIndex] as HTMLTableCellElement)
          : null;

      let guideEl: HTMLDivElement | null = null;
      if (table instanceof HTMLTableElement && guideTh) {
        guideEl = document.createElement("div");
        guideEl.setAttribute("aria-hidden", "true");
        guideEl.style.position = "fixed";
        guideEl.style.width = "2px";
        guideEl.style.zIndex = "65";
        guideEl.style.pointerEvents = "none";
        guideEl.style.backgroundColor = "var(--theme-accent)";
        guideEl.style.boxShadow = "0 0 10px var(--theme-accent)";
        const bounds = getGuideBounds(table, guideTh, isRtl);
        guideEl.style.left = `${bounds.left}px`;
        guideEl.style.top = `${bounds.top}px`;
        guideEl.style.height = `${bounds.height}px`;
        document.body.appendChild(guideEl);
      }

      const startX = e.clientX;
      const startWidth = widths[key] ?? col.defaultWidth;
      let latestWidth = startWidth;
      isResizingRef.current = true;

      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      setDragging({ key, width: startWidth });

      const onMove = (moveEvent: PointerEvent) => {
        const delta = isRtl ? startX - moveEvent.clientX : moveEvent.clientX - startX;
        latestWidth = clampWidth(col, startWidth + delta);
        setDragging({ key, width: latestWidth });
        if (guideEl && table instanceof HTMLTableElement && guideTh) {
          requestAnimationFrame(() => {
            if (!guideEl) return;
            const bounds = getGuideBounds(table, guideTh, isRtl);
            guideEl.style.left = `${bounds.left}px`;
            guideEl.style.top = `${bounds.top}px`;
            guideEl.style.height = `${bounds.height}px`;
          });
        }
      };

      const finish = (commit: boolean) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        isResizingRef.current = false;
        if (guideEl) {
          guideEl.remove();
          guideEl = null;
        }
        cleanupRef.current = null;
        setDragging(null);

        if (commit) {
          const next = { ...parseOverrides(readRawWidths(storageKey)) };
          if (latestWidth === col.defaultWidth) {
            delete next[key];
          } else {
            next[key] = latestWidth;
          }
          writeWidths(storageKey, next);
        }
      };

      const onUp = () => finish(true);
      const onCancel = () => finish(false);

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      cleanupRef.current = () => finish(false);
    },
    [colMap, colIndexMap, widths, storageKey, clearHoveredCell],
  );

  const stepResize = useCallback(
    (key: string, delta: number) => {
      const col = colMap.get(key);
      if (!col) return;
      const nextWidth = clampWidth(col, (widths[key] ?? col.defaultWidth) + delta);
      const next = { ...parseOverrides(readRawWidths(storageKey)) };
      if (nextWidth === col.defaultWidth) {
        delete next[key];
      } else {
        next[key] = nextWidth;
      }
      writeWidths(storageKey, next);
    },
    [colMap, widths, storageKey],
  );

  const resetColumn = useCallback(
    (key: string) => {
      const next = { ...parseOverrides(readRawWidths(storageKey)) };
      if (!(key in next)) return;
      delete next[key];
      writeWidths(storageKey, next);
    },
    [storageKey],
  );

  const resetAll = useCallback(() => {
    writeWidths(storageKey, {});
  }, [storageKey]);

  const tableResizeProps = useMemo(
    () => ({
      onPointerMove: (e: ReactPointerEvent<HTMLTableElement>) => {
        if (isResizingRef.current) return;
        const table = e.currentTarget;
        const cell = findOwnedTableCell(e.target, table);
        if (!cell) {
          clearHoveredCell();
          return;
        }
        const isRtl = isTableRtl(table);
        const hit = detectCellWall(cell, e.clientX, isRtl, columns.length);
        if (hit && columns[hit.targetIndex]) {
          if (hoveredCellRef.current && hoveredCellRef.current !== cell) {
            delete hoveredCellRef.current.dataset.resizeHover;
          }
          cell.dataset.resizeHover = hit.side;
          hoveredCellRef.current = cell;
        } else {
          clearHoveredCell();
        }
      },
      onPointerLeave: () => {
        clearHoveredCell();
      },
      onPointerDownCapture: (e: ReactPointerEvent<HTMLTableElement>) => {
        if (e.button !== 0) return;
        const table = e.currentTarget;
        const cell = findOwnedTableCell(e.target, table);
        if (!cell) return;
        const isRtl = isTableRtl(table);
        const hit = detectCellWall(cell, e.clientX, isRtl, columns.length);
        const col = hit ? columns[hit.targetIndex] : undefined;
        if (!col) return;
        startResize(col.key, e);
      },
      onDoubleClickCapture: (e: ReactMouseEvent<HTMLTableElement>) => {
        const table = e.currentTarget;
        const cell = findOwnedTableCell(e.target, table);
        if (!cell) return;
        const isRtl = isTableRtl(table);
        const hit = detectCellWall(cell, e.clientX, isRtl, columns.length);
        const col = hit ? columns[hit.targetIndex] : undefined;
        if (!col) return;
        e.preventDefault();
        e.stopPropagation();
        resetColumn(col.key);
      },
      onDragStartCapture: (e: ReactDragEvent<HTMLTableElement>) => {
        if (isResizingRef.current || hoveredCellRef.current) {
          e.preventDefault();
        }
      },
    }),
    [columns, clearHoveredCell, startResize, resetColumn],
  );

  return {
    widths,
    totalWidth,
    hasCustomWidths,
    activeKey: dragging?.key ?? null,
    startResize,
    stepResize,
    resetColumn,
    resetAll,
    tableResizeProps,
  };
}

export function ColumnResizeHandle({
  colKey,
  label,
  active,
  onStartResize,
  onReset,
  onStep,
}: {
  colKey: string;
  label?: string;
  active: boolean;
  onStartResize: (key: string, e: ReactPointerEvent) => void;
  onReset: (key: string) => void;
  onStep?: (key: string, delta: number) => void;
}) {
  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const table = e.currentTarget.closest("table");
    const isRtl =
      table instanceof HTMLTableElement
        ? isTableRtl(table)
        : typeof document !== "undefined" && document.documentElement.dir === "rtl";
    const sign = isRtl ? -1 : 1;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onStep?.(colKey, -12 * sign);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onStep?.(colKey, 12 * sign);
    } else if (e.key === "Home" || e.key === "0") {
      e.preventDefault();
      onReset(colKey);
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label ? `Resize ${label} column` : "Resize column"}
      tabIndex={0}
      title="Drag to resize · Double-click to reset"
      onPointerDown={(e) => onStartResize(colKey, e)}
      onDoubleClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onReset(colKey);
      }}
      onKeyDown={handleKeyDown}
      className="group/resize absolute bottom-0 end-0 top-0 z-30 -me-1 w-2.5 cursor-col-resize select-none touch-none focus:outline-none"
    >
      <div
        className={`mx-auto h-full w-[2px] transition-colors ${
          active
            ? "bg-[var(--theme-accent)] shadow-[0_0_8px_var(--theme-accent)]"
            : "bg-transparent group-hover/resize:bg-[var(--theme-accent)]/75 group-focus-visible/resize:bg-[var(--theme-accent)]"
        }`}
      />
    </div>
  );
}

export function ResetColumnWidthsButton({
  show,
  onReset,
  className = "",
}: {
  show: boolean;
  onReset: () => void;
  className?: string;
}) {
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={onReset}
      title="Reset dragged column widths to defaults"
      className={`btn-ghost h-8 px-2.5 text-[11px] font-medium ${className}`}
    >
      <RotateCcw className="h-3 w-3" />
      Reset widths
    </button>
  );
}
