import { describe, expect, it } from "vitest";
import {
  analyzeColumn,
  buildPivot,
  toCsv,
  type ReportAgg,
} from "@/lib/dataManagerAnalyze";

describe("analyzeColumn", () => {
  it("computes total, unique, empty, and top frequency", () => {
    const stats = analyzeColumn(["Engineering", "Medicine", "Engineering", "", "Engineering", "Medicine"]);
    expect(stats.total).toBe(6);
    expect(stats.unique).toBe(2);
    expect(stats.empty).toBe(1);
    expect(stats.top[0]).toEqual({ value: "Engineering", count: 3 });
    expect(stats.top[1]).toEqual({ value: "Medicine", count: 2 });
  });

  it("handles empty input and all-blank columns", () => {
    expect(analyzeColumn([])).toEqual({ total: 0, unique: 0, empty: 0, top: [] });
    const stats = analyzeColumn(["", "  "]);
    expect(stats).toEqual({ total: 2, unique: 0, empty: 2, top: [] });
  });

  it("caps the frequency list", () => {
    const cells = Array.from({ length: 10 }, (_, i) => `v${i}`);
    expect(analyzeColumn(cells, 3).top).toHaveLength(3);
  });
});

describe("buildPivot", () => {
  const rows = [
    { group: "Cairo Univ", val: 20 },
    { group: "Cairo Univ", val: 10 },
    { group: "Giza Univ", val: 15 },
    { group: "Giza Univ", val: null },
  ];

  it("counts rows per group, blank group labeled, sorted desc", () => {
    const out = buildPivot(
      [...rows.map((r) => ({ group: r.group, val: r.val })), { group: "", val: 5 }],
      "count",
    );
    expect(out.find((r) => r.group === "Cairo Univ")?.value).toBe(2);
    expect(out.find((r) => r.group === "(blank)")?.value).toBe(1);
    expect(out[0].value).toBeGreaterThanOrEqual(out[1].value);
  });

  const aggCases: { agg: ReportAgg; expected: number }[] = [
    { agg: "sum", expected: 30 },
    { agg: "average", expected: 15 },
    { agg: "min", expected: 10 },
    { agg: "max", expected: 20 },
  ];
  for (const { agg, expected } of aggCases) {
    it(`computes ${agg} skipping non-numeric cells`, () => {
      const out = buildPivot(rows, agg);
      expect(out.find((r) => r.group === "Cairo Univ")?.value).toBe(expected);
    });
  }

  it("reports groups with no numeric cells as NaN with their row count", () => {
    const out = buildPivot([{ group: "X", val: null }], "average");
    expect(out[0].value).toBeNaN();
    expect(out[0].count).toBe(1);
  });
});

describe("toCsv", () => {
  it("quotes cells containing commas, quotes, or newlines", () => {
    const csv = toCsv(["Name", "Note"], [["Ahmed, Jr.", 'said "hi"'], ["Mona", "line1\nline2"]]);
    expect(csv).toBe(
      'Name,Note\r\n"Ahmed, Jr.","said ""hi"""\r\nMona,"line1\nline2"',
    );
  });

  it("handles empty input", () => {
    expect(toCsv([], [])).toBe("");
  });

  it("neutralizes spreadsheet formula prefixes while keeping negative numbers", () => {
    const csv = toCsv(["=Col", "Val"], [["+1+1", "-15.5"], ["@SUM(A1)", "-evil"]]);
    expect(csv).toBe("'=Col,Val\r\n'+1+1,-15.5\r\n'@SUM(A1),'-evil");
  });

  it("neutralizes formulas preceded by whitespace or newlines", () => {
    const csv = toCsv(["A", "B"], [[" =1+1", "\n+cmd"], [" -evil", " -42.5"]]);
    expect(csv).toBe('A,B\r\n\' =1+1,"\'\n+cmd"\r\n\' -evil, -42.5');
  });
});
