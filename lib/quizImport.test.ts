import { describe, expect, it } from "vitest";
import {
  buildImportPreview,
  computeImportShortage,
  detectDuplicates,
  type ParsedImportRow,
  type QuizQuestionDraft,
} from "@/lib/quizImport";

const existing = [
  { text: "What is 2+2?", category: "Math" },
  { text: "What is the capital of France?", category: "Geo" },
];

const mkQuestion = (
  rowNumber: number,
  prompt: string,
  category: string,
  isActive = true,
): ParsedImportRow => ({
  rowNumber,
  question: {
    prompt,
    options: [
      { text: "a", isCorrect: false },
      { text: "b", isCorrect: true },
    ],
    correctOptionIndex: 1,
    category,
    points: 1,
    isActive,
  },
});

describe("quizImport", () => {
  describe("detectDuplicates", () => {
    it("flags same text + category as duplicate", () => {
      const parsed: ParsedImportRow[] = [
        mkQuestion(2, "What is 2+2?", "Math"),
        mkQuestion(3, "New question?", "Math"),
      ];
      const dupes = detectDuplicates(parsed, existing);
      expect(dupes).toHaveLength(1);
      expect(dupes[0].rowNumber).toBe(2);
    });

    it("same text but different category is not a duplicate", () => {
      const parsed: ParsedImportRow[] = [
        mkQuestion(2, "What is 2+2?", "Science"),
      ];
      expect(detectDuplicates(parsed, existing)).toHaveLength(0);
    });

    it("empty input is empty", () => {
      expect(detectDuplicates([], existing)).toEqual([]);
    });
  });

  describe("computeImportShortage", () => {
    it("reports shortage when active questions fewer than needed", () => {
      const questions: QuizQuestionDraft[] = [
        { prompt: "q1", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: true },
        { prompt: "q2", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: false },
        { prompt: "q3", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Geo", points: 1, isActive: true },
      ];
      const result = computeImportShortage(questions, { Math: 3, Geo: 1, Sci: 2 });
      expect(result.warning).toContain("Math");
      expect(result.warning).toContain("Sci");
      expect(result.warning).not.toContain("Geo");
      expect(result.categories.find((c) => c.name === "Math")?.short).toBe(2);
      expect(result.categories.find((c) => c.name === "Sci")?.short).toBe(2);
    });

    it("returns null warning when no shortage", () => {
      const questions: QuizQuestionDraft[] = [
        { prompt: "q1", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: true },
        { prompt: "q2", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: true },
        { prompt: "q3", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: true },
      ];
      const result = computeImportShortage(questions, { Math: 2 });
      expect(result.warning).toBeNull();
      expect(result.categories).toHaveLength(0);
    });
  });

  describe("buildImportPreview", () => {
    it("combines parse, duplicates, and shortage", () => {
      const rows: unknown[][] = [
        ["Question", "A", "B", "C", "D", "Correct", "Category", "Points", "Active"],
        ["What is 2+2?", "3", "4", "5", "", "B", "Math", "1", "true"],
        ["Capital of France?", "London", "Paris", "Berlin", "", "B", "Geo", "1", "true"],
      ];
      const preview = buildImportPreview(rows, existing, { Math: 5, Geo: 1 });
      expect(preview.valid).toHaveLength(2);
      expect(preview.errors).toEqual([]);
      expect(preview.duplicates).toHaveLength(1);
      expect(preview.duplicates[0].rowNumber).toBe(2);
      expect(preview.shortage.warning).toContain("Math");
    });

    it("reports parse errors without crashing", () => {
      const rows: unknown[][] = [
        ["Question", "A", "B", "C", "D", "Correct", "Category", "Points", "Active"],
        ["", "a", "b", "", "", "Z", "", "", "true"],
      ];
      const preview = buildImportPreview(rows, existing, {});
      expect(preview.valid).toHaveLength(0);
      expect(preview.errors.length).toBeGreaterThan(0);
    });
  });
});
