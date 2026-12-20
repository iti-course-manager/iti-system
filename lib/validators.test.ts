import { describe, expect, it } from "vitest";
import {
  asSheetText,
  formatBirthdate,
  isValidEmail,
  normalizeEgyptianPhone,
  validateEgyptianMobile,
  validateEgyptianNationalId,
} from "@/lib/validators";

describe("validateEgyptianNationalId", () => {
  it("accepts structurally valid IDs from the real batch", () => {
    // Port Said, born 21 Jan 2005
    const a = validateEgyptianNationalId("30501210300159");
    expect(a.valid).toBe(true);
    expect(a.info?.governorate).toBe("Port Said");
    expect(a.info?.governorateCode).toBe("03");

    // North Sinai, born 19 Mar 2002
    const b = validateEgyptianNationalId("30203193400062");
    expect(b.valid).toBe(true);
    expect(b.info?.governorate).toBe("North Sinai");

    // Dakahlia, born 13 Nov 2006
    const c = validateEgyptianNationalId("30611131200602");
    expect(c.valid).toBe(true);
    expect(c.info?.governorate).toBe("Dakahlia");
  });

  it("decodes gender from sequence parity", () => {
    // ...300159: 13th digit (index 12) is 5 (odd) -> Male
    expect(validateEgyptianNationalId("30501210300159").info?.gender).toBe("Male");
    // ...300062: index 12 is 6 (even) -> Female
    expect(validateEgyptianNationalId("30203193400062").info?.gender).toBe("Female");
  });

  it("rejects wrong lengths and non-digits", () => {
    expect(validateEgyptianNationalId("3050121030015").valid).toBe(false); // 13 digits
    expect(validateEgyptianNationalId("305012103001599").valid).toBe(false); // 15 digits
    expect(validateEgyptianNationalId("3050121030015X").valid).toBe(false);
  });

  it("rejects impossible centuries", () => {
    expect(validateEgyptianNationalId("10501210300159").valid).toBe(false);
    expect(validateEgyptianNationalId("40501210300159").valid).toBe(false);
  });

  it("rejects impossible birth dates", () => {
    expect(validateEgyptianNationalId("30502300300159").valid).toBe(false); // 30 Feb
    expect(validateEgyptianNationalId("30513320300159").valid).toBe(false); // month 13
  });

  it("rejects unknown governorate codes", () => {
    expect(validateEgyptianNationalId("30501990300159").valid).toBe(false); // gov 99
    expect(validateEgyptianNationalId("30501050500159").valid).toBe(false); // gov 05 (gap)
  });

  it("rejects future birth dates", () => {
    expect(validateEgyptianNationalId("30906200300142").valid).toBe(true); // 2009, past
    expect(validateEgyptianNationalId("33001010300159").valid).toBe(false); // 2030
  });

  it("tolerates spaces and dashes", () => {
    expect(validateEgyptianNationalId("3050 1210 3001 59").valid).toBe(true);
  });
});

describe("validateEgyptianMobile", () => {
  it("accepts all four mobile prefixes", () => {
    for (const phone of ["01070012524", "01142133399", "01280691376", "01553312423"]) {
      expect(validateEgyptianMobile(phone).valid).toBe(true);
    }
  });

  it("rejects the 12-digit Basmala case and other malformed input", () => {
    expect(validateEgyptianMobile("010037797454").valid).toBe(false); // 12 digits
    expect(validateEgyptianMobile("").valid).toBe(false);
    expect(validateEgyptianMobile("01370012524").valid).toBe(false); // bad prefix
    expect(validateEgyptianMobile("0107001252").valid).toBe(false); // too short
  });

  it("normalizes international and spaced formats", () => {
    expect(validateEgyptianMobile("+20 107 001 2524").normalized).toBe("01070012524");
    expect(validateEgyptianMobile("00201070012524").normalized).toBe("01070012524");
    expect(normalizeEgyptianPhone("012-8069-1376")).toBe("01280691376");
  });
});

describe("isValidEmail", () => {
  it("accepts normal and odd-but-legal addresses", () => {
    expect(isValidEmail("yasmine.shalabi@gmail.com")).toBe(true);
    expect(isValidEmail("7la.m.saber@gmail.com")).toBe(true);
    expect(isValidEmail("s-omar.elafany@zewailcity.edu.eg")).toBe(true);
  });

  it("rejects malformed addresses", () => {
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
});

describe("formatBirthdate / asSheetText", () => {
  it("formats birthdates for the decoded hint line", () => {
    expect(formatBirthdate(new Date(2005, 0, 21))).toBe("21 Jan 2005");
  });

  it("prefixes long digit strings so Sheets keeps them as text", () => {
    expect(asSheetText("01070012524")).toBe("'01070012524");
    expect(asSheetText("Cairo")).toBe("Cairo");
  });

  it("escapes leading apostrophes and whitespace/newline-prefixed formulas while preserving negative numbers", () => {
    expect(asSheetText("'already")).toBe("''already");
    expect(asSheetText(" =SUM(A1:A2)")).toBe("' =SUM(A1:A2)");
    expect(asSheetText("\n+1+1")).toBe("'\n+1+1");
    expect(asSheetText("-5")).toBe("-5");
    expect(asSheetText(" -12.5")).toBe(" -12.5");
    expect(asSheetText(" -cmd")).toBe("' -cmd");
  });
});
