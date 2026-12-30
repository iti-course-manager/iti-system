import path from "node:path";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  ALLOWED_COURSE_FILE_EXT_SET,
  instructorCanAccessCourse,
} from "@/lib/courseProfile";
import {
  COURSE_UPLOADS_DIR,
  findCourseOwningFileToken,
} from "@/lib/courseProfileStore";
import { getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { getObject } from "@/lib/server/storage";

const TOKEN_RE = /^[a-f0-9]{32}\.[a-z0-9]{2,5}$/;
const ALLOWED_ROLES = new Set(["admin", "system_admin", "instructor"]);

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const role = session.user.role;
  if (!ALLOWED_ROLES.has(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { token } = await context.params;
  if (!TOKEN_RE.test(token || "")) {
    return NextResponse.json({ error: "Invalid file token" }, { status: 400 });
  }

  const safeToken = path.basename(token);
  const ext = path.extname(safeToken).toLowerCase();
  if (!ALLOWED_COURSE_FILE_EXT_SET.has(ext)) {
    return NextResponse.json({ error: "Invalid file type" }, { status: 400 });
  }

  const ownerProfile = await findCourseOwningFileToken(safeToken);
  if (role === "instructor") {
    if (!ownerProfile) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const assignments = getAssignmentsForInstructor(
      await getInterviewAssignments().catch(() => []),
      session.user.email,
    );
    const hasAccess = instructorCanAccessCourse(
      ownerProfile.course,
      session.user.assignedRounds ?? [],
      assignments.map((a) => ({
        raw: a.course,
        normalized: normalizeCourseName(a.course) ?? undefined,
      })),
      (round) => normalizeCourseName(round),
    );
    if (!hasAccess) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  let data = await getObject(`courses/${safeToken}`);
  if (!data) {
    try {
      const { readFile } = await import("node:fs/promises");
      data = await readFile(path.join(COURSE_UPLOADS_DIR, safeToken));
    } catch {
      data = null;
    }
  }
  if (!data) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const matchedResource = ownerProfile?.resources.find((r) => r.token === safeToken);
  const rawDownloadName = matchedResource?.name || safeToken;
  const asciiFilename =
    rawDownloadName
      .replace(/[\r\n"\\/:*?<>|]/g, "_")
      .replace(/[^\x20-\x7E]/g, "_")
      .trim() || safeToken;
  const encodedFilename = encodeURIComponent(rawDownloadName.replace(/[\r\n]/g, ""));

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedFilename}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
