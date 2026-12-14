import { validateEgyptianNationalId } from "@/lib/validators";

/**
 * Certificates (P3) — pure model, row contract, and eligibility rules.
 *
 * Certificates are keyed by the National ID + course + round triple. A
 * certificate is never deleted: revoking flips `status` to "revoked" so the
 * historic record survives, and a new certificate may then be issued for the
 * same triple.
 *
 * This module must stay free of server-only imports (googleapis, fs) so the
 * profile/career UI can import the types and helpers.
 */

export const CERTIFICATE_HEADERS = [
  "CertificateId",
  "NationalId",
  "StudentName",
  "Course",
  "Round",
  "Total",
  "Result",
  "IssuedAt",
  "IssuedBy",
  "Status",
  "TemplateVersion",
] as const;

export type CertificateStatus = "issued" | "revoked";

export type Certificate = {
  certificateId: string;
  nationalId: string;
  studentName: string;
  course: string;
  round: string;
  total: string;
  result: string;
  issuedAt: string;
  issuedBy: string;
  status: CertificateStatus;
  templateVersion: string;
};

export const CERTIFICATES_TAB = "Certificates";
export const DEFAULT_CERTIFICATE_TEMPLATE_VERSION = "1";

function cell(value: string | undefined): string {
  return String(value ?? "").trim();
}

/** Digits-only identity normalization (sheet markers/spaces/dashes stripped). */
export function normalizeCertificateNationalId(raw: string | undefined | null): string {
  if (!raw) return "";
  return String(raw).replace(/[^\d]/g, "");
}

export function isCertificateStatus(value: string): value is CertificateStatus {
  return value === "issued" || value === "revoked";
}

function slug(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Deterministic, human-readable id for the (NationalId, Course, Round) triple.
 * Only the last four ID digits are exposed so the sheet/PDF never carry the
 * full identity key in an id column.
 */
export function buildCertificateId(input: {
  nationalId: string;
  course: string;
  round: string;
}): string {
  const digits = normalizeCertificateNationalId(input.nationalId);
  const suffix = digits.slice(-4) || "0000";
  const parts = [slug(input.course), slug(input.round)].filter(Boolean);
  return ["CERT", ...parts, suffix].join("-");
}

export function serializeCertificate(certificate: Certificate): string[] {
  return [
    certificate.certificateId,
    certificate.nationalId,
    certificate.studentName,
    certificate.course,
    certificate.round,
    certificate.total,
    certificate.result,
    certificate.issuedAt,
    certificate.issuedBy,
    certificate.status,
    certificate.templateVersion,
  ];
}

/** Returns null for blank/short rows so sheet padding never becomes a record. */
export function parseCertificateRow(row: string[] | undefined): Certificate | null {
  if (!row) return null;
  const certificateId = cell(row[0]);
  if (!certificateId) return null;
  const statusRaw = cell(row[9]).toLowerCase();
  return {
    certificateId,
    nationalId: normalizeCertificateNationalId(row[1]),
    studentName: cell(row[2]),
    course: cell(row[3]),
    round: cell(row[4]),
    total: cell(row[5]),
    result: cell(row[6]),
    issuedAt: cell(row[7]),
    issuedBy: cell(row[8]),
    status: isCertificateStatus(statusRaw) ? statusRaw : "issued",
    templateVersion: cell(row[10]) || DEFAULT_CERTIFICATE_TEMPLATE_VERSION,
  };
}

export function parseCertificateRows(rows: string[][]): Certificate[] {
  if (!rows || rows.length === 0) return [];
  const first = rows[0];
  const hasHeader = cell(first?.[0]).toLowerCase() === CERTIFICATE_HEADERS[0].toLowerCase();
  const body = hasHeader ? rows.slice(1) : rows;
  return body
    .map(parseCertificateRow)
    .filter((certificate): certificate is Certificate => certificate !== null);
}

export type CertificateTriple = {
  nationalId: string;
  course: string;
  round: string;
};

/** First active (issued) certificate for a triple, ignoring revoked history. */
export function findActiveCertificate(
  certificates: Certificate[],
  triple: CertificateTriple,
): Certificate | undefined {
  const nationalId = normalizeCertificateNationalId(triple.nationalId);
  const course = triple.course.trim();
  const round = triple.round.trim();
  return certificates.find(
    (certificate) =>
      certificate.status === "issued" &&
      normalizeCertificateNationalId(certificate.nationalId) === nationalId &&
      certificate.course.trim() === course &&
      certificate.round.trim() === round,
  );
}

/** Public verification view: never includes the National ID or issuer. */
export type CertificateVerification = {
  certificateId: string;
  studentName: string;
  course: string;
  result: string;
  issuedAt: string;
  status: CertificateStatus;
  valid: boolean;
};

/**
 * Looks up a certificate by its human-readable id (the verification code),
 * ignoring case and surrounding whitespace. Blank/unknown codes return
 * undefined.
 */
export function findCertificateByVerificationCode(
  certificates: Certificate[],
  code: string | undefined | null,
): Certificate | undefined {
  const normalized = String(code ?? "").trim().toLowerCase();
  if (!normalized) return undefined;
  return (certificates ?? []).find(
    (certificate) => certificate.certificateId.trim().toLowerCase() === normalized,
  );
}

/** Projects a certificate into the safe public view used by /verify. */
export function toCertificateVerification(
  certificate: Certificate,
): CertificateVerification {
  return {
    certificateId: certificate.certificateId,
    studentName: certificate.studentName,
    course: certificate.course,
    result: certificate.result,
    issuedAt: certificate.issuedAt,
    status: certificate.status,
    valid: certificate.status === "issued",
  };
}

export type CertificateEligibilityInput = {
  nationalId: string;
  finalized: boolean;
  finalStatus: string;
  /** Certificates already on file; used to block duplicate active issues. */
  existing?: Certificate[];
  /** When provided, duplicate checks are scoped to this course/round. */
  course?: string;
  round?: string;
};

export type CertificateEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

/**
 * Certificates may only be issued for a finalized Pass with a structurally
 * valid National ID, and at most one active certificate per triple.
 */
export function checkCertificateEligibility(
  input: CertificateEligibilityInput,
): CertificateEligibility {
  const nationalId = normalizeCertificateNationalId(input.nationalId);
  if (!/^\d{14}$/.test(nationalId) || !validateEgyptianNationalId(nationalId).valid) {
    return {
      eligible: false,
      reason: "A structurally valid 14-digit National ID is required.",
    };
  }
  if (!input.finalized) {
    return { eligible: false, reason: "Certificates are only issued for finalized rounds." };
  }
  if (input.finalStatus.trim() !== "Pass") {
    return { eligible: false, reason: "Certificates are only issued for a finalized Pass." };
  }
  const active = (input.existing ?? []).filter(
    (certificate) =>
      certificate.status === "issued" &&
      (input.course === undefined || certificate.course.trim() === input.course.trim()) &&
      (input.round === undefined || certificate.round.trim() === input.round.trim()),
  );
  if (active.length > 0) {
    return {
      eligible: false,
      reason: "An active certificate already exists for this student, course, and round.",
    };
  }
  return { eligible: true };
}
