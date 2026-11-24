"use client";

import { useMemo } from "react";
import { CheckCircle2, AlertTriangle, FileText } from "lucide-react";
import {
  REPORT_TEMPLATES,
  resolveTemplate,
  type ResolvedTemplate,
  type TabContext,
} from "@/lib/dataManagerReportTemplates";

/**
 * One-click report template gallery. Each card resolves live against the
 * loaded tabs: ready templates apply instantly, unresolvable ones explain
 * exactly which column is missing instead of failing silently.
 */
export function ReportTemplates({
  activeTab,
  availableTabs,
  contextFor,
  onSelect,
}: {
  activeTab: string;
  availableTabs: string[];
  contextFor: (tab: string) => TabContext | null;
  onSelect: (resolved: ResolvedTemplate) => void;
}) {
  const resolutions = useMemo(() => {
    const tabs = Object.fromEntries(
      availableTabs.flatMap((t) => {
        const ctx = contextFor(t);
        return ctx ? [[t, ctx] as const] : [];
      }),
    );
    const full = { tabs, activeTab };
    return REPORT_TEMPLATES.filter((t) => t.id !== "custom").map((meta) => ({
      meta,
      resolved: resolveTemplate(meta.id, full),
    }));
  }, [availableTabs, activeTab, contextFor]);

  return (
    <section className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-3 p-4 md:p-5" style={{ animationDelay: "120ms" }}>
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-itiAccent/25 bg-itiAccent/15 text-white">
          <FileText className="h-4 w-4" />
        </span>
        <div>
          <h3 className="text-sm font-bold tracking-tight text-zinc-100">Report Templates</h3>
          <p className="text-[11px] text-zinc-500">
            One click fills the builder above and opens a print-ready PDF preview
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {resolutions.map(({ meta, resolved }) => (
          <button
            key={meta.id}
            type="button"
            disabled={!resolved.ready}
            onClick={() => onSelect(resolved)}
            title={resolved.ready ? `Generate ${meta.title}` : resolved.missing.join(" ")}
            className="group flex flex-col gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-left transition-all hover:border-itiAccent/30 hover:bg-itiAccent/[0.06] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-white/[0.07] disabled:hover:bg-white/[0.02]"
          >
            <span className="text-[13px] font-semibold text-zinc-100 group-hover:text-white">
              {meta.title}
            </span>
            <span className="text-[11px] leading-relaxed text-zinc-500">{meta.description}</span>
            {resolved.ready ? (
              <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[11px] font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Ready{resolved.targetTab !== activeTab ? ` · opens ${resolved.targetTab}` : ""}
              </span>
            ) : (
              <span className="mt-auto inline-flex items-start gap-1 pt-1 text-[11px] font-medium text-amber-300">
                <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                {resolved.missing[0] ?? "Not available here."}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
