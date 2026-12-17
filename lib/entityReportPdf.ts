import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export type EntityReportKpi = {
  label: string;
  value: string;
};

export type EntityReportNote = {
  heading: string;
  body: string;
};

export type EntityReportTable = {
  title: string;
  headers: string[];
  rows: string[][];
};

export type EntityReportSpec = {
  filename: string;
  category: string;
  title: string;
  subtitle?: string;
  generatedBy?: string;
  metadata?: { label: string; value: string }[];
  kpis?: EntityReportKpi[];
  notes?: EntityReportNote[];
  tables: EntityReportTable[];
};

function sanitizeCsvCell(raw: string): string {
  const cleaned = String(raw ?? "")
    .replace(/^[\u0000-\u001F\uFEFF\u200B]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  const safe = /^[=+\-@\t\r|]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "report"
  );
}

export function downloadEntityReportPdf(spec: EntityReportSpec): void {
  const hasWideTable = spec.tables.some((t) => t.headers.length >= 7);
  const doc = new jsPDF({
    orientation: hasWideTable ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const maxY = pageHeight - 40;
  let y = 36;

  // Branded ITI Command Header Banner
  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, pageWidth, 88, "F");
  doc.setFillColor(227, 6, 19);
  doc.rect(0, 84, pageWidth, 4, "F");

  doc.setTextColor(34, 211, 238);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`ITI COURSE MANAGER // ${spec.category.toUpperCase()}`, margin, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(spec.title, margin, 51, { maxWidth: pageWidth - margin * 2 });

  doc.setTextColor(148, 163, 184);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const subParts = [
    spec.subtitle,
    `Generated ${new Date().toLocaleString()}`,
    spec.generatedBy ? `By ${spec.generatedBy}` : "",
  ].filter(Boolean);
  doc.text(subParts.join("  ·  "), margin, 70, { maxWidth: pageWidth - margin * 2 });

  y = 108;

  // Metadata strip
  if (spec.metadata && spec.metadata.length > 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    const metaHeight = Math.ceil(spec.metadata.length / 2) * 18 + 14;
    doc.roundedRect(margin, y, pageWidth - margin * 2, metaHeight, 6, 6, "FD");
    doc.setFontSize(9);
    const colWidth = (pageWidth - margin * 2) / 2 - 16;
    spec.metadata.forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = margin + 12 + col * ((pageWidth - margin * 2) / 2);
      const lineY = y + 18 + row * 18;
      doc.setFont("helvetica", "bold");
      doc.setTextColor(100, 116, 139);
      doc.text(`${m.label}: `, x, lineY);
      const labelW = doc.getTextWidth(`${m.label}: `);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(15, 23, 42);
      doc.text(m.value || "—", x + labelW, lineY, {
        maxWidth: Math.max(40, colWidth - labelW),
      });
    });
    y += metaHeight + 16;
  }

  // KPI strip
  if (spec.kpis && spec.kpis.length > 0) {
    const gap = 8;
    const count = Math.min(spec.kpis.length, 4);
    const cardW = (pageWidth - margin * 2 - gap * (count - 1)) / count;
    spec.kpis.slice(0, 4).forEach((kpi, idx) => {
      const x = margin + idx * (cardW + gap);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, cardW, 46, 6, 6, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(kpi.label.toUpperCase(), x + 10, y + 16, { maxWidth: cardW - 20 });
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(kpi.value || "0", x + 10, y + 36, { maxWidth: cardW - 20 });
    });
    y += 62;
  }

  // Narrative notes (line-by-line pagination so long syllabi never clip)
  if (spec.notes && spec.notes.length > 0) {
    for (const note of spec.notes) {
      if (!note.body.trim()) continue;
      if (y + 28 > maxY) {
        doc.addPage();
        y = 40;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(note.heading, margin, y);
      y += 14;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      const wrapped = doc.splitTextToSize(note.body.trim(), pageWidth - margin * 2) as string[];
      for (const line of wrapped) {
        if (y + 13 > maxY) {
          doc.addPage();
          y = 40;
        }
        doc.text(line, margin, y);
        y += 13;
      }
      y += 10;
    }
  }

  // Structured tables
  for (const table of spec.tables) {
    if (y + 60 > maxY) {
      doc.addPage();
      y = 40;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(table.title, margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [table.headers],
      body:
        table.rows.length > 0
          ? table.rows
          : [[{ content: "No records available", colSpan: Math.max(1, table.headers.length) }]],
      margin: { left: margin, right: margin },
      styles: { fontSize: 8.5, cellPadding: 5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 20;
  }

  const date = new Date().toISOString().slice(0, 10);
  doc.save(`iti-${slug(spec.filename)}-${date}.pdf`);
}

export function buildEntityReportCsvContent(spec: EntityReportSpec): string {
  const lines: string[] = [];
  lines.push([sanitizeCsvCell(spec.title), sanitizeCsvCell(new Date().toLocaleString())].join(","));
  if (spec.subtitle) {
    lines.push(sanitizeCsvCell(spec.subtitle));
  }
  if (spec.metadata && spec.metadata.length > 0) {
    lines.push("");
    for (const m of spec.metadata) {
      lines.push([sanitizeCsvCell(m.label), sanitizeCsvCell(m.value)].join(","));
    }
  }
  if (spec.kpis && spec.kpis.length > 0) {
    lines.push("");
    lines.push(spec.kpis.map((k) => sanitizeCsvCell(k.label)).join(","));
    lines.push(spec.kpis.map((k) => sanitizeCsvCell(k.value)).join(","));
  }
  if (spec.notes && spec.notes.length > 0) {
    for (const note of spec.notes) {
      if (!note.body.trim()) continue;
      lines.push("");
      lines.push([sanitizeCsvCell(note.heading), sanitizeCsvCell(note.body)].join(","));
    }
  }
  for (const table of spec.tables) {
    lines.push("");
    lines.push(sanitizeCsvCell(`=== ${table.title} ===`));
    lines.push(table.headers.map(sanitizeCsvCell).join(","));
    for (const row of table.rows) {
      lines.push(row.map(sanitizeCsvCell).join(","));
    }
  }
  return lines.join("\r\n");
}

export function downloadEntityReportCsv(spec: EntityReportSpec): void {
  const bom = "\uFEFF";
  const blob = new Blob([bom + buildEntityReportCsvContent(spec)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `iti-${slug(spec.filename)}-${date}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
