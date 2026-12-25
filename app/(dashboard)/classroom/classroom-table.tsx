"use client";

import { useState, useEffect, useMemo, useRef, useTransition, useImperativeHandle } from "react";
import { useRouter } from "next/navigation";
import { syncStudentRowAction, addRoundColumnAction, removeRoundColumnAction, deleteRoundAction, kickStudentFromRoundAction, disqualifyStudentInRoundAction, toggleStaffForRound, upsertRoundSettingsAction, generateStructureAction, setTaskIntegrityFlagAction } from "./actions";
import type { ProjectSyncReport } from "@/lib/roundData";
import { ProjectGradeSyncPanel } from "@/components/project-sync/ProjectGradeSyncPanel";
import { StudentNameButton } from "@/components/student/student-profile-modal";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import { computeEffectiveTotal, getStudentStatus, parseGradeScore, isTaskMissing, isAbsence, type ClassroomStatus } from "@/lib/classroomStatus";
import { computeWeightedTotal, DEFAULT_WEIGHTS } from "@/lib/grading";
import { ATTENDANCE_STATUSES, NOT_RECORDED, normalizeAttendance } from "@/lib/attendance";
import { isClassroomSyncUpdate, parseSyncEvent } from "@/lib/sseSync";
import type { RoundSettings } from "@/lib/roundSettings";
import { flagChipVariant, normalizeTaskIntegrityFlag, type TaskIntegrityFlag } from "@/lib/taskIntegrity";
import type { RoundStudent } from "@/lib/roundData";
import { Dialog } from "@/components/ui/dialog";
import {
  ColumnResizeHandle,
  ResetColumnWidthsButton,
  useResizableColumns,
  type ColumnDef,
} from "@/components/ui/resizable-columns";

export type Student = RoundStudent;

export type ClassroomTableHandle = {
  flush: () => void;
};

const STRUCT_BTN =
  "px-3 py-2 text-xs font-medium text-zinc-300 transition-colors duration-150 hover:bg-itiAccent/10 hover:text-white active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40";

function StaffToggleItem({
  staff,
  selectedRound,
  isManipulating,
  onBusyChange,
  onChanged,
}: {
  staff: { email: string; name: string; isAssigned: boolean };
  selectedRound: string;
  isManipulating: boolean;
  onBusyChange: (delta: number) => void;
  onChanged: () => void;
}) {
  const [isAssigned, setIsAssigned] = useState(staff.isAssigned);
  const [isPending, startTransition] = useTransition();

  const handleToggle = () => {
    if (!selectedRound || isPending || isManipulating) return;
    const newStatus = !isAssigned;
    setIsAssigned(newStatus);
    onBusyChange(1);
    startTransition(async () => {
      try {
        const result = await toggleStaffForRound(staff.email, selectedRound, newStatus);
        if (!result.success) {
          setIsAssigned(!newStatus);
          alert(result.error || "Failed to toggle staff");
        } else {
          onChanged();
        }
      } catch {
        setIsAssigned(!newStatus);
        alert("Failed to toggle staff");
      } finally {
        onBusyChange(-1);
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
        <div className="peer h-5 w-9 rounded-full bg-zinc-700 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-itiAccent peer-checked:shadow-[0_0_12px_-2px_color-mix(in_srgb,var(--theme-accent)_80%,transparent)] peer-checked:after:translate-x-full peer-focus:outline-none disabled:opacity-50"></div>
      </label>
    </li>
  );
}

export function ClassroomTable({
  initialStudents,
  attendanceDays,
  taskNames,
  quizNames = [],
  selectedRound,
  startColIndex,
  canManageStructure,
  isAdmin,
  staffList,
  gradeOrder,
  headersLoaded,
  roundSettings,
  ref,
  onStructureChanged,
  onRoundDeleted,
  onSettingsSaved,
}: {
  initialStudents: Student[];
  attendanceDays: string[];
  taskNames: string[];
  /** Display-only dynamic `Quiz N` columns (never edited here). */
  quizNames?: string[];
  selectedRound?: string;
  startColIndex: number;
  canManageStructure: boolean;
  isAdmin: boolean;
  staffList?: { email: string; name: string; isAssigned: boolean }[];
  gradeOrder: ("bonus" | "project" | "quiz")[];
  /** False when day/task lists are read-failure fallbacks — editing pauses. */
  headersLoaded: boolean;
  roundSettings: RoundSettings;
  ref?: React.Ref<ClassroomTableHandle>;
  onStructureChanged?: (roundName: string) => void;
  onRoundDeleted?: (roundName: string) => void;
  onSettingsSaved?: (roundName: string, settings: RoundSettings) => void;
}) {
  const router = useRouter();
  const [students, setStudents] = useState<Student[]>(initialStudents);

  const columns = useMemo<ColumnDef[]>(
    () => [
      { key: "name", defaultWidth: 190, minWidth: 110 },
      ...(isAdmin ? [{ key: "phone", defaultWidth: 130, minWidth: 90 }] : []),
      ...attendanceDays.map((day, idx) => ({
        key: `day:${idx}:${day}`,
        defaultWidth: 145,
        minWidth: 120,
      })),
      ...taskNames.map((task, idx) => ({
        key: `task:${idx}:${task}`,
        defaultWidth: 135,
        minWidth: 110,
      })),
      ...(quizNames ?? []).map((q, idx) => ({
        key: `quiz:${idx}:${q}`,
        defaultWidth: 95,
        minWidth: 72,
      })),
      { key: "project", defaultWidth: 105, minWidth: 80 },
      { key: "quiz", defaultWidth: 105, minWidth: 80 },
      { key: "bonus", defaultWidth: 105, minWidth: 80 },
      { key: "status", defaultWidth: 135, minWidth: 100 },
    ],
    [isAdmin, attendanceDays, taskNames, quizNames],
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
  } = useResizableColumns("classroom-grid", columns);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [rowMsg, setRowMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const [staffBusyCount, setStaffBusyCount] = useState(0);
  const saveTimeouts = useRef<Record<string, NodeJS.Timeout>>({});
  const pendingSaves = useRef<Set<string>>(new Set());
  const pendingStudents = useRef<Record<string, Student>>({});

  useEffect(() => {
    const timeouts = saveTimeouts.current;
    return () => {
      Object.values(timeouts).forEach((t) => clearTimeout(t));
    };
  }, []);
  // Synchronous double-fire guard: React state (isManipulating) doesn't
  // update within the same tick, so rapid double-clicks slip past it and
  // issue twin structure mutations (the duplicate-Day-4 class of bug).
  const busyRef = useRef(false);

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
      },
      { phone: student.phone || "", name: student.name || "" }
    ).then((result) => {
      // Cell saves used to swallow failures entirely — an exhausted quota
      // looked identical to success until refresh. Surface it instead.
      if (!result.success) {
        setRowMsg({ text: result.error || "Failed to sync — retry in a minute.", type: "error" });
      }
    }).catch(() => {
      setRowMsg({ text: "Failed to sync — check your connection and retry.", type: "error" });
    });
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

  const handleTaskFlagChange = async (student: Student, task: string, value: string) => {
    if (!selectedRound) return;
    const normalized = normalizeTaskIntegrityFlag(value);
    const key = task.toLowerCase().trim();
    const prevFlag = normalizeTaskIntegrityFlag(student.taskFlags?.[key] || "");
    setStudents((prev) =>
      prev.map((s) =>
        s.id === student.id ? { ...s, taskFlags: { ...(s.taskFlags || {}), [key]: normalized } } : s,
      ),
    );
    setRowMsg(null);
    try {
      const result = await setTaskIntegrityFlagAction(selectedRound, student.rowNumber, task, normalized, { phone: student.phone || "", name: student.name || "" });
      if (!result.success) {
        setStudents((prev) =>
          prev.map((s) =>
            s.id === student.id ? { ...s, taskFlags: { ...(s.taskFlags || {}), [key]: prevFlag } } : s,
          ),
        );
        setRowMsg({ text: result.error || "Failed to set task flag.", type: "error" });
      }
    } catch {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === student.id ? { ...s, taskFlags: { ...(s.taskFlags || {}), [key]: prevFlag } } : s,
        ),
      );
      setRowMsg({ text: "Network error setting task flag.", type: "error" });
    }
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
      // P7 sync-update scope + classroom-row filtering (pure, tested).
      const payload = parseSyncEvent(event.data);
      if (!isClassroomSyncUpdate(payload, selectedRound)) return;
      setStudents((prev) => prev.map((currentStudent) => {
        if (currentStudent.rowNumber === payload!.rowNumber && !pendingSaves.current.has(currentStudent.id)) {
          const data = (payload!.data || {}) as Record<string, unknown>;
          const nextFlags = (data.taskFlags && typeof data.taskFlags === "object")
            ? { ...(currentStudent.taskFlags || {}), ...(data.taskFlags as Record<string, TaskIntegrityFlag>) }
            : currentStudent.taskFlags;
          const { taskFlags: _ignoredTaskFlags, ...rest } = data; void _ignoredTaskFlags;
          return { ...currentStudent, ...(rest as object), taskFlags: nextFlags };
        }
        return currentStudent;
      }));
    };

    eventSource.onerror = () => {
      console.warn("SSE connection reconnecting...");
      // EventSource automatically reconnects
    };

    return () => {
      eventSource.close();
    };
  }, [selectedRound]);

  // Status engine reads this round's settings (never hardcoded integers):
  // "Not Present" (+ legacy "Absent") = absence; "Excused" excluded; blank =
  // not recorded; missing Tasks per task mode (Project/Quiz/Bonus/Quiz N never
  // count); quiz/project/total minima gate pass/fail (5 gates).
  const getRowStatus = (student: Student): ClassroomStatus => {
    let absences = 0;
    for (const day of attendanceDays) {
      if (isAbsence(student.attendance[day])) absences++;
    }

    let missingTasks = 0;
    let taskSum = 0;
    for (const task of taskNames) {
      if (isTaskMissing(student.tasks[task])) missingTasks++;
      const n = Number(String(student.tasks[task] ?? "").trim());
      if (Number.isFinite(n)) taskSum += n;
    }

    let presentDays = 0;
    for (const day of attendanceDays) {
      const val = String(student.attendance[day] ?? "").trim().toLowerCase();
      if (val === "present" || val === "attended") presentDays++;
    }
    const quiz = parseGradeScore(student.quizGrade);
    const project = parseGradeScore(student.projectGrade);
    const bonus = parseGradeScore(student.bonusPoints) ?? 0;
    const total = computeWeightedTotal(
      { presentDays, taskSum, projectGrade: project ?? 0, examGrade: quiz ?? 0, bonus },
      DEFAULT_WEIGHTS,
    );

    const effectiveTotal = computeEffectiveTotal(
      { quiz, project, total },
      {
        quizMin: roundSettings.quizMin,
        projectMin: roundSettings.projectMin,
        minTotal: roundSettings.minTotal ?? 0,
      },
    );

    return getStudentStatus(
      { absences, missingTasks, quiz, project, total: effectiveTotal },
      {
        maxAbsences: roundSettings.maxAbsences,
        maxMissedTasks: roundSettings.maxMissedTasks,
        quizMin: roundSettings.quizMin,
        projectMin: roundSettings.projectMin,
        minTotal: roundSettings.minTotal ?? 0,
      },
    );
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [isManipulating, setIsManipulating] = useState(false);

  // Duplicate Day/Task headers collapse into one state key and corrupt edits
  // + statuses silently — surface them instead of merging.
  const duplicateHeaders = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const name of [...attendanceDays, ...taskNames]) {
      const key = name.toLowerCase();
      if (seen.has(key)) dupes.add(name);
      else seen.add(key);
    }
    return [...dupes];
  }, [attendanceDays, taskNames]);

  const formatPhone = (raw: string) => {
    const digits = String(raw || "").replace(/\D/g, "");
    if (digits.length >= 7) return digits.padStart(11, "0");
    return raw?.trim() ? raw : "—";
  };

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
    if (!selectedRound || busyRef.current) return;
    busyRef.current = true;
    setIsManipulating(true);
    setRowMsg(null);
    try {
      // Intent only — the server resolves the position (after last Day) and
      // the name (Day max+1) from live headers, then pre-fills Not Present.
      const result = await addRoundColumnAction(selectedRound, "day");
      if (!result.success) {
        setRowMsg({ text: result.error || "Failed to add day.", type: "error" });
        return;
      }
      if (onStructureChanged) onStructureChanged(selectedRound);
      else router.refresh();
    } catch {
      setRowMsg({ text: "Request failed — check your connection and retry.", type: "error" });
    } finally {
      busyRef.current = false;
      setIsManipulating(false);
    }
  };

  const handleRemoveDay = async () => {
    if (!selectedRound || busyRef.current) return;
    // Strict boundary: always keep at least one Day (server re-verifies).
    if (attendanceDays.length <= 1) {
      setRowMsg({ text: "Cannot remove the final day.", type: "error" });
      return;
    }
    busyRef.current = true;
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
    } catch {
      setRowMsg({ text: "Request failed — check your connection and retry.", type: "error" });
    } finally {
      busyRef.current = false;
      setIsManipulating(false);
    }
  };

  const handleAddTask = async () => {
    if (!selectedRound || busyRef.current) return;
    busyRef.current = true;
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
    } catch {
      setRowMsg({ text: "Request failed — check your connection and retry.", type: "error" });
    } finally {
      busyRef.current = false;
      setIsManipulating(false);
    }
  };

  const handleRemoveTask = async () => {
    if (!selectedRound || busyRef.current) return;
    // Strict boundary: always keep at least one Task (server re-verifies).
    if (taskNames.length <= 1) {
      setRowMsg({ text: "Cannot remove the final task.", type: "error" });
      return;
    }
    busyRef.current = true;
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
    } catch {
      setRowMsg({ text: "Request failed — check your connection and retry.", type: "error" });
    } finally {
      busyRef.current = false;
      setIsManipulating(false);
    }
  };

  const handleDeleteRound = async () => {
    if (!selectedRound) return;
    if (!window.confirm(`Are you sure you want to completely delete the round "${selectedRound}"? This cannot be undone.`)) return;
    if (busyRef.current) return;
    busyRef.current = true;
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
      busyRef.current = false;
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
    if (!window.confirm(`Disqualify ${name} in ${selectedRound}? All Day columns become Not Present and all Task columns become 0.`)) return;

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
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<RoundSettings>(roundSettings);
  const [genDays, setGenDays] = useState("");
  const [genTasks, setGenTasks] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const openSettingsModal = () => {
    setSettingsDraft({ ...roundSettings });
    setGenDays(String(attendanceDays.length));
    setGenTasks(String(taskNames.length));
    setSettingsMsg(null);
    setIsSettingsModalOpen(true);
  };

  const setDraftField = <K extends keyof RoundSettings>(field: K, value: RoundSettings[K]) => {
    setSettingsDraft((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveSettings = async () => {
    if (!selectedRound || isSavingSettings || busyRef.current) return;
    busyRef.current = true;
    setIsSavingSettings(true);
    setSettingsMsg(null);
    try {
      const result = await upsertRoundSettingsAction(selectedRound, settingsDraft);
      if (result.success && result.settings) {
        setSettingsMsg({ text: "Round settings saved.", type: "success" });
        if (onSettingsSaved) onSettingsSaved(selectedRound, result.settings);
      } else {
        setSettingsMsg({ text: result.error || "Failed to save settings.", type: "error" });
      }
    } catch {
      setSettingsMsg({ text: "Failed to save settings.", type: "error" });
    } finally {
      busyRef.current = false;
      setIsSavingSettings(false);
    }
  };

  const handleGenerate = async () => {
    if (!selectedRound || isGenerating || busyRef.current) return;
    const wantDays = Number(genDays);
    const wantTasks = Number(genTasks);
    if (!Number.isInteger(wantDays) || !Number.isInteger(wantTasks) || wantDays < 1 || wantTasks < 1) {
      setSettingsMsg({ text: "Day and task counts must be whole numbers of at least 1.", type: "error" });
      return;
    }
    setIsGenerating(true);
    busyRef.current = true;
    setSettingsMsg(null);
    try {
      const result = await generateStructureAction(selectedRound, wantDays, wantTasks);
      if (result.success) {
        const added = (result.addedDays || 0) + (result.addedTasks || 0);
        setSettingsMsg({
          text: added === 0
            ? "Structure already meets those counts — nothing to generate."
            : `Generated ${result.addedDays || 0} day(s) and ${result.addedTasks || 0} task(s).`,
          type: "success",
        });
        setGenDays(String(Math.max(wantDays, attendanceDays.length)));
        setGenTasks(String(Math.max(wantTasks, taskNames.length)));
        if (added > 0) {
          if (onStructureChanged) onStructureChanged(selectedRound);
          else router.refresh();
        }
      } else {
        setSettingsMsg({ text: result.error || "Failed to generate structure.", type: "error" });
      }
    } catch {
      setSettingsMsg({ text: "Failed to generate structure.", type: "error" });
    } finally {
      busyRef.current = false;
      setIsGenerating(false);
    }
  };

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

  return (
    <div className="space-y-4">
      {rowMsg && (
        <div className={`rounded-xl border p-3 text-sm font-medium animate-pop ${rowMsg.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
          {rowMsg.text}
        </div>
      )}
      {duplicateHeaders.length > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-sm animate-pop" role="alert">
          <p className="font-semibold text-amber-300">
            Duplicate {duplicateHeaders.length === 1 ? "column" : "columns"} detected: {duplicateHeaders.join(", ")}.
          </p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-amber-200/80">
            Cells under these headers overwrite each other and statuses may be wrong.
            Rename the duplicates directly in the sheet (keep Day/Task numbering gap-free),
            then refresh.
          </p>
        </div>
      )}
      <div className="glass-panel noise-overlay sticky top-16 z-30 flex flex-col gap-2.5 p-3 shadow-[0_8px_28px_-12px_rgb(0_0_0/0.8)] backdrop-blur-xl">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="text"
          placeholder={isAdmin ? "Search by name, phone, ID, or email..." : "Search by student name..."}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full flex-1 rounded-xl border border-itiAccent/25 bg-white/[0.05] px-3.5 py-2 text-sm text-zinc-200 shadow-[0_0_18px_-8px_color-mix(in_srgb,var(--theme-accent)_60%,transparent)] outline-none transition-all duration-150 placeholder:text-zinc-600 hover:border-itiAccent/40 focus:border-itiAccent/60 focus:bg-white/[0.07] focus:shadow-[0_0_22px_-6px_color-mix(in_srgb,var(--theme-accent)_70%,transparent)]"
        />
        <ResetColumnWidthsButton show={hasCustomWidths} onReset={resetAll} />
        {selectedRound && (
          <EntityReportMenu
            label="Round Report"
            variant="ghost"
            buildSpec={(): EntityReportSpec => {
              const passCount = filteredStudents.filter((s) => getRowStatus(s) === "Pass").length;
              const dqCount = filteredStudents.filter((s) => getRowStatus(s) === "Disqualified").length;
              const activeCount = filteredStudents.length - passCount - dqCount;
              return {
                filename: `classroom-${selectedRound}`,
                category: "Classroom Round Report",
                title: selectedRound,
                subtitle: `${filteredStudents.length} students · ${attendanceDays.length} days · ${taskNames.length} tasks`,
                kpis: [
                  { label: "Total Students", value: String(filteredStudents.length) },
                  { label: "Pass", value: String(passCount) },
                  { label: "Active", value: String(activeCount) },
                  { label: "Disqualified", value: String(dqCount) },
                ],
                tables: [
                  {
                    title: `Classroom Roster (${filteredStudents.length})`,
                    headers: isAdmin
                      ? ["Student", "Phone", "Project", "Quiz", "Bonus", "Status"]
                      : ["Student", "Project", "Quiz", "Bonus", "Status"],
                    rows: filteredStudents.map((s) =>
                      isAdmin
                        ? [
                            s.name,
                            formatPhone(s.phone),
                            s.projectGrade || "—",
                            s.quizGrade || "—",
                            s.bonusPoints || "0",
                            getRowStatus(s),
                          ]
                        : [
                            s.name,
                            s.projectGrade || "—",
                            s.quizGrade || "—",
                            s.bonusPoints || "0",
                            getRowStatus(s),
                          ],
                    ),
                  },
                ],
              };
            }}
          />
        )}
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
        {canManageStructure && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-white/[0.06] pt-2.5">
          <span className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Structure</span>
          {!headersLoaded && (
            <span className="text-xs text-amber-300/80">Headers unavailable — editing paused</span>
          )}
            <div className="flex items-center divide-x divide-itiAccent/15 overflow-hidden rounded-xl border border-itiAccent/25 bg-itiAccent/[0.04] shadow-[0_0_18px_-8px_color-mix(in_srgb,var(--theme-accent)_60%,transparent)]">
            <button onClick={handleAddDay} disabled={isManipulating || !headersLoaded} className={STRUCT_BTN} title={!headersLoaded ? "Headers unavailable" : "Add a day"}>+ Day</button>
            <button onClick={handleRemoveDay} disabled={isManipulating || !headersLoaded || attendanceDays.length <= 1} className={STRUCT_BTN} title={attendanceDays.length <= 1 ? "A classroom keeps at least one day" : "Remove the last day"}>− Day</button>
            <button onClick={handleAddTask} disabled={isManipulating || !headersLoaded} className={STRUCT_BTN} title={!headersLoaded ? "Headers unavailable" : "Add a task"}>+ Task</button>
            <button onClick={handleRemoveTask} disabled={isManipulating || !headersLoaded || taskNames.length <= 1} className={STRUCT_BTN} title={taskNames.length <= 1 ? "A classroom keeps at least one task" : "Remove the last task"}>− Task</button>
          </div>
            <button onClick={openSettingsModal} disabled={isManipulating} title="Round settings: task mode, structure, pass rules" className="rounded-xl border border-itiAccent/25 bg-itiAccent/[0.06] px-3 py-2 text-xs font-medium text-white shadow-sm transition-all duration-150 hover:bg-itiAccent/15 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50">
            ⚙ Round Settings
          </button>
          {isAdmin && (
            <>
              <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" aria-hidden="true" />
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
      </div>

      {isStaffModalOpen && (
        <Dialog
          open={isStaffModalOpen}
          busy={staffBusyCount > 0}
          onClose={() => {
            if (staffBusyCount === 0) setIsStaffModalOpen(false);
          }}
          title={`Assign Staff to ${selectedRound}`}
        >
          {staffList && staffList.length > 0 ? (
            <ul className="space-y-3">
              {staffList.map((staff) => (
                <StaffToggleItem
                  key={`${staff.email}:${staff.isAssigned}`}
                  staff={staff}
                  selectedRound={selectedRound || ""}
                  isManipulating={isManipulating}
                  onBusyChange={(d) => setStaffBusyCount((c) => Math.max(0, c + d))}
                  onChanged={() => router.refresh()}
                />
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-sm text-zinc-500">No instructors or coordinators found.</p>
          )}
        </Dialog>
      )}

      {isSettingsModalOpen && (
        <Dialog
          open={isSettingsModalOpen}
          busy={isSavingSettings || isGenerating}
          onClose={() => {
            if (!isSavingSettings && !isGenerating) setIsSettingsModalOpen(false);
          }}
          title={`Round Settings — ${selectedRound}`}
          className="max-w-lg"
        >
          <div className="space-y-5">
            {/* Task evaluation mode */}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Task evaluation</h3>
              <div className="flex items-center gap-2">
                {(["binary", "numeric"] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setDraftField("taskMode", mode)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold capitalize transition-all duration-150 active:scale-[0.98] ${
                      settingsDraft.taskMode === mode
                        ? "border-itiAccent/50 bg-itiAccent/15 text-white shadow-[0_0_14px_-4px_color-mix(in_srgb,var(--theme-accent)_80%,transparent)]"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                    }`}
                  >
                    {mode === "binary" ? "Binary (Submitted / Unclaimed)" : "Numeric (graded)"}
                  </button>
                ))}
              </div>
              <div className="flex items-end gap-2">
                <label className="flex-1">
                  <span className="mb-1 block text-xs text-zinc-500">Maximum per task</span>
                  <input
                    type="number" min="1" max="100"
                    value={settingsDraft.taskMax}
                    onChange={(e) => setDraftField("taskMax", Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    className="w-28 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent"
                  />
                </label>
                <p className="mt-1.5 text-xs text-zinc-600">
                  Switching modes re-labels existing task cells on the next edit (scores ↔ Submitted); both read as done either way.
                </p>
              </div>
            </section>

            {/* Bulk structure generation (top-up only, never deletes) */}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Bulk structure (top-up)</h3>
              <div className="flex items-end gap-2">
                <label className="flex-1">
                  <span className="mb-1 block text-xs text-zinc-500">Days (now {attendanceDays.length})</span>
                  <input
                    type="number" min="1" max="30"
                    value={genDays}
                    onChange={(e) => setGenDays(e.target.value)}
                    disabled={isGenerating || !headersLoaded}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent disabled:opacity-50"
                  />
                </label>
                <label className="flex-1">
                  <span className="mb-1 block text-xs text-zinc-500">Tasks (now {taskNames.length})</span>
                  <input
                    type="number" min="1" max="30"
                    value={genTasks}
                    onChange={(e) => setGenTasks(e.target.value)}
                    disabled={isGenerating || !headersLoaded}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent disabled:opacity-50"
                  />
                </label>
                <button
                  onClick={handleGenerate}
                  disabled={isGenerating || isSavingSettings || !headersLoaded}
                  className="shrink-0 rounded-xl border border-itiAccent/30 bg-itiAccent/10 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-itiAccent/20 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
                >
                  {isGenerating ? "Generating…" : "Generate"}
                </button>
              </div>
              {!headersLoaded && (
                <p className="mt-1.5 text-xs text-amber-300/80">Headers unavailable — generation paused.</p>
              )}
            </section>

            {/* Pass / disqualification rules */}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Disqualification &amp; passing rules</h3>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Max absences</span>
                  <input type="number" min="1" value={settingsDraft.maxAbsences} onChange={(e) => setDraftField("maxAbsences", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Max missed tasks</span>
                  <input type="number" min="1" value={settingsDraft.maxMissedTasks} onChange={(e) => setDraftField("maxMissedTasks", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Quiz max</span>
                  <input type="number" min="1" value={settingsDraft.quizMax} onChange={(e) => setDraftField("quizMax", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Quiz min to pass (0 = off)</span>
                  <input type="number" min="0" value={settingsDraft.quizMin} onChange={(e) => setDraftField("quizMin", Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Project max</span>
                  <input type="number" min="1" value={settingsDraft.projectMax} onChange={(e) => setDraftField("projectMax", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Project min to pass (0 = off)</span>
                  <input type="number" min="0" value={settingsDraft.projectMin} onChange={(e) => setDraftField("projectMin", Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Min total to pass (0 = off)</span>
                  <input type="number" min="0" value={settingsDraft.minTotal ?? 0} onChange={(e) => setDraftField("minTotal", Math.max(0, Number(e.target.value) || 0))} className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Schedule / time (Live Board)</span>
                  <input type="text" value={settingsDraft.scheduleTime ?? ''} onChange={(e) => setDraftField('scheduleTime', e.target.value)} placeholder="e.g. Sat/Tue 10:00 AM" className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
                <label>
                  <span className="mb-1 block text-xs text-zinc-500">Hall / room (Live Board)</span>
                  <input type="text" value={settingsDraft.hall ?? ''} onChange={(e) => setDraftField('hall', e.target.value)} placeholder="e.g. Hall A" className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent" />
                </label>
              </div>
            </section>

            {settingsMsg && (
              <p className={`rounded-xl border p-3 text-sm font-medium animate-pop ${settingsMsg.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
                {settingsMsg.text}
              </p>
            )}

            <button
              onClick={handleSaveSettings}
              disabled={isSavingSettings || isGenerating}
              className="w-full rounded-xl border border-itiAccent/40 bg-itiAccent/15 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-itiAccent/25 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
            >
              {isSavingSettings ? "Saving…" : "Save Round Settings"}
            </button>
          </div>
        </Dialog>
      )}

      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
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
          <thead className="border-b border-itiAccent/20 bg-[var(--panel-solid)]/95 text-xs uppercase text-zinc-500 backdrop-blur-xl">
            <tr>
              <th className="sticky left-0 z-20 whitespace-nowrap border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-semibold">
                <span className="block truncate">Student Name</span>
                <ColumnResizeHandle colKey="name" label="Student Name" active={activeKey === "name"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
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
              {attendanceDays.map((day, index) => {
                const key = `day:${index}:${day}`;
                return (
                  <th key={`attendance-header-${day}-${index}`} className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold capitalize">
                    <span className="block truncate">{day}</span>
                    <ColumnResizeHandle colKey={key} label={day} active={activeKey === key} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                  </th>
                );
              })}
              {taskNames.map((task, index) => {
                const key = `task:${index}:${task}`;
                return (
                  <th key={`task-header-${task}-${index}`} className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold capitalize">
                    <span className="block truncate">{task}</span>
                    <ColumnResizeHandle colKey={key} label={task} active={activeKey === key} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                  </th>
                );
              })}
              {/* Display-only dynamic Quiz N columns (read-only) */}
              {quizNames.map((q, index) => {
                const key = `quiz:${index}:${q}`;
                return (
                  <th key={`quiz-header-${q}-${index}`} className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold capitalize opacity-70" title="Read-only (quiz bank)">
                    <span className="block truncate">{q}</span>
                    <ColumnResizeHandle colKey={key} label={q} active={activeKey === key} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                  </th>
                );
              })}
              <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                <span className="block truncate">Project</span>
                <ColumnResizeHandle colKey="project" label="Project" active={activeKey === "project"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
              </th>
              <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                <span className="block truncate">Quiz</span>
                <ColumnResizeHandle colKey="quiz" label="Quiz" active={activeKey === "quiz"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
              </th>
              <th className="relative whitespace-nowrap bg-[var(--panel-solid)]/95 px-4 py-3 font-semibold">
                <span className="block truncate">Bonus</span>
                <ColumnResizeHandle colKey="bonus" label="Bonus" active={activeKey === "bonus"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
              </th>
              <th className="relative bg-[var(--panel-solid)]/95 px-4 py-3 text-right font-semibold">
                <span className="block truncate">Status</span>
                <ColumnResizeHandle colKey="status" label="Status" active={activeKey === "status"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.map((student, rowIndex) => {
              const status = getRowStatus(student);
              const disqualified = status === "Disqualified";
              const passed = status === "Pass";
              const formattedPhone = formatPhone(student.phone);

              return (
                <tr
                  key={student.id}
                  style={{ animationDelay: `${Math.min(rowIndex, 11) * 25}ms` }}
                  className={`animate-row-in row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 ${
                    disqualified ? "bg-rose-950/40 hover:bg-rose-900/30" : passed ? "bg-emerald-950/30 hover:bg-emerald-900/20" : "hover:bg-white/[0.03]"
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
                    {(disqualified || passed) && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {disqualified && (
                          <span className="inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/15 px-1.5 py-px text-[10px] font-medium text-rose-300">
                            Disqualified
                          </span>
                        )}
                        {passed && (
                          <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-px text-[10px] font-medium text-emerald-300">
                            Pass
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                  {isAdmin && (
                    <td
                      style={{ left: widths.name }}
                      className="sticky z-10 overflow-hidden truncate whitespace-nowrap border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-mono tabular-nums text-[13px] text-zinc-400"
                    >
                      {formattedPhone}
                    </td>
                  )}
                  
                  {/* Attendance Inputs */}
                  {attendanceDays.map((day, index) => (
                    <td key={`attendance-cell-${student.id}-${day}-${index}`} className="overflow-hidden px-2 py-3">
                      <select
                        value={student.attendance[day] || ""}
                        onChange={(e) => handleAttendanceChange(student.id, day, e.target.value)}
                        disabled={syncingId === student.id}
                        className={`w-full min-h-[44px] rounded-lg border px-2 py-1.5 text-sm shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors focus:outline-none disabled:opacity-50 ${
                          isAbsence(student.attendance[day]) ? "border-rose-500/25 bg-rose-950/40 text-rose-200 focus:border-rose-300/40" :
                          normalizeAttendance(student.attendance[day]) === "Present" ? "border-emerald-500/25 bg-emerald-950/40 text-emerald-200 focus:border-emerald-300/40" :
                          normalizeAttendance(student.attendance[day]) === "Excused" ? "border-amber-500/25 bg-amber-950/40 text-amber-200 focus:border-amber-300/40" : "border-white/10 bg-white/[0.06] text-zinc-200 focus:border-white/25"
                        }`}
                      >
                        {/* value is canonical; a blank cell is NOT an absence */}
                        <option value={NOT_RECORDED}>not recorded</option>
                        {[...ATTENDANCE_STATUSES].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                  ))}

                  {/* Task Inputs: binary mode is a Submitted/Unclaimed
                      dropdown; numeric mode grades out of the round's max. */}
                  {taskNames.map((task, index) => {
                    const flag = normalizeTaskIntegrityFlag(student.taskFlags?.[task.toLowerCase().trim()] || "");
                    const chip = flagChipVariant(flag);
                    return (
                    <td key={`task-cell-${student.id}-${task}-${index}`} className="overflow-hidden px-2 py-3">
                      <div className="flex flex-col gap-1.5">
                      {roundSettings.taskMode === "binary" ? (
                        <select
                          value={isTaskMissing(student.tasks[task]) ? "Unclaimed" : "Submitted"}
                          onChange={(e) => handleTaskChange(student.id, task, e.target.value === "Submitted" ? "Submitted" : "Unclaimed")}
                          disabled={syncingId === student.id}
                          className={`w-full min-w-0 min-h-[44px] rounded-lg border px-2 py-1.5 text-sm shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-colors focus:outline-none disabled:opacity-50 ${isTaskMissing(student.tasks[task]) ? "border-amber-500/25 bg-amber-950/40 text-amber-200 focus:border-amber-300/40" : "border-emerald-500/25 bg-emerald-950/40 text-emerald-200 focus:border-emerald-300/40"}`}
                        >
                          <option value="Unclaimed">Unclaimed</option>
                          <option value="Submitted">Submitted</option>
                        </select>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          max={roundSettings.taskMax}
                          value={student.tasks[task] || ""}
                          onChange={(e) => handleTaskChange(student.id, task, e.target.value)}
                          disabled={syncingId === student.id}
                          placeholder="0"
                          className="w-full min-w-0 min-h-[44px] tabular-nums rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-all duration-300 ease-out placeholder:text-zinc-700 glow-focus focus:outline-none disabled:opacity-50"
                        />
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {flag && (
                          <span className={`inline-flex items-center rounded-md border px-1.5 py-px text-[10px] font-semibold ${chip === "amber" ? "border-amber-500/35 bg-amber-500/15 text-amber-200" : "border-rose-500/35 bg-rose-500/15 text-rose-200"}`}>
                            {flag === "ai" ? "AI" : "Copied"}
                          </span>
                        )}
                        {canManageStructure && (
                          <select
                            aria-label={`${task} integrity flag`}
                            value={flag}
                            onChange={(e) => handleTaskFlagChange(student, task, e.target.value)}
                            className="w-full min-w-0 flex-1 min-h-[28px] rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400 focus:outline-none"
                          >
                            <option value="">No flag</option>
                            <option value="ai">AI</option>
                            <option value="copied">Copied</option>
                          </select>
                        )}
                      </div>
                      </div>
                    </td>
                    );
                  })}

                  {/* Display-only dynamic Quiz N cells (read-only) */}
                  {quizNames.map((q, qi) => (
                    <td key={`quiz-cell-${student.id}-${q}-${qi}`} className="overflow-hidden px-2 py-3 text-sm text-zinc-400 opacity-70">
                      <span className="block truncate">{student.quizValues?.[q.toLowerCase()] || "—"}</span>
                    </td>
                  ))}

                  {/* Project Input (cap from round settings) */}
                  <td className="overflow-hidden px-2 py-3">
                    <input
                      type="number"
                      min="0"
                      max={roundSettings.projectMax}
                      value={student.projectGrade || ""}
                      onChange={(e) => handleGradeChange(student.id, "projectGrade", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-full min-w-0 min-h-[44px] tabular-nums rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-all duration-300 ease-out placeholder:text-zinc-700 glow-focus focus:outline-none disabled:opacity-50"
                    />
                  </td>

                  {/* Quiz Input (cap from round settings) */}
                  <td className="overflow-hidden px-2 py-3">
                    <input
                      type="number"
                      min="0"
                      max={roundSettings.quizMax}
                      value={student.quizGrade || ""}
                      onChange={(e) => handleGradeChange(student.id, "quizGrade", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-full min-w-0 min-h-[44px] tabular-nums rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-all duration-300 ease-out placeholder:text-zinc-700 glow-focus focus:outline-none disabled:opacity-50"
                    />
                  </td>

                  {/* Bonus Input */}
                  <td className="overflow-hidden px-2 py-3">
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={student.bonusPoints || ""}
                      onChange={(e) => handleGradeChange(student.id, "bonusPoints", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-full min-w-0 min-h-[44px] tabular-nums rounded-lg border border-white/10 bg-white/[0.06] py-1.5 px-2 text-sm text-zinc-100 shadow-[inset_0_1px_3px_rgb(0_0_0/0.4)] transition-all duration-300 ease-out placeholder:text-zinc-700 glow-focus focus:outline-none disabled:opacity-50"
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
            {filteredStudents.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                  {students.length === 0 ? "No students enrolled in this round yet." : "No students match your search."}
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



