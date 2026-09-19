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
    await appendCourseSheet(rosterSheetId, `${applicant.course}!A:D`, values);
    
    return { success: true, message: `Applicant ${applicant.name} passed and was added to the roster.` };
  } catch (error: unknown) {
    console.error("Failed to process applicant:", error);
    return { success: false, error: "Failed to save applicant to course sheet." };
  }
}
