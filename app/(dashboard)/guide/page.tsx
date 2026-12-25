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
      "Full platform control: users, environment settings, DB <-> Sheets sync, Data Manager, interview allocation, question bank, Exam Kiosk, Live Operations, Live Board, Course Profiles, 360° Student Profiles, Entity Reports, announcements, and chat archive/export.",
  },
  {
    role: "Admin",
    home: "/admin",
    scope:
      "Runs daily operations: Live Operations Hub, Live Board/manual tasks, interviews & slot scheduling, Exam Kiosk, question bank, classrooms, grades/finalization, editable Course Profiles + file uploads, Student Monitor & 360° Student Profiles, Reports Hub, announcements, and chat/group creation. Cannot manage system users, environment settings, or raw Data Manager.",
  },
  {
    role: "Instructor",
    home: "/instructor",
    scope:
      "Scoped to assigned rounds and interview assignments: attendance/grading in /classroom, finalized read-only /grades, scoped /interviews, read-only /courses & /courses/[slug] (no internal notes, applicant counts, or uploader emails), scoped /students/[id] (contact PII redacted), plus announcements and scoped chats. Blocked from /admin/*, /quizzes, /interviews/exam, /interviews/schedule, /students/monitor, /reports, /db-sync, and /data-manager.",
  },
  {
    role: "Coordinator",
    home: "/coordinator",
    scope:
      "Scoped read-oriented operational view across assigned rounds (/coordinator, /classroom, /interviews, /profile, /guide), plus announcements and scoped chats; sensitive writes and admin/assessment/course-management routes remain blocked.",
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
            Every route is gated by sign-in, middleware in <code className="rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-xs text-[var(--text)]">proxy.ts</code>, and server-side checks. The UI adapts to your role, while server actions and loaders strictly enforce permissions before reading or writing data.
          </p>
          <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
            <table className="min-w-full text-left text-[13px]">
              <thead className="bg-[var(--panel-2)] text-[var(--muted)]">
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
            </Link>.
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
          <p>The dashboard shell provides unified keyboard-first navigation across Light and Dark modes without duplicating access beyond your role.</p>
          <BulletList
            items={[
              <><span className="font-semibold text-[var(--text)]">Command Palette (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">Ctrl+K</code>)</span> — jump to permitted routes/actions quickly.</>,
              <><span className="font-semibold text-[var(--text)]">Global Search & Role Sidebar</span> — top-bar search queries role-allowed records; sidebar/mobile drawer show only routes valid for your account.</>,
              <><span className="font-semibold text-[var(--text)]">Unread badges</span> — sidebar shows unread counts for Announcements and Chat (polls/refreshes on navigation/focus).</>,
              <><span className="font-semibold text-[var(--text)]">Theme & Accessibility</span> — Dark/Light toggle persists to profile; focus rings, ARIA tabs, and reduced-motion-safe interactions are supported.</>,
            ]}
          />
        </>
      ),
    },
    {
      id: "data-sources",
      eyebrow: "Hybrid source of truth",
      title: "DB-primary, Sheets backup & file stores",
      icon: Database,
      body: (
        <>
          <p>
            The platform is <span className="font-semibold text-[var(--text)]">DB-primary</span>: live reads/writes use the embedded <span className="font-semibold text-[var(--text)]">LokiJS database</span> (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">data/iti.db.json</code>, gitignored). Google Sheets is the synchronized backup/mirror (manual DB Sync and scheduled 2:00 AM <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/api/cron/sync</code>).
          </p>
          <BulletList
            items={[
              <><span className="font-semibold text-[var(--text)]">Main Spreadsheet</span> — <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">Form_Responses_1</code> and one tab per classroom round. Round tab titles are foreign keys and must never be renamed live.</>,
              <><span className="font-semibold text-[var(--text)]">Settings Spreadsheet</span> — SystemUsers, InterviewAssignments, RoundSettings, FinalizedRounds, ActivityLog, ManualTasks, Announcements/AnnouncementReads, quiz/exam/certificate tabs (resolved via <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">SETTINGS_SPREADSHEET_ID</code>).</>,
              <><span className="font-semibold text-[var(--text)]">DB-only (not Sheets-backed)</span> — Chat channels/messages/reads are kept in DB only (no hard deletes; system_admin can preview/export archive). This avoids Sheets volume limits.</>,
              <><span className="font-semibold text-[var(--text)]">Local file stores</span> — profile photos in <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">./uploads/</code> (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/api/avatar</code>) and course files in <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">./uploads/course-files/</code> (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/api/course-files</code>, magic-byte validated).</>,
            ]}
          />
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
          <p>Interviews is the applicant triage surface over registration rows, backed by scheduled interview slots managed by admins under <span className="font-semibold text-[var(--text)]">/interviews/schedule</span>.</p>
          <BulletList items={[
            <>Verdicts: <span className="font-semibold text-[var(--text)]">Pass</span>, <span className="font-semibold text-[var(--text)]">Waitlist</span>, <span className="font-semibold text-[var(--text)]">Reject</span> (empty = pending).</>,
            <>Interview Pass authorizes course enrollment only; there is <span className="font-semibold text-[var(--text)]">no auto-pass</span> anywhere in classroom or grading workflows.</>,
            <>Admins schedule slots/capacity/fill-rate targets; instructors/coordinators see only interviews inside assigned scopes.</>,
            <>Filters (course, university, faculty aliases, DD/MM/YYYY dates) share the unified server filter engine so preview and bulk operations stay consistent.</>,
          ]} />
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
          <p>Allocation moves interview-passed applicants out of triage into an active classroom round tab.</p>
          <BulletList items={[
            <>Only <span className="font-semibold text-[var(--text)]">system_admin</span> can allocate rounds (server-enforced).</>,
            <>Server re-reads selected rows and allocates only candidates who remain Interview Pass and are not yet assigned to a round.</>,
            <>Allocation writes Round, copies normalized applicant details into the target round tab, records an audit log entry, and emits live SSE updates.</>,
            <>Bulk actions target the full filtered dataset, not just the visible preview rows.</>,
          ]} />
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
          <p>Each round tab powers a live classroom grid for attendance, tasks, project, quiz, and bonus. The shared status engine computes status live using per-round <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">RoundSettings</code>.</p>
          <BulletList items={[
            <>Attendance: <span className="font-semibold text-[var(--text)]">Present / Excused / Not Present</span> (Excused does not count toward disqualification).</>,
            <>Numbered task columns count toward missed-task limits when empty or <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">0</code>. Project/Quiz/Bonus are graded separately and never count as missed tasks.</>,
            <><span className="font-semibold text-[var(--text)]">Disqualification & Pass gates</span> — defaults disqualify at 2+ absences or 3+ missed tasks, or when graded Quiz/Project/Total falls below enabled minimums. Pass requires staying under limits with Quiz above threshold.</>,
            <>Writes resolve target headers dynamically; finalized rounds leave Classrooms and become read-only in Grades.</>,
          ]} />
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
          <p>Admins author course-owned assessments in the Question Bank (<span className="font-semibold text-[var(--text)]">/quizzes</span>) and bind them to courses for delivery through the supervised Exam Kiosk (<span className="font-semibold text-[var(--text)]">/interviews/exam</span>).</p>
          <BulletList items={[
            <>Question types include MCQ, code completion, output trace, essay, and practical prompts organized across sections/variants.</>,
            <>Correct answers never leave the server; client exam payloads receive sanitized questions and signed attempt tokens.</>,
            <>Exam Kiosk tracks screen/tab focus changes, enforces time/token integrity, auto-grades deterministic items server-side, and queues subjective submissions for admin review.</>,
            <>Quiz management, bindings, and the Exam Kiosk are admin/system_admin tools.</>,
          ]} />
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
          <p>Finalization locks a completed round and publishes official weighted totals and statuses in <span className="font-semibold text-[var(--text)]">/grades</span>.</p>
          <BulletList items={[
            <>Admins confirm weights; server computes totals, writes totals and Final Status in a batched update, and sorts the round descending by score.</>,
            <>Finalized rounds vanish from Classrooms, store weights in <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">FinalizedRounds</code>, and display read-only in Grades.</>,
            <>Unfinalizing clears status outputs and finalization tracking for corrections while keeping staff assignment revocation intact by design.</>,
          ]} />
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
          <p>Command dashboards unify operational telemetry, reusable course knowledge bases, and portable entity reports.</p>
          <BulletList items={[
            <><span className="font-semibold text-[var(--text)]">Live Operations Hub (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/admin/operations</code>)</span> — active rounds, interview slot capacity/fill rates, pending exam reviews, and live activity audit feed.</>,
            <><span className="font-semibold text-[var(--text)]">Courses Directory & Profiles</span> — admins edit course overview/syllabus/notes/links and upload syllabus files; instructors see only assigned courses with sensitive fields scrubbed.</>,
            <><span className="font-semibold text-[var(--text)]">Entity PDF & CSV Reports</span> — available on Student/Staff/Course Profiles, Classrooms, Grades, Users, and Reports Hub. Wide tables auto-switch to landscape PDF; CSV outputs neutralize formula injection; instructor exports exclude student phone numbers.</>,
            <><span className="font-semibold text-[var(--text)]">Activity Logs (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/admin/logs</code>)</span> — admin/system_admin audit feed for sign-ins, failures, downloads, and key actions (filterable).</>,
          ]} />
        </>
      ),
    },
    {
      id: "live-board",
      eyebrow: "Operations",
      title: "Live Board & manual task manager",
      icon: Activity,
      body: (
        <>
          <p><span className="font-semibold text-[var(--text)]">/admin/live-board</span> (admin/system_admin) is the real-time operations board for ongoing work.</p>
          <BulletList items={[
            <><span className="font-semibold text-[var(--text)]">Ongoing course cards</span> — active/non-finalized rounds with course, round, schedule time, hall, instructors, and coordinators.</>,
            <><span className="font-semibold text-[var(--text)]">People cards</span> — staff photo/name/role, assigned rounds (with time/hall), manual tasks (with due time/status), and student-enrollment badges (matched by email/phone/national ID). Search and hide-test-accounts filter available (URL-persisted).</>,
            <><span className="font-semibold text-[var(--text)]">Manual task manager</span> — admin/system_admin can create/assign/update/delete manual tasks (e.g. help in exam, update content). Tasks are DB-primary and Sheets-backed.</>,
            <><span className="font-semibold text-[var(--text)]">Report/print</span> — Print report and Export CSV. Tab selection persists in URL (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">?tab=</code>).</>,
          ]} />
        </>
      ),
    },
    {
      id: "communication",
      eyebrow: "Communication",
      title: "Announcements & Chat",
      icon: Users,
      body: (
        <>
          <p>Built-in communication keeps updates and coordination inside the system (all roles can access their allowed channels).</p>
          <BulletList items={[
            <><span className="font-semibold text-[var(--text)]">Announcements (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/announcements</code>)</span> — admin/system_admin can create/archive announcements targeted to everyone, specific roles, and/or specific people. Users see visible announcements, unread/all filter, and mark read. DB-primary + Sheets-backed.</>,
            <><span className="font-semibold text-[var(--text)]">Chat (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/chat</code>)</span> — role groups (Coordination=everyone, Instruction=admins+system_admin+instructors, Admins=admins+system_admin), course-level and round-level groups, task groups, DMs, and admin/system_admin-created custom groups.</>,
            <><span className="font-semibold text-[var(--text)]">Membership/lifecycle</span> — server-side membership enforced. Round/course/task groups auto-hide when finalized/unassigned/removed, but chats are never hard-deleted.</>,
            <><span className="font-semibold text-[var(--text)]">Archive/export</span> — system_admin can preview archived chats and download JSON export. Chat history is DB-only (not Sheets-backed).</>,
          ]} />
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
          <p>Student identity resolves primarily by National ID (with unambiguous phone backfill for legacy records) across internal staff profiles and the student-facing portal.</p>
          <BulletList items={[
            <><span className="font-semibold text-[var(--text)]">360° Student Profiles (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/students/[id]</code>)</span> — combines registration history, classroom attendance/grades, matched exam attempts, and certificates with PDF/CSV export.</>,
            <><span className="font-semibold text-[var(--text)]">Student Monitor (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/students/monitor</code>)</span> — admin directory for cohort search, identity conflicts, and Excel export.</>,
            <><span className="font-semibold text-[var(--text)]">Student Self-Service Portal (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/student-portal</code>)</span> — National ID + phone login (HMAC httpOnly session) to view status/schedule/grades/certificates (Arabic/English).</>,
            <><span className="font-semibold text-[var(--text)]">Certificates & Public Verification (<code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">/verify</code>)</span> — issued for finalized Pass enrollments with valid 14-digit National ID; revocation preserves audit history.</>,
          ]} />
        </>
      ),
    },
    {
      id: "data-manager-safety",
      eyebrow: "Safety",
      title: "Data Manager & DB Sync safety",
      icon: Lock,
      body: (
        <>
          <p>Data Manager and DB Sync are powerful maintenance tools for exceptional cases.</p>
          <BulletList items={[
            <>Data Manager access is limited to <span className="font-semibold text-[var(--text)]">system_admin</span> (middleware + server actions).</>,
            <>Raw cell writes bypass normal guardrails — prefer Interviews/Classroom/Grades/Courses/Users/Settings for normal operations.</>,
            <>DB Sync (Settings/DB Sync) pushes/pulls DB↔Sheets backup. Chat is DB-only; other core collections are backed up to Sheets.</>,
            <>Never rename system tabs or live round titles. Keep credentials in <code className="rounded bg-[var(--panel-2)] px-1 py-0.5 text-xs">.env.local</code> and never commit PII/snapshots.</>,
          ]} />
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
                <div key={item.step} className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-2)] p-4">
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--telemetry)]">Step {item.step}</p>
                    <p className="mt-2 text-sm font-semibold text-[var(--text)]">{item.title}</p>
                    <p className="mt-2 text-xs leading-6 text-[var(--muted)]">{item.detail}</p>
                  </div>
                  {targetHref ? (
                    <Link href={targetHref} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--telemetry)] underline-offset-2 hover:underline">
                      Open <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : (
                    <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)]">Admin / Scoped access</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-[var(--text)]">
            <p className="font-semibold text-amber-700 dark:text-amber-300">Operational rule of thumb</p>
            <p className="mt-1 text-[var(--muted)]">Use the purpose-built module for the workflow step. Use Data Manager/DB Sync only for controlled exceptions with system-admin review.</p>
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
                className="block rounded-lg px-2.5 py-2 text-[13px] text-[var(--muted)] transition-colors hover:bg-[var(--panel-2)] hover:text-[var(--text)]"
              >
                {section.title}
              </a>
            ))}
          </nav>
          <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-2)] p-3 text-xs leading-6 text-[var(--muted)]">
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
                  A complete reference for ITI Course Manager: DB-primary (LokiJS) + Sheets backup architecture, role permissions, interviews/classrooms/finalization, Exam Kiosk, Live Operations, Live Board/manual tasks, Announcements/Chat, Course Profiles, 360° Student Profiles, Student Portal, and PDF/CSV reports.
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
