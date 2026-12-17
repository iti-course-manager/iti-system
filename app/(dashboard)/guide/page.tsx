import type { ReactNode } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Command,
  Database,
  GraduationCap,
  Lock,
  Route,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import type { UserRole } from "@/lib/types";

export const metadata = {
  title: "Guide | ITI Course Manager",
};

type Section = {
  id: string;
  eyebrow: string;
  title: string;
  icon: typeof Route;
  body: ReactNode;
};

const ROLE_ROWS = [
  {
    role: "System admin",
    home: "/admin",
    scope:
      "Full platform control: users, environment settings, DB <-> Sheets sync, Data Manager, interview allocation, question bank, Exam Kiosk, Live Operations, Course Profiles, 360° Student Profiles, and Entity Reports.",
  },
  {
    role: "Admin",
    home: "/admin",
    scope:
      "Runs daily operations: Live Operations Hub, interviews & slot scheduling, Exam Kiosk, question bank, classrooms, grades/finalization, editable Course Profiles + file uploads, Student Monitor & 360° Student Profiles, and Reports Hub. Cannot manage system users, environment settings, or raw Data Manager.",
  },
  {
    role: "Instructor",
    home: "/instructor",
    scope:
      "Scoped to assigned rounds and interview assignments: attendance/grading in /classroom, finalized read-only /grades, scoped /interviews, read-only /courses & /courses/[slug] (no internal notes, applicant counts, or uploader emails), and scoped /students/[id] (contact PII redacted). Blocked from /admin/*, /quizzes, /interviews/exam, /interviews/schedule, /students/monitor, /reports, /db-sync, and /data-manager.",
  },
  {
    role: "Coordinator",
    home: "/coordinator",
    scope:
      "Scoped read-oriented operational view across assigned rounds (/coordinator, /classroom, /interviews, /profile, /guide); sensitive writes and admin, assessment, or course-management routes remain blocked.",
  },
] as const;

type WorkflowItem = {
  step: string;
  title: string;
  detail: string;
  hrefFor: (role: UserRole) => string | null;
};

const WORKFLOW: readonly WorkflowItem[] = [
  {
    step: "1",
    title: "Register & triage",
    detail:
      "Applicants enter via registration & scheduled slots. Staff filter candidates and record Interview verdicts (Pass / Waitlist / Reject).",
    hrefFor: () => "/interviews",
  },
  {
    step: "2",
    title: "Allocate to a round",
    detail:
      "System admins allocate interview-passed applicants into a live classroom round tab. Allocation is server-checked and logged.",
    hrefFor: () => "/interviews",
  },
  {
    step: "3",
    title: "Run the classroom",
    detail:
      "Attendance, tasks, project, quiz, and bonus are tracked per round. Course rules compute Pass / Active / Disqualified live.",
    hrefFor: () => "/classroom",
  },
  {
    step: "4",
    title: "Assess with quiz & kiosk",
    detail:
      "Admins author course-bound quizzes and launch supervised Exam Kiosk sessions with server-side deterministic grading and review.",
    hrefFor: (role) => (role === "admin" || role === "system_admin" ? "/quizzes" : null),
  },
  {
    step: "5",
    title: "Finalize & publish",
    detail:
      "Admins finalize rounds with locked weights: totals are computed, sorted, written back, and published as read-only in Grades.",
    hrefFor: (role) => (role === "coordinator" ? null : "/grades"),
  },
  {
    step: "6",
    title: "Live ops, courses & 360° reports",
    detail:
      "Monitor ongoing rounds and slot fill rates on Live Operations, manage Course Profiles, inspect 360° Student Profiles, and export PDF/CSV reports.",
    hrefFor: (role) =>
      role === "admin" || role === "system_admin"
        ? "/admin/operations"
        : role === "instructor"
          ? "/courses"
          : null,
  },
] as const;

function SectionCard({ section }: { section: Section }) {
  const Icon = section.icon;
  return (
    <section
      id={section.id}
      className="glass-panel hud-ring noise-overlay animate-rise scroll-mt-24 overflow-hidden p-5 sm:p-6"
    >
      <div className="relative z-[2]">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0 rounded-xl border border-rose-500/25 bg-rose-500/10 p-2.5 text-rose-500 dark:text-rose-300">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
              {section.eyebrow}
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-[var(--text)]">
              {section.title}
            </h2>
          </div>
        </div>
        <div className="mt-4 space-y-3 text-[14px] leading-7 text-[var(--muted)]">
          {section.body}
        </div>
      </div>
    </section>
  );
}

function BulletList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2 text-[var(--muted)]">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500 dark:bg-rose-400" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function GuidePage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const home = homePathForRole(role);

  const sections: Section[] = [
    {
      id: "roles",
      eyebrow: "Access model",
      title: "Roles and home pages",
      icon: ShieldCheck,
      body: (
        <>
          <p>
            Every route is gated by sign-in, middleware in <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-xs text-[var(--text)]">proxy.ts</code>, and server-side checks. The UI adapts to your role, while server actions and loaders strictly enforce permissions before reading or writing data.
          </p>
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="min-w-full text-left text-[13px]">
              <thead className="bg-[var(--surface-2)] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 font-semibold text-[var(--text)]">Role</th>
                  <th className="px-3 py-2 font-semibold text-[var(--text)]">Home</th>
                  <th className="px-3 py-2 font-semibold text-[var(--text)]">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {ROLE_ROWS.map((row) => (
                  <tr key={row.role}>
                    <td className="px-3 py-2.5 font-semibold text-[var(--text)]">{row.role}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-[var(--telemetry)]">{row.home}</td>
                    <td className="px-3 py-2.5 text-[var(--muted)]">{row.scope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-[var(--muted)]">
            Your current role: <span className="font-semibold text-[var(--text)]">{role}</span>. Your home:{" "}
            <Link href={home} className="font-semibold text-[var(--telemetry)] underline-offset-2 hover:underline">
              {home}
            </Link>
            .
          </p>
        </>
      ),
    },
    {
      id: "workspace",
      eyebrow: "Command center workspace",
      title: "Navigation, search, palette & themes",
      icon: Command,
      body: (
        <>
          <p>
            The dashboard shell provides unified keyboard-first navigation across Light and Dark modes without duplicating access beyond your role.
          </p>
          <BulletList
            items={[
              <>
                <span className="font-semibold text-[var(--text)]">Command Palette (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">Ctrl+K</code>)</span> — jump straight to permitted routes, search actions, or switch context quickly from anywhere inside the shell.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Global Search &amp; Role Sidebar</span> — the top bar search queries role-allowed records, while the collapsible sidebar and mobile drawer show only routes valid for your account.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Theme &amp; Accessibility</span> — switch between Dark and Light modes anytime from the header toggle; preferences persist on your staff profile alongside full focus rings and ARIA tablists.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "data-sources",
      eyebrow: "Hybrid source of truth",
      title: "Embedded DB, Google Sheets mirror & file stores",
      icon: Database,
      body: (
        <>
          <p>
            The platform runs on a fast embedded <span className="font-semibold text-[var(--text)]">LokiJS database</span> (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">data/iti.db.json</code>, gitignored) paired with a synchronized <span className="font-semibold text-[var(--text)]">Google Sheets mirror</span> (manual sync under <span className="font-semibold text-[var(--text)]">/admin/settings</span> and scheduled 2:00 AM <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/api/cron/sync</code>), plus dedicated local stores for course profiles and uploads.
          </p>
          <BulletList
            items={[
              <>
                <span className="font-semibold text-[var(--text)]">Main Spreadsheet</span> (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">Form_Responses_1</code> &amp; Round tabs) — applicant master rows (with computed Interview / Round / Final Status columns) and one tab per classroom round. Round tab titles act as foreign keys and must never be renamed live.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Settings Spreadsheet</span> (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">SystemUsers</code>, <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">InterviewAssignments</code>, <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">RoundSettings</code>, <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">FinalizedRounds</code>, <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">ActivityLog</code>, plus quiz, exam, slot, and certificate tabs) — read strictly via <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">SETTINGS_SPREADSHEET_ID</code>.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Local Profile &amp; Upload Stores</span> — staff profile photos under <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">./uploads/</code> (served via <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/api/avatar</code>) and Course Profiles metadata in <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">data/course-profiles.json</code> with syllabus attachments in <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">./uploads/course-files/</code> (served via <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/api/course-files</code> with magic-byte validation).
              </>,
            ]}
          />
          <p className="text-sm text-[var(--muted)]">
            High-volume Sheets mutations route through the FIFO write queue to respect Google API rate limits, while staff authentication always verifies live against <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">SystemUsers</code>.
          </p>
        </>
      ),
    },
    {
      id: "interviews",
      eyebrow: "Pipeline step 1",
      title: "Interviews, slot scheduling & triage",
      icon: Users,
      body: (
        <>
          <p>
            Interviews is the applicant triage surface over registration rows, backed by scheduled interview slots managed by admins under <span className="font-semibold text-[var(--text)]">/interviews/schedule</span>.
          </p>
          <BulletList
            items={[
              <>
                Verdicts: <span className="font-semibold text-[var(--text)]">Pass</span>, <span className="font-semibold text-[var(--text)]">Waitlist</span>, <span className="font-semibold text-[var(--text)]">Reject</span> (empty = pending).
              </>,
              <>
                Interview Pass authorizes course enrollment only; there is <span className="font-semibold text-[var(--text)]">no auto-pass</span> anywhere in classroom or grading workflows.
              </>,
              <>
                Admins schedule slots, capacity, and fill-rate targets under <span className="font-semibold text-[var(--text)]">/interviews/schedule</span>; instructors and coordinators see only interviews inside their assigned scopes.
              </>,
              <>
                Filters (course, university, faculty aliases, DD/MM/YYYY dates) share the unified server filter engine so preview and bulk operations stay consistent.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "allocation",
      eyebrow: "Pipeline step 2",
      title: "Round allocation",
      icon: Route,
      body: (
        <>
          <p>
            Allocation moves interview-passed applicants out of triage into an active classroom round tab.
          </p>
          <BulletList
            items={[
              <>
                Only <span className="font-semibold text-[var(--text)]">system_admin</span> users can allocate rounds (strictly enforced in server actions).
              </>,
              <>
                The server re-reads every selected row and allocates only candidates who remain Interview Pass and are not yet assigned to a round.
              </>,
              <>
                Allocation writes the Round column, copies normalized applicant details into the target round tab, records an audit log entry, and emits a live SSE update.
              </>,
              <>
                Bulk actions and allocation target the entire filtered dataset, not just the first 50 preview rows rendered on screen.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "classrooms-rules",
      eyebrow: "Pipeline step 3",
      title: "Classrooms, attendance & grading rules",
      icon: CalendarCheck,
      body: (
        <>
          <p>
            Each round tab powers a live classroom grid where staff record attendance, tasks, project, quiz, and bonus scores. The shared classroom status engine computes status live using per-round <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">RoundSettings</code>.
          </p>
          <BulletList
            items={[
              <>
                Attendance values are <span className="font-semibold text-[var(--text)]">Present / Excused / Not Present</span> (Excused absences do not count toward disqualification).
              </>,
              <>
                Numbered task columns count toward missed-task limits when empty or <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">0</code>. Project, Quiz, and Bonus are graded separately and never count as missed tasks.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Disqualification &amp; Pass gates</span> — defaults disqualify at 2+ absences or 3+ missed tasks, or when graded Quiz/Project falls below enabled minimums. Pass requires staying under limits with Quiz above threshold.
              </>,
              <>
                Writes resolve target headers dynamically to avoid clobbering columns, and finalized rounds automatically leave Classrooms to become read-only in Grades.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "quiz-bank",
      eyebrow: "Pipeline step 4",
      title: "Quiz bank, bindings & supervised Exam Kiosk",
      icon: BookOpen,
      body: (
        <>
          <p>
            Administrators author course-owned assessments in the Question Bank (<span className="font-semibold text-[var(--text)]">/quizzes</span>) and bind them to courses for delivery through the supervised Exam Kiosk (<span className="font-semibold text-[var(--text)]">/interviews/exam</span>).
          </p>
          <BulletList
            items={[
              <>
                Question types include MCQ, code completion, output trace, essay, and practical prompts organized across quiz sections and variants.
              </>,
              <>
                Correct answers never leave the server; client exam payloads only receive sanitized questions and signed attempt tokens.
              </>,
              <>
                The Exam Kiosk tracks screen/tab focus changes, enforces time/token integrity, auto-grades deterministic items server-side, and queues subjective submissions for admin review on <span className="font-semibold text-[var(--text)]">Live Operations</span>.
              </>,
              <>
                Quiz management, bindings, and the Exam Kiosk are admin/system_admin tools; instructors and coordinators are blocked by <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">proxy.ts</code> and server checks.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "finalization",
      eyebrow: "Pipeline step 5",
      title: "Finalization and publication",
      icon: GraduationCap,
      body: (
        <>
          <p>
            Finalization locks a completed round and publishes official weighted totals and statuses in <span className="font-semibold text-[var(--text)]">/grades</span>.
          </p>
          <BulletList
            items={[
              <>
                Admins confirm percentage weights; the server runs <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">computeWeightedTotal</code>, writes totals and Final Status in a batched update, and sorts the round descending by score.
              </>,
              <>
                Finalized rounds vanish from Classrooms, store weights in <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">FinalizedRounds</code> so UI and sheet math always match, and display read-only to instructors and admins in Grades.
              </>,
              <>
                Unfinalizing clears status outputs and finalization tracking for corrections while keeping staff assignment revocation intact by design.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "operations-courses-reports",
      eyebrow: "Pipeline step 6",
      title: "Live Operations, Course Profiles & Entity Reports",
      icon: Activity,
      body: (
        <>
          <p>
            Beyond daily round grading, command dashboards unify operational telemetry, reusable course knowledge bases, and portable entity reports.
          </p>
          <BulletList
            items={[
              <>
                <span className="font-semibold text-[var(--text)]">Live Operations Hub (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/admin/operations</code>)</span> — for admin and system_admin: tracks active rounds, upcoming interview slot capacity &amp; fill rates, pending exam reviews needing grading, and the live activity audit feed.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Courses Directory &amp; Profiles (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/courses</code>, <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/courses/[slug]</code>)</span> — admins edit course overview, syllabus, internal notes, external links, and upload syllabus files (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/api/course-files</code> with size + magic-byte checks), plus view every round run for that course. Instructors see only their assigned courses with applicant counts, internal notes, and uploader emails scrubbed.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Entity PDF &amp; CSV Reports (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">EntityReportMenu</code> &amp; <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/reports</code>)</span> — available directly on Student Profiles, Staff Profiles, Course Profiles, Classrooms, and Grades, plus the central Reports Hub. Wide tables auto-switch to landscape PDF, CSV outputs neutralize formula injection, and instructor exports automatically exclude student phone numbers.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "profiles-certificates",
      eyebrow: "Student record & portal",
      title: "360° Student Profiles, Student Portal & Certificates",
      icon: UserRound,
      body: (
        <>
          <p>
            Student identity resolves primarily by National ID (with unambiguous phone backfill for legacy records) across both internal staff profiles and the student-facing portal.
          </p>
          <BulletList
            items={[
              <>
                <span className="font-semibold text-[var(--text)]">360° Student Profiles (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/students/[id]</code>)</span> — combines registration history, classroom attendance/grades, server-matched exam attempts, and certificates into a full profile with PDF/CSV export. Accessible to admins and scoped instructors (phone, email, and National ID redacted for instructors).
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Student Monitor (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/students/monitor</code>)</span> — admin directory for searching across cohorts, inspecting identity conflicts, and exporting Excel workbooks.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Student Self-Service Portal (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/student-portal</code>)</span> — students authenticate using their registered National ID + phone number via an HMAC-signed httpOnly session cookie (bilingual Arabic RTL / English UI) to view their application status, interview schedule, round grades, and issued certificates.
              </>,
              <>
                <span className="font-semibold text-[var(--text)]">Certificates &amp; Public Verification (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/verify</code>)</span> — issued strictly for finalized Pass enrollments with a valid 14-digit National ID (one active cert per student/course/round; revocation preserves audit history). Anyone can confirm authenticity on <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">/verify</code>.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "data-manager-safety",
      eyebrow: "Safety",
      title: "Data Manager safety",
      icon: Lock,
      body: (
        <>
          <p>
            Data Manager is a raw spreadsheet editor designed only for exceptional recovery or bulk maintenance tasks.
          </p>
          <BulletList
            items={[
              <>
                Access is strictly limited to <span className="font-semibold text-[var(--text)]">system_admin</span> in both middleware (<code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">proxy.ts</code>) and server actions.
              </>,
              <>
                Raw cell writes bypass classroom, status, and finalization guardrails — always prefer <span className="font-semibold text-[var(--text)]">Interviews, Classroom, Grades, Courses, Users,</span> and <span className="font-semibold text-[var(--text)]">Settings</span> for normal operations.
              </>,
              <>
                Confirm target tab, row index, and column headers before saving, and never rename system tabs or live round titles.
              </>,
              <>
                Treat sheet data as confidential PII; keep credentials in <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-xs">.env.local</code> and never commit database snapshots or student records.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "workflow",
      eyebrow: "End to end",
      title: "Workflow map",
      icon: ClipboardCheck,
      body: (
        <>
          <p>The end-to-end lifecycle from applicant registration to verified reporting:</p>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {WORKFLOW.map((item) => {
              const targetHref = item.hrefFor(role);
              return (
                <div
                  key={item.step}
                  className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4"
                >
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--telemetry)]">
                      Step {item.step}
                    </p>
                    <p className="mt-2 text-sm font-semibold text-[var(--text)]">{item.title}</p>
                    <p className="mt-2 text-xs leading-6 text-[var(--muted)]">{item.detail}</p>
                  </div>
                  {targetHref ? (
                    <Link
                      href={targetHref}
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--telemetry)] underline-offset-2 hover:underline"
                    >
                      Open <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : (
                    <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                      Admin / Scoped access
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-[var(--text)]">
            <p className="font-semibold text-amber-700 dark:text-amber-300">Operational rule of thumb</p>
            <p className="mt-1 text-[var(--muted)]">
              Always use the purpose-built module for the workflow step. Use Data Manager only for controlled exceptions with system-admin review.
            </p>
          </div>
        </>
      ),
    },
  ];

  return (
    <DashboardShell role={role} name={session.user.name} title="System Guide">
      <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="glass-panel hud-ring noise-overlay h-fit p-4 xl:sticky xl:top-4">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
            On this page
          </p>
          <nav aria-label="Guide sections" className="mt-3 space-y-1">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="block rounded-lg px-2.5 py-2 text-[13px] text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                {section.title}
              </a>
            ))}
          </nav>
          <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs leading-6 text-[var(--muted)]">
            This guide is role-safe and contains no student personal data.
          </div>
        </aside>

        <div className="space-y-4">
          <div className="glass-panel hud-brackets mesh-crimson animate-rise overflow-hidden p-5 sm:p-6">
            <div className="relative z-[2] flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                  COMMAND MANUAL // SYSTEM GUIDE
                </p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
                  Operations guide
                </h1>
                <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--muted)]">
                  A complete reference for the ITI Course Manager platform: hybrid LokiJS + Google Sheets architecture, role permissions, end-to-end interview &amp; classroom workflows, Exam Kiosk, Live Operations, Course Profiles, 360° Student Profiles, Student Portal, and PDF/CSV Entity Reports.
                </p>
              </div>
              <Link
                href={home}
                className="btn-ghost h-10 shrink-0 px-3.5 text-xs"
              >
                Go to my home <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {sections.map((section) => (
            <SectionCard key={section.id} section={section} />
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
