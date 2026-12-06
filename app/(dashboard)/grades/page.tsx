import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { filterRoundTabs, getMainSheetTabs } from "@/lib/googleSheets";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { buildGradeRoundData } from "@/lib/roundData";
import type { StudentGrade } from "@/lib/roundData";
import type { SystemSettings } from "@/lib/types";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { GradesManager } from "./grades-manager";

async function GradesManagerHost({
  selectedRound,
  rounds,
  isAdmin,
  canSync,
}: {
  selectedRound: string;
  rounds: string[];
  isAdmin: boolean;
  canSync: boolean;
}) {
  const sheetId = process.env.MAIN_SPREADSHEET_ID;

  // Read the round's own rules (RoundSettings tab) instead of global
  // DEFAULT_SETTINGS, so screen totals can't disagree with round rules.
  // attendancePoints/bonusMultiplier have no per-round source; keep defaults.
  const roundSettings = await getRoundSettings(selectedRound);
  const settings: SystemSettings = {
    ...DEFAULT_SETTINGS,
    disqualifyAfterAbsences: roundSettings.maxAbsences,
    disqualifyAfterMissedTasks: roundSettings.maxMissedTasks,
  };

  let students: StudentGrade[] = [];
  if (sheetId) {
    const data = await buildGradeRoundData(sheetId, selectedRound, settings, roundSettings); // P7: full 5-gate from RoundSettings
    students = data.students;
  }
  const finalizedRounds = await getFinalizedRounds();

  return (
    <GradesManager
      initialRound={selectedRound}
      initialStudents={students}
      rounds={rounds}
      isAdmin={isAdmin}
      settings={settings}
      finalizedRounds={finalizedRounds}
      canSync={canSync}
    />
  );
}

export default async function GradesPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  const resolvedParams = await searchParams;
  const session = await getRequiredSession();
  const isAdmin = ['admin', 'system_admin'].includes(session.user.role);

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let tabs: string[] = [];

  // Fetch rounds from Google Sheet tabs (same logic as /classroom)
  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      tabs = filterRoundTabs(allTabs);

      // RBAC: non-admin roles only see their assigned rounds
      if (session.user.role === "instructor" || session.user.role === "coordinator") {
        if (session.user.assignedRounds && session.user.assignedRounds.length > 0) {
          tabs = tabs.filter(tab => session.user.assignedRounds!.includes(tab));
        } else {
          tabs = [];
        }
      }
    } catch (error) {
      console.error("Failed to fetch rounds:", error);
    }
  }

  // Determine selected round
  const isStaff = session.user.role === "instructor" || session.user.role === "coordinator";
  const staffHasRounds = session.user.assignedRounds && session.user.assignedRounds.length > 0;

  const selectedRound = (isStaff && staffHasRounds)
    ? (resolvedParams.round && session.user.assignedRounds!.includes(resolvedParams.round) ? resolvedParams.round : session.user.assignedRounds![0])
    : (resolvedParams.round || tabs[0] || "");

  // Sync matrix mirrors the action: admins + assigned instructors only.
  const canSync = isAdmin || (
    session.user.role === "instructor" &&
    !!session.user.assignedRounds?.includes(selectedRound)
  );

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Final Grades & Sync">
      {selectedRound && tabs.includes(selectedRound) ? (
        <Suspense fallback={<TableSkeleton rows={12} />}>
          <GradesManagerHost
            selectedRound={selectedRound}
            rounds={tabs}
            isAdmin={isAdmin}
            canSync={canSync}
          />
        </Suspense>
      ) : (
        <p className="glass-panel p-4 text-sm text-zinc-500">
          No round selected.
        </p>
      )}
    </DashboardShell>
  );
}