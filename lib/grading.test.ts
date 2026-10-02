import { describe, expect, it } from "vitest";
import {
  computeWeightedTotal,
  DEFAULT_WEIGHTS,
  validateWeights,
} from "@/lib/grading";

const COMPONENTS = {
  presentDays: 5,
  taskSum: 24,
  projectGrade: 30,
  examGrade: 40,
  bonus: 3,
};

describe("computeWeightedTotal", () => {
  it("reproduces the standard formula under default weights", () => {
    // 5*10 + 24*1 + 30*1 + 40*1 + 3*2 = 150
    expect(computeWeightedTotal(COMPONENTS, DEFAULT_WEIGHTS)).toBe(150);
  });

  it("applies custom multipliers", () => {
    const total = computeWeightedTotal(COMPONENTS, {
      attendanceWeight: 5,
      tasksMultiplier: 1.5,
      projectMultiplier: 2,
      quizMultiplier: 2,
      bonusMultiplier: 1,
    });
    // 25 + 36 + 60 + 80 + 3 = 204
    expect(total).toBe(204);
  });

  it("treats non-numeric input as zero", () => {
    expect(
      computeWeightedTotal(
        { presentDays: NaN, taskSum: 24, projectGrade: 30, examGrade: 40, bonus: 3 },
        DEFAULT_WEIGHTS,
      ),
    ).toBe(100);
  });

  it("rounds float dust to 2dp", () => {
    const total = computeWeightedTotal(
      { presentDays: 1, taskSum: 0.1, projectGrade: 0.2, examGrade: 0, bonus: 0 },
      { ...DEFAULT_WEIGHTS, attendanceWeight: 0 },
    );
    expect(total).toBe(0.3);
  });
});

describe("validateWeights", () => {
  it("accepts sane weights incl. boundaries", () => {
    const res = validateWeights({
      attendanceWeight: 10,
      tasksMultiplier: 1.5,
      projectMultiplier: 2,
      quizMultiplier: 0,
      bonusMultiplier: 10,
    });
    expect(res.valid).toBe(true);
    expect(res.weights?.tasksMultiplier).toBe(1.5);
  });

  it("rejects out-of-range and non-numeric values", () => {
    expect(validateWeights({ ...DEFAULT_WEIGHTS, attendanceWeight: -1 }).valid).toBe(false);
    expect(validateWeights({ ...DEFAULT_WEIGHTS, attendanceWeight: 101 }).valid).toBe(false);
    expect(validateWeights({ ...DEFAULT_WEIGHTS, tasksMultiplier: 11 }).valid).toBe(false);
    expect(validateWeights({ ...DEFAULT_WEIGHTS, bonusMultiplier: NaN }).valid).toBe(false);
    expect(validateWeights(null).valid).toBe(false);
    expect(validateWeights("nope").valid).toBe(false);
  });
});
