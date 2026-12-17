import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { getInterviewAssignments, getAssignmentsForInstructor } from "@/lib/interviewAssignments";
import { getSystemUsers } from "@/lib/users";
import { displayNameOf } from "@/lib/userProfile";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { RoundAllocator } from "./round-allocator";
import { AssignmentManager } from "./assignment-manager";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default async function InterviewsPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = ["admin", "system_admin"].includes(role);
  const isInstructor = role === "instructor";

  if (!isAdmin && !isInstructor) {
    const { redirect } = await import("next/navigation");
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(role));
  }

  let rows: string[][] = [];
  let headers: string[] = [];
  let interviewStatusColIndex = -1;
  let roundColIndex = -1;
  let loadError = false;
  let allAssignments: Awaited<ReturnType<typeof getInterviewAssignments>> = [];
  let instructorOptions: { email: string; name: string }[] = [];

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (sheetId) {
    try {
      const [fetchedHeaders, fetchedRows, fetchedAssignments, fetchedUsers] = await Promise.all([
        readRegistrationHeaders(sheetId),
        readMainRegistrationSheet(sheetId),
        getInterviewAssignments(),
        isAdmin ? getSystemUsers() : Promise.resolve([]),
      ]);
      headers = fetchedHeaders;
      interviewStatusColIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "interview");
      roundColIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "round");
      rows = fetchedRows;

      allAssignments = fetchedAssignments;
      instructorOptions = fetchedUsers
        .filter((u) => u.role === "instructor")
        .map((u) => ({ email: u.email, name: displayNameOf(u) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      loadError = true;
    }
  }

  if (loadError) {
    return (
      <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
        <div className="glass-panel noise-overlay p-6 rounded-xl border border-rose-500/25 bg-rose-500/10">
          <h3 className="text-sm font-semibold text-rose-300">Error loading data</h3>
          <p className="mt-1 text-xs text-zinc-500">Unable to load applicants from the registration sheet. Please try again.</p>
        </div>
      </DashboardShell>
    );
  }

  const myAssignments = isInstructor
    ? getAssignmentsForInstructor(allAssignments, session.user.email || "")
    : [];

  const courseOptions = isAdmin
    ? Array.from(
        new Set(
          rows
            .map((r) => normalizeCourseName(r[9] || ""))
            .filter((c): c is string => Boolean(c)),
        ),
      ).sort()
    : [];
  const universityOptions = isAdmin
    ? Array.from(new Set(rows.map((r) => String(r[6] || "").trim()).filter(Boolean))).sort()
    : [];
  const facultyOptions = isAdmin
    ? Array.from(new Set(rows.map((r) => String(r[7] || "").trim()).filter(Boolean))).sort()
    : [];

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Round Allocation Center</h1>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Review applicants, assign interview verdicts, and allocate students to classroom rounds.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/interviews/schedule" className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-2 text-sm text-[var(--text)] transition-colors hover:bg-white/[0.06]">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 7H3a2 2 0 00-2 2v4a2 2 0 002 2h4m18-6h-4a2 2 0 00-2 2v4a2 2 0 002 2h4m-16-2a2 2 0 01-2 2v4a2 2 0 002 2h4m-4 4v-4m0 0a2 2 0 112-2h4a2 2 0 012 2v4a2 2 0 01-2 2h4a2 2 0 01-2-2v-4z" /></svg> Schedule Slots
            </Link>
            <Button variant="ghost">Bulk Update</Button>
          </div>
        </div>

        {/* Assignment manager (admin only) */}
        {isAdmin && (
          <div className="glass-panel noise-overlay p-5 mb-5">
            <AssignmentManager
              assignments={allAssignments}
              instructorOptions={instructorOptions}
              courseOptions={courseOptions}
              universityOptions={universityOptions}
              facultyOptions={facultyOptions}
            />
          </div>
        )}

        {/* Instructor empty state */}
        {isInstructor && myAssignments.length === 0 && (
          <div className="glass-panel noise-overlay p-6 rounded-xl border border-white/[0.05]">
            <h3 className="text-sm font-semibold text-[var(--text)]">No interview assignments yet</h3>
            <p className="mt-1 text-[11px] text-[var(--muted)]">Ask an admin to assign you to an interview round.</p>
          </div>
        )}

        {/* Round allocator */}
        <RoundAllocator
          data={rows}
          headers={headers}
          interviewStatusColIndex={interviewStatusColIndex}
          roundColIndex={roundColIndex}
          role={role}
          lockedAssignments={isInstructor ? myAssignments : []}
        />
      </div>
    </DashboardShell>
  );
}