"use server";

import { readCourseSheet, getAuthClient } from "@/lib/googleSheets";
import { emitter } from "@/lib/emitter";

// Syncs a single student's editable data to the Round tab
export async function syncStudentRowAction(
  roundName: string,
  rowNumber: number, // 1-indexed based on the original data, but wait, rows[1] is rowNumber=2? 
  // Wait, if we use A1 notation, we need the exact row number.
  data: {
    attendance: Record<string, string>;
    tasks: Record<string, string>;
    projectGrade?: string;
    quizGrade?: string;
    bonusPoints?: string;
  }
) {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing" };
  }

  // We are going to write to columns O through Y (indices 14 to 24)
  // O-S: Attendance 1-5
  // T-V: Task 1-3
  // W: Project
  // X: Quiz
  // Y: Bonus
  const rowValues = [
    data.attendance["day 1"] || "",
    data.attendance["day 2"] || "",
    data.attendance["day 3"] || "",
    data.attendance["day 4"] || "",
    data.attendance["day 5"] || "",
    data.tasks["task 1"] || "",
    data.tasks["task 2"] || "",
    data.tasks["task 3"] || "",
    data.projectGrade || "",
    data.quizGrade || "",
    data.bonusPoints || ""
  ];

  try {
    const sheets = await getAuthClient();
    // Assuming rowNumber corresponds exactly to the spreadsheet row (e.g. 2 means row 2)
    const range = `'${roundName}'!O${rowNumber}:Y${rowNumber}`;
    
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowValues] },
    });
    
    // Broadcast the update via SSE
    emitter.emit('sync-update', {
      roundName,
      rowNumber,
      data
    });
    
    return { success: true };
  } catch (error) {
    console.error("Sync error:", error);
    return { success: false, error: "Failed to sync" };
  }
}

// Fetches the latest data for the polling mechanism
export async function pollRoundDataAction(roundName: string) {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");
  const rows = await readCourseSheet(spreadsheetId, `'${roundName}'!A:Z`);
  return rows;
}
