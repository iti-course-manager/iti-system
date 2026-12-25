"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isSystemAdmin } from "@/lib/authGate";
import {
  updateSheetRow,
  deleteSheetRow,
  addSheetRow,
  invalidateTabCache,
  getAllTabsWithIds,
  getSettingsTabsWithIds,
  getSettingsSpreadsheetId,
  getAuthClient,
  isSystemTab,
  syncSheetTabToDb,
} from "@/lib/googleSheets";
import { enqueueBatchJob, type BatchEntry } from "@/lib/sheetsWriteQueue";
import { isReadOnlyTab, isDangerZoneConfirmed, type TabSource } from "@/lib/dataManagerTabs";
import { getColumnLetter } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { isRoundFinalized } from "@/lib/finalized";
import { asSheetText } from "@/lib/validators";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";

async function requireSystemAdmin(): Promise<{ success: true; email: string } | { success: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (!isSystemAdmin(session?.user.role)) {
    return { success: false, error: "Unauthorized" };
  }
  return { success: true, email: session?.user.email || "" };
}

type ResolvedTab = { source: TabSource; spreadsheetId: string; readOnly: boolean; sheetId?: number };

/** Server-side tab resolution — NEVER trust client source/spreadsheet/readOnly. */
async function resolveTab(tabName: string): Promise<ResolvedTab | null> {
  const [main, settings, finalized] = await Promise.all([
    getAllTabsWithIds().catch(() => [] as { title: string; sheetId: number }[]),
    getSettingsTabsWithIds().catch(() => [] as { title: string; sheetId: number }[]),
    getFinalizedRounds().catch(() => []),
  ]);
  const inMain = main.find((t) => t.title === tabName);
  if (inMain) {
    return {
      source: "main",
      spreadsheetId: process.env.MAIN_SPREADSHEET_ID || "",
      readOnly: isReadOnlyTab("main", tabName, isSystemTab) || isRoundFinalized(finalized, tabName),
      sheetId: inMain.sheetId,
    };
  }
  const inSettings = settings.find((t) => t.title === tabName);
  if (inSettings) {
    let settingsId = "";
    try { settingsId = getSettingsSpreadsheetId(); } catch { /* required for settings writes */ }
    return { source: "settings", spreadsheetId: settingsId, readOnly: true, sheetId: inSettings.sheetId };
  }
  return null;
}

function readOnlyError(tab: ResolvedTab, tabName: string): { success: false; error: string } {
  return { success: false, error: `Tab "${tabName}" is read-only in Data Manager` };
}

// ---------- single-row (existing) ----------

export async function updateRowAction(tabName: string, rowNumber: number, rowData: string[]) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    if (!Number.isInteger(rowNumber) || rowNumber < 2) {
      return { success: false, error: "Invalid row number (header row cannot be edited)" };
    }
    const tab = await resolveTab(tabName);
    if (!tab) return { success: false, error: `Tab "${tabName}" not found` };
    if (tab.readOnly) return readOnlyError(tab, tabName);
    await updateSheetRow(tabName, rowNumber, rowData, tab.spreadsheetId);
    invalidateTabCache(tabName);
    revalidatePath("/(dashboard)/data-manager", "page");
    try { await logActivity({ actor: gate.email, action: "system-change", round: tabName, detail: `Updated row ${rowNumber} in ${tabName}` }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

export async function deleteRowAction(tabName: string, _sheetId: number, startIndex: number) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    if (!Number.isInteger(startIndex) || startIndex < 1) {
      return { success: false, error: "Invalid row index (header row cannot be deleted)" };
    }
    const tab = await resolveTab(tabName);
    if (!tab) return { success: false, error: `Tab "${tabName}" not found` };
    if (tab.readOnly) return readOnlyError(tab, tabName);
    if (tab.sheetId === undefined) return { success: false, error: `Sheet ID unavailable for "${tabName}"` };
    // Always use server-resolved tab.sheetId, never the client-supplied sheetId.
    await deleteSheetRow(tab.sheetId, startIndex, tab.spreadsheetId); // deleteDimension 0-based
    invalidateTabCache(tabName);
    if (tab.source === "main") {
      await syncSheetTabToDb(tabName).catch((e) =>
        console.error("Failed to mirror deleted row to DB:", e),
      );
    }
    revalidatePath("/(dashboard)/data-manager", "page");
    try { await logActivity({ actor: gate.email, action: "system-change", round: tabName, detail: `Deleted row ${startIndex + 1} from ${tabName}` }); } catch {}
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
    const tab = await resolveTab(tabName);
    if (!tab) return { success: false, error: `Tab "${tabName}" not found` };
    if (tab.readOnly) return readOnlyError(tab, tabName);
    await addSheetRow(tabName, rowData, tab.spreadsheetId);
    invalidateTabCache(tabName);
    revalidatePath("/(dashboard)/data-manager", "page");
    try { await logActivity({ actor: gate.email, action: "system-change", round: tabName, detail: `Added row to ${tabName}` }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

// ---------- DANGER ZONE: bulk edits / deletes ----------

export type BulkUpdate = { rowNumber: number; rowData: string[] };

/** Bulk cell edits -> serialized write queue. Requires danger-zone ack. */
export async function bulkUpdateRowsAction(
  tabName: string,
  updates: BulkUpdate[],
  danger: { confirmDanger?: boolean; token?: string },
) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    const tab = await resolveTab(tabName);
    if (!tab) return { success: false, error: `Tab "${tabName}" not found` };
    if (tab.readOnly) return readOnlyError(tab, tabName);
    if (tab.sheetId === undefined) return { success: false, error: `Sheet ID unavailable for "${tabName}"` };
    if (!isDangerZoneConfirmed(danger?.confirmDanger, danger?.token)) {
      return { success: false, error: "Danger zone: bulk edit requires explicit confirmation + token" };
    }
    const valid = (updates ?? []).filter((u) => Number.isInteger(u.rowNumber) && u.rowNumber >= 2 && Array.isArray(u.rowData));
    if (valid.length === 0) return { success: false, error: "No valid updates" };

    const entries: BatchEntry[] = [];
    for (const u of valid) {
      const width = Math.max(1, u.rowData.length);
      entries.push({
        range: `'${tabName}'!A${u.rowNumber}:${getColumnLetter(width - 1)}${u.rowNumber}`,
        values: [u.rowData.map((cell) => asSheetText(String(cell ?? "")))],
      });
    }

    const { jobId, total } = enqueueBatchJob({
      label: `Bulk edit ${valid.length} rows in ${tabName}`,
      spreadsheetId: tab.spreadsheetId,
      entries,
      createdBy: gate.email,
      invalidateTabs: [tabName],
    });
    invalidateTabCache(tabName);
    revalidatePath("/(dashboard)/data-manager", "page");
    try { await logActivity({ actor: gate.email, action: "system-change", round: tabName, detail: `Bulk updated ${valid.length} rows in ${tabName}` }); } catch {}
    return { success: true, jobId, total };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}

/** Bulk row deletes (0-based startIndex). Requires danger-zone ack. */
export async function bulkDeleteRowsAction(
  tabName: string,
  _sheetId: number,
  startIndices: number[],
  danger: { confirmDanger?: boolean; token?: string },
) {
  const gate = await requireSystemAdmin();
  if (!gate.success) return gate;
  try {
    const tab = await resolveTab(tabName);
    if (!tab) return { success: false, error: `Tab "${tabName}" not found` };
    if (tab.readOnly) return readOnlyError(tab, tabName);
    if (tab.sheetId === undefined) return { success: false, error: `Sheet ID unavailable for "${tabName}"` };
    if (!isDangerZoneConfirmed(danger?.confirmDanger, danger?.token)) {
      return { success: false, error: "Danger zone: bulk delete requires explicit confirmation + token" };
    }
    const idxs = [...new Set((startIndices ?? []).filter((n) => Number.isInteger(n) && n >= 1))] // never delete header row
      .sort((a, b) => b - a); // delete bottom-up so indices stay valid
    if (idxs.length === 0) return { success: false, error: "No valid rows to delete" };

    const sheets = await getAuthClient();
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: tab.spreadsheetId,
      requestBody: {
        requests: idxs.map((startIndex) => ({
          // Always use server-resolved tab.sheetId, never the client-supplied sheetId.
          deleteDimension: { range: { sheetId: tab.sheetId, dimension: "ROWS", startIndex, endIndex: startIndex + 1 } },
        })),
      },
    });
    invalidateTabCache(tabName);
    if (tab.source === "main") {
      await syncSheetTabToDb(tabName).catch((e) =>
        console.error("Failed to mirror bulk delete to DB:", e),
      );
    }
    revalidatePath("/(dashboard)/data-manager", "page");
    try { await logActivity({ actor: gate.email, action: "system-change", round: tabName, detail: `Bulk deleted ${idxs.length} rows from ${tabName}` }); } catch {}
    return { success: true, deleted: idxs.length };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed";
    return { success: false, error: msg };
  }
}
