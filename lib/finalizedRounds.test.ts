import { describe, expect, it } from "vitest";
import { parseFinalizedRows } from "@/lib/finalizedRounds";
import {
  isRoundFinalized,
  type FinalizedRound,
} from "@/lib/finalized";

const ROWS = [
  ["Round", "FinalizedAt", "FinalizedBy", "WeightsJSON"],
  [
    "Python R1",
    "2026-09-01",
    "admin@iti.local",
    JSON.stringify({
      attendanceWeight: 10,
      tasksMultiplier: 1.5,
      projectMultiplier: 2,
      quizMultiplier: 1,
      bonusMultiplier: 2,
    }),
  ],
  ["Broken Row", "", "", "not-json{{{"],
  ["", "", "", ""],
];

describe("parseFinalizedRows", () => {
  it("parses rows with weights and 1-indexed row numbers", () => {
    const parsed = parseFinalizedRows(ROWS);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].round).toBe("Python R1");
    expect(parsed[0].rowNumber).toBe(2);
    expect(parsed[0].weights?.tasksMultiplier).toBe(1.5);
    expect(parsed[0].finalizedBy).toBe("admin@iti.local");
  });

  it("nulls invalid weights but keeps the row finalized", () => {
    const parsed = parseFinalizedRows(ROWS);
    expect(parsed[1].round).toBe("Broken Row");
    expect(parsed[1].weights).toBeNull();
  });

  it("returns empty for header-only or empty input", () => {
    expect(parseFinalizedRows([["Round", "FinalizedAt"]])).toEqual([]);
    expect(parseFinalizedRows([])).toEqual([]);
  });
});

describe("isRoundFinalized", () => {
  const rounds = parseFinalizedRows(ROWS);
  it("matches by exact round title", () => {
    expect(isRoundFinalized(rounds, "Python R1")).toBe(true);
    expect(isRoundFinalized(rounds, "python r1")).toBe(false);
    expect(isRoundFinalized(rounds, "Other")).toBe(false);
    expect(isRoundFinalized([] as FinalizedRound[], "Python R1")).toBe(false);
  });
});
