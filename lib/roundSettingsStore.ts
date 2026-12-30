import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import { DEFAULT_ROUND_SETTINGS, ROUND_SETTINGS_TAB, validateRoundSettings, type RoundSettings } from "@/lib/roundSettings";
import { getCollection, upsertRoundSettingInDb, saveDb } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

// Server-only: googleapis access. Client components must import from
// lib/roundSettings.ts (pure) instead — never from this module.

const cacheTtlMs = 5 * 60_000;
let cacheBox: { data: Map<string, RoundSettings>; ts: number } | null = null;
let pendingFetch: Promise<Map<string, RoundSettings>> | null = null;

export function invalidateRoundSettingsCache(): void {
  cacheBox = null;
  pendingFetch = null;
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
              title: ROUND_SETTINGS_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${ROUND_SETTINGS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["Round", "UpdatedAt", "UpdatedBy", "SettingsJSON"]] },
  });
  // The tab is new: drop cached metadata so the next lookup sees it.
  invalidateTabsCache();
}

export async function fetchAllRoundSettings(throwOnError = false): Promise<Map<string, RoundSettings>> {
  const out = new Map<string, RoundSettings>();
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch (error) {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    if (throwOnError) throw error;
    return out;
  }
  try {
    const sheets = await getAuthClient();
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${ROUND_SETTINGS_TAB}'!A:D`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        await ensureTab(spreadsheetId);
        return out;
      }
      throw error;
    }
    const rows = response.data.values || [];
    for (const row of rows.slice(1)) {
      const round = String(row[0] || "").trim();
      if (!round) continue;
      try {
        const parsed = JSON.parse(String(row[3] || "{}")) as unknown;
        const checked = validateRoundSettings(parsed);
        out.set(round, checked.valid ? checked.settings : { ...DEFAULT_ROUND_SETTINGS });
      } catch {
        out.set(round, { ...DEFAULT_ROUND_SETTINGS });
      }
    }
    return out;
  } catch (error) {
    console.error("Error getting round settings:", error);
    if (throwOnError) throw error;
    return out;
  }
}

function parseRoundSettingsDoc(doc: Record<string, unknown>): { round: string; settings: RoundSettings } | null {
  const round = String(doc.round || "").trim();
  if (!round) return null;
  try {
    const parsed = JSON.parse(String(doc.settingsJSON || "{}")) as unknown;
    const checked = validateRoundSettings(parsed);
    return { round, settings: checked.valid ? checked.settings : { ...DEFAULT_ROUND_SETTINGS } };
  } catch {
    return { round, settings: { ...DEFAULT_ROUND_SETTINGS } };
  }
}

/**
 * Read all round settings from the DB `round_settings` collection.
 * Falls back to an empty map if the collection doesn't exist yet.
 */
export async function getAllRoundSettingsFromDb(): Promise<Map<string, RoundSettings>> {
  const out = new Map<string, RoundSettings>();
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("round_settings")
      : ((await getCollection("round_settings")).find() as Record<string, unknown>[]);
    for (const doc of docs) {
      const parsed = parseRoundSettingsDoc(doc);
      if (parsed) out.set(parsed.round, parsed.settings);
    }
  } catch (error) {
    console.error("Error getting round settings from DB:", error);
  }
  return out;
}

async function getAllRoundSettingsCached(): Promise<Map<string, RoundSettings>> {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  if (pendingFetch) return pendingFetch;
  pendingFetch = (async () => {
    try {
      // DB-primary (dual-written on every save); fall back to Sheets only when
      // the DB is empty, then populate the DB from what Sheets returned.
      const fromDb = await getAllRoundSettingsFromDb();
      if (fromDb.size > 0) {
        cacheBox = { data: fromDb, ts: Date.now() };
        return fromDb;
      }
      const data = await fetchAllRoundSettings();
      if (data.size > 0) {
        void (async () => {
          try {
            if (pgDocumentsEnabled()) {
              for (const [round, settings] of data.entries()) {
                await upsertDocument("round_settings", round, {
                  round,
                  settingsJSON: JSON.stringify(settings),
                  updatedAt: new Date().toISOString(),
                  updatedBy: "migration",
                });
              }
            } else {
              for (const [round, settings] of data.entries()) {
                await upsertRoundSettingInDb(
                  { round, settingsJSON: JSON.stringify(settings), updatedAt: new Date().toISOString(), updatedBy: "migration" },
                  false,
                );
              }
              await saveDb();
            }
          } catch (e) {
            console.error("Failed to populate round settings DB from Sheets:", e);
          }
        })();
      }
      cacheBox = { data, ts: Date.now() };
      return data;
    } finally {
      pendingFetch = null;
    }
  })();
  return pendingFetch;
}

/** Round settings with legacy defaults when the round was never configured. */
export const getRoundSettings = cache(async (roundName: string): Promise<RoundSettings> => {
  const all = await getAllRoundSettingsCached();
  const found = all.get(roundName);
  return found ? { ...found } : { ...DEFAULT_ROUND_SETTINGS };
});

/** Creates or refreshes a round's settings row. */
export async function upsertRoundSettings(data: {
  round: string;
  updatedBy: string;
  settings: RoundSettings;
}): Promise<void> {
  // DB first (primary), Sheets backup best-effort.
  const nowIso = new Date().toISOString();
  const roundSettingsDoc = {
    round: data.round,
    updatedAt: nowIso,
    updatedBy: data.updatedBy,
    settingsJSON: JSON.stringify(data.settings),
  };
  if (pgDocumentsEnabled()) {
    await upsertDocument("round_settings", data.round, roundSettingsDoc);
  } else {
    await upsertRoundSettingInDb(roundSettingsDoc);
  }
  invalidateRoundSettingsCache();

  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const sheets = await getAuthClient();

    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${ROUND_SETTINGS_TAB}'!A:A`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        await ensureTab(spreadsheetId);
        response = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `'${ROUND_SETTINGS_TAB}'!A:A`,
        });
      } else {
        throw error;
      }
    }
    const rows = response.data.values || [];
    const dataRowIdx = rows.slice(1).findIndex((r) => String(r[0] || "").trim() === data.round);
    const payload = [[data.round, nowIso, data.updatedBy, JSON.stringify(data.settings)]];

    if (dataRowIdx !== -1) {
      const sheetRow = dataRowIdx + 2;
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${ROUND_SETTINGS_TAB}'!A${sheetRow}:D${sheetRow}`,
        valueInputOption: "RAW",
        requestBody: { values: payload },
      });
    } else {
      await addSheetRow(ROUND_SETTINGS_TAB, [data.round, nowIso, data.updatedBy, JSON.stringify(data.settings)], spreadsheetId);
    }
  } catch (error: unknown) {
    console.error("Failed to back up round settings to Sheets (saved in DB):", error);
  }
}
