import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getMainSheetTabs, filterRoundTabs } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { getInterviewAssignments } from "@/lib/interviewAssignments";
import { getManualTasks } from "@/lib/manualTaskStore";
import { Suspense } from "react";
import { getCollection, getDbRound } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled } from "@/lib/server/db/documentStore";
import { LiveBoardClient, type LiveBoardRound, type LiveBoardUserCard } from "./live-board-client";

function norm(s: string) { return s.trim().toLowerCase(); }

export default async function LiveBoardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.role;
  if (role !== "admin" && role !== "system_admin") redirect("/");

  const [tabs, finalized, users, assignments, manualTasks] = await Promise.all([
    getMainSheetTabs().catch(() => []),
    getFinalizedRounds().catch(() => []),
    getSystemUsers().catch(() => []),
    getInterviewAssignments().catch(() => []),
    getManualTasks().catch(() => []),
  ]);

  const finalizedSet = new Set(finalized.map((f) => f.round));
  const roundNames = filterRoundTabs(tabs).filter((t) => !finalizedSet.has(t));

  const settingsEntries = await Promise.all(roundNames.map(async (round) => [round, await getRoundSettings(round).catch(() => null)] as const));
  const settingsByRound = new Map(settingsEntries);

  const enrollmentRows = await (async () => {
    try {
      const headersByRound = new Map<string, string[]>();
      await Promise.all(
        roundNames.map(async (round) => {
          const data = await getDbRound(round).catch(() => null);
          if (data?.headers) headersByRound.set(round, data.headers);
        }),
      );
      const docs = pgDocumentsEnabled()
        ? await listDocuments("enrollments")
        : ((await getCollection("enrollments")).find() as Record<string, unknown>[]);
      return docs.map((d) => {
        const round = String(d.round || d.Round || "");
        const cells = Array.isArray(d.cells) ? (d.cells as unknown[]).map((c) => String(c ?? "")) : null;
        if (cells) {
          const hdrs = (headersByRound.get(round) ?? []).map((h) => h.toLowerCase().trim());
          const colVal = (pred: (h: string) => boolean) => {
            const idx = hdrs.findIndex(pred);
            return idx !== -1 ? (cells[idx] ?? "") : "";
          };
          return {
            round,
            course: colVal((h) => h.includes("course")) || round.replace(/\s*(round|r)\s*\d+.*$/i, "").trim(),
            email: colVal((h) => h.includes("email") || h.includes("e-mail")),
            phone: colVal((h) => h.includes("phone") || h.includes("mobile")),
            nationalId: colVal((h) => h === "id" || h.includes("national")),
            status: colVal((h) => h === "final status" || h === "status") || colVal((h) => h.includes("status")),
          };
        }
        return {
          round,
          course: String(d.course || d.Course || ""),
          email: String(d.email || d.Email || ""),
          phone: String(d.phone || d.Phone || ""),
          nationalId: String(d.nationalId || d.NationalId || d["National ID"] || ""),
          status: String(d.status || d.Status || d["Final Status"] || ""),
        };
      });
    } catch { return []; }
  })();

  const safeUsers = users.map(toSafeUser);

  const rounds: LiveBoardRound[] = roundNames.map((round) => {
    const settings = settingsByRound.get(round);
    const courseGuess = round.replace(/\s*(round|r)\s*\d+.*$/i, "").trim() || round;
    const assignedStaff = safeUsers.filter((u) => (u.assignedRounds || []).includes(round));
    const instructors = assignedStaff.filter((u) => u.role === "instructor" || u.role === "admin" || u.role === "system_admin");
    const coordinators = assignedStaff.filter((u) => u.role === "coordinator");
    const assignmentInstructors = assignments
      .filter((a) => norm(a.course) && norm(courseGuess) && (norm(a.course) === norm(courseGuess) || norm(round).includes(norm(a.course))))
      .flatMap((a) => a.instructors);
    const instructorEmails = new Set(instructors.map((u) => norm(u.email)));
    const extraInstructors = safeUsers.filter((u) => assignmentInstructors.some((e) => norm(e) === norm(u.email)) && !instructorEmails.has(norm(u.email)));
    return {
      round,
      course: courseGuess,
      scheduleTime: settings?.scheduleTime || "",
      hall: settings?.hall || "",
      instructors: [...instructors, ...extraInstructors].map((u) => ({ email: u.email, name: u.name || u.email, role: u.role, avatar: u.avatar || "" })),
      coordinators: coordinators.map((u) => ({ email: u.email, name: u.name || u.email, role: u.role, avatar: u.avatar || "" })),
      status: "ongoing" as const,
    };
  });

  const userCards: LiveBoardUserCard[] = safeUsers.map((u) => {
    const email = norm(u.email);
    const assignedRounds = (u.assignedRounds || []).map((round) => {
      const settings = settingsByRound.get(round);
      return {
        round,
        course: round.replace(/\s*(round|r)\s*\d+.*$/i, "").trim() || round,
        scheduleTime: settings?.scheduleTime || "",
        hall: settings?.hall || "",
      };
    });
    const userTasks = manualTasks.filter((t) => t.assignees.includes(email));
    const studentEnrollments = enrollmentRows.filter((d) => {
      const de = norm(d.email);
      const dp = d.phone.replace(/\D/g, "");
      const up = String(u.phone || "").replace(/\D/g, "");
      const dn = d.nationalId.replace(/\D/g, "");
      const un = String(u.nationalId || "").replace(/\D/g, "");
      return (de && de === email) || (up && dp && up === dp) || (un && dn && un === dn);
    }).map((d) => ({
      round: d.round,
      course: d.course,
      status: d.status,
    }));
    return {
      email: u.email,
      name: u.name || u.email,
      role: u.role,
      avatar: u.avatar || "",
      phone: u.phone || "",
      assignedRounds,
      manualTasks: userTasks,
      studentEnrollments,
    };
  });

  return (
    <DashboardShell
      role={role}
      name={session.user.name}
      title="Live Board"
    >
      <div className="mb-4">
        <p className="text-sm text-[var(--muted)]">Ongoing courses, halls, schedules, staff assignments, and manual tasks.</p>
      </div>
      <Suspense fallback={<div className="glass-panel p-6 text-sm text-[var(--muted)]">Loading live board...</div>}>
        <LiveBoardClient
          rounds={rounds}
          users={userCards}
          manualTasks={manualTasks}
          canManage={role === "admin" || role === "system_admin"}
        />
      </Suspense>
    </DashboardShell>
  );
}
