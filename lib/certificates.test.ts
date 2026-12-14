import { describe, expect, it } from "vitest";
import {
  CERTIFICATE_HEADERS,
  buildCertificateId,
  checkCertificateEligibility,
  findActiveCertificate,
  findCertificateByVerificationCode,
  isCertificateStatus,
  parseCertificateRow,
  parseCertificateRows,
  serializeCertificate,
  toCertificateVerification,
  type Certificate,
} from "@/lib/certificates";

const base: Certificate = {
  certificateId: "CERT-Python-L1-Python-L1-R1-4567",
  nationalId: "29801011234567",
  studentName: "Ahmed Samy",
  course: "Python L1",
  round: "Python L1 R1",
  total: "88",
  result: "Pass",
  issuedAt: "2026-12-03T10:00:00.000Z",
  issuedBy: "admin@iti.local",
  status: "issued",
  templateVersion: "1",
};

describe("buildCertificateId", () => {
  it("is deterministic for the same identity triple", () => {
    const input = { nationalId: "29801011234567", course: "Python L1", round: "Python L1 R1" };
    expect(buildCertificateId(input)).toBe(buildCertificateId(input));
  });

  it("separates courses and rounds and never exposes the full ID", () => {
    const a = buildCertificateId({ nationalId: "29801011234567", course: "Python L1", round: "R1" });
    const b = buildCertificateId({ nationalId: "29801011234567", course: "SQL", round: "R1" });
    const c = buildCertificateId({ nationalId: "29801011234567", course: "Python L1", round: "R2" });
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toContain("29801011234567");
    expect(a.endsWith("4567")).toBe(true);
  });
});

describe("checkCertificateEligibility", () => {
  const eligibleInput = {
    nationalId: "29801011234567",
    finalized: true,
    finalStatus: "Pass",
    existing: [] as Certificate[],
  };

  it("accepts a finalized Pass with a valid ID and no active certificate", () => {
    expect(checkCertificateEligibility(eligibleInput)).toEqual({ eligible: true });
  });

  it("rejects an invalid or missing National ID", () => {
    expect(checkCertificateEligibility({ ...eligibleInput, nationalId: "" }).eligible).toBe(false);
    expect(checkCertificateEligibility({ ...eligibleInput, nationalId: "29801" }).eligible).toBe(false);
  });

  it("rejects rounds that are not finalized", () => {
    expect(checkCertificateEligibility({ ...eligibleInput, finalized: false }).eligible).toBe(false);
  });

  it("rejects any finalized verdict other than Pass", () => {
    expect(checkCertificateEligibility({ ...eligibleInput, finalStatus: "Disqualified" }).eligible).toBe(false);
    expect(checkCertificateEligibility({ ...eligibleInput, finalStatus: "" }).eligible).toBe(false);
  });

  it("rejects a duplicate while an issued certificate exists", () => {
    expect(
      checkCertificateEligibility({ ...eligibleInput, existing: [base] }).eligible,
    ).toBe(false);
  });

  it("allows re-issue after a revocation", () => {
    expect(
      checkCertificateEligibility({
        ...eligibleInput,
        existing: [{ ...base, status: "revoked" }],
      }),
    ).toEqual({ eligible: true });
  });
});

describe("parseCertificateRow", () => {
  it("parses the canonical header contract", () => {
    expect(CERTIFICATE_HEADERS).toEqual([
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
    ]);
    const row = serializeCertificate(base);
    expect(row).toHaveLength(CERTIFICATE_HEADERS.length);
    expect(parseCertificateRow(row)).toEqual(base);
  });

  it("rejects rows without an id and defaults the template version", () => {
    expect(parseCertificateRow(["", "29801011234567"])).toBeNull();
    const parsed = parseCertificateRow([
      "CERT-1",
      "29801011234567",
      "Ahmed",
      "Python",
      "R1",
      "88",
      "Pass",
      "2026-12-03",
      "admin",
      "issued",
      "",
    ]);
    expect(parsed?.templateVersion).toBe("1");
  });

  it("parses a sheet block and skips the header row", () => {
    const rows = [CERTIFICATE_HEADERS, serializeCertificate(base), []];
    const parsed = parseCertificateRows(rows as string[][]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.certificateId).toBe(base.certificateId);
  });
});

describe("certificate status helpers", () => {
  it("finds only active certificates for a triple", () => {
    const other: Certificate = { ...base, certificateId: "CERT-2", round: "R2" };
    const revoked: Certificate = { ...base, certificateId: "CERT-3", status: "revoked" };
    expect(
      findActiveCertificate([revoked, other, base], {
        nationalId: base.nationalId,
        course: base.course,
        round: base.round,
      })?.certificateId,
    ).toBe(base.certificateId);
    expect(
      findActiveCertificate([revoked], {
        nationalId: base.nationalId,
        course: base.course,
        round: base.round,
      }),
    ).toBeUndefined();
  });

  it("recognizes the two valid statuses only", () => {
    expect(isCertificateStatus("issued")).toBe(true);
    expect(isCertificateStatus("revoked")).toBe(true);
    expect(isCertificateStatus("deleted")).toBe(false);
    expect(isCertificateStatus("")).toBe(false);
  });
});

describe("public certificate verification", () => {
  const revoked: Certificate = { ...base, certificateId: "CERT-REVOKED-1", status: "revoked" };

  it("looks up a certificate by verification code, ignoring case and padding", () => {
    expect(
      findCertificateByVerificationCode([revoked, base], `  ${base.certificateId.toLowerCase()}  `)
        ?.certificateId,
    ).toBe(base.certificateId);
  });

  it("returns undefined for blank or unknown codes", () => {
    expect(findCertificateByVerificationCode([base], "   ")).toBeUndefined();
    expect(findCertificateByVerificationCode([base], "CERT-DOES-NOT-EXIST")).toBeUndefined();
  });

  it("exposes a public view without the National ID", () => {
    const view = toCertificateVerification(base);
    expect(view).toMatchObject({
      certificateId: base.certificateId,
      studentName: base.studentName,
      course: base.course,
      result: base.result,
      status: "issued",
      valid: true,
    });
    expect("nationalId" in view).toBe(false);
    expect(JSON.stringify(view)).not.toContain(base.nationalId);
  });

  it("marks a revoked certificate as not valid", () => {
    const view = toCertificateVerification(revoked);
    expect(view.status).toBe("revoked");
    expect(view.valid).toBe(false);
  });
});
