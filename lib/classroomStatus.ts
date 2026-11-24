/**
 * Classroom status & grading engine — the single implementation of the
 * business rules for the Classrooms module.
 *
 * - Missing task: a Task* cell that is empty, "0", or "Unclaimed"
 *   (case-insensitive). "Submitted" or any other non-zero value counts as
 *   done. (Project / Quiz / Bonus NEVER count as tasks.)
 * - Absence: "Absent" counts; "Excused" does not.
 * - Disqualified (red): absences >= maxAbsences OR missingTasks >=
 *   maxMissedTasks OR a graded quiz below quizMin OR a graded project below
 *   projectMin (a min <= 0 disables its gate; blank cells stay pending).
 * - Pass (green): none of the above, plus a graded quiz at/above quizMin
 *   (and, when projectMin > 0, a graded project at/above projectMin).
 * - Otherwise: Active/Pending (default).
 */

export type ClassroomStatus = "Disqualified" | "Pass" | "Active";

export const CLASSROOM_RULES = {
  /** Absences at or above this disqualify the student. */
  MAX_ABSENCES: 2,
  /** Missing tasks at or above this disqualify the student. */
  MAX_MISSING_TASKS: 3,
  /** Quiz at or above this passes (out of QUIZ_MAX). */
  QUIZ_PASS: 10,
  /** Quiz ceiling. */
  QUIZ_MAX: 30,
} as const;

export type StatusRules = {
  maxAbsences: number;
  maxMissedTasks: number;
  /** <= 0 disables the quiz gate. */
  quizMin: number;
  /** <= 0 disables the project gate. */
  projectMin: number;
};

const DEFAULT_STATUS_RULES: StatusRules = {
  maxAbsences: CLASSROOM_RULES.MAX_ABSENCES,
  maxMissedTasks: CLASSROOM_RULES.MAX_MISSING_TASKS,
  quizMin: CLASSROOM_RULES.QUIZ_PASS,
  projectMin: 0,
};

export function getStudentStatus(
  input: {
    absences: number;
    missingTasks: number;
    /** Parsed quiz score, or null when blank/unparseable. */
    quiz: number | null;
    /** Parsed project score, or null when blank/unparseable. */
    project?: number | null;
  },
  rules: StatusRules = DEFAULT_STATUS_RULES,
): ClassroomStatus {
  const { absences, missingTasks, quiz, project = null } = input;

  if (absences >= rules.maxAbsences || missingTasks >= rules.maxMissedTasks) {
    return "Disqualified";
  }
  if (rules.quizMin > 0 && quiz !== null && quiz < rules.quizMin) {
    return "Disqualified";
  }
  if (rules.projectMin > 0 && project !== null && project < rules.projectMin) {
    return "Disqualified";
  }

  if (
    absences < rules.maxAbsences &&
    missingTasks < rules.maxMissedTasks &&
    quiz !== null &&
    quiz >= rules.quizMin &&
    (rules.projectMin <= 0 || (project !== null && project >= rules.projectMin))
  ) {
    return "Pass";
  }

  return "Active";
}

/** Parse a quiz cell into a score, or null when blank/unparseable. */
export function parseQuizScore(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Generic grade-cell parser (project/quiz share the blank-or-number shape). */
export const parseGradeScore = parseQuizScore;

/** True when a task cell counts as "not submitted" (empty, 0, Unclaimed). */
export function isTaskMissing(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  const text = String(raw).trim();
  if (text === "" || text === "0") return true;
  return text.toLowerCase() === "unclaimed";
}

/** True when an attendance cell counts as an absence (Excused excluded). */
export function isAbsence(raw: unknown): boolean {
  return String(raw ?? "").trim() === "Absent";
}
