import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getInterviewSlots } from "@/lib/interviewScheduleStore";
import { readMainRegistrationSheet, readRegistrationHeaders } from "@/lib/googleSheets";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { RoundScheduler } from "../schedule-client";

export default async function InterviewSchedulePage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  if (!["admin", "system_admin"].includes(role)) {
    redirect(homePathForRole(role));
  }

  const [slots, headers, rows] = await Promise.all([
    getInterviewSlots(),
    process.env.MAIN_SPREADSHEET_ID ? readRegistrationHeaders(process.env.MAIN_SPREADSHEET_ID).catch(() => [] as string[]) : Promise.resolve([] as string[]),
    process.env.MAIN_SPREADSHEET_ID ? readMainRegistrationSheet(process.env.MAIN_SPREADSHEET_ID).catch(() => [] as string[][]) : Promise.resolve([] as string[][]),
  ]);

  const courseIdx = headers.findIndex((h) => /choose\s*course|course/i.test(String(h || "")));
  const roundIdx = headers.findIndex((h) => String(h || "").trim().toLowerCase() === "round");

  const countByKey = new Map<string, number>();
  if (courseIdx >= 0 && roundIdx >= 0) {
    for (const row of rows) {
      const course = normalizeCourseName(String(row[courseIdx] || "").trim());
      const round = String(row[roundIdx] || "").trim();
      if (!course || !round) continue;
      const key = `${course}@@${round.toLowerCase()}`;
      countByKey.set(key, (countByKey.get(key) || 0) + 1);
    }
  }

  const slotsWithCounts = slots.map((s) => {
    const key = `${normalizeCourseName(s.course)}@@${String(s.roundName || "").trim().toLowerCase()}`;
    const bookedCount = countByKey.get(key) ?? 0;
    return {
      ...s,
      bookedCount,
      capacity: bookedCount, // no manual capacity; keep field for type compat
      status: (s.status === "archived" || s.status === "closed" ? s.status : "open") as typeof s.status,
    };
  });

  const openCount = slotsWithCounts.filter((s) => s.status !== "archived" && s.status !== "closed").length;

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
                Configure interview time windows per course and round. People count is calculated automatically from allocated applicants.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-[var(--text)]">{slotsWithCounts.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Total Slots</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
                <p className="font-mono text-base font-bold text-emerald-300">{openCount}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Open</p>
              </div>
            </div>
          </div>
        </div>
        <RoundScheduler slots={slotsWithCounts} />
      </div>
    </DashboardShell>
  );
}
