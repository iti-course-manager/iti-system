"use client";

import { useState } from "react";
import { finalizeCourseSync, unfinalizeCourseSync } from "./actions";
import { useRouter } from "next/navigation";
import type { SystemSettings } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { computeWeightedTotal, DEFAULT_WEIGHTS, type GradeWeights } from "@/lib/grading";
import { ProjectGradeSyncPanel } from "@/components/project-sync/ProjectGradeSyncPanel";
import type { ProjectSyncReport } from "../classroom/actions";

export type StudentGrade = {
  id: string;
  rowNumber: number;
  name: string;
  phone: string;
  course?: string;
  projectGrade: number;
  examGrade: number;
  bonus: number;
  presentDays: number;
  taskSum: number;
  totalScore: number;
  isDisqualified?: boolean;
};

const WEIGHT_FIELDS: { key: keyof GradeWeights; label: string; hint: string; step: number }[] = [
  { key: "attendanceWeight", label: "Attendance weight", hint: "Points per present day", step: 1 },
  { key: "tasksMultiplier", label: "Tasks multiplier", hint: "× task sum", step: 0.5 },
  { key: "projectMultiplier", label: "Project multiplier", hint: "× project grade", step: 0.5 },
  { key: "quizMultiplier", label: "Quiz multiplier", hint: "× quiz grade", step: 0.5 },
  { key: "bonusMultiplier", label: "Bonus multiplier", hint: "× bonus points", step: 0.5 },
];

export function GradesClient({ initialStudents, isAdmin, selectedCourse, settings = DEFAULT_SETTINGS, finalizedWeights = null, onDataChanged, canSync = false }: { initialStudents: StudentGrade[], isAdmin: boolean, selectedCourse?: string, settings?: SystemSettings, finalizedWeights?: GradeWeights | null, onDataChanged?: (round: string) => void, canSync?: boolean }) {
  const [students] = useState<StudentGrade[]>(initialStudents);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isUnfinalizing, setIsUnfinalizing] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isWeightModalOpen, setIsWeightModalOpen] = useState(false);
  const [weights, setWeights] = useState<GradeWeights>({ ...DEFAULT_WEIGHTS });
  const router = useRouter();

  const isFinalized = finalizedWeights !== null;
  const displayTotal = (s: StudentGrade) =>
    finalizedWeights ? computeWeightedTotal(s, finalizedWeights) : s.totalScore;

  const handleSyncResult = (report: ProjectSyncReport) => {
    if (report.success) {
      const unmatched = (report.externalUnmatched?.length || 0) + (report.classroomUnmatched?.length || 0);
      setMessage({
        text: `Synced ${report.synced || 0} grades successfully.${unmatched > 0 ? ` ${unmatched} unmatched — see report.` : ""}`,
        type: "success",
      });
    } else {
      setMessage({ text: report.error || "Failed to sync project grades.", type: "error" });
    }
  };

  const handleFinalize = async () => {
    if (!selectedCourse) return;
    setIsWeightModalOpen(false);
    setIsSyncing(true);
    setMessage(null);

    const result = await finalizeCourseSync(students, selectedCourse, weights);

    if (result.success) {
      setMessage({ text: result.message || "Successfully finalized course!", type: "success" });
      if (selectedCourse) onDataChanged?.(selectedCourse);
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to sync.", type: "error" });
    }

    setIsSyncing(false);
  };

  const handleUnfinalize = async () => {
    if (!selectedCourse) return;
    if (!window.confirm(
      `Are you sure you want to unfinalize "${selectedCourse}"?\n\nThis will clear the Succeeded/Disqualified statuses in the Master Sheet for students in this round.`
    )) return;

    setIsUnfinalizing(true);
    setMessage(null);
    
    const result = await unfinalizeCourseSync(selectedCourse);

    if (result.success) {
      setMessage({ text: result.message || "Successfully unfinalized course.", type: "success" });
      if (selectedCourse) onDataChanged?.(selectedCourse);
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to unfinalize.", type: "error" });
    }

    setIsUnfinalizing(false);
  };

  return (
    <div className="space-y-4">
      {message && (
        <div className={`rounded-xl border p-4 text-sm font-medium animate-pop ${message.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
          {message.text}
        </div>
      )}

      {isFinalized && (
        <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 px-4 py-3 text-sm font-medium text-violet-300 animate-pop">
          This round is finalized{finalizedWeights ? " with custom weights" : ""}. Totals below match the sheet.
          {isAdmin ? " Unfinalize to unlock it for changes." : ""}
        </div>
      )}

      {isAdmin && (
        <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise mb-4 flex justify-end gap-3 p-3">
          {isFinalized ? (
            <button
              onClick={handleUnfinalize}
              disabled={isUnfinalizing || isSyncing || !selectedCourse}
              className="btn-ghost-dark h-10 border-rose-500/30 px-4 text-rose-300! hover:border-rose-500/50! hover:bg-rose-500/10!"
            >
              {isUnfinalizing ? "Unfinalizing..." : "Unfinalize Course"}
            </button>
          ) : (
            <button
              onClick={() => {
                setWeights({ ...DEFAULT_WEIGHTS });
                setMessage(null);
                setIsWeightModalOpen(true);
              }}
              disabled={isSyncing || isUnfinalizing || !selectedCourse}
              className="btn-blood h-10 px-4"
            >
              Finalize Course
            </button>
          )}
        </div>
      )}

      {isWeightModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="glass-panel noise-overlay mesh-ghost w-full max-w-md animate-pop p-6">
            <h2 className="text-lg font-bold tracking-tight text-zinc-50">
              Finalize {selectedCourse}
            </h2>
            <p className="mt-1 text-[13px] text-zinc-500">
              Set the grading weights. Totals are written to the sheet and the round is sorted.
            </p>
            <div className="mt-4 space-y-3">
              {WEIGHT_FIELDS.map((f) => (
                <label key={f.key} className="block text-sm">
                  <span className="font-medium text-zinc-200">
                    {f.label} <span className="font-normal text-zinc-500">({f.hint})</span>
                  </span>
                  <input
                    type="number"
                    min="0"
                    step={f.step}
                    value={weights[f.key]}
                    onChange={(e) => setWeights((prev) => ({
                      ...prev,
                      [f.key]: e.target.value === "" ? 0 : Number(e.target.value),
                    }))}
                    disabled={isSyncing}
                    className="field-dark focus:field-dark-focus mt-1.5 py-2 disabled:opacity-50"
                  />
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsWeightModalOpen(false)}
                disabled={isSyncing}
                className="btn-ghost-dark h-10 px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleFinalize}
                disabled={isSyncing}
                className="btn-blood h-10 px-5"
              >
                {isSyncing ? "Finalizing..." : "Confirm Finalize"}
              </button>
            </div>
          </div>
        </div>
      )}

      {canSync && selectedCourse && (
        <div className="flex justify-end">
          <ProjectGradeSyncPanel
            roundName={selectedCourse}
            totalsStaleHint={isFinalized}
            onSynced={() => {
              onDataChanged?.(selectedCourse);
              router.refresh();
            }}
            onResult={handleSyncResult}
          />
        </div>
      )}

      <div className="glass-panel animate-rise overflow-hidden">
        <div className="relative max-h-[70vh] overflow-x-auto overflow-y-auto">
          <table className="table-shell text-left">
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-black/40 text-xs uppercase text-zinc-500 shadow-md backdrop-blur-xl">
              <tr>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Name</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Phone</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Present Days</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Tasks Sum</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Project</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Exam</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Bonus</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold text-rose-400">Total Score</th>
                <th className="w-32 bg-black/40 px-4 py-3 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {students.map(student => {
                const disqualified = student.isDisqualified;

                return (
                  <tr
                    key={student.id}
                    className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 ${
                      disqualified ? "bg-rose-950/40 hover:bg-rose-900/30" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-zinc-100">{student.name}</td>
                    <td className="px-4 py-3 font-mono text-[13px] text-zinc-400">{student.phone}</td>
                    <td className="px-4 py-3 text-zinc-300">{student.presentDays} <span className="text-xs text-zinc-600">({student.presentDays * settings.attendancePoints} pts)</span></td>
                    <td className="px-4 py-3 text-zinc-300">{student.taskSum}</td>
                    <td className="px-4 py-3 text-zinc-300">{student.projectGrade}</td>
                    <td className="px-4 py-3 text-zinc-300">{student.examGrade}</td>
                    <td className="px-4 py-3 text-zinc-300">{student.bonus} <span className="text-xs text-zinc-600">({student.bonus * settings.bonusMultiplier} pts)</span></td>
                    <td className="px-4 py-3 font-bold text-rose-400">{displayTotal(student)}</td>
                    <td className="px-4 py-3 text-right">
                      {disqualified && (
                        <span className="inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                          Disqualified
                        </span>
                      )}
                      {!disqualified && (
                        <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                          Succeeded
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {students.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                    No data available. Select a round from the dropdown.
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
