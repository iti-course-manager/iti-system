"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";
import { getRequiredSession } from "@/lib/session";
import {
  COURSE_PROFILE_LIMITS,
  isSafeHttpUrl,
  normalizeModules,
  normalizeOutcomes,
  type CourseModule,
  type CourseProfile,
} from "@/lib/courseProfile";
import {
  addCourseResource,
  removeCourseResource,
  saveCourseProfile,
} from "@/lib/courseProfileStore";
import {
  archiveCourseConfig,
  getCourseConfig,
  restoreCourseConfig,
  upsertCourseConfig,
} from "@/lib/courseConfigStore";
import { hasPermission } from "@/lib/permissions";

function isAdminRole(role: string): boolean {
  return role === "admin" || role === "system_admin";
}

function canEditCourses(session: { user: { role?: string | null; permissions?: string[] | null } }): boolean {
  return isAdminRole(String(session.user.role || "")) || hasPermission(session.user, "manage_courses");
}

export async function saveCourseProfileAction(input: {
  course: string;
  displayName?: string;
  category?: string;
  durationHours?: string;
  description?: string;
  syllabus?: string;
  notes?: string;
  outcomes?: string[];
  modules?: CourseModule[];
}): Promise<{ success: true; profile: CourseProfile } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can edit course profiles." };
  }
  const course = String(input.course || "").trim().slice(0, COURSE_PROFILE_LIMITS.course);
  if (!course) {
    return { success: false, error: "Course name is required." };
  }

  try {
    const profile = await saveCourseProfile({
      course,
      displayName: input.displayName,
      category: input.category,
      durationHours: input.durationHours,
      description: input.description,
      syllabus: input.syllabus,
      notes: input.notes,
      outcomes: input.outcomes !== undefined ? normalizeOutcomes(input.outcomes) : undefined,
      modules: input.modules !== undefined ? normalizeModules(input.modules) : undefined,
      updatedBy: session.user.email || session.user.name || "admin",
    });

    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Saved course profile: ${course}` }); } catch {}
    return { success: true, profile };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to save course profile.",
    };
  }
}

export async function addCourseLinkResourceAction(input: {
  course: string;
  name: string;
  url: string;
}): Promise<{ success: true; profile: CourseProfile } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can manage course resources." };
  }
  const course = String(input.course || "").trim().slice(0, COURSE_PROFILE_LIMITS.course);
  const name = String(input.name || "").trim().slice(0, COURSE_PROFILE_LIMITS.resourceName);
  const url = String(input.url || "").trim();

  if (!course || !name || !url) {
    return { success: false, error: "Course, resource name, and URL are required." };
  }
  if (!isSafeHttpUrl(url)) {
    return {
      success: false,
      error: `URL must start with http:// or https:// and be <= ${COURSE_PROFILE_LIMITS.resourceUrl} chars.`,
    };
  }

  try {
    const profile = await addCourseResource(
      course,
      {
        id: crypto.randomBytes(8).toString("hex"),
        name,
        kind: "link",
        url,
        uploadedBy: session.user.email || session.user.name || "admin",
        uploadedAt: new Date().toISOString(),
      },
      session.user.email || session.user.name || "admin",
    );

    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Added course resource link: ${course}` }); } catch {}
    return { success: true, profile };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to add resource link.",
    };
  }
}

export async function removeCourseResourceAction(input: {
  course: string;
  resourceId: string;
}): Promise<{ success: true; profile: CourseProfile } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can remove course resources." };
  }
  const course = String(input.course || "").trim().slice(0, COURSE_PROFILE_LIMITS.course);
  const resourceId = String(input.resourceId || "").trim();
  if (!course || !resourceId) {
    return { success: false, error: "Missing course or resource ID." };
  }

  try {
    const { profile } = await removeCourseResource(
      course,
      resourceId,
      session.user.email || session.user.name || "admin",
    );

    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Removed course resource: ${course} (${resourceId})` }); } catch {}
    return { success: true, profile };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to remove resource.",
    };
  }
}

/**
 * Toggles whether applicants to a course need an interview before allocation.
 * FALSE = auto-accept: an applicant with an empty Interview cell is treated as
 * Approved at allocation time (explicit Reject/Waitlist verdicts still block).
 */
export async function setCourseInterviewRequiredAction(input: {
  course: string;
  interviewRequired: boolean;
}): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can change interview requirements." };
  }
  const course = String(input.course || "").trim();
  if (!course) {
    return { success: false, error: "Course name is required." };
  }

  try {
    const existing = await getCourseConfig(course);
    await upsertCourseConfig({
      course,
      displayName: existing.displayName || course,
      interviewRequired: Boolean(input.interviewRequired),
      assessmentMode: existing.assessmentMode,
      active: existing.active,
      updatedBy: session.user.email || session.user.name || "admin",
    });

    revalidatePath("/courses");
    revalidatePath("/interviews");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Set course interview required: ${course}=${Boolean(input.interviewRequired)}` }); } catch {}
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update interview requirement.",
    };
  }
}

/** Sets per-course assessment mode: manual interviewer grading or exam. */
export async function setCourseAssessmentModeAction(input: {
  course: string;
  assessmentMode: "manual_grading" | "exam";
}): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can change assessment mode." };
  }
  const course = String(input.course || "").trim();
  if (!course) return { success: false, error: "Course name is required." };
  const assessmentMode = input.assessmentMode === "exam" ? "exam" : "manual_grading";

  try {
    const existing = await getCourseConfig(course);
    await upsertCourseConfig({
      course,
      displayName: existing.displayName || course,
      interviewRequired: existing.interviewRequired,
      assessmentMode,
      active: existing.active,
      updatedBy: session.user.email || session.user.name || "admin",
    });

    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    revalidatePath("/interviews");
    revalidatePath("/interviews/exam");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Set course assessment mode: ${course}=${assessmentMode}` }); } catch {}
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update assessment mode.",
    };
  }
}

/** Soft-delete (archive) a course config; profile/data are kept for restore. */
export async function archiveCourseConfigAction(input: { course: string }): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can archive courses." };
  }
  const course = String(input.course || "").trim();
  if (!course) return { success: false, error: "Course name is required." };
  try {
    const ok = await archiveCourseConfig(course);
    if (!ok) return { success: false, error: "Course not found." };
    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Archived course config: ${course}`, objectType: "course_config", objectId: course }); } catch {}
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to archive course." };
  }
}

/** Restore a soft-deleted course config. */
export async function restoreCourseConfigAction(input: { course: string }): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can restore courses." };
  }
  const course = String(input.course || "").trim();
  if (!course) return { success: false, error: "Course name is required." };
  try {
    const ok = await restoreCourseConfig(course);
    if (!ok) return { success: false, error: "Course not found." };
    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Restored course config: ${course}`, objectType: "course_config", objectId: course }); } catch {}
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to restore course." };
  }
}

/**
 * Save per-course admission settings. Advisory only — never blocks
 * Google-Form ingestion or duplicate-NID submissions in the DB.
 */
export async function setCourseAdmissionSettingsAction(input: {
  course: string;
  admission: {
    allowedUniversities?: string[];
    allowedFaculties?: string[];
    allowedAcademicYears?: number[];
    minAge?: number | null;
    maxAge?: number | null;
    registrationOpen?: boolean;
  };
}): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getRequiredSession();
  if (!canEditCourses(session)) {
    return { success: false, error: "Only admins and system admins can change admission settings." };
  }
  const course = String(input.course || "").trim();
  if (!course) return { success: false, error: "Course name is required." };
  try {
    const { normalizeAdmissionSettings } = await import("@/lib/courseConfig");
    const admission = normalizeAdmissionSettings(input.admission ?? {});
    const existing = await getCourseConfig(course);
    await upsertCourseConfig({
      course,
      displayName: existing.displayName || course,
      interviewRequired: existing.interviewRequired,
      assessmentMode: existing.assessmentMode,
      active: existing.active,
      admission,
      updatedBy: session.user.email || session.user.name || "admin",
    });
    revalidatePath("/courses");
    revalidatePath(`/courses/${encodeURIComponent(course)}`);
    revalidatePath("/interviews");
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "system-change",
        round: "",
        detail: `Updated admission settings: ${course} (registration ${admission.registrationOpen ? "open" : "paused"})`,
        objectType: "course_config",
        objectId: course,
        metadata: {
          registrationOpen: admission.registrationOpen,
          universities: admission.allowedUniversities.length,
          faculties: admission.allowedFaculties.length,
          years: admission.allowedAcademicYears.length,
        },
      });
    } catch {}
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update admission settings.",
    };
  }
}
