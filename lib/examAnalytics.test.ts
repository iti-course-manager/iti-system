import { describe, expect, it } from "vitest";
import { computeCertificateAnalytics, computeExamAnalytics } from "./examAnalytics";

describe("computeExamAnalytics", () => {
  it("groups submitted/graded attempts by course+variant and computes pass rate and avg score pct", () => {
    const rows = computeExamAnalytics([
      { quizId: "q1", version: 1, course: "Flutter", status: "submitted", score: 80, maxScore: 100, passMark: 60, passed: true },
      { quizId: "q1", version: 1, course: "Flutter", status: "graded", score: 50, maxScore: 100, passMark: 60, passed: false },
      { quizId: "q2", version: 2, course: "Flutter", status: "submitted", score: 18, maxScore: 20, passMark: 10, passed: true },
      { quizId: "q1", version: 1, course: "React", status: "in_progress", score: 0, maxScore: 100, passMark: 60, passed: false },
      { quizId: "q3", version: 1, course: "React", status: "void", score: 0, maxScore: 100, passMark: 60, passed: false },
    ]);

    expect(rows).toEqual([
      { key: "Flutter__v1", course: "Flutter", variant: "v1", attempts: 2, passRate: 50, averageScore: 65 },
      { key: "Flutter__v2", course: "Flutter", variant: "v2", attempts: 1, passRate: 100, averageScore: 90 },
    ]);
  });

  it("handles zero maxScore safely", () => {
    const rows = computeExamAnalytics([
      { quizId: "q1", version: 1, course: "X", status: "submitted", score: 0, maxScore: 0, passMark: 0, passed: false },
    ]);
    expect(rows[0].averageScore).toBe(0);
  });

  it("excludes ungraded pending-review submitted attempts from scored metrics", () => {
    const rows = computeExamAnalytics([
      { quizId: "q1", version: 1, course: "Flutter", status: "graded", score: 80, maxScore: 100, passMark: 60, passed: true, gradedAt: "2026-01-01T00:00:00Z" },
      { quizId: "q1", version: 1, course: "Flutter", status: "submitted", score: 40, maxScore: 100, passMark: 60, passed: false, gradedAt: "" },
    ]);
    expect(rows).toEqual([
      { key: "Flutter__v1", course: "Flutter", variant: "v1", attempts: 1, passRate: 100, averageScore: 80 },
    ]);
  });
});

describe("computeCertificateAnalytics", () => {
  it("counts issued/revoked by course and sorts by total desc", () => {
    const rows = computeCertificateAnalytics([
      { course: "Flutter", status: "issued" },
      { course: "Flutter", status: "revoked" },
      { course: "Flutter", status: "issued" },
      { course: "React", status: "issued" },
      { course: "", status: "issued" },
    ]);

    expect(rows).toEqual([
      { course: "Flutter", issued: 2, revoked: 1 },
      { course: "React", issued: 1, revoked: 0 },
      { course: "Unknown course", issued: 1, revoked: 0 },
    ]);
  });
});
