"use server";

import {
  filterRoundTabs,
  getMainSheetTabs,
  readCourseSheet,
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getRequiredSession } from "@/lib/session";
import { logActivity } from "@/lib/activityLogStore";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import {
  issueCertificate,
  revokeCertificate,
} from "@/lib/certificateStore";
import {
  normalizeCertificateNationalId,
  type Certificate,
} from "@/lib/certificates";
import { normalizeCourseName } from "@/lib/normalizeCourse";

/**
 * Certificate writes (P3). Certificates are issued only for a finalized Pass
 * and revoked in place, never deleted. The server re-reads the round row so a
 * client can never claim eligibility it does not have.
 */

export type IssueCertificateResult =
  | { success: true; certificate: Certificate }
  | { success: false; error: string };

export type RevokeCertificateResult = { success: true } | { success: false; error: string };

function headerIndex(headers: string[], predicate: (h: string) => boolean): number {
  return headers.findIndex((h) => predicate(h.toLowerCase().trim()));
}

function cell(row: string[], index: number): string {
  return index === -1 ? "" : String(row[index] ?? "").trim();
}

export async function issueCertificateAction(input: {
  nationalId: string;
  round: string;
}): Promise<IssueCertificateResult> {
  const session = await getRequiredSession();
  const role = session.user.role;
  if (role !== "admin" && role !== "system_admin") {
    return { success: false, error: "Only administrators can issue certificates." };
  }

  const nationalId = normalizeCertificateNationalId(input.nationalId);
  const round = String(input.round || "").trim();
  if (!nationalId) return { success: false, error: "A National ID is required." };
  if (!round) return { success: false, error: "A round is required." };

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) return { success: false, error: "Sheets are not configured." };

  let roundTabs: string[];
  let finalized: Awaited<ReturnType<typeof getFinalizedRounds>>;
  let rows: string[][];
  try {
    const tabs = await getMainSheetTabs();
    roundTabs = filterRoundTabs(tabs);
    if (!roundTabs.includes(round)) {
      return { success: false, error: "Unknown round." };
    }
    [finalized, rows] = await Promise.all([
      getFinalizedRounds(),
      readCourseSheet(sheetId, `'${round}'!A:ZZ`),
    ]);
  } catch (error) {
    console.error("Certificate eligibility read failed:", error);
    return { success: false, error: "Failed to load the round." };
  }
  if (rows.length === 0) return { success: false, error: "The round is empty." };

  const headers = rows[0].map((h) => String(h));
  const nationalIdCol = headerIndex(headers, (h) => h === "id" || h.includes("national"));
  if (nationalIdCol === -1) {
    return { success: false, error: "The round tab has no National ID column." };
  }
  const finalStatusCol = headerIndex(headers, (h) => h.includes("final status"));
  const totalCol = headerIndex(headers, (h) => h === "total");

  const row = rows
    .slice(1)
    .find((candidate) => normalizeCertificateNationalId(cell(candidate, nationalIdCol)) === nationalId);
  if (!row) return { success: false, error: "Student not found in this round." };

  const studentName = cell(row, 3) || cell(row, 2) || "Student";
  const course = normalizeCourseName(cell(row, 9)) || round;
  let finalStatus = cell(row, finalStatusCol);
  if (!finalStatus) {
    // finalizeCourseSync writes Final Status to Form_Responses_1; look it up there
    // scoped strictly to this student + this round.
    try {
      const [regHeaders, regRows] = await Promise.all([
        readRegistrationHeaders(sheetId),
        readMainRegistrationSheet(sheetId),
      ]);
      const regIdCol = headerIndex(regHeaders, (h) => h === "id" || h.includes("national"));
      const regRoundCol = headerIndex(regHeaders, (h) => h === "round");
      const regFinalCol = headerIndex(regHeaders, (h) => h.includes("final status"));
      if (regFinalCol !== -1) {
        const regMatch = regRows.find((r) => {
          const idMatches =
            regIdCol !== -1 &&
            normalizeCertificateNationalId(cell(r, regIdCol)) === nationalId;
          const roundMatches = regRoundCol === -1 || cell(r, regRoundCol) === round;
          return idMatches && roundMatches;
        });
        if (regMatch) {
          const rawFinal = cell(regMatch, regFinalCol);
          finalStatus = rawFinal.toLowerCase() === "succeeded" ? "Pass" : rawFinal;
        }
      }
    } catch {
      // Leave finalStatus empty on read error (fail closed).
    }
  } else if (finalStatus.toLowerCase() === "succeeded") {
    finalStatus = "Pass";
  }
  const finalizedRound = finalized.some((entry) => entry.round === round);

  const result = await issueCertificate({
    nationalId,
    studentName,
    course,
    round,
    total: cell(row, totalCol),
    result: finalStatus || "Pass",
    finalized: finalizedRound,
    finalStatus,
    issuedBy: session.user.email || "",
  });
  if (result.success) {
    emitDashboardUpdate("certificate");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round, detail: `Issued certificate for ${studentName || nationalId.slice(-4)} (${course})` }); } catch {}
  }
  return result;
}

export async function revokeCertificateAction(certificateId: string): Promise<RevokeCertificateResult> {
  const session = await getRequiredSession();
  const role = session.user.role;
  if (role !== "admin" && role !== "system_admin") {
    return { success: false, error: "Only administrators can revoke certificates." };
  }
  const result = await revokeCertificate(certificateId, session.user.email || "");
  if (result.success) {
    emitDashboardUpdate("certificate");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Revoked certificate ${certificateId}` }); } catch {}
  }
  return result;
}
