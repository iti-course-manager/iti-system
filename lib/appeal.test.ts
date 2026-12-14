import { describe, expect, it } from "vitest";
import {
  canAppeal,
  evaluateAppeal,
  isAppealWindowOpen,
  type AppealPolicy,
  type AppealRequest,
  type AppealEvidence,
  type AppealDecision,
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
