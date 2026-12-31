import { describe, expect, it } from "vitest";
import { findMatchingSystemUser } from "@/lib/userStudentMatch";

const STAFF = [
  {
    email: "ahmed@example.com",
    phone: "01012345678",
    nationalId: "30101011234567",
    name: "Ahmed",
  },
  {
    email: "sara@example.com",
    phone: "+20 111 222 3333",
    nationalId: "",
    name: "Sara",
  },
  {
    email: "mona@example.com",
    phone: "",
    nationalId: "29901011234561",
    name: "Mona",
  },
];

describe("findMatchingSystemUser", () => {
  it("prefers exact 14-digit National ID match over everything else", () => {
    const found = findMatchingSystemUser(STAFF, {
      nationalId: "301-0101-1234-567",
      phone: "01112223333",
      emails: ["sara@example.com"],
    });
    expect(found?.email).toBe("ahmed@example.com");
  });

  it("falls back to normalized Egyptian phone when National ID is missing or unmatched", () => {
    const found = findMatchingSystemUser(STAFF, {
      nationalId: "",
      phone: "01112223333",
    });
    expect(found?.email).toBe("sara@example.com");
  });

  it("falls back to case-insensitive email match when ID and phone do not match", () => {
    const found = findMatchingSystemUser(STAFF, {
      emails: ["  MONA@EXAMPLE.COM  "],
    });
    expect(found?.email).toBe("mona@example.com");
  });

  it("refuses phone or email matches when both sides hold different 14-digit National IDs", () => {
    const found = findMatchingSystemUser(STAFF, {
      nationalId: "30202021234568",
      phone: "01012345678",
      emails: ["ahmed@example.com", "mona@example.com"],
    });
    expect(found).toBeNull();
  });

  it("skips test accounts and refuses ambiguous duplicate phone matches", () => {
    const withDupes = [
      { email: "instructor@iti.local", phone: "01500001111", nationalId: "30501011234561", name: "Test" },
      { email: "dup1@example.com", phone: "01288889999", nationalId: "", name: "Dup 1" },
      { email: "dup2@example.com", phone: "+20 128 888 9999", nationalId: "", name: "Dup 2" },
    ];
    expect(
      findMatchingSystemUser(withDupes, { nationalId: "30501011234561", phone: "01500001111" }),
    ).toBeNull();
    expect(
      findMatchingSystemUser(withDupes, { phone: "01288889999" }),
    ).toBeNull();
  });

  it("returns null when no keys match", () => {
    expect(
      findMatchingSystemUser(STAFF, {
        nationalId: "39901011234569",
        phone: "01599999999",
        emails: ["nobody@example.com"],
      }),
    ).toBeNull();
  });
});
