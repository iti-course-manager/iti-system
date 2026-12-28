import { describe, expect, it } from "vitest";
import {
  createOtpChallenge,
  generateOtpCode,
  hashOtpCode,
  OTP_MAX_ATTEMPTS,
  verifyOtpCode,
} from "@/lib/studentOtp";

describe("student OTP", () => {
  it("generates 6-digit codes (leading zeros kept)", () => {
    for (let i = 0; i < 20; i++) expect(generateOtpCode(() => Math.random())).toMatch(/^\d{6}$/);
    expect(generateOtpCode(() => 0)).toBe("000000");
    expect(generateOtpCode(() => 0.9999999)).toBe("999999");
  });

  it("challenge verifies the right code once, wrong codes count attempts", () => {
    const challenge = createOtpChallenge({ identityKey: "id:1", code: "042069", now: 1000 });
    expect(challenge.expiresAt).toBeGreaterThan(1000);
    expect(verifyOtpCode(challenge, "111111", 2000)).toMatchObject({ ok: false, attemptsLeft: OTP_MAX_ATTEMPTS - 1 });
    expect(verifyOtpCode(challenge, "042069", 2000)).toEqual({ ok: true });
  });

  it("locks after max attempts, expires after TTL, and hashes are salted by identity", () => {
    const challenge = createOtpChallenge({ identityKey: "id:1", code: "123456", now: 0 });
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) verifyOtpCode(challenge, "000000", 100);
    expect(verifyOtpCode(challenge, "123456", 200).ok).toBe(false);

    const fresh = createOtpChallenge({ identityKey: "id:1", code: "123456", now: 0 });
    expect(verifyOtpCode(fresh, "123456", fresh.expiresAt + 1).ok).toBe(false);

    expect(hashOtpCode("id:1", "123456")).not.toBe(hashOtpCode("id:2", "123456"));
    expect(hashOtpCode("id:1", "123456")).not.toContain("123456");
  });
});
