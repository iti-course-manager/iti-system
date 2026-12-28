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
import { getCourseProfile } from "@/lib/courseProfileStore";
import { instructorCanAccessCourse, roundMatchesCourse } from "@/lib/courseProfile";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { computeWeightedTotal } from "@/lib/grading";
import { buildGradeRoundData } from "@/lib/roundData";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_ADMISSION_SETTINGS, normalizeAdmissionSettings } from "@/lib/courseConfig";
import {
  CourseProfileClient,
  type CourseRoundDetail,
} from "./course-profile-client";

const ROUND_FETCH_BATCH_SIZE = 6;

export default async function CourseProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  const isInstructor = role === "instructor";
  if (!isAdmin && !isInstructor) {
    redirect(homePathForRole(role));
  }

  const { slug } = await params;
  let course = "";
  try {
    course = decodeURIComponent(slug || "").trim();
  } catch {
    redirect("/courses");
  }
  if (!course) redirect("/courses");

  if (isInstructor) {
    const assignments = getAssignmentsForInstructor(
      await getInterviewAssignments().catch(() => []),
      session.user.email || "",
    );
    const hasAccess = instructorCanAccessCourse(
      course,
      session.user.assignedRounds ?? [],
      assignments.map((a) => ({
        raw: a.course,
        normalized: normalizeCourseName(a.course) ?? undefined,
      })),
      (r) => normalizeCourseName(r),
    );
    if (!hasAccess) {
      redirect("/courses");
    }
  }

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  const [allConfigs, tabs, regRows, finalized, rawProfile] = await Promise.all([
    getAllCourseConfigs().catch(() => []),
    sheetId ? getMainSheetTabs().catch(() => []) : Promise.resolve([]),
    isAdmin && sheetId ? readMainRegistrationSheet(sheetId).catch(() => []) : Promise.resolve([]),
    getFinalizedRounds().catch(() => []),
    getCourseProfile(course),
  ]);

  const config =
    allConfigs.find((c) => c.course.trim().toLowerCase() === course.toLowerCase()) ?? null;

  const profile = {
    ...rawProfile,
    displayName: rawProfile.displayName || config?.displayName || course,
    // Scrub admin-only internal notes and uploader emails for instructors
    notes: isAdmin ? rawProfile.notes : "",
    updatedBy: isAdmin ? rawProfile.updatedBy : "",
    resources: isAdmin
      ? rawProfile.resources
      : rawProfile.resources.map((r) => ({ ...r, uploadedBy: "" })),
  };

  const finalizedMap = new Map(finalized.map((f) => [f.round, f]));
  const roundTabs = filterRoundTabs(tabs).filter((t) =>
    roundMatchesCourse(t, course, normalizeCourseName(t) ?? undefined),
  );

  // Instructors only see their assigned rounds inside a course profile.
  const staffRounds = new Set(session.user.assignedRounds ?? []);
  const visibleRoundTabs = isAdmin
    ? roundTabs
    : roundTabs.filter((t) => staffRounds.has(t));

  // Pre-warm RoundSettings once before batching round reads
  if (visibleRoundTabs.length > 0) {
    await getRoundSettings(visibleRoundTabs[0]).catch(() => undefined);
  }

  const rounds: CourseRoundDetail[] = [];
  if (sheetId) {
    for (let i = 0; i < visibleRoundTabs.length; i += ROUND_FETCH_BATCH_SIZE) {
      const batch = visibleRoundTabs.slice(i, i + ROUND_FETCH_BATCH_SIZE);
      const batchDetails = await Promise.all(
        batch.map(async (roundName): Promise<CourseRoundDetail> => {
          const fin = finalizedMap.get(roundName);
          try {
            const roundRules = await getRoundSettings(roundName).catch(() => undefined);
            const { students } = await buildGradeRoundData(
              sheetId,
              roundName,
              DEFAULT_SETTINGS,
              roundRules,
            );
            const passCount = students.filter((s) => s.status === "Pass").length;
            const disqualifiedCount = students.filter((s) => s.status === "Disqualified").length;
            const activeCount = students.length - passCount - disqualifiedCount;
            return {
              round: roundName,
              finalized: Boolean(fin),
              finalizedAt: fin?.finalizedAt || "",
              totalStudents: students.length,
              passCount,
              activeCount,
              disqualifiedCount,
              students: students.map((s) => ({
                name: s.name,
                phone: isAdmin ? s.phone : "",
                presentDays: s.presentDays,
                taskSum: s.taskSum,
                projectGrade: s.projectGrade,
                examGrade: s.examGrade,
                bonus: s.bonus,
                total: fin?.weights ? computeWeightedTotal(s, fin.weights) : s.totalScore,
                status: s.status ?? (s.isDisqualified ? "Disqualified" : "Active"),
              })),
            };
          } catch {
            return {
              round: roundName,
              finalized: Boolean(fin),
              finalizedAt: fin?.finalizedAt || "",
              totalStudents: 0,
              passCount: 0,
              activeCount: 0,
              disqualifiedCount: 0,
              students: [],
            };
          }
        }),
      );
      rounds.push(...batchDetails);
    }
  }

  const totalApplicants = isAdmin
    ? regRows.filter((row) => {
        const norm = (normalizeCourseName(row[9] || "") || String(row[9] || "").trim()).toLowerCase();
        return norm === course.toLowerCase();
      }).length
    : 0;

  return (
    <DashboardShell
      role={role}
      name={session.user.name}
      title={`${profile.displayName} — Course Profile`}
    >
      <CourseProfileClient
        initialProfile={profile}
        rounds={rounds}
        totalApplicants={totalApplicants}
        courseConfig={{
          interviewRequired: config?.interviewRequired ?? true,
          assessmentMode: config?.assessmentMode ?? "manual_grading",
          admission: config?.admission
            ? normalizeAdmissionSettings(config.admission)
            : { ...DEFAULT_ADMISSION_SETTINGS },
        }}
        canEdit={isAdmin || hasPermission(session.user, "manage_courses")}
        showApplicants={isAdmin}
        viewerName={session.user.name || session.user.email || role}
      />
    </DashboardShell>
  );
}
