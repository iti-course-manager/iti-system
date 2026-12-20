import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { getInterviewAssignments, getAssignmentsForInstructor } from "@/lib/interviewAssignments";
import { getSystemUsers } from "@/lib/users";
import { getAllCourseConfigs } from "@/lib/courseConfigStore";
import { displayNameOf } from "@/lib/userProfile";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { signStudentProfileToken } from "@/lib/studentProfileToken";
import { RoundAllocator } from "./round-allocator";
import { AssignmentManager } from "./assignment-manager";
import Link from "next/link";
import { CalendarClock } from "lucide-react";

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

  // Server-side PII & scope scrubbing for non-admins:
  // - Never serialize phone, email, or National ID to non-admin browsers.
  // - For instructors, blank out out-of-scope rows (preserving array index -> sheet rowNumber = index + 2).
  let clientRows = rows;
  const rowProfileTokens: Record<number, string> = {};
  if (!isAdmin) {
    const lowerHeaders = headers.map((h) => String(h || "").toLowerCase().trim());
    const idColIdx = lowerHeaders.findIndex((h) => h === "id" || h.includes("national"));
    const phoneColIdx = lowerHeaders.findIndex((h) => h.includes("phone") || h.includes("mobile"));
    const piiCols = new Set<number>([5]);
    lowerHeaders.forEach((h, i) => {
      if (
        h === "id" ||
        h.includes("national") ||
        h.includes("phone") ||
        h.includes("mobile") ||
        h.includes("email") ||
        h.includes("e-mail")
      ) {
        piiCols.add(i);
      }
    });
    clientRows = rows.map((row, idx) => {
      if (isInstructor) {
        const inScope = myAssignments.some((a) =>
          matchesInterviewFilters(
            {
              timestamp: String(row[0] || ""),
              university: String(row[6] || ""),
              faculty: String(row[7] || ""),
              course: normalizeCourseName(row[9] || "") || String(row[9] || ""),
            },
            {
              course: a.course,
              university: a.universities.length > 0 ? a.universities : a.university,
              faculty: a.faculties.length > 0 ? a.faculties : a.faculty,
              startDate: a.startDate,
              endDate: a.endDate,
            },
          ),
        );
        if (!inScope) return [];
      }
      const token = signStudentProfileToken({
        nationalId: idColIdx !== -1 ? row[idColIdx] || "" : "",
        phone: row[phoneColIdx !== -1 ? phoneColIdx : 5] || "",
        viewerEmail: session.user.email,
      });
      if (token) rowProfileTokens[idx + 2] = token;
      return row.map((cell, colIdx) => (piiCols.has(colIdx) ? "" : cell));
    });
  }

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

  // Courses explicitly configured with InterviewRequired = FALSE auto-accept.
  const courseConfigs = await getAllCourseConfigs().catch(() => []);
  const autoAcceptCourses = courseConfigs
    .filter((c) => !c.interviewRequired)
    .map((c) => c.course);

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
      <div className="space-y-5">
        {/* Command Telemetry Header */}
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                ADMISSIONS PIPELINE // TRIAGE &amp; ALLOCATION
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                Round Allocation Center
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Review applicants, assign interview verdicts, and allocate students to classroom rounds.
              </p>
            </div>
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/interviews/schedule" className="btn-ghost h-9 px-3.5 text-xs">
                  <CalendarClock className="h-4 w-4 text-[var(--telemetry)]" aria-hidden="true" /> Schedule Slots
                </Link>
                <Link href="/interviews/exam" className="btn-blood h-9 px-3.5 text-xs">
                  Exam Kiosk
                </Link>
              </div>
            )}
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
          data={clientRows}
          headers={headers}
          interviewStatusColIndex={interviewStatusColIndex}
          roundColIndex={roundColIndex}
          role={role}
          lockedAssignments={
            isInstructor
              ? myAssignments.map((a) => ({
                  ...a,
                  createdBy: "",
                  instructors: session.user.email ? [session.user.email.toLowerCase().trim()] : [],
                }))
              : []
          }
          rowProfileTokens={rowProfileTokens}
          autoAcceptCourses={autoAcceptCourses}
        />
      </div>
    </DashboardShell>
  );
}