/**
 * Classroom status & grading engine — the single implementation of the
 * business rules for the Classrooms module.
 *
 * - Missing task: a Task* cell that is empty, "0", or "Unclaimed"
 *   (case-insensitive). "Submitted" or any other non-zero value counts as
 *   done. (Project / Quiz / Bonus NEVER count as tasks.)
 * - Absence: "Not Present" counts; legacy "Absent" counts; "Excused" does
 *   not; blank = not recorded, NOT an absence (see lib/attendance.ts).
 * - Disqualified (red): absences >= maxAbsences OR missingTasks >=
 *   maxMissedTasks OR a graded quiz below quizMin OR a graded project below
 *   projectMin OR a known total below minTotal (a min <= 0 disables its
 *   gate; blank cells stay pending).
 * - Pass (green): none of the above, plus a graded quiz at/above quizMin
 *   (and, when projectMin > 0, a graded project at/above projectMin; when
 *   minTotal > 0, a known total at/above minTotal).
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
  /** Weighted total below this disqualifies; 0/undefined disables. */
  minTotal?: number;
};

const DEFAULT_STATUS_RULES: StatusRules = {
  maxAbsences: CLASSROOM_RULES.MAX_ABSENCES,
  maxMissedTasks: CLASSROOM_RULES.MAX_MISSING_TASKS,
  quizMin: CLASSROOM_RULES.QUIZ_PASS,
  projectMin: 0,
  minTotal: 0,
};

/**
 * Five-gate status. Gates (any => Disqualified):
 *   1. absences >= maxAbsences
 *   2. missingTasks >= maxMissedTasks
 *   3. graded quiz below quizMin (quizMin <= 0 disables; blank pending)
 *   4. graded project below projectMin (projectMin <= 0 disables; blank pending)
 *   5. known total below minTotal (minTotal <= 0 disables; unknown pending)
 * Pass: none of the above AND quiz >= quizMin AND (project gate off or met)
 * AND (total gate off or known total >= minTotal). Blank cells stay pending.
 */
export function getStudentStatus(
  input: {
    absences: number;
    missingTasks: number;
    /** Parsed quiz score, or null when blank/unparseable. */
    quiz: number | null;
    /** Parsed project score, or null when blank/unparseable. */
    project?: number | null;
    /** Total score, or null when not yet computable. */
    total?: number | null;
  },
  rules: StatusRules = DEFAULT_STATUS_RULES,
): ClassroomStatus {
  const { absences, missingTasks, quiz, project = null, total = null } = input;
  const minTotal = rules.minTotal ?? 0;

  if (absences >= rules.maxAbsences || missingTasks >= rules.maxMissedTasks) {
    return "Disqualified";
  }
  if (rules.quizMin > 0 && quiz !== null && quiz < rules.quizMin) {
    return "Disqualified";
  }
  if (rules.projectMin > 0 && project !== null && project < rules.projectMin) {
    return "Disqualified";
  }
  if (minTotal > 0 && total !== null && total < minTotal) {
    return "Disqualified";
  }

  const hasAnyGradeGate = rules.quizMin > 0 || rules.projectMin > 0 || minTotal > 0;
  if (
    hasAnyGradeGate &&
    absences < rules.maxAbsences &&
    missingTasks < rules.maxMissedTasks &&
    (rules.quizMin <= 0 || (quiz !== null && quiz >= rules.quizMin)) &&
    (rules.projectMin <= 0 || (project !== null && project >= rules.projectMin)) &&
    (minTotal <= 0 || (total !== null && total >= minTotal))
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

/**
 * Returns the computable total for the `minTotal` gate based on which component
 * gates are active. Only requires quiz/project to be graded when their own
 * minimum threshold is enabled (> 0).
 */
export function computeEffectiveTotal(
  input: { quiz: number | null; project: number | null; total: number },
  rules: Pick<StatusRules, "quizMin" | "projectMin" | "minTotal">,
): number | null {
  if (input.quiz === null && input.project === null) return null;
  if (rules.quizMin > 0 && input.quiz === null) return null;
  if (rules.projectMin > 0 && input.project === null) return null;
  if ((rules.minTotal ?? 0) <= 0 && (input.quiz === null || input.project === null)) {
    return null;
  }
  return input.total;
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

/**
 * True when an attendance cell counts as an absence.
 *
 * Vocabulary (see lib/attendance.ts): "Not Present" counts; legacy "Absent"
 * counts; "Present" / "Excused" do not; blank = not recorded, NOT an absence.
 * Case-insensitive, trimmed.
 */
export function isAbsence(raw: unknown): boolean {
  const text = String(raw ?? "").trim().toLowerCase();
  return text === "not present" || text === "absent";
}
