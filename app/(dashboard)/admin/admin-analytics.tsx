"use client";

import { useState, useMemo } from "react";
import { 
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend, 
  BarChart, Bar, XAxis, YAxis, CartesianGrid 
} from "recharts";

function normalizeUniversity(name: string) {
  if (!name) return "Unknown";
  const lower = name.toLowerCase();
  // Catch East Port Said variants first
  if (lower.includes("east port") || lower.includes("epnu") || lower.includes("شرق بورسعيد")) return "East Port Said National University";
  // Catch all other Port Said variants
  if (lower.includes("port said") || lower.includes("portsaid") || lower.includes("psu") || lower.includes("بورسعيد")) return "Port Said University";
  // Catch Suez Canal variants
  if (lower.includes("suez") || lower.includes("قناه السويس") || lower.includes("قناة السويس")) return "Suez Canal University";
  // Catch Sadat Academy variants
  if (lower.includes("sadat") || lower.includes("السادات")) return "Sadat Academy";
  // Catch Mansoura variants
  if (lower.includes("mansoura") || lower.includes("المنصوره") || lower.includes("المنصورة")) return "Mansoura University";
  // Catch Manzala variants
  if (lower.includes("manzala") || lower.includes("منزلة") || lower.includes("منزله") || lower === "hie") return "Higher Institute of Engineering (Manzala)";
  // Catch High School variants
  if (lower.includes("high school") || lower.includes("school") || lower.includes("مدرسة") || lower.includes("مدرسه") || lower.includes("عمر بن الخطاب") || lower.includes("ثانوية") || lower.includes("ثانوي") || lower.includes("secondary")) return "High School";

  return name.trim();
}

function normalizeFaculty(faculty: string): string {
  if (!faculty) return "Unknown";
  const cleaned = faculty.trim().toLowerCase();
  
  // Minor standardizations for common acronyms/abbreviations
  if (cleaned === "cs" || cleaned === "fci" || cleaned.includes("computer science") || cleaned.includes("computer and informatics") || cleaned.includes("حاسبات")) {
    return "Computer and Informatics";
  }
  if (cleaned === "mtis" || cleaned.includes("management technology and information")) {
    return "MTIS";
  }

  // Convert to clean Title Case
  return cleaned
    .split(" ")
    .filter(Boolean)
    .map(word => ["and", "of", "the", "in", "for"].includes(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

import { normalizeCourseName } from "@/lib/normalizeCourse";

export function AdminAnalytics({ data }: { data: string[][] }) {
  const [selectedCourse, setSelectedCourse] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const applicants = useMemo(() => {
    return data.reduce((acc, row) => {
      const course = normalizeCourseName(row[9] || "");
      if (course) {
        acc.push({
          timestamp: row[0] || "",
          university: normalizeUniversity(row[6]),
          faculty: normalizeFaculty(row[7]),
          course
        });
      }
      return acc;
    }, [] as { timestamp: string; university: string; faculty: string; course: string; }[]);
  }, [data]);

  const courses = useMemo(() => {
    return Array.from(new Set(applicants.map(a => a.course).filter(Boolean)));
  }, [applicants]);

  const filteredData = useMemo(() => {
    return applicants.filter(a => {
      // Course Filter
      if (selectedCourse !== "All" && a.course !== selectedCourse) return false;
      
      // Date Filter
      if (startDate || endDate) {
        // Assume timestamp is parseable
        const date = new Date(a.timestamp);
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
  }, [applicants, selectedCourse, startDate, endDate]);

  const universityData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredData.forEach(a => {
      counts[a.university] = (counts[a.university] || 0) + 1;
    });
    
    const sorted = Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a,b) => b.value - a.value);
    
    if (sorted.length <= 6) return sorted;
    
    const top6 = sorted.slice(0, 6);
    const otherCount = sorted.slice(6).reduce((acc, curr) => acc + curr.value, 0);
    
    if (otherCount > 0) {
      top6.push({ name: "Other", value: otherCount });
    }
    
    return top6;
  }, [filteredData]);

  const facultyData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredData.forEach(a => {
      counts[a.faculty] = (counts[a.faculty] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a,b) => b.value - a.value).slice(0, 10);
  }, [filteredData]);

  const COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'];

  return (
    <div className="space-y-6 mt-8">
      {/* Global Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-wrap gap-4 items-center shadow-sm">
        <div className="flex flex-col">
          <label className="text-xs text-slate-400 mb-1 font-medium">Course Filter</label>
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
          <label className="text-xs text-slate-400 mb-1 font-medium">Start Date</label>
          <input 
            type="date"
            className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>
        
        <div className="flex flex-col">
          <label className="text-xs text-slate-400 mb-1 font-medium">End Date</label>
          <input 
            type="date"
            className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-accent"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pie Chart */}
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl shadow-sm">
          <h3 className="text-slate-100 font-semibold mb-4 text-sm">Distribution by University</h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie 
                  data={universityData} 
                  cx="50%" cy="45%" 
                  innerRadius={60} 
                  outerRadius={90} 
                  paddingAngle={2}
                  dataKey="value"
                  stroke="none"
                >
                  {universityData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#09090b', borderColor: '#1e293b', borderRadius: '8px', color: '#f1f5f9' }} 
                  itemStyle={{ color: '#f1f5f9' }}
                />
                <Legend 
                  layout="horizontal" 
                  verticalAlign="bottom" 
                  align="center" 
                  wrapperStyle={{ fontSize: '11px', color: '#f3f4f6', paddingTop: '20px' }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Bar Chart */}
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl shadow-sm">
          <h3 className="text-slate-100 font-semibold mb-4 text-sm">Distribution by Faculty (Top 10)</h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={facultyData} layout="vertical" margin={{ top: 0, right: 20, left: 100, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis type="number" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" stroke="#64748b" fontSize={11} width={130} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#09090b', borderColor: '#1e293b', borderRadius: '8px', color: '#f1f5f9' }} 
                  cursor={{ fill: '#1e293b' }}
                />
                <Bar dataKey="value" fill="#b30000" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
