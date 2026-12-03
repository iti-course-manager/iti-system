"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isSystemAdmin } from "@/lib/authGate";
import { updateSheetRow, deleteSheetRow, addSheetRow, invalidateTabCache } from "@/lib/googleSheets";
import { revalidatePath } from "next/cache";

async function requireSystemAdmin(): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (!isSystemAdmin(session?.user.role)) {
    return { success: false, error: "Unauthorized" };
  }
  return { success: true };
}

export async function updateRowAction(tabName: string, rowNumber: number, rowData: string[]) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    await updateSheetRow(tabName, rowNumber, rowData);
    invalidateTabCache(tabName);
    revalidatePath("/(dashboard)/data-manager", "page");
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

export async function deleteRowAction(tabName: string, sheetId: number, startIndex: number) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    await deleteSheetRow(sheetId, startIndex);
    invalidateTabCache(tabName);
    revalidatePath("/(dashboard)/data-manager", "page");
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

export async function addRowAction(tabName: string, rowData: string[]) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    await addSheetRow(tabName, rowData);
    invalidateTabCache(tabName);
    revalidatePath("/(dashboard)/data-manager", "page");
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}
