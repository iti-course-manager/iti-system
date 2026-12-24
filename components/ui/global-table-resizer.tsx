"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { detectCellWall } from "./resizable-columns";

const STORAGE_PREFIX = "iti-auto-col-widths:";
const MIN_COL_PX = 56;
const MAX_COL_PX = 720;

interface TableCellHit {
  table: HTMLTableElement;
  ths: HTMLTableCellElement[];
  thIndex: number;
  th: HTMLTableCellElement;
  cell: HTMLTableCellElement;
  side: "left" | "right";
  isRtl: boolean;
}

function isTableRtl(table: HTMLTableElement): boolean {
  if (table.dir === "rtl") return true;
  if (table.dir === "ltr") return false;
  if (typeof window !== "undefined" && typeof getComputedStyle === "function") {
    return getComputedStyle(table).direction === "rtl";
  }
  return document.documentElement.dir === "rtl";
}

function getTableCellHit(target: EventTarget | null, clientX: number): TableCellHit | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-filter-popover], [role="dialog"], [role="menu"], [role="listbox"]')) {
    return null;
  }
  const cell = target.closest("th, td");
  if (!(cell instanceof HTMLTableCellElement)) return null;
  if (
    cell.tagName === "TD" &&
    target.closest("input, select, textarea, button, a, label")
  ) {
    return null;
  }
  const table = cell.closest("table");
  if (!(table instanceof HTMLTableElement)) return null;
  if (table.dataset.resizableManaged === "true") return null;
  if (cell.colSpan > 1) return null;

  const firstHeaderRow = table.tHead?.rows[0];
  if (!firstHeaderRow || firstHeaderRow.cells.length < 2) return null;

  const ths = Array.from(firstHeaderRow.cells).filter(
    (c): c is HTMLTableCellElement => c instanceof HTMLTableCellElement,
  );
  if (ths.length < 2) return null;

  const isRtl = isTableRtl(table);
  const wall = detectCellWall(cell, clientX, isRtl, ths.length);
  if (!wall) return null;

  const th = ths[wall.targetIndex];
  if (!th) return null;

  return {
    table,
    ths,
    thIndex: wall.targetIndex,
    th,
    cell,
    side: wall.side,
    isRtl,
  };
}

function normalizePathnameForKey(pathname: string): string {
  return pathname
    .replace(/^\/students\/(?!monitor(?:\/|$))[^/]+/, "/students/[id]")
    .replace(/^\/admin\/users\/[^/]+/, "/admin/users/[email]")
    .replace(/^\/quizzes\/(?!new(?:\/|$))[^/]+/, "/quizzes/[id]")
    .replace(/^\/courses\/[^/]+/, "/courses/[slug]");
}

function tableStorageKey(pathname: string, ths: HTMLTableCellElement[]): string {
  const sig = ths
    .map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase())
    .join("|")
    .slice(0, 160);
  return `${STORAGE_PREFIX}${normalizePathnameForKey(pathname)}::${sig}`;
}

function clampPx(raw: number): number {
  return Math.round(Math.max(MIN_COL_PX, Math.min(MAX_COL_PX, raw)));
}

function applyWidthsToTable(
  table: HTMLTableElement,
  ths: HTMLTableCellElement[],
  widths: number[],
  storageKey?: string,
) {
  if (widths.length !== ths.length) return;
  const clamped = widths.map((w) => clampPx(w));
  const total = clamped.reduce((sum, w) => sum + w, 0);
  table.style.tableLayout = "fixed";
  table.style.width = `${total}px`;
  table.style.minWidth = "100%";
  ths.forEach((cell, i) => {
    cell.style.width = `${clamped[i]}px`;
  });
  table.dataset.autoResized = "true";
  table.dataset.autoResizedCols = String(ths.length);
  if (storageKey) table.dataset.autoResizedKey = storageKey;
}

function clearTableWidths(table: HTMLTableElement, ths: HTMLTableCellElement[]) {
  table.style.removeProperty("table-layout");
  table.style.removeProperty("width");
  table.style.removeProperty("min-width");
  ths.forEach((cell) => {
    cell.style.removeProperty("width");
  });
  delete table.dataset.autoResized;
  delete table.dataset.autoResizedCols;
  delete table.dataset.autoResizedKey;
}

function readStoredWidths(key: string): number[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const nums = parsed.map((v) => Number(v));
    if (nums.some((n) => !Number.isFinite(n) || n <= 0)) return null;
    return nums;
  } catch {
    return null;
  }
}

function saveStoredWidths(key: string, widths: number[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(widths.map((w) => Math.round(w))));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

function removeStoredWidths(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

function measureVisibleTableGuide(table: HTMLTableElement, th: HTMLTableCellElement, isRtl: boolean) {
  const thRect = th.getBoundingClientRect();
  const tableRect = table.getBoundingClientRect();
  const scrollRect = table.parentElement?.getBoundingClientRect();
  const top = Math.max(0, Math.round(scrollRect ? Math.max(tableRect.top, scrollRect.top) : tableRect.top));
  const bottom = Math.min(
    window.innerHeight,
    Math.round(scrollRect ? Math.min(tableRect.bottom, scrollRect.bottom) : tableRect.bottom),
  );
  return {
    left: Math.round(isRtl ? thRect.left : thRect.right),
    top,
    height: Math.max(32, bottom - top),
  };
}

export function GlobalTableResizer() {
  const pathname = usePathname() || "/";
  const hoveredCellRef = useRef<HTMLTableCellElement | null>(null);
  const draggingCleanupRef = useRef<(() => void) | null>(null);
  const isDraggingRef = useRef(false);
  const [guide, setGuide] = useState<{ left: number; top: number; height: number } | null>(null);

  useEffect(() => {
    const restoreAllTables = () => {
      if (isDraggingRef.current) return;
      const tables = document.querySelectorAll<HTMLTableElement>(
        'table:not([data-resizable-managed="true"])',
      );
      tables.forEach((table) => {
        const firstRow = table.tHead?.rows[0];
        if (!firstRow || firstRow.cells.length < 2) return;
        const ths = Array.from(firstRow.cells).filter(
          (c): c is HTMLTableCellElement => c instanceof HTMLTableCellElement,
        );
        if (ths.length < 2) return;
        const key = tableStorageKey(pathname, ths);
        if (table.dataset.autoResizedKey === key) return;
        const stored = readStoredWidths(key);
        if (stored && stored.length === ths.length) {
          applyWidthsToTable(table, ths, stored, key);
        } else if (table.dataset.autoResized === "true") {
          clearTableWidths(table, ths);
        }
      });
    };

    const clearHover = () => {
      if (hoveredCellRef.current) {
        delete hoveredCellRef.current.dataset.resizeHover;
        hoveredCellRef.current = null;
      }
    };

    restoreAllTables();

    let rafId = 0;
    const nodeHasTable = (node: Node): boolean => {
      if (node.nodeType !== 1) return false;
      const el = node as Element;
      return el.tagName === "TABLE" || el.querySelector("table") !== null;
    };
    const observer = new MutationObserver((mutations) => {
      let relevant = false;
      for (const m of mutations) {
        if (m.addedNodes.length === 0 && m.removedNodes.length === 0) continue;
        for (const n of m.addedNodes) {
          if (nodeHasTable(n)) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
        for (const n of m.removedNodes) {
          if (nodeHasTable(n)) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
      }
      if (!relevant) return;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(restoreAllTables);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onDocPointerMove = (e: PointerEvent) => {
      if (isDraggingRef.current) return;
      const hit = getTableCellHit(e.target, e.clientX);
      if (hit) {
        if (hoveredCellRef.current && hoveredCellRef.current !== hit.cell) {
          delete hoveredCellRef.current.dataset.resizeHover;
        }
        hit.cell.dataset.resizeHover = hit.side;
        hoveredCellRef.current = hit.cell;
      } else {
        clearHover();
      }
    };

    const onDocPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const hit = getTableCellHit(e.target, e.clientX);
      if (!hit) return;

      e.preventDefault();
      e.stopPropagation();

      draggingCleanupRef.current?.();
      clearHover();

      const { table, ths, thIndex, th, isRtl } = hit;
      const currentWidths = ths.map((cell) => clampPx(cell.getBoundingClientRect().width));
      const startX = e.clientX;
      const startW = currentWidths[thIndex] ?? clampPx(th.getBoundingClientRect().width);
      let latestWidths = [...currentWidths];

      applyWidthsToTable(table, ths, latestWidths);
      isDraggingRef.current = true;

      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      setGuide(measureVisibleTableGuide(table, th, isRtl));

      const onMove = (moveEvent: PointerEvent) => {
        const delta = isRtl ? startX - moveEvent.clientX : moveEvent.clientX - startX;
        const nextW = clampPx(startW + delta);
        latestWidths = [...currentWidths];
        latestWidths[thIndex] = nextW;
        applyWidthsToTable(table, ths, latestWidths);
        setGuide(measureVisibleTableGuide(table, th, isRtl));
      };

      const finish = (commit: boolean) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        isDraggingRef.current = false;
        draggingCleanupRef.current = null;
        setGuide(null);

        if (commit) {
          const key = tableStorageKey(pathname, ths);
          saveStoredWidths(key, latestWidths);
          table.dataset.autoResizedKey = key;
        } else {
          const prev = readStoredWidths(tableStorageKey(pathname, ths));
          if (prev && prev.length === ths.length) {
            applyWidthsToTable(table, ths, prev);
          } else {
            clearTableWidths(table, ths);
          }
        }
      };

      const onUp = () => finish(true);
      const onCancel = () => finish(false);

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      draggingCleanupRef.current = () => finish(false);
    };

    const onDocDblClick = (e: MouseEvent) => {
      const hit = getTableCellHit(e.target, e.clientX);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      clearTableWidths(hit.table, hit.ths);
      removeStoredWidths(tableStorageKey(pathname, hit.ths));
    };

    const onDocDragStart = (e: DragEvent) => {
      if (isDraggingRef.current || hoveredCellRef.current) {
        e.preventDefault();
      }
    };

    document.addEventListener("pointermove", onDocPointerMove);
    document.addEventListener("pointerdown", onDocPointerDown, true);
    document.addEventListener("dblclick", onDocDblClick, true);
    document.addEventListener("dragstart", onDocDragStart, true);
    document.documentElement.addEventListener("pointerleave", clearHover);
    window.addEventListener("blur", clearHover);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      clearHover();
      draggingCleanupRef.current?.();
      document.removeEventListener("pointermove", onDocPointerMove);
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      document.removeEventListener("dblclick", onDocDblClick, true);
      document.removeEventListener("dragstart", onDocDragStart, true);
      document.documentElement.removeEventListener("pointerleave", clearHover);
      window.removeEventListener("blur", clearHover);
    };
  }, [pathname]);

  if (!guide) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: `${guide.left}px`,
        top: `${guide.top}px`,
        height: `${guide.height}px`,
        width: "2px",
        zIndex: 65,
        pointerEvents: "none",
        backgroundColor: "var(--theme-accent)",
        boxShadow: "0 0 10px var(--theme-accent)",
      }}
    />
  );
}
