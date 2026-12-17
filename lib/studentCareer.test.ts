import { describe, expect, it } from "vitest";
import {
  buildStudentCareer,
  matchStudentCareer,
  normalizeCareerNationalId,
  normalizeCareerPhone,
  type CareerApplication,
  type CareerEnrollment,
} from "@/lib/studentCareer";
import type { Certificate } from "@/lib/certificates";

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

  it("derives personal data from a structurally valid National ID", () => {
    const career = buildStudentCareer({
      nationalId: "29801011234567",
      phone: "01012345678",
      displayName: "Ahmed Samy",
      applications: [
        app({ interviewStatus: "Approved" }),
        app({ rowNumber: 9, course: "Web Basics", interviewStatus: "Reject" }),
      ],
      enrollments: [
        enr({ status: "Pass", finalized: true }),
        enr({ round: "R2", status: "Disqualified", finalized: true }),
      ],
      certificates: [cert()],
      canViewContact: true,
    });
    expect(career.nationalId).toBe("29801011234567");
    expect(career.personal).toEqual({
      birthdate: "1 Jan 1998",
      gender: "Female",
      governorate: "Dakahlia",
    });
    expect(career.summary.interviewApprovals).toBe(1);
    expect(career.summary.interviewRejections).toBe(1);
    expect(career.summary.certificateCount).toBe(1);
    expect(career.summary.courseFails).toBe(1);
  });

  it("never leaks identity keys or personal data to contact-restricted viewers", () => {
    const career = buildStudentCareer({
      nationalId: "29801011234567",
      phone: "01012345678",
      displayName: "Ahmed Samy",
      applications: [app({ nationalId: "29801011234567", phone: "01012345678" })],
      enrollments: [enr({ nationalId: "29801011234567", phone: "01012345678" })],
      certificates: [cert({ nationalId: "29801011234567" })],
      canViewContact: false,
    });
    expect(career.nationalId).toBe("");
    expect(career.personal).toBeNull();
    expect(career.certificates[0]?.nationalId).toBe("");
    expect(career.applications[0]?.nationalId).toBe("");
    // Enrollment rows never carry identity keys to the client, even for admins.
    expect(career.enrollments[0]?.nationalId).toBeUndefined();
    expect(career.enrollments[0]?.phone).toBeUndefined();
  });

  it("carries identity conflicts and the incomplete flag into the career", () => {
    const career = buildStudentCareer({
      phone: "01012345678",
      displayName: "Ahmed Samy",
      applications: [app()],
      enrollments: [enr()],
      conflicts: [
        {
          kind: "multiple-ids",
          message: "Multiple National IDs share this phone number; identity was not merged.",
        },
      ],
      identityIncomplete: true,
      canViewContact: true,
    });
    expect(career.conflicts).toHaveLength(1);
    expect(career.conflicts[0]?.kind).toBe("multiple-ids");
    expect(career.identityIncomplete).toBe(true);
  });

  it("marks the career identity-complete when a valid ID resolves it", () => {
    const career = buildStudentCareer({
      nationalId: "29801011234567",
      phone: "01012345678",
      displayName: "Ahmed Samy",
      applications: [app()],
      enrollments: [enr()],
      canViewContact: true,
    });
    expect(career.identityIncomplete).toBe(false);
    expect(career.conflicts).toEqual([]);
  });
});

const cert = (over: Partial<Certificate> = {}): Certificate => ({
  certificateId: "CERT-Python-L1-R1-4567",
  nationalId: "29801011234567",
  studentName: "Ahmed Samy",
  course: "Python L1",
  round: "R1",
  total: "88",
  result: "Pass",
  issuedAt: "2026-12-03T00:00:00.000Z",
  issuedBy: "admin@iti.local",
  status: "issued",
  templateVersion: "1",
  ...over,
});

describe("normalizeCareerNationalId", () => {
  it("strips sheet text markers, spaces, and dashes", () => {
    expect(normalizeCareerNationalId("'29801011234567")).toBe("29801011234567");
    expect(normalizeCareerNationalId("298 0101 1234 567")).toBe("29801011234567");
    expect(normalizeCareerNationalId("298-0101-1234-567")).toBe("29801011234567");
  });

  it("returns empty for blank or non-numeric input", () => {
    expect(normalizeCareerNationalId("")).toBe("");
    expect(normalizeCareerNationalId(undefined)).toBe("");
    expect(normalizeCareerNationalId("Unknown")).toBe("");
  });
});

describe("matchStudentCareer", () => {
  const idA = "29801011234567";
  const idB = "29901011234561";

  it("matches by National ID first and ignores phone matches with another ID", () => {
    const applications = [
      app({ rowNumber: 2, nationalId: idA, phone: "01011111111" }),
      app({ rowNumber: 3, nationalId: idA, phone: "01022222222" }),
      app({ rowNumber: 4, nationalId: idB, phone: "01011111111" }),
    ];
    const enrollments = [
      enr({ round: "R1", nationalId: idA, phone: "01099999999" }),
      enr({ round: "R2", nationalId: "", phone: "01011111111" }),
      enr({ round: "R3", nationalId: idB, phone: "01011111111" }),
    ];

    const match = matchStudentCareer({
      nationalId: idA,
      phone: "01011111111",
      applications,
      enrollments,
    });

    expect(match.matchedBy).toBe("national-id");
    expect(match.nationalId).toBe(idA);
    expect(match.applications.map((a) => a.rowNumber)).toEqual([2, 3]);
    // R2 has no ID, so the row falls back to the resolved phone.
    expect(match.enrollments.map((e) => e.round)).toEqual(["R1", "R2"]);
    expect(match.conflicts.map((c) => c.kind)).toContain("id-phone-mismatch");
  });

  it("falls back to phone when the ID matches nothing", () => {
    const match = matchStudentCareer({
      nationalId: "20000000000000",
      phone: "01011111111",
      applications: [
        app({ rowNumber: 2, nationalId: idA, phone: "01011111111" }),
        app({ rowNumber: 3, nationalId: idA, phone: "01022222222" }),
      ],
      enrollments: [enr({ round: "R1", nationalId: idA, phone: "01011111111" })],
    });

    expect(match.matchedBy).toBe("phone");
    expect(match.nationalId).toBe(idA);
    expect(match.applications.map((a) => a.rowNumber)).toEqual([2]);
    expect(match.enrollments.map((e) => e.round)).toEqual(["R1"]);
  });

  it("flags duplicate IDs behind one phone instead of merging them", () => {
    const match = matchStudentCareer({
      phone: "01011111111",
      applications: [
        app({ rowNumber: 2, nationalId: idA, phone: "01011111111" }),
        app({ rowNumber: 3, nationalId: idB, phone: "01011111111" }),
      ],
      enrollments: [],
    });

    expect(match.matchedBy).toBe("phone");
    expect(match.nationalId).toBe("");
    expect(match.conflicts.map((c) => c.kind)).toContain("multiple-ids");
  });

  it("marks a career without any National ID as identity-incomplete", () => {
    const match = matchStudentCareer({
      phone: "01011111111",
      applications: [app({ nationalId: "", phone: "01011111111" })],
      enrollments: [enr({ nationalId: "", phone: "01011111111" })],
    });

    expect(match.nationalId).toBe("");
    expect(match.identityIncomplete).toBe(true);
    expect(match.applications).toHaveLength(1);
    expect(match.enrollments).toHaveLength(1);
  });

  it("backfills phone and includes un-ID'd enrollments when navigating by National ID without phone", () => {
    const match = matchStudentCareer({
      nationalId: idA,
      phone: "",
      applications: [app({ rowNumber: 2, nationalId: idA, phone: "01011111111" })],
      enrollments: [enr({ round: "R-Legacy", nationalId: "", phone: "01011111111" })],
    });

    expect(match.matchedBy).toBe("national-id");
    expect(match.phone).toBe("01011111111");
    expect(match.enrollments.map((e) => e.round)).toEqual(["R-Legacy"]);
    expect(match.conflicts).toEqual([]);
  });

  it("flags id-phone-mismatch when National ID lookup with empty phone sees conflicting row phones", () => {
    const match = matchStudentCareer({
      nationalId: idA,
      phone: "",
      applications: [
        app({ rowNumber: 2, nationalId: idA, phone: "01011111111" }),
        app({ rowNumber: 3, nationalId: idA, phone: "01022222222" }),
      ],
      enrollments: [enr({ round: "R-Legacy", nationalId: "", phone: "01011111111" })],
    });

    expect(match.matchedBy).toBe("national-id");
    expect(match.phone).toBe("01011111111");
    expect(match.enrollments).toEqual([]);
    expect(match.conflicts.map((c) => c.kind)).toContain("id-phone-mismatch");
  });
});
