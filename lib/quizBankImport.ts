/**
 * Bulk question import helpers (Excel rows -> validated question drafts).
 * Pure/import-clean. Parsing workbook bytes is done by caller (xlsx).
 */

export type QuizOptionDraft = { text: string; isCorrect: boolean };
export type QuizQuestionDraft = {
  prompt: string;
  options: QuizOptionDraft[];
  correctOptionIndex: number;
  category: string;
  points: number;
  isActive: boolean;
};

export type ParsedImportRow = {
  rowNumber: number;
  question: QuizQuestionDraft;
};

export type ImportValidationResult = {
  questions: ParsedImportRow[];
  errors: string[];
};

function norm(value: unknown): string {
  return String(value ?? "").trim();
}

function parseBool(value: unknown, defaultValue = true): boolean {
  const v = norm(value).toLowerCase();
  if (!v) return defaultValue;
  if (["true", "1", "yes", "y", "active"].includes(v)) return true;
  if (["false", "0", "no", "n", "inactive"].includes(v)) return false;
  return defaultValue;
}

function parseCorrectIndex(raw: unknown, rawSlotCount: number): number | null {
  const v = norm(raw);
  if (!v) return null;
  const upper = v.toUpperCase();
  if (/^[A-D]$/.test(upper)) {
    const idx = upper.charCodeAt(0) - 65;
    return idx >= 0 && idx < rawSlotCount ? idx : null;
  }
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= rawSlotCount) {
    return n - 1;
  }
  return null;
}

export function parseQuestionBankImportRows(rows: unknown[][]): ImportValidationResult {
  const questions: ParsedImportRow[] = [];
  const errors: string[] = [];
  if (!Array.isArray(rows) || rows.length < 2) return { questions, errors: ["No data rows found."] };

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const rowNumber = i + 1; // header is 1
    if (row.every((c) => norm(c) === "")) continue;

    const prompt = norm(row[0]);
    const rawSlots = [row[1], row[2], row[3], row[4]].map(norm);
    const compacted: { text: string; rawIndex: number }[] = [];
    rawSlots.forEach((text, rawIndex) => {
      if (text !== "") compacted.push({ text, rawIndex });
    });
    const correctRaw = row[5];
    const category = norm(row[6]) || "General";
    const pointsRaw = norm(row[7]);
    const active = parseBool(row[8], true);
    const points = pointsRaw === "" ? 1 : Number(pointsRaw);

    const rowErrors: string[] = [];
    if (!prompt) rowErrors.push("question is required");
    if (compacted.length < 2) rowErrors.push("at least 2 options are required");
    if (!Number.isFinite(points) || points <= 0) rowErrors.push("points must be positive");

    const rawCorrectIdx = parseCorrectIndex(correctRaw, rawSlots.length);
    const mappedCorrectIdx =
      rawCorrectIdx !== null
        ? compacted.findIndex((slot) => slot.rawIndex === rawCorrectIdx)
        : -1;
    if (rawCorrectIdx === null || mappedCorrectIdx === -1) {
      rowErrors.push("correct option is invalid");
    }

    if (rowErrors.length > 0) {
      errors.push(`Row ${rowNumber}: ${rowErrors.join(", ")}`);
      continue;
    }

    const options: QuizOptionDraft[] = compacted.map((slot, idx) => ({
      text: slot.text,
      isCorrect: idx === mappedCorrectIdx,
    }));

    questions.push({
      rowNumber,
      question: {
        prompt,
        options,
        correctOptionIndex: mappedCorrectIdx,
        category,
        points,
        isActive: active,
      },
    });
  }

  return { questions, errors };
}

export function summarizeQuestionBankShortage(
  questions: QuizQuestionDraft[],
  neededByCategory: Record<string, number>,
): string {
  const missing: string[] = [];
  for (const [category, needed] of Object.entries(neededByCategory || {})) {
    const available = questions.filter((q) => q.category === category && q.isActive).length;
    if (available < needed) missing.push(`${category} (need ${needed}, have ${available})`);
  }
  if (missing.length === 0) return "";
  return `Insufficient questions: ${missing.join("; ")}`;
}
