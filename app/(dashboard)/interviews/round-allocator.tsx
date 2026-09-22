/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useState, useMemo, useEffect } from "react";
import { allocateToRoundAction } from "./actions";
import { normalizeCourseName } from "@/lib/normalizeCourse";

export function RoundAllocator({ data }: { data: string[][] }) {
  const [courseFilter, setCourseFilter] = useState("All");
  const [universityFilter, setUniversityFilter] = useState("All");
  const [facultyFilter, setFacultyFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [roundName, setRoundName] = useState("");
  const [isAllocating, setIsAllocating] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  
  const [rejectedIds, setRejectedIds] = useState<Set<string>>(new Set());
  const [isMounted, setIsMounted] = useState(false);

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

  // Unified Load Effect
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedCourse = sessionStorage.getItem("allocator_course");
        if (savedCourse) setCourseFilter(savedCourse);
        
        const savedUni = sessionStorage.getItem("allocator_university");
        if (savedUni) setUniversityFilter(savedUni);
        
        const savedFac = sessionStorage.getItem("allocator_faculty");
        if (savedFac) setFacultyFilter(savedFac);
        
        const savedStart = sessionStorage.getItem("allocator_start");
        if (savedStart) setStartDate(savedStart);
        
        const savedEnd = sessionStorage.getItem("allocator_end");
        if (savedEnd) setEndDate(savedEnd);
        
        const savedRound = sessionStorage.getItem("allocator_roundName");
        if (savedRound) setRoundName(savedRound);
        
        const savedRejectedIds = sessionStorage.getItem("allocator_rejectedIds");
        if (savedRejectedIds) {
          setRejectedIds(new Set(JSON.parse(savedRejectedIds)));
        } else {
          // Default Logic
          const initialSet = new Set<string>();
          allStudents.forEach(student => {
            if (!student.course.includes("Python (Level 1)")) {
              initialSet.add(student.id);
            }
          });
          setRejectedIds(initialSet);
        }
      } catch (e) {
        console.error("Failed to parse sessionStorage", e);
      }
      setIsMounted(true);
    }
  }, [allStudents]);

  // Unified Save Effect
  useEffect(() => {
    if (isMounted) {
      sessionStorage.setItem("allocator_course", courseFilter);
      sessionStorage.setItem("allocator_university", universityFilter);
      sessionStorage.setItem("allocator_faculty", facultyFilter);
      sessionStorage.setItem("allocator_start", startDate);
      sessionStorage.setItem("allocator_end", endDate);
      sessionStorage.setItem("allocator_roundName", roundName);
      sessionStorage.setItem("allocator_rejectedIds", JSON.stringify(Array.from(rejectedIds)));
    }
  }, [isMounted, courseFilter, universityFilter, facultyFilter, startDate, endDate, roundName, rejectedIds]);

  const courses = useMemo(() => Array.from(new Set(allStudents.map(s => s.course).filter(Boolean))), [allStudents]);
  const universities = useMemo(() => Array.from(new Set(allStudents.map(s => s.university).filter(Boolean))), [allStudents]);
  const faculties = useMemo(() => Array.from(new Set(allStudents.map(s => s.faculty).filter(Boolean))), [allStudents]);

  const filteredStudents = useMemo(() => {
    const filtered = allStudents.filter(s => {
      const isCourseFilterActive = courseFilter && courseFilter !== "All" && courseFilter !== "All Courses" && courseFilter.toLowerCase() !== "all";
      if (isCourseFilterActive) {
        const sf = courseFilter.trim().toLowerCase();
        const sc = s.course.trim().toLowerCase();
        if (!sc.includes(sf) && !sf.includes(sc)) return false;
      }

      const isUniFilterActive = universityFilter && universityFilter !== "All" && universityFilter !== "All Universities" && universityFilter.toLowerCase() !== "all";
      if (isUniFilterActive) {
        const sf = universityFilter.trim().toLowerCase();
        const su = s.university.trim().toLowerCase();
        if (!su.includes(sf) && !sf.includes(su)) return false;
      }

      const isFacFilterActive = facultyFilter && facultyFilter !== "All" && facultyFilter !== "All Faculties" && facultyFilter.toLowerCase() !== "all";
      if (isFacFilterActive) {
        const sf = facultyFilter.trim().toLowerCase();
        const sfVal = s.faculty.trim().toLowerCase();
        
        let match = false;
        if (sfVal.includes(sf) || sf.includes(sfVal)) match = true;
        
        // Aliases
        if ((sf.includes("law") || sf.includes("حقوق")) && (sfVal.includes("law") || sfVal.includes("حقوق"))) match = true;
        if ((sf.includes("engineering") || sf.includes("هندسة")) && (sfVal.includes("engineering") || sfVal.includes("هندسة"))) match = true;
        if ((sf.includes("commerce") || sf.includes("تجارة")) && (sfVal.includes("commerce") || sfVal.includes("تجارة"))) match = true;
        if ((sf.includes("science") || sf.includes("علوم")) && (sfVal.includes("science") || sfVal.includes("علوم"))) match = true;
        if ((sf.includes("arts") || sf.includes("اداب") || sf.includes("آداب")) && (sfVal.includes("arts") || sfVal.includes("اداب") || sfVal.includes("آداب"))) match = true;
        if ((sf.includes("computer") || sf.includes("حاسبات")) && (sfVal.includes("computer") || sfVal.includes("حاسبات"))) match = true;
        
        if (!match) return false;
      }
      
      if (startDate || endDate) {
        let dateVal = s.timestamp;
        // Basic handling for common Google Sheets date formats
        if (dateVal.includes("/")) {
          const parts = dateVal.split(" ")[0].split("/");
          if (parts.length === 3 && parts[0].length <= 2) {
            // Assume DD/MM/YYYY or MM/DD/YYYY, native Date parser usually handles MM/DD/YYYY.
            // If it's DD/MM/YYYY we might have issues, but let's just let Date() try it first
          }
        }
        
        const date = new Date(dateVal);
        if (isNaN(date.getTime())) return true;
        
        if (startDate) {
          const start = new Date(startDate);
          if (!isNaN(start.getTime()) && date < start) return false;
        }
        if (endDate) {
          const end = new Date(endDate);
          end.setHours(23, 59, 59, 999);
          if (!isNaN(end.getTime()) && date > end) return false;
        }
      }
      return true;
    });
    
    console.log({
      totalStudents: allStudents.length,
      filteredCount: filtered.length,
      activeFilters: { courseFilter, universityFilter, facultyFilter, startDate, endDate }
    });
    
    return filtered;
  }, [allStudents, courseFilter, universityFilter, facultyFilter, startDate, endDate]);

  const getStatus = (id: string) => rejectedIds.has(id) ? "Rejected" : "Passed";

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
      
      // Cleanup
      setRejectedIds(new Set());
      sessionStorage.removeItem("allocator_course");
      sessionStorage.removeItem("allocator_university");
      sessionStorage.removeItem("allocator_faculty");
      sessionStorage.removeItem("allocator_start");
      sessionStorage.removeItem("allocator_end");
      sessionStorage.removeItem("allocator_roundName");
      sessionStorage.removeItem("allocator_rejectedIds");
    } else {
      setMessage({ text: result.error || "Failed to allocate.", type: "error" });
    }

    setIsAllocating(false);
  };

  if (!isMounted) return null; // Block Early Render

  return (
    <div className="space-y-6">
      {message && (
        <div className={`p-4 rounded-md text-sm ${message.type === "success" ? "bg-green-900/50 text-green-200 border border-green-800" : "bg-red-900/50 text-red-200 border border-red-800"}`}>
          {message.text}
        </div>
      )}

      {/* Rule Builder */}
      <div className="bg-slate-900 border border-slate-800 p-4 md:p-6 rounded-xl shadow-sm space-y-4">
        <h3 className="text-slate-100 font-semibold text-lg">Rule Builder</h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">Course</label>
            <select 
              className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              <option value="All">All Courses</option>
              {courses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">University</label>
            <select 
              className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              value={universityFilter}
              onChange={(e) => setUniversityFilter(e.target.value)}
            >
              <option value="All">All Universities</option>
              {universities.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-slate-400 mb-1 font-medium">Faculty</label>
            <select 
              className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              value={facultyFilter}
              onChange={(e) => setFacultyFilter(e.target.value)}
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
      <div className="bg-slate-900 border border-slate-800 p-4 md:p-6 rounded-xl shadow-sm flex flex-col md:flex-row items-end gap-4">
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
      <div className="bg-slate-900 rounded-xl border border-slate-800 shadow-sm">
        <div className="sticky top-0 z-20 px-4 py-3 border-b border-slate-800 flex justify-between items-center bg-slate-950 rounded-t-xl">
          <h4 className="text-sm font-medium text-slate-300">Live Preview ({filteredStudents.length} matches)</h4>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setRejectedIds(prev => {
                  const newSet = new Set(prev);
                  filteredStudents.forEach(student => {
                    newSet.delete(student.id);
                  });
                  return newSet;
                });
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-800"
            >
              Pass All
            </button>
            <button
              onClick={() => {
                setRejectedIds(prev => {
                  const newSet = new Set(prev);
                  filteredStudents.forEach(student => {
                    newSet.add(student.id);
                  });
                  return newSet;
                });
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors bg-rose-600/20 text-rose-400 hover:bg-rose-600/30 border border-rose-800"
            >
              Reject All
            </button>
          </div>
        </div>
        <div className="relative">
          <table className="w-full text-sm text-left text-slate-300">
            <thead className="text-xs text-slate-400 uppercase bg-slate-950 border-b border-slate-800 sticky top-[53px] z-10 shadow-md">
              <tr>
                <th className="px-4 py-3 font-medium bg-slate-950">Name</th>
                <th className="px-4 py-3 font-medium bg-slate-950">Phone</th>
                <th className="px-4 py-3 font-medium bg-slate-950">Course</th>
                <th className="px-4 py-3 font-medium bg-slate-950">University</th>
                <th className="px-4 py-3 font-medium bg-slate-950">Faculty</th>
                <th className="px-4 py-3 font-medium text-right bg-slate-950">Interview Action</th>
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
                          onClick={() => setRejectedIds(prev => {
                            const newSet = new Set(prev);
                            newSet.delete(student.id);
                            return newSet;
                          })}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${status === "Passed" ? "bg-green-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}
                        >
                          Pass
                        </button>
                        <button
                          onClick={() => setRejectedIds(prev => {
                            const newSet = new Set(prev);
                            newSet.add(student.id);
                            return newSet;
                          })}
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
