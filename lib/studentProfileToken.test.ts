import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  PROFILE_TOKEN_PREFIX,
  signStudentProfileToken,
  verifyStudentProfileToken,
} from "@/lib/studentProfileToken";

const SECRET = "unit-test-profile-secret";

describe("studentProfileToken (AES-256-GCM)", () => {
  it("encrypts nationalId and phone with pt_<iv>.<tag>.<ct> format and round-trips", () => {
    const token = signStudentProfileToken(
      { nationalId: "30501210300159", phone: "+20 101 234 5678", viewerEmail: "Inst@ITI.org" },
      60_000,
      SECRET,
    );
    expect(token.startsWith(PROFILE_TOKEN_PREFIX)).toBe(true);
    const parts = token.slice(PROFILE_TOKEN_PREFIX.length).split(".");
    expect(parts).toHaveLength(3);

    // Confidentiality: no segment decodes to raw National ID or phone.
    for (const part of parts) {
      const decoded = Buffer.from(part, "base64url").toString("utf8");
      expect(decoded).not.toContain("30501210300159");
      expect(decoded).not.toContain("01012345678");
      expect(decoded).not.toContain("inst@iti.org");
    }

    expect(verifyStudentProfileToken(token, SECRET, "inst@iti.org")).toEqual({
      nationalId: "30501210300159",
      phone: "01012345678",
    });
    expect(verifyStudentProfileToken(token, SECRET, "INST@iti.org")).toEqual({
      nationalId: "30501210300159",
      phone: "01012345678",
    });
  });

  it("enforces viewerEmail binding when present and rejects unbound tokens when expected", () => {
    const token = signStudentProfileToken(
      { nationalId: "30501210300159", phone: "01012345678", viewerEmail: "alice@iti.org" },
      60_000,
      SECRET,
    );
    expect(verifyStudentProfileToken(token, SECRET, "bob@iti.org")).toBeNull();
    expect(verifyStudentProfileToken(token, SECRET, "")).toBeNull();
    expect(verifyStudentProfileToken(token, SECRET, "alice@iti.org")).toEqual({
      nationalId: "30501210300159",
      phone: "01012345678",
    });

    const unbound = signStudentProfileToken(
      { nationalId: "30501210300159", phone: "01012345678" },
      60_000,
      SECRET,
    );
    expect(verifyStudentProfileToken(unbound, SECRET, "alice@iti.org")).toBeNull();
  });

  it("supports phone-only and nationalId-only lookups", () => {
    const byPhone = signStudentProfileToken({ phone: "01012345678" }, 60_000, SECRET);
    expect(verifyStudentProfileToken(byPhone, SECRET)).toEqual({
      nationalId: "",
      phone: "01012345678",
    });

    const byNid = signStudentProfileToken({ nationalId: "30501210300159" }, 60_000, SECRET);
    expect(verifyStudentProfileToken(byNid, SECRET)).toEqual({
      nationalId: "30501210300159",
      phone: "",
    });
  });

  it("rejects tampered iv/tag/ciphertext, wrong secret, and expired tokens", () => {
    const token = signStudentProfileToken(
      { nationalId: "30501210300159", phone: "01012345678" },
      60_000,
      SECRET,
    );
    const [iv, tag, ct] = token.slice(PROFILE_TOKEN_PREFIX.length).split(".");
    const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
    expect(verifyStudentProfileToken(`${PROFILE_TOKEN_PREFIX}${flip(iv)}.${tag}.${ct}`, SECRET)).toBeNull();
    expect(verifyStudentProfileToken(`${PROFILE_TOKEN_PREFIX}${iv}.${flip(tag)}.${ct}`, SECRET)).toBeNull();
    expect(verifyStudentProfileToken(`${PROFILE_TOKEN_PREFIX}${iv}.${tag}.${flip(ct)}`, SECRET)).toBeNull();

    expect(verifyStudentProfileToken(token, "wrong-secret")).toBeNull();

    const expired = signStudentProfileToken({ phone: "01012345678" }, -1000, SECRET);
    expect(verifyStudentProfileToken(expired, SECRET)).toBeNull();
  });

  it("returns empty string when inputs or secret are empty, and null for malformed tokens", () => {
    expect(signStudentProfileToken({ nationalId: "", phone: "" }, 60_000, SECRET)).toBe("");
    expect(signStudentProfileToken({ phone: "01012345678" }, 60_000, "")).toBe("");
    expect(verifyStudentProfileToken("", SECRET)).toBeNull();
    expect(verifyStudentProfileToken("not-a-token", SECRET)).toBeNull();
    expect(verifyStudentProfileToken(`${PROFILE_TOKEN_PREFIX}a.b`, SECRET)).toBeNull();
    expect(verifyStudentProfileToken(null, SECRET)).toBeNull();
  });
});
