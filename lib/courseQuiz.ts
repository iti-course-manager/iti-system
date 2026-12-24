/**
 * Course ↔ quiz binding: pure parsing, validation, and effective-quiz
 * resolution. Import-clean; Sheets IO lives in lib/courseQuizStore.ts.
 *
 * One `QuizId` can be bound to many courses. Each binding may override the
 * category weights, pass mark, and duration, so the shared question pool keeps
 * one definition while every course keeps its own grading contract.
 */

import {
  resolveDuration,
  resolvePassMark,
  type QuizCategory,
  type QuizDefinition,
  type QuizQuestion,
} from "@/lib/quizBank";

export type CourseQuiz = {
  course: string;
  quizId: string;
  /** Empty = every active question in the course bank. */
  questionIds: string[];
  /** Null = use the quiz definition's categories. */
  categoryWeights: QuizCategory[] | null;
  passMarkOverride: number | null;
  durationOverride: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

function toNumberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
  if (s === "false" || s === "0" || s === "no" || s === "off") return false;
  return fallback;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== "string") {
    return typeof raw === "object" && raw !== null ? (raw as T) : fallback;
  }
  const text = raw.trim();
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function parseCategoryWeights(raw: unknown): QuizCategory[] | null {
  const parsed = parseJson<unknown>(raw, null);
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const out: QuizCategory[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") return null;
    const item = entry as Record<string, unknown>;
    const name = String(item.name ?? item.category ?? "").trim();
    const weight = Number(item.weight);
    const questionCount = Number(item.questionCount ?? 0);
    if (!name || !Number.isFinite(weight)) return null;
    out.push({
      name,
      weight,
      questionCount: Number.isFinite(questionCount) ? Math.trunc(questionCount) : 0,
    });
  }
  return out;
}

function parseQuestionIds(raw: unknown): string[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => {
      if (typeof entry === "string") return entry.trim();
      if (entry && typeof entry === "object") {
        return String((entry as Record<string, unknown>).questionId ?? "").trim();
      }
      return "";
    })
    .filter((id) => id.length > 0);
}

export function parseCourseQuizRow(row: string[]): CourseQuiz | null {
  const course = String(row[0] || "").trim();
  const quizId = String(row[1] || "").trim();
  if (!course || !quizId) return null;
  return {
    course,
    quizId,
    questionIds: parseQuestionIds(row[2]),
    categoryWeights: parseCategoryWeights(row[3]),
    passMarkOverride: toNumberOrNull(row[4]),
    durationOverride: toNumberOrNull(row[5]),
    active: asBoolean(row[6], true),
    createdAt: String(row[7] || "").trim(),
    updatedAt: String(row[8] || "").trim(),
  };
}

export type CourseQuizValidation =
  | { valid: true; binding: CourseQuiz }
  | { valid: false; error: string };

export function validateCourseQuiz(input: unknown): CourseQuizValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, error: "Invalid course quiz binding" };
  }
  const raw = input as Partial<Record<keyof CourseQuiz, unknown>>;
  const course = String(raw.course ?? "").trim();
  const quizId = String(raw.quizId ?? "").trim();
  if (!course) return { valid: false, error: "A course is required." };
  if (!quizId) return { valid: false, error: "A quiz is required." };

  const categoryWeights = parseCategoryWeights(raw.categoryWeights);
  if (categoryWeights) {
    const seen = new Set<string>();
    for (const c of categoryWeights) {
      if (!Number.isFinite(c.weight) || c.weight <= 0 || c.weight > 100) {
        return { valid: false, error: "Override category weights must be between 0 and 100." };
      }
      if (!Number.isFinite(c.questionCount) || c.questionCount < 0) {
        return { valid: false, error: "Category question counts cannot be negative." };
      }
      const key = c.name.toLowerCase();
      if (seen.has(key)) {
        return { valid: false, error: `Duplicate category "${c.name}".` };
      }
      seen.add(key);
    }
    const sum = categoryWeights.reduce((total, c) => total + c.weight, 0);
    if (Math.abs(sum - 100) > 0.01) {
      return { valid: false, error: "Override category weights must sum to 100." };
    }
  }

  const passMarkOverride = toNumberOrNull(raw.passMarkOverride);
  if (passMarkOverride !== null && passMarkOverride < 0) {
    return { valid: false, error: "Pass mark override cannot be negative." };
  }
  const durationOverride = toNumberOrNull(raw.durationOverride);
  if (durationOverride !== null && (durationOverride < 1 || durationOverride > 240)) {
    return { valid: false, error: "Duration override must be between 1 and 240 minutes." };
  }

  return {
    valid: true,
    binding: {
      course,
      quizId,
      questionIds: parseQuestionIds(raw.questionIds),
      categoryWeights,
      passMarkOverride,
      durationOverride,
      active: asBoolean(raw.active, true),
      createdAt: String(raw.createdAt ?? "").trim(),
      updatedAt: String(raw.updatedAt ?? "").trim(),
    },
  };
}

export type EffectiveQuiz = {
  quizId: string;
  version: number;
  course: string;
  categories: QuizCategory[];
  totalMarks: number;
  passMark: number;
  durationMinutes: number;
  /** Empty = use all active pool questions for the course. */
  questionIds: string[];
  randomize: boolean;
};

/**
 * Resolves a binding onto its quiz definition. Invalid values fall back to the
 * definition rather than producing an ungradable exam.
 */
export function resolveEffectiveQuiz(
  quiz: QuizDefinition,
  binding: CourseQuiz,
): EffectiveQuiz {
  const categories =
    binding.categoryWeights && binding.categoryWeights.length > 0
      ? binding.categoryWeights
      : quiz.categories;
  return {
    quizId: quiz.quizId,
    version: quiz.version,
    course: binding.course,
    categories,
    totalMarks: quiz.totalMarks,
    passMark: resolvePassMark(quiz, binding.passMarkOverride),
    durationMinutes: resolveDuration(quiz, binding.durationOverride),
    questionIds: [...binding.questionIds],
    randomize: quiz.randomize,
  };
}

/**
 * The pool a binding may draw from: pinned ids (in order) when present,
 * otherwise every active question for the course.
 */
export function bindingQuestionPool(
  binding: CourseQuiz,
  pool: QuizQuestion[],
): QuizQuestion[] {
  const coursePool = pool.filter(
    (q) => q.courseId === binding.course && q.active,
  );
  if (binding.questionIds.length === 0) return coursePool;
  const byId = new Map(coursePool.map((q) => [q.questionId, q]));
  return binding.questionIds
    .map((id) => byId.get(id))
    .filter((q): q is QuizQuestion => Boolean(q));
}
