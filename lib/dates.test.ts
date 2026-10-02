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

  it("falls back to native parsing for ISO strings", () => {
    expect(parseSheetDate("2026-06-05")?.getMonth()).toBe(5);
  });

  it("returns null for garbage", () => {
    expect(parseSheetDate("")).toBeNull();
    expect(parseSheetDate("not a date")).toBeNull();
  });
});
