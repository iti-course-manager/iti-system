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
import { getInterviewAssignmentsFromSheets } from "@/lib/interviewAssignments";
import { fetchAllRoundSettings } from "@/lib/roundSettingsStore";
import { fetchCourseQuizzes } from "@/lib/courseQuizStore";
import { fetchExamAttempts } from "@/lib/examAttemptStore";
import { fetchAllCertificates } from "@/lib/certificateStore";
import { fetchActivity } from "@/lib/activityLogStore";
import {
  saveDb,
  getCollection,
  createInterviewAssignmentInDb,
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

  await saveDb();
  return summary;
}

/**
 * Bulk DB→Sheets overwrite is intentionally disabled: all live mutations
 * persist directly to Google Sheets, so blind overwrites would risk
 * clobbering concurrent sheet edits. Use `migrateAllFromSheetsToDb()` to
 * refresh the local mirror from Google Sheets.
 */
export async function syncAllFromDbToSheets(): Promise<MigrationSummary> {
  return {
    db_to_sheets: {
      migrated: 0,
      error:
        "Direct DB→Sheets bulk overwrite is disabled because all live writes persist directly to Google Sheets. Use Pull (Sheets→DB) to refresh the local mirror.",
    },
  };
}
