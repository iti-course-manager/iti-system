/**
 * Server-only course config IO for the `Courses` settings tab.
 * Client components must import from lib/courseConfig.ts (pure) instead.
 */

import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import { COURSES_TAB, DEFAULT_COURSE_CONFIG, normalizeAdmissionSettings, type AdmissionSettings, type CourseConfig, normalizeAssessmentMode, parseCourseConfigRow } from "@/lib/courseConfig";
import { getCollection, saveDb, upsertCourseConfigInDb } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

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
      values: [["Course", "DisplayName", "InterviewRequired", "AssessmentMode", "Active", "CreatedAt", "UpdatedAt", "DeletedAt", "AdmissionJSON"]],
    },
  });
  invalidateTabsCache();
}

export async function fetchAllCourseConfigs(): Promise<Map<string, CourseConfig>> {
  const out = new Map<string, CourseConfig>();
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch (error) {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    throw error;
  }
  const sheets = await getAuthClient();
  let response;
  try {
    response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${COURSES_TAB}'!A:I`,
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
}

function mapCourseConfigDoc(doc: Record<string, unknown>): CourseConfig | null {
  const course = String(doc.course || "").trim();
  if (!course) return null;
  const deletedAt = String(doc.deletedAt || "").trim() || undefined;
  return {
    course,
    displayName: String(doc.displayName || course),
    interviewRequired: doc.interviewRequired === true || String(doc.interviewRequired).toLowerCase() === "true",
    assessmentMode: normalizeAssessmentMode(doc.assessmentMode),
    active: doc.active !== false && String(doc.active).toLowerCase() !== "false",
    createdAt: String(doc.createdAt || ""),
    updatedAt: String(doc.updatedAt || ""),
    ...(deletedAt ? { deletedAt } : {}),
    ...(doc.admission ? { admission: normalizeAdmissionSettings(doc.admission) } : {}),
  };
}

async function getAllCourseConfigsFromDb(includeDeleted = false): Promise<Map<string, CourseConfig>> {
  const out = new Map<string, CourseConfig>();
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("course_configs")
      : ((await getCollection("course_configs")).find() as Record<string, unknown>[]);
    for (const doc of docs) {
      const cfg = mapCourseConfigDoc(doc);
      if (!cfg) continue;
      if (cfg.deletedAt && !includeDeleted) continue;
      out.set(cfg.course, cfg);
    }
  } catch (error) {
    console.error("Error getting course configs from DB:", error);
  }
  return out;
}

/** All course configs including soft-deleted (admin restore views). */
export async function getAllCourseConfigsIncludingDeleted(): Promise<CourseConfig[]> {
  const db = await getAllCourseConfigsFromDb(true);
  if (db.size > 0) return Array.from(db.values());
  const sheets = await fetchAllCourseConfigs();
  return Array.from(sheets.values());
}

async function getAllCourseConfigsCached(): Promise<Map<string, CourseConfig>> {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  // DB-primary; fall back to Sheets only when the DB is empty, then populate.
  const fromDb = await getAllCourseConfigsFromDb();
  if (fromDb.size > 0) {
    cacheBox = { data: fromDb, ts: Date.now() };
    return fromDb;
  }
  try {
    const fetched = await fetchAllCourseConfigs();
    const data = new Map<string, CourseConfig>(
      Array.from(fetched.entries()).filter(([, cfg]) => !cfg.deletedAt),
    );
    cacheBox = { data, ts: Date.now() };
    if (fetched.size > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const cfg of fetched.values()) {
              await upsertDocument("course_configs", cfg.course, cfg as unknown as Record<string, unknown>);
            }
          } else {
            for (const cfg of fetched.values()) {
              await upsertCourseConfigInDb(cfg as unknown as Record<string, unknown>, false);
            }
            await saveDb();
          }
        } catch (e) {
          console.error("Failed to populate course configs DB from Sheets:", e);
        }
      })();
    }
    return data;
  } catch (error) {
    console.error("Error getting course configs:", error);
    return cacheBox?.data ?? new Map<string, CourseConfig>();
  }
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

/** Creates or refreshes a course config row. DB first, Sheets backup best-effort. */
export async function upsertCourseConfig(data: {
  course: string;
  displayName: string;
  interviewRequired: boolean;
  assessmentMode?: CourseConfig["assessmentMode"];
  active: boolean;
  deletedAt?: string | null;
  admission?: AdmissionSettings;
  updatedBy: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const existing =
    (await getAllCourseConfigsIncludingDeleted().catch(() => [] as CourseConfig[])).find(
      (c) => c.course === data.course,
    ) ?? null;
  const createdAt = existing?.createdAt || now;
  const assessmentMode = normalizeAssessmentMode(data.assessmentMode ?? existing?.assessmentMode);
  const deletedAt =
    data.deletedAt !== undefined ? data.deletedAt : existing?.deletedAt ?? null;
  const admission =
    data.admission !== undefined
      ? normalizeAdmissionSettings(data.admission)
      : existing?.admission
        ? normalizeAdmissionSettings(existing.admission)
        : undefined;

  const courseConfigDoc: Record<string, unknown> = {
    course: data.course,
    displayName: data.displayName,
    interviewRequired: data.interviewRequired,
    assessmentMode,
    active: data.active,
    createdAt,
    updatedAt: now,
    deletedAt,
    ...(admission ? { admission } : {}),
  };
  if (pgDocumentsEnabled()) {
    await upsertDocument("course_configs", data.course, courseConfigDoc);
  } else {
    await upsertCourseConfigInDb(courseConfigDoc);
  }
  invalidateCourseConfigCache();

  // Sheets backup (a view-only/unavailable spreadsheet must not fail the save).
  try {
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
    const dataRowIdx = rows.slice(1).findIndex((r) => String(r[0] || "").trim() === data.course);

    if (dataRowIdx !== -1) {
      const sheetRow = dataRowIdx + 2;
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${COURSES_TAB}'!A${sheetRow}:I${sheetRow}`,
        valueInputOption: "RAW",
        requestBody: {
          values: [[data.course, data.displayName, String(data.interviewRequired), assessmentMode, String(data.active), createdAt, now, deletedAt || "", admission ? JSON.stringify(admission) : ""]],
        },
      });
    } else {
      await addSheetRow(
        COURSES_TAB,
        [data.course, data.displayName, String(data.interviewRequired), assessmentMode, String(data.active), createdAt, now, deletedAt || "", admission ? JSON.stringify(admission) : ""],
        spreadsheetId,
      );
    }
  } catch (error) {
    console.error("Failed to back up course config to Sheets (saved in DB):", error);
  }
}

/** Soft-delete a course config (hidden from active lists, restorable). */
export async function archiveCourseConfig(course: string): Promise<boolean> {
  const all = await getAllCourseConfigsIncludingDeleted();
  const existing = all.find((c) => c.course === course);
  if (!existing) return false;
  await upsertCourseConfig({
    course: existing.course,
    displayName: existing.displayName,
    interviewRequired: existing.interviewRequired,
    assessmentMode: existing.assessmentMode,
    active: false,
    deletedAt: new Date().toISOString(),
    updatedBy: "",
  });
  return true;
}

/** Restore a soft-deleted course config. */
export async function restoreCourseConfig(course: string): Promise<boolean> {
  const all = await getAllCourseConfigsIncludingDeleted();
  const existing = all.find((c) => c.course === course);
  if (!existing) return false;
  await upsertCourseConfig({
    course: existing.course,
    displayName: existing.displayName,
    interviewRequired: existing.interviewRequired,
    assessmentMode: existing.assessmentMode,
    active: true,
    deletedAt: null,
    updatedBy: "",
  });
  return true;
}
