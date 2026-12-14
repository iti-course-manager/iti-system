/**
 * Quiz bulk import presentation logic. Pure/import-clean.
 * Wraps `lib/quizBankImport.ts` (owned by the logic stream) and adds
 * duplicate detection + per-category shortage reporting for the UI.
 */

import {
  parseQuestionBankImportRows,
  summarizeQuestionBankShortage,
  type ParsedImportRow,
  type QuizQuestionDraft,
} from "@/lib/quizBankImport";

export type ImportDuplicate = { rowNumber: number; reason: string };

export type ImportCategoryShortage = {
  name: string;
  needed: number;
  have: number;
  short: number;
};

export type ImportShortage = {
  warning: string | null;
  categories: ImportCategoryShortage[];
};

export type ImportPreview = {
  valid: ParsedImportRow[];
  errors: string[];
  duplicates: ImportDuplicate[];
  shortage: ImportShortage;
};

/** Flags rows whose prompt+category already exist in the question bank. */
export function detectDuplicates(
  parsed: ParsedImportRow[],
  existing: { text: string; category: string }[],
): ImportDuplicate[] {
  const key = (q: { text: string; category: string }) =>
    `${String(q.text).trim().toLowerCase()}|${String(q.category || "General").trim().toLowerCase()}`;
  const existingKeys = new Set(existing.map(key));

  const dupes: ImportDuplicate[] = [];
  for (const p of parsed ?? []) {
    const q = p.question;
    if (existingKeys.has(key({ text: q.prompt, category: q.category }))) {
      dupes.push({ rowNumber: p.rowNumber, reason: "duplicate question" });
    }
  }
  return dupes;
}

/** Per-category shortage: active imported questions vs. needed per category. */
export function computeImportShortage(
  questions: QuizQuestionDraft[],
  neededByCategory: Record<string, number>,
): ImportShortage {
  const categories: ImportCategoryShortage[] = [];
  for (const [category, needed] of Object.entries(neededByCategory || {})) {
    const have = (questions ?? []).filter((q) => q.category === category && q.isActive).length;
    const short = Math.max(0, needed - have);
    if (short > 0) {
      categories.push({ name: category, needed: Number(needed) || 0, have, short });
    }
  }
  const warning = summarizeQuestionBankShortage(questions ?? [], neededByCategory || {}) || null;
  return { warning, categories };
}

/** Builds a full import preview: parse + duplicates + shortage. */
export function buildImportPreview(
  rows: unknown[][],
  existing: { text: string; category: string }[],
  neededByCategory: Record<string, number>,
): ImportPreview {
  const parsed = parseQuestionBankImportRows(rows ?? []);
  const duplicates = detectDuplicates(parsed.questions, existing);
  const shortage = computeImportShortage(
    parsed.questions.map((row) => row.question),
    neededByCategory,
  );
  return {
    valid: parsed.questions,
    errors: parsed.errors,
    duplicates,
    shortage,
  };
}

export type { ParsedImportRow, QuizQuestionDraft };
