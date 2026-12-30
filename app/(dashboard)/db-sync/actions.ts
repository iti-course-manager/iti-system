"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { migrateAllFromSheetsToDb, syncAllFromDbToSheets, syncSheetsSourceToDb } from "@/lib/db/migrate";
import { revalidatePath } from "next/cache";
import { getCollection } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled } from "@/lib/server/db/documentStore";
import { logActivity } from "@/lib/activityLogStore";

export type SyncStatus = {
  ok: boolean;
  message: string;
  summary?: Record<string, { migrated: number; error?: string }>;
};

async function requireAdmin(): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "system_admin") {
    return { ok: false, error: "Unauthorized" };
  }
  return { ok: true, email: session.user.email || "" };
}

/**
 * Back up the DB (primary store) to Google Sheets. Admin/system_admin only.
 * Overwrites the backup tabs with current DB contents.
 */
export async function pushToSheetsAction(): Promise<{
  success: boolean;
  error?: string;
  summary?: string;
}> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  try {
    const summary = await syncAllFromDbToSheets();
    const total = Object.values(summary).reduce((s, c) => s + c.migrated, 0);
    const errors = Object.entries(summary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");
    revalidatePath("/db-sync");
    revalidatePath("/admin/settings");
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `DB sync: pushed DB->Sheets (${total} records${errors ? ", with errors" : ""})` }); } catch {}
    return {
      success: errors.length === 0,
      error: errors || undefined,
      summary: errors ? `${total} records backed up with errors` : `${total} records backed up`,
    };
  } catch (error: unknown) {
    console.error("Failed to push DB to Sheets:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to back up DB to Sheets.",
    };
  }
}

/**
 * Pull all data from Google Sheets into the DB. Admin/system_admin only.
 */
export async function pullFromSheetsAction(): Promise<{
  success: boolean;
  error?: string;
  summary?: string;
}> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  try {
    const summary = await migrateAllFromSheetsToDb();
    const total = Object.values(summary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const errors = Object.entries(summary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");
    revalidatePath("/db-sync");
    revalidatePath("/admin/settings");
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `DB sync: pulled Sheets->DB (${total} records${errors ? ", with errors" : ""})` }); } catch {}
    return {
      success: errors.length === 0,
      error: errors || undefined,
      summary: errors ? `${total} migrated with errors` : `${total} migrated`,
    };
  } catch (error: unknown) {
    console.error("Failed to pull from Sheets:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to pull from Sheets.",
    };
  }
}

/**
 * Run the full sync job: back up DB → Sheets (the nightly backup).
 * Admin/system_admin only.
 */
export async function runSyncJobAction(): Promise<{
  success: boolean;
  error?: string;
  summary?: string;
}> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  try {
    // Pull Sheets-source intake first (Google Form submissions / round tabs),
    // then back up DB-primary data to Sheets.
    const pullResult = await syncSheetsSourceToDb();
    const pullErrors = Object.entries(pullResult)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    const pushResult = await syncAllFromDbToSheets();
    const pushTotal = Object.values(pushResult).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pushErrors = Object.entries(pushResult)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    const errors = [pullErrors ? `pull: ${pullErrors}` : "", pushErrors ? `push: ${pushErrors}` : ""]
      .filter(Boolean)
      .join("; ");

    revalidatePath("/db-sync");
    revalidatePath("/admin/settings");
    try {
      await logActivity({
        actor: gate.email,
        action: "system-change",
        round: "",
        detail: `DB sync: pull Sheets-source intake + backup DB->Sheets (${pushTotal} records${errors ? ", with errors" : ""})`,
      });
    } catch {}
    return {
      success: errors.length === 0,
      error: errors || undefined,
      summary: `Pulled form/round intake from Sheets, then backed up ${pushTotal} records to Sheets${errors ? ` with errors: ${errors}` : ""}`,
    };
  } catch (error: unknown) {
    console.error("Failed to run sync job:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to run sync job.",
    };
  }
}

/**
 * One-time migration: pull all data from Google Sheets into the DB.
 * Admin/system_admin only.
 */
export async function migrateFromSheetsAction(): Promise<{
  success: boolean;
  error?: string;
  summary?: string;
}> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  try {
    const summary = await migrateAllFromSheetsToDb();
    const total = Object.values(summary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const errors = Object.entries(summary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");
    revalidatePath("/db-sync");
    revalidatePath("/admin/settings");
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `DB sync: migrated Sheets->DB (${total} records${errors ? ", with errors" : ""})` }); } catch {}
    return {
      success: errors.length === 0,
      error: errors || undefined,
      summary: errors ? `${total} migrated with errors` : `${total} migrated`,
    };
  } catch (error: unknown) {
    console.error("Failed to migrate from Sheets:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to migrate from Sheets.",
    };
  }
}


/**
 * Download a JSON backup of all DB collections. System admin only.
 */
export async function exportDbBackupAction(): Promise<{
  success: boolean;
  error?: string;
  data?: Record<string, unknown[]>;
  exportedAt?: string;
}> {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "system_admin") {
    return { success: false, error: "Unauthorized" };
  }
  const collections = [
    "users","applicants","enrollments","interview_assignments","round_settings",
    "finalized_rounds","activity_log","quiz_definitions","quiz_sections","quiz_questions",
    "quiz_variants","course_quizzes","exam_attempts","certificates","course_configs",
    "manual_tasks","announcements","announcement_reads","chat_channels","chat_messages","chat_reads",
    "sync_metadata","notification_logs","exam_appeals","sync_tab_state","exam_runtimes",
    "role_definitions","site_settings","notifications","notification_prefs",
    "chat_channel_members","chat_reactions","mobile_tokens","sync_jobs","course_profiles",
  ];
  const REDACTED_KEYS = new Set(["passwordHash", "resetToken", "tokenExpiry", "tokenHash"]);
  const data: Record<string, unknown[]> = {};
  try {
    for (const name of collections) {
      try {
        const rawRows = pgDocumentsEnabled()
          ? await listDocuments(name)
          : ((await getCollection(name)).find() as Record<string, unknown>[]);
        const rows = rawRows.map((row) => {
          const clean = { ...row } as Record<string, unknown>;
          delete clean.$loki;
          delete clean.meta;
          for (const secretKey of REDACTED_KEYS) {
            if (secretKey in clean) clean[secretKey] = "[REDACTED]";
          }
          return clean;
        });
        data[name] = rows;
      } catch {
        data[name] = [];
      }
    }
    try { await logActivity({ actor: session.user.email || "", action: "download", round: "", detail: "Downloaded full DB JSON backup" }); } catch {}
    return { success: true, data, exportedAt: new Date().toISOString() };
  } catch (error: unknown) {
    console.error("Failed to export DB backup:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to export DB backup." };
  }
}
