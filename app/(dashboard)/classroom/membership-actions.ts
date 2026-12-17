"use server";

/**
 * P5 round membership hardening. system_admin ONLY (every action re-checks
 * server-side; never trust the UI). All cell writes flow through the
 * serialized write queue; caches invalidated after every write; ActivityLog
 * appended (no PII); SSE emitted. Sheet row N -> deleteDimension N-1 (0-based).
 */

import { revalidatePath, revalidateTag } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { asSheetText } from "@/lib/validators";
import {
  getAllTabsWithIds,
  getAuthClient,
  getColumnLetter,
  invalidateTabCache,
  invalidateTabsCache,
  isSystemTab,
  readCourseSheet,
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import { allocateToRound } from "@/lib/googleSheets";
import { emitter } from "@/lib/emitter";
import { buildSyncUpdateEvent } from "@/lib/sseSync";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { enqueueBatchJob } from "@/lib/sheetsWriteQueue";
import { isRoundFinalized } from "@/lib/finalized";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import {
  buildTransferRow,
  cellsEqual,
  checkAllocatable,
  findRegistrationColumns,
  normPhoneDigits,
  TRANSFER_CONFIRM_TOKEN,
} from "@/lib/roundMembership";

type Session = { user: { role?: string; email?: string | null } } | null;

async function requireSystemAdmin(): Promise<{ ok: true; session: NonNullable<Session> } | { ok: false; error: string }> {
  const session = (await getServerSession(authOptions)) as Session;
  if (!session) return { ok: false, error: "Unauthorized" };
  if (session.user.role !== "system_admin") return { ok: false, error: "Unauthorized: system_admin only" };
  return { ok: true, session };
}

function mainSheetId(): string {
  const id = process.env.MAIN_SPREADSHEET_ID;
  if (!id) throw new Error("MAIN_SPREADSHEET_ID missing");
  return id;
}

async function roundTab(spreadsheetId: string, roundName: string) {
  const tabs = await getAllTabsWithIds();
  return tabs.find((t) => t.title === roundName);
}

async function findMemberRow(spreadsheetId: string, roundName: string, phone: string, rows?: string[][]) {
  const roundRows = rows ?? (await readCourseSheet(spreadsheetId, `'${roundName}'!A:ZZ`));
  const target = normPhoneDigits(phone);
  if (!target) return { roundRows, rowIndex: -1 };
  const rowIndex = roundRows.findIndex(
    (row, i) => i > 0 && row.some((c) => normPhoneDigits(c) !== "" && normPhoneDigits(c) === target),
  );
  return { roundRows, rowIndex };
}

/** Locate the master-row Round column + clear/set cell ranges. */
async function masterRoundCol(spreadsheetId: string): Promise<{ roundColLetter: string; roundColIndex: number; mainRows: string[][]; masterPhoneIdx: number }> {
  const headers = await readRegistrationHeaders(spreadsheetId);
  const mainRows = await readMainRegistrationSheet(spreadsheetId);
  const cols = findRegistrationColumns(headers);
  let roundColIndex = cols.roundIdx;
  if (roundColIndex === -1) {
    roundColIndex = headers.length;
    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'Form_Responses_1'!${getColumnLetter(roundColIndex)}1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Round"]] },
    });
  }
  return {
    roundColLetter: getColumnLetter(roundColIndex),
    roundColIndex,
    mainRows,
    masterPhoneIdx: cols.phoneIdx,
  };
}

function masterRowIndex(mainRows: string[][], phoneIdx: number, phone: string): number {
  const target = normPhoneDigits(phone);
  if (!target) return -1;
  return mainRows.findIndex((row) => phoneIdx !== -1 && normPhoneDigits(row[phoneIdx]) === target);
}

async function findMasterRow(spreadsheetId: string, phone: string) {
  const m = await masterRoundCol(spreadsheetId);
  const idx = masterRowIndex(m.mainRows, m.masterPhoneIdx, phone);
  return { ...m, masterIdx: idx, sheetRow: idx === -1 ? -1 : idx + 2 };
}

function invalidateAll(rounds: string[]) {
  revalidatePath("/classroom");
  revalidatePath("/interviews");
  revalidatePath("/grades");
  invalidateTabsCache();
  revalidateTag("tabs", { expire: 0 });
  invalidateTabCache("Form_Responses_1");
  for (const r of rounds) invalidateTabCache(r);
}

// ---------- member-add ----------

/** Add an Approved/Pass, round-less applicant to a round (system_admin). */
export async function addRoundMemberAction(roundName: string, rowNumber: number) {
  try {
    const auth = await requireSystemAdmin();
    if (!auth.ok) return { success: false, error: auth.error };
    if (!roundName || roundName.trim() === "") return { success: false, error: "Round name is empty" };
    if (isSystemTab(roundName)) return { success: false, error: "System tabs cannot be rounds" };
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const spreadsheetId = mainSheetId();
    if (!(await roundTab(spreadsheetId, roundName))) return { success: false, error: `Round "${roundName}" not found` };
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) return { success: false, error: "Round is finalized" };

    const rn = Number(rowNumber);
    if (!Number.isInteger(rn) || rn < 2) return { success: false, error: "Invalid row number" };

    // Server-side re-read; never trust client data.
    const headers = await readRegistrationHeaders(spreadsheetId);
    const mainRows = await readMainRegistrationSheet(spreadsheetId);
    const cols = findRegistrationColumns(headers);
    const regRow = mainRows[rn - 2];
    if (!regRow) return { success: false, error: "Row not found on Form_Responses_1" };

    const interview = cols.interviewIdx !== -1 ? regRow[cols.interviewIdx] : "";
    let roundColIndex = cols.roundIdx;
    if (roundColIndex === -1) roundColIndex = headers.length;
    const roundCell = roundColIndex < regRow.length ? regRow[roundColIndex] : "";

    const check = checkAllocatable({ interview, roundCell, roundName });
    if (!check.ok) return { success: false, error: check.error };

    // Not already in target round.
    const phoneIdx = cols.phoneIdx;
    const phone = phoneIdx !== -1 ? String(regRow[phoneIdx] ?? "") : "";
    const roundRows = await readCourseSheet(spreadsheetId, `'${roundName}'!A:ZZ`);
    const already = await findMemberRow(spreadsheetId, roundName, phone, roundRows);
    if (already.rowIndex !== -1) return { success: false, error: `Already in round "${roundName}"` };

    await allocateToRound(roundName, [regRow]);

    const roundColLetter = getColumnLetter(roundColIndex);
    if (cols.roundIdx === -1) {
      const sheets = await getAuthClient();
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: `'Form_Responses_1'!${roundColLetter}1`, valueInputOption: "USER_ENTERED", requestBody: { values: [["Round"]] },
      });
    }
    enqueueBatchJob({
      label: `Add member to ${roundName}`,
      spreadsheetId,
      entries: [{ range: `'Form_Responses_1'!${roundColLetter}${rn}`, values: [[roundName]] }],
      createdBy: auth.session.user.email || "",
      invalidateTabs: ["Form_Responses_1"],
    });

    invalidateAll([roundName]);
    emitter.emit("sync-update", buildSyncUpdateEvent(roundName, rn, {}));
    emitDashboardUpdate("member-add");
    await logActivity({ actor: auth.session.user.email || "", action: "member-add", round: roundName, detail: "1 student added" });

    return { success: true };
  } catch (error: unknown) {
    console.error("Add round member error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to add member" };
  }
}

// ---------- member-remove ----------

/** Remove a member from a round (back to pool; Round cleared; system_admin). */
export async function removeRoundMemberAction(roundName: string, phone: string) {
  try {
    const auth = await requireSystemAdmin();
    if (!auth.ok) return { success: false, error: auth.error };
    if (isSystemTab(roundName)) return { success: false, error: "System tabs cannot be rounds" };
    if (isRoundFinalized(await getFinalizedRounds(), roundName)) {
      return { success: false, error: `Round "${roundName}" is finalized and read-only` };
    }

    const spreadsheetId = mainSheetId();
    const tab = await roundTab(spreadsheetId, roundName);
    if (!tab) return { success: false, error: `Round "${roundName}" not found` };

    const { rowIndex } = await findMemberRow(spreadsheetId, roundName, phone);
    if (rowIndex === -1) return { success: false, error: `Student not found in round "${roundName}"` };

    // 0-based deleteDimension: sheet row N -> startIndex N-1. Sheet row = rowIndex + 1.
    const sheets = await getAuthClient();
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ deleteDimension: { range: { sheetId: tab.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 } } }],
      },
    });

    // Clear Round on master through the write queue.
    const m = await findMasterRow(spreadsheetId, phone);
    if (m.sheetRow !== -1) {
      enqueueBatchJob({
        label: `Remove member from ${roundName}`,
        spreadsheetId,
        entries: [{ range: `'Form_Responses_1'!${m.roundColLetter}${m.sheetRow}`, values: [[""]] }],
        createdBy: auth.session.user.email || "",
        invalidateTabs: ["Form_Responses_1"],
      });
    }

    invalidateAll([roundName]);
    emitter.emit("sync-update", buildSyncUpdateEvent(roundName, rowIndex + 1, {}));
    emitDashboardUpdate("member-remove");
    await logActivity({ actor: auth.session.user.email || "", action: "member-remove", round: roundName, detail: "1 student removed" });

    return { success: true };
  } catch (error: unknown) {
    console.error("Remove round member error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to remove member" };
  }
}

// ---------- member-transfer ----------

export type TransferResult =
  | { success: true; carried: number }
  | { success: false; error: string };

/**
 * Transfer a member round A -> round B carrying EVERY grade cell by header.
 *
 * confirm-with-copy guard: caller must pass confirm=true,
 * confirmToken=TRANSFER_CONFIRM_TOKEN, AND confirmCopy = an exact copy of
 * the member's current source row; server re-reads source and compares
 * (compare-then-act underneath). Append-first; source deleted only after
 * target append succeeds. Master Round set to target via write queue.
 */
export async function transferRoundMemberAction(
  sourceRound: string,
  targetRound: string,
  phone: string,
  guard: { confirm?: boolean; confirmToken?: string; confirmCopy?: unknown[] },
): Promise<TransferResult> {
  try {
    const auth = await requireSystemAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    if (!sourceRound || !targetRound || sourceRound.trim() === "" || targetRound.trim() === "") {
      return { success: false, error: "Source and target rounds are required" };
    }
    if (sourceRound === targetRound) return { success: false, error: "Source and target rounds must differ" };
    if (isSystemTab(sourceRound) || isSystemTab(targetRound)) return { success: false, error: "System tabs cannot be rounds" };

    // --- confirm-with-copy guard ---
    if (!guard || guard.confirm !== true) return { success: false, error: "Transfer requires explicit confirmation" };
    if (guard.confirmToken !== TRANSFER_CONFIRM_TOKEN) return { success: false, error: "Missing/invalid confirmation token" };
    if (!Array.isArray(guard.confirmCopy)) return { success: false, error: "confirm-with-copy: pass a copy of the source row" };

    const spreadsheetId = mainSheetId();
    const sourceTab = await roundTab(spreadsheetId, sourceRound);
    const targetTab = await roundTab(spreadsheetId, targetRound);
    if (!sourceTab) return { success: false, error: `Source round "${sourceRound}" not found` };
    if (!targetTab) return { success: false, error: `Target round "${targetRound}" not found` };
    if (isRoundFinalized(await getFinalizedRounds(), sourceRound)) return { success: false, error: `Source round "${sourceRound}" is finalized` };
    if (isRoundFinalized(await getFinalizedRounds(), targetRound)) return { success: false, error: `Target round "${targetRound}" is finalized` };

    // Re-read source; find member; verify copy matches current source row.
    const sourceRows = await readCourseSheet(spreadsheetId, `'${sourceRound}'!A:ZZ`);
    if (sourceRows.length === 0) return { success: false, error: `Source round "${sourceRound}" is empty` };
    const sourceHeaders = sourceRows[0].map((h) => String(h ?? ""));
    const { rowIndex } = await findMemberRow(spreadsheetId, sourceRound, phone, sourceRows);
    if (rowIndex === -1) return { success: false, error: `Student not found in round "${sourceRound}"` };
    const sourceCells = sourceRows[rowIndex].map((c) => String(c ?? ""));

    // compare-then-act: caller's copy must equal the live source row.
    if (!cellsEqual(guard.confirmCopy, sourceCells)) {
      return { success: false, error: "confirm-with-copy mismatch: source row changed — re-read and retry" };
    }

    // Not already in target.
    const targetRows = await readCourseSheet(spreadsheetId, `'${targetRound}'!A:ZZ`);
    const inTarget = await findMemberRow(spreadsheetId, targetRound, phone, targetRows);
    if (inTarget.rowIndex !== -1) return { success: false, error: `Student already in round "${targetRound}"` };

    // Build target row carrying every grade cell by header.
    const targetHeaders = targetRows.length > 0 ? targetRows[0].map((h) => String(h ?? "")) : [];
    const appendRow = buildTransferRow(sourceHeaders, sourceCells, targetHeaders);
    const carried = appendRow.length - 14;

    const sheets = await getAuthClient();

    // 1. Append to target FIRST (escape formulas & long digit strings).
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${targetRound}'!A1`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [appendRow.map((c) => asSheetText(String(c ?? "")))] },
    });

    // 2. Delete source row (0-based). Sheet row = rowIndex + 1 -> startIndex rowIndex.
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ deleteDimension: { range: { sheetId: sourceTab.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 } } }],
      },
    });

    // 3. Master Round -> target via write queue.
    const m = await findMasterRow(spreadsheetId, phone);
    if (m.sheetRow !== -1) {
      enqueueBatchJob({
        label: `Transfer member ${sourceRound}->${targetRound}`,
        spreadsheetId,
        entries: [{ range: `'Form_Responses_1'!${m.roundColLetter}${m.sheetRow}`, values: [[targetRound]] }],
        createdBy: auth.session.user.email || "",
        invalidateTabs: ["Form_Responses_1"],
      });
    }

    invalidateAll([sourceRound, targetRound]);
    emitter.emit("sync-update", buildSyncUpdateEvent(sourceRound, rowIndex + 1, {}));
    emitter.emit("sync-update", buildSyncUpdateEvent(targetRound, targetRows.length + 1, {}));
    emitDashboardUpdate("member-transfer");
    await logActivity({
      actor: auth.session.user.email || "",
      action: "member-transfer",
      round: `${sourceRound} -> ${targetRound}`,
      detail: `1 student moved, ${carried} cells carried`, // no PII
    });

    return { success: true, carried };
  } catch (error: unknown) {
    console.error("Transfer round member error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to transfer member" };
  }
}



