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
    const result = await getRoundGradesAction(round);
    if (result.success && result.data) {
      const prevRound = storeRef.current[round];
      const changed = !prevRound || JSON.stringify(prevRound) !== JSON.stringify(result.data.students);
      if (changed) {
        setEpochs((e) => ({ ...e, [round]: (e[round] || 0) + 1 }));
      }
      updateStore((prev) => ({ ...prev, [round]: result.data.students }));
    }
    if (!quiet) setRefreshing(false);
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
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise flex items-center justify-between gap-3 p-3">
        <div className="flex items-center gap-3">
          <label htmlFor="round-select" className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Active Round
          </label>
          <select
            id="round-select"
            value={selectedRound}
            disabled={rounds.length <= 1}
            onChange={(e) => switchRound(e.target.value)}
            className="field-dark focus:field-dark-focus w-auto py-1.5 disabled:opacity-50"
          >
            <option value="" disabled>Select a round</option>
            {rounds.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          {refreshing && (
            <span className="animate-pulse text-xs text-zinc-500">Refreshing…</span>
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
      ) : (
        <TableSkeleton rows={12} />
      )}
    </div>
  );
}