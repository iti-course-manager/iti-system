"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getRoundGradesAction } from "./actions";
import { GradesClient } from "./grades-client";
import type { StudentGrade } from "@/lib/roundData";
import type { SystemSettings } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { finalizedInfoFor, type FinalizedRound } from "@/lib/finalized";
import { TableSkeleton } from "@/components/ui/table-skeleton";

export function GradesManager({
  initialRound,
  initialStudents,
  rounds,
  isAdmin,
  settings = DEFAULT_SETTINGS,
  finalizedRounds = [],
  canSync = false,
}: {
  initialRound: string;
  initialStudents: StudentGrade[];
  rounds: string[];
  isAdmin: boolean;
  settings?: SystemSettings;
  finalizedRounds?: FinalizedRound[];
  canSync?: boolean;
}) {
  const [store, setStore] = useState<Record<string, StudentGrade[]>>({
    [initialRound]: initialStudents,
  });
  const storeRef = useRef<Record<string, StudentGrade[]>>({ [initialRound]: initialStudents });
  const [epochs, setEpochs] = useState<Record<string, number>>({});
  const [selectedRound, setSelectedRound] = useState(initialRound);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const selectedRoundRef = useRef(initialRound);

  const updateStore = useCallback((updater: (prev: Record<string, StudentGrade[]>) => Record<string, StudentGrade[]>) => {
    setStore((prev) => {
      const next = updater(prev);
      storeRef.current = next;
      return next;
    });
  }, []);

  const ensureRound = useCallback(async (round: string, quiet = false) => {
    if (!quiet) setRefreshing(true);
    setLoadError(null);
    try {
      const result = await getRoundGradesAction(round);
      if (result.success && result.data) {
        const prevRound = storeRef.current[round];
        const changed = !prevRound || JSON.stringify(prevRound) !== JSON.stringify(result.data.students);
        if (changed) {
          setEpochs((e) => ({ ...e, [round]: (e[round] || 0) + 1 }));
        }
        updateStore((prev) => ({ ...prev, [round]: result.data.students }));
      } else if (round === selectedRoundRef.current) {
        setLoadError(result.error || "Failed to load grades for this round.");
      }
    } catch {
      if (round === selectedRoundRef.current) {
        setLoadError("Network error while loading grades for this round.");
      }
    } finally {
      if (!quiet) setRefreshing(false);
    }
  }, [updateStore]);

  // Prefetch the adjacent round in the background so the first switch is
  // instant; further rounds load lazily on switch (avoid 6-way cold-cache
  // fan-out when the module caches expire).
  useEffect(() => {
    rounds.filter((r) => r !== initialRound).slice(0, 1).forEach((r) => ensureRound(r, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchRound = (next: string) => {
    if (!next || next === selectedRoundRef.current) return;
    selectedRoundRef.current = next;
    setSelectedRound(next);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `?round=${encodeURIComponent(next)}`);
    }
    ensureRound(next, true);
  };

  const students = store[selectedRound];
  const epoch = epochs[selectedRound] || 0;
  const finalizedInfo = finalizedInfoFor(finalizedRounds, selectedRound);

  const handleDataChanged = useCallback((round: string) => {
    ensureRound(round, false);
  }, [ensureRound]);

  return (
    <div className="space-y-4">
      <div className="glass-panel hud-brackets mesh-crimson animate-rise p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--telemetry)]/30 bg-[var(--telemetry)]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--telemetry)]">
                GRADES &amp; FINALIZATION // ENGINE
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                  finalizedInfo
                    ? "border-sky-500/30 bg-sky-500/15 text-sky-300"
                    : "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {finalizedInfo ? "FINALIZED // LOCKED" : "ACTIVE // OPEN"}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select
                id="round-select"
                aria-label="Active Round"
                value={selectedRound}
                disabled={rounds.length <= 1}
                onChange={(e) => switchRound(e.target.value)}
                className="field-dark focus:field-dark-focus w-auto min-w-[220px] py-2 font-semibold disabled:opacity-50"
              >
                <option value="" disabled>Select a round</option>
                {rounds.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              {refreshing && (
                <span className="animate-pulse font-mono text-xs text-[var(--telemetry)]">Syncing…</span>
              )}
            </div>
          </div>

          {students && (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--text)]">{students.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Total</p>
              </div>
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-emerald-300">
                  {students.filter((s) => (s.status ?? (s.isDisqualified ? "Disqualified" : "Pass")) === "Pass").length}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Pass</p>
              </div>
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-rose-300">
                  {students.filter((s) => (s.status ?? (s.isDisqualified ? "Disqualified" : "Pass")) === "Disqualified").length}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Disqualified</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {students ? (
        <GradesClient
          key={`${selectedRound}:${epoch}:${finalizedInfo?.finalizedAt ?? "open"}`}
          initialStudents={students}
          isAdmin={isAdmin}
          selectedCourse={selectedRound}
          settings={settings}
          finalizedWeights={finalizedInfo?.weights ?? null}
          onDataChanged={() => handleDataChanged(selectedRound)}
          canSync={canSync}
        />
      ) : loadError ? (
        <div className="glass-panel rounded-xl border border-rose-500/25 bg-rose-500/10 p-6 text-center">
          <p className="text-sm font-medium text-rose-300">{loadError}</p>
          <button
            type="button"
            onClick={() => void ensureRound(selectedRound, false)}
            className="btn-ghost mt-3 px-4 py-2 text-xs"
          >
            Retry
          </button>
        </div>
      ) : (
        <TableSkeleton rows={12} />
      )}
    </div>
  );
}