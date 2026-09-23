"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncStudentRowAction, addRoundColumnAction, removeRoundColumnAction, deleteRoundAction, kickStudentFromRoundAction, toggleStaffForRound } from "./actions";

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
  selectedRound,
  startColIndex,
  canManageStructure,
  isAdmin,
  staffList
}: { 
  initialStudents: Student[];
  attendanceDays: string[];
  taskNames: string[];
  selectedCourse?: string;
  selectedRound?: string;
  startColIndex: number;
  canManageStructure: boolean;
  isAdmin: boolean;
  staffList?: { email: string; name: string; isAssigned: boolean }[];
}) {
  const router = useRouter();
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
        // Compute dynamically
        const values: string[] = [];
        attendanceDays.forEach(day => values.push(student.attendance[day] || ""));
        taskNames.forEach(task => values.push(student.tasks[task] || ""));
        values.push(student.projectGrade || "");
        values.push(student.quizGrade || "");
        values.push(student.bonusPoints || "");

        await syncStudentRowAction(
          selectedRound, 
          student.rowNumber, 
          startColIndex, 
          values, 
          {
            attendance: student.attendance,
            tasks: student.tasks,
            projectGrade: student.projectGrade,
            quizGrade: student.quizGrade,
            bonusPoints: student.bonusPoints
          }
        );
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

  // Real-time SSE Sync
  useEffect(() => {
    if (!selectedRound) return;

    const eventSource = new EventSource('/api/stream');

    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.ping) return;
        
        if (payload.roundName === selectedRound && payload.rowNumber && payload.data) {
          setStudents((prev) => prev.map((currentStudent) => {
            if (currentStudent.rowNumber === payload.rowNumber && !pendingSaves.current.has(currentStudent.id)) {
              return {
                ...currentStudent,
                ...payload.data
              };
            }
            return currentStudent;
          }));
        }
      } catch (e) {
        console.error("SSE parse error", e);
      }
    };

    eventSource.onerror = (e) => {
      console.warn("SSE connection reconnecting...");
      // EventSource automatically reconnects
    };

    return () => {
      eventSource.close();
    };
  }, [selectedRound]);

  useEffect(() => {
    setStudents(initialStudents);
  }, [initialStudents]);

  const isAutoPass = selectedCourse === "Introduction to Programming Using Python (Level 1)";

  const isDisqualified = (student: Student) => {
    if (isAutoPass) return false;

    // Rule 1: Absent >= 2 days
    let absentCount = 0;
    for (const day of attendanceDays) {
      if (student.attendance[day] === "Absent") absentCount++;
    }

    // Rule 2: Missed tasks >= 3 (empty or 0)
    let missedTasksCount = 0;
    for (const task of taskNames) {
      const val = student.tasks[task];
      if (!val || val.trim() === "" || val === "0") missedTasksCount++;
    }

    return absentCount >= 2 || missedTasksCount >= 3;
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [isManipulating, setIsManipulating] = useState(false);

  const filteredStudents = students.filter(student => {
    if (!searchQuery) return true;
    const formattedPhone = String(student.phone).padStart(11, '0');
    const query = searchQuery.toLowerCase();
    return student.name.toLowerCase().includes(query) || formattedPhone.includes(query);
  });

  const handleAddDay = async () => {
    if (!selectedRound) return;
    setIsManipulating(true);
    try {
      const insertIdx = startColIndex + attendanceDays.length;
      const headerName = `Day ${attendanceDays.length + 1}`;
      await addRoundColumnAction(selectedRound, insertIdx, headerName);
      router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleRemoveDay = async () => {
    if (!selectedRound || attendanceDays.length === 0) return;
    setIsManipulating(true);
    try {
      const deleteIdx = startColIndex + attendanceDays.length - 1;
      await removeRoundColumnAction(selectedRound, deleteIdx);
      router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleAddTask = async () => {
    if (!selectedRound) return;
    setIsManipulating(true);
    try {
      const insertIdx = startColIndex + attendanceDays.length + taskNames.length;
      const headerName = `Task ${taskNames.length + 1}`;
      await addRoundColumnAction(selectedRound, insertIdx, headerName);
      router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleRemoveTask = async () => {
    if (!selectedRound || taskNames.length === 0) return;
    setIsManipulating(true);
    try {
      const deleteIdx = startColIndex + attendanceDays.length + taskNames.length - 1;
      await removeRoundColumnAction(selectedRound, deleteIdx);
      router.refresh();
    } finally {
      setIsManipulating(false);
    }
  };

  const handleDeleteRound = async () => {
    if (!selectedRound) return;
    if (!window.confirm(`Are you sure you want to completely delete the round "${selectedRound}"? This cannot be undone.`)) return;
    
    setIsManipulating(true);
    try {
      const result = await deleteRoundAction(selectedRound);
      if (result.success) {
        router.push("/classroom");
        router.refresh();
      } else {
        alert(result.error || "Failed to delete round");
      }
    } finally {
      setIsManipulating(false);
    }
  };

  const handleKick = async (phone: string, name: string) => {
    if (!selectedRound) return;
    if (!window.confirm(`Are you sure you want to kick ${name} from ${selectedRound}? They will be returned to the interview pool.`)) return;
    
    setIsManipulating(true);
    try {
      const result = await kickStudentFromRoundAction(phone, selectedRound);
      if (result.success) {
        router.refresh();
      } else {
        alert(result.error || "Failed to kick student");
      }
    } finally {
      setIsManipulating(false);
    }
  };

  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);

  const StaffToggleItem = ({ staff, selectedRound }: { staff: { email: string; name: string; isAssigned: boolean }, selectedRound: string }) => {
    const [isAssigned, setIsAssigned] = useState(staff.isAssigned);
    const [isPending, startTransition] = useTransition();

    const handleToggle = () => {
      if (!selectedRound) return;
      const newStatus = !isAssigned;
      setIsAssigned(newStatus); // Optimistic UI
      
      startTransition(async () => {
        const result = await toggleStaffForRound(staff.email, selectedRound, newStatus);
        if (!result.success) {
          setIsAssigned(!newStatus); // Revert on failure
          alert(result.error || "Failed to toggle staff");
        } else {
          router.refresh();
        }
      });
    };

    return (
      <li className="flex items-center justify-between bg-slate-900 p-3 rounded-lg border border-slate-800">
        <div>
          <div className="text-sm font-medium text-slate-200">{staff.name}</div>
          <div className="text-xs text-slate-500">{staff.email}</div>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input 
            type="checkbox" 
            className="sr-only peer" 
            checked={isAssigned} 
            onChange={handleToggle} 
            disabled={isPending || isManipulating} 
          />
          <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-accent disabled:opacity-50"></div>
        </label>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-4">
        {canManageStructure && (
          <div className="flex flex-wrap items-center gap-2 bg-[#0f172a] p-2 rounded-lg border border-slate-800">
            <span className="text-xs text-slate-400 font-medium px-2 uppercase tracking-wider">Manage Structure</span>
            <button onClick={handleAddDay} disabled={isManipulating} className="bg-blue-900/50 hover:bg-blue-800 text-blue-200 text-xs px-3 py-1.5 rounded disabled:opacity-50">+ Add Day</button>
            <button onClick={handleRemoveDay} disabled={isManipulating || attendanceDays.length === 0} className="bg-red-900/50 hover:bg-red-800 text-red-200 text-xs px-3 py-1.5 rounded disabled:opacity-50">- Remove Day</button>
            <div className="w-px h-6 bg-slate-700 mx-1"></div>
            <button onClick={handleAddTask} disabled={isManipulating} className="bg-green-900/50 hover:bg-green-800 text-green-200 text-xs px-3 py-1.5 rounded disabled:opacity-50">+ Add Task</button>
            <button onClick={handleRemoveTask} disabled={isManipulating || taskNames.length === 0} className="bg-red-900/50 hover:bg-red-800 text-red-200 text-xs px-3 py-1.5 rounded disabled:opacity-50">- Remove Task</button>
            {isAdmin && (
              <>
                <button onClick={() => setIsStaffModalOpen(true)} disabled={isManipulating} className="bg-purple-900/50 hover:bg-purple-800 text-purple-200 border border-purple-700 ml-4 text-xs px-3 py-1.5 rounded shadow-sm disabled:opacity-50 transition-colors">
                  Assign Staff
                </button>
                <button onClick={handleDeleteRound} disabled={isManipulating} className="bg-red-900/50 hover:bg-red-800 text-red-200 border border-red-700 ml-2 text-xs px-3 py-1.5 rounded shadow-sm disabled:opacity-50 transition-colors">
                  Delete Round
                </button>
              </>
            )}
          </div>
        )}
        <input
          type="text"
          placeholder="Search by phone or name..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full md:w-72 bg-slate-900 border border-slate-700 text-white rounded-md py-2 px-3 text-sm focus:ring-2 focus:ring-accent focus:outline-none placeholder-slate-500 shadow-sm ml-auto"
        />
      </div>

      {isStaffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#0f172a] rounded-xl border border-slate-800 shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/50">
              <h2 className="text-lg font-semibold text-white">Assign Staff to {selectedRound}</h2>
              <button onClick={() => setIsStaffModalOpen(false)} className="text-slate-400 hover:text-white transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {staffList && staffList.length > 0 ? (
                <ul className="space-y-3">
                  {staffList.map(staff => (
                    <StaffToggleItem key={staff.email} staff={staff} selectedRound={selectedRound || ""} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-400 text-center py-4">No instructors or coordinators found.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-slate-300">
          <thead className="text-xs text-slate-400 uppercase bg-slate-950 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3 font-medium">Student Name</th>
              <th className="px-4 py-3 font-medium">Phone</th>
              {attendanceDays.map((day, index) => (
                <th key={`attendance-header-${day}-${index}`} className="px-4 py-3 font-medium capitalize">{day}</th>
              ))}
              {taskNames.map((task, index) => (
                <th key={`task-header-${task}-${index}`} className="px-4 py-3 font-medium capitalize">{task}</th>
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
                  {attendanceDays.map((day, index) => (
                    <td key={`attendance-cell-${student.id}-${day}-${index}`} className="px-4 py-3">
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
                  {taskNames.map((task, index) => (
                    <td key={`task-cell-${student.id}-${task}-${index}`} className="px-4 py-3">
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
                      {isAdmin && (
                        <button
                          onClick={() => handleKick(student.phone, student.name)}
                          disabled={isManipulating}
                          className="mt-1 bg-red-950/80 border border-red-900 hover:bg-red-900 text-red-200 text-[10px] px-2 py-0.5 rounded shadow-sm disabled:opacity-50 transition-colors"
                        >
                          Kick
                        </button>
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
