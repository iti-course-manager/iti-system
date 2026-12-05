import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getQuizDefinitions, getQuizQuestions, getQuizSections, getQuizVariants } from "@/lib/quizBankStore";
import { getCourseQuizzes } from "@/lib/courseQuizStore";
import { QuizListClient } from "./quiz-list-client";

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
      <QuizListClient quizzes={summaries} />
    </DashboardShell>
  );
}
