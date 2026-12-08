import { describe, expect, it } from "vitest";
import { canViewFullNationalId, decryptNationalId, displayNationalId, encryptNationalId, hashNationalId, maskNationalId, nationalIdsEqual } from "@/lib/nationalIdSecurity";

describe("nationalIdSecurity", () => {
  it("encrypts and decrypts round-trip", () => {
    process.env.NATIONAL_ID_ENCRYPTION_KEY = "test-secret";
    const enc = encryptNationalId("29801011234567");
    expect(enc).toMatch(/^enc:v1:/);
    expect(decryptNationalId(enc)).toBe("29801011234567");
  });

  it("masks national id", () => {
    expect(maskNationalId("29801011234567")).toBe("**********4567");
  });

  it("limits full visibility to admins", () => {
    expect(canViewFullNationalId("system_admin")).toBe(true);
    expect(canViewFullNationalId("admin")).toBe(true);
    expect(canViewFullNationalId("instructor")).toBe(false);
    expect(displayNationalId("29801011234567", "instructor")).toBe("**********4567");
  });

  it("hashes consistently for plaintext and encrypted values", () => {
    process.env.NATIONAL_ID_ENCRYPTION_KEY = "test-secret";
    const enc = encryptNationalId("29801011234567");
    expect(hashNationalId(enc)).toBe(hashNationalId("29801011234567"));
    expect(nationalIdsEqual(enc, "29801011234567")).toBe(true);
  });
});
