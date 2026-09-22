"use client";

import { useState } from "react";
import { finalizeCourseSync, unfinalizeCourseSync } from "./actions";
import { useRouter } from "next/navigation";

export type StudentGrade = {
  id: string;
  rowNumber: number;
  name: string;
  phone: string;
  course?: string;
  projectGrade: number;
  examGrade: number;
  bonus: number;
  presentDays: number;
  taskSum: number;
  totalScore: number;
  isDisqualified?: boolean;
};

export function GradesClient({ initialStudents, isAdmin, selectedCourse }: { initialStudents: StudentGrade[], isAdmin: boolean, selectedCourse?: string }) {
  const [students] = useState<StudentGrade[]>(initialStudents);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isUnfinalizing, setIsUnfinalizing] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const router = useRouter();

  const handleFinalize = async () => {
    if (!selectedCourse) return;
    if (!window.confirm(
      `Are you sure you want to finalize "${selectedCourse}"?\n\nThis will:\n• Revoke all staff access to this round\n• Write Succeeded/Disqualified status to the Master Sheet\n\nThis action cannot be undone.`
    )) return;

    setIsSyncing(true);
    setMessage(null);
    
    const result = await finalizeCourseSync(students, selectedCourse);
    
    if (result.success) {
      setMessage({ text: result.message || "Successfully finalized course!", type: "success" });
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to sync.", type: "error" });
    }
    
    setIsSyncing(false);
  };

  const handleUnfinalize = async () => {
    if (!selectedCourse) return;
    if (!window.confirm(
      `Are you sure you want to unfinalize "${selectedCourse}"?\n\nThis will clear the Succeeded/Disqualified statuses in the Master Sheet for students in this round.`
    )) return;

    setIsUnfinalizing(true);
    setMessage(null);
    
    const result = await unfinalizeCourseSync(selectedCourse);
    
    if (result.success) {
      setMessage({ text: result.message || "Successfully unfinalized course!", type: "success" });
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to unfinalize.", type: "error" });
    }
    
    setIsUnfinalizing(false);
  };

  const isAutoPass = selectedCourse === "Introduction to Programming Using Python (Level 1)";

  return (
    <div className="space-y-4">
      {message && (
        <div className={`p-4 rounded-md text-sm ${message.type === "success" ? "bg-green-900/50 border border-green-800 text-green-200" : "bg-red-900/50 border border-red-800 text-red-200"}`}>
          {message.text}
        </div>
      )}

      {isAdmin && (
        <div className="flex justify-end gap-3 mb-4">
          <button
            onClick={handleUnfinalize}
            disabled={isUnfinalizing || isSyncing || !selectedCourse}
            className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent border border-red-800 text-red-400 hover:bg-red-900/30 disabled:opacity-50 disabled:pointer-events-none h-10 px-4 py-2"
          >
            {isUnfinalizing ? "Unfinalizing..." : "Unfinalize Course"}
          </button>
          <button
            onClick={handleFinalize}
            disabled={isSyncing || isUnfinalizing || !selectedCourse}
            className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent bg-accent text-white hover:bg-red-800 disabled:opacity-50 disabled:pointer-events-none h-10 px-4 py-2"
          >
            {isSyncing ? "Finalizing..." : "Finalize Course"}
          </button>
        </div>
      )}

      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto max-h-[70vh] overflow-y-auto relative">
          <table className="w-full text-sm text-left text-slate-300">
            <thead className="text-xs text-slate-400 uppercase bg-[#0f172a] border-b border-slate-800 sticky top-0 z-10 shadow-md">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Present Days</th>
                <th className="px-4 py-3 font-medium">Tasks Sum</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Exam</th>
                <th className="px-4 py-3 font-medium">Bonus</th>
                <th className="px-4 py-3 font-medium text-accent">Total Score</th>
                <th className="px-4 py-3 font-medium text-right w-32">Status</th>
              </tr>
            </thead>
            <tbody>
              {students.map(student => {
                const disqualified = isAutoPass ? false : student.isDisqualified;

                return (
                  <tr 
                    key={student.id} 
                    className={`border-b border-slate-800 last:border-0 transition-colors ${
                      disqualified ? "bg-red-950/30 hover:bg-red-900/30" : 
                      isAutoPass ? "bg-green-950/20 hover:bg-green-900/20" : "hover:bg-slate-800/50"
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-slate-100">{student.name}</td>
                    <td className="px-4 py-3">{student.phone}</td>
                    <td className="px-4 py-3">{student.presentDays} <span className="text-xs text-slate-500">({student.presentDays * 10} pts)</span></td>
                    <td className="px-4 py-3">{student.taskSum}</td>
                    <td className="px-4 py-3">{student.projectGrade}</td>
                    <td className="px-4 py-3">{student.examGrade}</td>
                    <td className="px-4 py-3">{student.bonus} <span className="text-xs text-slate-500">({student.bonus * 2} pts)</span></td>
                    <td className="px-4 py-3 font-bold text-accent">{student.totalScore}</td>
                    <td className="px-4 py-3 text-right">
                      {isAutoPass && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-900/50 border border-green-800 text-green-200">
                          Passed
                        </span>
                      )}
                      {disqualified && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-900/50 border border-red-800 text-red-200">
                          Disqualified
                        </span>
                      )}
                      {!isAutoPass && !disqualified && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-900/50 border border-green-800 text-green-200">
                          Succeeded
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {students.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    No data available. Select a round from the dropdown.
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
