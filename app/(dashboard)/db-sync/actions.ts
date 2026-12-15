"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  syncAllFromDbToSheets,
  migrateAllFromSheetsToDb,
} from "@/lib/db/migrate";
import { revalidatePath } from "next/cache";

export type SyncStatus = {
  ok: boolean;
  message: string;
  summary?: Record<string, { migrated: number; error?: string }>;
};

async function requireAdmin(): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (!session || !["admin", "system_admin"].includes(session.user.role)) {
    return { ok: false, error: "Unauthorized" };
  }
  return { ok: true };
}

/**
 * Push all DB collections to Google Sheets. Admin/system_admin only.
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
    const total = Object.values(summary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const errors = Object.entries(summary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");
    revalidatePath("/(dashboard)/db-sync");
    return {
      success: errors.length === 0,
      error: errors || undefined,
      summary: errors ? `${total} synced with errors` : `${total} synced`,
    };
  } catch (error: unknown) {
    console.error("Failed to push to Sheets:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to push to Sheets.",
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
    revalidatePath("/(dashboard)/db-sync");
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
 * Run the full sync job: pull Sheets→DB, then push DB→Sheets.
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
    // Step 1: Pull Sheets → DB
    const pullResult = await migrateAllFromSheetsToDb();
    const pullTotal = Object.values(pullResult).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pullErrors = Object.entries(pullResult)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    // Step 2: Push DB → Sheets
    const pushResult = await syncAllFromDbToSheets();
    const pushTotal = Object.values(pushResult).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pushErrors = Object.entries(pushResult)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    revalidatePath("/(dashboard)/db-sync");
    const allErrors = [pullErrors, pushErrors].filter(Boolean).join("; ");
    return {
      success: allErrors.length === 0,
      error: allErrors || undefined,
      summary: `Pulled ${pullTotal}, pushed ${pushTotal}${allErrors ? ` with errors: ${allErrors}` : ""}`,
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
    revalidatePath("/(dashboard)/db-sync");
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
