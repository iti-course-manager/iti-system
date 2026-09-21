"use client";

import { useState, useMemo, useEffect } from "react";
import { allocateToRoundAction } from "./actions";
import { normalizeCourseName } from "@/lib/normalizeCourse";

export function RoundAllocator({ data }: { data: string[][] }) {
  const [selectedCourse, setSelectedCourse] = useState("All");
  const [selectedUniversity, setSelectedUniversity] = useState("All");
  const [selectedFaculty, setSelectedFaculty] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [roundName, setRoundName] = useState("");
  const [isAllocating, setIsAllocating] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [statusMap, setStatusMap] = useState<Record<string, "Passed" | "Rejected">>(() => {
    // Initialize with the default logic (Python Level 1)
    const initialMap: Record<string, "Passed" | "Rejected"> = {};
    data.forEach((row, index) => {
      const course = normalizeCourseName(row[9] || "") || "Unknown";
      if (!course.includes("Python (Level 1)")) {
        const id = `applicant-${row[3] || row[2]}-${row[5] || index}`;
        initialMap[id] = "Rejected";
      }
    });
    return initialMap;
  });

  // Load from sessionStorage on mount (overriding the default if data exists)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedCourse = sessionStorage.getItem("allocator_course");
        if (savedCourse) setSelectedCourse(savedCourse);
        
        const savedUni = sessionStorage.getItem("allocator_university");
        if (savedUni) setSelectedUniversity(savedUni);
        
        const savedFac = sessionStorage.getItem("allocator_faculty");
        if (savedFac) setSelectedFaculty(savedFac);
        
        const savedStart = sessionStorage.getItem("allocator_start");
        if (savedStart) setStartDate(savedStart);
        
        const savedEnd = sessionStorage.getItem("allocator_end");
        if (savedEnd) setEndDate(savedEnd);
        
        const savedRound = sessionStorage.getItem("allocator_roundName");
        if (savedRound) setRoundName(savedRound);
        
        const savedStatusMap = sessionStorage.getItem("allocator_statusMap");
        if (savedStatusMap) setStatusMap(JSON.parse(savedStatusMap));
      } catch (e) {
        console.error("Failed to parse sessionStorage", e);
      }
    }
  }, []);

  // Sync to sessionStorage when state changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem("allocator_course", selectedCourse);
      sessionStorage.setItem("allocator_university", selectedUniversity);
      sessionStorage.setItem("allocator_faculty", selectedFaculty);
      sessionStorage.setItem("allocator_start", startDate);
      sessionStorage.setItem("allocator_end", endDate);
      sessionStorage.setItem("allocator_roundName", roundName);
      sessionStorage.setItem("allocator_statusMap", JSON.stringify(statusMap));
    }
  }, [selectedCourse, selectedUniversity, selectedFaculty, startDate, endDate, roundName, statusMap]);

  const allStudents = useMemo(() => {
    return data.map((row, index) => {
      return {
        id: `applicant-${row[3] || row[2]}-${row[5] || index}`,
        originalRow: row,
        index: index,
        timestamp: row[0] || "",
        name: row[3] || row[2] || "Unknown",
        phone: row[5] || "Unknown",
        university: (row[6] || "Unknown").trim(),
        faculty: (row[7] || "Unknown").trim(),
        course: normalizeCourseName(row[9] || "") || "Unknown",
      };
    });
  }, [data]);

  // Sync rejected state when data (allStudents) changes (e.g. on new server fetch)
  useEffect(() => {
    setStatusMap(prev => {
      const newMap = { ...prev };
      let changed = false;
      allStudents.forEach(student => {
        if (newMap[student.id] === undefined && !student.course.includes("Python (Level 1)")) {
          newMap[student.id] = "Rejected";
          changed = true;
        }
      });
      return changed ? newMap : prev;
    });
  }, [allStudents]);

  const courses = useMemo(() => Array.from(new Set(allStudents.map(s => s.course).filter(Boolean))), [allStudents]);
  const universities = useMemo(() => Array.from(new Set(allStudents.map(s => s.university).filter(Boolean))), [allStudents]);
  const faculties = useMemo(() => Array.from(new Set(allStudents.map(s => s.faculty).filter(Boolean))), [allStudents]);

  const filteredStudents = useMemo(() => {
    return allStudents.filter(s => {
      if (selectedCourse !== "All" && s.course !== selectedCourse) return false;
      if (selectedUniversity !== "All" && s.university !== selectedUniversity) return false;
      if (selectedFaculty !== "All" && s.faculty !== selectedFaculty) return false;
      
      if (startDate || endDate) {
        const date = new Date(s.timestamp);
        if (isNaN(date.getTime())) return true;
        
        if (startDate && date < new Date(startDate)) return false;
        if (endDate) {
          const end = new Date(endDate);
          end.setHours(23, 59, 59, 999);
          if (date > end) return false;
        }
      }
      return true;
    });
  }, [allStudents, selectedCourse, selectedUniversity, selectedFaculty, startDate, endDate]);

  const getStatus = (id: string) => statusMap[id] || "Passed";

  const handleAllocate = async () => {
    if (!roundName.trim()) {
      setMessage({ text: "Please provide a Target Round Name.", type: "error" });
      return;
    }
    const passedStudents = filteredStudents.filter(s => getStatus(s.id) === "Passed");
    if (passedStudents.length === 0) {
      setMessage({ text: "No students are marked as Passed.", type: "error" });
      return;
    }

    setIsAllocating(true);
    setMessage(null);

    const payload = filteredStudents.map(s => ({
      originalRow: s.originalRow,
      status: getStatus(s.id) as "Passed" | "Rejected",
      rowNumber: s.index + 2 // A2 is row 2
    }));

    const result = await allocateToRoundAction(roundName, payload);

    if (result.success) {
      const passedCount = payload.filter(p => p.status === "Passed").length;
      setMessage({ text: `Successfully allocated ${passedCount} passed students to round '${roundName}'!`, type: "success" });
      setRoundName("");
      setStatusMap({});
      
      sessionStorage.removeItem("allocator_course");
      sessionStorage.removeItem("allocator_university");
      sessionStorage.removeItem("allocator_faculty");
      sessionStorage.removeItem("allocator_start");
      sessionStorage.removeItem("allocator_end");
      sessionStorage.removeItem("allocator_roundName");
      sessionStorage.removeItem("allocator_statusMap");
    } else {
      setMessage({ text: result.error || "Failed to allocate.", type: "error" });
    }

    setIsAllocating(false);
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className={`p-4 rounded-md text-sm ${message.type === "success" ? "bg-green-900/50 text-green-200 border border-green-800" : "bg-red-900/50 text-red-200 border border-red-800"}`}>
          {message.text}
        </div>
      )}

      {/* Rule Builder */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl shadow-sm space-y-4">
        <h3 className="text-slate-100 font-semibold text-lg">Rule Builder</h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">Course</label>
            <select 
              className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
            >
              <option value="All">All Courses</option>
              {courses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">University</label>
            <select 
              className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              value={selectedUniversity}
              onChange={(e) => setSelectedUniversity(e.target.value)}
            >
              <option value="All">All Universities</option>
              {universities.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">Faculty</label>
            <select 
              className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              value={selectedFaculty}
              onChange={(e) => setSelectedFaculty(e.target.value)}
            >
              <option value="All">All Faculties</option>
              {faculties.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          
          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">Date Range</label>
            <div className="flex items-center gap-2">
              <input 
                type="date"
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <span className="text-slate-500">-</span>
              <input 
                type="date"
                className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-2 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Round Creation */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl shadow-sm flex flex-col md:flex-row items-end gap-4">
        <div className="flex-1 w-full">
          <label className="text-xs text-slate-400 mb-1 font-medium block">Target Round Name</label>
          <input 
            type="text"
            placeholder="e.g. Python lvl 1 R1"
            className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-2 px-3 focus:outline-none focus:ring-2 focus:ring-accent"
            value={roundName}
            onChange={(e) => setRoundName(e.target.value)}
          />
        </div>
        <button
          onClick={handleAllocate}
          disabled={isAllocating || filteredStudents.length === 0}
          className="w-full md:w-auto inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors bg-accent text-white hover:bg-red-800 disabled:opacity-50 h-10 px-6 py-2 whitespace-nowrap"
        >
          {isAllocating ? "Allocating..." : `Allocate ${filteredStudents.filter(s => getStatus(s.id) === "Passed").length} Passed Students to Round`}
        </button>
      </div>

      {/* Live Preview Table */}
      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-800 flex justify-between items-center bg-slate-950">
          <h4 className="text-sm font-medium text-slate-300">Live Preview ({filteredStudents.length} matches)</h4>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setStatusMap(prev => {
                  const newMap = { ...prev };
                  filteredStudents.forEach(student => {
                    newMap[student.id] = "Passed";
                  });
                  return newMap;
                });
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-800"
            >
              Pass All
            </button>
            <button
              onClick={() => {
                setStatusMap(prev => {
                  const newMap = { ...prev };
                  filteredStudents.forEach(student => {
                    newMap[student.id] = "Rejected";
                  });
                  return newMap;
                });
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors bg-rose-600/20 text-rose-400 hover:bg-rose-600/30 border border-rose-800"
            >
              Reject All
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-slate-300">
            <thead className="text-xs text-slate-400 uppercase bg-slate-950 border-b border-slate-800">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Course</th>
                <th className="px-4 py-3 font-medium">University</th>
                <th className="px-4 py-3 font-medium">Faculty</th>
                <th className="px-4 py-3 font-medium text-right">Interview Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.slice(0, 50).map((student, index) => {
                const status = getStatus(student.id);
                const isRejected = status === "Rejected";

                return (
                  <tr key={`${student.id}-${index}`} className={`border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors ${isRejected ? 'opacity-50' : ''}`}>
                    <td className={`px-4 py-3 font-medium text-slate-100 ${isRejected ? 'line-through text-slate-400' : ''}`}>{student.name}</td>
                    <td className={`px-4 py-3 ${isRejected ? 'line-through' : ''}`}>{student.phone}</td>
                    <td className={`px-4 py-3 ${isRejected ? 'line-through' : ''}`}>{student.course}</td>
                    <td className={`px-4 py-3 ${isRejected ? 'line-through' : ''}`}>{student.university}</td>
                    <td className={`px-4 py-3 ${isRejected ? 'line-through' : ''}`}>{student.faculty}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => setStatusMap(prev => {
                            const newMap = { ...prev };
                            newMap[student.id] = "Passed";
                            return newMap;
                          })}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${status === "Passed" ? "bg-green-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}
                        >
                          Pass
                        </button>
                        <button
                          onClick={() => setStatusMap(prev => ({ ...prev, [student.id]: "Rejected" }))}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${status === "Rejected" ? "bg-red-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No students match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredStudents.length > 50 && (
            <div className="px-4 py-2 text-center text-xs text-slate-500 bg-slate-950 border-t border-slate-800">
              Showing first 50 results
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
