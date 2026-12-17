import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { notFound, redirect } from "next/navigation";
import {
  getQuizDefinition,
  getQuizQuestions,
  getQuizSections,
  getQuizVariants,
} from "@/lib/quizBankStore";
import { getCourseQuizzes } from "@/lib/courseQuizStore";
import { getAllCourseConfigs } from "@/lib/courseConfigStore";
import { QuizEditorClient } from "./quiz-editor-client";

export default async function QuizEditorPage({
  params,
}: {
  params: Promise<{ quizId: string }>;
}) {
  const session = await getRequiredSession();
  if (!["admin", "system_admin"].includes(session.user.role)) {
    redirect(homePathForRole(session.user.role));
  }

  const { quizId } = await params;
  const quiz = await getQuizDefinition(quizId);
  if (!quiz) notFound();

  const [sections, questions, variants, allBindings, courseConfigs] = await Promise.all([
    getQuizSections(quizId),
    getQuizQuestions(),
    getQuizVariants(quizId),
    getCourseQuizzes(),
    getAllCourseConfigs(),
  ]);

  const bindings = allBindings.filter((binding) => binding.quizId === quizId);
  const courses = courseConfigs
    .filter((config) => config.active && config.course)
    .map((config) => config.course)
    .sort((a, b) => a.localeCompare(b));

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Quiz Editor">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                ASSESSMENT ENGINE // EDITOR
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                {quiz.title}
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Manage sections, questions, randomized exam variants, and active course bindings.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-[var(--text)]">{sections.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Sections</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-[var(--telemetry)]">{variants.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Variants</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-emerald-300">{bindings.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Bindings</p>
              </div>
            </div>
          </div>
        </div>
        <QuizEditorClient
          quiz={quiz}
          sections={sections}
          questions={questions}
          variants={variants}
          bindings={bindings}
          courses={courses}
        />
      </div>
    </DashboardShell>
  );
}
