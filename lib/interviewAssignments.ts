import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache, updateSheetRow } from "@/lib/googleSheets";
import { cache } from "react";
import { getCollection, createInterviewAssignmentInDb, saveDb } from "@/lib/db";
import { activeOnly, isSoftDeleted } from "@/lib/softDelete";
import { getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

export const INTERVIEW_ASSIGNMENTS_TAB = "InterviewAssignments";

const ASSIGNMENT_HEADERS = [
  "Id",
  "Course",
  "StartDate",
  "EndDate",
  "University",
  "Faculty",
  "Instructors",
  "CreatedBy",
  "CreatedAt",
  "DeletedAt",
];

export type InterviewAssignment = {
  id: string;
  course: string;
  startDate: string;
  endDate: string;
  /** Raw sheet cell (comma-joined when multi). Empty string = all universities */
  university: string;
  /** Raw sheet cell (comma-joined when multi). Empty string = all faculties */
  faculty: string;
  /** Parsed scope sets ([] = all). Sheet columns stay single cells. */
  universities: string[];
  faculties: string[];
  /** Lowercased instructor emails */
  instructors: string[];
  createdBy: string;
  createdAt: string;
  /** Soft-delete timestamp; set by delete (hidden, restorable). */
  deletedAt?: string | null;
  /** 1-indexed sheet row (header = 1); used for deletion */
  rowNumber: number;
};

/** Parse a multi-scope cell: comma-joined values, empty = all. */
export function parseScopeList(cell: string): string[] {
  return String(cell || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Module-level cache mirroring the SystemUsers pattern in lib/users.ts.
 * Mutations call invalidateInterviewAssignmentsCache() to keep it fresh.
 */
const assignmentsCacheTtlMs = 5 * 60_000;
let assignmentsCache: { data: InterviewAssignment[]; ts: number } | null = null;

export function invalidateInterviewAssignmentsCache(): void {
  assignmentsCache = null;
}

async function ensureAssignmentsTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title: INTERVIEW_ASSIGNMENTS_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${INTERVIEW_ASSIGNMENTS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [ASSIGNMENT_HEADERS] },
  });
  // The tab is new: drop cached metadata so the next lookup sees it.
  invalidateTabsCache();
}

async function fetchInterviewAssignments(throwOnError = false): Promise<InterviewAssignment[]> {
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
        range: `'${INTERVIEW_ASSIGNMENTS_TAB}'!A:J`,
      });
    } catch (error: unknown) {
      const err = error as { code?: number; message?: string };
      if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
        // Create the tab on first use.
        await ensureAssignmentsTab(spreadsheetId);
        return [];
      }
      throw error;
    }

    const rows = response.data.values || [];
    if (rows.length <= 1) return []; // Only headers or empty

    return rows
      .slice(1)
      .map((row, index) => {
        const university = String(row[4] || "").trim();
        const faculty = String(row[5] || "").trim();
        return {
          id: String(row[0] || "").trim(),
          course: String(row[1] || "").trim(),
          startDate: String(row[2] || "").trim(),
          endDate: String(row[3] || "").trim(),
          university,
          faculty,
          universities: parseScopeList(university),
          faculties: parseScopeList(faculty),
          instructors: String(row[6] || "")
            .split(",")
            .map((s: string) => s.toLowerCase().trim())
            .filter(Boolean),
          createdBy: String(row[7] || "").trim(),
          createdAt: String(row[8] || "").trim(),
          deletedAt: String(row[9] || "").trim() || null,
          rowNumber: index + 2, // +1 header, +1 for 1-indexed rows
        };
      })
      .filter((a) => a.id && a.course);
  } catch (error) {
    console.error("Error getting interview assignments:", error);
    if (throwOnError) throw error;
    return [];
  }
}

function mapAssignmentDoc(doc: Record<string, unknown>): InterviewAssignment {
  return {
    id: String(doc.id || ""),
    course: String(doc.course || ""),
    startDate: String(doc.startDate || ""),
    endDate: String(doc.endDate || ""),
    university: String(doc.university || ""),
    faculty: String(doc.faculty || ""),
    universities: Array.isArray(doc.universities)
      ? (doc.universities as string[])
      : String(doc.universities || "").split(",").map((s) => s.trim()).filter(Boolean),
    faculties: Array.isArray(doc.faculties)
      ? (doc.faculties as string[])
      : String(doc.faculties || "").split(",").map((s) => s.trim()).filter(Boolean),
    instructors: Array.isArray(doc.instructors)
      ? (doc.instructors as string[])
      : String(doc.instructors || "").split(",").map((s) => s.toLowerCase().trim()).filter(Boolean),
    createdBy: String(doc.createdBy || ""),
    createdAt: String(doc.createdAt || ""),
    deletedAt: String(doc.deletedAt || "").trim() || null,
    rowNumber: typeof doc.rowNumber === "number" ? doc.rowNumber : -1, // DB records have no sheet row
  };
}

/**
 * Read all interview assignments from the DB `interview_assignments` collection.
 * Falls back to an empty array if the collection doesn't exist yet (before
 * migration runs).
 */
export async function getInterviewAssignmentsFromDb(): Promise<InterviewAssignment[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("interview_assignments")
      : ((await getCollection("interview_assignments")).find() as Record<string, unknown>[]);
    return activeOnly(docs.map(mapAssignmentDoc));
  } catch (error) {
    console.error("Error getting interview assignments from DB:", error);
    return [];
  }
}

export const getInterviewAssignmentsFromSheets = fetchInterviewAssignments;

export const getInterviewAssignments = cache(async (): Promise<InterviewAssignment[]> => {
  if (!pgDocumentsEnabled() && assignmentsCache && Date.now() - assignmentsCache.ts < assignmentsCacheTtlMs) {
    return assignmentsCache.data;
  }
  // DB-primary (dual-written on create/delete); fall back to Sheets only when
  // the DB is empty, then populate the DB from what Sheets returned.
  let data = await getInterviewAssignmentsFromDb();
  if (data.length === 0) {
    data = await fetchInterviewAssignments();
    if (data.length > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const row of data) {
              await upsertDocument("interview_assignments", row.id, {
                id: row.id,
                course: row.course,
                startDate: row.startDate,
                endDate: row.endDate,
                university: row.university,
                faculty: row.faculty,
                universities: row.universities,
                faculties: row.faculties,
                instructors: row.instructors,
                createdBy: row.createdBy,
                createdAt: row.createdAt,
                deletedAt: row.deletedAt ?? null,
              } as unknown as Record<string, unknown>);
            }
          } else {
            for (const row of data) {
              await createInterviewAssignmentInDb(
                {
                  id: row.id,
                  course: row.course,
                  startDate: row.startDate,
                  endDate: row.endDate,
                  university: row.university,
                  faculty: row.faculty,
                  universities: row.universities,
                  faculties: row.faculties,
                  instructors: row.instructors,
                  createdBy: row.createdBy,
                  createdAt: row.createdAt,
                  deletedAt: row.deletedAt ?? null,
                },
                false,
              );
            }
            await saveDb();
          }
        } catch (e) {
          console.error("Failed to populate assignments DB from Sheets:", e);
        }
      })();
    }
  }
  data = activeOnly(data);
  if (data.length > 0) {
    assignmentsCache = { data, ts: Date.now() };
  }
  return data;
});

export function getAssignmentsForInstructor(
  assignments: InterviewAssignment[],
  email: string,
): InterviewAssignment[] {
  const normalized = email.toLowerCase().trim();
  return assignments.filter((a) => a.instructors.includes(normalized));
}

export async function createInterviewAssignment(data: {
  course: string;
  startDate: string;
  endDate: string;
  /** Single value or multi-select list; stored comma-joined. */
  university: string | string[];
  faculty: string | string[];
  instructors: string[];
  createdBy: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const id = `ias-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)
      .toString()
      .padStart(4, "0")}`;

    const joinScope = (v: string | string[]) =>
      (Array.isArray(v) ? v : [v]).map((s) => String(s || "").trim()).filter(Boolean).join(", ");

    const createdAt = new Date().toISOString();

    // DB first (primary), Sheets backup best-effort.
    const assignmentDoc = {
      id,
      course: data.course,
      startDate: data.startDate,
      endDate: data.endDate,
      university: joinScope(data.university),
      faculty: joinScope(data.faculty),
      universities: (Array.isArray(data.university) ? data.university : [data.university]).filter(Boolean),
      faculties: (Array.isArray(data.faculty) ? data.faculty : [data.faculty]).filter(Boolean),
      instructors: data.instructors.map((s) => s.toLowerCase().trim()),
      createdBy: data.createdBy,
      createdAt,
    };
    if (pgDocumentsEnabled()) {
      await upsertDocument("interview_assignments", id, assignmentDoc as unknown as Record<string, unknown>);
    } else {
      await createInterviewAssignmentInDb(assignmentDoc, true);
    }
    invalidateInterviewAssignmentsCache();

    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      await getInterviewAssignments();
      const tabs = await getSettingsTabsWithIds();
      if (!tabs.some((t) => t.title === INTERVIEW_ASSIGNMENTS_TAB)) {
        await ensureAssignmentsTab(spreadsheetId);
      }
      await addSheetRow(INTERVIEW_ASSIGNMENTS_TAB, [
        id,
        data.course,
        data.startDate,
        data.endDate,
        joinScope(data.university),
        joinScope(data.faculty),
        data.instructors.join(", "),
        data.createdBy,
        createdAt,
      ], spreadsheetId);
    } catch (error) {
      console.error("Failed to back up assignment to Sheets (saved in DB):", error);
    }

    return { success: true };
  } catch (error) {
    console.error("Error creating interview assignment:", error);
    return { success: false, error: "Failed to create assignment" };
  }
}

export async function deleteInterviewAssignment(
  rowNumberOrId: number | string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const isId = typeof rowNumberOrId === "string" && rowNumberOrId.trim() !== "";
    const assignments = await getInterviewAssignments();
    const target = isId
      ? assignments.find((a) => a.id === rowNumberOrId)
      : assignments.find((a) => a.rowNumber === rowNumberOrId);

    // Resolve actual sheet row number from Sheets (DB records have rowNumber: -1).
    let sheetRowNumber =
      typeof rowNumberOrId === "number" && Number.isInteger(rowNumberOrId) && rowNumberOrId > 1
        ? rowNumberOrId
        : -1;
    const targetId = isId ? rowNumberOrId : target?.id;

    const nowIso = new Date().toISOString();
    if (targetId) {
      // Soft-delete in DB (hidden + restorable); keep the doc.
      try {
        if (pgDocumentsEnabled()) {
          const doc = await getDocument("interview_assignments", targetId);
          if (doc) {
            await upsertDocument("interview_assignments", targetId, { ...doc, deletedAt: nowIso });
          }
        } else {
          const col = await getCollection("interview_assignments");
          const doc = col.findOne({ id: targetId } as object) as Record<string, unknown> | null;
          if (doc) {
            doc.deletedAt = nowIso;
            await saveDb();
          }
        }
      } catch (e) {
        console.error("Failed to soft-delete assignment in DB:", e);
      }
    }
    invalidateInterviewAssignmentsCache();

    // Sheets backup: stamp DeletedAt on the row (best-effort), keep the row.
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      if (sheetRowNumber <= 1 && targetId) {
        const sheetRows = await fetchInterviewAssignments();
        const sheetMatch = sheetRows.find((r) => r.id === targetId);
        if (sheetMatch && sheetMatch.rowNumber > 1) {
          sheetRowNumber = sheetMatch.rowNumber;
        }
      }
      if (sheetRowNumber > 1 && targetId) {
        const sheetRows = await fetchInterviewAssignments();
        const match = sheetRows.find((r) => r.id === targetId);
        if (match) {
          await updateSheetRow(
            INTERVIEW_ASSIGNMENTS_TAB,
            match.rowNumber,
            [
              match.id, match.course, match.startDate, match.endDate, match.university,
              match.faculty, match.instructors.join(", "), match.createdBy, match.createdAt, nowIso,
            ],
            spreadsheetId,
          );
        }
      }
    } catch (error) {
      console.error("Failed to back up assignment soft-delete to Sheets (deleted in DB):", error);
    }

    return { success: true };
  } catch (error) {
    console.error("Error deleting interview assignment:", error);
    return { success: false, error: "Failed to delete assignment" };
  }
}

/** Restore a soft-deleted interview assignment. */
export async function restoreInterviewAssignment(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanId = String(id || "").trim();
    if (!cleanId) return { success: false, error: "Assignment id is required" };
    if (pgDocumentsEnabled()) {
      const doc = await getDocument("interview_assignments", cleanId);
      if (!doc) return { success: false, error: "Assignment not found" };
      await upsertDocument("interview_assignments", cleanId, { ...doc, deletedAt: null });
    } else {
      const col = await getCollection("interview_assignments");
      const doc = col.findOne({ id: cleanId } as object) as Record<string, unknown> | null;
      if (!doc) return { success: false, error: "Assignment not found" };
      doc.deletedAt = null;
      await saveDb();
    }
    invalidateInterviewAssignmentsCache();
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const sheetRows = await fetchInterviewAssignments();
      const match = sheetRows.find((r) => r.id === cleanId);
      if (match) {
        await updateSheetRow(
          INTERVIEW_ASSIGNMENTS_TAB,
          match.rowNumber,
          [
            match.id, match.course, match.startDate, match.endDate, match.university,
            match.faculty, match.instructors.join(", "), match.createdBy, match.createdAt, "",
          ],
          spreadsheetId,
        );
      }
    } catch (e) {
      console.error("Failed to back up assignment restore to Sheets:", e);
    }
    return { success: true };
  } catch (error) {
    console.error("Error restoring interview assignment:", error);
    return { success: false, error: "Failed to restore assignment" };
  }
}

export { isSoftDeleted };
