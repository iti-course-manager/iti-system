/**
 * Server-only manual tasks IO (DB-first, Sheets backup).
 */

import { cache } from "react";
import { randomUUID } from "node:crypto";
import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache, updateSheetRow } from "@/lib/googleSheets";
import { getCollection, saveDb } from "@/lib/db";
import { getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { activeOnly, isSoftDeleted } from "@/lib/softDelete";
async function refreshChat() { try { const { invalidateChatCache } = await import("@/lib/chatStore"); invalidateChatCache(); } catch {} }
import {
  MANUAL_TASK_HEADERS,
  MANUAL_TASKS_TAB,
  normalizeManualTaskStatus,
  parseManualTaskRow,
  serializeManualTask,
  type ManualTask,
} from "@/lib/manualTasks";

const cacheTtlMs = 30_000;
let cacheBox: { data: ManualTask[]; ts: number } | null = null;
function invalidate() { cacheBox = null; }

async function ensureTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ addSheet: { properties: { title: MANUAL_TASKS_TAB, gridProperties: { frozenRowCount: 1 } } } }] },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${MANUAL_TASKS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [MANUAL_TASK_HEADERS as unknown as string[]] },
  });
  invalidateTabsCache();
}

export async function fetchManualTasksFromSheets(): Promise<ManualTask[]> {
  let spreadsheetId = "";
  try { spreadsheetId = getSettingsSpreadsheetId(); } catch { return []; }
  const sheets = await getAuthClient();
  let response;
  try {
    response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${MANUAL_TASKS_TAB}'!A:L` });
  } catch (error: unknown) {
    const err = error as { code?: number; message?: string };
    if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
      await ensureTab(spreadsheetId);
      return [];
    }
    throw error;
  }
  const rows = response.data.values || [];
  return rows.slice(1).map((r) => parseManualTaskRow(r as string[])).filter((t): t is ManualTask => Boolean(t));
}

async function fetchRowsWithRefs(): Promise<Array<ManualTask & { rowNumber: number; sheetId: number }>> {
  let spreadsheetId = "";
  try { spreadsheetId = getSettingsSpreadsheetId(); } catch { return []; }
  const tabs = await getSettingsTabsWithIds();
  const tab = tabs.find((t) => t.title === MANUAL_TASKS_TAB);
  if (!tab) return [];
  const sheets = await getAuthClient();
  let response;
  try {
    response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${MANUAL_TASKS_TAB}'!A:L` });
  } catch { return []; }
  const rows = response.data.values || [];
  return rows.slice(1).map((row, index) => {
    const task = parseManualTaskRow(row as string[]);
    if (!task) return null;
    return { ...task, rowNumber: index + 2, sheetId: tab.sheetId };
  }).filter((t): t is ManualTask & { rowNumber: number; sheetId: number } => Boolean(t));
}

function docToManualTask(d: Record<string, unknown>): ManualTask {
  return {
    id: String(d.id || ""),
    title: String(d.title || ""),
    details: String(d.details || ""),
    course: String(d.course || ""),
    round: String(d.round || ""),
    when: String(d.when || ""),
    assignees: Array.isArray(d.assignees) ? d.assignees.map((x) => String(x).toLowerCase()) : String(d.assignees || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
    status: normalizeManualTaskStatus(d.status),
    createdBy: String(d.createdBy || ""),
    createdAt: String(d.createdAt || ""),
    updatedAt: String(d.updatedAt || ""),
    deletedAt: String(d.deletedAt || "").trim() || null,
  };
}

async function getFromDb(): Promise<ManualTask[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("manual_tasks")
      : ((await getCollection("manual_tasks")).find() as Record<string, unknown>[]);
    return docs.map(docToManualTask).filter((t) => t.id && t.title && !isSoftDeleted(t));
  } catch { return []; }
}

export const getManualTasks = cache(async (): Promise<ManualTask[]> => {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  const fromDb = await getFromDb();
  if (fromDb.length > 0) {
    cacheBox = { data: fromDb, ts: Date.now() };
    return fromDb;
  }
  try {
    const fromSheetsRaw = await fetchManualTasksFromSheets();
    const fromSheets = activeOnly(fromSheetsRaw);
    cacheBox = { data: fromSheets, ts: Date.now() };
    if (fromSheets.length > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const t of fromSheets) await upsertDocument("manual_tasks", t.id, t as unknown as Record<string, unknown>);
          } else {
            const col = await getCollection("manual_tasks");
            for (const t of fromSheets) {
              const existing = col.findOne({ id: t.id } as object);
              if (existing) Object.assign(existing, t);
              else col.insert(t as unknown as Record<string, unknown>);
            }
            await saveDb();
          }
        } catch (e) { console.error("Failed to populate manual tasks DB:", e); }
      })();
    }
    return fromSheets;
  } catch {
    return [];
  }
});

async function upsertDb(task: ManualTask) {
  if (pgDocumentsEnabled()) {
    await upsertDocument("manual_tasks", task.id, task as unknown as Record<string, unknown>);
    return;
  }
  const col = await getCollection("manual_tasks");
  const existing = col.findOne({ id: task.id } as object) as Record<string, unknown> | null;
  if (existing) Object.assign(existing, task);
  else col.insert(task as unknown as Record<string, unknown>);
  await saveDb();
}

export async function upsertManualTask(input: {
  id?: string;
  title: string;
  details?: string;
  course?: string;
  round?: string;
  when?: string;
  assignees?: string[];
  status?: ManualTask["status"];
  createdBy: string;
}): Promise<{ success: boolean; task?: ManualTask; error?: string }> {
  try {
    const title = String(input.title || "").trim();
    if (!title) return { success: false, error: "Task title is required." };
    const now = new Date().toISOString();
    const existing = (await getManualTasks()).find((t) => t.id === input.id);
    const task: ManualTask = {
      id: input.id || `task-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
      title,
      details: String(input.details || "").trim(),
      course: String(input.course || "").trim(),
      round: String(input.round || "").trim(),
      when: String(input.when || "").trim(),
      assignees: (input.assignees || []).map((e) => e.trim().toLowerCase()).filter(Boolean),
      status: normalizeManualTaskStatus(input.status ?? existing?.status ?? "open"),
      createdBy: existing?.createdBy || input.createdBy,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await upsertDb(task);
    invalidate();
    void refreshChat();

    // Sheets backup best-effort
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const tabs = await getSettingsTabsWithIds();
      if (!tabs.some((t) => t.title === MANUAL_TASKS_TAB)) await ensureTab(spreadsheetId);
      const rows = await fetchRowsWithRefs();
      const existingRow = rows.find((r) => r.id === task.id);
      if (existingRow) await updateSheetRow(MANUAL_TASKS_TAB, existingRow.rowNumber, serializeManualTask(task), spreadsheetId);
      else await addSheetRow(MANUAL_TASKS_TAB, serializeManualTask(task), spreadsheetId);
    } catch (e) { console.error("Failed to back up manual task to Sheets:", e); }

    return { success: true, task };
  } catch (error) {
    console.error("Failed to save manual task:", error);
    return { success: false, error: "Failed to save task." };
  }
}

/** Soft-delete: stamps deletedAt (hidden everywhere, restorable). Sheets row kept with DeletedAt. */
export async function deleteManualTask(taskId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const now = new Date().toISOString();
    let dbTask: ManualTask | null = null;
    if (pgDocumentsEnabled()) {
      const existing = await getDocument("manual_tasks", taskId);
      if (existing) {
        const next = { ...existing, deletedAt: now, updatedAt: now };
        await upsertDocument("manual_tasks", taskId, next);
        dbTask = docToManualTask(next);
      }
    } else {
      const col = await getCollection("manual_tasks");
      const existing = col.findOne({ id: taskId } as object) as Record<string, unknown> | null;
      if (existing) {
        existing.deletedAt = now;
        existing.updatedAt = now;
        await saveDb();
        dbTask = docToManualTask(existing);
      }
    }
    invalidate();
    void refreshChat();

    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const rows = await fetchRowsWithRefs();
      const target = rows.find((r) => r.id === taskId);
      if (target) {
        const next: ManualTask = { ...target, deletedAt: now, updatedAt: now };
        await updateSheetRow(MANUAL_TASKS_TAB, target.rowNumber, serializeManualTask(next), spreadsheetId);
      } else if (dbTask) {
        const tabs = await getSettingsTabsWithIds();
        if (!tabs.some((t) => t.title === MANUAL_TASKS_TAB)) await ensureTab(spreadsheetId);
        await addSheetRow(MANUAL_TASKS_TAB, serializeManualTask({ ...dbTask, deletedAt: now, updatedAt: now }), spreadsheetId);
      }
    } catch (e) { console.error("Failed to back up manual task soft-delete to Sheets:", e); }

    return { success: true };
  } catch (error) {
    console.error("Failed to delete manual task:", error);
    return { success: false, error: "Failed to delete task." };
  }
}

/** Restore a soft-deleted manual task. */
export async function restoreManualTask(taskId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const now = new Date().toISOString();
    let restored: ManualTask | null = null;
    if (pgDocumentsEnabled()) {
      const existing = await getDocument("manual_tasks", taskId);
      if (!existing) return { success: false, error: "Task not found." };
      const next = { ...existing, deletedAt: null, updatedAt: now };
      await upsertDocument("manual_tasks", taskId, next);
      restored = docToManualTask(next);
    } else {
      const col = await getCollection("manual_tasks");
      const existing = col.findOne({ id: taskId } as object) as Record<string, unknown> | null;
      if (!existing) return { success: false, error: "Task not found." };
      existing.deletedAt = null;
      existing.updatedAt = now;
      await saveDb();
      restored = docToManualTask(existing);
    }
    invalidate();
    void refreshChat();
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const rows = await fetchRowsWithRefs();
      const target = rows.find((r) => r.id === taskId);
      if (restored && target) await updateSheetRow(MANUAL_TASKS_TAB, target.rowNumber, serializeManualTask(restored), spreadsheetId);
      else if (restored) await addSheetRow(MANUAL_TASKS_TAB, serializeManualTask(restored), spreadsheetId);
    } catch (e) { console.error("Failed to back up manual task restore to Sheets:", e); }
    return { success: true };
  } catch (error) {
    console.error("Failed to restore manual task:", error);
    return { success: false, error: "Failed to restore task." };
  }
}

export async function getAllManualTasksFromDb(): Promise<ManualTask[]> {
  return getFromDb();
}


