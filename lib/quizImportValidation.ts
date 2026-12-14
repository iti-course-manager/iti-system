/**
 * Quiz bulk-import planning (P8) — pure. Wraps lib/quizBankImport.ts (owned
 * by the logic stream; imported, never edited) with the extra checks the UI
 * needs: missing category, duplicate question text (within the file or the
 * existing bank), and per-category shortages after the import.
 */

import {
  parseQuestionBankImportRows,
  summarizeQuestionBankShortage,
  type QuizQuestionDraft,
} from "@/lib/quizBankImport";

export type ExistingQuestion = { text: string; category: string; active: boolean };
export type QuizCategoryNeed = { name: string; questionCount: number };

export type ImportRowIssue = { rowNumber: number; messages: string[] };

export type CategoryShortage = {
  category: string;
  requested: number;
  available: number;
};

export type QuizImportPlan = {
  /** Rows that passed every check, ready to write. */
  rows: { rowNumber: number; question: QuizQuestionDraft }[];
  /** Per-row validation errors (never silently dropped). */
  rowIssues: ImportRowIssue[];
  /** Categories with fewer active questions than requested. */
  shortages: CategoryShortage[];
  /** Human summary from the shared shortage helper ("" when none). */
  shortageSummary: string;
};

const norm = (value: unknown): string => String(value ?? "").trim().toLowerCase();

export function planQuizImport(input: {
  rawRows: unknown[][];
  existing: ExistingQuestion[];
  categories: QuizCategoryNeed[];
}): QuizImportPlan {
  const rawRows = Array.isArray(input.rawRows) ? input.rawRows : [];
  const existing = Array.isArray(input.existing) ? input.existing : [];
  const categories = Array.isArray(input.categories) ? input.categories : [];

  const parsed = parseQuestionBankImportRows(rawRows);
  const issues = new Map<number, string[]>();
  const addIssue = (rowNumber: number, message: string) => {
    const list = issues.get(rowNumber) ?? [];
    list.push(message);
    issues.set(rowNumber, list);
  };

  // Errors from the shared parser look like "Row N: msg, msg".
  for (const error of parsed.errors) {
    const match = error.match(/^Row (\d+): (.*)$/);
    if (match) addIssue(Number(match[1]), match[2]);
    else addIssue(0, error);
  }

  const existingPrompts = new Set(existing.map((q) => norm(q.text)).filter(Boolean));
  const seenPrompts = new Set<string>();
  const rows: { rowNumber: number; question: QuizQuestionDraft }[] = [];

  for (const parsedRow of parsed.questions) {
    const raw = rawRows[parsedRow.rowNumber - 1] ?? [];
    const categoryRaw = norm(raw[6]);
    const promptKey = norm(parsedRow.question.prompt);

    if (!categoryRaw) addIssue(parsedRow.rowNumber, "category is required");
    if (promptKey && existingPrompts.has(promptKey)) addIssue(parsedRow.rowNumber, "question already exists in the bank");
    if (promptKey && seenPrompts.has(promptKey)) addIssue(parsedRow.rowNumber, "duplicate question text in this file");
    if (promptKey) seenPrompts.add(promptKey);

    if ((issues.get(parsedRow.rowNumber) ?? []).length === 0) rows.push(parsedRow);
  }

  // Available active questions per category = bank + valid imported rows.
  const available = new Map<string, number>();
  for (const q of existing) {
    if (!q.active) continue;
    available.set(norm(q.category), (available.get(norm(q.category)) ?? 0) + 1);
  }
  for (const r of rows) {
    if (!r.question.isActive) continue;
    available.set(norm(r.question.category), (available.get(norm(r.question.category)) ?? 0) + 1);
  }

  const shortages: CategoryShortage[] = categories
    .filter((c) => norm(c.name) !== "")
    .map((c) => ({
      category: c.name,
      requested: Math.max(0, Number(c.questionCount) || 0),
      available: available.get(norm(c.name)) ?? 0,
    }))
    .filter((s) => s.available < s.requested);

  const summaryDrafts: QuizQuestionDraft[] = [
    ...existing.map((q) => ({
      prompt: q.text,
      options: [],
      correctOptionIndex: 0,
      category: q.category,
      points: 1,
      isActive: q.active,
    })),
    ...rows.map((r) => r.question),
  ];
  const shortageSummary = summarizeQuestionBankShortage(
    summaryDrafts,
    Object.fromEntries(categories.map((c) => [c.name, Math.max(0, Number(c.questionCount) || 0)])),
  );

  return {
    rows,
    rowIssues: [...issues.entries()]
      .map(([rowNumber, messages]) => ({ rowNumber, messages }))
      .sort((a, b) => a.rowNumber - b.rowNumber),
    shortages,
    shortageSummary,
  };
}
