import { addSheetRow, deleteSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";
import { getCollection, createInterviewAssignmentInDb, deleteInterviewAssignmentInDb, saveDb } from "@/lib/db";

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
        range: `'${INTERVIEW_ASSIGNMENTS_TAB}'!A:I`,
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

/**
 * Read all interview assignments from the DB `interview_assignments` collection.
 * Falls back to an empty array if the collection doesn't exist yet (before
 * migration runs).
 */
export async function getInterviewAssignmentsFromDb(): Promise<InterviewAssignment[]> {
  try {
    const col = await getCollection("interview_assignments");
    const docs = col.find() as Record<string, unknown>[];
    const result: InterviewAssignment[] = [];
    for (const doc of docs) {
      result.push({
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
          : String(doc.instructors || "").split(",").map((s) => s.trim()).filter(Boolean),
        createdBy: String(doc.createdBy || ""),
        createdAt: String(doc.createdAt || ""),
        rowNumber: -1, // DB records have no sheet row
      });
    }
    return result;
  } catch (error) {
    console.error("Error getting interview assignments from DB:", error);
    return [];
  }
}

export const getInterviewAssignmentsFromSheets = fetchInterviewAssignments;

export const getInterviewAssignments = cache(async (): Promise<InterviewAssignment[]> => {
  if (assignmentsCache && Date.now() - assignmentsCache.ts < assignmentsCacheTtlMs) {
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
              },
              false,
            );
          }
          await saveDb();
        } catch (e) {
          console.error("Failed to populate assignments DB from Sheets:", e);
        }
      })();
    }
  }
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
    await createInterviewAssignmentInDb(
      {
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
      },
      true,
    );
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
    const spreadsheetId = getSettingsSpreadsheetId();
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
    if (sheetRowNumber <= 1 && targetId) {
      const sheetRows = await fetchInterviewAssignments();
      const sheetMatch = sheetRows.find((r) => r.id === targetId);
      if (sheetMatch && sheetMatch.rowNumber > 1) {
        sheetRowNumber = sheetMatch.rowNumber;
      }
    }

    if (targetId) {
      await deleteInterviewAssignmentInDb(targetId);
    }
    invalidateInterviewAssignmentsCache();

    // Sheets backup removal, best-effort (resolve sheet row by id when needed).
    try {
      if (sheetRowNumber > 1) {
        const tabs = await getSettingsTabsWithIds();
        const tab = tabs.find((t) => t.title === INTERVIEW_ASSIGNMENTS_TAB);
        if (tab) {
          // deleteDimension is 0-indexed: sheet row N -> startIndex N - 1.
          await deleteSheetRow(tab.sheetId, sheetRowNumber - 1, spreadsheetId);
        }
      }
    } catch (error) {
      console.error("Failed to back up assignment deletion to Sheets (deleted in DB):", error);
    }

    return { success: true };
  } catch (error) {
    console.error("Error deleting interview assignment:", error);
    return { success: false, error: "Failed to delete assignment" };
  }
}
