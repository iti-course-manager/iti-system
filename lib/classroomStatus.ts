/**
 * Classroom status & grading engine — the single implementation of the strict
 * business rules for the Classrooms module.
 *
 * - Missing task: a Task* cell that is empty or equals "0".
 *   (Project / Quiz / Bonus NEVER count as tasks.)
 * - Absence: "Absent" counts; "Excused" does not.
 * - Disqualified (red): absences >= 2 OR missingTasks >= 3.
 * - Pass (green): absences <= 1 AND missingTasks <= 2 AND quiz > 10 (/30).
 * - Otherwise: Active/Pending (default).
 */

export type ClassroomStatus = "Disqualified" | "Pass" | "Active";

export const CLASSROOM_RULES = {
  /** Absences at or above this disqualify the student. */
  MAX_ABSENCES: 2,
  /** Missing tasks at or above this disqualify the student. */
  MAX_MISSING_TASKS: 3,
  /** Quiz must strictly exceed this (out of QUIZ_MAX) to pass. */
  QUIZ_PASS: 10,
  /** Quiz ceiling. */
  QUIZ_MAX: 30,
} as const;

export function getStudentStatus(input: {
  absences: number;
  missingTasks: number;
  /** Parsed quiz score, or null when blank/unparseable. */
  quiz: number | null;
}): ClassroomStatus {
  const { absences, missingTasks, quiz } = input;

  if (absences >= CLASSROOM_RULES.MAX_ABSENCES || missingTasks >= CLASSROOM_RULES.MAX_MISSING_TASKS) {
    return "Disqualified";
  }

  if (
    absences <= CLASSROOM_RULES.MAX_ABSENCES - 1 &&
    missingTasks <= CLASSROOM_RULES.MAX_MISSING_TASKS - 1 &&
    quiz !== null &&
    quiz > CLASSROOM_RULES.QUIZ_PASS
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

/** True when a task cell counts as "not submitted" (empty or 0). */
export function isTaskMissing(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  const text = String(raw).trim();
  return text === "" || text === "0";
}

/** True when an attendance cell counts as an absence (Excused excluded). */
export function isAbsence(raw: unknown): boolean {
  return String(raw ?? "").trim() === "Absent";
}
