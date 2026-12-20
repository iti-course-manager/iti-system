import { describe, expect, it } from "vitest";
import { parseSheetDate } from "@/lib/dates";

describe("parseSheetDate", () => {
  it("parses DD/MM/YYYY with day-first semantics", () => {
    const d = parseSheetDate("05/06/2026");
    expect(d).not.toBeNull();
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(5); // June, not May
    expect(d?.getDate()).toBe(5);
  });

  it("accepts an optional time suffix", () => {
    const d = parseSheetDate("05/06/2026 14:30:00");
    expect(d?.getDate()).toBe(5);
    expect(d?.getMonth()).toBe(5);
  });

  it("rejects impossible calendar dates instead of rolling over", () => {
    expect(parseSheetDate("31/02/2026")).toBeNull();
    expect(parseSheetDate("32/01/2026")).toBeNull();
    expect(parseSheetDate("15/13/2026")).toBeNull();
  });

  it("accepts leap day on leap years only", () => {
    expect(parseSheetDate("29/02/2024")?.getDate()).toBe(29);
    expect(parseSheetDate("29/02/2026")).toBeNull();
  });

  it("parses YYYY-MM-DD at local midnight matching DD/MM/YYYY", () => {
    const iso = parseSheetDate("2026-06-05");
    const sheet = parseSheetDate("05/06/2026");
    expect(iso).not.toBeNull();
    expect(sheet).not.toBeNull();
    expect(iso?.getTime()).toBe(sheet?.getTime());
    expect(parseSheetDate("2026-02-31")).toBeNull();
  });

  it("returns null for garbage, bare numbers, and invalid slash dates", () => {
    expect(parseSheetDate("")).toBeNull();
    expect(parseSheetDate("   ")).toBeNull();
    expect(parseSheetDate("not a date")).toBeNull();
    expect(parseSheetDate("05/13/2026")).toBeNull();
    expect(parseSheetDate("2026")).toBeNull();
    expect(parseSheetDate("2026-02-30")).toBeNull();
    expect(parseSheetDate("2026-02-30T10:00:00Z")).toBeNull();
  });

  it("handles tab-delimited time suffixes", () => {
    const d = parseSheetDate("15/03/2026\t10:00:00");
    expect(d).not.toBeNull();
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(2);
    expect(d?.getDate()).toBe(15);
  });
});
