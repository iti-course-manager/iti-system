/**
 * Bulletproof Day/Task structure math for classroom sheets.
 *
 * Pure functions over a lowercased-trimmed header row plus the dynamic
 * block's start column. The server recomputes every index from LIVE headers
 * at mutation time, so client/server can never disagree about where the
 * dynamic Day/Task block ends and the permanent (Bonus/Project/Quiz)
 * columns begin.
 */

export const MIN_DAYS = 1;
export const MIN_TASKS = 1;

export type ColumnKind = "day" | "task" | "quiz";

export type NumberedColumn = { index: number; num: number };

// Invariant: Day/Task headers are always exactly `Day N` / `Task N`
// (system-generated on allocate/add). Strict matchers below rely on it;
// lookalikes ("Day off", "Task total") count toward display totals but are
// invisible to numbering/deletion, which is conservative for the guards.

function kindPattern(kind: ColumnKind): RegExp {
  if (kind === "day") return /^day \d+$/;
  if (kind === "quiz") return /^quiz \d+$/;
  return /^task \d+$/;
}

/** Absolute header indices of `Day N` / `Task N` / `Quiz N` columns (strict ^Name N$). */
export function numberedColumns(headers: string[], kind: ColumnKind): NumberedColumn[] {
  const pattern = kindPattern(kind);
  const found: NumberedColumn[] = [];
  headers.forEach((h, index) => {
    const match = pattern.exec(h);
    if (match) found.push({ index, num: Number(h.split(" ")[1]) });
  });
  return found;
}

export function maxColumnNumber(cols: NumberedColumn[]): number {
  return cols.reduce((max, c) => Math.max(max, c.num), 0);
}

/** Display counts using the same Day/Task detection as the UI parser. */
function blockCount(headers: string[], kind: ColumnKind): number {  return kind === "day"
    ? headers.filter((h) => h.startsWith("day ") || h.includes("attendance day")).length
    : headers.filter((h) => !h.includes("source") && (h.includes("task ") || (h.includes("task") && /\d/.test(h)))).length;
}

export function dayCount(headers: string[]): number {
  return blockCount(headers, "day");
}

export function taskCount(headers: string[]): number {
  return blockCount(headers, "task");
}

export function nextDayName(headers: string[]): string {
  return `Day ${maxColumnNumber(numberedColumns(headers, "day")) + 1}`;
}

export function nextTaskName(headers: string[]): string {
  return `Task ${maxColumnNumber(numberedColumns(headers, "task")) + 1}`;
}

/**
 * Display-only dynamic Quiz N columns (quiz bank feeds these; classroom
 * never edits them and they are NOT Final Quiz / NOT tasks).
 */
export function quizCount(headers: string[]): number {
  return numberedColumns(headers, "quiz").length;
}

export function nextQuizName(headers: string[]): string {
  return `Quiz ${maxColumnNumber(numberedColumns(headers, "quiz")) + 1}`;
}

/** Absolute indices of dynamic Quiz N columns. */
export function quizNumberedColumns(headers: string[]): NumberedColumn[] {
  return numberedColumns(headers, "quiz");
}

function permanentAnchor(headers: string[]): number {
  // First permanent column (Bonus/Project/Quiz in any order). Anchoring on
  // the FIRST permanent — not just Project — keeps the dynamic Day/Task
  // block contiguous: strict rooms are [..., Day 1, Task 1, Bonus, Project,
  // Quiz], so a Project-only anchor would wedge the new Task between Bonus
  // and Project and desync the positional reader/writer.
  // Dynamic `Quiz N` columns are NOT permanent anchors — only the Final
  // Quiz (or legacy Quiz Grade/Exam) column is.
  const QUIZ_NUMBERED = /^quiz \d+$/;
  let anchor = -1;
  for (const key of ["bonus", "project", "quiz"]) {
    const i = headers.findIndex(
      (h) => h.includes(key) && !(key === "quiz" && QUIZ_NUMBERED.test(h)),
    );
    if (i !== -1) anchor = anchor === -1 ? i : Math.min(anchor, i);
  }
  return anchor;
}

/**
 * Insert position for a new Task: at the first permanent column (pushing
 * Bonus/Project/Quiz right, block stays contiguous), falling back to
 * end-of-tasks when the room has no permanent columns. The min() also heals
 * rooms previously split by a mid-block insert.
 */
export function taskInsertIndex(
  headers: string[],
  startColIndex: number,
  days: number,
  tasks: number,
): number {
  const anchor = permanentAnchor(headers);
  const endOfTasks = startColIndex + days + tasks;
  return anchor !== -1 ? Math.min(anchor, endOfTasks) : endOfTasks;
}

/** Insert position for a new Day: right after the last Day. */
export function dayInsertIndex(
  _headers: string[],
  startColIndex: number,
  days: number,
): number {
  return startColIndex + days;
}

/** Exact column to delete: the highest-numbered Day/Task, or -1. */
export function highestNumberedIndex(headers: string[], kind: ColumnKind): number {
  const cols = numberedColumns(headers, kind);
  if (cols.length === 0) return -1;
  return cols.reduce((a, b) => (b.num > a.num ? b : a)).index;
}
