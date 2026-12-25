import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getQueueSummary } from "@/lib/sheetsWriteQueue";

export const dynamic = "force-dynamic";

/**
 * Aggregate Sheets write-queue state for the dashboard sync chip.
 * Counts only — safe for every authenticated role.
 */
export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const payload = { success: true, summary: getQueueSummary() };
  const accept = request.headers.get("accept") || "";
  if (accept.includes("text/html") && !accept.includes("application/json")) {
    return new Response(
      `<!doctype html><meta charset="utf-8"><title>Queue summary</title><body style="font-family:system-ui;padding:24px;background:#111;color:#eee"><h3>/api/queue-summary</h3><pre>${JSON.stringify(payload, null, 2)}</pre></body>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(payload);
}
