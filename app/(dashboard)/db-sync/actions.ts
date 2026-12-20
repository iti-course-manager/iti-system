"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { migrateAllFromSheetsToDb } from "@/lib/db/migrate";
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

  return {
    success: false,
    error:
      "Direct DB→Sheets bulk overwrite is disabled to prevent clobbering live Google Sheets data. Live mutations already write directly to Sheets.",
  };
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
    // Pull Sheets → DB mirror (all live writes already persist directly to Sheets).
    const pullResult = await migrateAllFromSheetsToDb();
    const pullTotal = Object.values(pullResult).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pullErrors = Object.entries(pullResult)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    revalidatePath("/db-sync");
    revalidatePath("/admin/settings");
    return {
      success: pullErrors.length === 0,
      error: pullErrors || undefined,
      summary: `Pulled ${pullTotal} records from Sheets${pullErrors ? ` with errors: ${pullErrors}` : ""}`,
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
