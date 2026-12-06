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

async function fetchCourseQuizzes(): Promise<Map<string, CourseQuiz>> {
  const out = new Map<string, CourseQuiz>();
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch {
    console.error("SETTINGS_SPREADSHEET_ID missing");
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
    return out;
  }
}

async function getCourseQuizzesCached(): Promise<Map<string, CourseQuiz>> {
  if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  const data = await fetchCourseQuizzes();
  cacheBox = { data, ts: Date.now() };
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

  const now = new Date().toISOString();
  const existing = (await getCourseQuizzesCached()).get(validation.binding.course);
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
  const rowIndex = rows.findIndex(
    (row) => String(row[0] || "").trim() === validation.binding.course,
  );
  if (rowIndex !== -1) {
    const sheetRow = rowIndex + 1;
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${COURSE_QUIZZES_TAB}'!A${sheetRow}:I${sheetRow}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [payload] },
    });
  } else {
    await addSheetRow(COURSE_QUIZZES_TAB, payload, spreadsheetId);
  }
  invalidateCourseQuizCache();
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
