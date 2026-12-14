import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getQuizDefinitions } from "@/lib/quizBankStore";
import type { QuizDefinition } from "@/lib/quizBank";
import { ExamStartForm } from "./exam-start-form";

export default async function ExamPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  if (role !== "system_admin" && role !== "admin") {
    redirect(homePathForRole(role));
  }

  const quizzes = await getQuizDefinitions();

  return (
    <DashboardShell role={role} name={session.user.name} title="Exam Kiosk">
      <ExamStartForm quizzes={quizzes as QuizDefinition[]} />
    </DashboardShell>
  );
}
