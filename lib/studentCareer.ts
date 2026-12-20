import type { Certificate } from "@/lib/certificates";
import { parseSheetDate } from "@/lib/dates";
import {
  formatBirthdate,
  normalizeEgyptianPhone,
  validateEgyptianNationalId,
} from "@/lib/validators";

/**
 * Student 360° career assembly (pure). Joins Form_Responses_1 application rows
 * with round-tab enrollments on the normalized National ID (P3), falling back
 * to the normalized phone when a profile has no ID yet. Statuses are
 * current-state snapshots; the sheet keeps no change history, so the career is
 * a union of rows, not a timeline of edits. Application timestamps are the
 * career's dates (round tabs carry Day N labels, never calendar dates).
 *
 * Identity keys are internal join inputs only: `buildStudentCareer` always
 * strips phone/national ID from enrollment rows and scrubs personal data for
 * viewers without contact permission.
 */

export function normalizeCareerPhone(raw: string | undefined | null): string {
  if (!raw) return "";
  // Single phone-normalization implementation lives in validators;
  // the join only needs digits-or-empty.
  const digits = normalizeEgyptianPhone(String(raw));
  return digits === "" ? "" : digits;
}

/** Strips sheet text markers, spaces, and dashes; returns digits-or-empty. */
export function normalizeCareerNationalId(raw: string | undefined | null): string {
  if (!raw) return "";
  return String(raw).replace(/[^\d]/g, "");
}

export type CareerApplication = {
  rowNumber: number;
  timestamp: string;
  name: string;
  phone: string;
  email: string;
  nationalId: string;
  university: string;
  faculty: string;
  course: string;
  interviewStatus: string;
  round: string;
  finalStatus: string;
};

export type CareerEnrollment = {
  round: string;
  course: string;
  status: string;
  presentDays: number;
  totalDays: number;
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  projectGrade: string;
  quizGrade: string;
  bonusPoints: string;
  total: string;
  finalStatus: string;
  finalized: boolean;
  /** Join key only — never returned to the client by buildStudentCareer. */
  nationalId?: string;
  /** Join key only — never returned to the client by buildStudentCareer. */
  phone?: string;
};

export type CareerPersonal = {
  birthdate: string;
  gender: string;
  governorate: string;
};

export type CareerSummary = {
  applicationCount: number;
  roundCount: number;
  interviewPasses: number;
  coursePasses: number;
  interviewApprovals: number;
  interviewRejections: number;
  certificateCount: number;
  courseFails: number;
};

export type StudentCareer = {
  displayName: string;
  /** Empty when the viewer may not see contact/identity columns. */
  nationalId: string;
  /** Empty when the viewer may not see contact columns. */
  phone: string;
  /** Derived birthdate/gender/governorate; null without a valid visible ID. */
  personal: CareerPersonal | null;
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
  certificates: Certificate[];
  summary: CareerSummary;
  conflicts: CareerMatchConflict[];
  identityIncomplete: boolean;
};

export type CareerMatchConflictKind = "id-phone-mismatch" | "multiple-ids";

export type CareerMatchConflict = {
  kind: CareerMatchConflictKind;
  message: string;
};

export type CareerMatch = {
  /** Which key resolved the identity: the National ID or the phone fallback. */
  matchedBy: "national-id" | "phone";
  /** Resolved ID; empty when the profile has no usable National ID yet. */
  nationalId: string;
  phone: string;
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
  conflicts: CareerMatchConflict[];
  /** True when no National ID could be resolved (phone-only legacy profile). */
  identityIncomplete: boolean;
};

type IdentityRow = {
  phone?: string;
  nationalId?: string;
};

const APPROVED_STATUSES = new Set(["Pass", "Approved"]);
const REJECTED_STATUSES = new Set(["Reject", "Rejected"]);
const FAILED_ENROLLMENT_STATUSES = new Set(["Disqualified", "Fail"]);

function timestampRank(ts: string): number {
  if (ts.trim() === "") return -Infinity;
  const parsed = parseSheetDate(ts);
  return parsed ? parsed.getTime() : -Infinity;
}

function derivePersonal(nationalId: string): CareerPersonal | null {
  if (!nationalId) return null;
  const result = validateEgyptianNationalId(nationalId);
  if (!result.valid || !result.info) return null;
  return {
    birthdate: formatBirthdate(result.info.birthdate),
    gender: result.info.gender,
    governorate: result.info.governorate,
  };
}

/** Explicit field copy so join-only identity keys can never leak to clients. */
function toClientEnrollment(enrollment: CareerEnrollment): CareerEnrollment {
  return {
    round: enrollment.round,
    course: enrollment.course,
    status: enrollment.status,
    presentDays: enrollment.presentDays,
    totalDays: enrollment.totalDays,
    attendance: enrollment.attendance,
    tasks: enrollment.tasks,
    projectGrade: enrollment.projectGrade,
    quizGrade: enrollment.quizGrade,
    bonusPoints: enrollment.bonusPoints,
    total: enrollment.total,
    finalStatus: enrollment.finalStatus,
    finalized: enrollment.finalized,
  };
}

/**
 * Resolves a student's identity and the rows that belong to that person.
 *
 * Resolution order: the queried National ID → the ID implied by phone-matching
 * rows (phone fallback) → phone-only. Rows carrying another non-empty ID are
 * never merged into a different identity; instead the conflict is reported.
 */
export function matchStudentCareer(input: {
  nationalId?: string;
  phone: string;
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
}): CareerMatch {
  const phone = normalizeCareerPhone(input.phone);
  const queryId = normalizeCareerNationalId(input.nationalId);
  const rows: IdentityRow[] = [...input.applications, ...input.enrollments];

  const idMatchesQuery =
    queryId !== "" &&
    rows.some((row) => normalizeCareerNationalId(row.nationalId) === queryId);

  const matchedBy: CareerMatch["matchedBy"] = idMatchesQuery ? "national-id" : "phone";
  const conflicts: CareerMatchConflict[] = [];

  let resolvedId = "";
  if (idMatchesQuery) {
    resolvedId = queryId;
  } else if (phone !== "") {
    // Phone fallback: only adopt an ID when every phone-matching row agrees.
    const phoneIds = new Set<string>();
    rows.forEach((row) => {
      if (normalizeCareerPhone(row.phone) !== phone) return;
      const rowId = normalizeCareerNationalId(row.nationalId);
      if (rowId) phoneIds.add(rowId);
    });
    if (phoneIds.size === 1) {
      resolvedId = [...phoneIds][0]!;
    } else if (phoneIds.size > 1) {
      conflicts.push({
        kind: "multiple-ids",
        message: "Multiple National IDs share this phone number; identity was not merged.",
      });
    }
  }

  let idPhones: Set<string> | null = null;
  if (matchedBy === "national-id") {
    idPhones = new Set<string>();
    for (const row of rows) {
      if (normalizeCareerNationalId(row.nationalId) !== resolvedId) continue;
      const rp = normalizeCareerPhone(row.phone);
      if (rp) idPhones.add(rp);
    }
  }

  const effectivePhone =
    phone || (idPhones && idPhones.size === 1 ? [...idPhones][0]! : "");
  const resolvedPhone = phone || (idPhones ? ([...idPhones][0] ?? "") : "");

  const includesRow = (row: IdentityRow): boolean => {
    const rowId = normalizeCareerNationalId(row.nationalId);
    const rowPhone = normalizeCareerPhone(row.phone);
    const phoneMatches = effectivePhone !== "" && rowPhone === effectivePhone;

    if (matchedBy === "national-id") {
      // ID wins: a row with a different non-empty ID is always a different person.
      if (rowId !== "") return rowId === resolvedId;
      return phoneMatches;
    }
    // Phone mode: the phone must match, and a row with a conflicting ID is excluded.
    if (!phoneMatches) return false;
    if (resolvedId !== "" && rowId !== "" && rowId !== resolvedId) return false;
    return true;
  };

  if (matchedBy === "national-id") {
    const mismatchedPhone =
      phone !== ""
        ? rows.some((row) => {
            if (normalizeCareerNationalId(row.nationalId) !== resolvedId) return false;
            const rowPhone = normalizeCareerPhone(row.phone);
            return rowPhone !== "" && rowPhone !== phone;
          })
        : (idPhones?.size ?? 0) > 1;
    if (mismatchedPhone) {
      conflicts.push({
        kind: "id-phone-mismatch",
        message: "A row with this National ID carries a different phone number.",
      });
    }
  }

  return {
    matchedBy,
    nationalId: resolvedId,
    phone: resolvedPhone,
    applications: input.applications.filter(includesRow),
    enrollments: input.enrollments.filter(includesRow),
    conflicts,
    identityIncomplete: resolvedId === "",
  };
}

export function buildStudentCareer(input: {
  nationalId?: string;
  phone: string;
  displayName: string;
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
  certificates?: Certificate[];
  conflicts?: CareerMatchConflict[];
  identityIncomplete?: boolean;
  canViewContact: boolean;
}): StudentCareer {
  const applications = [...input.applications].sort(
    (a, b) => timestampRank(b.timestamp) - timestampRank(a.timestamp),
  );
  const certificates = [...(input.certificates ?? [])].sort(
    (a, b) => timestampRank(b.issuedAt) - timestampRank(a.issuedAt),
  );
  const nationalId = normalizeCareerNationalId(input.nationalId);
  const scrubbed = input.canViewContact
    ? applications
    : applications.map((a) => ({ ...a, phone: "", email: "", nationalId: "" }));
  const scrubbedCertificates = input.canViewContact
    ? certificates
    : certificates.map((certificate) => ({ ...certificate, nationalId: "", issuedBy: "" }));

  return {
    displayName: input.displayName,
    nationalId: input.canViewContact ? nationalId : "",
    phone: input.canViewContact ? input.phone : "",
    personal: input.canViewContact ? derivePersonal(nationalId) : null,
    applications: scrubbed,
    enrollments: input.enrollments.map(toClientEnrollment),
    certificates: scrubbedCertificates,
    summary: {
      applicationCount: applications.length,
      roundCount: input.enrollments.length,
      interviewPasses: applications.filter((a) => APPROVED_STATUSES.has(a.interviewStatus)).length,
      coursePasses: input.enrollments.filter((e) => e.status === "Pass").length,
      interviewApprovals: applications.filter((a) => APPROVED_STATUSES.has(a.interviewStatus)).length,
      interviewRejections: applications.filter((a) => REJECTED_STATUSES.has(a.interviewStatus)).length,
      certificateCount: certificates.filter((c) => c.status === "issued").length,
      courseFails: input.enrollments.filter((e) => FAILED_ENROLLMENT_STATUSES.has(e.status)).length,
    },
    conflicts: input.conflicts ?? [],
    identityIncomplete: input.identityIncomplete ?? nationalId === "",
  };
}

/**
 * Builds one 360° career per unique student across all applications and
 * round enrollments. Identity is resolved via `matchStudentCareer`
 * (National ID first, phone fallback), so a student appearing in multiple
 * rounds or with a legacy phone-only row is grouped once. Certificates are
 * matched to the resolved National ID. Contact columns are scrubbed unless
 * `canViewContact` is true (staff see everything; students/other viewers
 * get redacted contact data).
 */
export function buildStudentCareers(input: {
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
  certificates?: Certificate[];
  canViewContact?: boolean;
}): StudentCareer[] {
  const { applications, enrollments, certificates = [], canViewContact = false } = input;

  // Collect unique identity seeds (National ID preferred, phone fallback)
  // from both applications and enrollments.
  const seeds = new Map<string, { nationalId: string; phone: string }>();
  const addSeed = (nationalId: string, phone: string) => {
    const key = nationalId || phone;
    if (!key) return;
    if (!seeds.has(key)) seeds.set(key, { nationalId, phone });
  };
  for (const app of applications) {
    addSeed(normalizeCareerNationalId(app.nationalId), normalizeCareerPhone(app.phone));
  }
  for (const enr of enrollments) {
    addSeed(
      normalizeCareerNationalId(enr.nationalId),
      normalizeCareerPhone(enr.phone),
    );
  }

  const careers: StudentCareer[] = [];
  const seenCanonical = new Set<string>();
  for (const seed of seeds.values()) {
    const match = matchStudentCareer({
      nationalId: seed.nationalId || undefined,
      phone: seed.phone,
      applications,
      enrollments,
    });
    const canonicalKey = match.nationalId || match.phone || seed.phone || seed.nationalId;
    if (canonicalKey && seenCanonical.has(canonicalKey)) continue;
    if (canonicalKey) seenCanonical.add(canonicalKey);

    const latestApp = [...match.applications].sort(
      (a, b) => timestampRank(b.timestamp) - timestampRank(a.timestamp),
    )[0];
    const displayName =
      latestApp?.name || (canViewContact ? seed.phone || seed.nationalId : "") || "Student";

    // Match certificates to this student by National ID.
    const studentCerts = certificates.filter((c) => {
      const cid = normalizeCareerNationalId(c.nationalId);
      if (cid && match.nationalId && cid === match.nationalId) return true;
      return false;
    });

    careers.push(
      buildStudentCareer({
        nationalId: match.nationalId,
        phone: match.phone || seed.phone,
        displayName,
        applications: match.applications,
        enrollments: match.enrollments,
        certificates: studentCerts,
        conflicts: match.conflicts,
        identityIncomplete: match.identityIncomplete,
        canViewContact,
      }),
    );
  }

  return careers.sort((a, b) => {
    const ta = parseSheetDate(a.applications[0]?.timestamp ?? "");
    const tb = parseSheetDate(b.applications[0]?.timestamp ?? "");
    if (!ta && !tb) return 0;
    if (!ta) return 1;
    if (!tb) return -1;
    return tb.getTime() - ta.getTime();
  });
}

