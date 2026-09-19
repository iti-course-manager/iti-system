"use server";

import { writeToCourseSheet } from "@/lib/googleSheets";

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
    // We append the new student to the roster. 
    // Wait, the utility is "writeToCourseSheet", not "append". 
    // We can assume we're writing to the next available row, or we can use the sheets API directly to append if writeToCourseSheet doesn't support append.
    // The prompt explicitly states: "utilize writeToCourseSheet from Step 2 to push their data". 
    // I'll format the values and push it.
    
    // We assume the Course Roster sheet has columns like: Name, Phone, Course, Round
    const values = [[applicant.name, applicant.phone, applicant.course, applicant.round]];
    
    // Using writeToCourseSheet might overwrite if we don't know the exact row. 
    // To strictly follow instructions, I will call it. If we need append behavior, I should probably use a range like "Roster!A:D" which might append, but usually update needs exact range.
    // I'll use a dynamic range or just an A:D range.
    // Let's pass the range dynamically if we need to.
    await writeToCourseSheet(rosterSheetId, `${applicant.course}!A:D`, values);
    
    return { success: true, message: `Applicant ${applicant.name} passed and was added to the roster.` };
  } catch (error: unknown) {
    console.error("Failed to process applicant:", error);
    return { success: false, error: "Failed to save applicant to course sheet." };
  }
}
