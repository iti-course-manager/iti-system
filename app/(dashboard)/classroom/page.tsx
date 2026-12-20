import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { filterRoundTabs, getMainSheetTabs } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getSystemUsers } from "@/lib/users";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { avatarUrlFor, displayNameOf } from "@/lib/userProfile";
import { signStudentProfileToken } from "@/lib/studentProfileToken";
import { buildClassroomRoundData } from "@/lib/roundData";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { ClassroomManager } from "./classroom-manager";

async function ClassroomManagerHost({
  selectedRound,
  rounds,
  isAdmin,
  canManageStructure,
  viewerEmail,
}: {
  selectedRound: string;
  rounds: string[];
  isAdmin: boolean;
  canManageStructure: boolean;
  viewerEmail: string;
}) {
  const sheetId = process.env.MAIN_SPREADSHEET_ID;

  const [roundData, users, roundSettings] = await Promise.all([
    sheetId
      ? buildClassroomRoundData(sheetId, selectedRound)
      : {
          students: [],
          attendanceDays: [],
          taskNames: [],
          quizNames: [],
          startColIndex: 14,
          course: "",
          gradeOrder: ["bonus", "project", "quiz"] as ("bonus" | "project" | "quiz")[],
          headersLoaded: false,
        },
    getSystemUsers(),
    getRoundSettings(selectedRound),
  ]);

  const visibleRounds = new Set(rounds);
  const staffRoster = users
    .filter((u) => isAdmin || (u.assignedRounds || []).some((r) => visibleRounds.has(r)))
    .map((u) => ({
      email: isAdmin ? u.email : "",
      name: displayNameOf(u),
      role: u.role,
      assignedRounds: isAdmin
        ? u.assignedRounds || []
        : (u.assignedRounds || []).filter((r) => visibleRounds.has(r)),
      avatar: avatarUrlFor(u.avatar) || "",
    }));

  const safeRoundData = isAdmin
    ? roundData
    : {
        ...roundData,
        students: roundData.students.map((s) => ({
          ...s,
          profileToken:
            signStudentProfileToken({
              nationalId: s.nationalId,
              phone: s.phone,
              viewerEmail,
            }) || undefined,
          phone: "",
          email: "",
          nationalId: "",
        })),
      };

  return (
    <ClassroomManager
      initialRound={selectedRound}
      initialRoundData={safeRoundData}
      rounds={rounds}
      isAdmin={isAdmin}
      canManageStructure={canManageStructure}
      staffRoster={staffRoster}
      initialRoundSettings={roundSettings}
    />
  );
}

export default async function ClassroomPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  const resolvedParams = await searchParams;
  const session = await getRequiredSession();
  const isAdmin = ["admin", "system_admin"].includes(session.user.role);
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let tabs: string[] = [];

  const finalizedRounds = await getFinalizedRounds();
  const finalizedNames = new Set(finalizedRounds.map((r) => r.round));

  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      tabs = filterRoundTabs(allTabs).filter((t) => !finalizedNames.has(t));
      if (!isAdmin) {
        const assigned = session.user.assignedRounds ?? [];
        tabs = tabs.filter((t) => assigned.includes(t));
      }
    } catch {
      tabs = [];
    }
  }

  const requestedRound = resolvedParams.round ?? "";
  const selectedRound =
    requestedRound && tabs.includes(requestedRound) ? requestedRound : tabs[0] || "";

  if (!selectedRound) {
    return (
      <DashboardShell role={session.user.role} name={session.user.name} title="Classroom">
        <div className="glass-panel noise-overlay rounded-xl border border-white/[0.05] p-6">
          <h3 className="text-sm font-semibold text-[var(--text)]">No active rounds</h3>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {isAdmin
              ? "Allocate students from Interviews to create an active classroom round."
              : "You have no active assigned rounds right now."}
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom">
      <Suspense fallback={<TableSkeleton rows={12} />}>
        <ClassroomManagerHost
          selectedRound={selectedRound}
          rounds={tabs}
          isAdmin={isAdmin}
          canManageStructure={["admin", "system_admin"].includes(session.user.role)}
          viewerEmail={session.user.email || ""}
        />
      </Suspense>
    </DashboardShell>
  );
}