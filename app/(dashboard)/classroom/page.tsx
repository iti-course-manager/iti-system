import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { filterRoundTabs, getMainSheetTabs } from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getSystemUsers } from "@/lib/users";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { displayNameOf } from "@/lib/userProfile";
import { buildClassroomRoundData } from "@/lib/roundData";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { ClassroomManager } from "./classroom-manager";
import { Button } from "@/components/ui/button";
import Link from "next/link";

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

  const finalizedRounds = await getFinalizedRounds();
  const finalizedNames = new Set(finalizedRounds.map((r) => r.round));

  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      tabs = filterRoundTabs(allTabs).filter((t) => !finalizedNames.has(t));
    } catch {
      tabs = [];
    }
  }

  const selectedRound = tabs[0] || "";

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom">
      <div className="space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Classroom</h1>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Attendance, grades, and status for {selectedRound || "Select a round"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/classroom" className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-2 text-sm text-[var(--text)] transition-colors hover:bg-white/[0.06]">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12h4m8 4h4m-4 4h4m-8-4a2 2 0 11-4 0v2a2 2 0 002 2h4a2 2 0 11-2-2v-2z" /></svg> Classrooms
            </Link>
            <Button variant="ghost">New Round</Button>
          </div>
        </div>

        <div className="glass-panel noise-overlay p-4">
          <div className="flex items-center gap-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Active Round</span>
            <select
              className="w-full md:w-64 field-dark focus:field-dark-focus"
              value={selectedRound || tabs[0] || ""}
              onChange={(e) => {
                const newRound = e.target.value;
                if (newRound) {
                  const url = new URL(window.location.href);
                  url.searchParams.set("round", newRound);
                  window.history.pushState({}, "", url);
                  window.location.reload();
                }
              }}
            >
              <option value="">Select a round…</option>
              {tabs.map((round) => (
                <option key={round} value={round}>{round}</option>
              ))}
            </select>
          </div>
        </div>

        <ClassroomManagerHost
          selectedRound={selectedRound || tabs[0] || ""}
          rounds={tabs}
          isAdmin={session.user.role === "admin" || session.user.role === "system_admin"}
          canManageStructure={session.user.role === "system_admin"}
        />
      </div>
    </DashboardShell>
  );
}