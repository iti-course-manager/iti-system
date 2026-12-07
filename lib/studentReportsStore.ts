/**
 * Loads registration rows into report CareerApplication shape. No PII beyond
 * identity keys already on the sheet; contacts never rendered in reports.
 */

import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import type { CareerApplication } from "@/lib/studentCareer";

function lowered(headers: string[]): string[] {
  return headers.map((h) => String(h ?? "").toLowerCase().trim());
}

export async function loadReportApplications(): Promise<CareerApplication[]> {
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) return [];

  let headers: string[];
  let rows: string[][];
  try {
    [headers, rows] = await Promise.all([readRegistrationHeaders(sheetId), readMainRegistrationSheet(sheetId)]);
  } catch {
    return [];
  }
  const h = lowered(headers);
  const interviewCol = h.findIndex((x) => x === "interview");
  const roundCol = h.findIndex((x) => x === "round");
  const finalCol = h.findIndex((x) => x.includes("final status"));
  const nationalIdCol = h.findIndex((x) => x === "id" || x.includes("national"));
  const phoneCol = h.findIndex((x) => x.includes("phone")) !== -1 ? h.findIndex((x) => x.includes("phone")) : 5;
  const emailCol = h.findIndex((x) => x.includes("email"));

  return rows.map((row, index) => ({
    rowNumber: index + 2,
    timestamp: row[0] || "",
    name: row[3] || row[2] || "Unknown",
    phone: row[phoneCol] || "",
    email: emailCol !== -1 ? row[emailCol] || "" : "",
    nationalId: nationalIdCol !== -1 ? row[nationalIdCol] || "" : "",
    university: String(row[6] || "").trim(),
    faculty: String(row[7] || "").trim(),
    course: normalizeCourseName(row[9] || "") || "Unknown",
    interviewStatus: interviewCol !== -1 ? String(row[interviewCol] || "").trim() : "",
    round: roundCol !== -1 ? String(row[roundCol] || "").trim() : "",
    finalStatus: finalCol !== -1 ? String(row[finalCol] || "").trim() : "",
  }));
}
