import { NextResponse } from "next/server";
import { migrateAllFromSheetsToDb, syncAllFromDbToSheets } from "@/lib/db/migrate";

export const dynamic = "force-dynamic";

/**
 * Scheduled sync job — runs at 2:00 AM server time.
 *
 * Protected by CRON_SECRET: the caller must send
 * `Authorization: Bearer <CRON_SECRET>` or the `x-cron-secret` header.
 * Configure your external cron service (Vercel Cron, GitHub Actions, etc.)
 * to call this endpoint daily at 02:00.
 *
 * Flow: pull Sheets→DB, then push DB→Sheets. Any errors are logged and
 * returned but never throw — the job should always complete so the next
 * scheduled run isn't blocked.
 */
export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const provided =
    req.headers.get("authorization")?.replace("Bearer ", "") ||
    req.headers.get("x-cron-secret");

  if (!secret || !provided || provided !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Step 1: Pull Sheets → DB
    const pullSummary = await migrateAllFromSheetsToDb();
    const pullTotal = Object.values(pullSummary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pullErrors = Object.entries(pullSummary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    // Step 2: Push DB → Sheets
    const pushSummary = await syncAllFromDbToSheets();
    const pushTotal = Object.values(pushSummary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pushErrors = Object.entries(pushSummary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    const allErrors = [pullErrors, pushErrors].filter(Boolean).join("; ");
    return NextResponse.json({
      success: allErrors.length === 0,
      pulled: pullTotal,
      pushed: pushTotal,
      errors: allErrors || null,
      ranAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("Cron sync job failed:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Sync job failed.",
        ranAt: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
