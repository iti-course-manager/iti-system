import { describe, expect, it } from "vitest";
import {
  buildExamAttemptRow,
  examVerdict,
  isDuplicateAttempt,
  manualVerdict,
  parseExamAttemptRow,
  type ExamAttempt,
} from "@/lib/examAttempts";

const attempt: ExamAttempt = {
  attemptId: "attempt-1",
  quizId: "quiz-1",
  version: 2,
  course: "Python",
  applicantName: "Student",
  phone: "01012345678",
  nationalId: "30001011234567",
  mode: "auto",
  status: "graded",
  startedAt: "2026-01-01T10:00:00.000Z",
  deadlineAt: "2026-01-01T11:00:00.000Z",
  submittedAt: "2026-01-01T10:45:00.000Z",
  score: 18,
  maxScore: 25,
  passMark: 15,
  passed: true,
  gradedBy: "system",
  gradedAt: "2026-01-01T10:45:01.000Z",
  notes: "",
  answersJson: "[]",
};

describe("parseExamAttemptRow", () => {
  it("round-trips a built row", () => {
    const parsed = parseExamAttemptRow(buildExamAttemptRow(attempt).map(String));
    expect(parsed).toEqual(attempt);
  });

  it("defaults unknown mode/status and a missing version", () => {
    const parsed = parseExamAttemptRow([
      "attempt-9",
      "quiz-1",
      "",
      "Python",
      "S",
      "01012345678",
      "30001011234567",
      "weird",
      "weird",
    ]);
    expect(parsed?.mode).toBe("auto");
    expect(parsed?.status).toBe("submitted");
    expect(parsed?.version).toBe(1);
  });

  it("returns null without an attempt id", () => {
    expect(parseExamAttemptRow(["", "quiz-1"])).toBeNull();
  });
});

describe("verdicts", () => {
  it("maps pass/fail to Approved/Rejected", () => {
    expect(examVerdict(true)).toBe("Approved");
    expect(examVerdict(false)).toBe("Rejected");
  });

  it("accepts an explicit manual override", () => {
    expect(manualVerdict(false, "Approved")).toBe("Approved");
    expect(manualVerdict(true, "Rejected")).toBe("Rejected");
    expect(manualVerdict(true, "")).toBe("Approved");
    expect(manualVerdict(false, null)).toBe("Rejected");
  });
});

describe("isDuplicateAttempt", () => {
  it("detects the same attempt id", () => {
    expect(isDuplicateAttempt({ attemptId: "a" }, "a")).toBe(true);
    expect(isDuplicateAttempt({ attemptId: "a" }, "b")).toBe(false);
    expect(isDuplicateAttempt(null, "a")).toBe(false);
  });
});
