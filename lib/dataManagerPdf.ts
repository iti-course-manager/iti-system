import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

/**
 * One-click branded PDF reports for the Data Manager (ITI dark/red theme).
 * Pure builder: returns the document so callers decide between download
 * (`doc.save`) and tests can inspect bytes without touching the DOM.
 */

export type PdfReportInput = {
  title: string;
  subtitle: string;
  columns: string[];
  rows: string[][];
  summary: { label: string; value: string }[];
};

const BLOOD: [number, number, number] = [225, 29, 72];
const PANEL: [number, number, number] = [16, 16, 22];
const INK: [number, number, number] = [244, 244, 245];
const MUTED: [number, number, number] = [142, 142, 153];

export function buildReportPdf(input: PdfReportInput): jsPDF {
  const landscape = input.columns.length > 4;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  // Header band
  doc.setFillColor(...BLOOD);
  doc.rect(0, 0, pageWidth, 86, "F");
  doc.setFillColor(...PANEL);
  doc.rect(0, 86, pageWidth, 4, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("ITI Course Manager", margin, 34);
  doc.setFontSize(13);
  doc.text(input.title, margin, 58);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(255, 220, 228);
  doc.text(input.subtitle, margin, 74);

  let cursorY = 118;

  // Summary strip
  if (input.summary.length > 0) {
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    const parts = input.summary.map((s) => `${s.label}: ${s.value}`);
    const lines = doc.splitTextToSize(parts.join("   ·   "), pageWidth - margin * 2);
    doc.text(lines, margin, cursorY);
    cursorY += lines.length * 12 + 8;
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [input.columns],
    body: input.rows,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      textColor: INK,
      fillColor: [22, 22, 30],
      lineColor: [60, 20, 30],
      lineWidth: 0.5,
      cellPadding: 6,
    },
    headStyles: {
      fillColor: [62, 10, 20],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: PANEL },
  });

  // Footers with page numbers
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      `Page ${i} of ${pages} · ITI Course Manager · ${input.subtitle}`,
      margin,
      doc.internal.pageSize.getHeight() - 20,
    );
  }

  return doc;
}
