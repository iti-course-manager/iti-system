import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import {
  filterRoundTabs,
  getMainSheetTabs,
  readMainRegistrationSheet,
} from "@/lib/googleSheets";
import { getAllCourseConfigs } from "@/lib/courseConfigStore";
import { findCourseConfig } from "@/lib/courseConfig";
import { getAllCourseProfiles } from "@/lib/courseProfileStore";
import { instructorCanAccessCourse, roundMatchesCourse } from "@/lib/courseProfile";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { CoursesClient, type CourseDirectoryCard } from "./courses-client";

export default async function CoursesPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  const isInstructor = role === "instructor";
  if (!isAdmin && !isInstructor) {
    redirect(homePathForRole(role));
  }

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  const [configs, tabs, regRows, finalized, savedProfiles, allAssignments] = await Promise.all([
    getAllCourseConfigs().catch(() => []),
    sheetId ? getMainSheetTabs().catch(() => []) : Promise.resolve([]),
    isAdmin && sheetId ? readMainRegistrationSheet(sheetId).catch(() => []) : Promise.resolve([]),
    getFinalizedRounds().catch(() => []),
    getAllCourseProfiles(),
    isInstructor ? getInterviewAssignments().catch(() => []) : Promise.resolve([]),
  ]);

  const profileMap = new Map(savedProfiles.map((p) => [p.course.toLowerCase(), p]));
  const configMap = new Map(configs.map((c) => [c.course.toLowerCase(), c]));
  const finalizedSet = new Set(finalized.map((f) => f.round));
  const allRoundTabs = filterRoundTabs(tabs);

  const staffRounds = new Set(session.user.assignedRounds ?? []);
  const myAssignments = isInstructor
    ? getAssignmentsForInstructor(allAssignments, session.user.email || "")
    : [];

  // Discover canonical course set from saved profiles, CourseConfig, and (for admins) registrations.
  const courseNames = new Map<string, string>();
  for (const p of savedProfiles) courseNames.set(p.course.toLowerCase(), p.course);
  for (const c of configs) {
    if (!courseNames.has(c.course.toLowerCase())) {
      courseNames.set(c.course.toLowerCase(), c.course);
    }
  }

  const applicantCounts = new Map<string, number>();
  if (isAdmin) {
    for (const row of regRows) {
      const norm = normalizeCourseName(row[9] || "") || String(row[9] || "").trim();
      if (!norm) continue;
      const key = norm.toLowerCase();
      if (!courseNames.has(key)) courseNames.set(key, norm);
      applicantCounts.set(key, (applicantCounts.get(key) ?? 0) + 1);
    }
  } else {
    // Also discover courses directly from the instructor's assigned rounds / assignments
    for (const r of staffRounds) {
      const norm = normalizeCourseName(r);
      if (norm && !courseNames.has(norm.toLowerCase())) {
        courseNames.set(norm.toLowerCase(), norm);
      }
    }
    for (const a of myAssignments) {
      const norm = normalizeCourseName(a.course) || a.course.trim();
      if (norm && !courseNames.has(norm.toLowerCase())) {
        courseNames.set(norm.toLowerCase(), norm);
      }
    }
  }

  const assignmentCourses = myAssignments.map((a) => ({
    raw: a.course,
    normalized: normalizeCourseName(a.course) ?? undefined,
  }));
  const assignedRoundsList = Array.from(staffRounds);

  const cards: CourseDirectoryCard[] = Array.from(courseNames.entries())
    .filter(([, course]) =>
      isAdmin ||
      instructorCanAccessCourse(course, assignedRoundsList, assignmentCourses, (r) =>
        normalizeCourseName(r),
      ),
    )
    .map(([key, course]) => {
      const profile = profileMap.get(key);
      const cfg = configMap.get(key);
      const scopeTabs = isAdmin ? allRoundTabs : allRoundTabs.filter((t) => staffRounds.has(t));
      const matchedRounds = scopeTabs.filter((t) =>
        roundMatchesCourse(t, course, normalizeCourseName(t) ?? undefined),
      );
      const finalizedRounds = matchedRounds.filter((t) => finalizedSet.has(t)).length;
      const activeRounds = matchedRounds.length - finalizedRounds;
      const interviewCfg = findCourseConfig(configs, course);
      return {
        course,
        displayName: profile?.displayName || cfg?.displayName || course,
        category: profile?.category || "",
        durationHours: profile?.durationHours || "",
        description: profile?.description || "",
        resourceCount: profile?.resources?.length ?? 0,
        applicantCount: isAdmin ? (applicantCounts.get(key) ?? 0) : 0,
        totalRounds: matchedRounds.length,
        activeRounds,
        finalizedRounds,
        interviewRequired: interviewCfg ? interviewCfg.interviewRequired : null,
      };
    })
    .sort((a, b) => b.totalRounds - a.totalRounds || a.displayName.localeCompare(b.displayName));

  return (
    <DashboardShell role={role} name={session.user.name} title="Courses Directory">
      <CoursesClient courses={cards} canEdit={isAdmin} showApplicantCounts={isAdmin} />
    </DashboardShell>
  );
}
