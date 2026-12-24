import { describe, expect, it } from "vitest";
import {
  buildQuizMap,
  evaluateQuiz,
  extractQuizSheetId,
  parseQuizScore,
} from "@/lib/quizScore";

describe("parseQuizScore", () => {
  it("parses 'score / max' strings", () => {
    expect(parseQuizScore("15 / 20")).toEqual({ score: 15, max: 20 });
    expect(parseQuizScore(" 5/20 ")).toEqual({ score: 5, max: 20 });
    expect(parseQuizScore("0 / 10")).toEqual({ score: 0, max: 10 });
  });

  it("rejects empty, garbage, and zero-max cells", () => {
    expect(parseQuizScore("")).toBeNull();
    expect(parseQuizScore(null)).toBeNull();
    expect(parseQuizScore(undefined)).toBeNull();
    expect(parseQuizScore("absent")).toBeNull();
    expect(parseQuizScore("15 / 0")).toBeNull();
    expect(parseQuizScore("15 / abc")).toBeNull();
    expect(parseQuizScore("15 / 20 / extra")).toBeNull();
    expect(parseQuizScore("/ 20")).toBeNull();
    expect(parseQuizScore("15 /")).toBeNull();
  });

  it("rejects bare numbers with no max to compare against", () => {
    expect(parseQuizScore(15)).toBeNull();
    expect(parseQuizScore("15")).toBeNull();
  });
});

describe("evaluateQuiz", () => {
  it("passes at exactly 50% and above", () => {
    expect(evaluateQuiz({ score: 10, max: 20 })).toBe("Pass");
    expect(evaluateQuiz({ score: 15, max: 20 })).toBe("Pass");
    expect(evaluateQuiz({ score: 9, max: 20 })).toBe("Reject");
    expect(evaluateQuiz({ score: 0, max: 10 })).toBe("Reject");
  });
});

describe("buildQuizMap", () => {
  it("maps col D phones to col B evaluations, later duplicates win", () => {
    const { map, skipped } = buildQuizMap([
      ["Timestamp", "Score", "Name", "Phone"],
      ["t", "5 / 20", "A", "01001234567"],
      ["t", "18 / 20", "A", "01001234567"],
      ["t", "12 / 20", "B", "01111234567"],
    ]);
    expect(skipped).toBe(1); // header row (non-numeric score)
    expect(map.get("01001234567")?.status).toBe("Pass");
    expect(map.get("01001234567")?.result).toEqual({ score: 18, max: 20 });
    expect(map.get("01111234567")?.status).toBe("Pass");
  });

  it("skips bad phones and bad scores, counting them", () => {
    const { map, skipped } = buildQuizMap([
      [],
      ["t", "15 / 20", "X", "not-a-phone"],
      ["t", "garbage", "Y", "01001234567"],
      ["t", "15 / 20", "Z", "01001234567"],
    ]);
    expect(skipped).toBe(3);
    expect(map.size).toBe(1);
    expect(map.get("01001234567")?.status).toBe("Pass");
  });

  it("normalizes messy phone formats before matching", () => {
    const { map } = buildQuizMap([["t", "10 / 20", "A", "0100 123-4567"]]);
    expect(map.has("01001234567")).toBe(true);
  });
});

describe("extractQuizSheetId", () => {
  it("extracts IDs from URLs and accepts raw IDs", () => {
    expect(
      extractQuizSheetId("https://docs.google.com/spreadsheets/d/abc123XYZ-_0000000000/edit"),
    ).toBe("abc123XYZ-_0000000000");
    expect(extractQuizSheetId("abc123XYZ-_0000000000")).toBe("abc123XYZ-_0000000000");
  });

  it("rejects empty and malformed input", () => {
    expect(() => extractQuizSheetId("")).toThrow();
    expect(() => extractQuizSheetId("not a url")).toThrow();
  });
});
