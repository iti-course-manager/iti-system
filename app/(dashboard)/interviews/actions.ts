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

import { allocateToRound, updateRoundStatuses } from "@/lib/googleSheets";
import { getAuthClient } from "@/lib/googleSheets";
import { revalidatePath } from "next/cache";

function getColumnLetter(colIndex: number) {
  let letter = '';
  while (colIndex >= 0) {
    letter = String.fromCharCode((colIndex % 26) + 65) + letter;
    colIndex = Math.floor(colIndex / 26) - 1;
  }
  return letter;
}

export async function updateInterviewStatusAction(phone: string, status: string) {
  try {
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");
    const sheets = await getAuthClient();
    
    // 1. Fetch headers to find Interview_Status and Phone column indexes
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'Form_Responses_1'!A1:ZZ1`,
    });
    const headers = headerRes.data.values?.[0] || [];
    const statusColIndex = headers.findIndex((h: any) => String(h).toLowerCase().trim() === "interview");
    const phoneColIndex = headers.findIndex((h: any) => String(h).toLowerCase().includes('phone') || String(h).includes('رقم') || String(h).toLowerCase().includes('whatsapp'));

    if (statusColIndex === -1) {
      return { success: false, error: "Interview column not found in Google Sheet." };
    }
    if (phoneColIndex === -1) {
      return { success: false, error: "Phone column not found in Google Sheet." };
    }

    // 2. Fetch all data to find the matching phone number
    const dataRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'Form_Responses_1'!A:ZZ`,
    });
    const rows = dataRes.data.values || [];
    
    let targetRowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][phoneColIndex] && String(rows[i][phoneColIndex]).trim() === phone.trim()) {
        targetRowIndex = i;
        break;
      }
    }

    if (targetRowIndex === -1) {
      return { success: false, error: "Student not found by phone number." };
    }

    const colLetter = getColumnLetter(statusColIndex);
    const rowNumber = targetRowIndex + 1; // +1 because array is 0-indexed and Google Sheets is 1-indexed

    // Write directly to Form_Responses_1
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'Form_Responses_1'!${colLetter}${rowNumber}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[status]] },
    });
    
    revalidatePath("/(dashboard)/interviews");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to update status:", error);
    return { success: false, error: "Failed to update status" };
  }
}

export async function syncEmptyInterviewStatuses(spreadsheetId: string) {
  try {
    const sheets = await getAuthClient();
    
    // Fetch all data
    const dataRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'Form_Responses_1'!A:ZZ`,
    });
    const rows = dataRes.data.values || [];
    if (rows.length === 0) return { success: true };
    
    const headers = rows[0];
    const interviewColIndex = headers.findIndex((h: any) => String(h).toLowerCase().trim() === "interview");
    const courseColIndex = headers.findIndex((h: any) => String(h).toLowerCase().includes("course"));
    
    if (interviewColIndex === -1 || courseColIndex === -1) {
      return { success: false, error: "Missing Interview or Course column" };
    }

    const colLetter = getColumnLetter(interviewColIndex);
    const updates = [];

    // Loop through all data rows (skip header)
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const currentStatus = row.length > interviewColIndex ? row[interviewColIndex] : undefined;
      
      if (currentStatus !== undefined && currentStatus !== null && currentStatus.toString().trim() !== '') {
        continue;
      }
      
      const course = String(row[courseColIndex] || "").toLowerCase();
      const isPython1 = course.includes('python') && (course.includes('lvl 1') || course.includes('level 1') || course.includes('lvl1') || course.includes('1'));
      const newStatus = isPython1 ? "Pass" : "Waitlist";
      
      updates.push({
        range: `'Form_Responses_1'!${colLetter}${i + 1}`,
        values: [[newStatus]]
      });
    }

    if (updates.length > 0) {
      // Use batchUpdate
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: updates
        }
      });
      console.log(`Synced ${updates.length} empty interview statuses.`);
    }
    
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to sync interview statuses:", error);
    return { success: false, error: "Failed to sync statuses" };
  }
}

export async function allocateToRoundAction(roundName: string, payload: { originalRow: (string | number | boolean)[], status: "Passed" | "Rejected", rowNumber: number }[]) {
  try {
    const passedPayload = payload.filter(p => p.status === "Passed");
    const passedRows = passedPayload.map(p => p.originalRow);
    
    if (passedRows.length > 0) {
      await allocateToRound(roundName, passedRows);
      
      // Update the "Round" column for passed students on the Main Registration Sheet
      await updateRoundStatuses(roundName, passedPayload.map(p => ({ rowNumber: p.rowNumber })));
    }
    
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
