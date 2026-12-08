import { describe, expect, it } from "vitest";
import {
  evaluateEligibility,
  type EligibilityPolicy,
  type ApplicantEligibilityInput,
} from "@/lib/eligibility";

const policy: EligibilityPolicy = {
  allowedColleges: ["Engineering", "Computer Science"],
  allowedAcademicYears: [3, 4, 5],
  minAge: 18,
  maxAge: 30,
};

function input(overrides: Partial<ApplicantEligibilityInput> = {}): ApplicantEligibilityInput {
  return {
    nationalId: "29901011234567", // 1999-01-01
    college: "Engineering",
    academicYear: 4,
    referenceDate: "2026-01-02",
    ...overrides,
  };
}

describe("evaluateEligibility", () => {
  it("accepts an eligible applicant", () => {
    const result = evaluateEligibility(input(), policy);
    expect(result.eligible).toBe(true);
    expect(result.decision).toBe("accept");
    expect(result.reasons).toEqual([]);
  });

  it("rejects disallowed college", () => {
    const result = evaluateEligibility(input({ college: "Commerce" }), policy);
    expect(result.eligible).toBe(false);
    expect(result.decision).toBe("reject");
    expect(result.reasons).toContain("college_not_allowed");
  });

  it("rejects disallowed academic year", () => {
    const result = evaluateEligibility(input({ academicYear: 1 }), policy);
    expect(result.decision).toBe("reject");
    expect(result.reasons).toContain("academic_year_not_allowed");
  });

  it("rejects underage and overage applicants", () => {
    const young = evaluateEligibility(input({ nationalId: "31201011234567" }), policy); // 2012
    expect(young.reasons).toContain("age_out_of_range");
    const old = evaluateEligibility(input({ nationalId: "29001011234567" }), policy); // 1990
    expect(old.reasons).toContain("age_out_of_range");
  });

  it("flags when required data is missing instead of auto-accepting", () => {
    const result = evaluateEligibility(input({ college: "", academicYear: null }), policy);
    expect(result.eligible).toBe(false);
    expect(result.decision).toBe("flag");
    expect(result.reasons).toContain("missing_college");
    expect(result.reasons).toContain("missing_academic_year");
  });
});
