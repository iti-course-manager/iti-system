import { describe, expect, it } from "vitest";
import { CLASSROOM_RULES, getStudentStatus } from "@/lib/classroomStatus";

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

  it("stays Active when the quiz bar is not cleared", () => {
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 10 })).toBe("Active");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 0 })).toBe("Active");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: null })).toBe("Active");
  });

  it("stays Active when attendance/tasks slip but stay under the bars", () => {
    expect(getStudentStatus({ absences: 1, missingTasks: 2, quiz: 9 })).toBe("Active");
  });

  it("prefers Disqualified when both bars are crossed", () => {
    expect(getStudentStatus({ absences: 5, missingTasks: 5, quiz: 30 })).toBe("Disqualified");
  });
});
