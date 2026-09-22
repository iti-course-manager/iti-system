"use server";

import { getAuthClient } from "@/lib/googleSheets";
import { getSystemUsers } from "@/lib/users";
import { getRequiredSession } from "@/lib/session";
import { revalidatePath } from "next/cache";

import type { StudentGrade } from "./grades-client";

export async function finalizeCourseSync(students: StudentGrade[], activeRound: string) {
  const session = await getRequiredSession();
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    return { success: false, error: "Unauthorized: Only admins can finalize courses." };
  }

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing." };
  }
  if (!activeRound) {
    return { success: false, error: "No active round specified." };
  }

  try {
    const sheets = await getAuthClient();

    // ── Part 1: Revoke staff access for this round ──
    const users = await getSystemUsers();
    const staffToUpdate: { rowIndex: number; newRoundsStr: string }[] = [];

    for (const user of users) {
      if (user.role === "instructor" || user.role === "coordinator") {
        const currentRounds = user.assignedRounds || [];
        if (currentRounds.includes(activeRound)) {
          const updatedRounds = currentRounds.filter(r => r !== activeRound);
          staffToUpdate.push({
            rowIndex: user.rowIndex,
            newRoundsStr: updatedRounds.join(','),
          });
        }
      }
    }

    // Batch update AssignedRounds (Column D) for affected staff
    if (staffToUpdate.length > 0) {
      const data = staffToUpdate.map(item => ({
        range: `'SystemUsers'!D${item.rowIndex + 1}`,
        values: [[item.newRoundsStr]],
      }));

      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data,
        },
      });
    }

    // ── Part 2: Write status to Form _Responses_1 Column R ──
    const tabTitle = "Form _Responses_1";

    // Fetch headers to find Phone column dynamically
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${tabTitle}'!A1:Z1`,
    });
    const headers = (headerRes.data.values?.[0] || []).map((h: string) =>
      String(h).toLowerCase().trim()
    );
    const phoneColIdx = headers.findIndex(
      (h: string) => h.includes("phone") || h.includes("mobile")
    );
    if (phoneColIdx === -1) {
      return { success: false, error: "Could not find Phone column in registration sheet." };
    }

    // Fetch all rows from the registration sheet
    const allRowsRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${tabTitle}'!A:Z`,
    });
    const allRows = allRowsRes.data.values || [];

    // Build a map of phone → status from the finalized students
    const statusMap = new Map<string, string>();
    const PASSING_THRESHOLD = 5; // Standard passing score
    for (const student of students) {
      const phone = student.phone.trim();
      if (phone) {
        if (student.isDisqualified || student.totalScore < PASSING_THRESHOLD || student.totalScore === 0) {
          statusMap.set(phone, "Disqualified");
        } else {
          statusMap.set(phone, "Succeeded");
        }
      }
    }

    // Match and write to Column R (index 17, so column letter = R)
    const statusUpdates: { range: string; values: string[][] }[] = [];
    for (let i = 1; i < allRows.length; i++) {
      const row = allRows[i];
      const phone = (row[phoneColIdx] || "").trim();
      if (phone && statusMap.has(phone)) {
        statusUpdates.push({
          range: `'${tabTitle}'!R${i + 1}`,
          values: [[statusMap.get(phone)!]],
        });
      }
    }

    if (statusUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: statusUpdates,
        },
      });
    }

    revalidatePath("/grades");
    revalidatePath("/classroom");

    return {
      success: true,
      message: `Finalized "${activeRound}": ${staffToUpdate.length} staff access(es) revoked, ${statusUpdates.length} student status(es) written.`,
    };
  } catch (error: unknown) {
    console.error("Finalize course error:", error);
    const msg = error instanceof Error ? error.message : "Failed to finalize course.";
    return { success: false, error: msg };
  }
}

export async function unfinalizeCourseSync(activeRound: string) {
  const session = await getRequiredSession();
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    return { success: false, error: "Unauthorized: Only admins can unfinalize courses." };
  }

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing." };
  }
  if (!activeRound) {
    return { success: false, error: "No active round specified." };
  }

  try {
    const sheets = await getAuthClient();
    const tabTitle = "Form _Responses_1";

    // 1. Fetch headers to dynamically locate the Phone and Round columns
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${tabTitle}'!A1:Z1`,
    });
    const headers = (headerRes.data.values?.[0] || []).map((h: string) =>
      String(h).toLowerCase().trim()
    );
    
    const roundColIdx = headers.findIndex((h: string) => h === "round");
    
    if (roundColIdx === -1) {
      return { success: false, error: "Could not find Round column in registration sheet." };
    }

    // 2. Fetch all rows
    const allRowsRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${tabTitle}'!A:Z`,
    });
    const allRows = allRowsRes.data.values || [];

    // 3. Find all students belonging to the activeRound and clear Column R
    const statusUpdates: { range: string; values: string[][] }[] = [];
    for (let i = 1; i < allRows.length; i++) {
      const row = allRows[i];
      const studentRound = (row[roundColIdx] || "").trim();
      
      if (studentRound === activeRound) {
        statusUpdates.push({
          range: `'${tabTitle}'!R${i + 1}`,
          values: [[""]], // Clear the cell
        });
      }
    }

    if (statusUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: statusUpdates,
        },
      });
    }

    revalidatePath("/grades");
    revalidatePath("/classroom");

    return {
      success: true,
      message: `Unfinalized "${activeRound}": Cleared final statuses for ${statusUpdates.length} students.`,
    };
  } catch (error: unknown) {
    console.error("Unfinalize course error:", error);
    const msg = error instanceof Error ? error.message : "Failed to unfinalize course.";
    return { success: false, error: msg };
  }
}
