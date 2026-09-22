import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { getRequiredSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function SettingsPage() {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") {
    redirect("/classroom");
  }
  const settings = DEFAULT_SETTINGS;

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="System Settings">
      <form className="max-w-xl space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-sm">
        <p className="text-sm text-slate-400">
          Admin-only variables. Coordinators cannot change these values.
        </p>
        <label className="block text-sm">
          <span className="font-medium text-slate-300">Attendance points per day</span>
          <input
            type="number"
            defaultValue={settings.attendancePoints}
            className="mt-1 w-full rounded-md bg-slate-950 border border-slate-700 text-slate-100 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent placeholder-slate-500"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-300">Bonus multiplier</span>
          <input
            type="number"
            defaultValue={settings.bonusMultiplier}
            className="mt-1 w-full rounded-md bg-slate-950 border border-slate-700 text-slate-100 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent placeholder-slate-500"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-300">Tasks per course</span>
          <input
            type="number"
            defaultValue={settings.tasksPerCourse}
            className="mt-1 w-full rounded-md bg-slate-950 border border-slate-700 text-slate-100 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent placeholder-slate-500"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-300">Disqualify after absences</span>
          <input
            type="number"
            defaultValue={settings.disqualifyAfterAbsences}
            className="mt-1 w-full rounded-md bg-slate-950 border border-slate-700 text-slate-100 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent placeholder-slate-500"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-300">Disqualify after missed tasks</span>
          <input
            type="number"
            defaultValue={settings.disqualifyAfterMissedTasks}
            className="mt-1 w-full rounded-md bg-slate-950 border border-slate-700 text-slate-100 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent placeholder-slate-500"
          />
        </label>
        <button
          type="button"
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-red-800 transition-colors"
        >
          Save settings
        </button>
      </form>
    </DashboardShell>
  );
}
