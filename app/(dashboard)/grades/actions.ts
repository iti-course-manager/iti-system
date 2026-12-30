"use server";

import { getAuthClient, getAllTabsWithIds, isSystemTab, readRegistrationHeaders, readMainRegistrationSheet, getColumnLetter, invalidateTabCache, invalidateRegistrationHeadersCache, readCourseSheet, getSettingsSpreadsheetId, syncSheetTabToDb } from "@/lib/googleSheets";
import { signStudentProfileToken } from "@/lib/studentProfileToken";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { buildGradeRoundData } from "@/lib/roundData";
import { getStudentStatus } from "@/lib/classroomStatus";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { findLiveSystemUserRow, getSystemUsers, invalidateUsersCache, upsertSystemUserInDb } from "@/lib/users";
import { computeWeightedTotal, validateWeights, type GradeWeights } from "@/lib/grading";
import { asSheetText } from "@/lib/validators";
import { getFinalizedRounds, invalidateFinalizedRoundsCache, removeFinalizedRound, upsertFinalizedRound } from "@/lib/finalizedRounds";
import { getRequiredSession } from "@/lib/session";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { revalidatePath, revalidateTag } from "next/cache";

import type { StudentGrade } from "@/lib/roundData";

const normPhone = (v: unknown) => {
  const d = String(v ?? "").trim().replace(/^'/, "").replace(/\D/g, "");
  return d.startsWith("20") && d.length === 12 ? `0${d.slice(2)}` : d;
};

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
  invalidateRegistrationHeadersCache(sheetId, "Form_Responses_1");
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
  if (!activeRound || isSystemTab(activeRound)) {
    return { success: false, error: "Invalid round specified." };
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
          const nextRounds = currentRounds.filter((r) => r !== activeRound);
          await upsertSystemUserInDb({ ...user, assignedRounds: nextRounds });
          revokedCount += 1;
          const liveRow = await findLiveSystemUserRow(user.email).catch(() => null);
          const sheetRow = liveRow?.sheetRow ?? (user.rowIndex >= 1 ? user.rowIndex + 1 : -1);
          if (sheetRow >= 2) {
            staffEntries.push({
              range: `'SystemUsers'!D${sheetRow}`,
              values: [[nextRounds.join(",")]],
            });
          }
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
    invalidateTabCache("Form_Responses_1");
    invalidateTabCache(activeRound);
    const allRows = await readMainRegistrationSheet(spreadsheetId);

    // Server-side source of truth: recompute student grades directly from the round
    // sheet + RoundSettings rather than trusting the client-supplied `students` array.
    void students;
    const roundSettings = await getRoundSettings(activeRound);
    if (
      roundSettings.quizMin <= 0 &&
      roundSettings.projectMin <= 0 &&
      (roundSettings.minTotal ?? 0) <= 0
    ) {
      return {
        success: false,
        error: "Configure at least one passing threshold (Quiz, Project, or Minimum Total) before finalizing.",
      };
    }
    const serverSettings = {
      ...DEFAULT_SETTINGS,
      disqualifyAfterAbsences: roundSettings.maxAbsences,
      disqualifyAfterMissedTasks: roundSettings.maxMissedTasks,
    };
    const { students: serverStudents } = await buildGradeRoundData(
      spreadsheetId,
      activeRound,
      serverSettings,
      roundSettings,
    );

    const roundColIdx = headers.findIndex((h) => String(h).toLowerCase().trim() === "round");

    // Build a map of normalized phone → { status, total } from server-computed students.
    const graded = new Map<string, { status: string; total: number }>();
    for (const student of serverStudents) {
      const phone = normPhone(student.phone);
      if (!phone) continue;
      const total = computeWeightedTotal(student, weights);
      // Re-evaluate full 5-gate status under the chosen finalize weights.
      // No auto-pass: student must reach explicit "Pass" (blank quiz or unmet
      // minTotal/thresholds never auto-pass).
      const finalEval = getStudentStatus(
        {
          absences: student.absentCount ?? 0,
          missingTasks: student.missedTasksCount ?? 0,
          quiz: student.examScore ?? null,
          project: student.projectScore ?? null,
          total,
        },
        {
          maxAbsences: roundSettings.maxAbsences,
          maxMissedTasks: roundSettings.maxMissedTasks,
          quizMin: roundSettings.quizMin,
          projectMin: roundSettings.projectMin,
          minTotal: roundSettings.minTotal,
        },
      );
      const status = finalEval === "Pass" && total > 0 ? "Pass" : "Disqualified";
      graded.set(phone, { status, total });
    }

    // Match and queue Final Status writes — scoped strictly to rows in activeRound.
    let statusCount = 0;
    for (let j = 0; j < allRows.length; j++) {
      const row = allRows[j];
      if (roundColIdx !== -1 && String(row[roundColIdx] || "").trim() !== activeRound) {
        continue;
      }
      const phone = normPhone(row[phoneColIdx]);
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
    const roundRows = await readCourseSheet(spreadsheetId, `'${activeRound}'!A:ZZ`);
    if (roundRows.length <= 1) {
      return { success: false, error: `Round "${activeRound}" is empty.` };
    }
    const roundHeaders = roundRows[0].map((h) => String(h || ""));
    const roundPhoneIdx = roundHeaders.findIndex((h) => {
      const l = h.toLowerCase().trim();
      return l.includes("phone") || l.includes("mobile") || l.includes("الهاتف");
    });
    if (roundPhoneIdx === -1) {
      return { success: false, error: `Round "${activeRound}" has no Phone column.` };
    }
    const totalColIdx = await resolveTotalColumn(spreadsheetId, sheets, activeRound, roundHeaders);
    const totalColLetter = getColumnLetter(totalColIdx);

    let totalCount = 0;
    const totalByRow = new Map<number, number>();
    for (const student of serverStudents) {
      if (Number.isInteger(student.rowNumber) && student.rowNumber >= 2) {
        totalByRow.set(student.rowNumber, computeWeightedTotal(student, weights));
      }
    }
    // roundRows[0] is the header = sheet row 1, so data row i is sheet row i + 1.
    for (let i = 1; i < roundRows.length; i++) {
      const sheetRow = i + 1;
      const phone = normPhone(roundRows[i][roundPhoneIdx]);
      const rowTotal = totalByRow.get(sheetRow) ?? (phone ? graded.get(phone)?.total : undefined);
      if (rowTotal !== undefined) {
        totalCount += 1;
        mainEntries.push({
          range: `'${activeRound}'!${totalColLetter}${sheetRow}`,
          values: [[String(rowTotal)]],
        });
      }
    }

    // ── Merged writes: write main sheet + sort + finalize tracking FIRST,
    //    then revoke staff access LAST so a partial failure never locks staff out
    //    of an unfinalized round. ──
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
    const maxRowWidth = roundRows.reduce((max, r) => Math.max(max, r.length), 0);
    const headerCount = Math.max(roundHeaders.length, totalColIdx + 1, maxRowWidth);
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

    // ── Revoke staff access in Sheets (best-effort backup; DB already updated) ──
    if (staffEntries.length > 0) {
      try {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId: getSettingsSpreadsheetId(),
          requestBody: {
            valueInputOption: "RAW",
            data: staffEntries.map((entry) => ({
              ...entry,
              values: entry.values.map((row) => row.map((cell) => asSheetText(String(cell ?? "")))),
            })),
          },
        });
      } catch (e) {
        console.error("Failed to back up staff revocations to Sheets (saved in DB):", e);
      }
    }

    revalidatePath("/grades");
    revalidatePath("/classroom");
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });
    invalidateTabCache("Form_Responses_1");
    invalidateTabCache(activeRound);
    // DB-primary mirror refresh (best-effort): round rows and registration statuses/totals.
    await syncSheetTabToDb(activeRound).catch((e) =>
      console.error("Failed to mirror finalized round to DB:", e),
    );
    await syncSheetTabToDb("Form_Responses_1").catch((e) =>
      console.error("Failed to mirror registration to DB after finalize:", e),
    );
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
  if (!activeRound || isSystemTab(activeRound)) {
    return { success: false, error: "Invalid round specified." };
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

    // 2. Invalidate cache & fetch all rows (readMainRegistrationSheet excludes header row, so row j maps to sheet row j + 2)
    invalidateTabCache("Form_Responses_1");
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
    await syncSheetTabToDb("Form_Responses_1").catch((e) =>
      console.error("Failed to mirror registration to DB after unfinalize:", e),
    );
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

    if (!roundName || isSystemTab(roundName)) {
      return { success: false, error: "Invalid round specified" };
    }
    const roundSettings = await getRoundSettings(roundName);
    const settings = {
      ...DEFAULT_SETTINGS,
      disqualifyAfterAbsences: roundSettings.maxAbsences,
      disqualifyAfterMissedTasks: roundSettings.maxMissedTasks,
    };
    const finalizedList = await getFinalizedRounds();
    const finalizedEntry = finalizedList.find((f) => f.round === roundName);
    const rawData = await buildGradeRoundData(
      spreadsheetId,
      roundName,
      settings,
      roundSettings,
      finalizedEntry?.weights ?? null,
    );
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
            nationalId: "",
          })),
        };
    return { success: true, data };
  } catch (error: unknown) {
    console.error("getRoundGrades error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to load grades" };
  }
}
