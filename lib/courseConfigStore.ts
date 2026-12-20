/**
 * Server-only course config IO for the `Courses` settings tab.
 * Client components must import from lib/courseConfig.ts (pure) instead.
 */

import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import { COURSES_TAB, DEFAULT_COURSE_CONFIG, type CourseConfig, parseCourseConfigRow } from "@/lib/courseConfig";

// Server-only: googleapis access. Client components must import from
// lib/courseConfig.ts (pure) instead — never from this module.

const cacheTtlMs = 5 * 60_000;
let cacheBox: { data: Map<string, CourseConfig>; ts: number } | null = null;

export function invalidateCourseConfigCache(): void {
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
              title: COURSES_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${COURSES_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [["Course", "DisplayName", "InterviewRequired", "Active", "CreatedAt", "UpdatedAt"]],
    },
  });
  invalidateTabsCache();
}

async function fetchAllCourseConfigs(): Promise<Map<string, CourseConfig>> {
  const out = new Map<string, CourseConfig>();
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
        range: `'${COURSES_TAB}'!A:F`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        // Read path: never create tabs. A view-only service account would
        // throw a permission error, and a missing Courses tab simply means
        // no course configs yet (upsertCourseConfig creates it on write).
        return out;
      }
      throw error;
    }
    const rows = response.data.values || [];
    for (const row of rows.slice(1)) {
      const parsed = parseCourseConfigRow(row);
      if (parsed) out.set(parsed.course, parsed);
    }
    return out;
  } catch (error) {
    console.error("Error getting course configs:", error);
    return out;
  }
}

async function getAllCourseConfigsCached(): Promise<Map<string, CourseConfig>> {
  if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  const data = await fetchAllCourseConfigs();
  cacheBox = { data, ts: Date.now() };
  return data;
}

/** Course config with legacy defaults when the course was never configured. */
export const getCourseConfig = cache(async (course: string): Promise<CourseConfig> => {
  const all = await getAllCourseConfigsCached();
  const found = all.get(course);
  return found ? { ...found } : { ...DEFAULT_COURSE_CONFIG, course };
});

/** Returns all course configs. */
export const getAllCourseConfigs = cache(async (): Promise<CourseConfig[]> => {
  const all = await getAllCourseConfigsCached();
  return Array.from(all.values());
});

/** Creates or refreshes a course config row. */
export async function upsertCourseConfig(data: {
  course: string;
  displayName: string;
  interviewRequired: boolean;
  active: boolean;
  updatedBy: string;
}): Promise<void> {
  const spreadsheetId = getSettingsSpreadsheetId();
  const sheets = await getAuthClient();

  let response;
  try {
    response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${COURSES_TAB}'!A:A`,
    });
  } catch (error: unknown) {
    const err = error as { code?: number; message?: string };
    if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
      await ensureTab(spreadsheetId);
      response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${COURSES_TAB}'!A:A`,
      });
    } else {
      throw error;
    }
  }
  const rows = response.data.values || [];
  const rowIdx = rows.findIndex((r) => String(r[0] || "").trim() === data.course);
  const now = new Date().toISOString();

  if (rowIdx !== -1) {
    const existing = await getCourseConfig(data.course);
    const createdAt = existing?.createdAt || now;
    const sheetRow = rowIdx + 1;
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${COURSES_TAB}'!A${sheetRow}:F${sheetRow}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[data.course, data.displayName, String(data.interviewRequired), String(data.active), createdAt, now]],
      },
    });
  } else {
    await addSheetRow(
      COURSES_TAB,
      [data.course, data.displayName, String(data.interviewRequired), String(data.active), now, now],
      spreadsheetId,
    );
  }
  invalidateCourseConfigCache();
}
