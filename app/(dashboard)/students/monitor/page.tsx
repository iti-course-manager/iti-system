import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import {
  readMainRegistrationSheet,
  readRegistrationHeaders,
  getMainSheetTabs,
  readCourseSheet,
} from "@/lib/googleSheets";
import { filterRoundTabs } from "@/lib/googleSheets";
import { getAllCertificates } from "@/lib/certificateStore";
import { buildStudentCareers } from "@/lib/studentCareer";
import { Button } from "@/components/ui/button";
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
): RawEnrollment | null {
  const lower = headers.map((h) => String(h ?? "").toLowerCase().trim());
  const find = (pred: (h: string) => boolean) => lower.findIndex(pred);
  const phoneCol = find((h) => h.includes("phone") || h.includes("mobile"));
  const idCol = find((h) => h === "id" || h.includes("national"));
  const courseCol = find((h) => h.includes("course") || h.includes("track"));
  const statusCol = find((h) => h.includes("status") && !h.includes("final"));
  const finalStatusCol = find((h) => h.includes("final status"));
  const projectCol = find((h) => h.includes("project"));
  const quizCol = find((h) => h === "quiz" || (h.includes("quiz") && !/^quiz \d+$/.test(h)));
  const bonusCol = find((h) => h.includes("bonus"));
  const totalCol = find((h) => h === "total");
  const dayStart = rhDayStart(lower);
  const dayCols = lower.filter((h) => h.includes("day ") || h.includes("attendance day"));
  const taskCols = lower.filter(
    (h) => h.includes("task ") || (h.includes("task") && /\d/.test(h)),
  );

  const cell = (idx: number) => (idx !== -1 ? String(row[idx] ?? "") : "");
  const phone = cell(phoneCol !== -1 ? phoneCol : 5);
  const nationalId = cell(idCol !== -1 ? idCol : -1);

  const attendance: Record<string, string> = {};
  let presentDays = 0;
  dayCols.forEach((day, i) => {
    const raw = dayStart !== -1 ? String(row[dayStart + i] ?? "") : "";
    const value = raw.trim().toLowerCase() === "attended" ? "Present" : raw;
    attendance[day] = value;
    if (value.trim().toLowerCase() === "present") presentDays++;
  });

  const tasks: Record<string, string> = {};
  taskCols.forEach((task, i) => {
    const raw = dayStart !== -1 ? String(row[dayStart + dayCols.length + i] ?? "") : "";
    tasks[task] = raw;
  });

  return {
    round,
    course: cell(courseCol !== -1 ? courseCol : -1) || round,
    status: cell(statusCol !== -1 ? statusCol : -1) || "",
    presentDays,
    totalDays: dayCols.length,
    attendance,
    tasks,
    projectGrade: cell(projectCol !== -1 ? projectCol : -1),
    quizGrade: cell(quizCol !== -1 ? quizCol : -1),
    bonusPoints: cell(bonusCol !== -1 ? bonusCol : -1),
    total: cell(totalCol !== -1 ? totalCol : -1),
    finalStatus: cell(finalStatusCol !== -1 ? finalStatusCol : -1),
    finalized: false, // filled in by caller
    nationalId,
    phone,
  };
}

function rhDayStart(lower: string[]): number {
  return lower.findIndex((h) => h.includes("day 1") || h.includes("attendance day"));
}

export default async function StudentMonitorPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = ["admin", "system_admin"].includes(role);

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
  const finalizedNames = new Set<string>();
  const enrollments: RawEnrollment[] = [];
  await Promise.all(
    roundTabs.map(async (round) => {
      let rows: string[][];
      try {
        rows = await readCourseSheet(sheetId, `'${round}'!A:Z`);
      } catch {
        return;
      }
      if (rows.length === 0) return;
      const rh = rows[0].map((h) => String(h ?? "").toLowerCase().trim());
      const finalStatusCol = rh.findIndex((h) => h.includes("final status"));
      for (const row of rows.slice(1)) {
        const parsed = parseRoundEnrollmentRow(round, rh, row);
        if (!parsed) continue;
        parsed.finalized = finalizedNames.has(round);
        if (finalStatusCol !== -1) parsed.finalStatus = String(row[finalStatusCol] ?? "");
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
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Student Monitor</h1>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Staff 360° view across all rounds with attendance, grades, and status.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost">Export to Excel</Button>
          </div>
        </div>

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
