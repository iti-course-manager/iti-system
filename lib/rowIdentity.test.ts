import { describe, it, expect } from "vitest";
import { rowIdentityMatches } from "./rowIdentity";

describe("rowIdentityMatches", () => {
  it("passes when no expected identity", () => {
    expect(rowIdentityMatches([], undefined, { phoneIndex: 5, nameIndex: 3 })).toBe(true);
  });
  it("matches same phone/name", () => {
    const row = ["ts","email","old","Ahmed","", "01012345678"]; 
    expect(rowIdentityMatches(row, { phone: "01012345678", name: "Ahmed" }, { phoneIndex: 5, nameIndex: 3, altNameIndex: 2 })).toBe(true);
  });
  it("rejects different phone", () => {
    const row = ["ts","email","old","Ahmed","", "01099999999"]; 
    expect(rowIdentityMatches(row, { phone: "01012345678", name: "Ahmed" }, { phoneIndex: 5, nameIndex: 3, altNameIndex: 2 })).toBe(false);
  });
  it("rejects different name when phone missing", () => {
    const row = ["ts","email","old","Other","", ""]; 
    expect(rowIdentityMatches(row, { name: "Ahmed" }, { phoneIndex: 5, nameIndex: 3, altNameIndex: 2 })).toBe(false);
    });
  it("treats missing columns/index -1 as no evidence (does not false-block when other field matches)", () => {
    const row = ["","old","Ahmed","","","01012345678"];
    expect(rowIdentityMatches(row, { phone: "01012345678", name: "Ahmed" }, { phoneIndex: 5, nameIndex: -1, altNameIndex: 2 })).toBe(true);
  });
});

