import { describe, expect, it } from "vitest";
import { buildCertificatePdf } from "@/lib/certificatePdf";
import type { Certificate } from "@/lib/certificates";

const certificate: Certificate = {
  certificateId: "CERT-Python-L1-R1-4567",
  nationalId: "29801011234567",
  studentName: "Ahmed Samy",
  course: "Python L1",
  round: "Python L1 R1",
  total: "88",
  result: "Pass",
  issuedAt: "2026-12-03T00:00:00.000Z",
  issuedBy: "admin@iti.local",
  status: "issued",
  templateVersion: "1",
};

describe("buildCertificatePdf", () => {
  it("produces a non-empty landscape PDF", () => {
    const doc = buildCertificatePdf(certificate);
    const bytes = doc.output("arraybuffer") as ArrayBuffer;
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(doc.getNumberOfPages()).toBe(1);
    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight());
  });

  it("renders revoked and partially filled records without throwing", () => {
    expect(() =>
      buildCertificatePdf({
        ...certificate,
        status: "revoked",
        studentName: "",
        course: "",
        total: "",
        issuedBy: "",
      }),
    ).not.toThrow();
  });
});
