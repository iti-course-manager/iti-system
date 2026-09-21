"use server";

import { updateSheetRow, deleteSheetRow, addSheetRow } from "@/lib/googleSheets";
import { revalidatePath } from "next/cache";

export async function updateRowAction(tabName: string, rowNumber: number, rowData: string[]) {
  try {
    await updateSheetRow(tabName, rowNumber, rowData);
    revalidatePath("/(dashboard)/data-manager", "page");
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

export async function deleteRowAction(sheetId: number, startIndex: number) {
  try {
    await deleteSheetRow(sheetId, startIndex);
    revalidatePath("/(dashboard)/data-manager", "page");
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

export async function addRowAction(tabName: string, rowData: string[]) {
  try {
    await addSheetRow(tabName, rowData);
    revalidatePath("/(dashboard)/data-manager", "page");
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}
