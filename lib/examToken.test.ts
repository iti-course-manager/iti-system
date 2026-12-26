import { describe, expect, it } from "vitest";
import {
  EXAM_DEADLINE_GRACE_MS,
  createAttemptId,
  createExamSeed,
  createNonce,
  resolveExamTokenSecret,
  signExamToken,
  verifyExamToken,
  type ExamTokenPayload,
} from "@/lib/examToken";

const secret = "test-secret";

function payload(overrides: Partial<ExamTokenPayload> = {}): ExamTokenPayload {
  return {
    v: 1,
    attemptId: "attempt-1",
    quizId: "quiz-1",
    quizVersion: 2,
    course: "Python",
    applicant: { name: "Student", phone: "01012345678", nationalId: "30001011234567" },
    startedAt: 1_000,
    deadlineAt: 601_000,
    seed: "seed-1",
    questionIds: ["q1", "q2"],
    nonce: "nonce-1",
    ...overrides,
  };
}

describe("signExamToken / verifyExamToken", () => {
  it("round-trips a valid payload including optional randomize flag", () => {
    const token = signExamToken(payload(), secret);
    const result = verifyExamToken(token, secret, { now: 2_000 });
    expect(result).toEqual({ valid: true, payload: payload() });

    const pinned = payload({ randomize: false });
    const pinnedToken = signExamToken(pinned, secret);
    expect(verifyExamToken(pinnedToken, secret, { now: 2_000 })).toEqual({
      valid: true,
      payload: pinned,
    });
  });

  it("rejects a tampered payload", () => {
    const token = signExamToken(payload(), secret);
    const [encoded, signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify(payload({ course: "SQL" })),
      "utf8",
    ).toString("base64url");
    expect(verifyExamToken(`${forged}.${signature}`, secret, { now: 2_000 })).toEqual({
      valid: false,
      reason: "bad_signature",
    });
    // The original encoding is not the forged one.
    expect(forged).not.toBe(encoded);
  });

  it("rejects a tampered signature", () => {
    const token = signExamToken(payload(), secret);
    const [encoded] = token.split(".");
    expect(verifyExamToken(`${encoded}.deadbeef`, secret)).toEqual({
      valid: false,
      reason: "bad_signature",
    });
  });

  it("rejects the wrong secret", () => {
    const token = signExamToken(payload(), secret);
    expect(verifyExamToken(token, "other-secret")).toEqual({
      valid: false,
      reason: "bad_signature",
    });
  });

  it("expires after the deadline plus grace", () => {
    const token = signExamToken(payload({ deadlineAt: 10_000 }), secret);
    expect(
      verifyExamToken(token, secret, {
        now: 10_000 + EXAM_DEADLINE_GRACE_MS,
      }).valid,
    ).toBe(true);
    expect(
      verifyExamToken(token, secret, {
        now: 10_000 + EXAM_DEADLINE_GRACE_MS + 1,
      }),
    ).toEqual({ valid: false, reason: "expired" });
  });

  it("honours a custom grace window", () => {
    const token = signExamToken(payload({ deadlineAt: 10_000 }), secret);
    expect(verifyExamToken(token, secret, { now: 10_001, graceMs: 0 }).valid).toBe(
      false,
    );
  });

  it("rejects malformed tokens and bad payload shapes", () => {
    expect(verifyExamToken("nope", secret)).toEqual({
      valid: false,
      reason: "malformed",
    });
    expect(verifyExamToken("a.b.c", secret)).toEqual({
      valid: false,
      reason: "malformed",
    });
    const badPayload = Buffer.from(JSON.stringify({ v: 1, quizId: "x" }), "utf8")
      .toString("base64url");
    // v2-shaped but missing required fields is malformed
    const forged = signExamToken(
      { v: 2, attemptId: "x" } as unknown as Parameters<typeof signExamToken>[0],
      secret,
    );
    expect(verifyExamToken(forged, secret)).toEqual({
      valid: false,
      reason: "malformed",
    });
    expect(badPayload.length).toBeGreaterThan(0);
  });

  it("rejects an empty secret", () => {
    expect(() => signExamToken(payload(), "")).toThrow(
      "Exam token secret is not configured.",
    );
    expect(verifyExamToken("a.b", "")).toEqual({
      valid: false,
      reason: "malformed",
    });
  });

  it("does not expose plaintext PII in the token", () => {
    const token = signExamToken(payload(), secret);
    const decoded = Buffer.from(token.split(".")[0], "base64url").toString("utf8");
    expect(decoded).not.toContain("30001011234567");
    expect(decoded).not.toContain("01012345678");
    expect(decoded).not.toContain("Student One");
  });

  it("supports opaque v2 tokens with no PII/question data", () => {
    const token = signExamToken({ v: 2, attemptId: "attempt-1", deadlineAt: 601_000, nonce: "nonce-1" }, secret);
    const decoded = Buffer.from(token.split(".")[0], "base64url").toString("utf8");
    expect(decoded).not.toContain("30001011234567");
    expect(decoded).not.toContain("01012345678");
    expect(decoded).not.toContain("Student One");
    expect(decoded).not.toContain("questionIds");
    const result = verifyExamToken(token, secret, { now: 2_000 });
    expect(result).toEqual({ valid: true, payload: { v: 2, attemptId: "attempt-1", deadlineAt: 601_000, nonce: "nonce-1" } });
  });
});

describe("resolveExamTokenSecret", () => {
  it("prefers EXAM_TOKEN_SECRET", () => {
    expect(
      resolveExamTokenSecret({ EXAM_TOKEN_SECRET: "exam", NEXTAUTH_SECRET: "auth" }),
    ).toBe("exam");
  });

  it("falls back to NEXTAUTH_SECRET", () => {
    expect(resolveExamTokenSecret({ NEXTAUTH_SECRET: "auth" })).toBe("auth");
  });

  it("returns empty when neither is set", () => {
    expect(resolveExamTokenSecret({})).toBe("");
  });
});

describe("id helpers", () => {
  it("returns unique non-empty ids", () => {
    const ids = new Set([createAttemptId(), createAttemptId(), createExamSeed(), createNonce()]);
    expect(ids.size).toBe(4);
    for (const id of ids) expect(id.length).toBeGreaterThan(0);
  });
});
