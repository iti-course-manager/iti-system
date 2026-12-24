import { describe, expect, it } from "vitest";
import { parseQuestionBankImportRows, summarizeQuestionBankShortage } from "@/lib/quizBankImport";

const header = ["Question", "A", "B", "C", "D", "Correct", "Category", "Points", "Active"];

describe("parseQuestionBankImportRows", () => {
  it("parses valid rows and reports row numbers", () => {
    const rows = [
      header,
      ["What is 2+2?", "3", "4", "5", "", "B", "Math", "1", "true"],
    ];
    const out = parseQuestionBankImportRows(rows);
    expect(out.errors).toEqual([]);
    expect(out.questions).toHaveLength(1);
    expect(out.questions[0].rowNumber).toBe(2);
    expect(out.questions[0].question.correctOptionIndex).toBe(1);
    expect(out.questions[0].question.category).toBe("Math");
  });

  it("validates required fields and bad correct option", () => {
    const rows = [header, ["", "A", "B", "", "", "Z", "", "", "true"]];
    const out = parseQuestionBankImportRows(rows);
    expect(out.questions).toHaveLength(0);
    expect(out.errors.some((e) => e.includes("Row 2"))).toBe(true);
  });

  it("maps correct option against raw A-D slots before compacting blanks and rejects decimals/0", () => {
    const rows = [
      header,
      ["Gap test?", "First", "", "Third", "", "C", "Logic", "1", "true"],
      ["Bad decimal?", "A", "B", "", "", "1.5", "Logic", "1", "true"],
      ["Bad zero?", "A", "B", "", "", "0", "Logic", "1", "true"],
    ];
    const out = parseQuestionBankImportRows(rows);
    expect(out.questions).toHaveLength(1);
    expect(out.questions[0].question.options.map((o) => o.text)).toEqual(["First", "Third"]);
    expect(out.questions[0].question.correctOptionIndex).toBe(1);
    expect(out.errors).toHaveLength(2);
  });
});

describe("summarizeQuestionBankShortage", () => {
  it("warns when category has fewer questions than needed", () => {
    const qs = [
      { prompt: "q1", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: true },
      { prompt: "q2", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Math", points: 1, isActive: false },
      { prompt: "q3", options: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }], correctOptionIndex: 0, category: "Eng", points: 1, isActive: true },
    ];
    const msg = summarizeQuestionBankShortage(qs, { Math: 2, Eng: 1, Sci: 1 });
    expect(msg).toContain("Math");
    expect(msg).toContain("Sci");
    expect(msg).not.toContain("Eng");
  });
});
