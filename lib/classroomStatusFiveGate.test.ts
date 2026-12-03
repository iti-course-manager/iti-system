import { describe, expect, it } from "vitest";
import { getStudentStatus, isAbsence } from "@/lib/classroomStatus";

const clean = { absences: 0, missingTasks: 0, quiz: 30, project: 100, total: 50 };

describe("attendance vocabulary in isAbsence", () => {
  it("counts Not Present AND legacy Absent as absences", () => {
    expect(isAbsence("Not Present")).toBe(true);
    expect(isAbsence("not present")).toBe(true);
    expect(isAbsence(" Not Present ")).toBe(true);
    expect(isAbsence("Absent")).toBe(true);
    expect(isAbsence("absent")).toBe(true);
  });

  it("Present / Excused / blank / unrecorded are NOT absences", () => {
    expect(isAbsence("Present")).toBe(false);
    expect(isAbsence("present")).toBe(false);
    expect(isAbsence("Excused")).toBe(false);
    expect(isAbsence("excused")).toBe(false);
    expect(isAbsence("")).toBe(false);
    expect(isAbsence("   ")).toBe(false);
    expect(isAbsence(null)).toBe(false);
    expect(isAbsence(undefined)).toBe(false);
  });
});

describe("classroomStatus 5-gate: min Total", () => {
  const rules = { maxAbsences: 2, maxMissedTasks: 3, quizMin: 10, projectMin: 0, minTotal: 40 };

  it("minTotal = 0 disables the gate", () => {
    expect(getStudentStatus({ ...clean, total: 0 }, { ...rules, minTotal: 0 })).toBe("Pass");
  });

  it("Disqualified when a known total is below minTotal", () => {
    expect(getStudentStatus({ ...clean, total: 39 }, rules)).toBe("Disqualified");
    expect(getStudentStatus({ ...clean, total: 39.99 }, rules)).toBe("Disqualified");
  });

  it("total exactly at minTotal passes the gate", () => {
    expect(getStudentStatus({ ...clean, total: 40 }, rules)).toBe("Pass");
    expect(getStudentStatus({ ...clean, total: 41 }, rules)).toBe("Pass");
  });

  it("unknown total is not disqualified for total, but cannot Pass when minTotal > 0", () => {
    expect(getStudentStatus({ ...clean, total: null }, rules)).toBe("Active");
    expect(getStudentStatus({ absences: 0, missingTasks: 0, quiz: 30, project: 100 }, rules)).toBe("Active");
  });

  it("all other gates still apply alongside minTotal", () => {
    expect(getStudentStatus({ ...clean, absences: 2, total: 100 }, rules)).toBe("Disqualified");
    expect(getStudentStatus({ ...clean, missingTasks: 3, total: 100 }, rules)).toBe("Disqualified");
    expect(getStudentStatus({ ...clean, quiz: 9, total: 100 }, rules)).toBe("Disqualified");
  });
});
