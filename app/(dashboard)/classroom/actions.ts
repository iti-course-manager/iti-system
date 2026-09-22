"use server";

import { readCourseSheet, getAuthClient, insertRoundColumn, removeRoundColumn, getColumnLetter, getAllTabsWithIds } from "@/lib/googleSheets";
import { emitter } from "@/lib/emitter";
import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

// Syncs a single student's editable data to the Round tab
export async function syncStudentRowAction(
  roundName: string,
  rowNumber: number, 
  startColIndex: number,
  values: string[],
  data: any // Used for SSE broadcast
) {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing" };
  }

  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "admin" && session.user.role !== "system_admin" && !(session.user.role === "instructor" && session.user.assignedRounds?.includes(roundName)))) {
      throw new Error("Unauthorized: Cannot modify data for this round");
    }

    const sheets = await getAuthClient();
    const startColLetter = getColumnLetter(startColIndex);
    const endColLetter = getColumnLetter(startColIndex + values.length - 1);
    const range = `'${roundName}'!${startColLetter}${rowNumber}:${endColLetter}${rowNumber}`;
    
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [values] },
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

export async function addRoundColumnAction(roundName: string, insertIndex: number, newHeaderText: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "admin" && session.user.role !== "system_admin" && !(session.user.role === "instructor" && session.user.assignedRounds?.includes(roundName)))) {
      throw new Error("Unauthorized: Cannot modify structure for this round");
    }

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    await insertRoundColumn(tab.sheetId, roundName, insertIndex, newHeaderText);
    revalidatePath("/classroom");
    return { success: true };
  } catch (error: unknown) {
    console.error("Add column error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to add column" };
  }
}

export async function removeRoundColumnAction(roundName: string, deleteIndex: number) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "admin" && session.user.role !== "system_admin" && !(session.user.role === "instructor" && session.user.assignedRounds?.includes(roundName)))) {
      throw new Error("Unauthorized: Cannot modify structure for this round");
    }

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    await removeRoundColumn(tab.sheetId, deleteIndex);
    revalidatePath("/classroom");
    return { success: true };
  } catch (error: unknown) {
    console.error("Remove column error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to remove column" };
  }
}

export async function deleteRoundAction(roundName: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "admin" && session.user.role !== "system_admin")) {
      throw new Error("Unauthorized: Only admins can delete rounds");
    }

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            deleteSheet: {
              sheetId: tab.sheetId,
            }
          }
        ]
      }
    });

    revalidatePath("/classroom");
    return { success: true };
  } catch (error: unknown) {
    console.error("Delete round error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to delete round" };
  }
}

export async function kickStudentFromRoundAction(phone: string, activeRound: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "admin" && session.user.role !== "system_admin")) {
      throw new Error("Unauthorized: Only admins can kick students");
    }

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    // Step A: Remove from Classroom
    const tabs = await getAllTabsWithIds();
    const roundTab = tabs.find(t => t.title === activeRound);
    if (!roundTab) throw new Error("Round tab not found");

    const roundDataRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${activeRound}'!A:Z`,
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    
    const roundRows = roundDataRes.data.values || [];
    const roundRowIndex = roundRows.findIndex(row => String(row[1]).trim() === String(phone).trim() || String(row[5]).trim() === String(phone).trim() || (row.some(c => String(c).trim() === String(phone).trim()))); // Assuming phone is in col 1 or 5
    
    if (roundRowIndex !== -1) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              deleteDimension: {
                range: {
                  sheetId: roundTab.sheetId,
                  dimension: "ROWS",
                  startIndex: roundRowIndex,
                  endIndex: roundRowIndex + 1
                }
              }
            }
          ]
        }
      });
    }

    // Step B: Reset Master Sheet
    const mainTabTitle = 'Form _Responses_1';
    const mainDataRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${mainTabTitle}'!A:Z`,
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    const mainRows = mainDataRes.data.values || [];
    
    const headers = mainRows[0] || [];
    const roundColIndex = headers.findIndex(h => String(h).toLowerCase().trim() === "round");
    
    if (roundColIndex !== -1) {
      // Find row in main sheet by phone (usually col 5 is Phone based on standard ITI sheet layout, but check anywhere)
      const mainRowIndex = mainRows.findIndex(row => row.some(cell => String(cell).trim() === String(phone).trim()));
      
      if (mainRowIndex !== -1) {
        const colLetter = getColumnLetter(roundColIndex);
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'${mainTabTitle}'!${colLetter}${mainRowIndex + 1}`,
          valueInputOption: "USER_ENTERED",
          requestBody: { values: [[""]] }
        });
      }
    }

    // Step C: Revalidate
    revalidatePath("/classroom");
    revalidatePath("/interviews");
    return { success: true };
  } catch (error: unknown) {
    console.error("Kick student error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to kick student" };
  }
}
export async function toggleStaffForRound(email: string, roundName: string, assign: boolean) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== "admin" && session.user.role !== "system_admin")) {
      throw new Error("Unauthorized: Only admins can assign staff");
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    const { getSystemUsers } = await import("@/lib/users");
    const users = await getSystemUsers();
    const targetUser = users.find(u => u.email === email.toLowerCase().trim());

    if (!targetUser) throw new Error("Staff member not found");

    let currentRounds = targetUser.assignedRounds || [];
    
    if (assign) {
      if (!currentRounds.includes(roundName)) {
        currentRounds.push(roundName);
      }
    } else {
      currentRounds = currentRounds.filter(r => r !== roundName);
    }

    const newRoundsStr = currentRounds.join(", ");
    
    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!D${targetUser.rowIndex + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[newRoundsStr]],
      },
    });

    revalidatePath("/classroom");
    return { success: true };
  } catch (error: unknown) {
    console.error("Assign staff error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to assign staff" };
  }
}
