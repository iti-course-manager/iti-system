import { jsPDF } from "jspdf";
import type { Certificate } from "@/lib/certificates";

/**
 * Internal certificate PDF (P3). Pure builder so the profile UI can decide
 * between download and print, and tests can inspect bytes without a DOM.
 * This is an internal record, not a public verification document.
 */

const BLOOD: [number, number, number] = [190, 24, 55];
const PANEL: [number, number, number] = [18, 18, 24];
const INK: [number, number, number] = [245, 245, 245];
const MUTED: [number, number, number] = [150, 150, 160];

export function buildCertificatePdf(certificate: Certificate): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 44;

  doc.setFillColor(...PANEL);
  doc.rect(0, 0, width, height, "F");
  doc.setDrawColor(...BLOOD);
  doc.setLineWidth(3);
  doc.rect(18, 18, width - 36, height - 36);
  doc.setLineWidth(0.8);
  doc.rect(28, 28, width - 56, height - 56);

  doc.setFillColor(...BLOOD);
  doc.rect(28, 28, width - 56, 58, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("ITI Course Manager", margin, 62);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Internal certificate record", width - margin, 62, { align: "right" });

  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  doc.text("Certificate of Completion", width / 2, 140, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.setTextColor(...MUTED);
  doc.text("This certifies that", width / 2, 178, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  doc.setTextColor(...INK);
  doc.text(certificate.studentName || "Student", width / 2, 216, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.setTextColor(...MUTED);
  doc.text("has successfully completed", width / 2, 250, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...INK);
  doc.text(certificate.course || "Course", width / 2, 284, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text(
    [certificate.round ? `Round: ${certificate.round}` : "", `Result: ${certificate.result || "Pass"}`]
      .filter(Boolean)
      .join("     ·     "),
    width / 2,
    312,
    { align: "center" },
  );

  doc.setDrawColor(...BLOOD);
  doc.setLineWidth(0.8);
  doc.line(margin, 340, width - margin, 340);

  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(`Certificate ID: ${certificate.certificateId}`, margin, 364);
  doc.text(`Issued: ${certificate.issuedAt}`, width / 2, 364, { align: "center" });
  doc.text(`Issued by: ${certificate.issuedBy || "—"}`, width - margin, 364, { align: "right" });

  doc.text(`Total: ${certificate.total || "—"}`, margin, 380);
  doc.text(`Status: ${certificate.status}`, width / 2, 380, { align: "center" });
  doc.text(`Template v${certificate.templateVersion}`, width - margin, 380, { align: "right" });

  doc.setFontSize(8);
  doc.setTextColor(120, 120, 130);
  doc.text(
    "Internal record. Verify against the Certificates tab; this PDF is not a public verification document.",
    width / 2,
    height - 44,
    { align: "center" },
  );

  return doc;
}
