import { describe, expect, it } from "vitest";
import {
  buildTransferRow,
  carriedHeaders,
  cellsEqual,
  checkAllocatable,
  findRegistrationColumns,
  isAllocatableInterview,
  isRoundEmpty,
  normPhoneDigits,
  TRANSFER_CONFIRM_TOKEN,
} from "@/lib/roundMembership";

describe("allocation gates", () => {
  it("Interview must be Approved or Pass (case-insensitive)", () => {
    expect(isAllocatableInterview("Approved")).toBe(true);
    expect(isAllocatableInterview("approved")).toBe(true);
    expect(isAllocatableInterview("Pass")).toBe(true);
    expect(isAllocatableInterview(" PASS ")).toBe(true);
    expect(isAllocatableInterview("Reject")).toBe(false);
    expect(isAllocatableInterview("Waitlist")).toBe(false);
    expect(isAllocatableInterview("")).toBe(false);
    expect(isAllocatableInterview(null)).toBe(false);
  });

  it("Round must be empty", () => {
    expect(isRoundEmpty("")).toBe(true);
    expect(isRoundEmpty("   ")).toBe(true);
    expect(isRoundEmpty(null)).toBe(true);
    expect(isRoundEmpty("R1")).toBe(false);
  });

  it("checkAllocatable rejects wrong status / non-empty round / empty round name", () => {
    expect(checkAllocatable({ interview: "Approved", roundCell: "", roundName: "R1" })).toEqual({ ok: true });
    expect(checkAllocatable({ interview: "Pass", roundCell: "", roundName: "R1" })).toEqual({ ok: true });
    expect(checkAllocatable({ interview: "Reject", roundCell: "", roundName: "R1" }).ok).toBe(false);
    expect(checkAllocatable({ interview: "Approved", roundCell: "R2", roundName: "R1" }).ok).toBe(false);
    expect(checkAllocatable({ interview: "Approved", roundCell: "", roundName: "  " }).ok).toBe(false);
  });

  it("normPhoneDigits strips markers + non-digits", () => {
    expect(normPhoneDigits("'01012345678")).toBe("01012345678");
    expect(normPhoneDigits("+20 101 234 5678")).toBe("201012345678");
  });

  it("findRegistrationColumns resolves by header name", () => {
    const cols = findRegistrationColumns(["Timestamp", "Email", "Name", "Phone Number", "Interview", "Round"]);
    expect(cols.interviewIdx).toBe(4);
    expect(cols.roundIdx).toBe(5);
    expect(cols.phoneIdx).toBe(3);
  });
});

describe("confirm-with-copy", () => {
  it("token + structural cell equality", () => {
    expect(TRANSFER_CONFIRM_TOKEN).toBe("CONFIRM_TRANSFER");
    expect(cellsEqual(["a", "b", ""], ["a", "b"])).toBe(true);
    expect(cellsEqual(["a", " b "], ["a", "b"])).toBe(true);
    expect(cellsEqual(["a", "b"], ["a", "c"])).toBe(false);
    expect(cellsEqual(["a", "b", "x"], ["a", "b"])).toBe(false);
    expect(cellsEqual(null, [])).toBe(true);
  });
});

describe("buildTransferRow — carry every grade cell by header", () => {
  const srcHeaders = [
    ...Array.from({ length: 14 }, (_, i) => `c${i}`),
    "Day 1", "Day 2", "Task 1", "Bonus", "Project", "Quiz", "Quiz 1",
  ];
  const srcCells = [
    ...Array.from({ length: 14 }, (_, i) => `v${i}`),
    "Present", "Not Present", "8", "2", "90", "27", "mcq",
  ];
  // target has a superset incl. extra Day + same grade names + a Quiz 1
  const targetHeaders = [
    ...Array.from({ length: 14 }, (_, i) => `c${i}`),
    "Day 1", "Day 2", "Day 3", "Task 1", "Bonus", "Project", "Quiz", "Quiz 1",
  ];

  it("carries matching headers verbatim; missing targets empty; extra targets empty", () => {
    const row = buildTransferRow(srcHeaders, srcCells, targetHeaders);
    // base 14 verbatim
    expect(row.slice(0, 14)).toEqual(Array.from({ length: 14 }, (_, i) => `v${i}`));
    const idx = (h: string) => targetHeaders.indexOf(h) - 14 + 14; // absolute index
    expect(row[targetHeaders.indexOf("Day 1")]).toBe("Present");
    expect(row[targetHeaders.indexOf("Day 2")]).toBe("Not Present");
    expect(row[targetHeaders.indexOf("Day 3")]).toBe(""); // no source counterpart
    expect(row[targetHeaders.indexOf("Task 1")]).toBe("8");
    expect(row[targetHeaders.indexOf("Bonus")]).toBe("2");
    expect(row[targetHeaders.indexOf("Project")]).toBe("90");
    expect(row[targetHeaders.indexOf("Quiz")]).toBe("27");
    expect(row[targetHeaders.indexOf("Quiz 1")]).toBe("mcq");
    void idx;
  });

  it("nothing grade-related dropped when header exists in both", () => {
    const carried = carriedHeaders(srcHeaders, targetHeaders);
    expect(carried).toEqual(["day 1", "day 2", "task 1", "bonus", "project", "quiz", "quiz 1"]);
  });

  it("matches headers case-insensitively + trimmed", () => {
    const src = [...Array(14).fill("x"), " day 1 ", "BONUS"];
    const tgt = [...Array(14).fill("x"), "Day 1", "bonus"];
    const row = buildTransferRow(src, [...Array(14).fill("x"), "Present", "5"], tgt);
    expect(row[14]).toBe("Present");
    expect(row[15]).toBe("5");
  });
});
