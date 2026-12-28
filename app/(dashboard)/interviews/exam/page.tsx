import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { getQuizDefinitions } from "@/lib/quizBankStore";
import { getAllCourseConfigs } from "@/lib/courseConfigStore";
import type { QuizDefinition } from "@/lib/quizBank";
import { ExamStartForm } from "./exam-start-form";
import { AppealsPanel } from "./appeals-panel";
import { getExamAttempts } from "@/lib/examAttemptStore";
import { getExamAppeals } from "@/lib/examAppealStore";

export default async function ExamPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = role === "system_admin" || role === "admin";
  const canDecideAppeals = isAdmin || hasPermission(session.user, "decide_appeals");
  if (!isAdmin && !canDecideAppeals) {
    redirect(homePathForRole(role));
  }

  const [quizzes, courseConfigs, examAttempts, examAppeals] = await Promise.all([
    getQuizDefinitions(),
    getAllCourseConfigs(),
    getExamAttempts().catch(() => []),
    getExamAppeals().catch(() => []),
  ]);
  const courses = courseConfigs
    .filter((c) => c.active && c.course)
    .map((c) => c.course)
    .sort((a, b) => a.localeCompare(b));

  return (
    <DashboardShell role={role} name={session.user.name} title="Exam Kiosk">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                ASSESSMENT KIOSK // LIVE EXAM
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                Interview Exam Kiosk
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Launch timed applicant assessments backed by versioned question banks and screen-focus telemetry.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-4 py-2 text-center">
              <p className="font-mono text-lg font-bold text-[var(--telemetry)]">{quizzes.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Quiz Banks</p>
            </div>
          </div>
        </div>
        {isAdmin && <ExamStartForm quizzes={quizzes as QuizDefinition[]} courses={courses} />}
        <AppealsPanel
          attempts={examAttempts
            .slice()
            .sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""))
            .slice(0, 50)
            .map((a) => ({
              attemptId: a.attemptId,
              course: a.course,
              applicantName: a.applicantName,
              score: a.score,
              maxScore: a.maxScore,
              passMark: a.passMark,
              passed: a.passed,
              status: a.status,
              submittedAt: a.submittedAt,
            }))}
          appeals={examAppeals.slice(0, 50)}
          canDecide={canDecideAppeals}
        />
      </div>
    </DashboardShell>
  );
}
