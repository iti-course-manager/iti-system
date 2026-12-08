import { jsPDF } from "jspdf";
import QRCode from "qrcode";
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

function buildCertificateQrPayload(cert: Pick<Certificate, "certificateId" | "studentName" | "course" | "round" | "result" | "issuedAt" | "status">): string {
  // Never include national ID.
  return [
    "ITI-CERT",
    `id:${cert.certificateId}`,
    `name:${cert.studentName}`,
    `course:${cert.course}`,
    `round:${cert.round}`,
    `result:${cert.result}`,
    `issued:${cert.issuedAt}`,
    `status:${cert.status}`,
  ].join("|");
}

function drawQr(doc: jsPDF, payload: string, x: number, y: number, size: number): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const qr = (QRCode as any).create(payload, { errorCorrectionLevel: "M" });
    if (!qr?.modules) return false;
    const count = qr.modules.size as number;
    const cell = size / count;
    doc.setFillColor(255, 255, 255);
    doc.rect(x - 4, y - 4, size + 8, size + 8, "F");
    doc.setFillColor(0, 0, 0);
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.modules.get(row, col)) {
          doc.rect(x + col * cell, y + row * cell, cell + 0.2, cell + 0.2, "F");
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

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
  doc.text("ITI — INTERNAL COURSE CERTIFICATE", margin + 16, 62);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...MUTED);
  doc.text("Internal record. Not a public verification document.", margin + 16, 104);

  doc.setTextColor(...INK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  doc.text("This certifies that", margin + 16, 150);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(34);
  doc.text(certificate.studentName || "Student", margin + 16, 190);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  doc.setTextColor(...MUTED);
  doc.text("has successfully completed", margin + 16, 224);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  doc.setTextColor(...INK);
  doc.text(certificate.course || "Course", margin + 16, 260);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.setTextColor(...MUTED);
  doc.text(`Round: ${certificate.round || "-"}`, margin + 16, 292);
  doc.text(`Final result: ${certificate.result || "-"}    Total: ${certificate.total || "-"}`, margin + 16, 314);
  doc.text(`Issued at: ${certificate.issuedAt || "-"}`, margin + 16, 336);

  doc.setDrawColor(...BLOOD);
  doc.line(margin + 16, height - 120, margin + 280, height - 120);
  doc.setFontSize(10);
  doc.text("Authorized by ITI", margin + 16, height - 104);

  const qrPayload = buildCertificateQrPayload(certificate);
  const qrSize = 110;
  const qrX = width - margin - qrSize - 16;
  const qrY = height - margin - qrSize - 36;
  const drew = drawQr(doc, qrPayload, qrX, qrY, qrSize);
  if (drew) {
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text("Scan to verify", qrX + 28, qrY + qrSize + 14);
  }

  doc.setFontSize(9);
  doc.setTextColor(120, 120, 130);
  const idLine = `Certificate ID: ${certificate.certificateId}`;
  doc.text(idLine, margin + 16, height - 56);
  const statusLine = `Status: ${certificate.status}    Template: v${certificate.templateVersion}`;
  doc.text(statusLine, margin + 16, height - 42);

  return doc;
}

export function certificatePdfFileName(certificate: Certificate): string {
  const safe = (value: string) =>
    value.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "certificate";
  return `${safe(certificate.course)}-${safe(certificate.round)}-${safe(certificate.certificateId)}.pdf`;
}
