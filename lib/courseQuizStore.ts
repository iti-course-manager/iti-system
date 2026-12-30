/**
 * Server-only IO for the `CourseQuizzes` settings tab: binds a course to one
 * quiz definition and its per-course overrides.
 *
 * Client components must import from lib/courseQuiz.ts (pure) instead.
 */

import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import {
  COURSE_QUIZ_HEADERS,
  COURSE_QUIZZES_TAB,
} from "@/lib/quizBank";
import {
  parseCourseQuizRow,
  validateCourseQuiz,
  type CourseQuiz,
} from "@/lib/courseQuiz";
import { getCollection, upsertCourseQuizInDb, saveDb } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

const cacheTtlMs = 5 * 60_000;
let cacheBox: { data: Map<string, CourseQuiz>; ts: number } | null = null;

export function invalidateCourseQuizCache(): void {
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
                title: COURSE_QUIZZES_TAB,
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
    range: `'${COURSE_QUIZZES_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [COURSE_QUIZ_HEADERS] },
  });
  invalidateTabsCache();
}

export async function fetchCourseQuizzes(throwOnError = false): Promise<Map<string, CourseQuiz>> {
  const out = new Map<string, CourseQuiz>();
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
        range: `'${COURSE_QUIZZES_TAB}'!A:I`,
      });
    } catch (error) {
      if (isParseRangeError(error)) {
        await ensureTab(spreadsheetId);
        return out;
      }
      throw error;
    }
    const rows = response.data.values || [];
    for (const row of rows.slice(1)) {
      const parsed = parseCourseQuizRow(row);
      if (parsed) out.set(parsed.course, parsed);
    }
    return out;
  } catch (error) {
    console.error("Error getting course quizzes:", error);
    if (throwOnError) throw error;
    return out;
  }
}

/**
 * Read all course quizzes from the DB `course_quizzes` collection.
 * Falls back to an empty map if the collection doesn't exist yet.
 */
export async function getAllCourseQuizzesFromDb(): Promise<Map<string, CourseQuiz>> {
  const out = new Map<string, CourseQuiz>();
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("course_quizzes")
      : ((await getCollection("course_quizzes")).find() as Record<string, unknown>[]);
    for (const doc of docs) {
      try {
        const questionIds = Array.isArray(doc.questionIds)
          ? (doc.questionIds as string[])
          : JSON.parse(String(doc.questionIds || "[]"));
        const categoryWeights =
          doc.categoryWeights == null
            ? null
            : typeof doc.categoryWeights === "object"
              ? (doc.categoryWeights as Record<string, number>)
              : JSON.parse(String(doc.categoryWeights));
        out.set(String(doc.course || ""), {
          course: String(doc.course || ""),
          quizId: String(doc.quizId || ""),
          questionIds,
          categoryWeights,
          passMarkOverride: doc.passMarkOverride != null ? Number(doc.passMarkOverride) : null,
          durationOverride: doc.durationOverride != null ? Number(doc.durationOverride) : null,
          active: doc.active !== false,
          createdAt: String(doc.createdAt || ""),
          updatedAt: String(doc.updatedAt || ""),
        });
      } catch {
        // Skip malformed rows.
      }
    }
  } catch (error) {
    console.error("Error getting course quizzes from DB:", error);
  }
  return out;
}

async function getCourseQuizzesCached(): Promise<Map<string, CourseQuiz>> {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  // DB-primary (dual-written on every upsert); fall back to Sheets only when
  // the DB is empty, then populate the DB from what Sheets returned.
  const fromDb = await getAllCourseQuizzesFromDb();
  if (fromDb.size > 0) {
    cacheBox = { data: fromDb, ts: Date.now() };
    return fromDb;
  }
  const data = await fetchCourseQuizzes();
  if (data.size > 0) {
    void (async () => {
      try {
        if (pgDocumentsEnabled()) {
          for (const quiz of data.values()) {
            await upsertDocument("course_quizzes", quiz.course, {
              course: quiz.course,
              quizId: quiz.quizId,
              questionIds: quiz.questionIds,
              categoryWeights: quiz.categoryWeights,
              passMarkOverride: quiz.passMarkOverride,
              durationOverride: quiz.durationOverride,
              active: quiz.active,
              createdAt: quiz.createdAt,
              updatedAt: quiz.updatedAt,
            });
          }
        } else {
          for (const quiz of data.values()) {
            await upsertCourseQuizInDb(
              {
                course: quiz.course,
                quizId: quiz.quizId,
                questionIds: quiz.questionIds,
                categoryWeights: quiz.categoryWeights,
                passMarkOverride: quiz.passMarkOverride,
                durationOverride: quiz.durationOverride,
                active: quiz.active,
                createdAt: quiz.createdAt,
                updatedAt: quiz.updatedAt,
              },
              false,
            );
          }
          await saveDb();
        }
      } catch (e) {
        console.error("Failed to populate course quizzes DB from Sheets:", e);
      }
    })();
    cacheBox = { data, ts: Date.now() };
  }
  return data;
}

export const getCourseQuizzes = cache(async (): Promise<CourseQuiz[]> => {
  return Array.from((await getCourseQuizzesCached()).values());
});

export const getCourseQuiz = cache(async (course: string): Promise<CourseQuiz | null> => {
  return (await getCourseQuizzesCached()).get(course) ?? null;
});

export type UpsertCourseQuizResult =
  | { ok: true; binding: CourseQuiz }
  | { ok: false; error: string };

/** Creates or replaces the single quiz binding for a course. */
export async function upsertCourseQuiz(input: {
  course: string;
  quizId: string;
  questionIds: string[];
  categoryWeights: CourseQuiz["categoryWeights"];
  passMarkOverride: number | null;
  durationOverride: number | null;
  active: boolean;
}): Promise<UpsertCourseQuizResult> {
  const validation = validateCourseQuiz(input);
  if (!validation.valid) return { ok: false, error: validation.error };

  const now = new Date().toISOString();
  const existing = (await getCourseQuizzesCached()).get(validation.binding.course);

  // DB first (primary), Sheets backup best-effort.
  const dbDoc = {
    course: validation.binding.course,
    quizId: validation.binding.quizId,
    questionIds: validation.binding.questionIds,
    categoryWeights: validation.binding.categoryWeights,
    passMarkOverride: validation.binding.passMarkOverride,
    durationOverride: validation.binding.durationOverride,
    active: validation.binding.active,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  if (pgDocumentsEnabled()) {
    await upsertDocument("course_quizzes", validation.binding.course, dbDoc);
  } else {
    await upsertCourseQuizInDb(dbDoc);
  }
  invalidateCourseQuizCache();

  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const sheets = await getAuthClient();
    let response;
    try {
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${COURSE_QUIZZES_TAB}'!A:A`,
      });
    } catch (error) {
      if (isParseRangeError(error)) {
        await ensureTab(spreadsheetId);
        response = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `'${COURSE_QUIZZES_TAB}'!A:A`,
        });
      } else {
        throw error;
      }
    }

    const payload: (string | number | boolean)[] = [
      validation.binding.course,
      validation.binding.quizId,
      JSON.stringify(validation.binding.questionIds.map((id) => ({ questionId: id }))),
      validation.binding.categoryWeights
        ? JSON.stringify(validation.binding.categoryWeights)
        : "",
      validation.binding.passMarkOverride ?? "",
      validation.binding.durationOverride ?? "",
      String(validation.binding.active),
      existing?.createdAt || now,
      now,
    ];

    const rows = response.data.values || [];
    const dataRowIdx = rows.slice(1).findIndex(
      (row) => String(row[0] || "").trim() === validation.binding.course,
    );
    if (dataRowIdx !== -1) {
      const sheetRow = dataRowIdx + 2;
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${COURSE_QUIZZES_TAB}'!A${sheetRow}:I${sheetRow}`,
        valueInputOption: "RAW",
        requestBody: { values: [payload] },
      });
    } else {
      await addSheetRow(COURSE_QUIZZES_TAB, payload, spreadsheetId);
    }
  } catch (error: unknown) {
    console.error("Failed to back up course quiz binding to Sheets (saved in DB):", error);
  }

  return {
    ok: true,
    binding: {
      ...validation.binding,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    },
  };
}

/** Deactivates a course's quiz binding without deleting its history. */
export async function deactivateCourseQuiz(course: string): Promise<boolean> {
  const existing = (await getCourseQuizzesCached()).get(course);
  if (!existing) return false;
  const result = await upsertCourseQuiz({ ...existing, active: false });
  return result.ok;
}
