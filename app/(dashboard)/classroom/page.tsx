import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { filterRoundTabs, getMainSheetTabs } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { isRoundFinalized } from "@/lib/finalized";
import { getSystemUsers } from "@/lib/users";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { displayNameOf } from "@/lib/userProfile";
import { buildClassroomRoundData } from "@/lib/roundData";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { ClassroomManager } from "./classroom-manager";

async function ClassroomManagerHost({
  selectedRound,
  rounds,
  isAdmin,
  canManageStructure,
}: {
  selectedRound: string;
  rounds: string[];
  isAdmin: boolean;
  canManageStructure: boolean;
}) {
  const sheetId = process.env.MAIN_SPREADSHEET_ID;

  // Single cached read: getSystemUsers() is module-cached, so this adds no
  // Sheets quota. Only safe display fields are passed to the client —
  // never password hashes or tokens.
  const [roundData, users, roundSettings] = await Promise.all([
    sheetId
      ? buildClassroomRoundData(sheetId, selectedRound)
      : { students: [], attendanceDays: [], taskNames: [], quizNames: [], startColIndex: 14, course: "", gradeOrder: ["bonus", "project", "quiz"] as ("bonus" | "project" | "quiz")[], headersLoaded: false },
    getSystemUsers(),
    getRoundSettings(selectedRound),
  ]);

  // Any role can be assigned to a classroom via AssignedRounds. Non-admins
  // only receive staff who share at least one round visible to them, so
  // they can see their classrooms' headers without enumerating everyone.
  const visibleRounds = new Set(rounds);
  const staffRoster = users
    .filter(u => isAdmin || (u.assignedRounds || []).some(r => visibleRounds.has(r)))
    .map(u => ({
      email: u.email,
      name: displayNameOf(u),
      role: u.role,
      assignedRounds: u.assignedRounds || [],
      avatar: u.avatar || "",
    }));

  return (
    <ClassroomManager
      initialRound={selectedRound}
      initialRoundData={roundData}
      rounds={rounds}
      isAdmin={isAdmin}
      canManageStructure={canManageStructure}
      staffRoster={staffRoster}
      initialRoundSettings={roundSettings}
    />
  );
}

export default async function ClassroomPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  const session = await getRequiredSession();
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let tabs: string[] = [];
  
  // Finalized rounds leave the active classroom entirely for everyone.
  const finalizedRounds = await getFinalizedRounds();
  const finalizedNames = new Set(finalizedRounds.map((r) => r.round));

  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      tabs = filterRoundTabs(allTabs).filter((t) => !finalizedNames.has(t));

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

  const resolvedParams = await searchParams;
  const isStaff = session.user.role === "instructor" || session.user.role === "coordinator";
  const staffHasRounds = session.user.assignedRounds && session.user.assignedRounds.length > 0;
  const isAdmin = ['admin', 'system_admin'].includes(session.user.role);
  
  const selectedRound = (isStaff && staffHasRounds)
    ? (resolvedParams.round && session.user.assignedRounds!.includes(resolvedParams.round) ? resolvedParams.round : session.user.assignedRounds![0])
    : (resolvedParams.round || tabs[0] || "");

  // Direct links to finalized rounds land here even though they are filtered
  // out of the tabs above — point at Final Grades instead of rendering.
  const requestedFinalized = resolvedParams.round
    ? isRoundFinalized(finalizedRounds, resolvedParams.round)
    : false;

  const canManageStructure = isAdmin || session.user.role === "instructor";

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom Management">
      {selectedRound && tabs.includes(selectedRound) ? (
        <Suspense fallback={<TableSkeleton rows={10} />}>
          <ClassroomManagerHost
            selectedRound={selectedRound}
            rounds={tabs}
            isAdmin={isAdmin}
            canManageStructure={canManageStructure}
          />
        </Suspense>
      ) : requestedFinalized ? (
        <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise p-6 text-center">
          <p className="text-sm font-semibold text-zinc-200">
            Round &ldquo;{resolvedParams.round}&rdquo; is finalized.
          </p>
          <p className="mt-1 text-[13px] text-zinc-500">
            It now lives in the Final Grades tab, read-only for staff.
          </p>
        </div>
      ) : (
        <p className="glass-panel p-4 text-sm text-zinc-500">
          No round selected.
        </p>
      )}
    </DashboardShell>
  );
}