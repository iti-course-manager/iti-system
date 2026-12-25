/**
 * Quiz bulk-import planning (P8) — pure. Wraps lib/quizBankImport.ts (owned
 * by the logic stream; imported, never edited) with the extra checks the UI
 * needs: missing category, duplicate question text (within the file or the
 * existing bank), and per-category shortages after the import.
 */

import { parseQuestionBankImportRows, type QuizQuestionDraft } from "@/lib/quizBankImport";
import { planCategories } from "@/lib/quizCategoryPlanner";
import { detectDuplicates } from "@/lib/quizImport";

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

const norm = (v: unknown): string => String(v ?? "").trim().toLowerCase();
const key = (text: string, category: string): string => `${norm(text)}\u0000${norm(category)}`;

export function planQuizImport(input: {
  rawRows: unknown[][];
  existing: ExistingQuestion[];
  categories: QuizCategoryNeed[];
}): QuizImportPlan {
  const parsed = parseQuestionBankImportRows(input.rawRows);
  const issues = new Map<number, string[]>();

  for (const err of parsed.errors) {
    const m = err.match(/^Row\s+(\d+):\s*(.*)$/i);
    if (m) {
      const row = Number(m[1]);
      issues.set(row, [...(issues.get(row) ?? []), m[2] || err]);
    } else {
      issues.set(-1, [...(issues.get(-1) ?? []), err]);
    }
  }

  const existingKeys = new Set((input.existing ?? []).map((q) => key(q.text, q.category)));
  const seenKeys = new Set<string>();
  const kept: { rowNumber: number; question: QuizQuestionDraft }[] = [];
  const duplicateRows = new Set(
    detectDuplicates(parsed.questions, input.existing ?? []).map((d) => d.rowNumber),
  );

  for (const item of parsed.questions) {
    const msgs = issues.get(item.rowNumber) ?? [];
    const k = key(item.question.prompt, item.question.category);
    const rawCategory = norm((input.rawRows[item.rowNumber - 1] || [])[6]);
    if (!rawCategory) msgs.push("category is required");
    if (seenKeys.has(k)) msgs.push("duplicate question text in this file");
    if (existingKeys.has(k) || duplicateRows.has(item.rowNumber)) {
      if (!msgs.includes("question already exists in the question bank")) {
        msgs.push("question already exists in the question bank");
      }
    }
    seenKeys.add(k);
    if (msgs.length > 0) {
      issues.set(item.rowNumber, msgs);
    } else {
      kept.push(item);
    }
  }

  // Shortage: current active + rows the import would add (active only).
  const allActive: QuizQuestionDraft[] = [
    ...(input.existing ?? [])
      .filter((q) => q.active)
      .map((q) => ({
        prompt: q.text,
        options: [],
        correctOptionIndex: 0,
        category: q.category,
        points: 1,
        isActive: true,
      })),
    ...kept.filter((r) => r.question.isActive).map((r) => r.question),
  ];

  const available = new Map<string, number>();
  for (const q of allActive) available.set(norm(q.category), (available.get(norm(q.category)) ?? 0) + 1);

  const planned = planCategories(
    (input.categories ?? []).map((c) => ({ name: c.name, questionCount: Math.max(0, Number(c.questionCount) || 0) })),
    Object.fromEntries((input.categories ?? []).map((c) => [c.name, available.get(norm(c.name)) ?? 0])),
  );
  const shortages: CategoryShortage[] = planned
    .filter((p) => p.questionCount > 0 && p.short > 0)
    .map((p) => ({ category: p.name, requested: p.questionCount, available: p.activeHave }));

  const shortageSummary =
    shortages.length === 0
      ? ""
      : `Insufficient questions: ${shortages.map((s) => `${s.category} (need ${s.requested}, have ${s.available})`).join("; ")}`;

  const rowIssues: ImportRowIssue[] = [...issues.entries()]
    .filter(([row]) => row !== -1)
    .sort((a, b) => a[0] - b[0])
    .map(([rowNumber, messages]) => ({ rowNumber, messages: [...new Set(messages)] }));

  const global = issues.get(-1);
  if (global?.length) rowIssues.unshift({ rowNumber: 0, messages: global });

  return { rows: kept, rowIssues, shortages, shortageSummary };
}

