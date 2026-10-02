"use server";

import { allocateToRound, updateRoundStatuses, readRegistrationHeaders, readMainRegistrationSheet, getAuthClient, getColumnLetter, invalidateTabCache, invalidateTabsCache } from "@/lib/googleSheets";
import { enqueueBatchJob } from "@/lib/sheetsWriteQueue";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { parseSheetDate } from "@/lib/dates";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import { createInterviewAssignment, deleteInterviewAssignment, getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { revalidatePath, revalidateTag } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const PYTHON_LVL1_NAME = "Introduction to Programming Using Python (Level 1)";

async function resolveInterviewColumn(spreadsheetId: string, sheets?: Awaited<ReturnType<typeof getAuthClient>>): Promise<number> {
  const headers = await readRegistrationHeaders(spreadsheetId);
  let colIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "interview");

  if (colIndex !== -1) return colIndex;

  // The Interview column doesn't exist yet; append it to the sheet.
  colIndex = headers.length;
  const colLetter = getColumnLetter(colIndex);
  await sheets!.spreadsheets.values.update({
    spreadsheetId,
    range: `'Form_Responses_1'!${colLetter}1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["Interview"]] },
  });
  return colIndex;
}

const INTERVIEW_STATUSES = ["Pass", "Waitlist", "Reject"] as const;

type SheetsClient = Awaited<ReturnType<typeof getAuthClient>>;

/**
 * Verifies that an instructor is allowed to touch a specific applicant row:
 * the row must match at least one of their own assignments. Positions mirror
 * the allocator row mapping (timestamp=row[0], university=row[6],
 * faculty=row[7], course=row[9]) so the check agrees with what they see.
 */
async function instructorCanTouchRow(
  email: string,
  rowNumber: number,
  sheets: SheetsClient,
): Promise<boolean> {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) return false;

  const mine = getAssignmentsForInstructor(await getInterviewAssignments(), email);
  if (mine.length === 0) return false;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'Form_Responses_1'!A${rowNumber}:ZZ${rowNumber}`,
  });
  const row = res.data.values?.[0] || [];

  const student = {
    course: normalizeCourseName(String(row[9] || "")) || "",
    university: String(row[6] || "").trim(),
    faculty: String(row[7] || "").trim(),
    timestamp: String(row[0] || ""),
  };

  return mine.some((a) =>
    matchesInterviewFilters(student, {
      course: a.course,
      university: a.university,
      faculty: a.faculty,
      startDate: a.startDate,
      endDate: a.endDate,
    }),
  );
}

export async function updateInterviewStatusAction(rowNumber: number, status: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return { success: false, error: "Unauthorized" };

    const role = session.user.role;
    const isAdmin = ['admin', 'system_admin'].includes(role);

    if (!isAdmin) {
      if (role !== "instructor") return { success: false, error: "Unauthorized" };
      if (!INTERVIEW_STATUSES.includes(status as (typeof INTERVIEW_STATUSES)[number])) {
        return { success: false, error: "Invalid status" };
      }
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");
    const sheets = await getAuthClient();

    if (!isAdmin) {
      const allowed = await instructorCanTouchRow(session.user.email || "", rowNumber, sheets);
      if (!allowed) return { success: false, error: "Unauthorized" };
    }

    const statusColIndex = await resolveInterviewColumn(spreadsheetId, sheets);
    const colLetter = getColumnLetter(statusColIndex);

    // Write directly to the target cell — no full-sheet scan required.
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'Form_Responses_1'!${colLetter}${rowNumber}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[status]] },
    });

    revalidatePath("/(dashboard)/interviews");
    invalidateTabCache("Form_Responses_1");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to update status:", error);
    return { success: false, error: "Failed to update status" };
  }
}

async function syncEmptyInterviewStatuses(spreadsheetId: string) {
  try {
    const sheets = await getAuthClient();
    const headers = await readRegistrationHeaders(spreadsheetId);
    const courseColIndex = headers.findIndex((h) => String(h).toLowerCase().includes("course"));
    const interviewColIndex = await resolveInterviewColumn(spreadsheetId, sheets);

    if (courseColIndex === -1) {
      return { success: false, error: "Missing Course column", synced: 0 };
    }

    const rows = await readMainRegistrationSheet(spreadsheetId);
    // Loud empty-source guard: a throttled/failed read must never masquerade
    // as a successful no-op sync ("Synced 0").
    if (rows.length === 0) {
      return { success: false, error: "Could not read applications — please retry." };
    }

    const colLetter = getColumnLetter(interviewColIndex);
    const updates: { range: string; values: string[][] }[] = [];

    // readMainRegistrationSheet starts at A2, so row j maps to sheet row j + 2.
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      const currentStatus = row.length > interviewColIndex ? row[interviewColIndex] : undefined;

      if (currentStatus !== undefined && currentStatus !== null && currentStatus.toString().trim() !== "") {
        continue;
      }

      const course = String(row[courseColIndex] || "");
      const isPython1 = normalizeCourseName(course) === PYTHON_LVL1_NAME;
      const newStatus = isPython1 ? "Pass" : "Waitlist";

      updates.push({
        range: `'Form_Responses_1'!${colLetter}${j + 2}`,
        values: [[newStatus]],
      });
    }

    if (updates.length === 0) {
      return { success: true, jobId: null as string | null, total: 0 };
    }

    const { jobId, total } = enqueueBatchJob({
      label: `Sync empty statuses (${updates.length} rows)`,
      spreadsheetId,
      entries: updates,
      createdBy: "system",
      invalidateTabs: ["Form_Responses_1"],
    });

    return { success: true, jobId, total };
  } catch (error: unknown) {
    console.error("Failed to sync interview statuses:", error);
    return { success: false, error: "Failed to sync statuses" };
  }
}

export async function syncInterviewStatusesAction() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

    const result = await syncEmptyInterviewStatuses(spreadsheetId);
    if (!result.success) {
      return { success: false, error: result.error || "Failed to sync statuses" };
    }

    // Nothing to fill — no job needed.
    if (!result.jobId) {
      return { success: true, jobId: null as string | null, total: 0 };
    }

    return { success: true, jobId: result.jobId, total: result.total };
  } catch (error: unknown) {
    console.error("Failed to sync interview statuses:", error);
    return { success: false, error: "Failed to sync statuses" };
  }
}

export async function allocateToRoundAction(roundName: string, payload: { originalRow: (string | number | boolean)[], rowNumber: number }[]) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }

    const passedRows = payload.map(p => p.originalRow);

    if (passedRows.length > 0) {
      await allocateToRound(roundName, passedRows);

      // Update the "Round" column for passed students on the Main Registration Sheet
      await updateRoundStatuses(roundName, payload.map(p => ({ rowNumber: p.rowNumber })));
    }

    // Refresh any pages that depend on this data
    revalidatePath("/(dashboard)/classroom", "page");
    revalidatePath("/(dashboard)/interviews", "page");
    invalidateTabsCache();
    revalidateTag("tabs", { expire: 0 });
    invalidateTabCache(roundName);
    invalidateTabCache("Form_Responses_1");

    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to allocate to round:", error);
    const msg = error instanceof Error ? error.message : "Failed to allocate";
    return { success: false, error: msg };
  }
}

export async function bulkUpdateInterviewStatusAction(
  status: string,
  rowNumbers: number[],
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "system_admin") {
      return { success: false, error: "Unauthorized" };
    }

    if (!INTERVIEW_STATUSES.includes(status as (typeof INTERVIEW_STATUSES)[number])) {
      return { success: false, error: "Invalid status" };
    }

    const targets = [...new Set(rowNumbers)].filter(
      (n) => Number.isInteger(n) && n > 1,
    );
    if (targets.length === 0) {
      return { success: false, error: "No valid rows selected" };
    }
    // Safety ceiling (raises the old 500-row cap — the queue paces any size
    // in 100-range chunks; this only guards against absurd payloads).
    if (targets.length > 5000) {
      return { success: false, error: "Too many rows selected (max 5000). Narrow the filters and retry." };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");
    const sheets = await getAuthClient();

    const statusColIndex = await resolveInterviewColumn(spreadsheetId, sheets);
    const colLetter = getColumnLetter(statusColIndex);

    // Enqueue only — the worker serializes concurrent users' writes and the
    // client polls /api/sheets-jobs for progress. The worker invalidates the
    // tab cache on completion; the client refreshes then.
    const { jobId, total } = enqueueBatchJob({
      label: `Bulk ${status} (${targets.length} rows)`,
      spreadsheetId,
      entries: targets.map((rowNumber) => ({
        range: `'Form_Responses_1'!${colLetter}${rowNumber}`,
        values: [[status]],
      })),
      createdBy: session.user.email || "",
      invalidateTabs: ["Form_Responses_1"],
    });

    return { success: true, jobId, total };
  } catch (error: unknown) {
    console.error("Failed to bulk update statuses:", error);
    return { success: false, error: "Failed to update statuses" };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createInterviewAssignmentAction(input: {
  course: string;
  startDate: string;
  endDate: string;
  university: string;
  faculty: string;
  instructorEmails: string;
}) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }

    const course = String(input.course || "").trim();
    const startDate = String(input.startDate || "").trim();
    const endDate = String(input.endDate || "").trim();
    const university = String(input.university || "").trim();
    const faculty = String(input.faculty || "").trim();

    if (!course) return { success: false, error: "Course is required" };

    const start = parseSheetDate(startDate);
    const end = parseSheetDate(endDate);
    if (!start || !end) {
      return { success: false, error: "Start and end dates must be valid DD/MM/YYYY dates" };
    }
    if (start > end) {
      return { success: false, error: "Start date must be before end date" };
    }

    const instructors = String(input.instructorEmails || "")
      .split(",")
      .map((s) => s.toLowerCase().trim())
      .filter((s) => EMAIL_RE.test(s));
    if (instructors.length === 0) {
      return { success: false, error: "At least one valid instructor email is required" };
    }

    const result = await createInterviewAssignment({
      course,
      startDate,
      endDate,
      university,
      faculty,
      instructors: [...new Set(instructors)],
      createdBy: session.user.email || "",
    });
    if (!result.success) return { success: false, error: result.error };

    revalidatePath("/(dashboard)/interviews", "page");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to create interview assignment:", error);
    return { success: false, error: "Failed to create assignment" };
  }
}

export async function deleteInterviewAssignmentAction(rowNumber: number) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized" };
    }
    if (!Number.isInteger(rowNumber) || rowNumber <= 1) {
      return { success: false, error: "Invalid assignment" };
    }

    const result = await deleteInterviewAssignment(rowNumber);
    if (!result.success) return { success: false, error: result.error };

    revalidatePath("/(dashboard)/interviews", "page");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to delete interview assignment:", error);
    return { success: false, error: "Failed to delete assignment" };
  }
}