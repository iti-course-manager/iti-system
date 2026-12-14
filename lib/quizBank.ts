/**
 * Quiz bank: pure types, row parsing, validation, marks math, and seeded
 * question selection. Import-clean on purpose — client components may import
 * from here; all Sheets IO lives in lib/quizBankStore.ts.
 *
 * Correct answers (`correctOptionIndex`, `blanks[].expectedAnswer`,
 * `expectedAnswer`) never leave the server: `toClientQuestion` strips them.
 */

export const QUIZ_DEFINITIONS_TAB = "QuizDefinitions";
export const QUIZ_SECTIONS_TAB = "QuizSections";
export const QUIZ_QUESTIONS_TAB = "QuizQuestions";
export const QUIZ_VARIANTS_TAB = "QuizVariants";
export const COURSE_QUIZZES_TAB = "CourseQuizzes";
export const EXAM_ATTEMPTS_TAB = "ExamAttempts";

export const QUIZ_DEFINITION_HEADERS = [
  "QuizId",
  "Title",
  "Description",
  "DurationMinutes",
  "TotalMarks",
  "PassMark",
  "Randomize",
  "CategoryConfigJSON",
  "Version",
  "Status",
  "CreatedBy",
  "CreatedAt",
  "UpdatedAt",
];

export const QUIZ_SECTION_HEADERS = [
  "SectionId",
  "QuizId",
  "SectionLabel",
  "Type",
  "Weight",
  "QuestionCount",
  "Order",
];

export const QUIZ_QUESTION_HEADERS = [
  "QuestionId",
  "CourseId",
  "SectionId",
  "Type",
  "Category",
  "Text",
  "OptionsJSON",
  "BlanksJSON",
  "CorrectOptionIndex",
  "ExpectedAnswerJSON",
  "Points",
  "Active",
  "CreatedAt",
  "UpdatedAt",
];

export const QUIZ_VARIANT_HEADERS = [
  "VariantId",
  "QuizId",
  "VariantLabel",
  "QuestionSelectionJSON",
  "isActive",
  "CreatedAt",
  "UpdatedAt",
];

export const COURSE_QUIZ_HEADERS = [
  "Course",
  "QuizId",
  "QuestionSelectionJSON",
  "CategoryWeightsJSON",
  "PassMarkOverride",
  "DurationOverride",
  "Active",
  "CreatedAt",
  "UpdatedAt",
];

export const EXAM_ATTEMPT_HEADERS = [
  "AttemptId",
  "QuizId",
  "Version",
  "Course",
  "ApplicantName",
  "Phone",
  "NationalId",
  "Mode",
  "Status",
  "StartedAt",
  "DeadlineAt",
  "SubmittedAt",
  "Score",
  "MaxScore",
  "PassMark",
  "Passed",
  "GradedBy",
  "GradedAt",
  "Notes",
  "AnswersJSON",
  "ScreenChanges",
];

export type QuestionType =
  | "mcq_single"
  | "code_completion"
  | "output_trace"
  | "essay"
  | "practical";

export type SectionType =
  | "mcq"
  | "code_completion"
  | "output_trace"
  | "essay"
  | "practical";

export type QuizStatus = "draft" | "active" | "archived";

export const QUESTION_TYPES: QuestionType[] = [
  "mcq_single",
  "code_completion",
  "output_trace",
  "essay",
  "practical",
];

export const SECTION_TYPES: SectionType[] = [
  "mcq",
  "code_completion",
  "output_trace",
  "essay",
  "practical",
];

export const QUIZ_STATUSES: QuizStatus[] = ["draft", "active", "archived"];

export type QuizCategory = {
  name: string;
  questionCount: number;
  weight: number;
};

export type QuizDefinition = {
  quizId: string;
  title: string;
  description: string;
  durationMinutes: number;
  totalMarks: number;
  passMark: number;
  randomize: boolean;
  categories: QuizCategory[];
  version: number;
  status: QuizStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type QuizSection = {
  sectionId: string;
  quizId: string;
  sectionLabel: string;
  type: SectionType;
  weight: number;
  questionCount: number;
  order: number;
};

export type QuizBlank = {
  blankIndex: number;
  expectedAnswer: string;
};

export type QuizQuestion = {
  questionId: string;
  courseId: string;
  sectionId: string;
  type: QuestionType;
  category: string;
  text: string;
  options: string[];
  blanks: QuizBlank[];
  /** 0-based correct option for MCQ; -1 for every other type. */
  correctOptionIndex: number;
  /** Exact expected output / model answer. Server-only. */
  expectedAnswer: string;
  points: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type QuizVariant = {
  variantId: string;
  quizId: string;
  variantLabel: string;
  questionIds: string[];
  pointsOverrides: Record<string, number>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

/** A question as sent to the browser: no correct-answer fields. */
export type ClientQuizQuestion = {
  questionId: string;
  sectionId: string;
  type: QuestionType;
  category: string;
  text: string;
  options: string[];
  blankIndexes: number[];
  points: number;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
  if (s === "false" || s === "0" || s === "no" || s === "off") return false;
  return fallback;
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  const n = Number(String(value ?? "").trim());
  return Number.isFinite(n) ? n : 0;
}

function toInt(value: unknown): number {
  return Math.trunc(toNumber(value));
}

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== "string") {
    return Array.isArray(raw) || (typeof raw === "object" && raw !== null)
      ? (raw as T)
      : fallback;
  }
  const text = raw.trim();
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function asStringArray(raw: unknown): string[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((item) => String(item ?? "")).filter((item) => item.length > 0);
}

function asCategories(raw: unknown): QuizCategory[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const item = entry as Record<string, unknown>;
      return {
        name: String(item.name ?? item.category ?? "").trim(),
        questionCount: toInt(item.questionCount),
        weight: toNumber(item.weight),
      } satisfies QuizCategory;
    })
    .filter((item): item is QuizCategory => item !== null && item.name.length > 0);
}

function asBlanks(raw: unknown): QuizBlank[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const item = entry as Record<string, unknown>;
      return {
        blankIndex: toInt(item.blankIndex),
        expectedAnswer: String(
          item.expectedAnswer ?? item.expected ?? "",
        ).trim(),
      } satisfies QuizBlank;
    })
    .filter((item): item is QuizBlank => item !== null && item.blankIndex >= 0);
}

function selectionIds(raw: unknown): string[] {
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

export function parseQuizDefinitionRow(row: string[]): QuizDefinition | null {
  const quizId = String(row[0] || "").trim();
  if (!quizId) return null;
  const status = String(row[9] || "draft").trim().toLowerCase();
  return {
    quizId,
    title: String(row[1] || "").trim(),
    description: String(row[2] || "").trim(),
    durationMinutes: toInt(row[3]) || 60,
    totalMarks: toNumber(row[4]),
    passMark: toNumber(row[5]),
    randomize: asBoolean(row[6], false),
    categories: asCategories(row[7]),
    version: Math.max(1, toInt(row[8]) || 1),
    status: (QUIZ_STATUSES as string[]).includes(status)
      ? (status as QuizStatus)
      : "draft",
    createdBy: String(row[10] || "").trim(),
    createdAt: String(row[11] || "").trim(),
    updatedAt: String(row[12] || "").trim(),
  };
}

export function parseQuizSectionRow(row: string[]): QuizSection | null {
  const sectionId = String(row[0] || "").trim();
  if (!sectionId) return null;
  const type = String(row[3] || "").trim().toLowerCase();
  return {
    sectionId,
    quizId: String(row[1] || "").trim(),
    sectionLabel: String(row[2] || "").trim(),
    type: (SECTION_TYPES as string[]).includes(type) ? (type as SectionType) : "mcq",
    weight: toNumber(row[4]),
    questionCount: toInt(row[5]),
    order: toInt(row[6]),
  };
}

export function parseQuizQuestionRow(row: string[]): QuizQuestion | null {
  const questionId = String(row[0] || "").trim();
  if (!questionId) return null;
  const type = String(row[3] || "").trim().toLowerCase();
  const rawCorrect = row[8];
  const correctOptionIndex =
    rawCorrect === undefined || String(rawCorrect).trim() === ""
      ? -1
      : toInt(rawCorrect);
  return {
    questionId,
    courseId: String(row[1] || "").trim(),
    sectionId: String(row[2] || "").trim(),
    type: (QUESTION_TYPES as string[]).includes(type)
      ? (type as QuestionType)
      : "mcq_single",
    category: String(row[4] || "").trim(),
    text: String(row[5] || "").trim(),
    options: asStringArray(row[6]),
    blanks: asBlanks(row[7]),
    correctOptionIndex,
    expectedAnswer: String(row[9] ?? "").trim(),
    points: toNumber(row[10]),
    active: asBoolean(row[11], true),
    createdAt: String(row[12] || "").trim(),
    updatedAt: String(row[13] || "").trim(),
  };
}

export function parseQuizVariantRow(row: string[]): QuizVariant | null {
  const variantId = String(row[0] || "").trim();
  if (!variantId) return null;
  const entries = parseJson<unknown>(row[3], []);
  const pointsOverrides: Record<string, number> = {};
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const id = String(item.questionId ?? "").trim();
      const points = toNumber(item.pointsOverride);
      if (id && points > 0) pointsOverrides[id] = points;
    }
  }
  return {
    variantId,
    quizId: String(row[1] || "").trim(),
    variantLabel: String(row[2] || "").trim(),
    questionIds: selectionIds(row[3]),
    pointsOverrides,
    isActive: asBoolean(row[4], true),
    createdAt: String(row[5] || "").trim(),
    updatedAt: String(row[6] || "").trim(),
  };
}

export type QuizValidation =
  | { valid: true; quiz: QuizDefinition }
  | { valid: false; error: string };

export function validateQuizDefinition(input: unknown): QuizValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, error: "Invalid quiz" };
  }
  const raw = input as Partial<Record<keyof QuizDefinition, unknown>>;
  const quizId = String(raw.quizId ?? "").trim();
  const title = String(raw.title ?? "").trim();
  if (!title) return { valid: false, error: "A quiz title is required." };

  const totalMarks = toNumber(raw.totalMarks);
  if (totalMarks <= 0) return { valid: false, error: "Total marks must be greater than 0." };

  const passMark = toNumber(raw.passMark);
  if (passMark < 0 || passMark > totalMarks) {
    return { valid: false, error: "Pass mark must be between 0 and total marks." };
  }

  const durationMinutes = toInt(raw.durationMinutes);
  if (durationMinutes < 1 || durationMinutes > 240) {
    return { valid: false, error: "Duration must be between 1 and 240 minutes." };
  }

  const categories = asCategories(raw.categories);
  if (categories.length === 0) {
    return { valid: false, error: "At least one category is required." };
  }
  const seen = new Set<string>();
  let weightSum = 0;
  for (const category of categories) {
    const key = category.name.toLowerCase();
    if (seen.has(key)) {
      return { valid: false, error: `Duplicate category: ${category.name}.` };
    }
    seen.add(key);
    if (category.questionCount < 1) {
      return {
        valid: false,
        error: `Category ${category.name} must draw at least one question.`,
      };
    }
    if (category.weight <= 0) {
      return { valid: false, error: `Category ${category.name} needs a positive weight.` };
    }
    weightSum += category.weight;
  }
  if (Math.abs(weightSum - 100) > 0.01) {
    return { valid: false, error: "Category weights must sum to 100." };
  }

  const statusRaw = String(raw.status ?? "draft").trim().toLowerCase();
  const status = (QUIZ_STATUSES as string[]).includes(statusRaw)
    ? (statusRaw as QuizStatus)
    : "draft";

  return {
    valid: true,
    quiz: {
      quizId,
      title,
      description: String(raw.description ?? "").trim(),
      durationMinutes,
      totalMarks,
      passMark,
      randomize: asBoolean(raw.randomize, false),
      categories,
      version: Math.max(1, toInt(raw.version) || 1),
      status,
      createdBy: String(raw.createdBy ?? "").trim(),
      createdAt: String(raw.createdAt ?? "").trim(),
      updatedAt: String(raw.updatedAt ?? "").trim(),
    },
  };
}

export type QuestionValidation =
  | { valid: true; question: QuizQuestion }
  | { valid: false; error: string };

export function validateQuizQuestion(input: unknown): QuestionValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, error: "Invalid question" };
  }
  const raw = input as Partial<Record<keyof QuizQuestion, unknown>>;
  const courseId = String(raw.courseId ?? "").trim();
  if (!courseId) return { valid: false, error: "A course is required." };

  const text = String(raw.text ?? "").trim();
  if (!text) return { valid: false, error: "Question text is required." };

  const typeRaw = String(raw.type ?? "").trim().toLowerCase();
  if (!(QUESTION_TYPES as string[]).includes(typeRaw)) {
    return { valid: false, error: "Unknown question type." };
  }
  const type = typeRaw as QuestionType;

  const points = toNumber(raw.points);
  if (points <= 0) return { valid: false, error: "Question points must be greater than 0." };

  const options = asStringArray(raw.options);
  const blanks = asBlanks(raw.blanks);
  const correctOptionIndex = toInt(raw.correctOptionIndex);
  const expectedAnswer = String(raw.expectedAnswer ?? "").trim();

  if (type === "mcq_single") {
    if (options.length < 2) {
      return { valid: false, error: "MCQ questions need at least two options." };
    }
    if (correctOptionIndex < 0 || correctOptionIndex >= options.length) {
      return { valid: false, error: "Choose a valid correct option." };
    }
  }
  if (type === "code_completion") {
    if (blanks.length === 0) {
      return { valid: false, error: "Code-completion questions need at least one blank." };
    }
    if (blanks.some((blank) => !blank.expectedAnswer)) {
      return { valid: false, error: "Every blank needs an expected answer." };
    }
  }
  if (
    (type === "output_trace" || type === "essay" || type === "practical") &&
    !expectedAnswer
  ) {
    return { valid: false, error: "This question type needs an expected answer." };
  }

  return {
    valid: true,
    question: {
      questionId: String(raw.questionId ?? "").trim(),
      courseId,
      sectionId: String(raw.sectionId ?? "").trim(),
      type,
      category: String(raw.category ?? "").trim(),
      text,
      options: type === "mcq_single" ? options : [],
      blanks: type === "code_completion" ? blanks : [],
      correctOptionIndex: type === "mcq_single" ? correctOptionIndex : -1,
      expectedAnswer,
      points,
      active: asBoolean(raw.active, true),
      createdAt: String(raw.createdAt ?? "").trim(),
      updatedAt: String(raw.updatedAt ?? "").trim(),
    },
  };
}

/** Strips every correct-answer field before a question is sent to a client. */
export function toClientQuestion(question: QuizQuestion): ClientQuizQuestion {
  return {
    questionId: question.questionId,
    sectionId: question.sectionId,
    type: question.type,
    category: question.category,
    text: question.text,
    options: question.type === "mcq_single" ? [...question.options] : [],
    blankIndexes:
      question.type === "code_completion"
        ? question.blanks.map((blank) => blank.blankIndex)
        : [],
    points: question.points,
  };
}

/** Category marks scaled from `weight / 100 * totalMarks`. */
export function computeCategoryMarks(
  categories: QuizCategory[],
  totalMarks: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const category of categories) {
    out[category.name] = round2((category.weight / 100) * totalMarks);
  }
  return out;
}

/**
 * Splits each category's marks across its questions by relative points.
 * Returns per-question marks plus the realised sum (rounding may differ from
 * `totalMarks` by a cent or two, which the UI shows explicitly).
 */
export function computeQuestionMarks(
  questions: QuizQuestion[],
  categories: QuizCategory[],
  totalMarks: number,
): { marksByQuestion: Record<string, number>; total: number } {
  const categoryMarks = computeCategoryMarks(categories, totalMarks);
  const marksByQuestion: Record<string, number> = {};
  let total = 0;

  for (const category of categories) {
    const pool = questions.filter((q) => q.category === category.name);
    if (pool.length === 0) continue;
    const pointsSum = pool.reduce((sum, q) => sum + q.points, 0);
    if (pointsSum <= 0) continue;
    const marks = categoryMarks[category.name] ?? 0;
    for (const question of pool) {
      const mark = round2((marks * question.points) / pointsSum);
      marksByQuestion[question.questionId] = mark;
      total += mark;
    }
  }

  return { marksByQuestion, total: round2(total) };
}

/** Deterministic 32-bit string hash (xmur3) → mulberry32 PRNG. */
export function createSeededRng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = (h ^= h >>> 16) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type QuestionShortage = {
  category: string;
  requested: number;
  available: number;
};

export type QuestionSelection = {
  selected: QuizQuestion[];
  shortages: QuestionShortage[];
};

/**
 * Draws `category.questionCount` active questions per category with a seeded
 * shuffle. Categories are emitted in definition order. A shortage is reported
 * rather than silently returning fewer questions.
 */
export function selectQuestions(
  pool: QuizQuestion[],
  categories: QuizCategory[],
  seed: string,
): QuestionSelection {
  const rng = createSeededRng(seed);
  const selected: QuizQuestion[] = [];
  const shortages: QuestionShortage[] = [];

  for (const category of categories) {
    const available = pool.filter(
      (q) => q.active && q.category === category.name,
    );
    if (available.length < category.questionCount) {
      shortages.push({
        category: category.name,
        requested: category.questionCount,
        available: available.length,
      });
    }
    selected.push(...shuffle(available, rng).slice(0, category.questionCount));
  }

  return { selected, shortages };
}

/** Resolves a variant's pinned question ids against the course question pool. */
export function selectVariantQuestions(
  pool: QuizQuestion[],
  variant: QuizVariant,
): QuizQuestion[] {
  const byId = new Map(pool.map((q) => [q.questionId, q]));
  return variant.questionIds
    .map((id) => byId.get(id))
    .filter((q): q is QuizQuestion => Boolean(q && q.active));
}

export function resolvePassMark(quiz: QuizDefinition, override?: number | null): number {
  if (override === undefined || override === null) return quiz.passMark;
  const n = Number(override);
  if (!Number.isFinite(n) || n < 0 || n > quiz.totalMarks) return quiz.passMark;
  return n;
}

export function resolveDuration(
  quiz: QuizDefinition,
  override?: number | null,
): number {
  if (override === undefined || override === null) return quiz.durationMinutes;
  const n = Math.trunc(Number(override));
  if (!Number.isFinite(n) || n < 1 || n > 240) return quiz.durationMinutes;
  return n;
}
