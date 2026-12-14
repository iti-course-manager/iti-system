import { describe, expect, it } from "vitest";
import { planQuizImport } from "@/lib/quizImportValidation";

const HEADER = ["Question", "Opt1", "Opt2", "Opt3", "Opt4", "Correct", "Category", "Points", "Active"];

function row(prompt: string, correct: string, category: string, active = "yes", points = "1") {
  return [prompt, "a", "b", "c", "", correct, category, points, active];
}

describe("planQuizImport", () => {
  const rawRows = [
    HEADER,
    row("Q1", "A", "Loops"),
    row("Q1", "A", "Loops"), // duplicate in file
    row("Q2", "B", ""), // missing category
    row("Existing", "A", "Loops"), // already in bank
    row("Q3", "Z", "Loops"), // invalid correct index
    row("Q4", "1", "Graphs", "no", "2"), // valid, inactive
  ];
  const existing = [{ text: "Existing", category: "Loops", active: true }];
  const categories = [
    { name: "Loops", questionCount: 5 },
    { name: "Graphs", questionCount: 1 },
  ];

  it("keeps only valid rows and reports per-row errors", () => {
    const plan = planQuizImport({ rawRows, existing, categories });
    expect(plan.rows.map((r) => r.rowNumber)).toEqual([2, 7]);
    const byRow = Object.fromEntries(plan.rowIssues.map((i) => [i.rowNumber, i.messages.join(" | ")]));
    expect(byRow[3]).toMatch(/duplicate question text/i);
    expect(byRow[4]).toMatch(/category is required/i);
    expect(byRow[5]).toMatch(/already exists/i);
    expect(byRow[6]).toMatch(/correct option is invalid/i);
  });

  it("reports category shortages after the import (active counts only)", () => {
    const plan = planQuizImport({ rawRows, existing, categories });
    const byCat = Object.fromEntries(plan.shortages.map((s) => [s.category, s]));
    expect(byCat.Loops).toMatchObject({ requested: 5, available: 2 }); // existing 1 + Q1
    expect(byCat.Graphs).toMatchObject({ requested: 1, available: 0 }); // Q4 inactive
    expect(plan.shortageSummary).toMatch(/Insufficient questions/i);
  });

  it("no shortages -> empty list + empty summary", () => {
    const plan = planQuizImport({
      rawRows: [HEADER, row("Only", "A", "Loops")],
      existing: [],
      categories: [{ name: "Loops", questionCount: 1 }],
    });
    expect(plan.rows.length).toBe(1);
    expect(plan.shortages).toEqual([]);
    expect(plan.shortageSummary).toBe("");
  });

  it("empty input is safe", () => {
    const plan = planQuizImport({ rawRows: [], existing: [], categories: [] });
    expect(plan.rows).toEqual([]);
    expect(plan.shortages).toEqual([]);
  });
});
