import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { filterRoundTabs, getMainSheetTabs } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getInterviewSlots } from "@/lib/interviewScheduleStore";
import { getInterviewAssignments } from "@/lib/interviewAssignments";
import { getExamAttempts } from "@/lib/examAttemptStore";
import { getRecentActivity } from "@/lib/activityLogStore";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { buildGradeRoundData } from "@/lib/roundData";
import type { SystemSettings } from "@/lib/types";

const DEFAULT_SETTINGS: SystemSettings = {
  attendancePoints: 2,
  bonusMultiplier: 1,
  tasksPerCourse: 5,
  disqualifyAfterAbsences: 2,
  disqualifyAfterMissedTasks: 3,
};
import {
  OperationsClient,
  type ActiveRoundSummary,
  type PendingExamTask,
} from "./operations-client";

export default async function OperationsPage() {
  const session = await getRequiredSession();
  if (!["admin", "system_admin"].includes(session.user.role)) {
    redirect(homePathForRole(session.user.role));
  }

  const sheetId = process.env.MAIN_SPREADSHEET_ID;

  const [tabs, finalized, slots, assignments, attempts, activities] = await Promise.all([
    sheetId ? getMainSheetTabs().catch(() => []) : Promise.resolve([]),
    getFinalizedRounds().catch(() => []),
    getInterviewSlots().catch(() => []),
    getInterviewAssignments().catch(() => []),
    getExamAttempts().catch(() => []),
    getRecentActivity(50).catch(() => []),
  ]);

  const finalizedSet = new Set(finalized.map((f) => f.round));
  const allRoundTabs = filterRoundTabs(tabs);
  const activeRoundNames = allRoundTabs.filter((name) => !finalizedSet.has(name));

  const ROUND_BATCH_SIZE = 6;
  const roundsToLoad = activeRoundNames.slice(0, 24);
  if (roundsToLoad.length > 0) {
    await getRoundSettings(roundsToLoad[0]).catch(() => undefined);
  }

  // Summarize active rounds in bounded batches to prevent quota bursts.
  const activeRounds: ActiveRoundSummary[] = [];
  if (sheetId) {
    for (let i = 0; i < roundsToLoad.length; i += ROUND_BATCH_SIZE) {
      const batch = roundsToLoad.slice(i, i + ROUND_BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async (roundName) => {
          try {
            const roundRules = await getRoundSettings(roundName).catch(() => undefined);
            const { students } = await buildGradeRoundData(sheetId, roundName, DEFAULT_SETTINGS, roundRules);
            const disqualified = students.filter((s) => s.status === "Disqualified").length;
            const passReady = students.filter((s) => s.status === "Pass").length;
            const active = students.length - disqualified - passReady;
            return {
              round: roundName,
              totalStudents: students.length,
              passReady,
              active,
              disqualified,
            };
          } catch {
            return {
              round: roundName,
              totalStudents: 0,
              passReady: 0,
              active: 0,
              disqualified: 0,
            };
          }
        }),
      );
      activeRounds.push(...batchResults);
    }
  }

  const allPendingExams = attempts
    .filter((a) => a.status === "submitted" && !a.gradedAt)
    .sort((a, b) => (b.submittedAt || b.startedAt || "").localeCompare(a.submittedAt || a.startedAt || ""));

  const pendingExams: PendingExamTask[] = allPendingExams
    .slice(0, 50)
    .map((a) => ({
      attemptId: a.attemptId,
      applicantName: a.applicantName || "Applicant",
      course: a.course || "—",
      quizId: a.quizId,
      score: a.score,
      maxScore: a.maxScore,
      submittedAt: a.submittedAt,
      screenChanges: a.screenChanges ? a.screenChanges.split(",").filter(Boolean).length : 0,
    }));

  return (
    <DashboardShell
      role={session.user.role}
      name={session.user.name}
      title="Live Operations Hub"
    >
      <OperationsClient
        activeRounds={activeRounds}
        totalActiveRoundsCount={activeRoundNames.length}
        finalizedCount={finalized.length}
        slots={slots}
        assignments={assignments}
        pendingExams={pendingExams}
        totalPendingExamsCount={allPendingExams.length}
        activities={activities}
      />
    </DashboardShell>
  );
}
