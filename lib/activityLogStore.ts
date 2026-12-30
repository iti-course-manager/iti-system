import {
  addSheetRow,
  getAuthClient,
  getSettingsSpreadsheetId,
  getSettingsTabsWithIds,
  invalidateTabsCache,
} from "@/lib/googleSheets";
import { cache } from "react";
import { getCollection, saveDb, upsertActivityLogInDb } from "@/lib/db";
import {
  ACTIVITY_HEADERS,
  ACTIVITY_LOG_TAB,
  ActivityAction,
  parseActivityRows,
  sanitizeActivityMetadata,
  serializeActivityEntry,
  type ActivityEntry,
} from "@/lib/activityLog";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

// Server-only: settings-file Sheets I/O for the activity feed.

const cacheTtlMs = 60_000;
let cacheBox: { data: ActivityEntry[]; ts: number } | null = null;

export function invalidateActivityCache(): void {
  cacheBox = null;
}

async function ensureTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title: ACTIVITY_LOG_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${ACTIVITY_LOG_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [ACTIVITY_HEADERS] },
  });
  invalidateTabsCache();
}

export async function fetchActivity(throwOnError = false): Promise<ActivityEntry[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch (error) {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    if (throwOnError) throw error;
    return [];
  }
  try {
    const sheets = await getAuthClient();
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${ACTIVITY_LOG_TAB}'!A:F`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        await ensureTab(spreadsheetId);
        return [];
      }
      throw error;
    }
    const rows = response.data.values || [];
    // Newest first for feed rendering.
    return parseActivityRows(rows).reverse();
  } catch (error) {
    console.error("Error getting activity log:", error);
    if (throwOnError) throw error;
    return [];
  }
}

function activityLogKey(doc: Record<string, unknown>): string {
  const id = String(doc.id || "").trim();
  if (id) return id;
  const at = String(doc.at || doc.timestamp || "");
  const actor = String(doc.actor || "");
  const action = String(doc.action || "");
  const round = String(doc.round || "");
  const detail = String(doc.detail || "");
  return `${at}|${actor}|${action}|${round}|${detail}`;
}

/**
 * Read all activity log entries from the DB `activity_log` collection.
 * Falls back to an empty array if the collection doesn't exist yet.
 */
export async function getAllActivityFromDb(): Promise<ActivityEntry[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("activity_log")
      : ((await getCollection("activity_log")).find() as Record<string, unknown>[]);
    return docs
      .map((doc) => ({
        at: String(doc.at || ""),
        actor: String(doc.actor || ""),
        action: String(doc.action || "interview-status") as ActivityAction,
        round: String(doc.round || ""),
        course: String(doc.course || ""),
        detail: String(doc.detail || ""),
        objectType: String(doc.objectType || "").trim() || undefined,
        objectId: String(doc.objectId || "").trim() || undefined,
        metadata: sanitizeActivityMetadata(
          doc.metadata && typeof doc.metadata === "object" && !Array.isArray(doc.metadata)
            ? (doc.metadata as Record<string, unknown>)
            : undefined,
        ),
      }))
      .sort((a, b) => (b.at || "").localeCompare(a.at || "")); // newest first
  } catch (error) {
    console.error("Error getting activity log from DB:", error);
    return [];
  }
}

export const getRecentActivity = cache(
  async (limit = 15): Promise<ActivityEntry[]> => {
    if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) {
      return cacheBox.data.slice(0, limit);
    }
    // DB-primary (dual-written on logActivity); fall back to Sheets only when
    // the DB is empty, then populate the DB from what Sheets returned.
    const fromDb = await getAllActivityFromDb();
    if (fromDb.length > 0) {
      cacheBox = { data: fromDb, ts: Date.now() };
      return fromDb.slice(0, limit);
    }
    const data = await fetchActivity();
    if (data.length > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const entry of data) {
              const doc = entry as unknown as Record<string, unknown>;
              await upsertDocument("activity_log", activityLogKey(doc), doc);
            }
          } else {
            for (const entry of data) {
              await upsertActivityLogInDb(entry as unknown as Record<string, unknown>, false);
            }
            await saveDb();
          }
        } catch (e) {
          console.error("Failed to populate activity log DB from Sheets:", e);
        }
      })();
      cacheBox = { data, ts: Date.now() };
      return data.slice(0, limit);
    }
    return data.slice(0, limit);
  },
);

/** Appends one feed row. Fire-and-forget safe: logs failures, never throws. */
export async function logActivity(entry: Omit<ActivityEntry, "at">): Promise<void> {
  try {
    const now = new Date().toISOString();
    const cleanEntry: ActivityEntry = {
      ...entry,
      at: now,
      objectType: entry.objectType ? String(entry.objectType).trim().slice(0, 60) : undefined,
      objectId: entry.objectId ? String(entry.objectId).trim().slice(0, 120) : undefined,
      metadata: sanitizeActivityMetadata(entry.metadata as Record<string, unknown> | undefined),
    };

    // DB first (primary store), preserving metadata.course when present.
    const activityDoc: Record<string, unknown> = {
      id: `${entry.action}-${now}`,
      at: now,
      actor: entry.actor,
      action: entry.action,
      round: entry.round,
      course: String(cleanEntry.metadata?.course ?? ""),
      detail: entry.detail,
      ...(cleanEntry.objectType ? { objectType: cleanEntry.objectType } : {}),
      ...(cleanEntry.objectId ? { objectId: cleanEntry.objectId } : {}),
      ...(cleanEntry.metadata ? { metadata: cleanEntry.metadata } : {}),
    };
    if (pgDocumentsEnabled()) {
      await upsertDocument("activity_log", activityLogKey(activityDoc), activityDoc);
    } else {
      await upsertActivityLogInDb(activityDoc);
    }
    invalidateActivityCache();

    // Sheets backup, best-effort.
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const tabs = await getSettingsTabsWithIds();
      if (!tabs.some((t) => t.title === ACTIVITY_LOG_TAB)) {
        await ensureTab(spreadsheetId);
      }
      await addSheetRow(
        ACTIVITY_LOG_TAB,
        serializeActivityEntry(cleanEntry),
        spreadsheetId,
      );
    } catch (sheetsError) {
      console.error("Failed to back up activity log to Sheets (saved in DB):", sheetsError);
    }
  } catch (error) {
    console.error("Error logging activity:", error);
  }
}
