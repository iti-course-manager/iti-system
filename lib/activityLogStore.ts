import {
  addSheetRow,
  getAuthClient,
  getSettingsSpreadsheetId,
  getSettingsTabsWithIds,
  invalidateTabsCache,
} from "@/lib/googleSheets";
import { cache } from "react";
import {
  ACTIVITY_HEADERS,
  ACTIVITY_LOG_TAB,
  parseActivityRows,
  serializeActivityEntry,
  type ActivityEntry,
} from "@/lib/activityLog";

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

async function fetchActivity(): Promise<ActivityEntry[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    return [];
  }
  try {
    const sheets = await getAuthClient();
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${ACTIVITY_LOG_TAB}'!A:E`,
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
    return [];
  }
}

export const getRecentActivity = cache(
  async (limit = 15): Promise<ActivityEntry[]> => {
    if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) {
      return cacheBox.data.slice(0, limit);
    }
    const data = await fetchActivity();
    cacheBox = { data, ts: Date.now() };
    return data.slice(0, limit);
  },
);

/** Appends one feed row. Fire-and-forget safe: logs failures, never throws. */
export async function logActivity(entry: Omit<ActivityEntry, "at">): Promise<void> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    // First-use path: create the tab before appending (mirrors interview
    // assignments). Reads also self-heal, so exactly one path wins the race.
    const tabs = await getSettingsTabsWithIds();
    if (!tabs.some((t) => t.title === ACTIVITY_LOG_TAB)) {
      await ensureTab(spreadsheetId);
    }
    await addSheetRow(
      ACTIVITY_LOG_TAB,
      serializeActivityEntry({ ...entry, at: new Date().toISOString() }),
      spreadsheetId,
    );
    invalidateActivityCache();
  } catch (error) {
    console.error("Error logging activity:", error);
  }
}
