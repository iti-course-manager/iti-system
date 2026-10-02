"use client";

import { useState, useEffect, useRef, useTransition, useImperativeHandle } from "react";
import { useRouter } from "next/navigation";
import { syncStudentRowAction, addRoundColumnAction, removeRoundColumnAction, deleteRoundAction, kickStudentFromRoundAction, disqualifyStudentInRoundAction, toggleStaffForRound, type ProjectSyncReport } from "./actions";
import { ProjectGradeSyncPanel } from "@/components/project-sync/ProjectGradeSyncPanel";
import { getStudentStatus, parseQuizScore, isTaskMissing, isAbsence, type ClassroomStatus } from "@/lib/classroomStatus";
import type { RoundStudent } from "@/lib/roundData";

export type Student = RoundStudent;

export type ClassroomTableHandle = {
  flush: () => void;
};

const STRUCT_BTN =
  "px-3 py-2 text-xs font-medium text-zinc-300 transition-colors duration-150 hover:bg-rose-500/10 hover:text-white active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40";

export function ClassroomTable({
  initialStudents,
  attendanceDays,
  taskNames,
  selectedRound,
  startColIndex,
  canManageStructure,
  isAdmin,
  staffList,
  gradeOrder,
  headersLoaded,
  ref,
  onStructureChanged,
  onRoundDeleted,
}: {
  initialStudents: Student[];
  attendanceDays: string[];
  taskNames: string[];
  selectedRound?: string;
  startColIndex: number;
  canManageStructure: boolean;
  isAdmin: boolean;
  staffList?: { email: string; name: string; isAssigned: boolean }[];
  gradeOrder: ("bonus" | "project" | "quiz")[];
  /** False when day/task lists are read-failure fallbacks — editing pauses. */
  headersLoaded: boolean;
  ref?: React.Ref<ClassroomTableHandle>;
  onStructureChanged?: (roundName: string) => void;
  onRoundDeleted?: (roundName: string) => void;
}) {
  const router = useRouter();
  const [students, setStudents] = useState<Student[]>(initialStudents);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const saveTimeouts = useRef<Record<string, NodeJS.Timeout>>({});
  const pendingSaves = useRef<Set<string>>(new Set());
  const pendingStudents = useRef<Record<string, Student>>({});

  const doSync = async (student: Student) => {
    if (!selectedRound) return;
    // Compute dynamically
    const values: string[] = [];
    attendanceDays.forEach(day => values.push(student.attendance[day] || ""));
    taskNames.forEach(task => values.push(student.tasks[task] || ""));
    // Grade order follows the room's actual header layout (strict rooms:
    // Bonus/Project/Quiz; legacy rooms: Project/Quiz/Bonus).
    const gradeValues: Record<"bonus" | "project" | "quiz", string> = {
      bonus: student.bonusPoints || "",
      project: student.projectGrade || "",
      quiz: student.quizGrade || "",
    };
    gradeOrder.forEach(g => values.push(gradeValues[g]));

    await syncStudentRowAction(
      selectedRound,
      student.rowNumber,
      startColIndex,
      values,
      {
        attendance: student.attendance,
        tasks: student.tasks,
        projectGrade: student.projectGrade,
        quizGrade: student.quizGrade,
        bonusPoints: student.bonusPoints
      }
    );
    pendingSaves.current.delete(student.id);
    delete pendingStudents.current[student.id];
    setSyncingId((current) => (current === student.id ? null : current));
  };

  const triggerSave = (student: Student) => {
    if (!selectedRound) return;
    setSyncingId(student.id);
    pendingSaves.current.add(student.id);
    pendingStudents.current[student.id] = student;

    if (saveTimeouts.current[student.id]) {
      clearTimeout(saveTimeouts.current[student.id]);
    }

    saveTimeouts.current[student.id] = setTimeout(() => {
      delete saveTimeouts.current[student.id];
      doSync(student);
    }, 1000);
  };

  // Flush any in-flight debounced saves immediately (called by the manager
  // right before switching rounds so no keystroke is lost).
  const flush = () => {
    for (const key of Object.keys(saveTimeouts.current)) {
      if (saveTimeouts.current[key]) clearTimeout(saveTimeouts.current[key]);
    }
    saveTimeouts.current = {};
    const pending = Object.values(pendingStudents.current);
    pendingStudents.current = {};
    pending.forEach((student) => {
      if (pendingSaves.current.has(student.id)) doSync(student);
    });
  };

  useImperativeHandle(ref, () => ({ flush }));

  const handleAttendanceChange = (studentId: string, day: string, value: string) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        const newStudent = { ...s, attendance: { ...s.attendance, [day]: value } };
        triggerSave(newStudent);
        return newStudent;
      }
      return s;
    }));
  };

  const handleTaskChange = (studentId: string, task: string, value: string) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        const newStudent = { ...s, tasks: { ...s.tasks, [task]: value } };
        triggerSave(newStudent);
        return newStudent;
      }
      return s;
    }));
  };

  const handleGradeChange = (studentId: string, field: "projectGrade" | "quizGrade" | "bonusPoints", value: string) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        const newStudent = { ...s, [field]: value };
        triggerSave(newStudent);
        return newStudent;
      }
      return s;
    }));
  };

  // Real-time SSE Sync
  useEffect(() => {
    if (!selectedRound) return;

    const eventSource = new EventSource('/api/stream');

    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.ping) return;
        
        if (payload.roundName === selectedRound && payload.rowNumber && payload.data) {
          setStudents((prev) => prev.map((currentStudent) => {
            if (currentStudent.rowNumber === payload.rowNumber && !pendingSaves.current.has(currentStudent.id)) {
              return {
                ...currentStudent,
                ...payload.data
              };
            }
            return currentStudent;
          }));
        }
      } catch (e) {
        console.error("SSE parse error", e);
      }
    };

    eventSource.onerror = () => {
      console.warn("SSE connection reconnecting...");
      // EventSource automatically reconnects
    };

    return () => {
      eventSource.close();
    };
  }, [selectedRound]);

  // Strict status engine (single implementation in lib/classroomStatus.ts):
  // Absent = 1 absence (Excused excluded); empty/"0" Task = missing
  // (Project/Quiz/Bonus never count); Disqualified on >=2 absences or
  // >=3 missing; Pass needs <=1 absence, <=2 missing, Quiz > 10 (/30).
  const getRowStatus = (student: Student): ClassroomStatus => {    let absences = 0;
    for (const day of attendanceDays) {
      if (isAbsence(student.attendance[day])) absences++;
    }

    let missingTasks = 0;
    for (const task of taskNames) {
      if (isTaskMissing(student.tasks[task])) missingTasks++;
    }

    return getStudentStatus({ absences, missingTasks, quiz: parseQuizScore(student.quizGrade) });
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [isManipulating, setIsManipulating] = useState(false);
  const [rowMsg, setRowMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Hidden-data matching: name, phone, national ID, and email all match,
  // but the table still renders only the Name and Phone columns.
  const filteredStudents = students.filter(student => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const qDigits = q.replace(/\D/g, "");
    if (student.name.toLowerCase().includes(q)) return true;
    if (student.phone && String(student.phone).toLowerCase().includes(q)) return true;
    if (student.email && student.email.toLowerCase().includes(q)) return true;
    if (student.nationalId && student.nationalId.toLowerCase().includes(q)) return true;
    if (qDigits && String(student.phone).replace(/\D/g, "").includes(qDigits)) return true;
    return false;
  });

  const handleAddDay = async () => {
    if (!selectedRound) return;
    setIsManipulating(true);
    setRowMsg(null);
    try {
      // Intent only — the server resolves the position (after last Day) and
      // the name (Day max+1) from live headers, then pre-fills Absent.
      const result = await addRoundColumnAction(selectedRound, "day");
      if (!result.success) {
        setRowMsg({ text: result.error || "Failed to add day.", type: "error" });
        return;
      }
      if (onStructureChanged) onStructureChanged(selectedRound);
      else router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleRemoveDay = async () => {
    if (!selectedRound) return;
    // Strict boundary: always keep at least one Day (server re-verifies).
    if (attendanceDays.length <= 1) {
      setRowMsg({ text: "Cannot remove the final day.", type: "error" });
      return;
    }
    setIsManipulating(true);
    setRowMsg(null);
    try {
      // Intent only — the server deletes the highest-numbered Day.
      const result = await removeRoundColumnAction(selectedRound, "day");
      if (!result.success) {
        setRowMsg({ text: result.error || "Failed to remove day.", type: "error" });
        return;
      }
      if (onStructureChanged) onStructureChanged(selectedRound);
      else router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleAddTask = async () => {
    if (!selectedRound) return;
    setIsManipulating(true);
    setRowMsg(null);
    try {
      // Intent only — the server inserts at the Project anchor (or
      // end-of-tasks) and names it Task max+1 from live headers.
      const result = await addRoundColumnAction(selectedRound, "task");
      if (!result.success) {
        setRowMsg({ text: result.error || "Failed to add task.", type: "error" });
        return;
      }
      if (onStructureChanged) onStructureChanged(selectedRound);
      else router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleRemoveTask = async () => {
    if (!selectedRound) return;
    // Strict boundary: always keep at least one Task (server re-verifies).
    if (taskNames.length <= 1) {
      setRowMsg({ text: "Cannot remove the final task.", type: "error" });
      return;
    }
    setIsManipulating(true);
    setRowMsg(null);
    try {
      // Intent only — the server deletes the highest-numbered Task.
      const result = await removeRoundColumnAction(selectedRound, "task");
      if (!result.success) {
        setRowMsg({ text: result.error || "Failed to remove task.", type: "error" });
        return;
      }
      if (onStructureChanged) onStructureChanged(selectedRound);
      else router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleDeleteRound = async () => {
    if (!selectedRound) return;
    if (!window.confirm(`Are you sure you want to completely delete the round "${selectedRound}"? This cannot be undone.`)) return;
    
    setIsManipulating(true);
    try {
      const result = await deleteRoundAction(selectedRound);
      if (result.success) {
        if (onRoundDeleted) onRoundDeleted(selectedRound);
        else {
          router.push("/classroom");
          router.refresh();
        }
      } else {
        alert(result.error || "Failed to delete round");
      }
    } finally {
      setIsManipulating(false);
    }
  };

  const handleKick = async (phone: string, name: string) => {
    if (!selectedRound) return;
    if (!window.confirm(`Are you sure you want to kick ${name} from ${selectedRound}? They will be returned to the interview pool.`)) return;

    setIsManipulating(true);
    setRowMsg(null);
    try {
      const result = await kickStudentFromRoundAction(phone, selectedRound);
      if (result.success) {
        setRowMsg({ text: `${name} was removed from ${selectedRound}.`, type: "success" });
        if (onStructureChanged) onStructureChanged(selectedRound);
        else router.refresh();
      } else {
        setRowMsg({ text: result.error || "Failed to kick student.", type: "error" });
      }
    } catch {
      setRowMsg({ text: "Failed to kick student.", type: "error" });
    } finally {
      setIsManipulating(false);
    }
  };

  const handleDisqualify = async (phone: string, name: string) => {
    if (!selectedRound) return;
    if (!window.confirm(`Disqualify ${name} in ${selectedRound}? All Day columns become Absent and all Task columns become 0.`)) return;

    setIsManipulating(true);
    setRowMsg(null);
    try {
      const result = await disqualifyStudentInRoundAction(phone, selectedRound);
      if (result.success) {
        setRowMsg({ text: `${name} was disqualified in ${selectedRound}.`, type: "success" });
        if (onStructureChanged) onStructureChanged(selectedRound);
        else router.refresh();
      } else {
        setRowMsg({ text: result.error || "Failed to disqualify student.", type: "error" });
      }
    } catch {
      setRowMsg({ text: "Failed to disqualify student.", type: "error" });
    } finally {
      setIsManipulating(false);
    }
  };

  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);

  const handleSyncReport = (report: ProjectSyncReport) => {
    if (report.success) {
      const unmatched = (report.externalUnmatched?.length || 0) + (report.classroomUnmatched?.length || 0);
      setRowMsg({
        text: `Synced ${report.synced || 0} grades successfully.${unmatched > 0 ? ` ${unmatched} unmatched — see report.` : ""}`,
        type: "success",
      });
    } else {
      setRowMsg({ text: report.error || "Failed to sync project grades.", type: "error" });
    }
  };

  const StaffToggleItem = ({ staff, selectedRound }: { staff: { email: string; name: string; isAssigned: boolean }, selectedRound: string }) => {
    const [isAssigned, setIsAssigned] = useState(staff.isAssigned);
    const [isPending, startTransition] = useTransition();

    const handleToggle = () => {
      if (!selectedRound) return;
      const newStatus = !isAssigned;
      setIsAssigned(newStatus); // Optimistic UI
      
      startTransition(async () => {
        const result = await toggleStaffForRound(staff.email, selectedRound, newStatus);
        if (!result.success) {
          setIsAssigned(!newStatus); // Revert on failure
          alert(result.error || "Failed to toggle staff");
        } else {
          router.refresh();
        }
      });
    };

    return (
      <li className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 transition-colors hover:bg-white/[0.05]">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-zinc-200">{staff.name}</div>
          <div className="truncate text-xs text-zinc-500">{staff.email}</div>
        </div>
        <label className="relative inline-flex shrink-0 cursor-pointer items-center">
          <input 
            type="checkbox" 
            className="peer sr-only" 
            checked={isAssigned} 
            onChange={handleToggle} 
            disabled={isPending || isManipulating} 
          />
          <div className="peer h-5 w-9 rounded-full bg-zinc-700 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-rose-600 peer-checked:shadow-[0_0_12px_-2px_rgb(225_29_72/0.8)] peer-checked:after:translate-x-full peer-focus:outline-none disabled:opacity-50"></div>
        </label>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      {rowMsg && (
        <div className={`rounded-xl border p-3 text-sm font-medium animate-pop ${rowMsg.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
          {rowMsg.text}
        </div>
      )}
      <div className="glass-panel noise-overlay flex flex-col gap-3 p-3 shadow-[0_8px_28px_-12px_rgb(0_0_0/0.8)] lg:flex-row lg:items-center">
        {canManageStructure && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Structure</span>
            {!headersLoaded && (
              <span className="text-xs text-amber-300/80">Headers unavailable — editing paused</span>
            )}
            <div className="flex items-center divide-x divide-rose-500/15 overflow-hidden rounded-xl border border-rose-500/25 bg-rose-500/[0.04] shadow-[0_0_18px_-8px_rgb(225_29_72/0.6)]">
              <button onClick={handleAddDay} disabled={isManipulating || !headersLoaded} className={STRUCT_BTN} title={!headersLoaded ? "Headers unavailable" : "Add a day"}>+ Day</button>
              <button onClick={handleRemoveDay} disabled={isManipulating || !headersLoaded || attendanceDays.length <= 1} className={STRUCT_BTN} title={attendanceDays.length <= 1 ? "A classroom keeps at least one day" : "Remove the last day"}>− Day</button>
              <button onClick={handleAddTask} disabled={isManipulating || !headersLoaded} className={STRUCT_BTN} title={!headersLoaded ? "Headers unavailable" : "Add a task"}>+ Task</button>
              <button onClick={handleRemoveTask} disabled={isManipulating || !headersLoaded || taskNames.length <= 1} className={STRUCT_BTN} title={taskNames.length <= 1 ? "A classroom keeps at least one task" : "Remove the last task"}>− Task</button>
            </div>
            {isAdmin && (
              <>
                <button onClick={() => setIsStaffModalOpen(true)} disabled={isManipulating} className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-300 shadow-sm transition-all duration-150 hover:bg-violet-500/20 hover:text-violet-100 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50">
                  Assign Staff
                </button>
                <button onClick={handleDeleteRound} disabled={isManipulating} className="rounded-xl border border-rose-700/60 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-200 shadow-sm transition-all duration-150 hover:bg-rose-900 hover:text-white active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50">
                  Delete Round
                </button>
              </>
            )}
          </div>
        )}
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center lg:justify-end">
        <input
          type="text"
          placeholder="Search by name, phone, ID, or email..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full rounded-xl border border-rose-500/25 bg-white/[0.05] px-3.5 py-2 text-sm text-zinc-200 shadow-[0_0_18px_-8px_rgb(225_29_72/0.6)] outline-none transition-all duration-150 placeholder:text-zinc-600 hover:border-rose-500/40 focus:border-rose-500/60 focus:bg-white/[0.07] focus:shadow-[0_0_22px_-6px_rgb(225_29_72/0.7)] md:w-72"
        />
        {canManageStructure && selectedRound && (
          <ProjectGradeSyncPanel
            roundName={selectedRound}
            disabled={isManipulating}
            onSynced={() => {
              if (onStructureChanged) onStructureChanged(selectedRound);
              else router.refresh();
            }}
            onResult={handleSyncReport}
          />
        )}
        </div>
      </div>

      {isStaffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="glass-panel noise-overlay mesh-ghost flex max-h-[90vh] w-full max-w-md animate-pop flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02] p-4">
              <h2 className="text-lg font-semibold text-zinc-100">Assign Staff to {selectedRound}</h2>
              <button onClick={() => setIsStaffModalOpen(false)} className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {staffList && staffList.length > 0 ? (
                <ul className="space-y-3">
                  {staffList.map(staff => (
                    <StaffToggleItem key={staff.email} staff={staff} selectedRound={selectedRound || ""} />
                  ))}
                </ul>
              ) : (
                <p className="py-4 text-center text-sm text-zinc-500">No instructors or coordinators found.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table-shell text-left">
          <thead className="border-b border-rose-500/20 bg-zinc-900/70 text-xs uppercase text-zinc-500 backdrop-blur-xl">
            <tr>
              <th className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold">Student Name</th>
              <th className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold">Phone</th>
              {attendanceDays.map((day, index) => (
                <th key={`attendance-header-${day}-${index}`} className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold capitalize">{day}</th>
              ))}
              {taskNames.map((task, index) => (
                <th key={`task-header-${task}-${index}`} className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold capitalize">{task}</th>
              ))}
              <th className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold">Project</th>
              <th className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold">Quiz</th>
              <th className="whitespace-nowrap bg-zinc-900/70 px-4 py-3 font-semibold">Bonus</th>
              <th className="w-32 bg-zinc-900/70 px-4 py-3 text-right font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.map(student => {
              const status = getRowStatus(student);
              const disqualified = status === "Disqualified";
              const passed = status === "Pass";
              const formattedPhone = String(student.phone).padStart(11, '0');

              return (
                <tr
                  key={student.id}
                  className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 ${
                    disqualified ? "bg-rose-950/40 hover:bg-rose-900/30" : passed ? "bg-emerald-950/30 hover:bg-emerald-900/20" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <td className="px-4 py-3 font-medium text-zinc-100">
                    {student.name}
                    {disqualified && (
                      <span className="ml-2 inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-300">
                        Disqualified
                      </span>
                    )}
                    {passed && (
                      <span className="ml-2 inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                        Pass
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[13px] text-zinc-400">{formattedPhone}</td>
                  
                  {/* Attendance Inputs */}
                  {attendanceDays.map((day, index) => (
                    <td key={`attendance-cell-${student.id}-${day}-${index}`} className="px-4 py-3">
                      <select
                        value={student.attendance[day] || ""}
                        onChange={(e) => handleAttendanceChange(student.id, day, e.target.value)}
                        disabled={syncingId === student.id}
                        className={`w-full rounded-lg border py-1.5 px-2 text-sm shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors focus:outline-none disabled:opacity-50 ${
                          student.attendance[day] === "Absent" ? "border-rose-500/25 bg-rose-950/40 text-rose-200 focus:border-rose-300/40" :
                          student.attendance[day] === "Present" ? "border-emerald-500/25 bg-emerald-950/40 text-emerald-200 focus:border-emerald-300/40" :
                          student.attendance[day] === "Excused" ? "border-amber-500/25 bg-amber-950/40 text-amber-200 focus:border-amber-300/40" : "border-white/10 bg-white/[0.06] text-zinc-200 focus:border-white/25"
                        }`}
                      >
                        <option value="" disabled>-</option>
                        <option value="Present">Present</option>
                        <option value="Absent">Absent</option>
                        <option value="Excused">Excused</option>
                      </select>
                    </td>
                  ))}

                  {/* Task Inputs */}
                  {taskNames.map((task, index) => (
                    <td key={`task-cell-${student.id}-${task}-${index}`} className="px-4 py-3">
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={student.tasks[task] || ""}
                        onChange={(e) => handleTaskChange(student.id, task, e.target.value)}
                        disabled={syncingId === student.id}
                        placeholder="0"
                        className="w-20 rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors placeholder:text-zinc-700 focus:border-rose-500/50 focus:outline-none disabled:opacity-50"
                      />
                    </td>
                  ))}

                  {/* Project Input */}
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={student.projectGrade || ""}
                      onChange={(e) => handleGradeChange(student.id, "projectGrade", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-20 rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors placeholder:text-zinc-700 focus:border-rose-500/50 focus:outline-none disabled:opacity-50"
                    />
                  </td>

                  {/* Quiz Input (max 30; Pass needs Quiz > 10) */}
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={student.quizGrade || ""}
                      onChange={(e) => handleGradeChange(student.id, "quizGrade", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-20 rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors placeholder:text-zinc-700 focus:border-rose-500/50 focus:outline-none disabled:opacity-50"
                    />
                  </td>

                  {/* Bonus Input */}
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={student.bonusPoints || ""}
                      onChange={(e) => handleGradeChange(student.id, "bonusPoints", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-20 rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors placeholder:text-zinc-700 focus:border-rose-500/50 focus:outline-none disabled:opacity-50"
                    />
                  </td>
                  
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      {syncingId === student.id && (
                        <span className="animate-pulse text-xs text-zinc-500">Syncing...</span>
                      )}
                      {canManageStructure && (
                        <button
                          onClick={() => handleDisqualify(student.phone, student.name)}
                          disabled={isManipulating}
                          className="mt-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300 shadow-sm transition-all hover:bg-amber-500/25 active:scale-95 disabled:opacity-50"
                        >
                          Disqualify
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          onClick={() => handleKick(student.phone, student.name)}
                          disabled={isManipulating}
                          className="mt-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300 shadow-sm transition-all hover:bg-rose-500/25 active:scale-95 disabled:opacity-50"
                        >
                          Kick
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}
