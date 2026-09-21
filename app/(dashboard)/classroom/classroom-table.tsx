"use client";

import { useState } from "react";
import { syncStudentData } from "./actions";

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
  selectedCourse
}: { 
  initialStudents: Student[];
  attendanceDays: string[];
  taskNames: string[];
  selectedCourse?: string;
}) {
  const [students, setStudents] = useState<Student[]>(initialStudents);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const handleAttendanceChange = async (studentId: string, day: string, value: string) => {
    const student = students.find(s => s.id === studentId);
    if (!student) return;

    const newAttendance = { ...student.attendance, [day]: value };
    const newStudent = { ...student, attendance: newAttendance };
    
    // Optimistic UI Update
    setStudents(prev => prev.map(s => s.id === studentId ? newStudent : s));
    
    // Sync to Server
    setSyncingId(studentId);
    await syncStudentData(newStudent, "attendance", day, value);
    setSyncingId(null);
  };

  const handleTaskChange = async (studentId: string, task: string, value: string) => {
    const student = students.find(s => s.id === studentId);
    if (!student) return;

    const newTasks = { ...student.tasks, [task]: value };
    const newStudent = { ...student, tasks: newTasks };
    
    // Optimistic UI Update
    setStudents(prev => prev.map(s => s.id === studentId ? newStudent : s));
    
    // Sync to Server
    setSyncingId(studentId);
    await syncStudentData(newStudent, "task", task, value);
    setSyncingId(null);
  };

  const handleGradeChange = async (studentId: string, field: "projectGrade" | "quizGrade" | "bonusPoints", value: string) => {
    const student = students.find(s => s.id === studentId);
    if (!student) return;

    const newStudent = { ...student, [field]: value };
    
    // Optimistic UI Update
    setStudents(prev => prev.map(s => s.id === studentId ? newStudent : s));
    
    // Sync to Server (assuming syncStudentData handles generic fields if adapted, otherwise it will just simulate)
    setSyncingId(studentId);
    await syncStudentData(newStudent, field, field, value);
    setSyncingId(null);
  };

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

  return (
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
            {students.map(student => {
              const disqualified = isDisqualified(student);
              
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
                  <td className="px-4 py-3">{student.phone}</td>
                  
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
  );
}
