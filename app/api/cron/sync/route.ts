import { NextResponse } from "next/server";
import { syncAllFromDbToSheets } from "@/lib/db/migrate";

export const dynamic = "force-dynamic";

/**
 * Scheduled sync job — runs at 2:00 AM server time.
 *
 * Protected by CRON_SECRET: the caller must send
 * `Authorization: Bearer <CRON_SECRET>` or the `x-cron-secret` header.
 * Configure your external cron service (Vercel Cron, GitHub Actions, etc.)
 * to call this endpoint daily at 02:00.
 *
 * Flow: push DB → Sheets only, so the spreadsheet always matches the DB.
 * Any errors are logged and returned but never throw.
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
    // Push DB → Sheets only (spreadsheet matches the DB)
    const pushSummary = await syncAllFromDbToSheets();
    const pushTotal = Object.values(pushSummary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pushErrors = Object.entries(pushSummary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    return NextResponse.json({
      success: pushErrors.length === 0,
      pushed: pushTotal,
      errors: pushErrors || null,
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
