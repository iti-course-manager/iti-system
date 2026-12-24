import { describe, expect, it } from "vitest";
import {
  applyColumnFilters,
  detectColumnKind,
  isColumnFilterActive,
  matchesColumnFilter,
  matchesRowSearch,
  parseCellDate,
  pinLeftOffset,
  uniqueColumnValues,
  type ColumnFilter,
} from "@/lib/dataManagerFilter";

function row(...cells: string[]) {
  return { data: cells };
}

describe("isColumnFilterActive", () => {
  it("treats value-less conditions as always active", () => {
    expect(isColumnFilterActive({ col: 0, op: "empty", value: "" })).toBe(true);
    expect(isColumnFilterActive({ col: 0, op: "notEmpty", value: "" })).toBe(true);
  });

  it("treats blank values as inactive for value conditions", () => {
    expect(isColumnFilterActive({ col: 0, op: "contains", value: "   " })).toBe(false);
    expect(isColumnFilterActive({ col: 0, op: "equals", value: "" })).toBe(false);
  });

  it("treats filled values as active", () => {
    expect(isColumnFilterActive({ col: 1, op: "contains", value: "cairo" })).toBe(true);
  });
});

describe("matchesColumnFilter", () => {
  it("matches contains case-insensitively", () => {
    const f: ColumnFilter = { col: 0, op: "contains", value: "CAI" };
    expect(matchesColumnFilter("Cairo University", f)).toBe(true);
    expect(matchesColumnFilter("Alexandria", f)).toBe(false);
  });

  it("matches equals on trimmed case-insensitive equality", () => {
    const f: ColumnFilter = { col: 0, op: "equals", value: "pass" };
    expect(matchesColumnFilter("  Pass ", f)).toBe(true);
    expect(matchesColumnFilter("Passing", f)).toBe(false);
  });

  it("matches startsWith and endsWith", () => {
    expect(matchesColumnFilter("01012345678", { col: 0, op: "startsWith", value: "010" })).toBe(true);
    expect(matchesColumnFilter("01012345678", { col: 0, op: "endsWith", value: "5678" })).toBe(true);
    expect(matchesColumnFilter("01012345678", { col: 0, op: "endsWith", value: "010" })).toBe(false);
  });

  it("matches empty and notEmpty on blank cells", () => {
    expect(matchesColumnFilter("", { col: 0, op: "empty", value: "" })).toBe(true);
    expect(matchesColumnFilter("   ", { col: 0, op: "empty", value: "" })).toBe(true);
    expect(matchesColumnFilter("x", { col: 0, op: "empty", value: "" })).toBe(false);
    expect(matchesColumnFilter("x", { col: 0, op: "notEmpty", value: "" })).toBe(true);
    expect(matchesColumnFilter("", { col: 0, op: "notEmpty", value: "" })).toBe(false);
  });
});

describe("applyColumnFilters", () => {
  const rows = [
    row("Ahmed", "Cairo", "Pass"),
    row("Mona", "Giza", ""),
    row("Omar", "Cairo", "Waitlist"),
  ];

  it("returns all rows when no active filters", () => {
    expect(applyColumnFilters(rows, [])).toHaveLength(3);
    expect(
      applyColumnFilters(rows, [{ col: 0, op: "contains", value: "  " }]),
    ).toHaveLength(3);
  });

  it("ANDs multiple column filters", () => {
    const out = applyColumnFilters(rows, [
      { col: 1, op: "equals", value: "cairo" },
      { col: 2, op: "notEmpty", value: "" },
    ]);
    expect(out).toHaveLength(2);
    expect(out.map((r) => r.data[0])).toEqual(["Ahmed", "Omar"]);
  });

  it("finds rows with blank interview status", () => {
    const out = applyColumnFilters(rows, [{ col: 2, op: "empty", value: "" }]);
    expect(out.map((r) => r.data[0])).toEqual(["Mona"]);
  });
});

describe("uniqueColumnValues", () => {
  it("dedupes, drops order dependence, and caps the list", () => {
    const rows = [row("b"), row("a"), row("b"), row("c")];
    expect(uniqueColumnValues(rows, 0)).toEqual(["a", "b", "c"]);
    expect(uniqueColumnValues(rows, 0, 2)).toHaveLength(2);
  });

  it("treats missing cells as empty strings", () => {
    expect(uniqueColumnValues([row("x"), { data: [] }], 0)).toContain("");
  });
});

describe("extended text ops", () => {
  it("matches does-not-contain as negated contains", () => {
    const f: ColumnFilter = { col: 0, op: "notContains", value: "cai" };
    expect(matchesColumnFilter("Alexandria", f)).toBe(true);
    expect(matchesColumnFilter("Cairo", f)).toBe(false);
  });
});

describe("numeric ops", () => {
  it("compares greater/less/equals numerically", () => {
    expect(matchesColumnFilter("15", { col: 0, op: "gt", value: "10" })).toBe(true);
    expect(matchesColumnFilter("8", { col: 0, op: "gt", value: "10" })).toBe(false);
    expect(matchesColumnFilter("8", { col: 0, op: "lt", value: "10" })).toBe(true);
    expect(matchesColumnFilter("10", { col: 0, op: "numEquals", value: "10" })).toBe(true);
    expect(matchesColumnFilter("10.5", { col: 0, op: "numEquals", value: "10" })).toBe(false);
  });

  it("never matches non-numeric cells or queries", () => {
    expect(matchesColumnFilter("Pass", { col: 0, op: "gt", value: "10" })).toBe(false);
    expect(matchesColumnFilter("", { col: 0, op: "lt", value: "10" })).toBe(false);
    expect(matchesColumnFilter("15", { col: 0, op: "gt", value: "abc" })).toBe(false);
  });
});

describe("in-list op", () => {
  it("matches exact raw membership", () => {
    const f: ColumnFilter = { col: 0, op: "in", value: "", values: ["Pass", "Waitlist"] };
    expect(matchesColumnFilter("Pass", f)).toBe(true);
    expect(matchesColumnFilter("pass", f)).toBe(false);
    expect(matchesColumnFilter("Reject", f)).toBe(false);
  });

  it("is always active once present", () => {
    expect(isColumnFilterActive({ col: 0, op: "in", value: "", values: [] })).toBe(true);
  });

  it("an empty include-list matches nothing", () => {
    const out = applyColumnFilters([row("Pass")], [{ col: 0, op: "in", value: "", values: [] }]);
    expect(out).toHaveLength(0);
  });
});

describe("matchesRowSearch", () => {
  it("matches across any cell, case-insensitively", () => {
    expect(matchesRowSearch(["Ahmed", "Cairo"], "ahm")).toBe(true);
    expect(matchesRowSearch(["Ahmed", "Cairo"], "GIZA")).toBe(false);
  });

  it("blank queries match everything", () => {
    expect(matchesRowSearch(["x"], "   ")).toBe(true);
  });
});

describe("detectColumnKind", () => {
  it("detects genuine measures including leading-zero decimals as numeric", () => {
    expect(detectColumnKind(["10", "8.5", "", "0"])).toBe("numeric");
    expect(detectColumnKind(["-3", "12"])).toBe("numeric");
    expect(detectColumnKind(["0.5", "-0.5", "0"])).toBe("numeric");
  });

  it("keeps phone-like and id-like strings textual", () => {
    expect(detectColumnKind(["01012345678", "01198765432"])).toBe("text");
    expect(detectColumnKind(["29801011234567", "30102051234567"])).toBe("text");
    expect(detectColumnKind(["'010123", "010124"])).toBe("text");
  });

  it("detects low-cardinality text as categorical", () => {
    expect(detectColumnKind(["Pass", "Reject", "Pass", "", "Waitlist"])).toBe("categorical");
  });

  it("falls back to text for high-cardinality or empty columns", () => {
    expect(detectColumnKind(["Ahmed", "Mona", "Omar", "Sara", "Ali", "Nour", "Hana", "Karim", "Laila", "Tarek", "Yara", "Ziad", "Dina", "Ramy", "Sama", "Fady"])).toBe("text");
    expect(detectColumnKind(["", ""])).toBe("text");
  });

  it("detects timestamp columns as date", () => {
    expect(detectColumnKind(["1/27/2026 23:58:20", "1/28/2026 16:56:34"])).toBe("date");
    expect(detectColumnKind(["2026-01-27", "2026-02-01"])).toBe("date");
    expect(detectColumnKind(["27/01/2026", "05/06/2026"])).toBe("date");
  });

  it("never mistakes years or date-like text for dates", () => {
    expect(detectColumnKind(["2028", "2029", "2027"])).not.toBe("date");
    expect(detectColumnKind(["Graduated", "2028"])).not.toBe("date");
  });
});

describe("parseCellDate", () => {
  it("parses ISO dates", () => {
    expect(parseCellDate("2026-01-27")?.toISOString()).toBe("2026-01-27T00:00:00.000Z");
  });

  it("prefers DD/MM/YYYY for ambiguous slashes", () => {
    expect(parseCellDate("05/06/2026")?.toISOString()).toBe("2026-06-05T00:00:00.000Z");
  });

  it("falls back to MM/DD/YYYY when DD/MM is impossible", () => {
    expect(parseCellDate("1/27/2026 23:58:20")?.toISOString()).toBe("2026-01-27T23:58:20.000Z");
  });

  it("rejects non-dates", () => {
    expect(parseCellDate("")).toBeNull();
    expect(parseCellDate("2028")).toBeNull();
    expect(parseCellDate("hello")).toBeNull();
    expect(parseCellDate("99/99/2026")).toBeNull();
  });
});

describe("date range ops", () => {
  it("after matches start-of-day and later", () => {
    const f: ColumnFilter = { col: 0, op: "after", value: "2026-01-28" };
    expect(matchesColumnFilter("1/28/2026 00:00:00", f)).toBe(true);
    expect(matchesColumnFilter("1/27/2026 23:58:20", f)).toBe(false);
  });

  it("before matches end-of-day and earlier", () => {
    const f: ColumnFilter = { col: 0, op: "before", value: "2026-01-27" };
    expect(matchesColumnFilter("1/27/2026 23:58:20", f)).toBe(true);
    expect(matchesColumnFilter("1/28/2026 00:00:00", f)).toBe(false);
  });

  it("on matches the same calendar day", () => {
    const f: ColumnFilter = { col: 0, op: "on", value: "2026-01-27" };
    expect(matchesColumnFilter("1/27/2026 23:58:20", f)).toBe(true);
    expect(matchesColumnFilter("27/01/2026", f)).toBe(true);
    expect(matchesColumnFilter("1/28/2026", f)).toBe(false);
  });

  it("unparseable cells and values never match", () => {
    expect(matchesColumnFilter("hello", { col: 0, op: "after", value: "2026-01-27" })).toBe(false);
    expect(matchesColumnFilter("1/27/2026", { col: 0, op: "after", value: "junk" })).toBe(false);
    expect(matchesColumnFilter("", { col: 0, op: "on", value: "2026-01-27" })).toBe(false);
  });
});

describe("pinLeftOffset", () => {
  it("stacks pinned columns after the row-number gutter", () => {
    // Gutter 64px, pinned width 160px: first pinned col at 64, next at 224.
    expect(pinLeftOffset(2, [0, 2, 5])).toBe(224);
    expect(pinLeftOffset(0, [0, 2, 5])).toBe(64);
    expect(pinLeftOffset(5, [0, 2, 5])).toBe(384);
  });

  it("returns null for unpinned columns", () => {
    expect(pinLeftOffset(3, [0, 2, 5])).toBeNull();
    expect(pinLeftOffset(0, [])).toBeNull();
  });
});
