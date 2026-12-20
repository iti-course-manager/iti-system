"use client";

import { useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { finalizeCourseSync, unfinalizeCourseSync } from "./actions";
import { useRouter } from "next/navigation";
import type { SystemSettings } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { computeWeightedTotal, DEFAULT_WEIGHTS, type GradeWeights } from "@/lib/grading";
import { ProjectGradeSyncPanel } from "@/components/project-sync/ProjectGradeSyncPanel";
import type { ProjectSyncReport, StudentGrade } from "@/lib/roundData";
import { StudentNameButton } from "@/components/student/student-profile-modal";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import { GraduationCap } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ColumnResizeHandle,
  ResetColumnWidthsButton,
  useResizableColumns,
  type ColumnDef,
} from "@/components/ui/resizable-columns";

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
  const [modalError, setModalError] = useState<string | null>(null);
  const [weights, setWeights] = useState<GradeWeights>({ ...DEFAULT_WEIGHTS });
  const router = useRouter();

  const columns = useMemo<ColumnDef[]>(
    () => [
      { key: "name", defaultWidth: 190, minWidth: 110 },
      ...(isAdmin ? [{ key: "phone", defaultWidth: 130, minWidth: 90 }] : []),
      { key: "present", defaultWidth: 125, minWidth: 90 },
      { key: "tasks", defaultWidth: 115, minWidth: 85 },
      { key: "project", defaultWidth: 105, minWidth: 80 },
      { key: "exam", defaultWidth: 105, minWidth: 80 },
      { key: "bonus", defaultWidth: 115, minWidth: 85 },
      { key: "total", defaultWidth: 125, minWidth: 90 },
      { key: "status", defaultWidth: 135, minWidth: 100 },
    ],
    [isAdmin],
  );

  const {
    widths,
    totalWidth,
    hasCustomWidths,
    activeKey,
    startResize,
    stepResize,
    resetColumn,
    resetAll,
    tableResizeProps,
  } = useResizableColumns("grades-table", columns);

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
    if (!selectedCourse || isSyncing) return;
    setIsSyncing(true);
    setModalError(null);
    setMessage(null);

    try {
      const result = await finalizeCourseSync(students, selectedCourse, weights);

      if (result.success) {
        setMessage({ text: result.message || "Successfully finalized course!", type: "success" });
        setIsWeightModalOpen(false);
        if (selectedCourse) onDataChanged?.(selectedCourse);
        router.refresh();
      } else {
        setModalError(result.error || "Failed to sync.");
      }
    } catch {
      setModalError("Failed to sync.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUnfinalize = async () => {
    if (!selectedCourse || isUnfinalizing) return;
    if (!window.confirm(
      `Are you sure you want to unfinalize "${selectedCourse}"?\n\nThis will clear the Succeeded/Disqualified statuses in the Master Sheet for students in this round.`
    )) return;

    setIsUnfinalizing(true);
    setMessage(null);

    try {
      const result = await unfinalizeCourseSync(selectedCourse);

      if (result.success) {
        setMessage({ text: result.message || "Successfully unfinalized course.", type: "success" });
        if (selectedCourse) onDataChanged?.(selectedCourse);
        router.refresh();
      } else {
        setMessage({ text: result.error || "Failed to unfinalize.", type: "error" });
      }
    } catch {
      setMessage({ text: "Network error while unfinalizing round.", type: "error" });
    } finally {
      setIsUnfinalizing(false);
    }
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
                setModalError(null);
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

      <Dialog
        open={isWeightModalOpen}
        busy={isSyncing}
        onClose={() => {
          if (!isSyncing) setIsWeightModalOpen(false);
        }}
        title={`Finalize ${selectedCourse ?? ""}`}
        ariaLabel={`Finalize ${selectedCourse ?? ""}`}
        className="glass-panel noise-overlay mesh-ghost max-w-md p-6"
        footer={
          <>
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
          </>
        }
      >
        <p className="text-[13px] text-zinc-500">
          Set the grading weights. Totals are written to the sheet and the round is sorted.
        </p>
        {modalError && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-300 animate-pop">
            {modalError}
          </p>
        )}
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
      </Dialog>

      {selectedCourse && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <EntityReportMenu
            label="Round Report"
            variant="ghost"
            buildSpec={(): EntityReportSpec => {
              const passCount = students.filter((s) => (s.status ?? (s.isDisqualified ? "Disqualified" : "Pass")) === "Pass").length;
              const dqCount = students.filter((s) => (s.status ?? (s.isDisqualified ? "Disqualified" : "Pass")) === "Disqualified").length;
              const activeCount = students.length - passCount - dqCount;
              return {
                filename: `round-grades-${selectedCourse}`,
                category: "Round Grades Report",
                title: selectedCourse,
                subtitle: isFinalized ? "Finalized Round Grades" : "Live Round Grades",
                kpis: [
                  { label: "Total Students", value: String(students.length) },
                  { label: "Pass", value: String(passCount) },
                  { label: "Active", value: String(activeCount) },
                  { label: "Disqualified", value: String(dqCount) },
                ],
                tables: [
                  {
                    title: `Student Grades (${students.length})`,
                    headers: isAdmin
                      ? ["Name", "Phone", "Present Days", "Tasks Sum", "Project", "Exam", "Bonus", "Total", "Status"]
                      : ["Name", "Present Days", "Tasks Sum", "Project", "Exam", "Bonus", "Total", "Status"],
                    rows: students.map((s) =>
                      isAdmin
                        ? [
                            s.name,
                            s.phone || "—",
                            String(s.presentDays),
                            String(s.taskSum),
                            String(s.projectGrade),
                            String(s.examGrade),
                            String(s.bonus),
                            String(displayTotal(s)),
                            s.status ?? (s.isDisqualified ? "Disqualified" : "Pass"),
                          ]
                        : [
                            s.name,
                            String(s.presentDays),
                            String(s.taskSum),
                            String(s.projectGrade),
                            String(s.examGrade),
                            String(s.bonus),
                            String(displayTotal(s)),
                            s.status ?? (s.isDisqualified ? "Disqualified" : "Pass"),
                          ],
                    ),
                  },
                ],
              };
            }}
          />
          {canSync && (
            <ProjectGradeSyncPanel
              roundName={selectedCourse}
              totalsStaleHint={isFinalized}
              onSynced={() => {
                onDataChanged?.(selectedCourse);
                router.refresh();
              }}
              onResult={handleSyncResult}
            />
          )}
          <ResetColumnWidthsButton show={hasCustomWidths} onReset={resetAll} />
        </div>
      )}

      <div className="glass-panel animate-rise overflow-hidden">
        <div className="relative max-h-[70vh] overflow-x-auto overflow-y-auto">
          <table
            {...tableResizeProps}
            data-resizable-managed="true"
            className="table-shell table-fixed text-left"
            style={{ width: totalWidth, minWidth: "100%" }}
          >
            <colgroup>
              {columns.map((col) => (
                <col key={col.key} style={{ width: widths[col.key] }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-[var(--panel-solid)]/95 text-xs uppercase text-zinc-500 shadow-md backdrop-blur-xl">
              <tr>
                <th className="sticky left-0 z-20 whitespace-nowrap border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-semibold">
                  <span className="block truncate">Name</span>
                  <ColumnResizeHandle colKey="name" label="Name" active={activeKey === "name"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                {isAdmin && (
                  <th
                    style={{ left: widths.name }}
                    className="sticky z-20 whitespace-nowrap border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-semibold"
                  >
                    <span className="block truncate">Phone</span>
                    <ColumnResizeHandle colKey="phone" label="Phone" active={activeKey === "phone"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                  </th>
                )}
                <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                  <span className="block truncate">Present Days</span>
                  <ColumnResizeHandle colKey="present" label="Present Days" active={activeKey === "present"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                  <span className="block truncate">Tasks Sum</span>
                  <ColumnResizeHandle colKey="tasks" label="Tasks Sum" active={activeKey === "tasks"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                  <span className="block truncate">Project</span>
                  <ColumnResizeHandle colKey="project" label="Project" active={activeKey === "project"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                  <span className="block truncate">Exam</span>
                  <ColumnResizeHandle colKey="exam" label="Exam" active={activeKey === "exam"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                  <span className="block truncate">Bonus</span>
                  <ColumnResizeHandle colKey="bonus" label="Bonus" active={activeKey === "bonus"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold text-rose-400">
                  <span className="block truncate">Total Score</span>
                  <ColumnResizeHandle colKey="total" label="Total Score" active={activeKey === "total"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative bg-[var(--panel-solid)]/95 px-4 py-3 text-right font-semibold">
                  <span className="block truncate">Status</span>
                  <ColumnResizeHandle colKey="status" label="Status" active={activeKey === "status"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
              </tr>
            </thead>
            <tbody key={selectedCourse ?? "none"}>
              {students.map((student, rowIndex) => {
                const status = student.status ?? (student.isDisqualified ? "Disqualified" : "Pass");
                const disqualified = status === "Disqualified";

                return (
                  <tr
                    key={student.id}
                    style={{ animationDelay: `${Math.min(rowIndex, 11) * 25}ms` }}
                    className={`animate-row-in row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 ${
                      disqualified ? "bg-rose-950/40 hover:bg-rose-900/30" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <td className="sticky left-0 z-10 overflow-hidden border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-medium text-zinc-100">
                      <StudentNameButton
                        name={student.name}
                        phone={student.phone}
                        nationalId={student.nationalId}
                        profileToken={student.profileToken}
                        className="w-full"
                      />
                    </td>
                    {isAdmin && (
                      <td
                        style={{ left: widths.name }}
                        className="sticky z-10 overflow-hidden truncate whitespace-nowrap border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-mono text-[13px] text-zinc-400"
                      >
                        {student.phone}
                      </td>
                    )}
                    <td className="px-4 py-3 text-zinc-300">
                      {student.presentDays}{" "}
                      <span className="text-xs text-zinc-600">
                        ({student.presentDays * (finalizedWeights ? finalizedWeights.attendanceWeight : settings.attendancePoints)} pts)
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">{student.taskSum}</td>
                    <td className="px-4 py-3 text-zinc-300">{student.projectGrade}</td>
                    <td className="px-4 py-3 text-zinc-300">{student.examGrade}</td>
                    <td className="px-4 py-3 text-zinc-300">
                      {student.bonus}{" "}
                      <span className="text-xs text-zinc-600">
                        ({student.bonus * (finalizedWeights ? finalizedWeights.bonusMultiplier : settings.bonusMultiplier)} pts)
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-rose-400">{displayTotal(student)}</td>
                    <td className="px-4 py-3 text-right">
                      {status === "Disqualified" && (
                        <span className="inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                          Disqualified
                        </span>
                      )}
                      {status === "Pass" && (
                        <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                          Pass
                        </span>
                      )}
                      {status === "Active" && (
                        <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                          Active
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {students.length === 0 && (
                <tr>
                  <td colSpan={columns.length}>
                    <EmptyState icon={GraduationCap} title="No data available." hint="Select a round from the dropdown." />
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
