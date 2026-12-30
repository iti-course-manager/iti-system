import { describe, expect, it } from "vitest";
import {
  findStudentRegistration,
  normalizeNationalId,
  normalizeStudentPhone,
  signStudentSession,
  verifyStudentSession,
  type StudentSession,
} from "@/lib/studentAuth";

const SECRET = "test-secret";

describe("student identity normalization", () => {
  it("digit-only National ID + phone normalization", () => {
    expect(normalizeNationalId("' 29812345678901 ")).toBe("29812345678901");
    expect(normalizeStudentPhone("+20 101 234 5678")).toBe("01012345678");
    expect(normalizeStudentPhone("01012345678")).toBe("01012345678");
    expect(normalizeStudentPhone("")).toBe("");
  });
});

describe("findStudentRegistration — National ID link (own data only)", () => {
  const headers = ["Timestamp", "Full Name (Arabic)", "Name (English)", "Name (English)", "National ID", "Phone Number", "University", "Faculty", "x", "Course"];
  // pick proper headers: id + phone
  const H = ["Timestamp", "", "Name", "Name", "National ID", "Phone Number", "University", "Faculty", "", "Course"];
  void headers;
  const rows = [
    ["t", "a", "Ali", "Ali", "29812345678901", "01012345678", "U", "F", "", "Python"],
    ["t", "a", "Sara", "Sara", "30012345678902", "01098765432", "U", "F", "", "SQL"],
  ];

  it("matches when National ID AND phone both match the registration row", () => {
    const found = findStudentRegistration(H, rows, "29812345678901", "01012345678");
    expect(found?.name).toBe("Ali");
    expect(found?.nationalId).toBe("29812345678901");
  });

  it("requires phone match when phone is recorded; falls back when phone or ID is absent", () => {
    expect(findStudentRegistration(H, rows, "29812345678901", "")).toBeNull();
    const noPhone = [["t", "a", "AliNoPhone", "AliNoPhone", "29812345678901", "", "U", "F", "", "Python"]];
    expect(findStudentRegistration(H, noPhone, "29812345678901", "")?.name).toBe("AliNoPhone");
    const noId = [["t", "a", "NoID", "NoID", "", "01055555555", "U", "F", "", "C"]];
    expect(findStudentRegistration(H, noId, "", "01055555555")?.name).toBe("NoID");
  });

  it("rejects mismatched phone when National ID recorded; rejects unknown; no cross-leak", () => {
    expect(findStudentRegistration(H, rows, "29812345678901", "01099999999")).toBeNull();
    expect(findStudentRegistration(H, rows, "29999999999999", "01012345678")).toBeNull();
    expect(findStudentRegistration(H, rows, "", "")).toBeNull();
  });

  it("blocks phone-only login when another row on the same phone has a National ID", () => {
    const mixed = [
      ["t", "a", "WithID", "WithID", "29812345678901", "01055555555", "U", "F", "", "Python"],
      ["t", "a", "LegacyBlankID", "LegacyBlankID", "", "01055555555", "U", "F", "", "SQL"],
    ];
    expect(findStudentRegistration(H, mixed, "", "01055555555")).toBeNull();
    expect(findStudentRegistration(H, mixed, "29812345678901", "01055555555")?.name).toBe("WithID");
  });

  it("blocks ID-only bypass when an older blank-phone row exists alongside a phone-recorded row", () => {
    const mixedPhones = [
      ["t", "a", "OldBlankPhone", "OldBlankPhone", "29812345678901", "", "U", "F", "", "Python"],
      ["t", "a", "NewWithPhone", "NewWithPhone", "29812345678901", "01055555555", "U", "F", "", "SQL"],
    ];
    expect(findStudentRegistration(H, mixedPhones, "29812345678901", "")).toBeNull();
    expect(findStudentRegistration(H, mixedPhones, "29812345678901", "01099999999")).toBeNull();
    expect(findStudentRegistration(H, mixedPhones, "29812345678901", "01055555555")?.name).toBe("NewWithPhone");
  });

  it("prefers the latest non-empty email across multiple matching rows", () => {
    const emailHeaders = ["Timestamp", "", "Name", "Name", "National ID", "Phone Number", "University", "Faculty", "", "Course", "Email"];
    const multi = [
      ["t1", "a", "Ali", "Ali", "29812345678901", "01012345678", "U", "F", "", "Python", "old@example.com"],
      ["t2", "a", "Ali", "Ali", "29812345678901", "01012345678", "U", "F", "", "SQL", "latest@example.com"],
      ["t3", "a", "Ali", "Ali", "29812345678901", "01012345678", "U", "F", "", "ML", ""],
    ];
    const found = findStudentRegistration(emailHeaders, multi, "29812345678901", "01012345678");
    expect(found?.email).toBe("latest@example.com");
  });
});

describe("student session — separate from staff auth", () => {
  const session: StudentSession = { nationalId: "29812345678901", phone: "01012345678", name: "Ali", exp: Date.now() + 60_000 };

  it("sign + verify roundtrip", () => {
    const token = signStudentSession(session, SECRET);
    expect(token).not.toContain("Ali"); // payload may contain name; token itself... check structure
    const verified = verifyStudentSession(token, SECRET);
    expect(verified?.nationalId).toBe(session.nationalId);
    expect(verified?.name).toBe("Ali");
  });

  it("rejects tampered token + wrong secret + expired + malformed", () => {
    const token = signStudentSession(session, SECRET);
    expect(verifyStudentSession(token + "x", SECRET)).toBeNull();
    expect(verifyStudentSession(token, "wrong")).toBeNull();
    expect(verifyStudentSession(token, SECRET)).not.toBeNull();
    expect(verifyStudentSession(signStudentSession({ ...session, exp: Date.now() - 1000 }, SECRET), SECRET)).toBeNull();
    expect(verifyStudentSession("garbage", SECRET)).toBeNull();
    expect(verifyStudentSession("a.b.c", SECRET)).toBeNull();
    expect(verifyStudentSession("", SECRET)).toBeNull();
  });
});
