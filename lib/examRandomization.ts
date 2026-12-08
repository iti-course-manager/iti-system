/**
 * Exam randomization helpers (per-candidate question/answer order).
 * Pure/import-clean.
 */

import { createSeededRng } from "@/lib/quizBank";

export type RandomizableQuestion = {
  questionId: string;
  options: Array<{ text: string; isCorrect: boolean }>;
  correctOptionIndex: number;
};

export function shuffleAnswers(
  options: string[],
  correctOptionIndex: number,
  seed: string,
): { options: string[]; correctOptionIndex: number } {
  if (!Array.isArray(options) || options.length === 0) {
    return { options: [], correctOptionIndex: -1 };
  }
  const rng = createSeededRng(seed);
  const indexed = options.map((option, index) => ({ option, index }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  const shuffled = indexed.map((x) => x.option);
  const nextCorrect = indexed.findIndex((x) => x.index === correctOptionIndex);
  return { options: shuffled, correctOptionIndex: nextCorrect };
}

function shuffleWithRng<T>(items: T[], seed: string): T[] {
  const rng = createSeededRng(seed);
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function randomizeExamQuestions<T extends RandomizableQuestion>(questions: T[], seed: string): T[] {
  const shuffledQuestions = shuffleWithRng(questions, `${seed}:q`);
  return shuffledQuestions.map((q, qi) => {
    const indexed = q.options.map((option, index) => ({ option, index }));
    const rng = createSeededRng(`${seed}:a:${q.questionId}:${qi}`);
    for (let i = indexed.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
    }
    const options = indexed.map((x) => x.option);
    const correctOptionIndex = options.findIndex((o) => o.isCorrect);
    return { ...q, options, correctOptionIndex };
  });
}
