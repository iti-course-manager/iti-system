"use server";

import { readCourseSheet, getAuthClient, insertRoundColumn, removeRoundColumn, getColumnLetter, getAllTabsWithIds, isSystemTab, readMainRegistrationSheet, readRegistrationHeaders, invalidateTabCache, invalidateTabsCache, getSettingsSpreadsheetId, syncSheetTabToDb } from "@/lib/googleSheets";
import { deleteDbRound } from "@/lib/db";
import { enqueueBatchJob } from "@/lib/sheetsWriteQueue";
import { taskSourceHeader, validateTaskIntegrityFlag } from "@/lib/taskIntegrity";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { isRoundFinalized } from "@/lib/finalized";
import { buildClassroomRoundData } from "@/lib/roundData";
import { buildGradeMap, extractSpreadsheetId, normalizeSyncPhone } from "@/lib/projectGradeSync";
import { MIN_DAYS, MIN_TASKS, dayCount, taskCount, nextDayName, nextTaskName, dayInsertIndex, taskInsertIndex, highestNumberedIndex, maxColumnNumber, numberedColumns } from "@/lib/classroomStructure";
import { getRoundSettings, upsertRoundSettings } from "@/lib/roundSettingsStore";
import { validateRoundSettings } from "@/lib/roundSettings";
import { emitter } from "@/lib/emitter";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { revalidatePath, revalidateTag } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { invalidateUsersCache } from "@/lib/users";
import { NOT_PRESENT } from "@/lib/attendance";
import { buildSyncUpdateEvent } from "@/lib/sseSync";
import { rowIdentityMatches } from "@/lib/rowIdentity";
import { asSheetText } from "@/lib/validators";
import { signStudentProfileToken } from "@/lib/studentProfileToken";

type StudentSyncData = {
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  projectGrade?: string;
  quizGrade?: string;
  bonusPoints?: string;
};

// Syncs a single student's editable data to the Round tab
export async function syncStudentRowAction(
  roundName: string,
  rowNumber: number, 
  startColIndex: number,
  values: string[],
  data: StudentSyncData, // Used for SSE broadcast
  expected?: { phone?: string; name?: string }
) {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing" };
  }

  try {
    const session = await getServerSession(authOptions);
    const role = session?.user.role;
    const isAdmin = !!role && ['admin', 'system_admin'].includes(role);
    // Coordinators assigned to the round may fill/edit cells; every other
    // mutation stays admin/instructor-only.
    const isScopedEditor =
      (role === "instructor" || role === "coordinator") &&
      !!session?.user.assignedRounds?.includes(roundName);
    if (!session || (!isAdmin && !isScopedEditor)) {
      throw new Error("Unauthorized: Cannot modify data for this round");
    }
    if (isSystemTab(roundName)) {
      return { success: false, error: "System tabs cannot be modified from Classroom" };
    }
    if (!Number.isInteger(rowNumber) || rowNumber < 2) {
      return { success: false, error: "Invalid student row number" };
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: "This round is finalized and read-only" };
    }

    const sheets = await getAuthClient();

    // Per-cell writes by RESOLVED header index, never a contiguous range:
    // display-only dynamic `Quiz N` columns (and any custom columns) inside
    // the dynamic block must never be clobbered or shifted. `values`/
    // `startColIndex` are accepted for API compatibility; `data` is
    // authoritative. Live headers are re-read server-side.
    const roundRows = await readCourseSheet(spreadsheetId, `'${roundName}'!A:ZZ`);
    const headers = roundRows.length > 0
      ? roundRows[0].map((h) => String(h || "").toLowerCase().trim())
      : [];
    // Stale-row guard: if client provided identity, make sure the target row still matches.
    if (expected && (expected.phone || expected.name)) {
      const targetRow = roundRows[rowNumber - 1] || [];
      const phoneIdx = headers.findIndex((h) => h.includes("phone") || h.includes("mobile"));
      const nameIdx = headers.findIndex((h) => h === "name" || h.includes("student name"));
      if (!rowIdentityMatches(targetRow as unknown[], expected, { phoneIndex: phoneIdx, nameIndex: nameIdx })) {
        return { success: false, error: "Row changed (different student). Refresh and try again." };
      }
    }
    const normalizeDayKey = (h: string) =>
      h.toLowerCase().replace(/\battendance\b/g, "").replace(/\s+/g, " ").trim();
    const findCol = (name: string): number => headers.indexOf(name.toLowerCase().trim());
    const findDayCol = (name: string): number => {
      const normalized = normalizeDayKey(name);
      return headers.findIndex((h) => h === normalized || normalizeDayKey(h) === normalized);
    };
    const findFinalQuizCol = (): number => {
      const exact = headers.indexOf("quiz");
      if (exact !== -1) return exact;
      const exam = headers.indexOf("exam");
      if (exam !== -1) return exam;
      const quizGrade = headers.findIndex((h) => h.includes("quiz grade"));
      if (quizGrade !== -1) return quizGrade;
      return headers.findIndex((h) => h.includes("quiz") && !/^quiz \d+$/.test(h));
    };

    const updates: { range: string; values: string[][] }[] = [];
    const pushCell = (colIdx: number, value: string) => {
      if (colIdx === -1) return;
      updates.push({
        range: `'${roundName}'!${getColumnLetter(colIdx)}${rowNumber}`,
        values: [[asSheetText(value)]],
      });
    };

    const isAllowedDayHeader = (h: string) => h.startsWith("day ") || h.includes("attendance day");
    const isAllowedTaskHeader = (h: string) =>
      !h.includes("source") && (h.startsWith("task ") || (h.includes("task") && /\d/.test(h)));

    for (const [day, value] of Object.entries(data.attendance ?? {})) {
      const normalized = day.toLowerCase().trim();
      if (!isAllowedDayHeader(normalized)) continue;
      pushCell(findDayCol(normalized), String(value ?? ""));
    }
    for (const [task, value] of Object.entries(data.tasks ?? {})) {
      const normalized = task.toLowerCase().trim();
      if (!isAllowedTaskHeader(normalized)) continue;
      pushCell(findCol(normalized), String(value ?? ""));
    }
    pushCell(headers.findIndex((h) => h.includes("project")), String(data.projectGrade ?? ""));
    pushCell(findFinalQuizCol(), String(data.quizGrade ?? ""));
    pushCell(headers.findIndex((h) => h.includes("bonus")), String(data.bonusPoints ?? ""));

    if (updates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: { valueInputOption: "USER_ENTERED", data: updates },
      });
    }
    
    // Broadcast the update via SSE (scope=sync-update; no PII)
    emitter.emit(
      'sync-update',
      buildSyncUpdateEvent(roundName, rowNumber, {
        attendance: data.attendance ?? {},
        tasks: data.tasks ?? {},
        projectGrade: data.projectGrade ?? "",
        quizGrade: data.quizGrade ?? "",
        bonusPoints: data.bonusPoints ?? "",
      }),
    );
    emitDashboardUpdate("row-sync");

    invalidateTabCache(roundName);
    await syncSheetTabToDb(roundName).catch((e) =>
      console.error("Failed to mirror round to DB:", e),
    );

    return { success: true };
  } catch (error) {
    console.error("Sync error:", error);
    return { success: false, error: "Failed to sync" };
  }
}

type StructureKind = "day" | "task";

type StructureSession = {
  user: { role: string; assignedRounds?: string[] };
} | null;

function structureAuthError(session: StructureSession, roundName: string): string | null {
  if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
    return "Unauthorized: Only administrators can modify classroom structure";
  }
  if (isSystemTab(roundName)) {
    return "System tabs cannot be modified as rounds";
  }
  return null;
}

/** Live header row for a round; throws when headers are unreadable. */
async function readRoundHeaders(spreadsheetId: string, roundName: string): Promise<{ headers: string[]; rowCount: number; startColIndex: number }> {
  const roundRows = await readCourseSheet(spreadsheetId, `'${roundName}'!A:ZZ`);
  if (roundRows.length === 0) {
    throw new Error(`Round "${roundName}" headers unavailable — please try again`);
  }
  const headers = roundRows[0].map(h => String(h || "").toLowerCase().trim());
  const firstDayIdx = headers.findIndex(h => h.includes("day 1") || h.includes("attendance day"));
  return { headers, rowCount: roundRows.length, startColIndex: firstDayIdx !== -1 ? firstDayIdx : 14 };
}

export async function addRoundColumnAction(roundName: string, kind: StructureKind) {
  try {
    const session = await getServerSession(authOptions);
    const authError = structureAuthError(session, roundName);
    if (authError) throw new Error(authError);
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    // All positions/names recomputed from LIVE headers — client counts are
    // never trusted, so a stale UI can never desync the sheet.
    const { headers, rowCount, startColIndex } = await readRoundHeaders(spreadsheetId, roundName);
    const days = dayCount(headers);
    const tasks = taskCount(headers);
    const headerName = kind === "day" ? nextDayName(headers) : nextTaskName(headers);
    const insertIdx = kind === "day"
      ? dayInsertIndex(headers, startColIndex, days)
      : taskInsertIndex(headers, startColIndex, days, tasks);

    await insertRoundColumn(tab.sheetId, roundName, insertIdx, headerName);

    // Self-healing numbering: a double-fired twin may have inserted the same
    // name concurrently (client guards cover double-clicks; this covers
    // retries, second tabs, and replays). Read back and rename ours to the
    // next free number so duplicate headers can never persist.
    invalidateTabCache(roundName);
    const verifyRows = await readCourseSheet(spreadsheetId, `'${roundName}'!A:ZZ`);
    const verifyHeaders = verifyRows.length > 0
      ? verifyRows[0].map((h) => String(h || "").toLowerCase().trim())
      : [];
    const wanted = headerName.toLowerCase().trim();
    let targetColIdx = insertIdx;
    if (verifyHeaders.filter((h) => h === wanted).length > 1) {
      const taken = new Set(verifyHeaders);
      let n = maxColumnNumber(numberedColumns(verifyHeaders, kind)) + 1;
      let freshName = `${kind === "day" ? "Day" : "Task"} ${n}`;
      while (taken.has(freshName.toLowerCase()) && n < 1000) {
        n += 1;
        freshName = `${kind === "day" ? "Day" : "Task"} ${n}`;
      }
      const ownIdx = (verifyHeaders[insertIdx] || "") === wanted
        ? insertIdx
        : verifyHeaders.lastIndexOf(wanted);
      if (ownIdx !== -1) {
        targetColIdx = ownIdx;
        const renameLetter = getColumnLetter(ownIdx);
        const sheets = await getAuthClient();
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'${roundName}'!${renameLetter}1`,
          valueInputOption: "USER_ENTERED",
          requestBody: { values: [[freshName]] },
        });
      }
      invalidateTabCache(roundName);
    }

    // New Day columns default every existing student to Not Present (same rule
    // as allocation-time Day 1). New Task cells stay empty, which already
    // means "missing" to the grading engine — no extra write needed.
    if (kind === "day" && rowCount > 1) {
      const sheets = await getAuthClient();
      const colLetter = getColumnLetter(targetColIdx);
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${roundName}'!${colLetter}2:${colLetter}${rowCount}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: Array.from({ length: rowCount - 1 }, () => [NOT_PRESENT]),
        },
      });
    }

    revalidatePath("/classroom");
    invalidateTabsCache();
    revalidateTag("tabs", { expire: 0 });
    invalidateTabCache(roundName);
    await syncSheetTabToDb(roundName).catch((e) =>
      console.error("Failed to mirror round to DB:", e),
    );
    try { await logActivity({ actor: session?.user?.email || "", action: "system-change", round: roundName, detail: `Added ${kind} column (${headerName})` }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Add column error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to add column" };
  }
}

export async function removeRoundColumnAction(roundName: string, kind: StructureKind) {
  try {
    const session = await getServerSession(authOptions);
    const authError = structureAuthError(session, roundName);
    if (authError) throw new Error(authError);
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    const { headers, startColIndex } = await readRoundHeaders(spreadsheetId, roundName);

    let target: number;
    if (kind === "day") {
      // Strict boundary: a classroom always keeps at least one Day.
      if (dayCount(headers) <= MIN_DAYS) {
        return { success: false, error: "Cannot remove the final day." };
      }
      const highest = highestNumberedIndex(headers, "day");
      target = highest !== -1 ? highest : startColIndex + dayCount(headers) - 1;
    } else {
      // Strict boundary: a classroom always keeps at least one Task.
      if (taskCount(headers) <= MIN_TASKS) {
        return { success: false, error: "Cannot remove the final task." };
      }
      const highest = highestNumberedIndex(headers, "task");
      target = highest !== -1 ? highest : startColIndex + dayCount(headers) + taskCount(headers) - 1;
    }

    // Compare-then-delete: a concurrent twin may have shifted or removed
    // columns since the first read — verify the target still holds the
    // expected header instead of eating the wrong column.
    const expectedName = headers[target] || "";
    invalidateTabCache(roundName);
    const fresh = await readRoundHeaders(spreadsheetId, roundName);
    if ((fresh.headers[target] || "") !== expectedName) {
      return { success: false, error: "Structure changed under you — please retry." };
    }
    await removeRoundColumn(tab.sheetId, target);

    revalidatePath("/classroom");
    invalidateTabsCache();
    revalidateTag("tabs", { expire: 0 });
    invalidateTabCache(roundName);
    await syncSheetTabToDb(roundName).catch((e) =>
      console.error("Failed to mirror round to DB:", e),
    );
    try { await logActivity({ actor: session?.user?.email || "", action: "system-change", round: roundName, detail: `Removed ${kind} column (${expectedName || "unknown"})` }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Remove column error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to remove column" };
  }
}

export async function deleteRoundAction(roundName: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      throw new Error("Unauthorized: Only admins can delete rounds");
    }
    if (isSystemTab(roundName)) {
      throw new Error("System tabs cannot be deleted");
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      throw new Error("Finalized rounds cannot be deleted");
    }

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            deleteSheet: {
              sheetId: tab.sheetId,
            }
          }
        ]
      }
    });

    revalidatePath("/classroom");
    invalidateTabsCache();
    revalidateTag("tabs", { expire: 0 });
    invalidateTabCache(roundName);
    // DB-primary: drop the deleted round from the DB too.
    await deleteDbRound(roundName).catch((e) =>
      console.error("Failed to delete round from DB:", e),
    );
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: roundName, detail: `Deleted round ${roundName}` }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Delete round error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to delete round" };
  }
}

/** Normalizes phone values for matching (strips text markers, spaces, dashes). */
const normPhone = (v: unknown) => String(v ?? "").trim().replace(/^'/, "").replace(/\D/g, "");

export async function kickStudentFromRoundAction(phone: string, activeRound: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      throw new Error("Unauthorized: Only admins can kick students");
    }
    if (isSystemTab(activeRound)) {
      throw new Error("System tabs cannot be modified");
    }
    if (isRoundFinalized(await getFinalizedRounds(), activeRound)) {
      throw new Error("Finalized rounds cannot be modified");
    }

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    invalidateTabCache(activeRound);
    invalidateTabCache("Form_Responses_1");
    // Step A: Remove from Classroom
    const tabs = await getAllTabsWithIds();
    const roundTab = tabs.find(t => t.title === activeRound);
    if (!roundTab) throw new Error("Round tab not found");

    const roundRows = await readCourseSheet(spreadsheetId, `'${activeRound}'!A:ZZ`);

    const target = normPhone(phone);
    if (!target) {
      return { success: false, error: "Student has no phone number on record" };
    }
    const roundRowIndex = roundRows.findIndex((row, idx) =>
      idx >= 1 &&
      row.some(c => {
        const n = normPhone(c);
        return n !== "" && n === target;
      }),
    );
    if (roundRowIndex === -1) {
      return { success: false, error: `Student not found in round "${activeRound}"` };
    }

    // deleteDimension uses 0-based grid indices: roundRows[0] is the header
    // (= grid index 0), so the target row is deleted at exactly roundRowIndex.
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: roundTab.sheetId,
                dimension: "ROWS",
                startIndex: roundRowIndex,
                endIndex: roundRowIndex + 1
              }
            }
          }
        ]
      }
    });

    // Step B: Reset Master Sheet
    const headers = await readRegistrationHeaders(spreadsheetId);
    const roundColIndex = headers.findIndex(h => String(h).toLowerCase().trim() === "round");

    if (roundColIndex !== -1) {
      // readMainRegistrationSheet excludes the header row, so row j maps to sheet row j + 2
      const mainRows = await readMainRegistrationSheet(spreadsheetId);
      const mainRowIndex = mainRows.findIndex(row => {
        const inRound = String(row[roundColIndex] || "").trim() === activeRound;
        if (!inRound) return false;
        return row.some(cell => {
          const n = normPhone(cell);
          return n !== "" && n === target;
        });
      });

      if (mainRowIndex !== -1) {
        const colLetter = getColumnLetter(roundColIndex);
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'Form_Responses_1'!${colLetter}${mainRowIndex + 2}`,
          valueInputOption: "USER_ENTERED",
          requestBody: { values: [[""]] }
        });
      }
    }

    // Step C: Revalidate
    invalidateTabCache(activeRound);
    invalidateTabCache("Form_Responses_1");
    await syncSheetTabToDb(activeRound).catch((e) =>
      console.error("Failed to mirror round to DB after kick:", e),
    );
    await syncSheetTabToDb("Form_Responses_1").catch((e) =>
      console.error("Failed to mirror registration to DB after kick:", e),
    );
    revalidatePath("/classroom");
    revalidatePath("/interviews");
    emitDashboardUpdate("kick");
    // No phone in the feed row: staff dashboards read the log too.
    await logActivity({
      actor: session.user.email || "",
      action: "kick",
      round: activeRound,
      detail: "1 student removed",
    });
    return { success: true };
  } catch (error: unknown) {
    console.error("Kick student error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to kick student" };
  }
}
/**
 * Disqualifies a student in place: forces all their Day columns to Not Present
 * and all their Task columns to "0", which instantly triggers the
 * Disqualified UI state. The row itself (and grades) stay intact.
 *
 * Role matrix: admins pass through; instructors are scope-checked against
 * their own AssignedRounds; coordinators are denied.
 */
export async function disqualifyStudentInRoundAction(phone: string, activeRound: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      throw new Error("Unauthorized: Only admins can disqualify students");
    }
    if (isSystemTab(activeRound)) {
      throw new Error("System tabs cannot be modified as rounds");
    }
    if (isRoundFinalized(await getFinalizedRounds(), activeRound)) {
      return { success: false, error: `Round "${activeRound}" is finalized and read-only` };
    }

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    invalidateTabCache(activeRound);
    const roundRows = await readCourseSheet(spreadsheetId, `'${activeRound}'!A:ZZ`);
    if (roundRows.length === 0) {
      return { success: false, error: `Round "${activeRound}" is empty` };
    }

    const target = normPhone(phone);
    if (!target) {
      return { success: false, error: "Student has no phone number on record" };
    }
    const roundRowIndex = roundRows.findIndex((row, idx) =>
      idx >= 1 &&
      row.some(c => {
        const n = normPhone(c);
        return n !== "" && n === target;
      }),
    );
    if (roundRowIndex === -1) {
      return { success: false, error: `Student not found in round "${activeRound}"` };
    }

    // Header-driven column resolution (case-insensitive): all Day* columns
    // become Not Present, all Task* columns become missing. Grade columns
    // (Bonus/Project/Quiz) are never touched.
    const headers = roundRows[0].map(h => String(h || "").toLowerCase().trim());
    const dayIndices = headers
      .map((h, i) => (h.startsWith("day ") || h.includes("attendance day")) ? i : -1)
      .filter(i => i !== -1);
    const taskIndices = headers
      .map((h, i) => (!h.includes("source") && (h.includes("task ") || (h.includes("task") && /\d/.test(h)))) ? i : -1)
      .filter(i => i !== -1);

    if (dayIndices.length === 0 && taskIndices.length === 0) {
      return { success: false, error: `Round "${activeRound}" has no Day or Task columns` };
    }

    // Binary rooms record missing tasks self-describingly ("Unclaimed");
    // numeric rooms keep "0". Both read as missing either way.
    const binaryTasks = (await getRoundSettings(activeRound)).taskMode === "binary";

    // roundRows[0] is the header = sheet row 1, so the target is sheet row roundRowIndex + 1.
    const sheetRowNumber = roundRowIndex + 1;
    const minIndex = Math.min(...dayIndices, ...taskIndices);
    const maxIndex = Math.max(...dayIndices, ...taskIndices);
    const span = maxIndex - minIndex + 1;
    const values = Array.from({ length: span }, (_, offset) => {
      const colIdx = minIndex + offset;
      if (dayIndices.includes(colIdx)) return NOT_PRESENT;
      // Binary rooms record the same state self-describingly; numeric rooms
      // keep "0" (both read as missing either way).
      if (taskIndices.includes(colIdx)) return binaryTasks ? "Unclaimed" : "0";
      // A non-Day/Task column inside the span (e.g. a custom column an
      // admin inserted between days and tasks): preserve its current value.
      return roundRows[roundRowIndex][colIdx] ?? "";
    });

    const startColLetter = getColumnLetter(minIndex);
    const endColLetter = getColumnLetter(maxIndex);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${activeRound}'!${startColLetter}${sheetRowNumber}:${endColLetter}${sheetRowNumber}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [values] },
    });

    invalidateTabCache(activeRound);
    await syncSheetTabToDb(activeRound).catch((e) =>
      console.error("Failed to mirror round to DB after disqualify:", e),
    );
    revalidatePath("/classroom");
    revalidatePath("/grades");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: activeRound, detail: "Disqualified 1 student" }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Disqualify student error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to disqualify student" };
  }
}

export type ProjectSyncReport = {
  success: boolean;
  error?: string;
  /** Project cells overwritten. */
  synced?: number;
  /** Classroom rows with no external grade (name + raw phone). */
  classroomUnmatched?: { name: string; phone: string }[];
  /** External numbers matching no classroom row (phone + grade). */
  externalUnmatched?: { phone: string; grade: string }[];
  /** External rows dropped by the phone/grade rules. */
  skipped?: number;
};

/**
 * Pulls Project grades from an external spreadsheet's `Evaluation Form`
 * tab (col B = phone, col M = Total) and writes them into this round's
 * Project column in a single batchUpdate. Matched cells are overwritten.
 *
 * Role matrix: admins pass through; instructors are scope-checked against
 * their own AssignedRounds; coordinators are denied.
 */
export async function syncProjectGradesAction(sheetUrl: string, activeRound: string): Promise<ProjectSyncReport> {
  try {
    const session = await getServerSession(authOptions);
    const role = session?.user.role;
    const isAdmin = role === "admin" || role === "system_admin";
    const isScopedInstructor = role === "instructor" && !!session?.user.assignedRounds?.includes(activeRound);
    if (!session || (!isAdmin && !isScopedInstructor)) {
      throw new Error("Unauthorized: Only admins and assigned instructors can sync project grades");
    }
    if (isSystemTab(activeRound)) {
      throw new Error("System tabs cannot be modified as rounds");
    }
    if (isRoundFinalized(await getFinalizedRounds(), activeRound)) {
      return { success: false, error: `Round "${activeRound}" is finalized and read-only` };
    }

    let externalId: string;
    try {
      externalId = extractSpreadsheetId(sheetUrl);
    } catch {
      return { success: false, error: "Invalid Google Sheet URL. Paste the full share link or the spreadsheet ID." };
    }

    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");
    if (
      externalId === spreadsheetId ||
      (process.env.SETTINGS_SPREADSHEET_ID && externalId === process.env.SETTINGS_SPREADSHEET_ID) ||
      (process.env.COURSE_ROSTER_SHEET_ID && externalId === process.env.COURSE_ROSTER_SHEET_ID)
    ) {
      return { success: false, error: "External spreadsheet cannot be a system spreadsheet." };
    }

    // Direct read (NOT readCourseSheet): that helper swallows errors into []
    // — destroying 403/missing-tab discrimination — and its tab cache is
    // keyed by range without a spreadsheet ID, which would collide across
    // spreadsheets. This is one user-triggered read; no quota concern.
    let externalRows: string[][];
    try {
      const resp = await sheets.spreadsheets.values.get({
        spreadsheetId: externalId,
        range: "'Evaluation Form'!A:M",
        valueRenderOption: "FORMATTED_VALUE",
      });
      externalRows = (resp.data.values as string[][]) || [];
    } catch (error: unknown) {
      const rawCode = (error as { code?: unknown })?.code;
      const code = typeof rawCode === "string" ? Number(rawCode) : rawCode;
      const status = (error as { response?: { status?: unknown } })?.response?.status;
      const message = error instanceof Error ? error.message : String(error);
      if (code === 403 || status === 403) {
        return { success: false, error: "Error: Ensure the external sheet is shared with the system's Google API email account." };
      }
      if (code === 404 || status === 404) {
        return { success: false, error: "External spreadsheet not found. Check the pasted URL or ID." };
      }
      if (code === 400 || status === 400 || /unable to parse range/i.test(message)) {
        return { success: false, error: "Tab 'Evaluation Form' not found in the external sheet." };
      }
      throw error;
    }

    const { map, skipped } = buildGradeMap(externalRows);

    const roundRows = await readCourseSheet(spreadsheetId, `'${activeRound}'!A:ZZ`);
    if (roundRows.length === 0) {
      return { success: false, error: `Round "${activeRound}" is empty` };
    }
    const headers = roundRows[0].map(h => String(h || "").toLowerCase().trim());
    const phoneColIdx = headers.findIndex((h) => h.includes("phone") || h.includes("mobile") || h.includes("الهاتف"));
    const projectColIdx = headers.findIndex(h => h.includes("project"));
    if (phoneColIdx === -1) {
      return { success: false, error: `Round "${activeRound}" has no Phone column` };
    }
    if (projectColIdx === -1) {
      return { success: false, error: `Round "${activeRound}" has no Project column` };
    }

    const projectColLetter = getColumnLetter(projectColIdx);
    const updates: { range: string; values: string[][] }[] = [];
    const classroomUnmatched: { name: string; phone: string }[] = [];
    const matchedExternal = new Set<string>();

    // roundRows[0] is the header = sheet row 1, so row i is sheet row i + 1.
    roundRows.forEach((row, index) => {
      if (index === 0) return;
      const rawPhone = String(row[phoneColIdx] ?? "").trim();
      const phone = normalizeSyncPhone(rawPhone);
      const name = String(row[3] || row[2] || "Unknown");
      const grade = phone ? map.get(phone) : undefined;
      if (grade === undefined) {
        classroomUnmatched.push({ name, phone: rawPhone });
        return;
      }
      matchedExternal.add(phone);
      updates.push({
        range: `'${activeRound}'!${projectColLetter}${index + 1}`,
        values: [[grade]],
      });
    });

    if (updates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: { valueInputOption: "USER_ENTERED", data: updates },
      });
      invalidateTabCache(activeRound);
      revalidatePath("/classroom");
      revalidatePath("/grades");
    }

    const externalUnmatched = [...map]
      .filter(([phone]) => !matchedExternal.has(phone))
      .map(([phone, grade]) => ({
        phone: isAdmin ? phone : phone.length > 4 ? `••••${phone.slice(-4)}` : "••••",
        grade,
      }));

    await syncSheetTabToDb(activeRound).catch((e) =>
      console.error("Failed to mirror round to DB after project sync:", e),
    );
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: activeRound, detail: `Synced project grades (${updates.length} updated, ${externalUnmatched.length} unmatched external)` }); } catch {}
    return {
      success: true,
      synced: updates.length,
      classroomUnmatched: isAdmin
        ? classroomUnmatched
        : classroomUnmatched.map((u) => ({ name: u.name, phone: "" })),
      externalUnmatched,
      skipped,
    };
  } catch (error: unknown) {
    console.error("Sync project grades error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to sync project grades" };
  }
}

/**
 * Saves a round's settings row (Round Settings menu).
 *
 * Role matrix: admins pass through; instructors are scope-checked against
 * their own AssignedRounds; coordinators are denied.
 */
export async function upsertRoundSettingsAction(roundName: string, input: unknown) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      throw new Error("Unauthorized: Only admins can change round settings");
    }
    if (isSystemTab(roundName)) {
      throw new Error("System tabs cannot be configured as rounds");
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const checked = validateRoundSettings(input);
    if (!checked.valid) {
      return { success: false, error: checked.error };
    }

    await upsertRoundSettings({
      round: roundName,
      updatedBy: session.user.email || "",
      settings: checked.settings,
    });

    revalidatePath("/classroom");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: roundName, detail: "Updated round settings" }); } catch {}
    return { success: true, settings: checked.settings };
  } catch (error: unknown) {
    console.error("Upsert round settings error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to save round settings" };
  }
}

/**
 * Reads a round's settings. Admins pass through; instructors and
 * coordinators are scope-checked against their own AssignedRounds (mirrors
 * getRoundDataAction) — thresholds are harmless, but access stays tight.
 */
export async function getRoundSettingsAction(roundName: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return { success: false as const, error: "Unauthorized" };
    }
    const role = session.user.role;
    const isAdmin = ['admin', 'system_admin'].includes(role);
    const allowed = isAdmin || (
      ['instructor', 'coordinator'].includes(role) &&
      !!session.user.assignedRounds?.includes(roundName)
    );
    if (!allowed) {
      return { success: false as const, error: "Unauthorized: No access to this round" };
    }
    if (isSystemTab(roundName)) {
      return { success: false as const, error: "System tabs cannot be accessed as rounds" };
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false as const, error: "Round is finalized — see Final Grades." };
    }
    const settings = await getRoundSettings(roundName);
    return { success: true as const, settings };
  } catch (error: unknown) {
    console.error("Get round settings error:", error);
    return { success: false as const, error: "Failed to load round settings" };
  }
}

const GENERATE_SANITY_CAP = 30;

/**
 * Bulk-generates Day/Task columns up to the requested totals (top-up only:
 * never deletes). Days append after the last Day; tasks insert at the first
 * permanent column. New Days pre-fill Not Present; new Tasks stay empty.
 * Fixed API cost (~4 calls) regardless of how many columns are added.
 *
 * Role matrix: same as upsertRoundSettingsAction (coordinators denied).
 */
export async function setTaskIntegrityFlagAction(
  roundName: string,
  rowNumber: number,
  taskName: string,
  flag: string,
  expected?: { phone?: string; name?: string },
): Promise<{ success: boolean; error?: string; jobId?: string }> {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing" };
  }

  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      return { success: false, error: "Unauthorized: Only admins can set task flags" };
    }
    if (isSystemTab(roundName)) {
      return { success: false, error: "System tabs cannot be modified" };
    }
    if (!Number.isInteger(rowNumber) || rowNumber < 2) {
      return { success: false, error: "Invalid student row number" };
    }

    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: "Round is finalized — see Final Grades." };
    }

    const validation = validateTaskIntegrityFlag(String(flag ?? "").trim().toLowerCase());
    if (!validation.valid) {
      return { success: false, error: "Invalid task integrity flag" };
    }

    const roundRows = await readCourseSheet(spreadsheetId, `'${roundName}'!A:ZZ`);
    if (roundRows.length === 0) {
      return { success: false, error: "Round is empty" };
    }

    const headers = roundRows[0].map((h) => String(h || "").trim());
    const normalizedHeaders = headers.map((h) => h.toLowerCase());
    if (expected && (expected.phone || expected.name)) {
      const targetRow = roundRows[rowNumber - 1] || [];
      const phoneIdx = normalizedHeaders.findIndex((h) => h.includes("phone") || h.includes("mobile"));
      const nameIdx = normalizedHeaders.findIndex((h) => h === "name" || h.includes("student name"));
      if (!rowIdentityMatches(targetRow as unknown[], expected, { phoneIndex: phoneIdx, nameIndex: nameIdx })) {
        return { success: false, error: "Row changed (different student). Refresh and try again." };
      }
    }
    const taskIdx = normalizedHeaders.indexOf(taskName.trim().toLowerCase());
    if (taskIdx === -1 || !/^task\s+\d+$/i.test(headers[taskIdx])) {
      return { success: false, error: "Task column not found" };
    }

    const sourceHeader = taskSourceHeader(headers[taskIdx]);
    let sourceIdx = normalizedHeaders.findIndex((h) => h === sourceHeader.toLowerCase());
    if (sourceIdx === -1) {
      const sheets = await getAuthClient();
      const tabs = await getAllTabsWithIds();
      const tab = tabs.find((t) => t.title === roundName);
      if (!tab) return { success: false, error: "Round tab not found" };

      sourceIdx = headers.length; // append at end
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${roundName}'!${getColumnLetter(sourceIdx)}1`,
        valueInputOption: "RAW",
        requestBody: { values: [[sourceHeader]] },
      });
      invalidateTabCache(roundName);
    }

    const range = `'${roundName}'!${getColumnLetter(sourceIdx)}${rowNumber}`;
    const { jobId } = enqueueBatchJob({
      label: `task-integrity:${roundName}:${headers[taskIdx]}:row${rowNumber}`,
      spreadsheetId,
      entries: [{ range, values: [[validation.value]] }],
      createdBy: session.user.email || "",
      invalidateTabs: [roundName],
    });

    invalidateTabCache(roundName);
    revalidatePath("/classroom");
    emitDashboardUpdate("row-sync");
    emitter.emit('sync-update', buildSyncUpdateEvent(roundName, rowNumber, { taskFlags: { [headers[taskIdx].toLowerCase().trim()]: validation.value } } as unknown as Record<string, unknown>));
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: roundName, detail: `Set task integrity flag: ${headers[taskIdx]} row ${rowNumber}=${validation.value || "clear"}` }); } catch {}

    return { success: true, jobId };
  } catch (error) {
    console.error("Set task integrity flag error:", error);
    return { success: false, error: "Failed to set task integrity flag" };
  }
}
export async function generateStructureAction(roundName: string, targetDays: number, targetTasks: number) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      throw new Error("Unauthorized: Only admins can generate structure");
    }
    if (isSystemTab(roundName)) {
      throw new Error("System tabs cannot be modified as rounds");
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const wantDays = Math.floor(Number(targetDays));
    const wantTasks = Math.floor(Number(targetTasks));
    if (!Number.isFinite(wantDays) || !Number.isFinite(wantTasks) || wantDays < 1 || wantTasks < 1) {
      return { success: false, error: "Day and task counts must be at least 1" };
    }
    if (wantDays > GENERATE_SANITY_CAP || wantTasks > GENERATE_SANITY_CAP) {
      return { success: false, error: `Counts are capped at ${GENERATE_SANITY_CAP} per generation` };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID missing");

    const tabs = await getAllTabsWithIds();
    const tab = tabs.find(t => t.title === roundName);
    if (!tab) throw new Error("Round tab not found");

    const { headers, rowCount, startColIndex } = await readRoundHeaders(spreadsheetId, roundName);
    const days = dayCount(headers);
    const tasks = taskCount(headers);
    const addDays = Math.max(0, Math.min(wantDays, GENERATE_SANITY_CAP) - days);
    const addTasks = Math.max(0, Math.min(wantTasks, GENERATE_SANITY_CAP) - tasks);
    if (addDays === 0 && addTasks === 0) {
      return { success: true, addedDays: 0, addedTasks: 0 };
    }

    const dayPos = dayInsertIndex(headers, startColIndex, days);
    const taskPos = taskInsertIndex(headers, startColIndex, days, tasks) + addDays;
    const dayBase = maxColumnNumber(numberedColumns(headers, "day"));
    const taskBase = maxColumnNumber(numberedColumns(headers, "task"));
    const dayNames = Array.from({ length: addDays }, (_, i) => `Day ${dayBase + i + 1}`);
    const taskNames = Array.from({ length: addTasks }, (_, i) => `Task ${taskBase + i + 1}`);

    const sheets = await getAuthClient();
    // Day block and task block go in as two ordered dimension inserts.
    const dimensionRequests = [];
    if (addDays > 0) {
      dimensionRequests.push({
        insertDimension: {
          range: { sheetId: tab.sheetId, dimension: "COLUMNS", startIndex: dayPos, endIndex: dayPos + addDays },
          inheritFromBefore: true,
        },
      });
    }
    if (addTasks > 0) {
      dimensionRequests.push({
        insertDimension: {
          range: { sheetId: tab.sheetId, dimension: "COLUMNS", startIndex: taskPos, endIndex: taskPos + addTasks },
          inheritFromBefore: true,
        },
      });
    }
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: dimensionRequests } });

    // Headers for both new blocks (single row write each).
    if (addDays > 0) {
      const startLetter = getColumnLetter(dayPos);
      const endLetter = getColumnLetter(dayPos + addDays - 1);
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${roundName}'!${startLetter}1:${endLetter}1`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [dayNames] },
      });
      // New Days default to Absent for every existing student.
      if (rowCount > 1) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'${roundName}'!${startLetter}2:${endLetter}${rowCount}`,
          valueInputOption: "USER_ENTERED",
          requestBody: {
            values: Array.from({ length: rowCount - 1 }, () => Array.from({ length: addDays }, () => NOT_PRESENT)),
          },
        });
      }
    }
    if (addTasks > 0) {
      const tStartLetter = getColumnLetter(taskPos);
      const tEndLetter = getColumnLetter(taskPos + addTasks - 1);
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${roundName}'!${tStartLetter}1:${tEndLetter}1`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [taskNames] },
      });
    }

    revalidatePath("/classroom");
    invalidateTabsCache();
    revalidateTag("tabs", { expire: 0 });
    invalidateTabCache(roundName);
    await syncSheetTabToDb(roundName).catch((e) =>
      console.error("Failed to mirror round to DB after generate structure:", e),
    );
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: roundName, detail: `Generated structure (+${addDays} days, +${addTasks} tasks)` }); } catch {}
    return { success: true, addedDays: addDays, addedTasks: addTasks };
  } catch (error: unknown) {
    console.error("Generate structure error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to generate structure" };
  }
}

export async function toggleStaffForRound(email: string, roundName: string, assign: boolean) {  try {
    const session = await getServerSession(authOptions);
    if (!session || !['admin', 'system_admin'].includes(session.user.role)) {
      throw new Error("Unauthorized: Only admins can assign staff");
    }
    if (isSystemTab(roundName)) {
      throw new Error("System tabs cannot be assigned as rounds");
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const { findLiveSystemUserRow, getSystemUsers, upsertSystemUserInDb } = await import("@/lib/users");
    const dbUsers = await getSystemUsers();
    const targetUser = dbUsers.find((u) => u.email === email.toLowerCase().trim());
    if (!targetUser) throw new Error("Staff member not found");

    let currentRounds = [...(targetUser.assignedRounds || [])];
    
    if (assign) {
      if (!currentRounds.includes(roundName)) {
        currentRounds.push(roundName);
      }
    } else {
      currentRounds = currentRounds.filter(r => r !== roundName);
    }

    // DB first (primary), Sheets backup best-effort.
    await upsertSystemUserInDb({ ...targetUser, assignedRounds: currentRounds });
    invalidateUsersCache();

    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const liveRow = await findLiveSystemUserRow(email).catch(() => null);
      const sheetRow = liveRow?.sheetRow ?? (targetUser.rowIndex >= 1 ? targetUser.rowIndex + 1 : -1);
      if (sheetRow >= 2) {
        const newRoundsStr = asSheetText(currentRounds.join(", "));
        const sheets = await getAuthClient();
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId,
          requestBody: {
            valueInputOption: "RAW",
            data: [
              {
                range: `'SystemUsers'!D${sheetRow}`,
                values: [[newRoundsStr]],
              }
            ]
          },
        });
      }
    } catch (error: unknown) {
      console.error("Failed to back up staff assignment to Sheets (saved in DB):", error);
    }

    revalidatePath("/classroom");
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: roundName, detail: `${assign ? "Assigned" : "Unassigned"} staff ${email.toLowerCase().trim()}` }); } catch {}
    return { success: true };
  } catch (error: unknown) {
    console.error("Assign staff error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to assign staff" };
  }
}

/**
 * Fetches a full round's classroom dataset (students + structure + course).
 * Used by the client-side ClassroomManager to prefetch/refresh rounds
 * without a full page navigation. Reads go through the module row cache, so
 * repeated switches are instant; writers invalidate that cache per round.
 */
export async function getRoundDataAction(roundName: string) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return { success: false, error: "Unauthorized" };
    }
    const isAdmin = ['admin', 'system_admin'].includes(session.user.role);
    const allowed = isAdmin || (
      ['instructor', 'coordinator'].includes(session.user.role) &&
      !!session.user.assignedRounds?.includes(roundName)
    );
    if (!allowed) {
      return { success: false, error: "Unauthorized: No access to this round" };
    }
    if (isSystemTab(roundName)) {
      return { success: false, error: "System tabs cannot be accessed as rounds" };
    }
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: "Round is finalized — see Final Grades." };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) {
      return { success: false, error: "MAIN_SPREADSHEET_ID missing" };
    }

    const rawData = await buildClassroomRoundData(spreadsheetId, roundName);
    const data = isAdmin
      ? rawData
      : {
          ...rawData,
          students: rawData.students.map((s) => ({
            ...s,
            profileToken:
              signStudentProfileToken({
                nationalId: s.nationalId,
                phone: s.phone,
                viewerEmail: session.user.email,
              }) || undefined,
            phone: "",
            email: "",
            nationalId: "",
          })),
        };
    return { success: true, data };
  } catch (error: unknown) {
    console.error("getRoundData error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to load round data" };
  }
}




