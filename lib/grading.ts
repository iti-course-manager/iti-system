import { DEFAULT_SETTINGS } from "@/lib/constants";

/**
 * Per-round grading weights collected by the Finalize weight modal.
 * This is the single math engine: the finalize writer and the finalized
 * display both funnel through computeWeightedTotal, so the screen always
 * matches the sheet's Total column.
 */

export type GradeWeights = {
  /** Points awarded per present day. */
  attendanceWeight: number;
  tasksMultiplier: number;
  projectMultiplier: number;
  quizMultiplier: number;
  bonusMultiplier: number;
};

export type GradeComponents = {
  presentDays: number;
  taskSum: number;
  projectGrade: number;
  examGrade: number;
  bonus: number;
};

export const DEFAULT_WEIGHTS: GradeWeights = {
  attendanceWeight: DEFAULT_SETTINGS.attendancePoints,
  tasksMultiplier: 1,
  projectMultiplier: 1,
  quizMultiplier: 1,
  bonusMultiplier: DEFAULT_SETTINGS.bonusMultiplier,
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function computeWeightedTotal(c: GradeComponents, w: GradeWeights): number {
  const total =
    num(c.presentDays) * num(w.attendanceWeight) +
    num(c.taskSum) * num(w.tasksMultiplier) +
    num(c.projectGrade) * num(w.projectMultiplier) +
    num(c.examGrade) * num(w.quizMultiplier) +
    num(c.bonus) * num(w.bonusMultiplier);
  // Round to 2dp so sheets never show float dust (e.g. 87.50000001).
  return Math.round(total * 100) / 100;
}

export function validateWeights(input: unknown): {
  valid: boolean;
  error?: string;
  weights?: GradeWeights;
} {
  const w = input as Partial<Record<keyof GradeWeights, unknown>>;
  if (!w || typeof w !== "object") {
    return { valid: false, error: "Invalid weights payload" };
  }
  // Note: no num() coercion here — NaN/missing values must fail validation,
  // not silently become 0 (computeWeightedTotal is where leniency belongs).
  const pick = (key: keyof GradeWeights): number => {
    const v = w[key];
    return typeof v === "number" ? v : Number(v);
  };
  const weights: GradeWeights = {
    attendanceWeight: pick("attendanceWeight"),
    tasksMultiplier: pick("tasksMultiplier"),
    projectMultiplier: pick("projectMultiplier"),
    quizMultiplier: pick("quizMultiplier"),
    bonusMultiplier: pick("bonusMultiplier"),
  };
  const fields: [keyof GradeWeights, string][] = [
    ["attendanceWeight", "Attendance weight"],
    ["tasksMultiplier", "Tasks multiplier"],
    ["projectMultiplier", "Project multiplier"],
    ["quizMultiplier", "Quiz multiplier"],
    ["bonusMultiplier", "Bonus multiplier"],
  ];
  for (const [key, label] of fields) {
    const v = weights[key];
    if (!Number.isFinite(v)) {
      return { valid: false, error: `${label} must be a number` };
    }
  }
  if (weights.attendanceWeight < 0 || weights.attendanceWeight > 100) {
    return { valid: false, error: "Attendance weight must be between 0 and 100" };
  }
  for (const [key, label] of fields.slice(1)) {
    const v = weights[key];
    if (v < 0 || v > 10) {
      return { valid: false, error: `${label} must be between 0 and 10` };
    }
  }
  return { valid: true, weights };
}
