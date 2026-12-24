import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getQuizDefinitions, getQuizQuestions, getQuizSections, getQuizVariants } from "@/lib/quizBankStore";
import { getCourseQuizzes } from "@/lib/courseQuizStore";
import { getAllCourseConfigs } from "@/lib/courseConfigStore";
import { QuizListClient } from "./quiz-list-client";
import Link from "next/link";
import { Plus } from "lucide-react";

export default async function QuizzesPage() {
  const session = await getRequiredSession();
  if (!["admin", "system_admin"].includes(session.user.role)) {
    redirect(homePathForRole(session.user.role));
  }

  const [definitions, questions, sections, variants, bindings, courseConfigs] = await Promise.all([
    getQuizDefinitions(),
    getQuizQuestions(),
    getQuizSections(),
    getQuizVariants(),
    getCourseQuizzes(),
    getAllCourseConfigs(),
  ]);
  const courseOptions = Array.from(
    new Set([
      ...courseConfigs.filter((c) => c.active && c.course).map((c) => c.course),
      ...bindings.map((b) => b.course).filter(Boolean),
      ...questions.map((q) => q.courseId).filter(Boolean),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  const summaries = definitions
    .map((quiz) => {
      const quizSections = sections.filter((s) => s.quizId === quiz.quizId);
      const sectionIds = new Set(quizSections.map((s) => s.sectionId));
      const quizQuestions = questions.filter((q) => sectionIds.has(q.sectionId));
      const courses = bindings
        .filter((b) => b.quizId === quiz.quizId)
        .map((b) => b.course);
      return {
        quizId: quiz.quizId,
        title: quiz.title,
        description: quiz.description,
        status: quiz.status,
        durationMinutes: quiz.durationMinutes,
        totalMarks: quiz.totalMarks,
        passMark: quiz.passMark,
        version: quiz.version,
        questionCount: quizQuestions.length,
        sectionCount: quizSections.length,
        variantCount: variants.filter((v) => v.quizId === quiz.quizId).length,
        courses,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Question Bank">
      <div className="space-y-5">
        {/* Command Telemetry Header */}
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                ASSESSMENT ENGINE // QUESTION BANK
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                Question Bank &amp; Exam Definitions
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Create, import, and bind versioned question banks to courses and exam kiosks.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                  <p className="font-mono text-base font-bold text-[var(--text)]">{summaries.length}</p>
                  <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Quizzes</p>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                  <p className="font-mono text-base font-bold text-[var(--telemetry)]">{questions.length}</p>
                  <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Questions</p>
                </div>
              </div>
              <Link href="/quizzes/new" className="btn-blood h-10 px-4 text-xs">
                <Plus className="h-4 w-4" aria-hidden="true" /> New Quiz
              </Link>
            </div>
          </div>
        </div>

        <QuizListClient quizzes={summaries} courseOptions={courseOptions} />
      </div>
    </DashboardShell>
  );
}