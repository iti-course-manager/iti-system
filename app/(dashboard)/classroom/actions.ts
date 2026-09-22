"use server";

import { readCourseSheet, getAuthClient, insertRoundColumn, removeRoundColumn, getColumnLetter, getAllTabsWithIds } from "@/lib/googleSheets";
import { emitter } from "@/lib/emitter";
import { revalidatePath } from "next/cache";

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
    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    await insertRoundColumn(tab.sheetId, roundName, insertIndex, newHeaderText);
    revalidatePath("/(dashboard)/classroom", "page");
    return { success: true };
  } catch (error: unknown) {
    console.error("Add column error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to add column" };
  }
}

export async function removeRoundColumnAction(roundName: string, deleteIndex: number) {
  try {
    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    await removeRoundColumn(tab.sheetId, deleteIndex);
    revalidatePath("/(dashboard)/classroom", "page");
    return { success: true };
  } catch (error: unknown) {
    console.error("Remove column error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to remove column" };
  }
}
