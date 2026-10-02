import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getJobStatus } from "@/lib/sheetsWriteQueue";

export const dynamic = "force-dynamic";

/** Poll endpoint for Sheets write-job progress: GET ?jobId=... */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
  }

  const status = getJobStatus(jobId);
  if (!status) {
    return NextResponse.json({ error: "Unknown or expired job" }, { status: 404 });
  }

  // Creator-or-admin only: job labels and creator emails are operational
  // info other roles must not enumerate. 404 (not 403) avoids confirming
  // a guessed job ID exists.
  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  if (!isAdmin && status.createdBy !== (session.user.email || "")) {
    return NextResponse.json({ error: "Unknown or expired job" }, { status: 404 });
  }

  // Non-admins see progress, not who else is writing.
  if (isAdmin) {
    return NextResponse.json({ success: true, job: status });
  }
  return NextResponse.json({
    success: true,
    job: {
      id: status.id,
      label: status.label,
      status: status.status,
      total: status.total,
      done: status.done,
      failed: status.failed,
      position: status.position,
      error: status.error,
      updatedAt: status.updatedAt,
    },
  });
}
