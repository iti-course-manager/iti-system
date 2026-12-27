/**
 * Course configuration: pure types, defaults, and validation.
 * Import-clean on purpose — client components import from here. All Sheets
 * IO lives in lib/courseConfigStore.ts (server-only: googleapis/node).
 */

export const COURSES_TAB = "Courses";

export type AssessmentMode = "manual_grading" | "exam";

export type CourseConfig = {
  /** Exact `Course to Enroll` value from the form; the round-tab link key. */
  course: string;
  /** Human-readable display name. */
  displayName: string;
  /** "TRUE" / "FALSE" text. Blank/FALSE = no interview gate. */
  interviewRequired: boolean;
  /** How interview/acceptance is assessed for this course. */
  assessmentMode: AssessmentMode;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  /** Soft-delete timestamp (sheet column H, optional for back-compat). */
  deletedAt?: string | null;
};

export const DEFAULT_COURSE_CONFIG: CourseConfig = {
  course: "",
  displayName: "",
  interviewRequired: false,
  assessmentMode: "manual_grading",
  active: true,
  createdAt: "",
  updatedAt: "",
};

export function normalizeAssessmentMode(value: unknown): AssessmentMode {
  const s = String(value ?? "").trim().toLowerCase();
  if (s === "exam" || s === "interview_exam" || s === "test") return "exam";
  return "manual_grading";
}

export type CourseConfigValidation =
  | { valid: true; config: CourseConfig }
  | { valid: false; error: string };

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
  if (s === "false" || s === "0" || s === "no" || s === "off") return false;
  return fallback;
}

/** Merges a partial/unknown input onto the defaults, rejecting bad values. */
export function validateCourseConfig(input: unknown): CourseConfigValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, error: "Invalid course config" };
  }
  const raw = input as Partial<Record<keyof CourseConfig, unknown>>;
  const course = String(raw.course ?? "").trim();
  if (!course) {
    return { valid: false, error: "Course is required" };
  }
  const displayNameRaw = String(raw.displayName ?? "").trim();
  const displayName = displayNameRaw || course;
  const interviewRequired = asBoolean(raw.interviewRequired, false);
  const assessmentMode = normalizeAssessmentMode(raw.assessmentMode);
  const active = asBoolean(raw.active, true);
  const createdAt = String(raw.createdAt ?? "").trim();
  const updatedAt = String(raw.updatedAt ?? "").trim();
  const deletedAt = String(raw.deletedAt ?? "").trim() || undefined;
  return {
    valid: true,
    config: {
      course, displayName, interviewRequired, assessmentMode, active, createdAt, updatedAt,
      ...(deletedAt ? { deletedAt } : {}),
    },
  };
}

/** Parses a sheet row into a CourseConfig, or null if the row is incomplete. */
export function parseCourseConfigRow(row: string[]): CourseConfig | null {
  const course = String(row[0] || "").trim();
  if (!course) return null;
  // Backward compat: old rows had no AssessmentMode column (A:F). New rows use A:G;
  // soft-delete column H (DeletedAt) is optional.
  const hasAssessmentMode = row.length >= 7;
  const assessmentMode = normalizeAssessmentMode(hasAssessmentMode ? row[3] : undefined);
  const deletedAt = String(row[7] || "").trim() || undefined;
  return {
    course,
    displayName: String(row[1] || course).trim(),
    interviewRequired: asBoolean(row[2], false),
    assessmentMode,
    active: asBoolean(hasAssessmentMode ? row[4] : row[3], true),
    createdAt: String(hasAssessmentMode ? row[5] : row[4] || "").trim(),
    updatedAt: String(hasAssessmentMode ? row[6] : row[5] || "").trim(),
    ...(deletedAt ? { deletedAt } : {}),
  };
}

/** Case/whitespace-insensitive key for course matching. */
export function courseConfigKey(course: string): string {
  return String(course ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Finds a course's config row (normalized name match), or null when unconfigured. */
export function findCourseConfig(
  configs: readonly CourseConfig[],
  course: string,
): CourseConfig | null {
  const key = courseConfigKey(course);
  if (!key) return null;
  return configs.find((c) => courseConfigKey(c.course) === key) ?? null;
}

/**
 * Interview gate policy for a course:
 * - Only an explicit Courses row with InterviewRequired = FALSE auto-accepts.
 * - Unknown/unconfigured courses keep the interview gate (previous behavior).
 */
export function isInterviewRequired(
  configs: readonly CourseConfig[],
  course: string,
): boolean {
  const config = findCourseConfig(configs, course);
  return config ? config.interviewRequired : true;
}
