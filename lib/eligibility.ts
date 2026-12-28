/**
 * Auto-eligibility rules for interview/applicant intake.
 * Pure/import-clean: no Sheets, no server-only imports.
 */

export type EligibilityDecision = "accept" | "reject" | "flag";

export type EligibilityReason =
  | "college_not_allowed"
  | "university_not_allowed"
  | "academic_year_not_allowed"
  | "age_out_of_range"
  | "missing_college"
  | "missing_academic_year"
  | "invalid_national_id";

export type EligibilityPolicy = {
  allowedColleges: string[];
  /** Optional allowed-university allowlist (empty/omitted = open to all). */
  allowedUniversities?: string[];
  allowedAcademicYears: number[];
  minAge: number;
  maxAge: number;
};

export type ApplicantEligibilityInput = {
  nationalId: string;
  college: string;
  /** University/institute name when available (advisory checks only). */
  university?: string;
  academicYear: number | null | undefined;
  /** ISO date (yyyy-mm-dd) used for deterministic age calculation. */
  referenceDate: string;
};

export type EligibilityResult = {
  eligible: boolean;
  decision: EligibilityDecision;
  reasons: EligibilityReason[];
  age: number | null;
};

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function parseDobFromNationalId(nationalId: string): Date | null {
  const id = String(nationalId || "").trim();
  if (!/^\d{14}$/.test(id)) return null;
  const century = id[0];
  const yy = Number(id.slice(1, 3));
  const mm = Number(id.slice(3, 5));
  const dd = Number(id.slice(5, 7));
  const yearBase = century === "2" ? 1900 : century === "3" ? 2000 : null;
  if (yearBase === null) return null;
  const year = yearBase + yy;
  const date = new Date(Date.UTC(year, mm - 1, dd));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== mm - 1 ||
    date.getUTCDate() !== dd
  ) {
    return null;
  }
  return date;
}

function ageOn(dob: Date, referenceDate: string): number | null {
  const ref = new Date(`${referenceDate}T00:00:00Z`);
  if (Number.isNaN(ref.getTime())) return null;
  let age = ref.getUTCFullYear() - dob.getUTCFullYear();
  const m = ref.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getUTCDate() < dob.getUTCDate())) age--;
  return age;
}

export function evaluateEligibility(
  input: ApplicantEligibilityInput,
  policy: EligibilityPolicy,
): EligibilityResult {
  const reasons: EligibilityReason[] = [];
  const college = normalize(input.college || "");
  const allowedColleges = new Set(policy.allowedColleges.map(normalize).filter(Boolean));
  const university = normalize(input.university || "");
  const allowedUniversities = new Set((policy.allowedUniversities ?? []).map(normalize).filter(Boolean));
  const year = input.academicYear;

  if (university && allowedUniversities.size > 0 && !allowedUniversities.has(university)) {
    reasons.push("university_not_allowed");
  }

  if (!college) {
    reasons.push("missing_college");
  } else if (allowedColleges.size > 0 && !allowedColleges.has(college)) {
    reasons.push("college_not_allowed");
  }

  if (year === null || year === undefined || !Number.isFinite(Number(year))) {
    reasons.push("missing_academic_year");
  } else if (
    policy.allowedAcademicYears.length > 0 &&
    !policy.allowedAcademicYears.includes(Number(year))
  ) {
    reasons.push("academic_year_not_allowed");
  }

  const dob = parseDobFromNationalId(input.nationalId);
  let age: number | null = null;
  if (!dob) {
    reasons.push("invalid_national_id");
  } else {
    age = ageOn(dob, input.referenceDate);
    if (age === null || age < policy.minAge || age > policy.maxAge) {
      reasons.push("age_out_of_range");
    }
  }

  const missingData = reasons.includes("missing_college") || reasons.includes("missing_academic_year") || reasons.includes("invalid_national_id");
  const hardReject = reasons.some((r) =>
    r === "college_not_allowed" || r === "university_not_allowed" || r === "academic_year_not_allowed" || r === "age_out_of_range"
  );

  let decision: EligibilityDecision = "accept";
  if (hardReject) decision = "reject";
  else if (missingData) decision = "flag";

  return { eligible: decision === "accept", decision, reasons, age };
}
