import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getQuizDefinitions, getQuizQuestions, getQuizSections, getQuizVariants } from "@/lib/quizBankStore";
import { getCourseQuizzes } from "@/lib/courseQuizStore";
import { QuizListClient } from "./quiz-list-client";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default async function QuizzesPage() {
  const session = await getRequiredSession();
  if (!["admin", "system_admin"].includes(session.user.role)) {
    redirect(homePathForRole(session.user.role));
  }

  const [definitions, questions, sections, variants, bindings] = await Promise.all([
    getQuizDefinitions(),
    getQuizQuestions(),
    getQuizSections(),
    getQuizVariants(),
    getCourseQuizzes(),
  ]);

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
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Question Bank</h1>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Create, import, and manage question banks for course exams.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/quizzes/new" className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-2 text-sm text-[var(--text)] transition-colors hover:bg-white/[0.06]">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2h10v10h-12z" /></svg> New Quiz
            </Link>
            <Button variant="ghost">Import Questions</Button>
          </div>
        </div>

        <QuizListClient quizzes={summaries} />
      </div>
    </DashboardShell>
  );
}