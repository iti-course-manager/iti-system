"use server";

import { appendCourseSheet } from "@/lib/googleSheets";

export async function processApplicantStatus(applicant: { id: string; name: string; phone: string; course: string; round: string; }, status: "Pass" | "Fail") {
  if (status === "Fail") {
    // If they fail, we just ignore them and do nothing for now, as they don't get added to the roster.
    return { success: true, message: `Applicant ${applicant.name} failed and was skipped.` };
  }

  // If "Pass", write them to the course sheet
  const rosterSheetId = process.env.COURSE_ROSTER_SHEET_ID;
  if (!rosterSheetId) {
    return { success: false, error: "COURSE_ROSTER_SHEET_ID environment variable is missing." };
  }

  try {
    const values = [[applicant.name, applicant.phone, applicant.course, applicant.round]];
    await appendCourseSheet(rosterSheetId, `'${applicant.course}'!A:D`, values);
    
    return { success: true, message: `Applicant ${applicant.name} passed and was added to the roster.` };
  } catch (error: unknown) {
    console.error("Failed to process applicant:", error);
    return { success: false, error: "Failed to save applicant to course sheet." };
  }
}

import { allocateToRound, updateInterviewStatuses, updateRoundStatuses } from "@/lib/googleSheets";
import { revalidatePath } from "next/cache";

export async function allocateToRoundAction(roundName: string, payload: { originalRow: (string | number | boolean)[], status: "Passed" | "Rejected", rowNumber: number }[]) {
  try {
    const passedPayload = payload.filter(p => p.status === "Passed");
    const passedRows = passedPayload.map(p => p.originalRow);
    
    if (passedRows.length > 0) {
      await allocateToRound(roundName, passedRows);
      
      // Update the "Round" column for passed students on the Main Registration Sheet
      await updateRoundStatuses(roundName, passedPayload.map(p => ({ rowNumber: p.rowNumber })));
    }
    
    // Update the interview column on the Main Registration Sheet
    await updateInterviewStatuses(payload);
    
    // Refresh any pages that depend on this data
    revalidatePath("/(dashboard)/classroom", "page");
    revalidatePath("/(dashboard)/interviews", "page");

    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to allocate to round:", error);
    const msg = error instanceof Error ? error.message : "Failed to allocate";
    return { success: false, error: msg };
  }
}
