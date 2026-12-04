/**
 * Server-only IO for the `ExamAttempts` settings tab.
 *
 * Start is read + sign (no row). Submit is exactly one write, guarded by
 * `AttemptId` so a duplicate submit returns the stored row and writes nothing.
 */

import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import {
  EXAM_ATTEMPTS_TAB,
  EXAM_ATTEMPT_HEADERS,
  buildExamAttemptRow,
  parseExamAttemptRow,
  type ExamAttempt,
} from "@/lib/examAttempts";

const cacheTtlMs = 5 * 60_000;
let cacheBox: { data: ExamAttempt[]; ts: number } | null = null;

export function invalidateExamAttemptCache(): void {
  cacheBox = null;
}

function isParseRangeError(error: unknown): boolean {
  const err = error as { code?: number; message?: string };
  return err.code === 400 || Boolean(err.message?.includes("Unable to parse range"));
}

async function ensureTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  try {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            addSheet: {
              properties: {
                title: EXAM_ATTEMPTS_TAB,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      },
    });
  } catch (error) {
    const err = error as { message?: string };
    if (!err.message?.toLowerCase().includes("already exists")) throw error;
  }
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${EXAM_ATTEMPTS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [EXAM_ATTEMPT_HEADERS] },
  });
  invalidateTabsCache();
}

async function fetchExamAttempts(): Promise<ExamAttempt[]> {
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
        range: `'${EXAM_ATTEMPTS_TAB}'!A:T`,
      });
    } catch (error) {
      if (isParseRangeError(error)) {
        await ensureTab(spreadsheetId);
        return [];
      }
      throw error;
    }
    const rows = response.data.values || [];
    return rows
      .slice(1)
      .map(parseExamAttemptRow)
      .filter((attempt): attempt is ExamAttempt => Boolean(attempt));
  } catch (error) {
    console.error("Error getting exam attempts:", error);
    return [];
  }
}

async function getExamAttemptsCached(): Promise<ExamAttempt[]> {
  if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  const data = await fetchExamAttempts();
  cacheBox = { data, ts: Date.now() };
  return data;
}

export const getExamAttempts = cache(async (): Promise<ExamAttempt[]> => {
  return getExamAttemptsCached();
});

export const getExamAttempt = cache(async (attemptId: string): Promise<ExamAttempt | null> => {
  return (await getExamAttemptsCached()).find((attempt) => attempt.attemptId === attemptId) ?? null;
});

/**
 * Writes one attempt row unless `AttemptId` already exists.
 * Returns `{ created: false }` on a duplicate so the caller can echo the
 * stored result without a second write.
 */
export async function appendExamAttempt(
  attempt: ExamAttempt,
): Promise<{ created: boolean; attempt: ExamAttempt }> {
  const existing = (await getExamAttemptsCached()).find(
    (candidate) => candidate.attemptId === attempt.attemptId,
  );
  if (existing) return { created: false, attempt: existing };

  const spreadsheetId = getSettingsSpreadsheetId();
  await ensureTabIfMissing(spreadsheetId);
  await addSheetRow(EXAM_ATTEMPTS_TAB, buildExamAttemptRow(attempt), spreadsheetId);
  invalidateExamAttemptCache();
  return { created: true, attempt };
}

async function ensureTabIfMissing(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  try {
    await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${EXAM_ATTEMPTS_TAB}'!A1`,
    });
  } catch (error) {
    if (isParseRangeError(error)) {
      await ensureTab(spreadsheetId);
      return;
    }
    throw error;
  }
}

/** Updates a stored attempt row (manual grading, void, expiry decision). */
export async function updateExamAttempt(
  attemptId: string,
  patch: Partial<Omit<ExamAttempt, "attemptId">>,
): Promise<ExamAttempt | null> {
  const existing = (await getExamAttemptsCached()).find(
    (attempt) => attempt.attemptId === attemptId,
  );
  if (!existing) return null;

  const spreadsheetId = getSettingsSpreadsheetId();
  const sheets = await getAuthClient();
  let response;
  try {
    response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${EXAM_ATTEMPTS_TAB}'!A:A`,
    });
  } catch (error) {
    if (isParseRangeError(error)) {
      await ensureTab(spreadsheetId);
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${EXAM_ATTEMPTS_TAB}'!A:A`,
      });
    } else {
      throw error;
    }
  }
  const rows = response.data.values || [];
  const rowIndex = rows.findIndex(
    (row) => String(row[0] || "").trim() === attemptId,
  );
  if (rowIndex === -1) return null;

  const updated: ExamAttempt = { ...existing, ...patch, attemptId };
  const sheetRow = rowIndex + 1;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${EXAM_ATTEMPTS_TAB}'!A${sheetRow}:T${sheetRow}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [buildExamAttemptRow(updated)] },
  });
  invalidateExamAttemptCache();
  return updated;
}
