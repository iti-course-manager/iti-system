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
import { signStudentProfileToken } from "@/lib/studentProfileToken";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { GradesManager } from "./grades-manager";

async function GradesManagerHost({
  selectedRound,
  rounds,
  isAdmin,
  canSync,
  viewerEmail,
}: {
  selectedRound: string;
  rounds: string[];
  isAdmin: boolean;
  canSync: boolean;
  viewerEmail: string;
}) {
  const sheetId = process.env.MAIN_SPREADSHEET_ID;

  const [roundSettings, rawFinalizedRounds] = await Promise.all([
    getRoundSettings(selectedRound),
    getFinalizedRounds(),
  ]);
  const settings: SystemSettings = {
    ...DEFAULT_SETTINGS,
    disqualifyAfterAbsences: roundSettings.maxAbsences,
    disqualifyAfterMissedTasks: roundSettings.maxMissedTasks,
  };
  const selectedFinalized = rawFinalizedRounds.find((f) => f.round === selectedRound);

  let students: StudentGrade[] = [];
  if (sheetId) {
    const data = await buildGradeRoundData(
      sheetId,
      selectedRound,
      settings,
      roundSettings,
      selectedFinalized?.weights ?? null,
    );
    students = isAdmin
      ? data.students
      : data.students.map((s) => ({
          ...s,
          profileToken:
            signStudentProfileToken({
              nationalId: s.nationalId,
              phone: s.phone,
              viewerEmail,
            }) || undefined,
          phone: "",
          nationalId: "",
        }));
  }
  const visibleRoundSet = new Set(rounds);
  const finalizedRounds = isAdmin
    ? rawFinalizedRounds
    : rawFinalizedRounds
        .filter((f) => visibleRoundSet.has(f.round))
        .map((f) => ({ ...f, finalizedBy: "" }));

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
  const isAdmin = ["admin", "system_admin"].includes(session.user.role);

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let tabs: string[] = [];

  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      tabs = filterRoundTabs(allTabs);

      if (session.user.role === "instructor" || session.user.role === "coordinator") {
        if (session.user.assignedRounds && session.user.assignedRounds.length > 0) {
          tabs = tabs.filter((tab) => session.user.assignedRounds!.includes(tab));
        } else {
          tabs = [];
        }
      }
    } catch (error) {
      console.error("Failed to fetch rounds:", error);
    }
  }

  const isStaff = session.user.role === "instructor" || session.user.role === "coordinator";
  const staffHasRounds = session.user.assignedRounds && session.user.assignedRounds.length > 0;

  const roundParam = resolvedParams.round ?? "";
  const selectedRound =
    (isStaff && staffHasRounds)
      ? session.user.assignedRounds!.includes(roundParam)
        ? roundParam
        : session.user.assignedRounds![0]
      : roundParam || tabs[0] || "";

  const canSync =
    isAdmin ||
    (session.user.role === "instructor" && !!session.user.assignedRounds?.includes(selectedRound));

  if (!selectedRound || !tabs.includes(selectedRound)) {
    return (
      <DashboardShell role={session.user.role} name={session.user.name} title="Grades & Finalization">
        <div className="glass-panel noise-overlay p-6 rounded-xl border border-white/[0.05]">
          <h3 className="text-sm font-semibold text-[var(--text)]">No round selected</h3>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Select a classroom round to view grades.</p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Grades & Finalization">
      <Suspense fallback={<TableSkeleton rows={12} />}>
        <GradesManagerHost
          selectedRound={selectedRound}
          rounds={tabs}
          isAdmin={isAdmin}
          canSync={canSync}
          viewerEmail={session.user.email || ""}
        />
      </Suspense>
    </DashboardShell>
  );
}