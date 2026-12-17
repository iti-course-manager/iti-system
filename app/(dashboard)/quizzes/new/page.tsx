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
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            ASSESSMENT ENGINE // CREATE
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
            New Question Bank
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Define duration, pass threshold, and metadata for a new exam definition before adding sections and questions.
          </p>
        </div>
        <NewQuizClient />
      </div>
    </DashboardShell>
  );
}
