import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { getInterviewAssignments, getAssignmentsForInstructor } from "@/lib/interviewAssignments";
import { getSystemUsers } from "@/lib/users";
import { displayNameOf } from "@/lib/userProfile";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { RoundAllocator } from "./round-allocator";
import { AssignmentManager } from "./assignment-manager";

export default async function InterviewsPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = ['admin', 'system_admin'].includes(role);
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
      // These four reads are mutually independent — run them concurrently so
      // one slow Sheets round-trip can't stack timeouts behind the others.
      // Each reader catches its own errors and falls back to empty data.
      const [fetchedHeaders, fetchedRows, fetchedAssignments, fetchedUsers] = await Promise.all([
        readRegistrationHeaders(sheetId),
        readMainRegistrationSheet(sheetId),
        getInterviewAssignments(),
        isAdmin ? getSystemUsers() : Promise.resolve([]),
      ]);
      headers = fetchedHeaders;
      interviewStatusColIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "interview");
      // Allocation marker: a non-empty Round cell means the row was already
      // allocated to a classroom (written by updateRoundStatuses, cleared by
      // kick). The allocator hides such rows to prevent double-booking.
      roundColIndex = headers.findIndex((h) => String(h).toLowerCase().trim() === "round");
      rows = fetchedRows;

      // Instructors only see rows covered by their own assignments.
      allAssignments = fetchedAssignments;
      instructorOptions = fetchedUsers
        .filter((u) => u.role === "instructor")
        .map((u) => ({ email: u.email, name: displayNameOf(u) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      console.error("Failed to fetch applicants:", error);
      loadError = true;
    }
  } else {
    loadError = true;
  }

  if (loadError) {
    return (
      <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300 animate-pop">
          Error loading data.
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
      {isAdmin && (
        <AssignmentManager
          assignments={allAssignments}
          instructorOptions={instructorOptions}
          courseOptions={courseOptions}
          universityOptions={universityOptions}
          facultyOptions={facultyOptions}
        />
      )}
      {isInstructor && myAssignments.length === 0 ? (
        <div className="glass-panel p-6 text-sm text-zinc-400">
          No interview assignments yet. Ask an admin to assign you to an interview round.
        </div>
      ) : (
        <RoundAllocator
          data={rows}
          headers={headers}
          interviewStatusColIndex={interviewStatusColIndex}
          roundColIndex={roundColIndex}
          role={role}
          lockedAssignments={isInstructor ? myAssignments : []}
        />
      )}
    </DashboardShell>
  );
}
