"use client";

import { useMemo, useState } from "react";
import type { InterviewResult, RegistrationStudent } from "@/lib/types";

export function StudentFilterTable({ students }: { students: RegistrationStudent[] }) {
  const [round, setRound] = useState("all");
  const [course, setCourse] = useState("all");
  const [decisions, setDecisions] = useState<Record<string, InterviewResult>>({});

  const rounds = useMemo(
    () => Array.from(new Set(students.map((student) => student.round).filter(Boolean))),
    [students],
  );
  const courses = useMemo(
    () => Array.from(new Set(students.map((student) => student.course).filter(Boolean))),
    [students],
  );

  const filtered = students.filter((student) => {
    if (round !== "all" && student.round !== round) return false;
    if (course !== "all" && student.course !== course) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <select
          value={round}
          onChange={(event) => setRound(event.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All rounds</option>
          {rounds.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <select
          value={course}
          onChange={(event) => setCourse(event.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All courses</option>
          {courses.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90"
        >
          Push accepted to course sheet
        </button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Phone</th>
              <th className="px-4 py-3 font-medium">Round</th>
              <th className="px-4 py-3 font-medium">Course</th>
              <th className="px-4 py-3 font-medium">Interview</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((student) => {
              const key = `${student.name}-${student.phone}`;
              return (
                <tr key={key} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium text-navy">{student.name}</td>
                  <td className="px-4 py-3 text-slate-600">{student.phone}</td>
                  <td className="px-4 py-3">{student.round}</td>
                  <td className="px-4 py-3">{student.course}</td>
                  <td className="px-4 py-3">
                    <select
                      value={decisions[key] ?? "Pending"}
                      onChange={(event) =>
                        setDecisions((current) => ({
                          ...current,
                          [key]: event.target.value as InterviewResult,
                        }))
                      }
                      className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Pass">Pass</option>
                      <option value="Fail">Fail</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
