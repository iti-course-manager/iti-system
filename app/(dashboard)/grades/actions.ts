"use server";

import { getAuthClient, getAllTabsWithIds, isSystemTab, readRegistrationHeaders, readMainRegistrationSheet, getColumnLetter, invalidateTabCache, readCourseSheet, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { buildGradeRoundData } from "@/lib/roundData";
import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { computeWeightedTotal, validateWeights, type GradeWeights } from "@/lib/grading";
import { invalidateFinalizedRoundsCache, removeFinalizedRound, upsertFinalizedRound } from "@/lib/finalizedRounds";
import { getRequiredSession } from "@/lib/session";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { revalidatePath, revalidateTag } from "next/cache";

import type { StudentGrade } from "@/lib/roundData";

async function resolveFinalStatusColumn(sheetId: string, sheets: Awaited<ReturnType<typeof getAuthClient>>): Promise<number> {
  const headers = await readRegistrationHeaders(sheetId);
  let colIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "final status");

  if (colIndex !== -1) return colIndex;

  // The Final Status column doesn't exist yet; append it to the sheet.
  colIndex = headers.length;
  const colLetter = getColumnLetter(colIndex);
  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId,
    range: `'Form_Responses_1'!${colLetter}1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["Final Status"]] },
  });
  return colIndex;
}

async function resolveTotalColumn(
  spreadsheetId: string,
  sheets: Awaited<ReturnType<typeof getAuthClient>>,
  roundName: string,
  headers: string[],
): Promise<number> {
  let colIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "total");
  if (colIndex !== -1) return colIndex;

  // The Total column doesn't exist yet; append it to the round tab.
  colIndex = headers.length;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${roundName}'!${getColumnLetter(colIndex)}1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["Total"]] },
  });
  return colIndex;
}

export async function finalizeCourseSync(
  students: StudentGrade[],
  activeRound: string,
  weightsInput?: unknown,
) {
  const session = await getRequiredSession();
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    return { success: false, error: "Unauthorized: Only admins can finalize courses." };
  }

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing." };
  }
  if (!activeRound) {
    return { success: false, error: "No active round specified." };
  }
  if (isSystemTab(activeRound)) {
    return { success: false, error: "System tabs cannot be finalized." };
  }

  // Missing weights (legacy callers) fall back to defaults; invalid ones fail.
  const weightCheck = validateWeights(weightsInput ?? {});
  const weights: GradeWeights = weightCheck.valid && weightCheck.weights
    ? weightCheck.weights
    : {
        attendanceWeight: DEFAULT_SETTINGS.attendancePoints,
        tasksMultiplier: 1,
        projectMultiplier: 1,
        quizMultiplier: 1,
        bonusMultiplier: DEFAULT_SETTINGS.bonusMultiplier,
      };
  if (weightsInput !== undefined && !weightCheck.valid) {
    return { success: false, error: weightCheck.error || "Invalid grading weights." };
  }

  try {
    const sheets = await getAuthClient();

    // All value writes accumulate here, then go out in per-spreadsheet
    // batchUpdates below — staff revoke targets the settings file, statuses
    // and totals target the main file (one batchUpdate cannot span files).
    const staffEntries: { range: string; values: string[][] }[] = [];
    const mainEntries: { range: string; values: string[][] }[] = [];

    // ── Part 1: Revoke staff access for this round ──
    const users = await getSystemUsers();
    let revokedCount = 0;

    for (const user of users) {
      if (user.role === "instructor" || user.role === "coordinator") {
        const currentRounds = user.assignedRounds || [];
        if (currentRounds.includes(activeRound)) {
          revokedCount += 1;
          staffEntries.push({
            range: `'SystemUsers'!D${user.rowIndex + 1}`,
            values: [[currentRounds.filter(r => r !== activeRound).join(',')]],
          });
        }
      }
    }

    // ── Part 2: Write status to the Final Status column in Form_Responses_1 ──
    const tabTitle = "Form_Responses_1";

    const headers = await readRegistrationHeaders(spreadsheetId);
    const finalStatusColIdx = await resolveFinalStatusColumn(spreadsheetId, sheets);
    const finalStatusColLetter = getColumnLetter(finalStatusColIdx);

    const phoneColIdx = headers.findIndex(
      (h) => String(h).toLowerCase().includes("phone") || String(h).toLowerCase().includes("mobile")
    );
    if (phoneColIdx === -1) {
      return { success: false, error: "Could not find Phone column in registration sheet." };
    }

    // readMainRegistrationSheet excludes the header row, so row j maps to sheet row j + 2.
    const allRows = await readMainRegistrationSheet(spreadsheetId);

    // Build a map of phone → { status, total } from the finalized students,
    // using the round-specific weights for the math.
    const graded = new Map<string, { status: string; total: number }>();
    const PASSING_THRESHOLD = 5; // Standard passing score
    for (const student of students) {
      const phone = student.phone.trim();
      if (!phone) continue;
      const total = computeWeightedTotal(student, weights);
      const status = (student.isDisqualified || total < PASSING_THRESHOLD || total === 0)
        ? "Disqualified"
        : "Succeeded";
      graded.set(phone, { status, total });
    }

    // Match and queue Final Status writes
    let statusCount = 0;
    for (let j = 0; j < allRows.length; j++) {
      const row = allRows[j];
      const phone = (row[phoneColIdx] || "").trim();
      const entry = phone ? graded.get(phone) : undefined;
      if (entry) {
        statusCount += 1;
        mainEntries.push({
          range: `'${tabTitle}'!${finalStatusColLetter}${j + 2}`,
          values: [[entry.status]],
        });
      }
    }

    // ── Part 3: Write Total column in the round tab ──
    const tabs = await getAllTabsWithIds();
    const roundTab = tabs.find((t) => t.title === activeRound);
    if (!roundTab) {
      return { success: false, error: `Round tab "${activeRound}" not found.` };
    }
    const roundRows = await readCourseSheet(spreadsheetId, `'${activeRound}'!A:Z`);
    if (roundRows.length <= 1) {
      return { success: false, error: `Round "${activeRound}" is empty.` };
    }
    const roundHeaders = roundRows[0].map((h) => String(h || ""));
    const roundPhoneIdx = roundHeaders.findIndex((h) => h.toLowerCase().trim().includes("phone"));
    if (roundPhoneIdx === -1) {
      return { success: false, error: `Round "${activeRound}" has no Phone column.` };
    }
    const totalColIdx = await resolveTotalColumn(spreadsheetId, sheets, activeRound, roundHeaders);
    const totalColLetter = getColumnLetter(totalColIdx);

    let totalCount = 0;
    // roundRows[0] is the header = sheet row 1, so data row i is sheet row i + 1.
    for (let i = 1; i < roundRows.length; i++) {
      const phone = String(roundRows[i][roundPhoneIdx] ?? "").trim();
      const entry = phone ? graded.get(phone) : undefined;
      if (entry) {
        totalCount += 1;
        mainEntries.push({
          range: `'${activeRound}'!${totalColLetter}${i + 1}`,
          values: [[String(entry.total)]],
        });
      }
    }

    // ── Merged writes, one batch per spreadsheet ──
    if (staffEntries.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: getSettingsSpreadsheetId(),
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: staffEntries,
        },
      });
    }
    if (mainEntries.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: mainEntries,
        },
      });
    }

    // ── Sort the round tab descending by Total (must follow the write) ──
    const headerCount = Math.max(roundHeaders.length, totalColIdx + 1);
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            sortRange: {
              range: {
                sheetId: roundTab.sheetId,
                startRowIndex: 1,
                endRowIndex: roundRows.length,
                startColumnIndex: 0,
                endColumnIndex: headerCount,
              },
              sortSpecs: [{ dimensionIndex: totalColIdx, sortOrder: "DESCENDING" }],
            },
          },
        ],
      },
    });

    // ── Track finalized state (re-finalize refreshes the row) ──
    await upsertFinalizedRound({
      round: activeRound,
      finalizedBy: session.user.email || "",
      weights,
    });

    revalidatePath("/grades");
    revalidatePath("/classroom");
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });
    invalidateTabCache("Form_Responses_1");
    invalidateTabCache(activeRound);
    invalidateFinalizedRoundsCache();
    emitDashboardUpdate("finalize");
    await logActivity({
      actor: session.user.email || "",
      action: "finalize",
      round: activeRound,
      detail: `${statusCount} statuses + ${totalCount} totals written`,
    });

    return {
      success: true,
      message: `Finalized "${activeRound}": ${revokedCount} staff access(es) revoked, ${statusCount} status(es) + ${totalCount} total(s) written and sorted.`,
    };
  } catch (error: unknown) {
    console.error("Finalize course error:", error);
    const msg = error instanceof Error ? error.message : "Failed to finalize course.";
    return { success: false, error: msg };
  }
}

export async function unfinalizeCourseSync(activeRound: string) {
  const session = await getRequiredSession();
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    return { success: false, error: "Unauthorized: Only admins can unfinalize courses." };
  }

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "MAIN_SPREADSHEET_ID missing." };
  }
  if (!activeRound) {
    return { success: false, error: "No active round specified." };
  }

  try {
    const sheets = await getAuthClient();
    const tabTitle = "Form_Responses_1";

    // 1. Locate the Final Status and Round columns dynamically (creating the Final Status column if needed)
    const headers = await readRegistrationHeaders(spreadsheetId);
    const finalStatusColIdx = await resolveFinalStatusColumn(spreadsheetId, sheets);
    const finalStatusColLetter = getColumnLetter(finalStatusColIdx);

    const roundColIdx = headers.findIndex((h) => String(h).toLowerCase().trim() === "round");
    if (roundColIdx === -1) {
      return { success: false, error: "Could not find Round column in registration sheet." };
    }

    // 2. Fetch all rows (readMainRegistrationSheet excludes the header row, so row j maps to sheet row j + 2)
    const allRows = await readMainRegistrationSheet(spreadsheetId);

    // 3. Find all students belonging to the activeRound and clear the Final Status column
    const statusUpdates: { range: string; values: string[][] }[] = [];
    for (let j = 0; j < allRows.length; j++) {
      const row = allRows[j];
      const studentRound = (row[roundColIdx] || "").trim();
      
      if (studentRound === activeRound) {
        statusUpdates.push({
          range: `'${tabTitle}'!${finalStatusColLetter}${j + 2}`,
          values: [[""]], // Clear the cell
        });
      }
    }

    if (statusUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: statusUpdates,
        },
      });
    }

    // Remove the finalized tracking row so the round returns to Classroom.
    // Staff access stays revoked (one-way, as before).
    await removeFinalizedRound(activeRound);

    revalidatePath("/grades");
    revalidatePath("/classroom");
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });
    invalidateTabCache("Form_Responses_1");
    invalidateFinalizedRoundsCache();
    emitDashboardUpdate("unfinalize");
    await logActivity({
      actor: session.user.email || "",
      action: "unfinalize",
      round: activeRound,
      detail: `${statusUpdates.length} statuses cleared`,
    });

    return {
      success: true,
      message: `Unfinalized "${activeRound}": Cleared final statuses for ${statusUpdates.length} students.`,
    };
  } catch (error: unknown) {
    console.error("Unfinalize course error:", error);
    const msg = error instanceof Error ? error.message : "Failed to unfinalize course.";
    return { success: false, error: msg };
  }
}

/**
 * Fetches a round's computed grade table. Used by the client-side
 * GradesManager to prefetch/refresh rounds without a full navigation.
 */
export async function getRoundGradesAction(roundName: string) {
  try {
    const session = await getRequiredSession();
    const isAdmin = ['admin', 'system_admin'].includes(session.user.role);
    const allowed = isAdmin || (
      ['instructor', 'coordinator'].includes(session.user.role) &&
      !!session.user.assignedRounds?.includes(roundName)
    );
    if (!allowed) {
      return { success: false, error: "Unauthorized: No access to this round" };
    }

    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) {
      return { success: false, error: "MAIN_SPREADSHEET_ID missing" };
    }

    const settings = DEFAULT_SETTINGS;
    const data = await buildGradeRoundData(spreadsheetId, roundName, settings);
    return { success: true, data };
  } catch (error: unknown) {
    console.error("getRoundGrades error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to load grades" };
  }
}
