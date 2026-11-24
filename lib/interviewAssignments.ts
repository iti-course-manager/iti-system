import { addSheetRow, deleteSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache } from "@/lib/googleSheets";
import { cache } from "react";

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

async function fetchInterviewAssignments(): Promise<InterviewAssignment[]> {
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
    return [];
  }
}

export const getInterviewAssignments = cache(async (): Promise<InterviewAssignment[]> => {
  if (assignmentsCache && Date.now() - assignmentsCache.ts < assignmentsCacheTtlMs) {
    return assignmentsCache.data;
  }
  const data = await fetchInterviewAssignments();
  assignmentsCache = { data, ts: Date.now() };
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
    const spreadsheetId = getSettingsSpreadsheetId();

    // Ensure the tab exists before appending (first-use path).
    await getInterviewAssignments();
    const tabs = await getSettingsTabsWithIds();
    if (!tabs.some((t) => t.title === INTERVIEW_ASSIGNMENTS_TAB)) {
      await ensureAssignmentsTab(spreadsheetId);
    }

    const id = `ias-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)
      .toString()
      .padStart(4, "0")}`;

    const joinScope = (v: string | string[]) =>
      (Array.isArray(v) ? v : [v]).map((s) => String(s || "").trim()).filter(Boolean).join(", ");

    await addSheetRow(INTERVIEW_ASSIGNMENTS_TAB, [
      id,
      data.course,
      data.startDate,
      data.endDate,
      joinScope(data.university),
      joinScope(data.faculty),
      data.instructors.join(", "),
      data.createdBy,
      new Date().toISOString(),
    ], spreadsheetId);

    invalidateInterviewAssignmentsCache();
    return { success: true };
  } catch (error) {
    console.error("Error creating interview assignment:", error);
    return { success: false, error: "Failed to create assignment" };
  }
}

export async function deleteInterviewAssignment(rowNumber: number): Promise<{ success: boolean; error?: string }> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const tabs = await getSettingsTabsWithIds();
    const tab = tabs.find((t) => t.title === INTERVIEW_ASSIGNMENTS_TAB);
    if (!tab) return { success: false, error: "Assignments tab not found" };

    // deleteDimension is 0-indexed: sheet row N -> startIndex N - 1.
    await deleteSheetRow(tab.sheetId, rowNumber - 1, spreadsheetId);

    invalidateInterviewAssignmentsCache();
    return { success: true };
  } catch (error) {
    console.error("Error deleting interview assignment:", error);
    return { success: false, error: "Failed to delete assignment" };
  }
}
