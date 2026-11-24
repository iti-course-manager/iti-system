import {
  buildQuizMap as buildScoreMap,
  evaluateQuiz,
  parseQuizScore,
  type QuizResult,
} from "@/lib/quizScore";

/**
 * Alternate quiz-sync API shape (flat `{ score, max, passed }` verdicts).
 * Thin adapter over lib/quizScore.ts — the parsing, normalization, and
 * dedup semantics live there exactly once; this module only reshapes.
 */

export type QuizVerdict = { score: number; max: number; passed: boolean };

export type QuizGradeEntry = { phone: string } & QuizVerdict;

export function parseFormScore(raw: unknown): QuizResult | null {
  return parseQuizScore(raw);
}

export function evaluateQuizScore(result: QuizResult): boolean {
  return evaluateQuiz(result) === "Pass";
}

export function buildQuizMap(
  externalRows: (string | number | boolean | null | undefined)[][],
): {
  map: Map<string, QuizVerdict>;
  entries: QuizGradeEntry[];
  skipped: number;
} {
  const { map, entries, skipped } = buildScoreMap(externalRows);
  const verdicts = new Map<string, QuizVerdict>();
  for (const [phone, entry] of map) {
    verdicts.set(phone, {
      score: entry.result.score,
      max: entry.result.max,
      passed: entry.status === "Pass",
    });
  }
  return {
    map: verdicts,
    entries: entries.map((e) => ({
      phone: e.phone,
      score: e.result.score,
      max: e.result.max,
      passed: e.status === "Pass",
    })),
    skipped,
  };
}
