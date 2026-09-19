"use client";

import { ATTENDANCE_STATES } from "@/lib/constants";
import { todayISODate } from "@/lib/engine/scoring";
import type { CourseStudent, UserRole } from "@/lib/types";
import { StatusBadge } from "@/components/ui/status-badge";

export function AttendanceTable({
  students,
  days,
  taskCount,
  role,
}: {
  students: CourseStudent[];
  days: string[];
  taskCount: number;
  role: UserRole;
}) {
  const today = todayISODate();

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Student</th>
              {days.map((day) => (
                <th key={day} className="px-3 py-3 font-medium whitespace-nowrap">
                  {day}
                  {day === today ? (
                    <span className="ml-1 rounded bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">
                      Today
                    </span>
                  ) : null}
                </th>
              ))}
              {Array.from({ length: taskCount }, (_, index) => (
                <th key={index} className="px-3 py-3 font-medium">
                  T{index + 1}
                </th>
              ))}
              <th className="px-3 py-3 font-medium">Bonus</th>
              <th className="px-3 py-3 font-medium">Project</th>
              <th className="px-3 py-3 font-medium">Exam</th>
              <th className="px-3 py-3 font-medium">Total</th>
              <th className="px-3 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {students.map((student) => (
              <tr key={student.phone} className="border-t border-slate-100">
                <td className="px-4 py-3">
                  <p className="font-medium text-navy">{student.name}</p>
                  <p className="text-xs text-slate-500">{student.phone}</p>
                </td>
                {days.map((day) => {
                  const locked = role === "coordinator" && day !== today;
                  return (
                    <td key={day} className="px-3 py-2">
                      <select
                        defaultValue={student.attendance[day] ?? ""}
                        disabled={locked}
                        className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                      >
                        <option value="">—</option>
                        {ATTENDANCE_STATES.map((state) => (
                          <option key={state} value={state}>
                            {state === "Excused" ? "Excused (Sick/Emergency)" : state}
                          </option>
                        ))}
                      </select>
                    </td>
                  );
                })}
                {student.tasks.map((grade, index) => (
                  <td key={index} className="px-3 py-2">
                    <input
                      type="number"
                      defaultValue={grade ?? ""}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                    />
                  </td>
                ))}
                <td className="px-3 py-2">
                  <input
                    type="number"
                    defaultValue={student.bonusPoints}
                    disabled={role === "coordinator"}
                    className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-xs disabled:bg-slate-100"
                  />
                </td>
                <td className="px-3 py-2 text-slate-600">{student.projectGrade}</td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    defaultValue={student.examGrade}
                    disabled={role === "coordinator"}
                    className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-xs disabled:bg-slate-100"
                  />
                </td>
                <td className="px-3 py-3 font-semibold text-navy">{student.totalScore}</td>
                <td className="px-3 py-3">
                  <StatusBadge status={student.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}