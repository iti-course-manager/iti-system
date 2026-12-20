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
  computeEffectiveTotal,
  getStudentStatus,
  isAbsence,
  isTaskMissing,
  parseGradeScore,
} from "@/lib/classroomStatus";
import { computeWeightedTotal, DEFAULT_WEIGHTS } from "@/lib/grading";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { getCertificatesForStudent } from "@/lib/certificateStore";
import { signStudentProfileToken, verifyStudentProfileToken } from "@/lib/studentProfileToken";
import {
  buildStudentCareer,
  matchStudentCareer,
  normalizeCareerNationalId,
  normalizeCareerPhone,
  type CareerApplication,
  type CareerEnrollment,
  type StudentCareer,
} from "@/lib/studentCareer";

export type StudentCareerResult =
  | {
      success: true;
      career: StudentCareer;
      found: boolean;
      /** Server-derived permission flag; the UI never decides certificate rights. */
      canIssueCertificates: boolean;
      /** Opaque token for linking to `/students/[token]` without leaking PII. */
      profileToken?: string;
    }
  | { success: false; error: string };

function lowered(headers: string[]): string[] {
  return headers.map((h) => String(h).toLowerCase().trim());
}

function findHeader(headers: string[], predicate: (h: string) => boolean): number {
  return lowered(headers).findIndex(predicate);
}

/**
 * Full 360° career for one student. P3 identity key is the National ID; the
 * caller may pass that plus the phone from the row it clicked, and resolution
 * falls back to the phone when a legacy row has no ID yet.
 *
 * Reads are batched per click through the existing cached readers (no write
 * quota involved). Scope is enforced here, never in the UI: staff only ever
 * receive rounds in their assignedRounds and applications inside their own
 * interview-assignment scope; contact columns only go to roles that may see
 * them in the tables (admins and system admins).
 */
export async function getStudentCareerAction(
  rawPhone: string,
  rawNationalId?: string,
  rawProfileToken?: string,
): Promise<StudentCareerResult> {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  const isStaff = role === "instructor" || role === "coordinator";
  const canViewContact = isAdmin;

  let phone = isAdmin ? normalizeCareerPhone(rawPhone) : "";
  let nationalId = isAdmin ? normalizeCareerNationalId(rawNationalId) : "";
  if (rawProfileToken) {
    const verified = verifyStudentProfileToken(
      rawProfileToken,
      undefined,
      isAdmin ? undefined : (session.user.email || ""),
    );
    if (!verified) {
      return { success: false, error: "Invalid or expired student link." };
    }
    phone = verified.phone;
    nationalId = verified.nationalId;
  }
  if (!isAdmin && !rawProfileToken) {
    return { success: false, error: "Invalid or expired student link." };
  }
  if (!phone && !nationalId) {
    return { success: false, error: "No phone number or National ID to look up." };
  }

  const rowMatchesIdentity = (rowPhone: string, rowId: string): boolean => {
    if (phone !== "" && normalizeCareerPhone(rowPhone) === phone) return true;
    if (nationalId !== "" && normalizeCareerNationalId(rowId) === nationalId) return true;
    return false;
  };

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
    const rowId = nationalIdCol !== -1 ? String(row[nationalIdCol] || "").trim() : "";
    if (!rowMatchesIdentity(cell, rowId)) return;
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
      nationalId: rowId,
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
          university: a.universities.length > 0 ? a.universities : a.university || "All",
          faculty: a.faculties.length > 0 ? a.faculties : a.faculty || "All",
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
        rows = await readCourseSheet(sheetId, `'${round}'!A:ZZ`);
      } catch {
        return;
      }
      if (rows.length === 0) return;
      const rh = rows[0].map((h) => String(h).toLowerCase().trim());
      const rPhoneCol = rh.findIndex((h) => h.includes("phone"));
      const rNationalIdCol = rh.findIndex((h) => h === "id" || h.includes("national"));
      const dayCols = rh
        .map((h, i) => (h.includes("day ") || h.includes("attendance day") ? { name: h, idx: i } : null))
        .filter((x): x is { name: string; idx: number } => x !== null);
      const taskCols = rh
        .map((h, i) => (!h.includes("source") && (h.includes("task ") || (h.includes("task") && /\d/.test(h))) ? { name: h, idx: i } : null))
        .filter((x): x is { name: string; idx: number } => x !== null);
      const bonusCol = rh.findIndex((h) => h.includes("bonus"));
      const projectCol = rh.findIndex((h) => h.includes("project"));
      const quizCol = rh.findIndex(
        (h) => h === "quiz" || h === "exam" || (h.includes("quiz") && !/^quiz \d+$/.test(h)),
      );
      const totalCol = rh.findIndex((h) => h === "total");
      const statusCol = rh.findIndex((h) => h.includes("final status"));
      const settings = await getRoundSettings(round).catch(() => null);

      for (const row of rows.slice(1)) {
        const cell = row[rPhoneCol !== -1 ? rPhoneCol : 5] || "";
        const rowId = rNationalIdCol !== -1 ? String(row[rNationalIdCol] || "").trim() : "";
        if (!rowMatchesIdentity(cell, rowId)) continue;
        const name = row[3] || row[2] || "Unknown";
        if (!displayName && name !== "Unknown") displayName = name;
        const attendance: Record<string, string> = {};
        let presentDays = 0;
        let absences = 0;
        dayCols.forEach(({ name: day, idx }) => {
          const raw = String(row[idx] || "");
          const value = raw.trim().toLowerCase() === "attended" ? "Present" : raw;
          attendance[day] = value;
          if (value.trim().toLowerCase() === "present") presentDays++;
          if (isAbsence(value)) absences++;
        });
        const taskVals: Record<string, string> = {};
        let missingTasks = 0;
        let taskSum = 0;
        taskCols.forEach(({ name: task, idx }) => {
          const raw = String(row[idx] || "");
          taskVals[task] = raw;
          if (isTaskMissing(raw)) missingTasks++;
          const n = Number(raw.trim());
          if (Number.isFinite(n)) taskSum += n;
        });
        const projectGrade = projectCol !== -1 ? String(row[projectCol] || "") : "";
        const quizGrade = quizCol !== -1 ? String(row[quizCol] || "") : "";
        const parsedQuiz = parseGradeScore(quizGrade);
        const parsedProject = parseGradeScore(projectGrade);
        const bonusNum = bonusCol !== -1 ? parseGradeScore(String(row[bonusCol] || "")) ?? 0 : 0;
        const effectiveTotal = computeEffectiveTotal(
          {
            quiz: parsedQuiz,
            project: parsedProject,
            total: computeWeightedTotal(
              { presentDays, taskSum, projectGrade: parsedProject ?? 0, examGrade: parsedQuiz ?? 0, bonus: bonusNum },
              DEFAULT_WEIGHTS,
            ),
          },
          settings
            ? {
                quizMin: settings.quizMin,
                projectMin: settings.projectMin,
                minTotal: settings.minTotal,
              }
            : { quizMin: 10, projectMin: 0, minTotal: 0 },
        );
        const status = getStudentStatus(
          {
            absences,
            missingTasks,
            quiz: parsedQuiz,
            project: parsedProject,
            total: effectiveTotal,
          },
          settings
            ? {
                maxAbsences: settings.maxAbsences,
                maxMissedTasks: settings.maxMissedTasks,
                quizMin: settings.quizMin,
                projectMin: settings.projectMin,
                minTotal: settings.minTotal,
              }
            : undefined,
        );
        const appFinalForRound =
          applications.find((a) => a.round === round && a.finalStatus)?.finalStatus || "";
        enrollments.push({
          round,
          course: normalizeCourseName(row[9] || "") || round,
          status,
          presentDays,
          totalDays: dayCols.length,
          attendance,
          tasks: taskVals,
          projectGrade,
          quizGrade,
          bonusPoints: bonusCol !== -1 ? String(row[bonusCol] || "") : "",
          total: totalCol !== -1 ? String(row[totalCol] || "") : "",
          finalStatus: (statusCol !== -1 ? String(row[statusCol] || "") : "") || appFinalForRound,
          finalized: finalizedNames.has(round),
          nationalId: rowId,
          phone: cell,
        });
      }
    }),
  );

  const match = matchStudentCareer({ nationalId, phone, applications, enrollments });
  const resolvedNationalId = match.nationalId;
  const allCerts = resolvedNationalId
    ? await getCertificatesForStudent(resolvedNationalId).catch(() => [])
    : [];
  const certificates = isAdmin
    ? allCerts
    : allCerts.filter((c) => staffRounds.has(c.round));

  const career = buildStudentCareer({
    nationalId: resolvedNationalId,
    phone: match.phone || phone,
    displayName: displayName || (canViewContact ? (match.phone || phone) : "") || "Student",
    applications: match.applications,
    enrollments: match.enrollments,
    certificates,
    conflicts: match.conflicts,
    identityIncomplete: match.identityIncomplete,
    canViewContact,
  });
  const issuedProfileToken =
    match.applications.length + match.enrollments.length > 0
      ? signStudentProfileToken({
          nationalId: resolvedNationalId,
          phone: match.phone || phone,
          viewerEmail: isAdmin ? undefined : session.user.email,
        }) || undefined
      : undefined;

  return {
    success: true,
    career,
    found: match.applications.length + match.enrollments.length > 0,
    canIssueCertificates: isAdmin,
    profileToken: issuedProfileToken,
  };
}
