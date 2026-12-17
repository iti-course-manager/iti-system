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

  const openCount = slots.filter((s) => s.status === "open").length;

  return (
    <DashboardShell role={role} name={session.user.name} title="Round Scheduling">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                INTERVIEW SCHEDULER // TIME SLOTS
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                Round Interview Scheduling
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Configure interview time windows, capacity limits, and slot availability per course and round.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-[var(--text)]">{slots.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Total Slots</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-emerald-300">{openCount}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Open</p>
              </div>
            </div>
          </div>
        </div>
        <RoundScheduler slots={slots} />
      </div>
    </DashboardShell>
  );
}
