import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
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
      "Full control: users, environment settings, Data Manager, interview allocation, question bank, and every admin operation.",
  },
  {
    role: "Admin",
    home: "/admin",
    scope:
      "Runs operations: interviews, classrooms, grades, question bank, and dashboards. Cannot manage system users or raw Data Manager.",
  },
  {
    role: "Instructor",
    home: "/classroom (or /instructor dashboard)",
    scope:
      "Works only assigned rounds and assigned interview scopes. Can record attendance/grades and use exam tools in scope; no system settings.",
  },
  {
    role: "Coordinator",
    home: "/coordinator",
    scope:
      "Read-oriented operational view for assigned rounds. Can review dashboards and scoped classroom/interview context; sensitive writes stay restricted.",
  },
] as const;

const WORKFLOW = [
  {
    step: "1",
    title: "Register & triage",
    detail: "Applicants land in the registration sheet. Staff review and mark Interview status (Pass / Waitlist / Reject).",
    href: "/interviews",
  },
  {
    step: "2",
    title: "Allocate to a round",
    detail: "System admins allocate interview-passed rows into a round classroom tab. Allocation is server-checked and logged.",
    href: "/interviews",
  },
  {
    step: "3",
    title: "Run the classroom",
    detail: "Attendance, tasks, project, quiz, and bonus are recorded per round. Status rules compute Pass/Active/Disqualified live.",
    href: "/classroom",
  },
  {
    step: "4",
    title: "Assess & certify",
    detail: "Quiz bank/bindings drive exam attempts. Certificates are issued only for finalized Pass students with a valid National ID.",
    href: "/quizzes",
  },
  {
    step: "5",
    title: "Finalize & publish",
    detail: "Admins finalize with locked weights: totals are written, the sheet is sorted, the round becomes read-only in Grades.",
    href: "/grades",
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
          <span className="mt-0.5 shrink-0 rounded-xl border border-rose-500/25 bg-rose-500/10 p-2.5 text-rose-300">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
              {section.eyebrow}
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-zinc-100">
              {section.title}
            </h2>
          </div>
        </div>
        <div className="mt-4 space-y-3 text-[14px] leading-7 text-zinc-300">
          {section.body}
        </div>
      </div>
    </section>
  );
}

function BulletList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2 text-zinc-300">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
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
            Every route is gated by sign-in and role. The UI is a convenience; server actions
            and pages re-check permissions before reading or writing data.
          </p>
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="min-w-full text-left text-[13px]">
              <thead className="bg-white/[0.04] text-zinc-400">
                <tr>
                  <th className="px-3 py-2 font-semibold">Role</th>
                  <th className="px-3 py-2 font-semibold">Home</th>
                  <th className="px-3 py-2 font-semibold">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {ROLE_ROWS.map((row) => (
                  <tr key={row.role}>
                    <td className="px-3 py-2 font-semibold text-zinc-100">{row.role}</td>
                    <td className="px-3 py-2 font-mono text-xs text-rose-300">{row.home}</td>
                    <td className="px-3 py-2 text-zinc-400">{row.scope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-zinc-500">
            Your current role: <span className="font-semibold text-zinc-200">{role}</span>. Your home:{" "}
            <Link href={home} className="font-semibold text-rose-300 hover:text-rose-200">
              {home}
            </Link>
            .
          </p>
        </>
      ),
    },
    {
      id: "data-sources",
      eyebrow: "Source of truth",
      title: "Data sources (Google Sheets)",
      icon: Database,
      body: (
        <>
          <p>
            The system uses Google Sheets as its database (no SQL). There are two spreadsheets:
            a <span className="font-semibold text-zinc-100">main data</span> file and a
            <span className="font-semibold text-zinc-100"> settings</span> file. Settings are
            never read from the main file.
          </p>
          <BulletList
            items={[
              <>
                <span className="font-semibold text-zinc-100">Form_Responses_1</span> (main) — applicant
                master rows. Computed columns like Interview / Round / Final Status are managed by the app.
              </>,
              <>
                <span className="font-semibold text-zinc-100">Round tabs</span> (main) — one tab per classroom
                round (attendance, tasks, project/quiz/bonus, totals). Tab names are treated as foreign keys.
              </>,
              <>
                <span className="font-semibold text-zinc-100">SystemUsers / InterviewAssignments / RoundSettings /
                FinalizedRounds / ActivityLog</span> (settings) — accounts, scopes, per-round rules, finalization
                records, and audit feed.
              </>,
              <>
                <span className="font-semibold text-zinc-100">Quiz &amp; exam tabs</span> (settings) — quiz definitions,
                sections, questions, variants, course bindings, exam attempts, and certificates.
              </>,
            ]}
          />
          <p className="text-zinc-500">
            Never rename a live round tab. Big writes go through the write queue to respect Sheets quotas.
          </p>
        </>
      ),
    },
    {
      id: "interviews",
      eyebrow: "Pipeline step 1",
      title: "Interviews and triage",
      icon: Users,
      body: (
        <>
          <p>
            Interviews is the triage surface over registration rows. Staff filter applicants and record an
            interview verdict.
          </p>
          <BulletList
            items={[
              <>Verdicts: <span className="font-semibold text-zinc-100">Pass</span>, <span className="font-semibold text-zinc-100">Waitlist</span>, <span className="font-semibold text-zinc-100">Reject</span> (empty = pending).</>,
              <>Interview Pass means the applicant can enter a course round; it does <span className="font-semibold text-zinc-100">not</span> mean they passed the course.</>,
              <>Instructors see only rows inside their own interview assignments; admins see the full pipeline.</>,
              <>Filters (course/university/faculty/date) use the shared interview filter logic so UI and server agree.</>,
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
            Allocation moves interview-passed applicants into a classroom round tab.
          </p>
          <BulletList
            items={[
              <>Only <span className="font-semibold text-zinc-100">system admins</span> can allocate (server-enforced).</>,
              <>The server re-reads each row and only allocates rows that are still interview-pass and not already in a round.</>,
              <>Allocation writes the Round value, copies the row into the round tab, logs activity, and emits a dashboard update.</>,
              <>Bulk/selection actions apply to the full filtered set (not just the visible preview rows).</>,
            ]}
          />
        </>
      ),
    },
    {
      id: "classrooms",
      eyebrow: "Pipeline step 3",
      title: "Classrooms (attendance and grades)",
      icon: CalendarCheck,
      body: (
        <>
          <p>
            Each round tab is a live classroom grid. Staff record attendance and graded work; the system computes
            status from the round&apos;s rules.
          </p>
          <BulletList
            items={[
              <>Attendance uses <span className="font-semibold text-zinc-100">Present / Excused / Not Present</span> (blank means not recorded; legacy values are read compatibly).</>,
              <>Tasks are the numbered task columns. Project, Quiz, and Bonus are tracked separately and are not counted as &quot;missed tasks&quot;.</>,
              <>Writes are targeted by resolved column headers (so dynamic columns are not clobbered) and synced live via SSE.</>,
              <>Finalized rounds leave the active classroom workflow and become read-only in Grades.</>,
            ]}
          />
        </>
      ),
    },
    {
      id: "rules",
      eyebrow: "Grading logic",
      title: "Course rules and disqualification",
      icon: ClipboardCheck,
      body: (
        <>
          <p>
            Status is computed by the shared classroom status engine using the round&apos;s saved settings (with safe defaults when missing).
          </p>
          <BulletList
            items={[
              <>A student is <span className="font-semibold text-zinc-100">Disqualified</span> when absences or missed tasks reach the configured limits, or when a graded quiz/project falls below a configured minimum gate (when that gate is enabled).</>,
              <>A <span className="font-semibold text-zinc-100">missed task</span> is empty or <code className="rounded bg-white/10 px-1 py-0.5 text-xs">0</code>. Excused absence is not counted as an absence.</>,
              <>Pass requires meeting attendance/task/quiz minimums; there is <span className="font-semibold text-zinc-100">no auto-pass</span> anywhere in the system.</>,
              <>Round settings (task/attendance/quiz/project/total rules) are per round and drive both live status and finalize math.</>,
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
            Finalization is the point where a round becomes an official result.
          </p>
          <BulletList
            items={[
              <>Admins set/confirm weights, then the system writes totals and Final Status in one batched update and sorts by total.</>,
              <>A finalized round is locked for classroom editing and shown as read-only in Grades; stored weights keep screen and sheet math consistent.</>,
              <>Unfinalize clears the finalization record/status outputs so the round can be corrected, but staff access remains revoked by design.</>,
              <>Finalize/unfinalize actions are audited and emit dashboard refresh events.</>,
            ]}
          />
        </>
      ),
    },
    {
      id: "profiles-certificates",
      eyebrow: "Student record",
      title: "Profiles and certificates",
      icon: UserRound,
      body: (
        <>
          <p>
            Student identity is resolved by National ID (with safe fallback for legacy rows). The profile view joins
            registration and round enrollments into a read-only career snapshot.
          </p>
          <BulletList
            items={[
              <>The career/profile view is for staff context; students do not have accounts.</>,
              <>Certificates are internal records (and PDF/profile oriented). They are issued only for a <span className="font-semibold text-zinc-100">finalized Pass</span> with a structurally valid National ID.</>,
              <>Only one active certificate exists per student/course/round triple; revoking keeps history (revoke, not delete).</>,
              <>Certificate issue/revoke actions are server-checked against real round/finalization state.</>,
            ]}
          />
        </>
      ),
    },
    {
      id: "quiz-bank",
      eyebrow: "Assessment",
      title: "Quiz bank and bindings",
      icon: BookOpen,
      body: (
        <>
          <p>
            The question bank stores course-owned quiz definitions, sections, questions, and variants. Course bindings
            control which quiz is used for a course.
          </p>
          <BulletList
            items={[
              <>Question types include MCQ, code completion, output trace, essay, and practical (per current bank model).</>,
              <>Correct answers are server-only data; they are never exposed to client-side exam payloads.</>,
              <>Exam attempts record mode/status/score/pass metadata; grading is deterministic for auto-gradable answers.</>,
              <>Question bank management is admin-only; exam/quiz operational flows remain staff-authenticated and audited by server rules.</>,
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
            Data Manager is a raw spreadsheet editor. It is powerful and intentionally restricted.
          </p>
          <BulletList
            items={[
              <>Access is limited to <span className="font-semibold text-zinc-100">system_admin</span> (UI and server actions).</>,
              <>Edits write directly to sheet cells — there is no business-rule guardrail like the classroom/finalize flows.</>,
              <>Prefer normal app flows (Interviews, Classroom, Grades, Users, Settings) for routine operations.</>,
              <>Before risky edits, confirm the target tab/row/column; avoid renaming system tabs or live round tab titles.</>,
              <>Never paste secrets or personal data into shared notes/chats; treat sheet data as sensitive operational data.</>,
            ]}
          />
        </>
      ),
    },
    {
      id: "workflow",
      eyebrow: "End to end",
      title: "Workflow diagram",
      icon: ArrowRight,
      body: (
        <>
          <p>The standard path from applicant to published result:</p>
          <div className="grid gap-3 md:grid-cols-5">
            {WORKFLOW.map((item, index) => (
              <div
                key={item.step}
                className="relative rounded-xl border border-white/10 bg-white/[0.03] p-4"
              >
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-300">
                  Step {item.step}
                </p>
                <p className="mt-2 text-sm font-semibold text-zinc-100">{item.title}</p>
                <p className="mt-2 text-xs leading-6 text-zinc-400">{item.detail}</p>
                <Link
                  href={item.href}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-rose-300 hover:text-rose-200"
                >
                  Open <ArrowRight className="h-3 w-3" />
                </Link>
                {index < WORKFLOW.length - 1 ? (
                  <div className="pointer-events-none absolute -right-2 top-1/2 hidden h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-[#120d10] text-zinc-500 md:flex">
                    <ArrowRight className="h-2.5 w-2.5" />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-[13px] text-amber-100/90">
            <p className="font-semibold text-amber-200">Operational rule of thumb</p>
            <p className="mt-1 text-amber-100/80">
              Use the purpose-built page for the job. Drop to Data Manager only when there is no safe app flow, and
              only with system-admin review.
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
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            On this page
          </p>
          <nav className="mt-3 space-y-1">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="block rounded-lg px-2.5 py-2 text-[13px] text-zinc-400 transition-colors hover:bg-white/[0.04] hover:text-zinc-100"
              >
                {section.title}
              </a>
            ))}
          </nav>
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-6 text-zinc-500">
            This guide is static and role-safe. It contains no student personal data.
          </div>
        </aside>

        <div className="space-y-4">
          <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden p-5 sm:p-6">
            <div className="relative z-[2] flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-300/90">
                  ITI Course Manager
                </p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-100 sm:text-3xl">
                  Operations guide
                </h1>
                <p className="mt-2 max-w-3xl text-sm leading-7 text-zinc-400">
                  A practical reference for the real system: where data lives, what each role can do, and how an
                  applicant moves from registration to a finalized result.
                </p>
              </div>
              <Link
                href={home}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08]"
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
