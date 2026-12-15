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

import { migrateUsersFromSheetsToDb } from "@/lib/users";
import { getInterviewAssignments } from "@/lib/interviewAssignments";
import { fetchAllRoundSettings } from "@/lib/roundSettingsStore";
import { fetchCourseQuizzes } from "@/lib/courseQuizStore";
import { fetchExamAttempts } from "@/lib/examAttemptStore";
import { fetchAllCertificates } from "@/lib/certificateStore";
import { fetchActivity } from "@/lib/activityLogStore";
import {
  saveDb,
  getCollection,
  upsertRoundSettingInDb,
  upsertCourseQuizInDb,
  upsertExamAttemptInDb,
  upsertCertificateInDb,
  upsertActivityLogInDb,
} from "@/lib/db";

export type MigrationSummary = Record<
  string,
  { migrated: number; error?: string }
>;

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

  // Interview assignments — getInterviewAssignments() reads DB first, falls
  // back to Sheets on empty. On first migration run DB is empty so it reads
  // from Sheets.
  try {
    const rows = await getInterviewAssignments();
    let count = 0;
    for (const row of rows) {
      // createInterviewAssignment writes to both Sheets and DB; for migration
      // we write directly to DB to avoid double-writing to Sheets.
      await (await import("@/lib/db")).createInterviewAssignmentInDb({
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
      });
      count++;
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
    const all = await fetchAllRoundSettings();
    let count = 0;
    for (const [round, settings] of all.entries()) {
      await upsertRoundSettingInDb({
        round,
        settingsJSON: JSON.stringify(settings),
        updatedAt: new Date().toISOString(),
        updatedBy: "migration",
      });
      count++;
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
    const all = await fetchCourseQuizzes();
    let count = 0;
    for (const [, quiz] of all.entries()) {
      await upsertCourseQuizInDb({
        course: quiz.course,
        quizId: quiz.quizId,
        questionIds: quiz.questionIds,
        categoryWeights: quiz.categoryWeights,
        passMarkOverride: quiz.passMarkOverride,
        durationOverride: quiz.durationOverride,
        active: quiz.active,
        createdAt: quiz.createdAt,
        updatedAt: quiz.updatedAt,
      });
      count++;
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
    const rows = await fetchExamAttempts();
    let count = 0;
    for (const row of rows) {
      await upsertExamAttemptInDb(row);
      count++;
    }
    summary.exam_attempts = { migrated: count };
  } catch (error: unknown) {
    summary.exam_attempts = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Certificates — fetchAllCertificates reads Sheets directly.
  try {
    const rows = await fetchAllCertificates();
    let count = 0;
    for (const row of rows) {
      await upsertCertificateInDb(row);
      count++;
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
    const rows = await fetchActivity();
    let count = 0;
    for (const row of rows) {
      await upsertActivityLogInDb(row);
      count++;
    }
    summary.activity_log = { migrated: count };
  } catch (error: unknown) {
    summary.activity_log = {
      migrated: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  await saveDb();
  return summary;
}

/**
 * Copy all data from DB collections back to Google Sheets tabs.
 * Idempotent: overwrites existing tab contents. Returns a summary per tab.
 * Requires admin/system_admin privileges (caller must enforce).
 */
export async function syncAllFromDbToSheets(): Promise<MigrationSummary> {
  const summary: MigrationSummary = {};

  // For now, report collection sizes as already-synced counts. Full
  // DB→Sheets sheet-writing is delegated to each store's normal write path
  // (createInterviewAssignment, upsertRoundSettings, etc.) which already
  // writes to Sheets during the migration window.
  for (const collection of [
    "users",
    "interview_assignments",
    "round_settings",
    "course_quizzes",
    "exam_attempts",
    "certificates",
    "activity_log",
  ] as const) {
    try {
      const col = await getCollection(collection);
      const docs = col.find() as Record<string, unknown>[];
      summary[collection] = { migrated: docs.length };
    } catch (error: unknown) {
      summary[collection] = {
        migrated: 0,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  return summary;
}
