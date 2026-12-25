import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROUND_SETTINGS,
  validateRoundSettings,
  type RoundSettings,
} from "@/lib/roundSettings";

describe("DEFAULT_ROUND_SETTINGS", () => {
  it("preserves the legacy hardcoded behavior", () => {
    expect(DEFAULT_ROUND_SETTINGS).toEqual({
      taskMode: "numeric",
      taskMax: 10,
      maxAbsences: 2,
      maxMissedTasks: 3,
      quizMax: 30,
      quizMin: 10,
      projectMax: 100,
      projectMin: 0,
      minTotal: 0,
      scheduleTime: "",
      hall: "",
    });
  });
});

describe("validateRoundSettings", () => {
  const good: RoundSettings = { ...DEFAULT_ROUND_SETTINGS };

  it("accepts the defaults and a full custom set", () => {
    expect(validateRoundSettings(good).valid).toBe(true);
    expect(
      validateRoundSettings({
        taskMode: "binary",
        taskMax: 5,
        maxAbsences: 3,
        maxMissedTasks: 4,
        quizMax: 20,
        quizMin: 10,
        projectMax: 50,
        projectMin: 25,
      }).valid,
    ).toBe(true);
  });

  it("rejects non-integer numerics instead of silently defaulting", () => {
    expect(validateRoundSettings({ ...good, taskMax: "abc" }).valid).toBe(false);
    expect(validateRoundSettings({ ...good, quizMin: 2.5 }).valid).toBe(false);
  });

  it("rejects bad task modes and non-positive maxima", () => {
    expect(validateRoundSettings({ ...good, taskMode: "bogus" }).valid).toBe(false);
    expect(validateRoundSettings({ ...good, taskMax: 0 }).valid).toBe(false);
    expect(validateRoundSettings({ ...good, quizMax: -5 }).valid).toBe(false);
  });

  it("rejects minima above their maxima", () => {
    expect(validateRoundSettings({ ...good, quizMin: 31 }).valid).toBe(false);
    expect(validateRoundSettings({ ...good, projectMin: 101 }).valid).toBe(false);
  });

  it("rejects non-positive absence/task bars and non-objects", () => {
    expect(validateRoundSettings({ ...good, maxAbsences: 0 }).valid).toBe(false);
    expect(validateRoundSettings({ ...good, maxMissedTasks: -1 }).valid).toBe(false);
    expect(validateRoundSettings(null).valid).toBe(false);
    expect(validateRoundSettings("x").valid).toBe(false);
  });

  it("normalizes a partial input onto the defaults", () => {
    const result = validateRoundSettings({ maxAbsences: 4 });
    expect(result.valid).toBe(true);
    if (!result.valid) throw new Error("expected valid settings");
    expect(result.settings).toEqual({ ...DEFAULT_ROUND_SETTINGS, maxAbsences: 4 });
  });
});

describe("minTotal", () => {
  const good: RoundSettings = { ...DEFAULT_ROUND_SETTINGS };

  it("defaults minTotal to 0 (disabled) when missing", () => {
    const result = validateRoundSettings({ ...good, minTotal: undefined });
    expect(result.valid).toBe(true);
    if (!result.valid) throw new Error("expected valid settings");
    expect(result.settings.minTotal).toBe(0);
  });

  it("accepts minTotal 0 (disabled gate)", () => {
    expect(validateRoundSettings({ ...good, minTotal: 0 }).valid).toBe(true);
  });

  it("accepts minTotal within achievable range", () => {
    expect(validateRoundSettings({ ...good, minTotal: 50 }).valid).toBe(true);
    expect(validateRoundSettings({ ...good, minTotal: 100 }).valid).toBe(true);
  });

  it("rejects negative minTotal", () => {
    expect(validateRoundSettings({ ...good, minTotal: -1 }).valid).toBe(false);
  });

  it("rejects non-integer minTotal", () => {
    expect(validateRoundSettings({ ...good, minTotal: 2.5 }).valid).toBe(false);
  });

  it("preserves minTotal through normalization", () => {
    const result = validateRoundSettings({ minTotal: 30 });
    expect(result.valid).toBe(true);
    if (!result.valid) throw new Error("expected valid settings");
    expect(result.settings.minTotal).toBe(30);
  });
});
