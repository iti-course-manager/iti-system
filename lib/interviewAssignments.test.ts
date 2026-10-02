import { describe, expect, it } from "vitest";
import { getAssignmentsForInstructor } from "@/lib/interviewAssignments";
import type { InterviewAssignment } from "@/lib/interviewAssignments";

const ASSIGNMENTS: InterviewAssignment[] = [
  {
    id: "a1",
    course: "Python Level 2",
    startDate: "02/05/2026",
    endDate: "08/06/2026",
    university: "",
    faculty: "",
    instructors: ["hani@example.com", "HANA.Other@Example.com"],
    createdBy: "admin@iti.local",
    createdAt: "2026-09-01",
    rowNumber: 2,
  },
  {
    id: "a2",
    course: "Python Level 1",
    startDate: "",
    endDate: "",
    university: "Port Said University",
    faculty: "",
    instructors: ["someone.else@example.com"],
    createdBy: "admin@iti.local",
    createdAt: "2026-09-01",
    rowNumber: 3,
  },
];

describe("getAssignmentsForInstructor", () => {
  it("matches emails case-insensitively", () => {
    const mine = getAssignmentsForInstructor(ASSIGNMENTS, "HANI@example.com");
    expect(mine.map((a) => a.id)).toEqual(["a1"]);
  });

  it("returns empty when the instructor has no assignments", () => {
    expect(getAssignmentsForInstructor(ASSIGNMENTS, "nobody@example.com")).toEqual([]);
    expect(getAssignmentsForInstructor([], "hani@example.com")).toEqual([]);
  });
});
