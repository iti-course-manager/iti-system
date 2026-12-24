/**
 * Student portal data assembly (server-only usage; pure pieces testable).
 * Scoped STRICTLY to the caller's own identity (National ID + phone).
 * No PII for other students. Reuses lib/studentCareer pure matchers.
 * Contact columns shown are the student's OWN.
 */

import {
  filterRoundTabs,
  getMainSheetTabs,
  readCourseSheet,
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getInterviewAssignments, type InterviewAssignment } from "@/lib/interviewAssignments";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { getCertificatesForStudent } from "@/lib/certificateStore";
import { parseSheetDate } from "@/lib/dates";
import { computeEffectiveTotal, getStudentStatus, isAbsence, isTaskMissing, parseGradeScore } from "@/lib/classroomStatus";
import { computeWeightedTotal, DEFAULT_WEIGHTS } from "@/lib/grading";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import {
  buildStudentCareer,
  matchStudentCareer,
  normalizeCareerNationalId,
  normalizeCareerPhone,
  type CareerApplication,
  type CareerEnrollment,
  type StudentCareer,
} from "@/lib/studentCareer";
import type { StudentSession } from "@/lib/studentAuth";

export type Appointment = {
  course: string;
  startDate: string;
  endDate: string;
  university: string;
  faculty: string;
  /** "all" when unrestricted; no instructor emails (PII). */
  universityScope: string;
  facultyScope: string;
};

export type StudentPortalView = {
  career: StudentCareer;
  appointments: Appointment[];
  found: boolean;
};

function lowered(headers: string[]): string[] {
  return headers.map((h) => String(h ?? "").toLowerCase().trim());
}

function findHeader(headers: string[], predicate: (h: string) => boolean): number {
  return lowered(headers).findIndex(predicate);
}

/** Pure appointment filtering for one student's course/university/faculty/timestamp. */
export function appointmentsForStudent(
  assignments: InterviewAssignment[],
  student: { course: string; university: string; faculty: string; timestamp: string },
): Appointment[] {
  return assignments
    .filter((a) =>
      matchesInterviewFilters(
        { course: student.course, university: student.university, faculty: student.faculty, timestamp: student.timestamp },
        {
          course: a.course,
          university: a.universities.length > 0 ? a.universities : a.university || "All",
          faculty: a.faculties.length > 0 ? a.faculties : a.faculty || "All",
          startDate: a.startDate,
          endDate: a.endDate,
        },
      ),
    )
    .map((a) => ({
      course: a.course,
      startDate: a.startDate,
      endDate: a.endDate,
      university: student.university,
      faculty: student.faculty,
      universityScope: a.university || "all",
      facultyScope: a.faculty || "all",
    }))
    .sort((x, y) => {
      const dx = parseSheetDate(x.startDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const dy = parseSheetDate(y.startDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return dx !== dy ? dx - dy : x.startDate.localeCompare(y.startDate);
    });
}

export async function loadStudentPortal(session: StudentSession): Promise<StudentPortalView> {
  const phone = normalizeCareerPhone(session.phone);
  const nationalId = normalizeCareerNationalId(session.nationalId);

  const emptyCareer = buildStudentCareer({ nationalId, phone, displayName: session.name || "Student", applications: [], enrollments: [], canViewContact: true });
  if (!phone && !nationalId) return { career: emptyCareer, appointments: [], found: false };

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) throw new Error("Sheets are not configured.");

  const rowMatchesIdentity = (rowPhone: string, rowId: string): boolean => {
    const rid = normalizeCareerNationalId(rowId);
    // Phone-only legacy sessions must NEVER match rows carrying a National ID.
    if (nationalId === "" && rid !== "") return false;
    // Different 14-digit National ID on a shared phone must NEVER match.
    if (nationalId !== "" && rid !== "" && rid !== nationalId) return false;
    if (nationalId !== "" && rid === nationalId) return true;
    if (phone !== "" && normalizeCareerPhone(rowPhone) === phone) return true;
    return false;
  };

  const [headers, regRows, allTabs, finalized, assignments] = await Promise.all([
    readRegistrationHeaders(sheetId),
    readMainRegistrationSheet(sheetId),
    getMainSheetTabs().catch(() => [] as string[]),
    getFinalizedRounds().catch(() => [] as { round: string }[]),
    getInterviewAssignments().catch(() => [] as InterviewAssignment[]),
  ]);

  const finalizedMap = new Map(
    (finalized as { round: string; weights?: typeof DEFAULT_WEIGHTS | null }[]).map((f) => [
      f.round,
      f.weights ?? null,
    ]),
  );
  const finalizedNames = new Set(finalizedMap.keys());
  const interviewCol = findHeader(headers, (h) => h === "interview");
  const roundCol = findHeader(headers, (h) => h === "round");
  const finalStatusCol = findHeader(headers, (h) => h.includes("final status"));
  const emailCol = findHeader(headers, (h) => h.includes("email") || h.includes("e-mail"));
  const nationalIdCol = findHeader(headers, (h) => h === "id" || h.includes("national"));
  const phoneCol = findHeader(headers, (h) => h.includes("phone"));

  const applications: CareerApplication[] = [];

  regRows.forEach((row, index) => {
    const cell = row[phoneCol !== -1 ? phoneCol : 5] || "";
    const rowId = nationalIdCol !== -1 ? String(row[nationalIdCol] || "").trim() : "";
    if (!rowMatchesIdentity(cell, rowId)) return;
    const course = normalizeCourseName(row[9] || "") || "Unknown";
    const university = String(row[6] || "").trim();
    const faculty = String(row[7] || "").trim();
    const name = row[3] || row[2] || "Unknown";
    applications.push({
      rowNumber: index + 2,
      timestamp: row[0] || "",
      name,
      phone: cell,
      email: emailCol !== -1 ? String(row[emailCol] || "").trim() : "", // own data only; scrubbed by buildStudentCareer w/ canViewContact=true... we only ever read own
      nationalId: rowId,
      university,
      faculty,
      course,
      interviewStatus: interviewCol !== -1 ? String(row[interviewCol] || "").trim() : "",
      round: roundCol !== -1 ? String(row[roundCol] || "").trim() : "",
      finalStatus: finalStatusCol !== -1 ? String(row[finalStatusCol] || "").trim() : "",
    });
  });

  // Enrollments across rounds, scoped to self.
  const roundTabs = filterRoundTabs(allTabs);
  const enrollments: CareerEnrollment[] = [];
  await Promise.all(
    roundTabs.map(async (round) => {
      let rows: string[][];
      try { rows = await readCourseSheet(sheetId, `'${round}'!A:ZZ`); } catch { return; }
      if (rows.length === 0) return;
      const rh = rows[0].map((h) => String(h ?? "").toLowerCase().trim());
      const rPhoneCol = rh.findIndex((h) => h.includes("phone"));
      const rNationalIdCol = rh.findIndex((h) => h === "id" || h.includes("national"));
      const dayCols = rh
        .map((h, i) => (h.startsWith("day ") || h.includes("attendance day") ? { name: h, idx: i } : null))
        .filter((x): x is { name: string; idx: number } => x !== null);
      const taskCols = rh
        .map((h, i) => (!h.includes("source") && (h.includes("task ") || (h.includes("task") && /\d/.test(h))) ? { name: h, idx: i } : null))
        .filter((x): x is { name: string; idx: number } => x !== null);
      const bonusCol = rh.findIndex((h) => h.includes("bonus"));
      const projectCol = rh.findIndex((h) => h.includes("project"));
      const quizCol = rh.findIndex((h) => h === "quiz") !== -1
        ? rh.findIndex((h) => h === "quiz")
        : rh.findIndex((h) => h === "exam") !== -1
          ? rh.findIndex((h) => h === "exam")
          : rh.findIndex((h) => h.includes("quiz grade")) !== -1
            ? rh.findIndex((h) => h.includes("quiz grade"))
            : rh.findIndex((h) => h.includes("quiz") && !/^quiz \d+$/.test(h));
      const totalCol = rh.findIndex((h) => h === "total");
      const statusCol = rh.findIndex((h) => h.includes("final status"));

      for (const row of rows.slice(1)) {
        const cell = row[rPhoneCol !== -1 ? rPhoneCol : 5] || "";
        const rowId = rNationalIdCol !== -1 ? String(row[rNationalIdCol] || "").trim() : "";
        if (!rowMatchesIdentity(cell, rowId)) continue;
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
        const bonusNum = bonusCol !== -1 ? parseGradeScore(String(row[bonusCol] || "")) ?? 0 : 0;
        const parsedQuiz = parseGradeScore(quizGrade);
        const parsedProject = parseGradeScore(projectGrade);
        const roundWeights = finalizedMap.get(round) ?? DEFAULT_WEIGHTS;
        const computedTotal = computeWeightedTotal(
          { presentDays, taskSum, projectGrade: parsedProject ?? 0, examGrade: parsedQuiz ?? 0, bonus: bonusNum },
          roundWeights,
        );
        const settings = await getRoundSettings(round).catch(() => null);
        const effectiveTotal = computeEffectiveTotal(
          { quiz: parsedQuiz, project: parsedProject, total: computedTotal },
          settings
            ? {
                quizMin: settings.quizMin,
                projectMin: settings.projectMin,
                minTotal: settings.minTotal,
              }
            : { quizMin: 10, projectMin: 0, minTotal: 0 },
        );
        const status = getStudentStatus(
          { absences, missingTasks, quiz: parsedQuiz, project: parsedProject, total: effectiveTotal },
          settings
            ? { maxAbsences: settings.maxAbsences, maxMissedTasks: settings.maxMissedTasks, quizMin: settings.quizMin, projectMin: settings.projectMin, minTotal: settings.minTotal }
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
  const certificates = resolvedNationalId
    ? await getCertificatesForStudent(resolvedNationalId).catch(() => [])
    : [];

  const resolvedDisplayName =
    session.name ||
    match.applications.find((a) => a.name && a.name !== "Unknown")?.name ||
    match.phone ||
    phone ||
    "Student";

  const career = buildStudentCareer({
    nationalId: resolvedNationalId,
    phone: match.phone || phone,
    displayName: resolvedDisplayName,
    applications: match.applications,
    enrollments: match.enrollments,
    certificates,
    conflicts: match.conflicts,
    identityIncomplete: match.identityIncomplete,
    canViewContact: true, // student views own contact data
  });

  const seenSlots = new Set<string>();
  const appointments = career.applications
    .flatMap((app) =>
      appointmentsForStudent(assignments as InterviewAssignment[], {
        course: app.course === "Unknown" ? "" : app.course,
        university: app.university,
        faculty: app.faculty,
        timestamp: app.timestamp,
      }),
    )
    .filter((slot) => {
      const key = `${slot.course}::${slot.startDate}::${slot.endDate}::${slot.universityScope}::${slot.facultyScope}`;
      if (seenSlots.has(key)) return false;
      seenSlots.add(key);
      return true;
    });

  return { career, appointments, found: match.applications.length > 0 || match.enrollments.length > 0 };
}
