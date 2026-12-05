import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { NewQuizClient } from "./new-quiz-client";

export default async function NewQuizPage() {
  const session = await getRequiredSession();
  if (!["admin", "system_admin"].includes(session.user.role)) {
    redirect(homePathForRole(session.user.role));
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="New Quiz">
      <NewQuizClient />
    </DashboardShell>
  );
}
