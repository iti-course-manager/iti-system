"use client";

import { useState, useEffect, useRef } from "react";
import { syncStudentRowAction, pollRoundDataAction } from "./actions";

export type Student = {
  id: string;
  rowNumber: number;
  name: string;
  phone: string;
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  projectGrade?: string;
  quizGrade?: string;
  bonusPoints?: string;
};

export function ClassroomTable({ 
  initialStudents, 
  attendanceDays, 
  taskNames,
  selectedCourse,
  selectedRound
}: { 
  initialStudents: Student[];
  attendanceDays: string[];
  taskNames: string[];
  selectedCourse?: string;
  selectedRound?: string;
}) {
  const [students, setStudents] = useState<Student[]>(initialStudents);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const saveTimeouts = useRef<Record<string, NodeJS.Timeout>>({});
  const pendingSaves = useRef<Set<string>>(new Set());

  const triggerSave = (student: Student) => {
    setSyncingId(student.id);
    pendingSaves.current.add(student.id);
    
    if (saveTimeouts.current[student.id]) {
      clearTimeout(saveTimeouts.current[student.id]);
    }
    
    saveTimeouts.current[student.id] = setTimeout(async () => {
      if (selectedRound) {
        await syncStudentRowAction(selectedRound, student.rowNumber, {
          attendance: student.attendance,
          tasks: student.tasks,
          projectGrade: student.projectGrade,
          quizGrade: student.quizGrade,
          bonusPoints: student.bonusPoints
        });
      }
      pendingSaves.current.delete(student.id);
      setSyncingId(null);
    }, 1000);
  };

  const handleAttendanceChange = (studentId: string, day: string, value: string) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        const newStudent = { ...s, attendance: { ...s.attendance, [day]: value } };
        triggerSave(newStudent);
        return newStudent;
      }
      return s;
    }));
  };

  const handleTaskChange = (studentId: string, task: string, value: string) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        const newStudent = { ...s, tasks: { ...s.tasks, [task]: value } };
        triggerSave(newStudent);
        return newStudent;
      }
      return s;
    }));
  };

  const handleGradeChange = (studentId: string, field: "projectGrade" | "quizGrade" | "bonusPoints", value: string) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        const newStudent = { ...s, [field]: value };
        triggerSave(newStudent);
        return newStudent;
      }
      return s;
    }));
  };

  // Background Polling
  useEffect(() => {
    if (!selectedRound) return;
    
    const interval = setInterval(async () => {
      try {
        const latestRows = await pollRoundDataAction(selectedRound);
        
        const latestStudents = latestRows.map((row, index) => ({
          id: `student-${index}`,
          rowNumber: index + 1, 
          name: row[3] || row[2] || "Unknown",
          phone: row[5] || "Unknown",
          attendance: {
            "day 1": row[14] || "",
            "day 2": row[15] || "",
            "day 3": row[16] || "",
            "day 4": row[17] || "",
            "day 5": row[18] || "",
          }, 
          tasks: {
            "task 1": row[19] || "",
            "task 2": row[20] || "",
            "task 3": row[21] || "",
          },
          projectGrade: row[22] || "",
          quizGrade: row[23] || "",
          bonusPoints: row[24] || "",
        })).filter(s => s.name !== "Name (English)" && !s.name.includes("الاسم"));

        setStudents(prev => prev.map(currentStudent => {
          const updatedStudent = latestStudents.find(ls => ls.id === currentStudent.id);
          if (updatedStudent && !pendingSaves.current.has(currentStudent.id)) {
             return updatedStudent;
          }
          return currentStudent;
        }));
      } catch (e) {
        console.error("Polling error", e);
      }
    }, 10000);
    
    return () => clearInterval(interval);
  }, [selectedRound]);

  const isAutoPass = selectedCourse === "Introduction to Programming Using Python (Level 1)";

  const isDisqualified = (student: Student) => {
    if (isAutoPass) return false;

    // Rule 1: Absent >= 2 days
    let absentCount = 0;
    for (const day of attendanceDays) {
      if (student.attendance[day] === "Absent") absentCount++;
    }

    // Rule 2: Missed tasks >= 2 (empty or 0)
    let missedTasksCount = 0;
    for (const task of taskNames) {
      const val = student.tasks[task];
      if (!val || val.trim() === "" || val === "0") missedTasksCount++;
    }

    return absentCount >= 2 || missedTasksCount >= 2;
  };

  const [searchQuery, setSearchQuery] = useState("");

  const filteredStudents = students.filter(student => {
    if (!searchQuery) return true;
    const formattedPhone = String(student.phone).padStart(11, '0');
    const query = searchQuery.toLowerCase();
    return student.name.toLowerCase().includes(query) || formattedPhone.includes(query);
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <input
          type="text"
          placeholder="Search by phone or name..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full md:w-72 bg-slate-900 border border-slate-700 text-white rounded-md py-2 px-3 text-sm focus:ring-2 focus:ring-accent focus:outline-none placeholder-slate-500 shadow-sm"
        />
      </div>
      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-slate-300">
          <thead className="text-xs text-slate-400 uppercase bg-slate-950 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3 font-medium">Student Name</th>
              <th className="px-4 py-3 font-medium">Phone</th>
              {attendanceDays.map(day => (
                <th key={day} className="px-4 py-3 font-medium capitalize">{day}</th>
              ))}
              {taskNames.map(task => (
                <th key={task} className="px-4 py-3 font-medium capitalize">{task}</th>
              ))}
              <th className="px-4 py-3 font-medium">Project</th>
              <th className="px-4 py-3 font-medium">Quiz</th>
              <th className="px-4 py-3 font-medium">Bonus</th>
              <th className="px-4 py-3 font-medium text-right w-32">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.map(student => {
              const disqualified = isDisqualified(student);
              const formattedPhone = String(student.phone).padStart(11, '0');
              
              return (
                <tr 
                  key={student.id} 
                  className={`border-b border-slate-800 last:border-0 transition-colors ${
                    disqualified ? "bg-red-950/30 hover:bg-red-900/30" : 
                    isAutoPass ? "bg-green-950/20 hover:bg-green-900/20" : "hover:bg-slate-800/50"
                  }`}
                >
                  <td className="px-4 py-3 font-medium text-slate-100">
                    {student.name}
                    {disqualified && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-900/50 border border-red-800 text-red-200">
                        Disqualified
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono">{formattedPhone}</td>
                  
                  {/* Attendance Inputs */}
                  {attendanceDays.map(day => (
                    <td key={day} className="px-4 py-3">
                      <select
                        value={student.attendance[day] || ""}
                        onChange={(e) => handleAttendanceChange(student.id, day, e.target.value)}
                        disabled={syncingId === student.id}
                        className={`w-full border rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50 ${
                          student.attendance[day] === "Absent" ? "border-red-800 bg-red-950 text-red-100" : 
                          student.attendance[day] === "Present" ? "border-green-800 bg-green-950 text-green-100" : 
                          student.attendance[day] === "Excused" ? "border-yellow-800 bg-yellow-950 text-yellow-100" : "border-slate-700 bg-slate-950 text-slate-100"
                        }`}
                      >
                        <option value="" disabled>-</option>
                        <option value="Present">Present</option>
                        <option value="Absent">Absent</option>
                        <option value="Excused">Excused</option>
                      </select>
                    </td>
                  ))}

                  {/* Task Inputs */}
                  {taskNames.map(task => (
                    <td key={task} className="px-4 py-3">
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={student.tasks[task] || ""}
                        onChange={(e) => handleTaskChange(student.id, task, e.target.value)}
                        disabled={syncingId === student.id}
                        placeholder="0"
                        className="w-20 border border-slate-700 bg-slate-950 text-slate-100 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
                      />
                    </td>
                  ))}

                  {/* Project Input */}
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={student.projectGrade || ""}
                      onChange={(e) => handleGradeChange(student.id, "projectGrade", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-20 border border-slate-700 bg-slate-950 text-slate-100 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
                    />
                  </td>

                  {/* Quiz Input */}
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={student.quizGrade || ""}
                      onChange={(e) => handleGradeChange(student.id, "quizGrade", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-20 border border-slate-700 bg-slate-950 text-slate-100 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
                    />
                  </td>

                  {/* Bonus Input */}
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={student.bonusPoints || ""}
                      onChange={(e) => handleGradeChange(student.id, "bonusPoints", e.target.value)}
                      disabled={syncingId === student.id}
                      placeholder="0"
                      className="w-20 border border-slate-700 bg-slate-950 text-slate-100 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
                    />
                  </td>
                  
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      {isAutoPass && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-900/50 border border-green-800 text-green-200">
                          Passed
                        </span>
                      )}
                      {syncingId === student.id && (
                        <span className="text-xs text-slate-500 animate-pulse">Syncing...</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}
