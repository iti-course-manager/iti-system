"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, FileSpreadsheet, FileText } from "lucide-react";
import {
  downloadEntityReportCsv,
  downloadEntityReportPdf,
  type EntityReportSpec,
} from "@/lib/entityReportPdf";
import { logDownloadAction } from "@/app/actions/audit";

export function EntityReportMenu({
  label = "Full Report",
  buildSpec,
  variant = "primary",
  size = "md",
}: {
  label?: string;
  buildSpec: () => EntityReportSpec;
  variant?: "primary" | "ghost";
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean }>({ top: 0, left: 0, openUp: false });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  const MENU_WIDTH = 216;
  const MENU_HEIGHT = 96;

  const updateCoords = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, vw - MENU_WIDTH - 8));
    const openUp = rect.bottom + MENU_HEIGHT + 12 > vh && rect.top - MENU_HEIGHT - 8 > 8;
    const top = openUp ? rect.top - MENU_HEIGHT - 6 : rect.bottom + 6;
    setCoords({ top, left, openUp });
  }, []);

  useEffect(() => {
    if (!open) return;
    updateCoords();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScrollOrResize = () => setOpen(false);

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, updateCoords]);

  const run = (format: "pdf" | "csv") => {
    setErrorMsg(null);
    setBusy(true);
    setOpen(false);
    setTimeout(() => {
      try {
        const spec = buildSpec();
        if (format === "pdf") {
          downloadEntityReportPdf(spec);
        } else {
          downloadEntityReportCsv(spec);
        }
        // Audit who downloaded what (best-effort, never blocks the file).
        void logDownloadAction(
          format === "pdf" ? "report-pdf" : "report-csv",
          spec.category || spec.title || label,
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to generate report.");
      } finally {
        setBusy(false);
      }
    }, 0);
  };

  const btnCls =
    variant === "primary"
      ? `btn-blood ${size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-xs"}`
      : `btn-ghost ${size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3.5 text-xs"}`;

  return (
    <div className="print:hidden relative inline-flex items-center gap-2">
      <button
        ref={triggerRef}
        type="button"
        disabled={busy}
        onClick={() => {
          if (!open) updateCoords();
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        className={btnCls}
      >
        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{busy ? "Building…" : label}</span>
        <ChevronDown className="h-3 w-3 opacity-75" aria-hidden="true" />
      </button>

      {errorMsg && (
        <span role="alert" className="text-[11px] font-medium text-rose-400">
          {errorMsg}
        </span>
      )}

      {open && typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {open ? (
                <motion.div
                  ref={menuRef}
                  role="menu"
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: coords.openUp ? 6 : -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: coords.openUp ? 6 : -6 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  style={{ top: coords.top, left: coords.left, width: MENU_WIDTH, transformOrigin: coords.openUp ? "bottom right" : "top right" }}
                  className="fixed z-[80] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)] p-1 shadow-2xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => run("pdf")}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--text)] transition-colors hover:bg-itiAccent/15 hover:text-[var(--theme-accent)]"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-[var(--theme-accent)]" />
                    <span>Download PDF Report</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => run("csv")}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--text)] transition-colors hover:bg-emerald-500/15 hover:text-emerald-400"
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>Download CSV / Excel</span>
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </div>
  );
}
