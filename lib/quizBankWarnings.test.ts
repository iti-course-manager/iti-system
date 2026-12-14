import { describe, expect, it } from "vitest";
import { formatBankWarnings, getCourseBankWarnings } from "@/lib/quizBankWarnings";

describe("getCourseBankWarnings", () => {
  const pool = [
    { category: "Loops", active: true },
    { category: "loops ", active: true },
    { category: "Loops", active: false },
    { category: "Graphs", active: true },
  ];

  it("warns only when active questions < questions to pick", () => {
    const warnings = getCourseBankWarnings(pool, [
      { name: "Loops", questionCount: 3 }, // have 2 active -> warn
      { name: "Graphs", questionCount: 1 }, // have 1 -> ok
      { name: "Empty", questionCount: 2 }, // have 0 -> warn
    ]);
    expect(warnings.map((w) => w.category)).toEqual(["Loops", "Empty"]);
    expect(warnings[0]).toMatchObject({ requested: 3, available: 2 });
    expect(warnings[0].message).toMatch(/Loops.*3.*2/);
  });

  it("case-insensitive category matching; inactive never counted", () => {
    expect(getCourseBankWarnings([{ category: "loops", active: true }], [{ name: "Loops", questionCount: 1 }])).toEqual([]);
    expect(getCourseBankWarnings([{ category: "Loops", active: false }], [{ name: "Loops", questionCount: 1 }]).length).toBe(1);
  });

  it("zero requested -> no warning; empty inputs safe", () => {
    expect(getCourseBankWarnings([], [{ name: "X", questionCount: 0 }])).toEqual([]);
    expect(getCourseBankWarnings([], [])).toEqual([]);
  });

  it("formatBankWarnings joins messages or returns empty string", () => {
    const warnings = getCourseBankWarnings([], [{ name: "A", questionCount: 1 }, { name: "B", questionCount: 2 }]);
    expect(formatBankWarnings(warnings)).toContain("A");
    expect(formatBankWarnings(warnings)).toContain("B");
    expect(formatBankWarnings([])).toBe("");
  });
});
