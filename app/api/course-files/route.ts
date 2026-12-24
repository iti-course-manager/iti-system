import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  ALLOWED_COURSE_FILE_EXT_SET,
  COURSE_PROFILE_LIMITS,
  matchesMagicBytes,
  MAX_COURSE_FILE_BYTES,
  sanitizeUploadDisplayName,
} from "@/lib/courseProfile";
import {
  addCourseResource,
  COURSE_UPLOADS_DIR,
  removeCourseResource,
} from "@/lib/courseProfileStore";

const ALLOWED_ROLES = new Set(["admin", "system_admin"]);
const MAX_REQUEST_BYTES = MAX_COURSE_FILE_BYTES + 1024 * 1024; // 16 MB multipart envelope cap

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ success: false, error: "Request body exceeds 15 MB limit." }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ success: false, error: "Malformed upload request." }, { status: 400 });
  }

  const course = String(form.get("course") || "").trim().slice(0, COURSE_PROFILE_LIMITS.course);
  const file = form.get("file");

  if (!course) {
    return NextResponse.json({ success: false, error: "Course name is required." }, { status: 400 });
  }
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ success: false, error: "No file uploaded." }, { status: 400 });
  }
  if (file.size > MAX_COURSE_FILE_BYTES) {
    return NextResponse.json({ success: false, error: "File exceeds 15 MB limit." }, { status: 400 });
  }

  const displayName = sanitizeUploadDisplayName(file.name || "file");
  const ext = path.extname(displayName).toLowerCase();
  if (!ALLOWED_COURSE_FILE_EXT_SET.has(ext)) {
    return NextResponse.json(
      { success: false, error: `File type "${ext || "unknown"}" is not permitted.` },
      { status: 400 },
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > MAX_COURSE_FILE_BYTES) {
    return NextResponse.json({ success: false, error: "File exceeds 15 MB limit." }, { status: 400 });
  }
  if (!matchesMagicBytes(ext, buf)) {
    return NextResponse.json(
      { success: false, error: `File contents do not match the "${ext}" extension.` },
      { status: 400 },
    );
  }

  const token = `${crypto.randomBytes(16).toString("hex")}${ext}`;
  const targetPath = path.join(COURSE_UPLOADS_DIR, token);
  await fsp.mkdir(COURSE_UPLOADS_DIR, { recursive: true });
  await fsp.writeFile(targetPath, buf);

  const resource = {
    id: crypto.randomBytes(8).toString("hex"),
    name: displayName,
    kind: "file" as const,
    url: `/api/course-files/${token}`,
    token,
    sizeBytes: buf.length,
    mimeType: "application/octet-stream",
    uploadedBy: session.user.email,
    uploadedAt: new Date().toISOString(),
  };

  try {
    const profile = await addCourseResource(course, resource, session.user.email);
    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    return NextResponse.json({ success: true, resource, profile });
  } catch (err) {
    try {
      if (fs.existsSync(targetPath)) await fsp.unlink(targetPath);
    } catch {
      // Ignore rollback cleanup failure
    }
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to save file metadata." },
      { status: 400 },
    );
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { course?: string; resourceId?: string };
  const course = String(body.course || "").trim();
  const resourceId = String(body.resourceId || "").trim();
  if (!course || !resourceId) {
    return NextResponse.json({ success: false, error: "Missing course or resourceId." }, { status: 400 });
  }

  try {
    const { profile } = await removeCourseResource(course, resourceId, session.user.email);
    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    return NextResponse.json({ success: true, profile });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to remove resource." },
      { status: 500 },
    );
  }
}
