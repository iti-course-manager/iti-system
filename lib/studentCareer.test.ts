import { describe, expect, it } from "vitest";
import {
  buildStudentCareer,
  normalizeCareerPhone,
  type CareerApplication,
  type CareerEnrollment,
} from "@/lib/studentCareer";

describe("normalizeCareerPhone", () => {
  it("strips spaces, dashes, and +20 prefixes", () => {
    expect(normalizeCareerPhone("0101 234 5678")).toBe("01012345678");
    expect(normalizeCareerPhone("+20 101-234-5678")).toBe("01012345678");
    expect(normalizeCareerPhone("00201012345678")).toBe("01012345678");
  });

  it("strips sheet text markers and junk", () => {
    expect(normalizeCareerPhone("'01012345678")).toBe("01012345678");
    expect(normalizeCareerPhone(" 01012345678 ")).toBe("01012345678");
  });

  it("returns empty for blank or non-numeric input", () => {
    expect(normalizeCareerPhone("")).toBe("");
    expect(normalizeCareerPhone("Unknown")).toBe("");
    expect(normalizeCareerPhone(undefined)).toBe("");
  });
});

const app = (over: Partial<CareerApplication> = {}): CareerApplication => ({
  rowNumber: 2,
  timestamp: "01/09/2026",
  name: "Ahmed Samy",
  phone: "01012345678",
  email: "",
  nationalId: "",
  university: "Cairo Univ",
  faculty: "Engineering",
  course: "Python L1",
  interviewStatus: "",
  round: "",
  finalStatus: "",
  ...over,
});

const enr = (over: Partial<CareerEnrollment> = {}): CareerEnrollment => ({
  round: "Python L1 R1",
  course: "Python L1",
  status: "Pass",
  presentDays: 4,
  totalDays: 5,
  attendance: { "day 1": "Present" },
  tasks: { "task 1": "10" },
  projectGrade: "18",
  quizGrade: "25",
  bonusPoints: "2",
  total: "88",
  finalStatus: "",
  finalized: false,
  ...over,
});

describe("buildStudentCareer", () => {
  it("assembles identity, applications, and enrollments with summary", () => {
    const career = buildStudentCareer({
      phone: "01012345678",
      displayName: "Ahmed Samy",
      applications: [
        app({ timestamp: "01/09/2026", interviewStatus: "Pass", round: "Python L1 R1" }),
        app({ rowNumber: 9, timestamp: "15/01/2026", course: "Web Basics", interviewStatus: "Reject" }),
      ],
      enrollments: [enr()],
      canViewContact: true,
    });
    expect(career.phone).toBe("01012345678");
    expect(career.applications).toHaveLength(2);
    expect(career.enrollments).toHaveLength(1);
    expect(career.summary.applicationCount).toBe(2);
    expect(career.summary.roundCount).toBe(1);
    expect(career.summary.interviewPasses).toBe(1);
  });

  it("sorts applications newest-first, blanks last", () => {
    const career = buildStudentCareer({
      phone: "01",
      displayName: "X",
      applications: [app({ timestamp: "" }), app({ timestamp: "15/01/2026" }), app({ timestamp: "01/09/2026" })],
      enrollments: [],
      canViewContact: true,
    });
    expect(career.applications.map((a) => a.timestamp)).toEqual(["01/09/2026", "15/01/2026", ""]);
  });

  it("redacts contact fields when the viewer may not see them", () => {
    const career = buildStudentCareer({
      phone: "01012345678",
      displayName: "Ahmed Samy",
      applications: [app({ email: "a@x.com", nationalId: "29801011234567" })],
      enrollments: [],
      canViewContact: false,
    });
    expect(career.phone).toBe("");
    expect(career.applications[0]?.email).toBe("");
    expect(career.applications[0]?.nationalId).toBe("");
    expect(career.applications[0]?.name).toBe("Ahmed Samy");
  });

  it("counts course passes from enrollment statuses", () => {
    const career = buildStudentCareer({
      phone: "01",
      displayName: "X",
      applications: [],
      enrollments: [enr({ status: "Pass" }), enr({ round: "R2", status: "Disqualified" })],
      canViewContact: true,
    });
    expect(career.summary.coursePasses).toBe(1);
  });
});
