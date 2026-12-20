import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import {
  readMainRegistrationSheet,
  readRegistrationHeaders,
  getMainSheetTabs,
  readCourseSheet,
} from "@/lib/googleSheets";
import { filterRoundTabs } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import type { RoundSettings } from "@/lib/roundSettings";
import { getAllCertificates } from "@/lib/certificateStore";
import { buildStudentCareers, normalizeCareerPhone, normalizeCareerNationalId } from "@/lib/studentCareer";
import { computeEffectiveTotal, getStudentStatus, isAbsence, isTaskMissing, parseGradeScore } from "@/lib/classroomStatus";
import { computeWeightedTotal, DEFAULT_WEIGHTS } from "@/lib/grading";
import { MonitorTable } from "./monitor-table";

type RawApplication = {
  rowNumber: number;
  timestamp: string;
  name: string;
  phone: string;
  email: string;
  nationalId: string;
  university: string;
  faculty: string;
  course: string;
  interviewStatus: string;
  round: string;
  finalStatus: string;
};

type RawEnrollment = {
  round: string;
  course: string;
  status: string;
  presentDays: number;
  totalDays: number;
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  projectGrade: string;
  quizGrade: string;
  bonusPoints: string;
  total: string;
  finalStatus: string;
  finalized: boolean;
  nationalId: string;
  phone: string;
};

function parseApplicationRow(
  headers: string[],
  row: string[],
  index: number,
): RawApplication | null {
  const lower = headers.map((h) => String(h ?? "").toLowerCase().trim());
  const find = (pred: (h: string) => boolean) => lower.findIndex(pred);
  const nameCol = find((h) => h.includes("name"));
  const phoneCol = find((h) => h.includes("phone") || h.includes("mobile"));
  const emailCol = find((h) => h.includes("email") || h.includes("e-mail"));
  const idCol = find((h) => h === "id" || h.includes("national"));
  const uniCol = find((h) => h.includes("university"));
  const facCol = find((h) => h.includes("faculty"));
  const courseCol = find((h) => h.includes("course") || h.includes("track"));
  const interviewCol = find((h) => h === "interview");
  const roundCol = find((h) => h === "round");
  const finalStatusCol = find((h) => h.includes("final status"));

  const cell = (idx: number) => (idx !== -1 ? String(row[idx] ?? "") : "");
  const name = cell(nameCol !== -1 ? nameCol : 3) || cell(2) || "Unknown";
  return {
    rowNumber: index + 2,
    timestamp: cell(0),
    name,
    phone: cell(phoneCol !== -1 ? phoneCol : 5),
    email: cell(emailCol !== -1 ? emailCol : -1),
    nationalId: cell(idCol !== -1 ? idCol : -1),
    university: cell(uniCol !== -1 ? uniCol : 6),
    faculty: cell(facCol !== -1 ? facCol : 7),
    course: cell(courseCol !== -1 ? courseCol : 9) || "Unknown",
    interviewStatus: cell(interviewCol !== -1 ? interviewCol : -1),
    round: cell(roundCol !== -1 ? roundCol : -1),
    finalStatus: cell(finalStatusCol !== -1 ? finalStatusCol : -1),
  };
}

function parseRoundEnrollmentRow(
  round: string,
  headers: string[],
  row: string[],
  roundSettings?: RoundSettings | null,
): RawEnrollment | null {
  const lower = headers.map((h) => String(h ?? "").toLowerCase().trim());
  const find = (pred: (h: string) => boolean) => lower.findIndex(pred);
  const phoneCol = find((h) => h.includes("phone") || h.includes("mobile"));
  const idCol = find((h) => h === "id" || h.includes("national"));
  const courseCol = find((h) => h.includes("course") || h.includes("track"));
  const statusCol = find((h) => h === "status" || h === "classroom status" || h === "course status");
  const finalStatusCol = find((h) => h.includes("final status"));
  const projectCol = find((h) => h.includes("project"));
  const quizCol = find((h) => h === "quiz") !== -1
    ? find((h) => h === "quiz")
    : find((h) => h === "exam") !== -1
      ? find((h) => h === "exam")
      : find((h) => h.includes("quiz grade")) !== -1
        ? find((h) => h.includes("quiz grade"))
        : find((h) => h.includes("quiz") && !/^quiz \d+$/.test(h));
  const bonusCol = find((h) => h.includes("bonus"));
  const totalCol = find((h) => h === "total");
  const dayCols = lower
    .map((h, i) => (h.startsWith("day ") || h.includes("attendance day") ? { name: h, idx: i } : null))
    .filter((x): x is { name: string; idx: number } => x !== null);
  const taskCols = lower
    .map((h, i) => (!h.includes("source") && (h.includes("task ") || (h.includes("task") && /\d/.test(h))) ? { name: h, idx: i } : null))
    .filter((x): x is { name: string; idx: number } => x !== null);

  const cell = (idx: number) => (idx !== -1 ? String(row[idx] ?? "") : "");
  const phone = cell(phoneCol !== -1 ? phoneCol : 5);
  const nationalId = cell(idCol !== -1 ? idCol : -1);

  const attendance: Record<string, string> = {};
  let presentDays = 0;
  let absences = 0;
  dayCols.forEach(({ name: day, idx }) => {
    const raw = String(row[idx] ?? "");
    const value = raw.trim().toLowerCase() === "attended" ? "Present" : raw;
    attendance[day] = value;
    if (value.trim().toLowerCase() === "present") presentDays++;
    if (isAbsence(value)) absences++;
  });

  const tasks: Record<string, string> = {};
  let missingTasks = 0;
  let taskSum = 0;
  taskCols.forEach(({ name: task, idx }) => {
    const raw = String(row[idx] ?? "");
    tasks[task] = raw;
    if (isTaskMissing(raw)) missingTasks++;
    const n = Number(raw.trim());
    if (Number.isFinite(n)) taskSum += n;
  });

  const projectGrade = cell(projectCol !== -1 ? projectCol : -1);
  const quizGrade = cell(quizCol !== -1 ? quizCol : -1);
  const bonusStr = cell(bonusCol !== -1 ? bonusCol : -1);
  const parsedQuiz = parseGradeScore(quizGrade);
  const parsedProject = parseGradeScore(projectGrade);
  const bonusNum = parseGradeScore(bonusStr) ?? 0;
  const effectiveTotal = computeEffectiveTotal(
    {
      quiz: parsedQuiz,
      project: parsedProject,
      total: computeWeightedTotal(
        { presentDays, taskSum, projectGrade: parsedProject ?? 0, examGrade: parsedQuiz ?? 0, bonus: bonusNum },
        DEFAULT_WEIGHTS,
      ),
    },
    roundSettings
      ? {
          quizMin: roundSettings.quizMin,
          projectMin: roundSettings.projectMin,
          minTotal: roundSettings.minTotal,
        }
      : { quizMin: 10, projectMin: 0, minTotal: 0 },
  );
  const explicitStatus = cell(statusCol !== -1 ? statusCol : -1);
  const computedStatus =
    explicitStatus ||
    getStudentStatus(
      {
        absences,
        missingTasks,
        quiz: parsedQuiz,
        project: parsedProject,
        total: effectiveTotal,
      },
      roundSettings
        ? {
            maxAbsences: roundSettings.maxAbsences,
            maxMissedTasks: roundSettings.maxMissedTasks,
            quizMin: roundSettings.quizMin,
            projectMin: roundSettings.projectMin,
            minTotal: roundSettings.minTotal,
          }
        : undefined,
    );

  return {
    round,
    course: cell(courseCol !== -1 ? courseCol : -1) || round,
    status: computedStatus,
    presentDays,
    totalDays: dayCols.length,
    attendance,
    tasks,
    projectGrade,
    quizGrade,
    bonusPoints: bonusStr,
    total: cell(totalCol !== -1 ? totalCol : -1),
    finalStatus: cell(finalStatusCol !== -1 ? finalStatusCol : -1),
    finalized: false, // filled in by caller
    nationalId,
    phone,
  };
}

export default async function StudentMonitorPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = ["admin", "system_admin"].includes(role);
  if (!isAdmin) {
    redirect(homePathForRole(role));
  }

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) {
    return (
      <DashboardShell role={role} name={session.user.name} title="Student Monitor">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300">
          Sheets are not configured.
        </div>
      </DashboardShell>
    );
  }

  let headers: string[] = [];
  let regRows: string[][] = [];
  let allTabs: string[] = [];
  let certificates: Awaited<ReturnType<typeof getAllCertificates>> = [];

  try {
    [headers, regRows, allTabs, certificates] = await Promise.all([
      readRegistrationHeaders(sheetId),
      readMainRegistrationSheet(sheetId),
      getMainSheetTabs(),
      getAllCertificates().catch(() => [] as never[]),
    ]);
  } catch (error) {
    console.error("Failed to load student monitor data:", error);
    return (
      <DashboardShell role={role} name={session.user.name} title="Student Monitor">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300">
          Error loading student data.
        </div>
      </DashboardShell>
    );
  }

  const applications: RawApplication[] = [];
  regRows.forEach((row, index) => {
    const parsed = parseApplicationRow(headers, row, index);
    if (parsed) applications.push(parsed);
  });

  const roundTabs = filterRoundTabs(allTabs);
  const finalizedList = await getFinalizedRounds().catch(() => []);
  const finalizedNames = new Set<string>(finalizedList.map((r) => r.round));
  const appFinalByRoundAndKey = new Map<string, string>();
  for (const app of applications) {
    if (!app.round || !app.finalStatus) continue;
    const idKey = normalizeCareerNationalId(app.nationalId);
    const phKey = normalizeCareerPhone(app.phone);
    if (idKey) appFinalByRoundAndKey.set(`${app.round}|id:${idKey}`, app.finalStatus);
    if (phKey) appFinalByRoundAndKey.set(`${app.round}|ph:${phKey}`, app.finalStatus);
  }

  const enrollments: RawEnrollment[] = [];
  await Promise.all(
    roundTabs.map(async (round) => {
      let rows: string[][];
      let settings: RoundSettings | null = null;
      try {
        [rows, settings] = await Promise.all([
          readCourseSheet(sheetId, `'${round}'!A:ZZ`),
          getRoundSettings(round).catch(() => null),
        ]);
      } catch {
        return;
      }
      if (rows.length === 0) return;
      const rh = rows[0].map((h) => String(h ?? "").toLowerCase().trim());
      const finalStatusCol = rh.findIndex((h) => h.includes("final status"));
      for (const row of rows.slice(1)) {
        const parsed = parseRoundEnrollmentRow(round, rh, row, settings);
        if (!parsed) continue;
        parsed.finalized = finalizedNames.has(round);
        const tabFinal = finalStatusCol !== -1 ? String(row[finalStatusCol] ?? "").trim() : "";
        const idKey = normalizeCareerNationalId(parsed.nationalId);
        const phKey = normalizeCareerPhone(parsed.phone);
        parsed.finalStatus =
          tabFinal ||
          (idKey ? appFinalByRoundAndKey.get(`${round}|id:${idKey}`) : undefined) ||
          (phKey ? appFinalByRoundAndKey.get(`${round}|ph:${phKey}`) : undefined) ||
          "";
        enrollments.push(parsed);
      }
    }),
  );

  const careers = buildStudentCareers({
    applications: applications.map((a) => ({
      rowNumber: a.rowNumber,
      timestamp: a.timestamp,
      name: a.name,
      phone: a.phone,
      email: a.email,
      nationalId: a.nationalId,
      university: a.university,
      faculty: a.faculty,
      course: a.course,
      interviewStatus: a.interviewStatus,
      round: a.round,
      finalStatus: a.finalStatus,
    })),
    enrollments: enrollments.map((e) => ({
      round: e.round,
      course: e.course,
      status: e.status,
      presentDays: e.presentDays,
      totalDays: e.totalDays,
      attendance: e.attendance,
      tasks: e.tasks,
      projectGrade: e.projectGrade,
      quizGrade: e.quizGrade,
      bonusPoints: e.bonusPoints,
      total: e.total,
      finalStatus: e.finalStatus,
      finalized: e.finalized,
      nationalId: e.nationalId,
      phone: e.phone,
    })),
    certificates,
    canViewContact: isAdmin,
  });

  const courseOptions = Array.from(
    new Set(careers.flatMap((c) => c.applications.map((a) => a.course)).filter(Boolean)),
  ).sort();
  const universityOptions = Array.from(
    new Set(careers.flatMap((c) => c.applications.map((a) => a.university)).filter(Boolean)),
  ).sort();
  const facultyOptions = Array.from(
    new Set(careers.flatMap((c) => c.applications.map((a) => a.faculty)).filter(Boolean)),
  ).sort();

  return (
    <DashboardShell role={role} name={session.user.name} title="Student Monitor">
      <div className="space-y-5">
        <MonitorTable
          careers={careers}
          courseOptions={courseOptions}
          universityOptions={universityOptions}
          facultyOptions={facultyOptions}
        />
      </div>
    </DashboardShell>
  );
}
