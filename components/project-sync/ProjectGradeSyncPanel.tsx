"use client";

import { useState } from "react";
import {
  syncProjectGradesAction,
  type ProjectSyncReport,
} from "@/app/(dashboard)/classroom/actions";

/**
 * Reusable Project-grades sync: URL modal + unmatched report.
 * Mounted in both the Classrooms table toolbar and the Final Grades tab.
 * The action itself enforces the role matrix (admins + assigned instructors).
 */
export function ProjectGradeSyncPanel({
  roundName,
  disabled = false,
  totalsStaleHint = false,
  onSynced,
  onResult,
}: {
  roundName: string;
  disabled?: boolean;
  totalsStaleHint?: boolean;
  onSynced?: () => void;
  onResult?: (report: ProjectSyncReport) => void;
}) {
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncUrl, setSyncUrl] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncReport, setSyncReport] = useState<ProjectSyncReport | null>(null);

  const handleSyncProjectGrades = async () => {
    if (!roundName || !syncUrl.trim() || isSyncing) return;
    setIsSyncing(true);
    setSyncReport(null);
    try {
      const report = await syncProjectGradesAction(syncUrl.trim(), roundName);
      setSyncReport(report);
      onResult?.(report);
      if (report.success && (report.synced || 0) > 0) {
        onSynced?.();
      }
    } catch {
      const failure: ProjectSyncReport = { success: false, error: "Failed to sync project grades." };
      setSyncReport(failure);
      onResult?.(failure);
    } finally {
      setIsSyncing(false);
    }
  };

  const openSyncModal = () => {
    setSyncUrl("");
    setSyncReport(null);
    setIsSyncModalOpen(true);
  };

  return (
    <>
      <button
        onClick={openSyncModal}
        disabled={disabled}
        className="shrink-0 rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 shadow-sm transition-all duration-150 hover:bg-cyan-500/20 hover:text-cyan-100 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
      >
        Sync Project Grades
      </button>

      {isSyncModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-4">
          <div className="glass-panel noise-overlay mesh-ghost flex max-h-[92dvh] w-full max-w-lg animate-pop flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02] p-4">
              <h2 className="text-lg font-semibold text-zinc-100">Sync Project Grades — {roundName}</h2>
              <button onClick={() => setIsSyncModalOpen(false)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div>
                <label htmlFor="sync-sheet-url" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Paste External Google Sheet URL
                </label>
                <input
                  id="sync-sheet-url"
                  type="text"
                  placeholder="https://docs.google.com/spreadsheets/d/…"
                  value={syncUrl}
                  onChange={(e) => setSyncUrl(e.target.value)}
                  disabled={isSyncing}
                  className="field-dark focus:field-dark-focus w-full py-2 placeholder:text-zinc-600 disabled:opacity-50"
                />
                <p className="mt-1.5 text-xs text-zinc-600">
                  Reads the <span className="font-mono text-zinc-400">Evaluation Form</span> tab (phone in column B, Total in column M). Matched Project cells are overwritten.
                </p>
              </div>
              {totalsStaleHint && (
                <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[13px] text-amber-300">
                  This round is finalized — synced grades will show after you Unfinalize and Finalize again to refresh Totals.
                </p>
              )}
              <button
                onClick={handleSyncProjectGrades}
                disabled={isSyncing || !syncUrl.trim()}
                className="w-full rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2.5 text-sm font-medium text-cyan-300 shadow-sm transition-all duration-150 hover:bg-cyan-500/20 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none"
              >
                {isSyncing ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-300/30 border-t-cyan-300" />
                    Syncing…
                  </span>
                ) : (
                  "Sync Data"
                )}
              </button>

              {syncReport && !syncReport.success && (
                <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300 animate-pop">
                  {syncReport.error}
                </p>
              )}

              {syncReport?.success && (
                <div className="space-y-3 animate-pop">
                  <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-sm font-medium text-emerald-300">
                    Synced {syncReport.synced || 0} grades successfully.{" "}
                    {(syncReport.externalUnmatched?.length || 0) + (syncReport.classroomUnmatched?.length || 0) === 0
                      ? "Every number matched."
                      : `${syncReport.externalUnmatched?.length || 0} external numbers unmatched, ${syncReport.classroomUnmatched?.length || 0} students without grades.`}
                  </p>

                  {(syncReport.externalUnmatched?.length || 0) > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300/80">
                        External numbers not found in this classroom ({syncReport.externalUnmatched!.length})
                      </h3>
                      <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                        {syncReport.externalUnmatched!.map((u) => (
                          <li key={u.phone} className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-sm">
                            <span className="font-mono text-[13px] text-zinc-300">{u.phone}</span>
                            <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-300">
                              {u.grade}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(syncReport.classroomUnmatched?.length || 0) > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300/80">
                        Classroom students without external grade ({syncReport.classroomUnmatched!.length})
                      </h3>
                      <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                        {syncReport.classroomUnmatched!.map((u, i) => (
                          <li key={`${u.phone}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-sm">
                            <span className="truncate text-zinc-200">{u.name}</span>
                            <span className="shrink-0 font-mono text-[13px] text-zinc-500">{u.phone || "—"}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
