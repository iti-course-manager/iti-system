import { readCourseSheet } from "@/lib/googleSheets";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import type { SystemSettings } from "@/lib/types";
import { getStudentStatus, isAbsence, isTaskMissing, parseGradeScore } from "@/lib/classroomStatus";
import { normalizeAttendance } from "@/lib/attendance";
import { DEFAULT_ROUND_SETTINGS, type RoundSettings } from "@/lib/roundSettings";

export type RoundStudent = {
  id: string;
  rowNumber: number;
  name: string;
  phone: string;
  /** Search-only: matched by search, never rendered as a column. */
  email: string;
  /** Search-only: matched by search, never rendered as a column. */
  nationalId: string;
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  /** Per-task integrity flag, keyed by lowercased task header. */
  taskFlags?: Record<string, "" | "ai" | "copied">;
  projectGrade?: string;
  quizGrade?: string;
  bonusPoints?: string;
  /** Display-only dynamic `Quiz N` cells, keyed by lowercased header. */
  quizValues?: Record<string, string>;
};

export type ClassroomRoundData = {
  students: RoundStudent[];
  attendanceDays: string[];
  taskNames: string[];
  /**
   * Display-only dynamic `Quiz N` columns (quiz bank feeds these; classroom
   * never edits them; NOT tasks; NOT the permanent Final `Quiz` column).
   */
  quizNames: string[];
  startColIndex: number;
  course: string;
  /**
   * Grade write order resolved from actual header positions, so row syncs
   * land in the right columns on both strict (Bonus/Project/Quiz) and
   * legacy (Project Grade/Quiz Grade/Bonus Points) layouts.
   */
  gradeOrder: ("bonus" | "project" | "quiz")[];
  /**
   * False when the sheet read returned no rows (throttled/empty) and the
   * day/task lists are therefore FALLBACKS, not real headers. The UI must
   * disable structure editing while false — never mutate on hallucinated
   * columns.
   */
  headersLoaded: boolean;
};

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
  status?: "Pass" | "Active" | "Disqualified";
  absentCount?: number;
  missedTasksCount?: number;
  examScore?: number | null;
  projectScore?: number | null;
};

export type GradeRoundData = {
  students: StudentGrade[];
};

/** Result of syncing external project grades into a classroom round. */
export type ProjectSyncReport = {
  success: boolean;
  error?: string;
  /** Project cells overwritten. */
  synced?: number;
  /** Classroom rows with no external grade (name + raw phone). */
  classroomUnmatched?: { name: string; phone: string }[];
  /** External numbers matching no classroom row (phone + grade). */
  externalUnmatched?: { phone: string; grade: string }[];
  /** External rows dropped by the phone/grade rules. */
  skipped?: number;
};

const ROUND_RANGE = (roundName: string) => `'${roundName}'!A:ZZ`;

export async function buildClassroomRoundData(sheetId: string, roundName: string): Promise<ClassroomRoundData> {
  const rows = await readCourseSheet(sheetId, ROUND_RANGE(roundName));

  // Dynamic Columns parsing
  let startColIndex = 14; // Default fallback (Column O)
  let attendanceDays: string[] = [];
  let taskNames: string[] = [];
  let normalizedHeaders: string[] = [];

  if (rows.length > 0) {
    const headers = rows[0].map(h => String(h).toLowerCase().trim());
    normalizedHeaders = headers;
    const firstDayIdx = headers.findIndex(h => h.includes("day 1") || h.includes("attendance day"));
    if (firstDayIdx !== -1) {
      startColIndex = firstDayIdx;
    }

    attendanceDays = headers
      .filter(h => h.includes("day ") || h.includes("attendance day"))
      .map(h => h.replace("attendance", "").trim());
    taskNames = headers
      .filter(h => !h.includes("source") && (h.includes("task ") || (h.includes("task") && /\d/.test(h))));
  }

  // Fallbacks if headers are totally missing
  if (attendanceDays.length === 0) attendanceDays = Array.from({ length: 5 }, (_, i) => `day ${i + 1}`);
  if (taskNames.length === 0) taskNames = Array.from({ length: 3 }, (_, i) => `task ${i + 1}`);

  // Contact columns resolved by header name (same rules as the interviews
  // allocator); absent columns resolve to "" and simply never match.
  // Grade columns likewise resolved once by name. All three must be present
  // to reorder; otherwise the legacy Project/Quiz/Bonus order is kept so old
  // partial rooms retain their previous write behavior.
  const emailColIdx = normalizedHeaders.findIndex((h) => h.includes("email") || h.includes("e-mail"));
  const nationalIdColIdx = normalizedHeaders.findIndex((h) => h === "id" || h.includes("national"));
  const bonusColIdx = normalizedHeaders.findIndex((h) => h.includes("bonus"));
  const projectColIdx = normalizedHeaders.findIndex((h) => h.includes("project"));
  // Final Quiz column: exact "quiz" first, then legacy exam/quiz-grade, then
  // any quiz-ish column EXCEPT dynamic `Quiz N` (those are display-only).
  const QUIZ_NUMBERED = /^quiz \d+$/;
  const quizColIdx = normalizedHeaders.findIndex((h) => h === "quiz") !== -1
    ? normalizedHeaders.findIndex((h) => h === "quiz")
    : normalizedHeaders.findIndex((h) => h === "exam") !== -1
      ? normalizedHeaders.findIndex((h) => h === "exam")
      : normalizedHeaders.findIndex((h) => h.includes("quiz grade")) !== -1
        ? normalizedHeaders.findIndex((h) => h.includes("quiz grade"))
        : normalizedHeaders.findIndex((h) => h.includes("quiz") && !QUIZ_NUMBERED.test(h));
  const gradeOrder: ("bonus" | "project" | "quiz")[] =
    bonusColIdx !== -1 && projectColIdx !== -1 && quizColIdx !== -1
      ? ([
          { key: "bonus", idx: bonusColIdx },
          { key: "project", idx: projectColIdx },
          { key: "quiz", idx: quizColIdx },
        ] as const)
          .slice()
          .sort((a, b) => a.idx - b.idx)
          .map((s) => s.key)
      : ["project", "quiz", "bonus"];

  // Display-only dynamic Quiz N columns (strict ^Quiz N$, not permanent Quiz).
  const rawHeaders = rows.length > 0 ? rows[0].map((h) => String(h)) : [];
  const quizNames = rawHeaders
    .map((h) => h.trim())
    .filter((h) => /^quiz \d+$/i.test(h));

  const students: RoundStudent[] = rows.map((row, index) => {
    const attendance: Record<string, string> = {};
    attendanceDays.forEach((day, i) => {
      const colIdx = normalizedHeaders.indexOf(day.toLowerCase().trim());
      const resolvedIdx = colIdx !== -1 ? colIdx : startColIndex + i;
      const raw = row[resolvedIdx] || "";
      // Canonical vocabulary; legacy "Absent" reads as "Not Present",
      // legacy "Attended" reads as "Present", blank stays not-recorded.
      attendance[day] = normalizeAttendance(raw);
    });

    const tasks: Record<string, string> = {};
    const taskFlags: Record<string, "" | "ai" | "copied"> = {};
    taskNames.forEach((task, i) => {
      const colIdx = normalizedHeaders.indexOf(task.toLowerCase().trim());
      const resolvedIdx = colIdx !== -1 ? colIdx : startColIndex + attendanceDays.length + i;
      tasks[task] = row[resolvedIdx] || "";
      const sourceIdx = normalizedHeaders.indexOf(`${task.toLowerCase().trim()} source`);
      const rawFlag = sourceIdx !== -1 ? String(row[sourceIdx] || "").trim().toLowerCase() : "";
      taskFlags[task.toLowerCase().trim()] = rawFlag === "ai" || rawFlag === "copied" ? rawFlag : "";
    });

    const projectIdx = startColIndex + attendanceDays.length + taskNames.length;

    // Display-only dynamic Quiz N cells for this row, keyed by lowercased header.
    const quizValues: Record<string, string> = {};
    normalizedHeaders.forEach((h, i) => {
      if (/^quiz \d+$/.test(h)) quizValues[h] = String(row[i] ?? "");
    });

    return {
      id: `student-${index}`,
      rowNumber: index + 1,
      name: row[3] || row[2] || "Unknown",
      phone: row[5] || "Unknown",
      email: emailColIdx !== -1 ? String(row[emailColIdx] || "").trim() : "",
      nationalId: nationalIdColIdx !== -1 ? String(row[nationalIdColIdx] || "").trim() : "",
      attendance,
      tasks,
      taskFlags,
      projectGrade: projectColIdx !== -1 ? row[projectColIdx] || "" : row[projectIdx] || "",
      quizGrade: quizColIdx !== -1 ? row[quizColIdx] || "" : row[projectIdx + 1] || "",
      bonusPoints: bonusColIdx !== -1 ? row[bonusColIdx] || "" : row[projectIdx + 2] || "",
      quizValues,
    };
  }).filter(s => s.name !== "Name (English)" && !s.name.includes("الاسم") && !s.name.toLowerCase().includes("name"));

  const course = students.length > 0 ? normalizeCourseName(rows[1]?.[9] || "") || "" : "";

  return { students, attendanceDays, taskNames, quizNames, startColIndex, course, gradeOrder, headersLoaded: rows.length > 0 };
}



/** P7 known bug #37: grades 5-gate from RoundSettings (pure). */
export function gradeDisqualified(
  input: { absences: number; missingTasks: number; quiz: number | null; project: number | null; total: number | null },
  roundRules: RoundSettings,
): boolean {
  return getStudentStatus(input, {
    maxAbsences: roundRules.maxAbsences,
    maxMissedTasks: roundRules.maxMissedTasks,
    quizMin: roundRules.quizMin,
    projectMin: roundRules.projectMin,
    minTotal: roundRules.minTotal,
  }) === "Disqualified";
}
export async function buildGradeRoundData(sheetId: string, roundName: string, settings: SystemSettings, roundRules: RoundSettings = DEFAULT_ROUND_SETTINGS): Promise<GradeRoundData> {
  const rows = await readCourseSheet(sheetId, ROUND_RANGE(roundName));

  let students: StudentGrade[] = [];

  if (rows.length > 1) {
    const headers = rows[0].map((h: string) => h.toLowerCase().trim());

    // Find column indexes dynamically
    const nameIdx = headers.findIndex(h => h.includes("name"));
    const phoneIdx = headers.findIndex(h => h.includes("phone"));

    const dayColumns = headers
      .map((h, i) => (h.startsWith("day ") || h.includes("attendance day")) ? i : -1)
      .filter(i => i !== -1);
    const taskColumns = headers
      .map((h, i) => (!h.includes("source") && (h.startsWith("task ") || (h.includes("task") && /\d/.test(h)))) ? i : -1)
      .filter(i => i !== -1); // Quiz N and Task N Source are not tasks

    const bonusIdx = headers.findIndex(h => h.includes("bonus"));
    const projectIdx = headers.findIndex(h => h.includes("project"));
    // Final Quiz: exact "quiz" first, then legacy exam/quiz-grade, then
    // quiz-ish EXCEPT dynamic display-only `Quiz N`. Legacy rooms use "Exam".
    const QUIZ_NUMBERED = /^quiz \d+$/;
    const examIdx = headers.findIndex(h => h === "quiz") !== -1
      ? headers.findIndex(h => h === "quiz")
      : headers.findIndex(h => h === "exam") !== -1
        ? headers.findIndex(h => h === "exam")
        : headers.findIndex(h => h.includes("quiz grade")) !== -1
          ? headers.findIndex(h => h.includes("quiz grade"))
          : headers.findIndex(h => h.includes("exam") || (h.includes("quiz") && !QUIZ_NUMBERED.test(h)));

    students = rows.slice(1)
      .filter(row => {
        const name = (row[nameIdx] || "").trim().toLowerCase();
        return name && !name.includes("name") && !name.includes("الاسم");
      })
      .map((row, index) => {
        const name = row[nameIdx] || "Unknown";
        const phone = (row[phoneIdx] || "").trim();

        let presentDays = 0;
        let absentCount = 0;
        dayColumns.forEach(idx => {
          const val = (row[idx] || "").trim().toLowerCase();
          if (val === "attended" || val === "present") presentDays++;
          // "Not Present" counts; legacy "Absent" counts; "Excused" + blank don't.
          if (isAbsence(row[idx])) absentCount++;
        });

        let taskSum = 0;
        let missedTasksCount = 0;
        taskColumns.forEach(idx => {
          const rawVal = row[idx];
          if (isTaskMissing(rawVal)) missedTasksCount++;
          const val = parseFloat(rawVal);
          if (!isNaN(val)) taskSum += val;
        });

        const bonus = bonusIdx !== -1 ? parseFloat(row[bonusIdx] || "0") || 0 : 0;
        const projectGrade = projectIdx !== -1 ? parseFloat(row[projectIdx] || "0") || 0 : 0;
        const examGrade = examIdx !== -1 ? parseFloat(row[examIdx] || "0") || 0 : 0;

        const totalScore = (bonus * settings.bonusMultiplier) + (presentDays * settings.attendancePoints) + projectGrade + examGrade + taskSum;

        // P7 known bug #37: full 5-gate (was only absences + missed tasks).
        // Blank quiz/project cells stay pending (not auto-fail); totalScore
        // is the known total for the minTotal gate.
        const examScore = examIdx !== -1 ? parseGradeScore(row[examIdx]) : null;
        const projectScore = projectIdx !== -1 ? parseGradeScore(row[projectIdx]) : null;
        const effectiveTotal = examScore !== null && projectScore !== null ? totalScore : null;
        const computedStatus = getStudentStatus(
          { absences: absentCount, missingTasks: missedTasksCount, quiz: examScore, project: projectScore, total: effectiveTotal },
          {
            maxAbsences: roundRules.maxAbsences,
            maxMissedTasks: roundRules.maxMissedTasks,
            quizMin: roundRules.quizMin,
            projectMin: roundRules.projectMin,
            minTotal: roundRules.minTotal,
          },
        );
        const isDisqualified = computedStatus === "Disqualified";

        return {
          id: `student-${index + 2}`,
          rowNumber: index + 2,
          name,
          phone,
          course: roundName,
          projectGrade,
          examGrade,
          bonus,
          presentDays,
          taskSum,
          totalScore,
          isDisqualified,
          status: computedStatus,
          absentCount,
          missedTasksCount,
          examScore,
          projectScore,
        };
      });
  }

  return { students };
}



