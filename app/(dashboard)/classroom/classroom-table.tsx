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
};

export function ClassroomTable({ 
  initialStudents, 
  attendanceDays, 
  taskNames 
}: { 
  initialStudents: Student[];
  attendanceDays: string[];
  taskNames: string[];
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

  const isDisqualified = (student: Student) => {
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
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left text-slate-600">
          <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 font-medium">Student Name</th>
              <th className="px-4 py-3 font-medium">Phone</th>
              {attendanceDays.map(day => (
                <th key={day} className="px-4 py-3 font-medium capitalize">{day}</th>
              ))}
              {taskNames.map(task => (
                <th key={task} className="px-4 py-3 font-medium capitalize">{task}</th>
              ))}
              <th className="px-4 py-3 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody>
            {students.map(student => {
              const disqualified = isDisqualified(student);
              
              return (
                <tr 
                  key={student.id} 
                  className={`border-b border-slate-100 last:border-0 transition-colors ${
                    disqualified ? "bg-red-50 hover:bg-red-100" : "hover:bg-slate-50"
                  }`}
                >
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {student.name}
                    {disqualified && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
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
                        className={`w-full border rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 ${
                          student.attendance[day] === "Absent" ? "border-red-300 bg-red-50" : 
                          student.attendance[day] === "Present" ? "border-green-300 bg-green-50" : 
                          student.attendance[day] === "Excused" ? "border-yellow-300 bg-yellow-50" : "border-slate-300 bg-white"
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
                        className="w-20 border border-slate-300 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 bg-white"
                      />
                    </td>
                  ))}
                  
                  <td className="px-4 py-3 text-right">
                    {syncingId === student.id && (
                      <span className="text-xs text-slate-400 animate-pulse">Syncing...</span>
                    )}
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
