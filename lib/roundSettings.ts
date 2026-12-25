/**
 * Round-specific classroom settings: pure types, defaults, and validation.
 * Import-clean on purpose — client components import from here. All Sheets
 * IO lives in lib/roundSettingsStore.ts (server-only: googleapis/node).
 */
export const ROUND_SETTINGS_TAB = "RoundSettings";

export type TaskMode = "binary" | "numeric";

export type RoundSettings = {
  taskMode: TaskMode;
  /** Per-task ceiling in numeric mode. */
  taskMax: number;
  /** Absences at or above this disqualify. */
  maxAbsences: number;
  /** Missing tasks at or above this disqualify. */
  maxMissedTasks: number;
  /** Quiz input ceiling. */
  quizMax: number;
  /** Quiz below this disqualifies (when graded); <= 0 disables. */
  quizMin: number;
  /** Project input ceiling. */
  projectMax: number;
  /** Project below this disqualifies (when graded); <= 0 disables. */
  projectMin: number;
  /** Weighted total below this disqualifies; 0 disables the gate. */
  minTotal: number;
  /** Optional schedule label/time shown on live board cards. */
  scheduleTime: string;
  /** Optional hall/room shown on live board cards. */
  hall: string;
};

/** Preserves the legacy hardcoded classroom behavior exactly. */
export const DEFAULT_ROUND_SETTINGS: RoundSettings = {
  taskMode: "numeric",
  taskMax: 10,
  maxAbsences: 2,
  maxMissedTasks: 3,
  quizMax: 30,
  quizMin: 10,
  projectMax: 100,
  projectMin: 0,
  minTotal: 0,
  scheduleTime: "",
  hall: "",
};

export type RoundSettingsValidation =
  | { valid: true; settings: RoundSettings }
  | { valid: false; error: string };

function asInt(value: unknown, fallback: number): number | null {
  if (value === undefined || value === null || value === "") return fallback;
  const n = typeof value === "string" ? Number(value.trim()) : value;
  return typeof n === "number" && Number.isInteger(n) ? n : null;
}

/** Merges a partial/unknown input onto the defaults, rejecting bad values. */
export function validateRoundSettings(input: unknown): RoundSettingsValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, error: "Invalid round settings" };
  }
  const raw = input as Partial<Record<keyof RoundSettings, unknown>>;
  const taskMode = raw.taskMode ?? DEFAULT_ROUND_SETTINGS.taskMode;
  if (taskMode !== "binary" && taskMode !== "numeric") {
    return { valid: false, error: "Task mode must be binary or numeric" };
  }
  const nums = {
    taskMax: asInt(raw.taskMax, DEFAULT_ROUND_SETTINGS.taskMax),
    maxAbsences: asInt(raw.maxAbsences, DEFAULT_ROUND_SETTINGS.maxAbsences),
    maxMissedTasks: asInt(raw.maxMissedTasks, DEFAULT_ROUND_SETTINGS.maxMissedTasks),
    quizMax: asInt(raw.quizMax, DEFAULT_ROUND_SETTINGS.quizMax),
    quizMin: asInt(raw.quizMin, DEFAULT_ROUND_SETTINGS.quizMin),
    projectMax: asInt(raw.projectMax, DEFAULT_ROUND_SETTINGS.projectMax),
    projectMin: asInt(raw.projectMin, DEFAULT_ROUND_SETTINGS.projectMin),
    minTotal: asInt(raw.minTotal, DEFAULT_ROUND_SETTINGS.minTotal),
  };
  if (Object.values(nums).some((v) => v === null)) {
    return { valid: false, error: "Numeric settings must be whole numbers" };
  }
  const scheduleTime = String(raw.scheduleTime ?? DEFAULT_ROUND_SETTINGS.scheduleTime).trim().slice(0, 120);
  const hall = String(raw.hall ?? DEFAULT_ROUND_SETTINGS.hall).trim().slice(0, 120);
  const settings: RoundSettings = { taskMode, ...(nums as Record<keyof typeof nums, number>), scheduleTime, hall };
  if (settings.taskMax < 1) return { valid: false, error: "Task maximum must be at least 1" };
  if (settings.maxAbsences < 1) return { valid: false, error: "Max absences must be at least 1" };
  if (settings.maxMissedTasks < 1) return { valid: false, error: "Max missed tasks must be at least 1" };
  if (settings.quizMax < 1) return { valid: false, error: "Quiz maximum must be at least 1" };
  if (settings.projectMax < 1) return { valid: false, error: "Project maximum must be at least 1" };
  if (settings.quizMin < 0 || settings.quizMin > settings.quizMax) {
    return { valid: false, error: "Quiz minimum must sit between 0 and the quiz maximum" };
  }
  if (settings.projectMin < 0 || settings.projectMin > settings.projectMax) {
    return { valid: false, error: "Project minimum must sit between 0 and the project maximum" };
  }
  if (settings.minTotal < 0) {
    return { valid: false, error: "minTotal must be 0 or greater" };
  }
  return { valid: true, settings };
}
