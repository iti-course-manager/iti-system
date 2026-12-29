/**
 * lib/db/migrate.ts — One-time and on-demand migration between Google Sheets
 * and the embedded DB.
 *
 * migrateAllFromSheetsToDb() copies every Sheets tab into the corresponding
 * DB collection (idempotent: upserts by unique key).
 * syncAllFromDbToSheets() copies every DB collection back to Sheets.
 *
 * These are used by the admin sync page and the 2:00 AM cron job.
 */

import { migrateUsersFromSheetsToDb, getSystemUsersFromDb, SYSTEM_USERS_HEADERS } from "@/lib/users";
import { getInterviewAssignmentsFromSheets, getInterviewAssignmentsFromDb } from "@/lib/interviewAssignments";
import { fetchAllRoundSettings } from "@/lib/roundSettingsStore";
import { fetchCourseQuizzes, getAllCourseQuizzesFromDb } from "@/lib/courseQuizStore";
import { fetchExamAttempts, getAllExamAttemptsFromDb } from "@/lib/examAttemptStore";
import { fetchExamAppealsFromSheets, getAllExamAppealsFromDb } from "@/lib/examAppealStore";
import { EXAM_APPEAL_HEADERS, serializeExamAppeal } from "@/lib/appeal";
import { fetchSiteSettingsFromSheets, getAllSiteSettingsFromDb } from "@/lib/siteSettingsStore";
import { SITE_SETTINGS_HEADERS, serializeSiteSettingsRow } from "@/lib/siteSettings";
import { fetchAllCertificates, getAllCertificatesFromDb } from "@/lib/certificateStore";
import { fetchActivity, getAllActivityFromDb } from "@/lib/activityLogStore";
import { fetchFinalizedRounds } from "@/lib/finalizedRounds";
import { fetchAllCourseConfigs } from "@/lib/courseConfigStore";
import { getAllManualTasksFromDb } from "@/lib/manualTaskStore";
import { getAllAnnouncementsFromDb, getAllAnnouncementReadsFromDb } from "@/lib/announcementStore";
import { ANNOUNCEMENT_HEADERS, ANNOUNCEMENT_READ_HEADERS, ANNOUNCEMENT_READS_TAB, ANNOUNCEMENTS_TAB, serializeAnnouncement } from "@/lib/announcements";
import { MANUAL_TASK_HEADERS, MANUAL_TASKS_TAB, serializeManualTask } from "@/lib/manualTasks";
import {
  getQuizDefinitions,
  getQuizQuestions,
  getQuizSections,
  getQuizVariants,
  invalidateQuizBankCache,
} from "@/lib/quizBankStore";
import {
  fetchSheetRowsDirect,
  filterRoundTabs,
  getAuthClient,
  getColumnLetter,
  getMainSheetTabs,
  getSettingsSpreadsheetId,
  syncSheetTabToDb,
} from "@/lib/googleSheets";
import { recordSyncSummary, recordSyncTabState } from "@/lib/syncStateStore";
import { asSheetText } from "@/lib/validators";
import { encryptNationalId, isEncryptedNationalId } from "@/lib/nationalIdSecurity";
import { appearanceCells } from "@/lib/appearance";
import { serializeCertificate } from "@/lib/certificates";
import { ACTIVITY_HEADERS, serializeActivityEntry } from "@/lib/activityLog";
import { buildExamAttemptRow } from "@/lib/examAttempts";
import {
  EXAM_ATTEMPT_HEADERS,
  QUIZ_DEFINITION_HEADERS,
  QUIZ_QUESTION_HEADERS,
  QUIZ_SECTION_HEADERS,
  QUIZ_VARIANT_HEADERS,
} from "@/lib/quizBank";
import {
  saveDb,
  getCollection,
  createInterviewAssignmentInDb,
  upsertRoundSettingInDb,
  upsertCourseQuizInDb,
  upsertExamAttemptInDb,
  upsertCertificateInDb,
  upsertActivityLogInDb,
  upsertCourseConfigInDb,
  saveDbRegistration,
  saveDbRound,
} from "@/lib/db";

export type MigrationSummary = Record<
  string,
  { migrated: number; error?: string }
>;

/**
 * Refresh DB copies of the given MAIN-spreadsheet tabs from Sheets
 * (best-effort per tab). Called by the write queue after queued writes land.
 */
export async function refreshTabsInDb(tabs: string[]): Promise<void> {
  for (const tab of tabs) {
    try {
      await syncSheetTabToDb(tab);
    } catch (error) {
      console.error(`Failed to refresh DB copy of tab "${tab}":`, error);
    }
  }
}

/**
 * Copy all data from Google Sheets tabs into the DB collections.
 * Idempotent: upserts by unique key, so re-running is safe.
 * Returns a summary of how many rows were migrated per collection.
 */
export async function migrateAllFromSheetsToDb(): Promise<MigrationSummary> {
  const summary: MigrationSummary = {};

  // Users — delegated to lib/users.ts which knows the sheet layout.
  try {
    const count = await migrateUsersFromSheetsToDb();
    summary.users = { migrated: count };
  } catch (error: unknown) {
    summary.users = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Interview assignments — always read directly from Sheets (never DB-first)
  // so re-running migration actually pulls latest Sheets changes and prunes stale docs.
  try {
    const rows = await getInterviewAssignmentsFromSheets(true);
    const keepIds = new Set(rows.map((r) => r.id));
    let count = 0;
    for (const row of rows) {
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
      count++;
    }
    const col = await getCollection("interview_assignments");
    for (const d of col.find() as { id?: string }[]) {
      if (d.id && !keepIds.has(d.id)) col.findAndRemove({ id: d.id } as never);
    }
    summary.interview_assignments = { migrated: count };
  } catch (error: unknown) {
    summary.interview_assignments = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Round settings — fetchAllRoundSettings reads Sheets directly.
  try {
    const all = await fetchAllRoundSettings(true);
    const keepRounds = new Set(all.keys());
    const col = await getCollection("round_settings");
    let count = 0;
    for (const [round, settings] of all.entries()) {
      const existing = col.findOne({ round } as never) as { updatedAt?: string; updatedBy?: string } | null;
      await upsertRoundSettingInDb(
        {
          round,
          settingsJSON: JSON.stringify(settings),
          updatedAt: existing?.updatedAt || new Date().toISOString(),
          updatedBy: existing?.updatedBy || "migration",
        },
        false,
      );
      count++;
    }
    for (const d of col.find() as { round?: string }[]) {
      if (d.round && !keepRounds.has(d.round)) col.findAndRemove({ round: d.round } as never);
    }
    summary.round_settings = { migrated: count };
  } catch (error: unknown) {
    summary.round_settings = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Course quizzes — fetchCourseQuizzes reads Sheets directly.
  try {
    const all = await fetchCourseQuizzes(true);
    const keepCourses = new Set<string>();
    let count = 0;
    for (const [, quiz] of all.entries()) {
      keepCourses.add(quiz.course);
      await upsertCourseQuizInDb(
        {
          course: quiz.course,
          quizId: quiz.quizId,
          questionIds: quiz.questionIds,
          categoryWeights: quiz.categoryWeights,
          passMarkOverride: quiz.passMarkOverride,
          durationOverride: quiz.durationOverride,
          active: quiz.active,
          createdAt: quiz.createdAt,
          updatedAt: quiz.updatedAt,
        },
        false,
      );
      count++;
    }
    const col = await getCollection("course_quizzes");
    for (const d of col.find() as { course?: string }[]) {
      if (d.course && !keepCourses.has(d.course)) col.findAndRemove({ course: d.course } as never);
    }
    summary.course_quizzes = { migrated: count };
  } catch (error: unknown) {
    summary.course_quizzes = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Exam attempts — fetchExamAttempts reads Sheets directly.
  try {
    const rows = await fetchExamAttempts(true);
    const keepIds = new Set(rows.map((r) => r.attemptId));
    let count = 0;
    for (const row of rows) {
      await upsertExamAttemptInDb(row, false);
      count++;
    }
    const col = await getCollection("exam_attempts");
    for (const d of col.find() as { attemptId?: string }[]) {
      if (d.attemptId && !keepIds.has(d.attemptId)) col.findAndRemove({ attemptId: d.attemptId } as never);
    }
    summary.exam_attempts = { migrated: count };
  } catch (error: unknown) {
    summary.exam_attempts = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Exam appeals — fetchExamAppealsFromSheets reads Sheets directly.
  // Prune only when the tab actually returned rows (a missing tab must
  // never wipe DB appeals).
  try {
    const rows = await fetchExamAppealsFromSheets();
    const col = await getCollection("exam_appeals");
    let count = 0;
    for (const row of rows) {
      const existing = col.findOne({ id: row.id } as object) as Record<string, unknown> | null;
      if (existing) Object.assign(existing, row);
      else col.insert(row as unknown as Record<string, unknown>);
      count++;
    }
    if (rows.length > 0) {
      const keepIds = new Set(rows.map((r) => r.id));
      for (const d of col.find() as { id?: string }[]) {
        if (d.id && !keepIds.has(d.id)) col.findAndRemove({ id: d.id } as never);
      }
    }
    summary.exam_appeals = { migrated: count };
  } catch (error: unknown) {
    summary.exam_appeals = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Site settings singleton — read Sheets directly; only overwrite DB when present.
  try {
    const row = await fetchSiteSettingsFromSheets();
    if (row) {
      const col = await getCollection("site_settings");
      const existing = col.findOne({ id: "singleton" } as object) as Record<string, unknown> | null;
      const doc = { id: "singleton", ...row };
      if (existing) Object.assign(existing, doc);
      else col.insert(doc as Record<string, unknown>);
      summary.site_settings = { migrated: 1 };
    } else {
      summary.site_settings = { migrated: 0 };
    }
  } catch (error: unknown) {
    summary.site_settings = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Certificates — fetchAllCertificates reads Sheets directly.
  try {
    const rows = await fetchAllCertificates(true);
    const keepIds = new Set(rows.map((r) => r.certificateId));
    let count = 0;
    for (const row of rows) {
      await upsertCertificateInDb(row, false);
      count++;
    }
    const col = await getCollection("certificates");
    for (const d of col.find() as { certificateId?: string }[]) {
      if (d.certificateId && !keepIds.has(d.certificateId)) col.findAndRemove({ certificateId: d.certificateId } as never);
    }
    summary.certificates = { migrated: count };
  } catch (error: unknown) {
    summary.certificates = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Activity log — fetchActivity reads Sheets directly.
  try {
    const rows = await fetchActivity(true);
    let count = 0;
    for (const row of rows) {
      await upsertActivityLogInDb(row, false);
      count++;
    }
    summary.activity_log = { migrated: count };
  } catch (error: unknown) {
    summary.activity_log = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Registration (Form_Responses_1) — direct Sheets fetch into applicants.
  try {
    const mainId = process.env.MAIN_SPREADSHEET_ID;
    if (!mainId) throw new Error("MAIN_SPREADSHEET_ID missing");
    const headers = (await fetchSheetRowsDirect(mainId, `'Form_Responses_1'!A1:ZZ1`))[0] ?? [];
    const rows = await fetchSheetRowsDirect(mainId, `'Form_Responses_1'!A2:ZZ`);
    await saveDbRegistration(headers, rows, false);
    summary.applicants = { migrated: rows.length };
  } catch (error: unknown) {
    summary.applicants = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Round tabs — direct Sheets fetch into enrollments.
  try {
    const mainId = process.env.MAIN_SPREADSHEET_ID;
    if (!mainId) throw new Error("MAIN_SPREADSHEET_ID missing");
    const rounds = filterRoundTabs(await getMainSheetTabs());
    let count = 0;
    for (const round of rounds) {
      try {
        const rows = await fetchSheetRowsDirect(mainId, `'${round}'!A:ZZ`);
        if (rows.length > 0) {
          await saveDbRound(round, rows, false);
          count += rows.length - 1;
        }
      } catch (error) {
        console.error(`Failed to pull round "${round}" into DB:`, error);
      }
    }
    summary.enrollments = { migrated: count };
  } catch (error: unknown) {
    summary.enrollments = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Finalized rounds.
  try {
    const rows = await fetchFinalizedRounds();
    const col = await getCollection("finalized_rounds");
    const keep = new Set(rows.map((r) => r.round));
    for (const r of rows) {
      const doc = {
        round: r.round,
        finalizedAt: r.finalizedAt,
        finalizedBy: r.finalizedBy,
        weightsJSON: r.weights ? JSON.stringify(r.weights) : "",
        rowNumber: r.rowNumber,
      };
      const existing = col.findOne({ round: r.round } as never);
      if (existing) col.update({ ...existing, ...doc } as never);
      else col.insert(doc as never);
    }
    for (const d of col.find() as { round?: string }[]) {
      if (d.round && !keep.has(d.round)) col.findAndRemove({ round: d.round } as never);
    }
    summary.finalized_rounds = { migrated: rows.length };
  } catch (error: unknown) {
    summary.finalized_rounds = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Course configs.
  try {
    const all = await fetchAllCourseConfigs();
    const col = await getCollection("course_configs");
    const keep = new Set(all.keys());
    for (const cfg of all.values()) {
      await upsertCourseConfigInDb(cfg as unknown as Record<string, unknown>, false);
    }
    for (const d of col.find() as { course?: string }[]) {
      if (d.course && !keep.has(d.course)) col.findAndRemove({ course: d.course } as never);
    }
    summary.course_configs = { migrated: all.size };
  } catch (error: unknown) {
    summary.course_configs = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Manual tasks (admin task manager).
  try {
    const { fetchManualTasksFromSheets } = await import("@/lib/manualTaskStore");
    const tasks = await fetchManualTasksFromSheets();
    const col = await getCollection("manual_tasks");
    const keep = new Set(tasks.map((t) => t.id));
    for (const t of tasks) {
      const existing = col.findOne({ id: t.id } as object) as Record<string, unknown> | null;
      if (existing) Object.assign(existing, t);
      else col.insert(t as unknown as Record<string, unknown>);
    }
    for (const d of col.find() as { id?: string }[]) {
      if (d.id && !keep.has(d.id)) col.findAndRemove({ id: d.id } as never);
    }
    summary.manual_tasks = { migrated: tasks.length };
  } catch (error: unknown) {
    summary.manual_tasks = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Quiz bank — force a Sheets load through the store (which populates DB).
  try {
    invalidateQuizBankCache();
    const [defs, secs, qs, vars] = await Promise.all([
      getQuizDefinitions(),
      getQuizSections(),
      getQuizQuestions(),
      getQuizVariants(),
    ]);
    summary.quiz_definitions = { migrated: defs.length };
    summary.quiz_sections = { migrated: secs.length };
    summary.quiz_questions = { migrated: qs.length };
    summary.quiz_variants = { migrated: vars.length };
  } catch (error: unknown) {
    summary.quiz_bank = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  await saveDb();
  await recordSyncSummary("pull", summary);
  return summary;
}

/**
 * Overwrite one Sheets tab with DB rows (header row + data rows).
 * The existing header row is preserved when present (positional parsers only
 * care about columns). Stale tail rows/columns are cleared best-effort.
 * Returns the number of data rows written.
 */
async function overwriteSheetTab(
  sheets: Awaited<ReturnType<typeof getAuthClient>>,
  spreadsheetId: string,
  title: string,
  header: string[],
  dataRows: (string | number | boolean)[][],
): Promise<number> {
  // Ensure the tab exists (backup of a DB-only round creates its tab).
  try {
    await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${title}'!A1` });
  } catch (error: unknown) {
    const err = error as { code?: number; message?: string };
    if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
      try {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                addSheet: {
                  properties: { title, gridProperties: { frozenRowCount: 1 } },
                },
              },
            ],
          },
        });
      } catch (addError) {
        const msg = addError instanceof Error ? addError.message : String(addError);
        if (!msg.toLowerCase().includes("already exists")) throw addError;
      }
    } else {
      throw error;
    }
  }

  let headerRow = header;
  try {
    const existing = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${title}'!A1:ZZ1`,
      valueRenderOption: "FORMATTED_VALUE",
    });
    const first = (existing.data.values?.[0] as string[] | undefined) ?? [];
    if (first.some((c) => String(c ?? "").trim() !== "")) headerRow = first;
  } catch {
    /* keep provided header */
  }

  const body = dataRows.map((row) => row.map((c) => asSheetText(String(c ?? ""))));
  const allRows: string[][] = [
    headerRow.map((c) => asSheetText(String(c ?? ""))),
    ...body,
  ];
  const colCount = Math.max(1, ...allRows.map((r) => r.length));
  const lastCol = getColumnLetter(colCount - 1);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${title}'!A1:${lastCol}${allRows.length}`,
    valueInputOption: "RAW",
    requestBody: { values: allRows },
  });

  // Clear stale tail (best-effort): rows below the new content, then columns
  // beyond the new width.
  try {
    await sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: `'${title}'!A${allRows.length + 1}:ZZ10000`,
    });
  } catch {
    /* best-effort */
  }
  try {
    if (colCount < 702) {
      const nextCol = getColumnLetter(colCount);
      await sheets.spreadsheets.values.clear({
        spreadsheetId,
        range: `'${title}'!${nextCol}1:ZZ${allRows.length}`,
      });
    }
  } catch {
    /* best-effort */
  }
  return dataRows.length;
}

/**
 * Pull Sheets-source intake data into DB.
 *
 * Google Form writes new submissions directly to Form_Responses_1, and round
 * tabs are also Sheets-owned for intake/enrollment rows. The DB is the live
 * source of truth for app-managed data, but these Sheets-source tabs must be
 * ingested into DB so DB-first reads see new form submissions.
 *
 * This intentionally does NOT pull DB-primary collections (users/settings/etc.)
 * from Sheets, to avoid overwriting DB changes with a stale backup mirror.
 */
export async function syncSheetsSourceToDb(): Promise<MigrationSummary> {
  const summary: MigrationSummary = {};

  // Registration (Form_Responses_1) — Sheets-source (Google Form intake).
  try {
    const mainId = process.env.MAIN_SPREADSHEET_ID;
    if (!mainId) throw new Error("MAIN_SPREADSHEET_ID missing");
    const headers = (await fetchSheetRowsDirect(mainId, `'Form_Responses_1'!A1:ZZ1`))[0] ?? [];
    const rows = await fetchSheetRowsDirect(mainId, `'Form_Responses_1'!A2:ZZ`);
    await saveDbRegistration(headers, rows, false);
    summary.applicants = { migrated: rows.length };
  } catch (error: unknown) {
    summary.applicants = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Round tabs — Sheets-source intake/enrollment rows.
  try {
    const mainId = process.env.MAIN_SPREADSHEET_ID;
    if (!mainId) throw new Error("MAIN_SPREADSHEET_ID missing");
    const rounds = filterRoundTabs(await getMainSheetTabs());
    let count = 0;
    for (const round of rounds) {
      try {
        const rows = await fetchSheetRowsDirect(mainId, `'${round}'!A:ZZ`);
        if (rows.length > 0) {
          await saveDbRound(round, rows, false);
          count += rows.length - 1;
        }
      } catch (error) {
        console.error(`Failed to pull round "${round}" into DB:`, error);
      }
    }
    summary.enrollments = { migrated: count };
  } catch (error: unknown) {
    summary.enrollments = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  await saveDb();
  return summary;
}

/**
 * Push the DB (primary store) to Google Sheets as backup. Overwrites each
 * Sheets tab with the DB contents; empty collections are skipped so a Push
 * can never wipe a backup with an unpopulated mirror.
 */
export async function syncAllFromDbToSheets(): Promise<MigrationSummary> {
  const summary: MigrationSummary = {};
  const sheets = await getAuthClient();
  const settingsId = getSettingsSpreadsheetId();
  const mainId = process.env.MAIN_SPREADSHEET_ID;

  const section = async (key: string, run: () => Promise<number>): Promise<void> => {
    try {
      summary[key] = { migrated: await run() };
    } catch (error: unknown) {
      summary[key] = {
        migrated: 0,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    await recordSyncTabState({
      tab: key,
      direction: "push",
      migrated: summary[key]?.migrated ?? 0,
      error: summary[key]?.error,
    });
  };

  await section("users", async () => {
    const users = await getSystemUsersFromDb();
    if (users.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "SystemUsers",
      SYSTEM_USERS_HEADERS,
      users.map((u) => [
        u.email,
        u.passwordHash,
        u.role,
        (u.assignedRounds || []).join(","),
        u.resetToken || "",
        u.tokenExpiry || "",
        u.name,
        u.phone,
        u.nationalId ? (isEncryptedNationalId(u.nationalId) ? u.nationalId : encryptNationalId(u.nationalId)) : "",
        u.avatar || "",
        ...appearanceCells({ theme: u.theme, animationsEnabled: u.animationsEnabled, accentColor: u.accentColor }),
        u.customRoleCode || "",
        JSON.stringify(u.customPermissions || []),
      ]),
    );
  });

  await section("interview_assignments", async () => {
    const rows = await getInterviewAssignmentsFromDb();
    if (rows.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "InterviewAssignments",
      ["Id", "Course", "StartDate", "EndDate", "University", "Faculty", "Instructors", "CreatedBy", "CreatedAt", "DeletedAt"],
      rows.map((r) => [
        r.id,
        r.course,
        r.startDate,
        r.endDate,
        r.university,
        r.faculty,
        r.instructors.join(", "),
        r.createdBy,
        r.createdAt,
        r.deletedAt || "",
      ]),
    );
  });

  await section("round_settings", async () => {
    const col = await getCollection("round_settings");
    const docs = col.find() as Record<string, unknown>[];
    if (docs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "RoundSettings",
      ["Round", "UpdatedAt", "UpdatedBy", "SettingsJSON"],
      docs.map((d) => [
        String(d.round || ""),
        String(d.updatedAt || ""),
        String(d.updatedBy || ""),
        String(d.settingsJSON || ""),
      ]),
    );
  });

  await section("course_quizzes", async () => {
    const all = await getAllCourseQuizzesFromDb();
    if (all.size === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "CourseQuizzes",
      ["Course", "QuizId", "QuestionIdsJSON", "CategoryWeightsJSON", "PassMarkOverride", "DurationOverride", "Active", "CreatedAt", "UpdatedAt"],
      [...all.values()].map((q) => [
        q.course,
        q.quizId,
        JSON.stringify(q.questionIds.map((id) => ({ questionId: id }))),
        q.categoryWeights ? JSON.stringify(q.categoryWeights) : "",
        q.passMarkOverride ?? "",
        q.durationOverride ?? "",
        String(q.active),
        q.createdAt,
        q.updatedAt,
      ]),
    );
  });

  await section("exam_attempts", async () => {
    const attempts = await getAllExamAttemptsFromDb();
    if (attempts.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "ExamAttempts",
      EXAM_ATTEMPT_HEADERS,
      attempts.map((a) => buildExamAttemptRow(a)),
    );
  });

  await section("exam_appeals", async () => {
    const appeals = await getAllExamAppealsFromDb();
    if (appeals.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "ExamAppeals",
      [...EXAM_APPEAL_HEADERS],
      appeals.map((a) => serializeExamAppeal(a)),
    );
  });

  await section("site_settings", async () => {
    const rows = await getAllSiteSettingsFromDb();
    if (rows.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "SiteSettings",
      [...SITE_SETTINGS_HEADERS],
      rows.map((r) => serializeSiteSettingsRow(r)),
    );
  });

  await section("certificates", async () => {
    const certs = await getAllCertificatesFromDb();
    if (certs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "Certificates",
      ["CertificateId", "NationalId", "StudentName", "Course", "Round", "Total", "Result", "IssuedAt", "IssuedBy", "Status", "TemplateVersion"],
      certs.map((c) => serializeCertificate(c)),
    );
  });

  await section("finalized_rounds", async () => {
    const col = await getCollection("finalized_rounds");
    const docs = col.find() as Record<string, unknown>[];
    if (docs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "FinalizedRounds",
      ["Round", "FinalizedAt", "FinalizedBy", "WeightsJSON"],
      docs.map((d) => [
        String(d.round || ""),
        String(d.finalizedAt || ""),
        String(d.finalizedBy || ""),
        String(d.weightsJSON || ""),
      ]),
    );
  });

  await section("course_configs", async () => {
    const col = await getCollection("course_configs");
    const docs = col.find() as Record<string, unknown>[];
    if (docs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "Courses",
      ["Course", "DisplayName", "InterviewRequired", "AssessmentMode", "Active", "CreatedAt", "UpdatedAt", "DeletedAt", "AdmissionJSON"],
      docs.map((d) => [
        String(d.course || ""),
        String(d.displayName || d.course || ""),
        String(d.interviewRequired === true),
        String(d.assessmentMode || "manual_grading"),
        String(d.active !== false),
        String(d.createdAt || ""),
        String(d.updatedAt || ""),
        String(d.deletedAt || ""),
        d.admission ? JSON.stringify(d.admission) : "",
      ]),
    );
  });

  await section("activity_log", async () => {
    const entries = await getAllActivityFromDb();
    if (entries.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "ActivityLog",
      ACTIVITY_HEADERS,
      entries.map((e) => serializeActivityEntry(e)),
    );
  });

  await section("manual_tasks", async () => {
    const tasks = await getAllManualTasksFromDb();
    if (tasks.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      MANUAL_TASKS_TAB,
      [...MANUAL_TASK_HEADERS],
      tasks.map((t) => serializeManualTask(t)),
    );
  });

  await section("announcements", async () => {
    const all = await getAllAnnouncementsFromDb();
    if (all.length === 0) return 0;
    return overwriteSheetTab(sheets, settingsId, ANNOUNCEMENTS_TAB, [...ANNOUNCEMENT_HEADERS], all.map((a) => serializeAnnouncement(a)));
  });

  await section("announcement_reads", async () => {
    const all = await getAllAnnouncementReadsFromDb();
    if (all.length === 0) return 0;
    return overwriteSheetTab(sheets, settingsId, ANNOUNCEMENT_READS_TAB, [...ANNOUNCEMENT_READ_HEADERS], all.map((r) => [r.announcementId, r.email, r.readAt]));
  });

  await section("quiz_definitions", async () => {
    const defs = await getQuizDefinitions();
    if (defs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "QuizDefinitions",
      QUIZ_DEFINITION_HEADERS,
      defs.map((q) => [
        q.quizId,
        q.title,
        q.description,
        q.durationMinutes,
        q.totalMarks,
        q.passMark,
        String(q.randomize),
        JSON.stringify(q.categories),
        q.version,
        q.status,
        q.createdBy,
        q.createdAt,
        q.updatedAt,
      ]),
    );
  });

  await section("quiz_sections", async () => {
    const secs = await getQuizSections();
    if (secs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "QuizSections",
      QUIZ_SECTION_HEADERS,
      secs.map((s) => [s.sectionId, s.quizId, s.sectionLabel, s.type, s.weight, s.questionCount, s.order]),
    );
  });

  await section("quiz_questions", async () => {
    const qs = await getQuizQuestions();
    if (qs.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "QuizQuestions",
      QUIZ_QUESTION_HEADERS,
      qs.map((q) => [
        q.questionId,
        q.courseId,
        q.sectionId,
        q.type,
        q.category,
        q.text,
        JSON.stringify(q.options),
        JSON.stringify(q.blanks),
        q.correctOptionIndex >= 0 ? q.correctOptionIndex : "",
        q.expectedAnswer,
        q.points,
        String(q.active),
        q.createdAt,
        q.updatedAt,
      ]),
    );
  });

  await section("quiz_variants", async () => {
    const vars = await getQuizVariants();
    if (vars.length === 0) return 0;
    return overwriteSheetTab(
      sheets,
      settingsId,
      "QuizVariants",
      QUIZ_VARIANT_HEADERS,
      vars.map((v) => [
        v.variantId,
        v.quizId,
        v.variantLabel,
        JSON.stringify(
          v.questionIds.map((id) =>
            v.pointsOverrides[id] !== undefined
              ? { questionId: id, pointsOverride: v.pointsOverrides[id] }
              : { questionId: id },
          ),
        ),
        String(v.isActive),
        v.createdAt,
        v.updatedAt,
      ]),
    );
  });

  if (mainId) {
    // Safety: never overwrite Form_Responses_1 / round tabs from DB.
    // Google Form writes applicants directly to Form_Responses_1 and round tabs may
    // contain rows not yet ingested into DB. Overwriting these tabs can delete real
    // submissions. Pull Sheets -> DB is the supported ingestion path for these tabs.
    summary.applicants = { migrated: 0, error: "Skipped: Form_Responses_1 is Sheets-source (never overwrite)" };
    summary.enrollments = { migrated: 0, error: "Skipped: round tabs are Sheets-source (never overwrite)" };
    await recordSyncTabState({ tab: "applicants", direction: "push", migrated: 0, error: summary.applicants.error });
    await recordSyncTabState({ tab: "enrollments", direction: "push", migrated: 0, error: summary.enrollments.error });
  }

  return summary;
}

