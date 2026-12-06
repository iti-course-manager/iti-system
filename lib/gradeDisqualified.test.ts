import { describe, expect, it } from "vitest";
import { gradeDisqualified } from "@/lib/roundData";
import { DEFAULT_ROUND_SETTINGS, type RoundSettings } from "@/lib/roundSettings";

const clean = { absences: 0, missingTasks: 0, quiz: 30, project: 100, total: 50 };
const rules = (over: Partial<RoundSettings> = {}): RoundSettings => ({ ...DEFAULT_ROUND_SETTINGS, ...over });

describe("gradeDisqualified — P7 known bug #37 (grades full 5-gate from RoundSettings)", () => {
  it("defaults: nothing disqualified when clean", () => {
    expect(gradeDisqualified(clean, rules())).toBe(false);
  });

  it("applies maxAbsences + maxMissedTasks", () => {
    expect(gradeDisqualified({ ...clean, absences: 2 }, rules())).toBe(true);
    expect(gradeDisqualified({ ...clean, missingTasks: 3 }, rules())).toBe(true);
    expect(gradeDisqualified({ ...clean, absences: 5 }, rules({ maxAbsences: 99, maxMissedTasks: 99, quizMin: 0 }))).toBe(false);
  });

  it("applies quizMin from RoundSettings (grades bug #37)", () => {
    expect(gradeDisqualified({ ...clean, quiz: 9 }, rules({ quizMin: 10 }))).toBe(true);
    expect(gradeDisqualified({ ...clean, quiz: 10 }, rules({ quizMin: 10 }))).toBe(false);
    expect(gradeDisqualified({ ...clean, quiz: 5 }, rules({ quizMin: 0 }))).toBe(false); // off
    expect(gradeDisqualified({ ...clean, quiz: null }, rules({ quizMin: 10 }))).toBe(false); // blank pending
  });

  it("applies projectMin from RoundSettings (grades bug #37)", () => {
    expect(gradeDisqualified({ ...clean, project: 49 }, rules({ projectMin: 50 }))).toBe(true);
    expect(gradeDisqualified({ ...clean, project: 50 }, rules({ projectMin: 50 }))).toBe(false);
    expect(gradeDisqualified({ ...clean, project: 0 }, rules({ projectMin: 0 }))).toBe(false);
    expect(gradeDisqualified({ ...clean, project: null }, rules({ projectMin: 50 }))).toBe(false); // blank pending
  });

  it("applies minTotal from RoundSettings (grades bug #37)", () => {
    expect(gradeDisqualified({ ...clean, total: 39 }, rules({ minTotal: 40 }))).toBe(true);
    expect(gradeDisqualified({ ...clean, total: 40 }, rules({ minTotal: 40 }))).toBe(false);
    expect(gradeDisqualified({ ...clean, total: 10 }, rules({ minTotal: 0 }))).toBe(false); // off
  });
});
