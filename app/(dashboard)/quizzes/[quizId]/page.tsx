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
      <QuizEditorClient
        quiz={quiz}
        sections={sections}
        questions={questions}
        variants={variants}
        bindings={bindings}
        courses={courses}
      />
    </DashboardShell>
  );
}
