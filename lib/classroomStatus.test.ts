import { describe, expect, it } from "vitest";
import { CLASSROOM_RULES, computeEffectiveTotal, getStudentStatus, isTaskMissing } from "@/lib/classroomStatus";

describe("getStudentStatus", () => {
  it("exposes the strict business thresholds", () => {
    expect(CLASSROOM_RULES.MAX_ABSENCES).toBe(2);
    expect(CLASSROOM_RULES.MAX_MISSING_TASKS).toBe(3);
    expect(CLASSROOM_RULES.QUIZ_PASS).toBe(10);
    expect(CLASSROOM_RULES.QUIZ_MAX).toBe(30);
  });

  it("marks Active when a fresh allocation has Day 1 Absent only", () => {
    expect(getStudentStatus({ absences: 1, missingTasks: 0, quiz: null })).toBe("Active");
  });

  it("disqualifies on 2+ absences", () => {
    expect(getStudentStatus({ absences: 2, missingTasks: 0, quiz: 25 })).toBe("Disqualified");
    expect(getStudentStatus({ absences: 3, missingTasks: 0, quiz: 30 })).toBe("Disqualified");
  });

  it("disqualifies on 3+ missing tasks even with perfect attendance and quiz", () => {
    expect(getStudentStatus({ absences: 0, missingTasks: 3, quiz: 30 })).toBe("Disqualified");
  });

  it("passes only with <=1 absence, <=2 missing tasks, and quiz > 10", () => {
    expect(getStudentStatus({ absences: 1, missingTasks: 2, quiz: 11 })).toBe("Pass");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 30 })).toBe("Pass");
  });

  it("stays Active only when the quiz is ungraded; a graded zero disqualifies", () => {
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: null })).toBe("Active");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 0 })).toBe("Disqualified");
  });

  it("disqualifies a graded quiz below a custom minimum", () => {
    expect(
      getStudentStatus(
        { absences: 0, missingTasks: 0, quiz: 9 },
        { maxAbsences: 2, maxMissedTasks: 3, quizMin: 10, projectMin: 0 },
      ),
    ).toBe("Disqualified");
    expect(
      getStudentStatus(
        { absences: 0, missingTasks: 0, quiz: 10 },
        { maxAbsences: 2, maxMissedTasks: 3, quizMin: 10, projectMin: 0 },
      ),
    ).toBe("Pass");
  });

  it("applies custom absence/task bars", () => {
    const rules = { maxAbsences: 3, maxMissedTasks: 4, quizMin: 10, projectMin: 0 };
    expect(getStudentStatus({ absences: 2, missingTasks: 3, quiz: 20 }, rules)).toBe("Pass");
    expect(getStudentStatus({ absences: 3, missingTasks: 0, quiz: 20 }, rules)).toBe("Disqualified");
    expect(getStudentStatus({ absences: 0, missingTasks: 4, quiz: 20 }, rules)).toBe("Disqualified");
  });

  it("gates on the project minimum only when set and graded", () => {
    const rules = { maxAbsences: 2, maxMissedTasks: 3, quizMin: 10, projectMin: 50 };
    // Blank project stays pending, never auto-disqualifies.
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 20, project: null }, rules)).toBe("Active");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 20, project: 49 }, rules)).toBe("Disqualified");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 20, project: 50 }, rules)).toBe("Pass");
    // Disabled gate (projectMin 0) ignores the project entirely.
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 20, project: 0 })).toBe("Pass");
  });

  it("stays Active when attendance/tasks slip but stay under the bars", () => {
    expect(getStudentStatus({ absences: 1, missingTasks: 2, quiz: null })).toBe("Active");
  });

  it("supports quizMin <= 0 while still gating on projectMin and never auto-passes with all gates disabled", () => {
    expect(
      getStudentStatus(
        { absences: 0, missingTasks: 0, quiz: null, project: 25 },
        { maxAbsences: 2, maxMissedTasks: 3, quizMin: 0, projectMin: 20 },
      ),
    ).toBe("Pass");
    expect(
      getStudentStatus(
        { absences: 0, missingTasks: 0, quiz: null, project: null },
        { maxAbsences: 2, maxMissedTasks: 3, quizMin: 0, projectMin: 0, minTotal: 0 },
      ),
    ).toBe("Active");
  });

  it("prefers Disqualified when both bars are crossed", () => {
    expect(getStudentStatus({ absences: 5, missingTasks: 5, quiz: 30 })).toBe("Disqualified");
  });
});

describe("isTaskMissing", () => {
  it("treats empty, 0, and Unclaimed as missing", () => {
    expect(isTaskMissing("")).toBe(true);
    expect(isTaskMissing("0")).toBe(true);
    expect(isTaskMissing("Unclaimed")).toBe(true);
    expect(isTaskMissing("unclaimed")).toBe(true);
    expect(isTaskMissing(null)).toBe(true);
  });

  it("treats Submitted and scores as done", () => {
    expect(isTaskMissing("Submitted")).toBe(false);
    expect(isTaskMissing("8")).toBe(false);
    expect(isTaskMissing("10")).toBe(false);
  });
});

describe("computeEffectiveTotal", () => {
  it("returns null when a required component is ungraded", () => {
    expect(
      computeEffectiveTotal({ quiz: null, project: 50, total: 50 }, { quizMin: 10, projectMin: 0, minTotal: 0 }),
    ).toBeNull();
    expect(
      computeEffectiveTotal({ quiz: 20, project: null, total: 20 }, { quizMin: 0, projectMin: 20, minTotal: 0 }),
    ).toBeNull();
    expect(
      computeEffectiveTotal({ quiz: 20, project: null, total: 20 }, { quizMin: 0, projectMin: 0, minTotal: 0 }),
    ).toBeNull();
  });

  it("returns null on Day 1 when both quiz and project are ungraded even if minTotal > 0", () => {
    expect(
      computeEffectiveTotal({ quiz: null, project: null, total: 2 }, { quizMin: 0, projectMin: 0, minTotal: 60 }),
    ).toBeNull();
  });

  it("returns total when required components are graded or minTotal gate is enabled", () => {
    expect(
      computeEffectiveTotal({ quiz: 20, project: 50, total: 70 }, { quizMin: 10, projectMin: 20, minTotal: 60 }),
    ).toBe(70);
    expect(
      computeEffectiveTotal({ quiz: 20, project: null, total: 20 }, { quizMin: 0, projectMin: 0, minTotal: 60 }),
    ).toBe(20);
  });
});
