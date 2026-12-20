"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getRoundDataAction, getRoundSettingsAction } from "./actions";
import { ClassroomTable, type ClassroomTableHandle } from "./classroom-table";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { ClassroomRoundData } from "@/lib/roundData";
import { DEFAULT_ROUND_SETTINGS, type RoundSettings } from "@/lib/roundSettings";
import { TableSkeleton } from "@/components/ui/table-skeleton";

export type StaffRosterMember = {
  email: string;
  name: string;
  role: string;
  assignedRounds: string[];
  avatar?: string;
};

const ROLE_PILL: Record<string, string> = {
  system_admin: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  admin: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  instructor: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  coordinator: "border-amber-500/30 bg-amber-500/10 text-amber-300",
};

export function ClassroomManager({
  initialRound,
  initialRoundData,
  rounds,
  isAdmin,
  canManageStructure,
  staffRoster,
  initialRoundSettings,
}: {
  initialRound: string;
  initialRoundData: ClassroomRoundData;
  rounds: string[];
  isAdmin: boolean;
  canManageStructure: boolean;
  staffRoster: StaffRosterMember[];
  initialRoundSettings: RoundSettings;
}) {
  const [deletedRounds, setDeletedRounds] = useState<string[]>([]);
  const roundList = rounds.filter((r) => !deletedRounds.includes(r));
  const [store, setStore] = useState<Record<string, ClassroomRoundData>>({
    [initialRound]: initialRoundData,
  });
  const storeRef = useRef<Record<string, ClassroomRoundData>>({
    [initialRound]: initialRoundData,
  });
  const [epochs, setEpochs] = useState<Record<string, number>>({});
  const [settingsStore, setSettingsStore] = useState<Record<string, RoundSettings>>({
    [initialRound]: initialRoundSettings,
  });
  const settingsRef = useRef<Record<string, RoundSettings>>({
    [initialRound]: initialRoundSettings,
  });
  const [selectedRound, setSelectedRound] = useState(initialRound);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const tableRef = useRef<ClassroomTableHandle>(null);
  const selectedRoundRef = useRef(initialRound);

  const updateStore = useCallback((updater: (prev: Record<string, ClassroomRoundData>) => Record<string, ClassroomRoundData>) => {
    setStore((prev) => {
      const next = updater(prev);
      storeRef.current = next;
      return next;
    });
  }, []);

  const ensureRound = useCallback(async (round: string, quiet = false, reportError = false) => {
    if (!quiet) setRefreshing(true);
    const [result, settingsResult] = await Promise.all([
      getRoundDataAction(round),
      getRoundSettingsAction(round),
    ]);
    if (settingsResult.success && settingsResult.settings) {
      const next = settingsResult.settings;
      settingsRef.current = { ...settingsRef.current, [round]: next };
      setSettingsStore(settingsRef.current);
    }
    if (result.success && result.data) {
      const prevRound = storeRef.current[round];
      // Remount when students OR structure change: column add/remove ops
      // leave cell values untouched, so a students-only comparison would
      // keep rendering a stale header/state mix (the old desync bug).
      const headerSig = (d: ClassroomRoundData) => `${d.attendanceDays.join("|")}#${d.taskNames.join("|")}#${(d.quizNames ?? []).join("|")}`;
      const changed = !prevRound
        || JSON.stringify(prevRound.students) !== JSON.stringify(result.data.students)
        || headerSig(prevRound) !== headerSig(result.data);
      if (changed && round === selectedRoundRef.current) {
        setEpochs((e) => ({ ...e, [round]: (e[round] || 0) + 1 }));
      }
      updateStore((prev) => ({ ...prev, [round]: result.data }));
      setFetchError(null);
    } else if (!quiet || reportError) {
      setFetchError(result.error || "Failed to load round data");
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

  // The table owns the only live sync subscription (it patches its own
  // rows); a second connection here would double-process every update.
  // Background freshness comes from ensureRound on every switch instead.

  const switchRound = (next: string) => {
    if (!next || next === selectedRoundRef.current) return;
    tableRef.current?.flush();
    selectedRoundRef.current = next;
    setSelectedRound(next);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `?round=${encodeURIComponent(next)}`);
    }
    // Report failures: a quiet switch that fails used to leave an eternal
    // skeleton with zero feedback.
    ensureRound(next, true, true);
  };

  const handleStructureChanged = (round: string) => {
    ensureRound(round, false);
  };

  const handleRoundDeleted = (round: string) => {
    updateStore((prev) => {
      const next = { ...prev };
      delete next[round];
      return next;
    });
    setEpochs((prev) => {
      const next = { ...prev };
      delete next[round];
      return next;
    });
    setDeletedRounds((prev) => (prev.includes(round) ? prev : [...prev, round]));
    const remaining = roundList.filter((r) => r !== round);
    const nextRound = remaining[0] || "";
    if (nextRound && nextRound !== selectedRoundRef.current) {
      selectedRoundRef.current = nextRound;
      setSelectedRound(nextRound);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `?round=${encodeURIComponent(nextRound)}`);
      }
      void ensureRound(nextRound, true, true);
    } else if (!nextRound) {
      selectedRoundRef.current = "";
      setSelectedRound("");
    }
  };

  const handleSettingsSaved = (round: string, settings: RoundSettings) => {
    settingsRef.current = { ...settingsRef.current, [round]: settings };
    setSettingsStore(settingsRef.current);
  };

  const roundData = store[selectedRound];
  const roundSettings = settingsStore[selectedRound] || DEFAULT_ROUND_SETTINGS;
  const epoch = epochs[selectedRound] || 0;
  const staffList = staffRoster.map((u) => ({
    email: u.email,
    name: u.name,
    isAssigned: u.assignedRounds.includes(selectedRound),
  }));
  const assignedStaff = staffRoster.filter((u) => u.assignedRounds.includes(selectedRound));

  return (
    <div className="space-y-4">
      <div className="glass-panel hud-brackets mesh-crimson animate-rise p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--telemetry)]/30 bg-[var(--telemetry)]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--telemetry)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              CLASSROOM TELEMETRY // LIVE SYNC
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select
                id="round-select"
                aria-label="Active Round"
                value={selectedRound}
                disabled={roundList.length <= 1}
                onChange={(e) => switchRound(e.target.value)}
                className="field-dark focus:field-dark-focus w-auto min-w-[220px] py-2 font-semibold disabled:opacity-50"
              >
                <option value="" disabled>Select a round</option>
                {roundList.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              {refreshing && (
                <span className="animate-pulse font-mono text-xs text-[var(--telemetry)]">Syncing…</span>
              )}
            </div>
          </div>

          {roundData && (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--text)]">{roundData.students.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Students</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--telemetry)]">{roundData.attendanceDays.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Days</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-amber-300">{roundData.taskNames.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Tasks</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {fetchError && (
        <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300 animate-pop">
          {fetchError}
        </p>
      )}

      {/* Assigned staff header: who manages this classroom */}
      <div className="glass-panel noise-overlay flex flex-wrap items-center gap-3 p-3 shadow-[0_8px_28px_-12px_rgb(0_0_0/0.8)]">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Assigned Staff
        </span>
        {assignedStaff.length > 0 ? (
          <>
            <div className="flex -space-x-2">
              {assignedStaff.slice(0, 8).map((s, idx) => (
                <span key={`${s.email || s.name}-${s.role}-${idx}`} className="ring-2 ring-[var(--panel)] rounded-xl" title={`${s.name} (${s.role})`}>
                  <UserAvatar src={s.avatar || null} name={s.name} email={s.email || undefined} size="xs" />
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {assignedStaff.map((s, idx) => (
                <span
                  key={`${s.email || s.name}-${s.role}-${idx}`}
                  title={s.email || s.name}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-150 hover:scale-[1.03] ${ROLE_PILL[s.role] || "border-white/10 bg-white/[0.04] text-zinc-300"}`}
                >
                  {s.name}
                  <span className="opacity-70 capitalize">· {s.role.replace("_", " ")}</span>
                </span>
              ))}
            </div>
          </>
        ) : (
          <span className="text-xs text-zinc-600">No staff assigned to this classroom yet.</span>
        )}
      </div>

      {roundData ? (
        <ClassroomTable
          key={`${selectedRound}:${epoch}`}
          ref={tableRef}
          initialStudents={roundData.students}
          attendanceDays={roundData.attendanceDays}
          taskNames={roundData.taskNames}
          quizNames={roundData.quizNames ?? []}
          selectedRound={selectedRound}
          startColIndex={roundData.startColIndex}
          canManageStructure={canManageStructure}
          isAdmin={isAdmin}
          staffList={staffList}
          gradeOrder={roundData.gradeOrder}
          headersLoaded={roundData.headersLoaded}
          roundSettings={roundSettings}
          onStructureChanged={handleStructureChanged}
          onRoundDeleted={handleRoundDeleted}
          onSettingsSaved={handleSettingsSaved}
        />
      ) : (
        <TableSkeleton rows={10} />
      )}
    </div>
  );
}