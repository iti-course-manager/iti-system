/**
 * Exam grading against pinned questions. Pure and deterministic: the server
 * re-reads the pinned question rows, feeds the submitted answers here, and
 * writes the resulting score. Correct answers never reach the client.
 *
 * Grading policy:
 * - `mcq_single`: exact option index.
 * - `code_completion`: every blank must match (whitespace/case-insensitive).
 * - `output_trace`: normalized text match against the expected output.
 * - `essay` / `practical`: needs staff review; the exam is not auto-decidable.
 */

import type { QuestionType, QuizQuestion } from "@/lib/quizBank";

export type SubmittedAnswer = {
  questionId: string;
  /** 0-based selected option for MCQ. */
  chosenIndex?: number | null;
  /** Code-completion blank answers in ascending blankIndex order. */
  values?: (string | null)[] | null;
  /** Free text for trace/essay/practical answers. */
  text?: string | null;
};

export type GradedQuestion = {
  questionId: string;
  type: QuestionType;
  max: number;
  awarded: number;
  status: "correct" | "incorrect" | "unanswered" | "needs_review";
};

export type ExamGradingResult = {
  score: number;
  maxScore: number;
  passMark: number;
  /** True when every question can be graded automatically. */
  decidable: boolean;
  needsReview: boolean;
  passed: boolean;
  graded: GradedQuestion[];
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function normalizeAnswerText(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function isBlankAnswer(answer: SubmittedAnswer): boolean {
  if (answer.chosenIndex !== undefined && answer.chosenIndex !== null) return false;
  if (Array.isArray(answer.values)) {
    return answer.values.every((value) => normalizeAnswerText(value) === "");
  }
  return normalizeAnswerText(answer.text) === "";
}

function gradeQuestion(
  question: QuizQuestion,
  answer: SubmittedAnswer | undefined,
  max: number,
): GradedQuestion {
  if (question.type === "essay" || question.type === "practical") {
    return {
      questionId: question.questionId,
      type: question.type,
      max,
      awarded: 0,
      status: "needs_review",
    };
  }

  if (!answer || isBlankAnswer(answer)) {
    return {
      questionId: question.questionId,
      type: question.type,
      max,
      awarded: 0,
      status: "unanswered",
    };
  }

  if (question.type === "mcq_single") {
    const chosen = numberOrNull(answer.chosenIndex);
    const correct = chosen !== null && chosen === question.correctOptionIndex;
    return {
      questionId: question.questionId,
      type: question.type,
      max,
      awarded: correct ? max : 0,
      status: correct ? "correct" : "incorrect",
    };
  }

  if (question.type === "code_completion") {
    const expected = [...question.blanks].sort(
      (a, b) => a.blankIndex - b.blankIndex,
    );
    const provided = Array.isArray(answer.values) ? answer.values : [];
    const correct =
      provided.length === expected.length &&
      expected.every(
        (blank, index) =>
          normalizeAnswerText(provided[index]) ===
          normalizeAnswerText(blank.expectedAnswer),
      );
    return {
      questionId: question.questionId,
      type: question.type,
      max,
      awarded: correct ? max : 0,
      status: correct ? "correct" : "incorrect",
    };
  }

  // output_trace
  const correct =
    normalizeAnswerText(answer.text) === normalizeAnswerText(question.expectedAnswer);
  return {
    questionId: question.questionId,
    type: question.type,
    max,
    awarded: correct ? max : 0,
    status: correct ? "correct" : "incorrect",
  };
}

export function gradeExam(input: {
  questions: QuizQuestion[];
  answers: SubmittedAnswer[];
  marksByQuestion: Record<string, number>;
  passMark: number;
}): ExamGradingResult {
  const answerById = new Map<string, SubmittedAnswer>();
  for (const answer of input.answers) {
    if (!answer || typeof answer.questionId !== "string") continue;
    answerById.set(answer.questionId, answer);
  }

  const graded: GradedQuestion[] = [];
  let score = 0;
  let maxScore = 0;
  let needsReview = false;

  for (const question of input.questions) {
    const max = round2(
      input.marksByQuestion[question.questionId] ?? question.points,
    );
    const result = gradeQuestion(question, answerById.get(question.questionId), max);
    if (result.status === "needs_review") needsReview = true;
    score += result.awarded;
    maxScore += result.max;
    graded.push(result);
  }

  score = round2(score);
  maxScore = round2(maxScore);
  const decidable = !needsReview;
  return {
    score,
    maxScore,
    passMark: input.passMark,
    decidable,
    needsReview,
    passed: decidable && score >= input.passMark,
    graded,
  };
}

/** Serializes graded answers for the single `AnswersJSON` write on submit. */
export function serializeGradedAnswers(graded: GradedQuestion[]): string {
  return JSON.stringify(
    graded.map((entry) => ({
      questionId: entry.questionId,
      type: entry.type,
      max: entry.max,
      pointsAwarded: entry.awarded,
      status: entry.status,
    })),
  );
}

/** Parses a stored `AnswersJSON` cell; malformed content yields an empty list. */
export function parseGradedAnswers(raw: string | null | undefined): GradedQuestion[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => {
        if (!entry || typeof entry !== "object") return null;
        const item = entry as Record<string, unknown>;
        const questionId = String(item.questionId ?? "").trim();
        if (!questionId) return null;
        const status = String(item.status ?? "");
        return {
          questionId,
          type: (item.type as QuestionType) ?? "mcq_single",
          max: Number(item.max) || 0,
          awarded: Number(item.pointsAwarded ?? item.awarded) || 0,
          status: (
            ["correct", "incorrect", "unanswered", "needs_review"].includes(status)
              ? status
              : "incorrect"
          ) as GradedQuestion["status"],
        } satisfies GradedQuestion;
      })
      .filter((entry): entry is GradedQuestion => entry !== null);
  } catch {
    return [];
  }
}
