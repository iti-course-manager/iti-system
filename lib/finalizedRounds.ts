import { addSheetRow, deleteSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import type { GradeWeights } from "@/lib/grading";
import type { FinalizedRound } from "@/lib/finalized";

export type { FinalizedRound } from "@/lib/finalized";

export const FINALIZED_ROUNDS_TAB = "FinalizedRounds";

const HEADERS = ["Round", "FinalizedAt", "FinalizedBy", "WeightsJSON"];

const cacheTtlMs = 5 * 60_000;
let cacheBox: { data: FinalizedRound[]; ts: number } | null = null;

export function invalidateFinalizedRoundsCache(): void {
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
              title: FINALIZED_ROUNDS_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${FINALIZED_ROUNDS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [HEADERS] },
  });
  // The tab is new: drop cached metadata so the next lookup sees it.
  invalidateTabsCache();
}

function parseWeights(raw: string): GradeWeights | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GradeWeights>;
    if (!parsed || typeof parsed !== "object") return null;
    const nums = [
      parsed.attendanceWeight,
      parsed.tasksMultiplier,
      parsed.projectMultiplier,
      parsed.quizMultiplier,
      parsed.bonusMultiplier,
    ];
    if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    return parsed as GradeWeights;
  } catch {
    return null;
  }
}

async function fetchFinalizedRounds(): Promise<FinalizedRound[]> {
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
        range: `'${FINALIZED_ROUNDS_TAB}'!A:D`,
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
    return parseFinalizedRows(rows);
  } catch (error) {
    console.error("Error getting finalized rounds:", error);
    throw error;
  }
}

/** Pure row parser (header + data rows as read from the sheet). */
export function parseFinalizedRows(rows: string[][]): FinalizedRound[] {
  if (rows.length <= 1) return [];
  return rows
    .slice(1)
    .map((row, index) => ({
      round: String(row[0] || "").trim(),
      finalizedAt: String(row[1] || "").trim(),
      finalizedBy: String(row[2] || "").trim(),
      weights: parseWeights(String(row[3] || "")),
      rowNumber: index + 2,
    }))
    .filter((r) => r.round);
}

export const getFinalizedRounds = cache(async (): Promise<FinalizedRound[]> => {
  if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  try {
    const data = await fetchFinalizedRounds();
    cacheBox = { data, ts: Date.now() };
    return data;
  } catch {
    // Never negative-cache transient Sheets errors (would bypass finalized guards for 5 min).
    return cacheBox?.data ?? [];
  }
});

/** Creates or refreshes the tracking row (re-finalize = refresh totals). */
export async function upsertFinalizedRound(data: {
  round: string;
  finalizedBy: string;
  weights: GradeWeights;
}): Promise<void> {
  const spreadsheetId = getSettingsSpreadsheetId();

  const existing = (await getFinalizedRounds()).find((r) => r.round === data.round);
  if (existing) {
    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${FINALIZED_ROUNDS_TAB}'!A${existing.rowNumber}:D${existing.rowNumber}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[
          data.round,
          new Date().toISOString(),
          data.finalizedBy,
          JSON.stringify(data.weights),
        ]],
      },
    });
  } else {
    await addSheetRow(FINALIZED_ROUNDS_TAB, [
      data.round,
      new Date().toISOString(),
      data.finalizedBy,
      JSON.stringify(data.weights),
    ], spreadsheetId);
  }
  invalidateFinalizedRoundsCache();
}

/** Removes the tracking row (unfinalize restores the round to Classroom). */
export async function removeFinalizedRound(roundName: string): Promise<boolean> {
  const existing = (await getFinalizedRounds()).find((r) => r.round === roundName);
  if (!existing) return false;
  const spreadsheetId = getSettingsSpreadsheetId();
  const tabs = await getSettingsTabsWithIds();
  const tab = tabs.find((t) => t.title === FINALIZED_ROUNDS_TAB);
  if (!tab) return false;
  // deleteSheetRow takes a 0-based start index: sheet row N -> N - 1.
  await deleteSheetRow(tab.sheetId, existing.rowNumber - 1, spreadsheetId);
  invalidateFinalizedRoundsCache();
  return true;
}
