import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncAllFromDbToSheets } from "@/lib/db/migrate";

export const dynamic = "force-dynamic";

let syncInFlight = false;

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Scheduled sync job — runs at 2:00 AM server time.
 *
 * Protected by CRON_SECRET: the caller must send
 * `Authorization: Bearer <CRON_SECRET>` or the `x-cron-secret` header.
 */
export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const provided = bearer || (req.headers.get("x-cron-secret") || "").trim();

  if (!secret || !provided || !secretsMatch(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (syncInFlight) {
    return NextResponse.json({ success: false, error: "Sync already in progress." }, { status: 409 });
  }

  syncInFlight = true;
  try {
    // Nightly backup: DB (primary) → Sheets.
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
  } finally {
    syncInFlight = false;
  }
}
