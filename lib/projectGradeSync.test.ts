import { describe, expect, it } from "vitest";
import {
  buildGradeMap,
  extractSpreadsheetId,
  isSyncablePhone,
  normalizeSyncPhone,
} from "@/lib/projectGradeSync";

describe("extractSpreadsheetId", () => {
  it("extracts the ID from a full Google Sheets URL", () => {
    expect(
      extractSpreadsheetId("https://docs.google.com/spreadsheets/d/1AbC-_xYz0123456789/edit#gid=0"),
    ).toBe("1AbC-_xYz0123456789");
  });

  it("extracts the ID from a share URL without /edit", () => {
    expect(
      extractSpreadsheetId("https://docs.google.com/spreadsheets/d/1AbC-_xYz0123456789"),
    ).toBe("1AbC-_xYz0123456789");
  });

  it("accepts a pasted raw spreadsheet ID", () => {
    expect(extractSpreadsheetId("1AbC-_xYz0123456789012345678901234567890123")).toBe(
      "1AbC-_xYz0123456789012345678901234567890123",
    );
  });

  it("rejects garbage input", () => {
    expect(() => extractSpreadsheetId("not a url")).toThrow(/invalid/i);
    expect(() => extractSpreadsheetId("")).toThrow(/invalid/i);
  });
});

describe("normalizeSyncPhone / isSyncablePhone", () => {
  it("strips spaces and dashes (012 11358038)", () => {
    expect(normalizeSyncPhone("012 11358038")).toBe("01211358038");
    expect(normalizeSyncPhone("012-1135-8038")).toBe("01211358038");
    expect(isSyncablePhone(normalizeSyncPhone("012 11358038"))).toBe(true);
  });

  it("normalizes +20 prefixes", () => {
    expect(normalizeSyncPhone("+201211358038")).toBe("01211358038");
  });

  it("keeps the leading apostrophe text-marker harmless", () => {
    expect(normalizeSyncPhone("'01211358038")).toBe("01211358038");
  });

  it("rejects non-01 numbers and short strings", () => {
    expect(isSyncablePhone(normalizeSyncPhone("Team A"))).toBe(false);
    expect(isSyncablePhone(normalizeSyncPhone(""))).toBe(false);
    expect(isSyncablePhone(normalizeSyncPhone("12345"))).toBe(false);
    expect(isSyncablePhone(normalizeSyncPhone("0221135803"))).toBe(false);
  });
});

// Mimics the grouped Evaluation Form layout: team sub-headers, empty rows,
// spaced/dashed phones, a blank total, and a non-numeric total.
const EXTERNAL_ROWS: string[][] = [
  ["Name", "Phone", "", "", "", "", "", "", "", "", "", "", "Total"],
  ["Team A", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["Ahmed", "012 11358038", "", "", "", "", "", "", "", "", "", "", "28"],
  ["Sara", "011-2345-6789", "", "", "", "", "", "", "", "", "", "", "25.5"],
  ["Omar", "+201001234567", "", "", "", "", "", "", "", "", "", "", "30"],
  ["Team B", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["Mona", "01598765432", "", "", "", "", "", "", "", "", "", "", ""],
  ["Karim", "01011112222", "", "", "", "", "", "", "", "", "", "", "absent"],
  ["Heba", "01211358038", "", "", "", "", "", "", "", "", "", "", "29"],
  ["Bad row", "02-1234", "", "", "", "", "", "", "", "", "", "", "20"],
];

describe("buildGradeMap", () => {
  it("extracts phone->grade pairs skipping headers, teams, and empty rows", () => {
    const { map } = buildGradeMap(EXTERNAL_ROWS);
    expect(map.get("01211358038")).toBe("29"); // later duplicate wins
    expect(map.get("01123456789")).toBe("25.5");
    expect(map.get("01001234567")).toBe("30");
    expect(map.size).toBe(3);
  });

  it("counts skipped rows (headers, teams, blanks, bad phones/grades)", () => {
    const { skipped } = buildGradeMap(EXTERNAL_ROWS);
    // header + Team A + empty + Team B + Mona (blank total)
    // + Karim (non-numeric total) + bad "02-1234" row
    expect(skipped).toBe(7);
  });

  it("preserves ordered entries for the unmatched report", () => {
    const { entries } = buildGradeMap(EXTERNAL_ROWS);
    const phones = entries.map((e) => e.phone);
    expect(phones).toContain("01211358038");
    expect(phones).toContain("01123456789");
    expect(phones).toContain("01001234567");
    // Duplicate phone reported once (last grade wins)
    expect(phones.filter((p) => p === "01211358038")).toHaveLength(1);
    expect(entries.find((e) => e.phone === "01211358038")?.grade).toBe("29");
  });

  it("handles ragged rows without throwing", () => {
    expect(() => buildGradeMap([[], ["x"], ["y", "01211358038"]])).not.toThrow();
  });
});
