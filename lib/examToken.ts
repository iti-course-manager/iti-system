/**
 * Signed, stateless exam tokens. Server-only: imports node:crypto, so never
 * import this from a client component (the build fails on Node built-ins).
 *
 * Start is read + sign; submit is one verified write. The token pins the
 * quiz version, question ids, and the server deadline so grading never depends
 * on the client clock. Correct answers are never in the token.
 */

import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const EXAM_TOKEN_VERSION = 1;
export const EXAM_DEADLINE_GRACE_MS = 30_000;

export type ExamApplicant = {
  name: string;
  phone: string;
  nationalId: string;
};

export type ExamTokenPayload = {
  v: 1;
  attemptId: string;
  quizId: string;
  quizVersion: number;
  course: string;
  applicant: ExamApplicant;
  /** Epoch ms, server clock. */
  startedAt: number;
  /** Epoch ms, server clock + duration. */
  deadlineAt: number;
  /** Deterministic question-selection seed. */
  seed: string;
  /** Pinned question ids in display order. */
  questionIds: string[];
  /** Whether answer options were randomized per attempt. */
  randomize?: boolean;
  /** Replay guard. */
  nonce: string;
};

export type ExamTokenPayloadV2 = {
  v: 2;
  attemptId: string;
  deadlineAt: number;
  nonce: string;
};

export type AnyExamTokenPayload = ExamTokenPayload | ExamTokenPayloadV2;

export type VerifyExamTokenResult =
  | { valid: true; payload: AnyExamTokenPayload }
  | { valid: false; reason: "malformed" | "bad_signature" | "expired" };

function base64url(input: Buffer): string {
  return input.toString("base64url");
}

function sign(encodedPayload: string, secret: string): string {
  return base64url(createHmac("sha256", secret).update(encodedPayload).digest());
}

function encKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}
function encryptPayload(payload: AnyExamTokenPayload, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey(secret), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return base64url(Buffer.concat([iv, tag, ct]));
}
function decryptPayload(encodedPayload: string, secret: string): unknown {
  const buf = Buffer.from(encodedPayload, "base64url");
  if (buf.length > 28) {
    try {
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(12, 28);
      const ct = buf.subarray(28);
      const decipher = createDecipheriv("aes-256-gcm", encKey(secret), iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
      return JSON.parse(plain);
    } catch {
      // fall through to legacy plain base64url JSON
    }
  }
  return JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
}

export function signExamToken(payload: AnyExamTokenPayload, secret: string): string {
  if (!secret) throw new Error("Exam token secret is not configured.");
  const encodedPayload = encryptPayload(payload, secret);
  return `${encodedPayload}.${sign(encodedPayload, secret)}`;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function asPayload(value: unknown): AnyExamTokenPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.v === 2) {
    if (typeof raw.attemptId !== "string" || !raw.attemptId) return null;
    if (!isFiniteNumber(raw.deadlineAt)) return null;
    if (typeof raw.nonce !== "string" || !raw.nonce) return null;
    return { v: 2, attemptId: raw.attemptId, deadlineAt: raw.deadlineAt, nonce: raw.nonce };
  }
  if (raw.v !== EXAM_TOKEN_VERSION) return null;
  if (typeof raw.attemptId !== "string" || !raw.attemptId) return null;
  if (typeof raw.quizId !== "string" || !raw.quizId) return null;
  if (!isFiniteNumber(raw.quizVersion)) return null;
  if (typeof raw.course !== "string" || !raw.course) return null;
  if (!isFiniteNumber(raw.startedAt) || !isFiniteNumber(raw.deadlineAt)) return null;
  if (typeof raw.seed !== "string" || !raw.seed) return null;
  if (!Array.isArray(raw.questionIds)) return null;
  if (!raw.questionIds.every((id) => typeof id === "string" && id.length > 0)) {
    return null;
  }
  if (typeof raw.nonce !== "string" || !raw.nonce) return null;

  const applicant = raw.applicant;
  if (!applicant || typeof applicant !== "object" || Array.isArray(applicant)) {
    return null;
  }
  const a = applicant as Record<string, unknown>;
  if (
    typeof a.name !== "string" ||
    typeof a.phone !== "string" ||
    typeof a.nationalId !== "string"
  ) {
    return null;
  }

  return {
    v: 1,
    attemptId: raw.attemptId,
    quizId: raw.quizId,
    quizVersion: raw.quizVersion,
    course: raw.course,
    applicant: { name: a.name, phone: a.phone, nationalId: a.nationalId },
    startedAt: raw.startedAt,
    deadlineAt: raw.deadlineAt,
    seed: raw.seed,
    questionIds: raw.questionIds as string[],
    ...(typeof raw.randomize === "boolean" ? { randomize: raw.randomize } : {}),
    nonce: raw.nonce,
  };
}

export function verifyExamToken(
  token: string,
  secret: string,
  options?: { now?: number; graceMs?: number },
): VerifyExamTokenResult {
  if (!secret || typeof token !== "string") {
    return { valid: false, reason: "malformed" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "malformed" };
  }
  const [encodedPayload, providedSignature] = parts;
  const expectedSignature = sign(encodedPayload, secret);
  const provided = Buffer.from(providedSignature, "utf8");
  const expected = Buffer.from(expectedSignature, "utf8");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return { valid: false, reason: "bad_signature" };
  }

  let decoded: unknown;
  try {
    decoded = decryptPayload(encodedPayload, secret);
  } catch {
    return { valid: false, reason: "malformed" };
  }
  const payload = asPayload(decoded);
  if (!payload) return { valid: false, reason: "malformed" };

  const now = options?.now ?? Date.now();
  const graceMs = options?.graceMs ?? EXAM_DEADLINE_GRACE_MS;
  if (now > payload.deadlineAt + graceMs) {
    return { valid: false, reason: "expired" };
  }

  return { valid: true, payload };
}

/** Env resolution: dedicated secret, then an explicit NextAuth fallback. */
export function resolveExamTokenSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.EXAM_TOKEN_SECRET ||
    env.NEXTAUTH_SECRET ||
    ""
  );
}

export function createAttemptId(): string {
  return randomUUID();
}

export function createExamSeed(): string {
  return randomUUID();
}

export function createNonce(): string {
  return randomUUID();
}
