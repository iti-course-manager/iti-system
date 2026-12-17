/**
 * Pure types & helpers for editable Course Profiles (client-safe).
 * Server-side file & JSON persistence lives in lib/courseProfileStore.ts.
 */

export const MAX_COURSE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_FILES_PER_COURSE = 50;

export const ALLOWED_COURSE_FILE_EXTS = [
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".csv",
  ".txt",
  ".md",
  ".zip",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
] as const;

export const ALLOWED_COURSE_FILE_EXT_SET = new Set<string>(ALLOWED_COURSE_FILE_EXTS);

export const COURSE_PROFILE_LIMITS = {
  course: 120,
  displayName: 140,
  category: 80,
  durationHours: 60,
  description: 4000,
  syllabus: 12000,
  notes: 6000,
  resourceName: 140,
  resourceUrl: 1000,
} as const;

export type CourseResource = {
  id: string;
  name: string;
  kind: "file" | "link";
  url: string;
  token?: string;
  sizeBytes?: number;
  mimeType?: string;
  uploadedBy: string;
  uploadedAt: string;
};

export type CourseProfile = {
  /** Canonical course name (matches CourseConfig.course / normalized registration course). */
  course: string;
  displayName: string;
  category: string;
  durationHours: string;
  description: string;
  syllabus: string;
  notes: string;
  resources: CourseResource[];
  updatedAt: string;
  updatedBy: string;
};

export function emptyCourseProfile(course: string, displayName?: string): CourseProfile {
  return {
    course,
    displayName: displayName || course,
    category: "",
    durationHours: "",
    description: "",
    syllabus: "",
    notes: "",
    resources: [],
    updatedAt: "",
    updatedBy: "",
  };
}

/**
 * Strict course-to-round matcher. Avoids unbounded substring checks
 * (so "C" never matches "Cyber Security" and "Java" never matches "JavaScript").
 */
export function roundMatchesCourse(
  roundName: string,
  course: string,
  normalizedRoundCourse?: string,
): boolean {
  const r = String(roundName || "").toLowerCase().trim();
  const c = String(course || "").toLowerCase().trim();
  if (!r || !c) return false;
  if (r === c) return true;
  if (normalizedRoundCourse && normalizedRoundCourse.toLowerCase().trim() === c) return true;
  return (
    r.startsWith(`${c} `) ||
    r.startsWith(`${c}-`) ||
    r.startsWith(`${c}_`)
  );
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > COURSE_PROFILE_LIMITS.resourceUrl) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Removes control characters, bidi overrides, and path separators from filenames. */
export function sanitizeUploadDisplayName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? "file";
  const cleaned = base
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim();
  return (cleaned || "file").slice(0, COURSE_PROFILE_LIMITS.resourceName);
}

/** Verifies magic bytes for binary extensions to prevent renamed executables/HTML payloads. */
export function matchesMagicBytes(ext: string, buf: Buffer): boolean {
  if (ext === ".pdf") {
    return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (ext === ".png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === ".webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (ext === ".zip" || ext === ".docx" || ext === ".pptx" || ext === ".xlsx") {
    return (
      buf.length >= 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      ((buf[2] === 0x03 && buf[3] === 0x04) ||
        (buf[2] === 0x05 && buf[3] === 0x06) ||
        (buf[2] === 0x07 && buf[3] === 0x08))
    );
  }
  if (ext === ".doc" || ext === ".ppt" || ext === ".xls") {
    return (
      buf.length >= 8 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0
    );
  }
  // Plain text formats (.csv, .txt, .md): reject null bytes / binary garbage
  return !buf.subarray(0, Math.min(buf.length, 4096)).includes(0x00);
}

/** Pure instructor course-scope check using assigned classroom rounds + interview assignment courses. */
export function instructorCanAccessCourse(
  course: string,
  assignedRounds: readonly string[],
  assignmentCourses: readonly { raw: string; normalized?: string }[],
  normalizeRoundFn?: (round: string) => string | null | undefined,
): boolean {
  const c = course.trim().toLowerCase();
  if (!c) return false;
  if (
    assignedRounds.some((round) =>
      roundMatchesCourse(round, course, normalizeRoundFn?.(round) ?? undefined),
    )
  ) {
    return true;
  }
  return assignmentCourses.some((a) => {
    const raw = a.raw.trim().toLowerCase();
    const norm = (a.normalized ?? "").trim().toLowerCase();
    return raw === "" || raw === c || norm === c;
  });
}
