import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getInterviewSlots } from "@/lib/interviewScheduleStore";
import { RoundScheduler } from "../schedule-client";

export default async function InterviewSchedulePage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  if (!["admin", "system_admin"].includes(role)) {
    redirect(homePathForRole(role));
  }

  const slots = await getInterviewSlots();

  return (
    <DashboardShell role={role} name={session.user.name} title="Round Scheduling">
      <RoundScheduler slots={slots} />
    </DashboardShell>
  );
}
