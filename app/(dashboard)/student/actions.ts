"use server";

import { getRequiredSession } from "@/lib/session";
import {
  filterRoundTabs,
  getMainSheetTabs,
  readCourseSheet,
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import {
  getStudentStatus,
  isAbsence,
  isTaskMissing,
  parseGradeScore,
} from "@/lib/classroomStatus";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import {
  buildStudentCareer,
  normalizeCareerPhone,
  type CareerApplication,
  type CareerEnrollment,
  type StudentCareer,
} from "@/lib/studentCareer";

export type StudentCareerResult =
  | { success: true; career: StudentCareer; found: boolean }
  | { success: false; error: string };

function lowered(headers: string[]): string[] {
  return headers.map((h) => String(h).toLowerCase().trim());
}

function findHeader(headers: string[], predicate: (h: string) => boolean): number {
  return lowered(headers).findIndex(predicate);
}

/**
 * Full 360° career for one student, joined across tabs by normalized phone.
 * Reads are batched per click through the existing cached readers (no write
 * quota involved). Scope is enforced here, never in the UI: staff only ever
 * receive rounds in their assignedRounds and applications inside their own
 * interview-assignment scope; contact columns only go to roles that may see
 * them in the tables (everyone except instructors).
 */
export async function getStudentCareerAction(rawPhone: string): Promise<StudentCareerResult> {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  const isStaff = role === "instructor" || role === "coordinator";
  const canViewContact = role !== "instructor";

  const phone = normalizeCareerPhone(rawPhone);
  if (!phone) return { success: false, error: "No phone number to look up." };

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) return { success: false, error: "Sheets are not configured." };

  const staffRounds = new Set(session.user.assignedRounds ?? []);
  const staffAssignments = isStaff
    ? getAssignmentsForInstructor(await getInterviewAssignments().catch(() => []), session.user.email || "")
    : [];

  let headers: string[];
  let regRows: string[][];
  let allTabs: string[];
  let finalized: Awaited<ReturnType<typeof getFinalizedRounds>>;
  try {
    [headers, regRows, allTabs, finalized] = await Promise.all([
      readRegistrationHeaders(sheetId),
      readMainRegistrationSheet(sheetId),
      getMainSheetTabs(),
      getFinalizedRounds(),
    ]);
  } catch (error) {
    console.error("Student career load failed:", error);
    return { success: false, error: "Failed to load student data." };
  }

  const finalizedNames = new Set(finalized.map((f) => f.round));
  const interviewCol = findHeader(headers, (h) => h === "interview");
  const roundCol = findHeader(headers, (h) => h === "round");
  const finalStatusCol = findHeader(headers, (h) => h.includes("final status"));
  const emailCol = findHeader(headers, (h) => h.includes("email") || h.includes("e-mail"));
  const nationalIdCol = findHeader(headers, (h) => h === "id" || h.includes("national"));
  const phoneCol = findHeader(headers, (h) => h.includes("phone"));

  const applications: CareerApplication[] = [];
  let displayName = "";
  regRows.forEach((row, index) => {
    const cell = row[phoneCol !== -1 ? phoneCol : 5] || "";
    if (normalizeCareerPhone(cell) !== phone) return;
    const course = normalizeCourseName(row[9] || "") || "Unknown";
    const university = String(row[6] || "").trim();
    const faculty = String(row[7] || "").trim();
    // Staff only see applications inside their own interview-assignment scope
    // (same predicate as the locked interviews view, across all assignments).
    if (isStaff && !inStaffScope(course, university, faculty, String(row[0] || ""))) {
      return;
    }
    const name = row[3] || row[2] || "Unknown";
    if (!displayName && name !== "Unknown") displayName = name;
    applications.push({
      rowNumber: index + 2,
      timestamp: row[0] || "",
      name,
      phone: cell,
      email: emailCol !== -1 ? String(row[emailCol] || "").trim() : "",
      nationalId: nationalIdCol !== -1 ? String(row[nationalIdCol] || "").trim() : "",
      university,
      faculty,
      course,
      interviewStatus: interviewCol !== -1 ? String(row[interviewCol] || "").trim() : "",
      round: roundCol !== -1 ? String(row[roundCol] || "").trim() : "",
      finalStatus: finalStatusCol !== -1 ? String(row[finalStatusCol] || "").trim() : "",
    });
  });

  function inStaffScope(course: string, university: string, faculty: string, timestamp: string): boolean {
    return staffAssignments.some((a) =>
      matchesInterviewFilters(
        { course, university, faculty, timestamp },
        {
          course: a.course,
          university: a.university || "All",
          faculty: a.faculty || "All",
          startDate: a.startDate,
          endDate: a.endDate,
        },
      ),
    );
  }

  // Round tabs are foreign keys — never rename-guarded here, just read.
  const roundTabs = filterRoundTabs(allTabs).filter((t) =>
    isAdmin ? true : staffRounds.has(t),
  );
  const enrollments: CareerEnrollment[] = [];
  await Promise.all(
    roundTabs.map(async (round) => {
      let rows: string[][];
      try {
        rows = await readCourseSheet(sheetId, `'${round}'!A:Z`);
      } catch {
        return;
      }
      if (rows.length === 0) return;
      const rh = rows[0].map((h) => String(h).toLowerCase().trim());
      const rPhoneCol = rh.findIndex((h) => h.includes("phone"));
      const days = rh.filter((h) => h.includes("day ") || h.includes("attendance day"));
      const tasks = rh.filter(
        (h) => h.includes("task ") || (h.includes("task") && /\d/.test(h)),
      );
      const dayStart = rh.findIndex((h) => h.includes("day 1") || h.includes("attendance day"));
      const bonusCol = rh.findIndex((h) => h.includes("bonus"));
      const projectCol = rh.findIndex((h) => h.includes("project"));
      const quizCol = rh.findIndex((h) => h.includes("quiz"));
      const totalCol = rh.findIndex((h) => h === "total");
      const statusCol = rh.findIndex((h) => h.includes("final status"));

      for (const row of rows.slice(1)) {
        const cell = row[rPhoneCol !== -1 ? rPhoneCol : 5] || "";
        if (normalizeCareerPhone(cell) !== phone) continue;
        const name = row[3] || row[2] || "Unknown";
        if (!displayName && name !== "Unknown") displayName = name;
        const attendance: Record<string, string> = {};
        let presentDays = 0;
        let absences = 0;
        days.forEach((day, i) => {
          const raw = dayStart !== -1 ? String(row[dayStart + i] || "") : "";
          const value = raw.trim().toLowerCase() === "attended" ? "Present" : raw;
          attendance[day] = value;
          if (value.trim().toLowerCase() === "present") presentDays++;
          if (isAbsence(value)) absences++;
        });
        const taskVals: Record<string, string> = {};
        let missingTasks = 0;
        tasks.forEach((task, i) => {
          const raw = dayStart !== -1 ? String(row[dayStart + days.length + i] || "") : "";
          taskVals[task] = raw;
          if (isTaskMissing(raw)) missingTasks++;
        });
        const projectGrade = projectCol !== -1 ? String(row[projectCol] || "") : "";
        const quizGrade = quizCol !== -1 ? String(row[quizCol] || "") : "";
        const settings = await getRoundSettings(round).catch(() => null);
        const status = getStudentStatus(
          {
            absences,
            missingTasks,
            quiz: parseGradeScore(quizGrade),
            project: parseGradeScore(projectGrade),
          },
          settings
            ? {
                maxAbsences: settings.maxAbsences,
                maxMissedTasks: settings.maxMissedTasks,
                quizMin: settings.quizMin,
                projectMin: settings.projectMin,
              }
            : undefined,
        );
        enrollments.push({
          round,
          course: normalizeCourseName(row[9] || "") || round,
          status,
          presentDays,
          totalDays: days.length,
          attendance,
          tasks: taskVals,
          projectGrade,
          quizGrade,
          bonusPoints: bonusCol !== -1 ? String(row[bonusCol] || "") : "",
          total: totalCol !== -1 ? String(row[totalCol] || "") : "",
          finalStatus: statusCol !== -1 ? String(row[statusCol] || "") : "",
          finalized: finalizedNames.has(round),
        });
      }
    }),
  );

  const career = buildStudentCareer({
    phone,
    displayName: displayName || phone,
    applications,
    enrollments,
    canViewContact,
  });
  return {
    success: true,
    career,
    found: applications.length + enrollments.length > 0,
  };
}
