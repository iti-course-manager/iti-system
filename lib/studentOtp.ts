/**
 * Student-portal OTP (pure helpers). The portal previously authenticated on
 * National ID + phone alone (knowledge factors anyone who knows a student
 * could reuse). Now: after identity verification, a 6-digit code is emailed
 * to the address **on the registration row**; only its salted hash is kept,
 * single-use, expiring, attempt-capped.
 *
 * Storage is the caller's concern (actions.ts holds challenges in a
 * process-global map). NOTE: like rate limits/caches, this is
 * single-instance — see AGENTS.md "Single-instance constraints".
 */

import { createHash, randomInt, timingSafeEqual } from "crypto";

export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;

export type OtpChallenge = {
  identityKey: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
};

/** 6-digit code; `random` injected for tests (defaults to crypto randomInt). */
export function generateOtpCode(random: () => number = () => randomInt(0, 1_000_000) / 1_000_000): string {
  const n = Math.floor(random() * 1_000_000);
  return String(Math.min(999999, Math.max(0, n))).padStart(6, "0");
}

export function hashOtpCode(identityKey: string, code: string): string {
  return createHash("sha256").update(`${identityKey}:${String(code).trim()}`).digest("hex");
}

export function createOtpChallenge(input: {
  identityKey: string;
  code: string;
  now?: number;
  ttlMs?: number;
}): OtpChallenge {
  return {
    identityKey: input.identityKey,
    codeHash: hashOtpCode(input.identityKey, input.code),
    expiresAt: (input.now ?? Date.now()) + (input.ttlMs ?? OTP_TTL_MS),
    attempts: 0,
  };
}

export function verifyOtpCode(
  challenge: OtpChallenge,
  code: string,
  now: number = Date.now(),
): { ok: true } | { ok: false; attemptsLeft: number } {
  if (now > challenge.expiresAt || challenge.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, attemptsLeft: 0 };
  }
  const expected = Buffer.from(challenge.codeHash, "utf8");
  const provided = Buffer.from(hashOtpCode(challenge.identityKey, code), "utf8");
  const match = expected.length === provided.length && timingSafeEqual(expected, provided);
  if (!match) {
    challenge.attempts += 1;
    return { ok: false, attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - challenge.attempts) };
  }
  challenge.attempts = OTP_MAX_ATTEMPTS; // single-use: consumed
  return { ok: true };
}
