import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_STATUSES,
  DEFAULT_ATTENDANCE,
  NOT_PRESENT,
  NOT_RECORDED,
  normalizeAttendance,
} from "@/lib/attendance";

describe("attendance vocabulary", () => {
  it("has exactly three statuses: Present / Excused / Not Present", () => {
    expect([...ATTENDANCE_STATUSES]).toEqual(["Present", "Excused", "Not Present"]);
  });

  it("defaults to Not Present; blank means not recorded", () => {
    expect(DEFAULT_ATTENDANCE).toBe(NOT_PRESENT);
    expect(NOT_PRESENT).toBe("Not Present");
    expect(NOT_RECORDED).toBe("");
  });
});

describe("normalizeAttendance", () => {
  it("canonicalizes the three statuses (case-insensitive, trimmed)", () => {
    expect(normalizeAttendance("Present")).toBe("Present");
    expect(normalizeAttendance(" present ")).toBe("Present");
    expect(normalizeAttendance("EXCUSED")).toBe("Excused");
    expect(normalizeAttendance("Not Present")).toBe("Not Present");
    expect(normalizeAttendance("not present")).toBe("Not Present");
  });

  it("maps legacy vocabulary: Absent -> Not Present, Attended -> Present", () => {
    expect(normalizeAttendance("Absent")).toBe("Not Present");
    expect(normalizeAttendance("absent")).toBe("Not Present");
    expect(normalizeAttendance("Attended")).toBe("Present");
  });

  it("blank/unrecorded stays blank (not recorded), never an absence", () => {
    expect(normalizeAttendance("")).toBe("");
    expect(normalizeAttendance("   ")).toBe("");
    expect(normalizeAttendance(null)).toBe("");
    expect(normalizeAttendance(undefined)).toBe("");
  });

  it("passes unknown values through trimmed (never silently an absence)", () => {
    expect(normalizeAttendance("Sick")).toBe("Sick");
  });
});
