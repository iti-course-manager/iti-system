/**
 * Server-only IO for the `ExamAttempts` settings tab.
 *
 * Start is read + sign (no row). Submit is exactly one write, guarded by
 * `AttemptId` so a duplicate submit returns the stored row and writes nothing.
 */

import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, invalidateTabsCache } from "@/lib/googleSheets";
import { asSheetText } from "@/lib/validators";
import { cache } from "react";
import {
  EXAM_ATTEMPTS_TAB,
  EXAM_ATTEMPT_HEADERS,
  buildExamAttemptRow,
  parseExamAttemptRow,
  type ExamAttempt,
} from "@/lib/examAttempts";
import { getCollection, upsertExamAttemptInDb, saveDb } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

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

export async function fetchExamAttempts(throwOnError = false): Promise<ExamAttempt[]> {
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
        range: `'${EXAM_ATTEMPTS_TAB}'!A:U`,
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
    if (throwOnError) throw error;
    return [];
  }
}

/**
 * Read all exam attempts from the DB `exam_attempts` collection.
 * Falls back to an empty array if the collection doesn't exist yet.
 */
export async function getAllExamAttemptsFromDb(): Promise<ExamAttempt[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("exam_attempts")
      : ((await getCollection("exam_attempts")).find() as Record<string, unknown>[]);
    return docs.map((doc) => ({
      attemptId: String(doc.attemptId || ""),
      quizId: String(doc.quizId || ""),
      version: Number(doc.version ?? 1),
      course: String(doc.course || ""),
      applicantName: String(doc.applicantName || ""),
      phone: String(doc.phone || ""),
      nationalId: String(doc.nationalId || ""),
      mode: (doc.mode === "manual" ? "manual" : "auto") as ExamAttempt["mode"],
      status: (doc.status as ExamAttempt["status"]) || "submitted",
      startedAt: String(doc.startedAt || ""),
      deadlineAt: String(doc.deadlineAt || ""),
      submittedAt: String(doc.submittedAt || ""),
      score: Number(doc.score ?? 0),
      maxScore: Number(doc.maxScore ?? 0),
      passMark: Number(doc.passMark ?? 0),
      passed: Boolean(doc.passed),
      gradedBy: String(doc.gradedBy || ""),
      gradedAt: String(doc.gradedAt || ""),
      notes: String(doc.notes || ""),
      answersJson: String(doc.answersJson || ""),
      screenChanges: String(doc.screenChanges || ""),
    }));
  } catch (error) {
    console.error("Error getting exam attempts from DB:", error);
    return [];
  }
}

async function getExamAttemptsCached(): Promise<ExamAttempt[]> {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  // DB-primary (dual-written on every attempt); fall back to Sheets only when
  // the DB is empty, then populate the DB from what Sheets returned.
  const fromDb = await getAllExamAttemptsFromDb();
  if (fromDb.length > 0) {
    cacheBox = { data: fromDb, ts: Date.now() };
    return fromDb;
  }
  const data = await fetchExamAttempts();
  if (data.length > 0) {
    void (async () => {
      try {
        if (pgDocumentsEnabled()) {
          for (const attempt of data) {
            await upsertDocument("exam_attempts", attempt.attemptId, attempt as unknown as Record<string, unknown>);
          }
        } else {
          for (const attempt of data) {
            await upsertExamAttemptInDb(attempt as unknown as Record<string, unknown>, false);
          }
          await saveDb();
        }
      } catch (e) {
        console.error("Failed to populate exam attempts DB from Sheets:", e);
      }
    })();
    cacheBox = { data, ts: Date.now() };
  }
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

  // DB first (primary), Sheets backup best-effort.
  if (pgDocumentsEnabled()) {
    await upsertDocument("exam_attempts", attempt.attemptId, attempt as unknown as Record<string, unknown>);
  } else {
    await upsertExamAttemptInDb(attempt as unknown as Record<string, unknown>);
  }
  invalidateExamAttemptCache();

  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    await ensureTabIfMissing(spreadsheetId);
    await addSheetRow(EXAM_ATTEMPTS_TAB, buildExamAttemptRow(attempt), spreadsheetId);
  } catch (error: unknown) {
    console.error("Failed to back up exam attempt to Sheets (saved in DB):", error);
  }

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

  const updated: ExamAttempt = { ...existing, ...patch, attemptId };

  // DB first (primary), Sheets backup best-effort.
  if (pgDocumentsEnabled()) {
    await upsertDocument("exam_attempts", updated.attemptId, updated as unknown as Record<string, unknown>);
  } else {
    await upsertExamAttemptInDb(updated as unknown as Record<string, unknown>);
  }
  invalidateExamAttemptCache();

  try {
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
    if (rowIndex !== -1) {
      const sheetRow = rowIndex + 1;
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${EXAM_ATTEMPTS_TAB}'!A${sheetRow}:U${sheetRow}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [buildExamAttemptRow(updated).map((v) => asSheetText(String(v ?? "")))],
        },
      });
    }
  } catch (error: unknown) {
    console.error("Failed to back up exam attempt update to Sheets (saved in DB):", error);
  }

  return updated;
}
