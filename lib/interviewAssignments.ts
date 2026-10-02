import { addSheetRow, deleteSheetRow, getAllTabsWithIds, getAuthClient } from "@/lib/googleSheets";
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
  /** Empty string = all universities */
  university: string;
  /** Empty string = all faculties */
  faculty: string;
  /** Lowercased instructor emails */
  instructors: string[];
  createdBy: string;
  createdAt: string;
  /** 1-indexed sheet row (header = 1); used for deletion */
  rowNumber: number;
};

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
}

async function fetchInterviewAssignments(): Promise<InterviewAssignment[]> {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    console.error("MAIN_SPREADSHEET_ID missing");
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
      .map((row, index) => ({
        id: String(row[0] || "").trim(),
        course: String(row[1] || "").trim(),
        startDate: String(row[2] || "").trim(),
        endDate: String(row[3] || "").trim(),
        university: String(row[4] || "").trim(),
        faculty: String(row[5] || "").trim(),
        instructors: String(row[6] || "")
          .split(",")
          .map((s: string) => s.toLowerCase().trim())
          .filter(Boolean),
        createdBy: String(row[7] || "").trim(),
        createdAt: String(row[8] || "").trim(),
        rowNumber: index + 2, // +1 header, +1 for 1-indexed rows
      }))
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
  university: string;
  faculty: string;
  instructors: string[];
  createdBy: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) return { success: false, error: "Missing MAIN_SPREADSHEET_ID" };

    // Ensure the tab exists before appending (first-use path).
    await getInterviewAssignments();
    const tabs = await getAllTabsWithIds();
    if (!tabs.some((t) => t.title === INTERVIEW_ASSIGNMENTS_TAB)) {
      await ensureAssignmentsTab(spreadsheetId);
    }

    const id = `ias-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)
      .toString()
      .padStart(4, "0")}`;

    await addSheetRow(INTERVIEW_ASSIGNMENTS_TAB, [
      id,
      data.course,
      data.startDate,
      data.endDate,
      data.university,
      data.faculty,
      data.instructors.join(", "),
      data.createdBy,
      new Date().toISOString(),
    ]);

    invalidateInterviewAssignmentsCache();
    return { success: true };
  } catch (error) {
    console.error("Error creating interview assignment:", error);
    return { success: false, error: "Failed to create assignment" };
  }
}

export async function deleteInterviewAssignment(rowNumber: number): Promise<{ success: boolean; error?: string }> {
  try {
    const tabs = await getAllTabsWithIds();
    const tab = tabs.find((t) => t.title === INTERVIEW_ASSIGNMENTS_TAB);
    if (!tab) return { success: false, error: "Assignments tab not found" };

    // deleteDimension is 0-indexed: sheet row N -> startIndex N - 1.
    await deleteSheetRow(tab.sheetId, rowNumber - 1);

    invalidateInterviewAssignmentsCache();
    return { success: true };
  } catch (error) {
    console.error("Error deleting interview assignment:", error);
    return { success: false, error: "Failed to delete assignment" };
  }
}
