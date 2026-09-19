import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { getRequiredSession } from "@/lib/session";

export default async function SettingsPage() {
  const session = await getRequiredSession();
  const settings = DEFAULT_SETTINGS;

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="System Settings">
      <form className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-600">
          Admin-only variables. Coordinators cannot change these values.
        </p>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Attendance points per day</span>
          <input
            type="number"
            defaultValue={settings.attendancePoints}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Bonus multiplier</span>
          <input
            type="number"
            defaultValue={settings.bonusMultiplier}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Tasks per course</span>
          <input
            type="number"
            defaultValue={settings.tasksPerCourse}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Disqualify after absences</span>
          <input
            type="number"
            defaultValue={settings.disqualifyAfterAbsences}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Disqualify after missed tasks</span>
          <input
            type="number"
            defaultValue={settings.disqualifyAfterMissedTasks}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"
          />
        </label>
        <button
          type="button"
          className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white"
        >
          Save settings
        </button>
      </form>
    </DashboardShell>
  );
}
