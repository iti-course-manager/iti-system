import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getQueueSummary } from "@/lib/sheetsWriteQueue";

export const dynamic = "force-dynamic";

/**
 * Aggregate Sheets write-queue state for the dashboard sync chip.
 * Counts only — safe for every authenticated role.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ success: true, summary: getQueueSummary() });
}
