import { describe, expect, it } from "vitest";
import {
  canAppeal,
  evaluateAppeal,
  isAppealWindowOpen,
  appealAttemptPatch,
  parseExamAppealRow,
  type AppealAttemptLike,
  serializeExamAppeal,
  validateAppealOutcome,
  type AppealPolicy,
  type AppealRequest,
  DEFAULT_APPEAL_POLICY,
} from "@/lib/appeal";

const now = () => Date.now();

function appealRequest(overrides: Partial<AppealRequest> = {}): AppealRequest {
  return {
    id: "appeal-1",
    attemptId: "attempt-1",
    studentId: "student-1",
    studentName: "Ahmed",
    course: "Python",
    round: "Python R1",
    reason: "technical_issue",
    status: "pending",
    createdAt: new Date(now() - 86_400_000).toISOString(), // 1 day ago
    ...overrides,
  };
}

const policy: AppealPolicy = {
  maxAppealsPerRound: 1,
  appealWindowDays: 7,
  allowedReasons: ["technical_issue", "medical", "grievance"],
};

describe("retake/appeal policy", () => {
  it("isAppealWindowOpen returns true within the window", () => {
    const submitted = new Date(now() - 3 * 86_400_000).toISOString(); // 3 days ago
    expect(isAppealWindowOpen(submitted, now(), 7)).toBe(true);
  });

  it("isAppealWindowOpen returns false after the window", () => {
    const submitted = new Date(now() - 10 * 86_400_000).toISOString(); // 10 days ago
    expect(isAppealWindowOpen(submitted, now(), 7)).toBe(false);
  });

  it("canAppeal allows a fresh rejected attempt within the window", () => {
    const result = canAppeal(
      { ...appealRequest(), status: "pending", attempts: 0 },
      now(),
      policy,
    );
    expect(result.allowed).toBe(true);
    expect(result.reason).toBeUndefined();
  });

  it("canAppeal denies when the appeal window has expired", () => {
    const result = canAppeal(
      { ...appealRequest(), createdAt: new Date(now() - 10 * 86_400_000).toISOString() },
      now(),
      policy,
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("appeal_window_expired");
  });

  it("canAppeal denies when max appeals per round reached", () => {
    const result = canAppeal(
      { ...appealRequest(), previousAppeals: 1 },
      now(),
      policy,
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("max_appeals_reached");
  });

  it("canAppeal denies when reason is not allowed", () => {
    const result = canAppeal(
      { ...appealRequest(), reason: "did_not_study" },
      now(),
      policy,
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("reason_not_allowed");
  });

  it("evaluateAppeal grants retake for allowed reason with evidence", () => {
    const decision = evaluateAppeal(
      appealRequest(),
      { hasEvidence: true, verified: true },
      policy,
    );
    expect(decision).toBe("grant_retake");
  });

  it("evaluateAppeal denies without evidence", () => {
    const decision = evaluateAppeal(
      appealRequest(),
      { hasEvidence: false, verified: false },
      policy,
    );
    expect(decision).toBe("deny");
  });

  it("DEFAULT_APPEAL_POLICY has sensible defaults", () => {
    expect(DEFAULT_APPEAL_POLICY.appealWindowDays).toBeGreaterThan(0);
    expect(DEFAULT_APPEAL_POLICY.maxAppealsPerRound).toBeGreaterThanOrEqual(1);
    expect(DEFAULT_APPEAL_POLICY.allowedReasons.length).toBeGreaterThan(0);
  });
});

describe("appeal outcomes (reviewer chooses on the spot)", () => {
  const attempt: AppealAttemptLike = {
    status: "graded",
    score: 4,
    maxScore: 20,
    passMark: 10,
    passed: false,
    gradedBy: "system",
    gradedAt: "2026-12-20T00:00:00.000Z",
    notes: "",
  };
  const at = "2026-12-27T00:00:00.000Z";

  it("validates each outcome", () => {
    expect(validateAppealOutcome({ outcome: "reject", attempt })).toMatchObject({ valid: true, outcome: "reject" });
    expect(validateAppealOutcome({ outcome: "void", attempt })).toMatchObject({ valid: true, outcome: "void" });
    expect(validateAppealOutcome({ outcome: "retake", attempt })).toMatchObject({ valid: true, outcome: "retake" });
    expect(validateAppealOutcome({ outcome: "grade_override", overrideScore: 15, attempt })).toEqual({ valid: true, outcome: "grade_override", overrideScore: 15 });
    expect(validateAppealOutcome({ outcome: "grade_override", overrideScore: 99, attempt }).valid).toBe(false);
    expect(validateAppealOutcome({ outcome: "grade_override", attempt }).valid).toBe(false);
    expect(validateAppealOutcome({ outcome: "bogus", attempt }).valid).toBe(false);
  });

  it("maps outcomes to attempt patches", () => {
    expect(appealAttemptPatch(attempt, "reject", undefined, "admin@iti.local", at)).toEqual({});
    expect(appealAttemptPatch(attempt, "void", undefined, "admin@iti.local", at)).toMatchObject({ status: "void", passed: false });
    const retake = appealAttemptPatch(attempt, "retake", undefined, "admin@iti.local", at);
    expect(retake.status).toBeUndefined();
    expect(retake.notes).toContain("[appeal retake by admin@iti.local");
    expect(appealAttemptPatch(attempt, "grade_override", 12, "admin@iti.local", at)).toMatchObject({
      status: "graded", score: 12, passed: true, gradedBy: "admin@iti.local", gradedAt: at,
    });
    expect(appealAttemptPatch(attempt, "grade_override", 3, "admin@iti.local", at)).toMatchObject({ score: 3, passed: false });
  });

  it("round-trips appeal rows", () => {
    const appeal = {
      id: "appeal-1", attemptId: "att-1", course: "Python", reason: "grading_dispute",
      note: "check q3", status: "approved" as const, outcome: "grade_override" as const,
      overrideScore: 14, filedBy: "admin@iti.local", filedAt: at,
      decidedBy: "system@iti.local", decidedAt: at, decisionNote: "q3 remark",
    };
    expect(parseExamAppealRow(serializeExamAppeal(appeal).map(String))).toEqual(appeal);
    expect(parseExamAppealRow(["", "att-1"])).toBeNull();
  });
});
