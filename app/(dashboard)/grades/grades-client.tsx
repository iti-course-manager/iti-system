"use client";

import { useState } from "react";
import { finalizeCourseSync } from "./actions";

export type StudentGrade = {
  id: string;
  rowNumber: number;
  name: string;
  phone: string;
  projectGrade: number;
  examGrade: number;
  bonus: number;
  presentDays: number;
  taskSum: number;
  totalScore: number;
};

export function GradesClient({ initialStudents, isAdmin }: { initialStudents: StudentGrade[], isAdmin: boolean }) {
  const [students] = useState<StudentGrade[]>(initialStudents);
  const [isSyncing, setIsSyncing] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const handleFinalize = async () => {
    setIsSyncing(true);
    setMessage(null);
    
    // In a full implementation, you might let Admins edit examGrade/bonus here before syncing.
    // For now, we push the calculated snapshot back to Sheets.
    
    const result = await finalizeCourseSync(students);
    
    if (result.success) {
      setMessage({ text: "Successfully finalized course and synced to Google Sheets!", type: "success" });
    } else {
      setMessage({ text: result.error || "Failed to sync.", type: "error" });
    }
    
    setIsSyncing(false);
  };

  return (
    <div className="space-y-4">
      {message && (
        <div className={`p-4 rounded-md text-sm ${message.type === "success" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
          {message.text}
        </div>
      )}

      {isAdmin && (
        <div className="flex justify-end mb-4">
          <button
            onClick={handleFinalize}
            disabled={isSyncing}
            className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:pointer-events-none h-10 px-4 py-2"
          >
            {isSyncing ? "Syncing to Sheets..." : "Finalize Course"}
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-slate-600">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Present Days</th>
                <th className="px-4 py-3 font-medium">Tasks Sum</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Exam</th>
                <th className="px-4 py-3 font-medium">Bonus</th>
                <th className="px-4 py-3 font-medium text-indigo-700">Total Score</th>
              </tr>
            </thead>
            <tbody>
              {students.map(student => (
                <tr key={student.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-900">{student.name}</td>
                  <td className="px-4 py-3">{student.phone}</td>
                  <td className="px-4 py-3">{student.presentDays} <span className="text-xs text-slate-400">({student.presentDays * 10} pts)</span></td>
                  <td className="px-4 py-3">{student.taskSum}</td>
                  <td className="px-4 py-3">{student.projectGrade}</td>
                  <td className="px-4 py-3">{student.examGrade}</td>
                  <td className="px-4 py-3">{student.bonus} <span className="text-xs text-slate-400">({student.bonus * 2} pts)</span></td>
                  <td className="px-4 py-3 font-bold text-indigo-700">{student.totalScore}</td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
