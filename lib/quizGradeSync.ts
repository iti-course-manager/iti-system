import {
  buildQuizMap as buildScoreMap,
  evaluateQuiz,
  parseQuizScore,
  type QuizResult,
} from "@/lib/quizScore";

export { extractQuizSheetId } from "@/lib/quizScore";

/**
 * Quiz grade sync helpers.
 *
 * Canonical map-building/parsing lives in lib/quizScore.ts (single source).
 * This module is the import surface used by interview quiz-sync flows and also
 * exposes a flat verdict shape for consumers that need `{score,max,passed}`.
 */

export type QuizVerdict = { score: number; max: number; passed: boolean };

export type QuizGradeEntry = { phone: string } & QuizVerdict;

export function parseFormScore(raw: unknown): QuizResult | null {
  return parseQuizScore(raw);
}

export function evaluateQuizScore(result: QuizResult): boolean {
  return evaluateQuiz(result) === "Pass";
}

/** Flat-verdict map (adapter over quizScore). */
export function buildQuizVerdictMap(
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

/** Compatible alias used by interview sync (same shape as quizScore.buildQuizMap). */
export const buildQuizMap = buildScoreMap;
