/**
 * Server-only IO for the `InterviewSlots` settings tab (round scheduling).
 * Client components must import pure helpers from lib/interviewSchedule.ts.
 */

import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache, updateSheetRow } from "@/lib/googleSheets";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import type { InterviewSlot } from "@/lib/interviewSchedule";

const INTERVIEW_SLOTS_TAB = "InterviewSlots";

const SLOT_HEADERS = [
  "Id",
  "Course",
  "RoundName",
  "StartDateTime",
  "EndDateTime",
  "Capacity",
  "BookedCount",
  "Status",
  "CreatedBy",
  "CreatedAt",
];

export type StoredInterviewSlot = InterviewSlot & {
  createdBy?: string;
  createdAt?: string;
};

export type SlotRowRef = StoredInterviewSlot & { rowNumber: number; sheetId: number };

const slotsCacheTtlMs = 5 * 60_000;
let slotsCache: { data: StoredInterviewSlot[]; ts: number } | null = null;

function invalidateInterviewSlotsCache(): void {
  slotsCache = null;
}

async function ensureSlotsTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title: INTERVIEW_SLOTS_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${INTERVIEW_SLOTS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [SLOT_HEADERS] },
  });
  invalidateTabsCache();
}

async function fetchSlots(): Promise<StoredInterviewSlot[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch {
    return [];
  }
  try {
    const sheets = await getAuthClient();
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${INTERVIEW_SLOTS_TAB}'!A:J`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        await ensureSlotsTab(spreadsheetId);
        return [];
      }
      throw error;
    }
    const rows = response.data.values || [];
    if (rows.length <= 1) return [];
    return rows.slice(1).map((row) => ({
      id: String(row[0] || "").trim(),
      course: String(row[1] || "").trim(),
      roundName: String(row[2] || "").trim(),
      startDateTime: String(row[3] || "").trim(),
      endDateTime: String(row[4] || "").trim(),
      capacity: Number(row[5] || 0) || 0,
      bookedCount: Number(row[6] || 0) || 0,
      status: (String(row[7] || "open").trim() as StoredInterviewSlot["status"]) || "open",
      createdBy: String(row[8] || "").trim(),
      createdAt: String(row[9] || "").trim(),
    })).filter((s) => Boolean(s.id && s.course && s.roundName));
  } catch (error) {
    console.error("Error getting interview slots:", error);
    throw error;
  }
}

async function fetchSlotsWithRows(): Promise<SlotRowRef[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch {
    return [];
  }
  try {
    const tabs = await getSettingsTabsWithIds();
    const tab = tabs.find((t) => t.title === INTERVIEW_SLOTS_TAB);
    if (!tab) return [];
    const sheets = await getAuthClient();
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${INTERVIEW_SLOTS_TAB}'!A:J`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        await ensureSlotsTab(spreadsheetId);
        return [];
      }
      throw error;
    }
    const rows = response.data.values || [];
    if (rows.length <= 1) return [];
    return rows.slice(1).map((row, index) => {
      const rowNumber = index + 2;
      return {
        id: String(row[0] || "").trim(),
        course: String(row[1] || "").trim(),
        roundName: String(row[2] || "").trim(),
        startDateTime: String(row[3] || "").trim(),
        endDateTime: String(row[4] || "").trim(),
        capacity: Number(row[5] || 0) || 0,
        bookedCount: Number(row[6] || 0) || 0,
        status: (String(row[7] || "open").trim() as SlotRowRef["status"]) || "open",
        createdBy: String(row[8] || "").trim(),
        createdAt: String(row[9] || "").trim(),
        rowNumber,
        sheetId: tab.sheetId,
      };
    }).filter((s) => Boolean(s.id && s.course && s.roundName));
  } catch (error) {
    console.error("Error getting interview slots with rows:", error);
    return [];
  }
}

export const getInterviewSlots = cache(async (): Promise<StoredInterviewSlot[]> => {
  if (slotsCache && Date.now() - slotsCache.ts < slotsCacheTtlMs) return slotsCache.data;
  try {
    const data = (await fetchSlots()).filter((s) => s.status !== "archived");
    slotsCache = { data, ts: Date.now() };
    return data;
  } catch {
    return [];
  }
});

/** All slots including archived (admin restore views). */
export async function getAllInterviewSlotsIncludingArchived(): Promise<StoredInterviewSlot[]> {
  return fetchSlots();
}

export async function upsertInterviewSlot(input: {
  slot: Omit<InterviewSlot, "id"> & { id?: string };
  createdBy: string;
}): Promise<{ success: boolean; slotId: string; error?: string }> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const tabs = await getSettingsTabsWithIds();
    if (!tabs.some((t) => t.title === INTERVIEW_SLOTS_TAB)) {
      await ensureSlotsTab(spreadsheetId);
    }

    const existing = await fetchSlotsWithRows();
    const now = new Date().toISOString();
    const id = input.slot.id || `islot-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
    const createdAt = existing.find((s) => s.id === id)?.createdAt || now;

    const row: (string | number | boolean)[] = [
      id,
      input.slot.course,
      input.slot.roundName,
      input.slot.startDateTime,
      input.slot.endDateTime,
      input.slot.capacity,
      input.slot.bookedCount ?? 0,
      input.slot.status,
      input.createdBy,
      createdAt,
    ];

    const existingRow = existing.find((s) => s.id === id);
    if (existingRow) {
      await updateSheetRow(INTERVIEW_SLOTS_TAB, existingRow.rowNumber, row, spreadsheetId);
    } else {
      await addSheetRow(INTERVIEW_SLOTS_TAB, row, spreadsheetId);
    }

    invalidateInterviewSlotsCache();
    invalidateTabsCache();
    return { success: true, slotId: id };
  } catch (error: unknown) {
    console.error("Failed to upsert interview slot:", error);
    return { success: false, slotId: "", error: "Failed to save interview slot" };
  }
}

export async function deleteInterviewSlot(slotId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const existing = await fetchSlotsWithRows();
    const target = existing.find((s) => s.id === slotId);
    if (!target) return { success: false, error: "Slot not found" };

    // Soft-delete: archive in place (row kept, restorable via restoreInterviewSlot).
    const row: (string | number | boolean)[] = [
      target.id,
      target.course,
      target.roundName,
      target.startDateTime,
      target.endDateTime,
      target.capacity,
      target.bookedCount,
      "archived",
      target.createdBy ?? "",
      target.createdAt ?? "",
    ];
    await updateSheetRow(INTERVIEW_SLOTS_TAB, target.rowNumber, row, spreadsheetId);

    invalidateInterviewSlotsCache();
    invalidateTabsCache();
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to delete interview slot:", error);
    return { success: false, error: "Failed to delete interview slot" };
  }
}

/** Restore an archived slot to open/full. */
export async function restoreInterviewSlot(slotId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const existing = await fetchSlotsWithRows();
    const target = existing.find((s) => s.id === slotId);
    if (!target) return { success: false, error: "Slot not found" };
    if (target.status !== "archived") return { success: true };
    const row: (string | number | boolean)[] = [
      target.id,
      target.course,
      target.roundName,
      target.startDateTime,
      target.endDateTime,
      target.capacity,
      target.bookedCount,
      target.bookedCount >= target.capacity && target.capacity > 0 ? "full" : "open",
      target.createdBy ?? "",
      target.createdAt ?? "",
    ];
    await updateSheetRow(INTERVIEW_SLOTS_TAB, target.rowNumber, row, spreadsheetId);
    invalidateInterviewSlotsCache();
    invalidateTabsCache();
    return { success: true };
  } catch (error) {
    console.error("Failed to restore interview slot:", error);
    return { success: false, error: "Failed to restore interview slot" };
  }
}

export async function setSlotBooked(slotId: string, bookedCount: number): Promise<{ success: boolean; error?: string }> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const existing = await fetchSlotsWithRows();
    const target = existing.find((s) => s.id === slotId);
    if (!target) return { success: false, error: "Slot not found" };

    const nextStatus =
      target.status === "closed"
        ? "closed"
        : bookedCount >= target.capacity
          ? "full"
          : "open";
    const row: (string | number | boolean)[] = [
      target.id,
      target.course,
      target.roundName,
      target.startDateTime,
      target.endDateTime,
      target.capacity,
      bookedCount,
      nextStatus,
      target.createdBy ?? "",
      target.createdAt ?? "",
    ];
    await updateSheetRow(INTERVIEW_SLOTS_TAB, target.rowNumber, row, spreadsheetId);
    invalidateInterviewSlotsCache();
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to update slot booked count:", error);
    return { success: false, error: "Failed to update slot" };
  }
}
