"use client";

import { useState, useMemo } from "react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";
import { MotionCard } from "@/components/ui/motion-card";
import { HudTooltip } from "@/components/ui/chart-tooltip";

import { normalizeCourseName } from "@/lib/normalizeCourse";
import { parseSheetDate } from "@/lib/dates";
import { normalizeFaculty, normalizeUniversity } from "@/lib/canonicalNames";

export function AdminAnalytics({ data }: { data: string[][] }) {
  const [selectedCourse, setSelectedCourse] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activeDonut, setActiveDonut] = useState<number | undefined>(undefined);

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
      
      // Date Filter (DD/MM/YYYY)
      if (startDate || endDate) {
        const date = parseSheetDate(a.timestamp);
        if (!date) return true;

        if (startDate) {
          const start = parseSheetDate(startDate);
          if (start && date < start) return false;
        }
        if (endDate) {
          const end = parseSheetDate(endDate);
          if (end) {
            end.setHours(23, 59, 59, 999);
            if (date > end) return false;
          }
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

  const COLORS = ['#f43f5e', '#e11d48', '#fb7185', '#be123c', '#fda4af', '#881337', '#fecdd3', '#9f1239'];

  return (
    <div className="space-y-6 mt-8">
      {/* Global Filter Bar */}
      <div className="glass-panel animate-rise flex flex-wrap items-end gap-4 p-4">
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Course Filter</label>
          <select
            className="field-dark focus:field-dark-focus py-1.5"
            value={selectedCourse}
            onChange={(e) => setSelectedCourse(e.target.value)}
          >
            <option value="All">All Courses</option>
            {courses.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Start (DD/MM/YYYY)</label>
          <input
            type="text"
            inputMode="numeric"
            placeholder="DD/MM/YYYY"
            className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">End (DD/MM/YYYY)</label>
          <input
            type="text"
            inputMode="numeric"
            placeholder="DD/MM/YYYY"
            className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pie Chart */}
        <MotionCard index={3} className="glass-panel hud-ring noise-overlay mesh-crimson overflow-hidden p-6">
          <h3 className="relative z-[2] mb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Distribution by University
          </h3>
          <p className="relative z-[2] mb-2 font-mono text-2xl font-bold tabular-nums text-zinc-50">
            {universityData.reduce((acc, curr) => acc + curr.value, 0)}
            <span className="ml-2 text-xs font-medium text-zinc-500">applicants</span>
          </p>
          <div className="relative z-[2] h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={universityData}
                  cx="50%" cy="45%"
                  innerRadius={62}
                  outerRadius={92}
                  paddingAngle={3}
                  cornerRadius={5}
                  dataKey="value"
                  nameKey="name"
                  stroke="#050507"
                  strokeWidth={2}
                  onMouseEnter={(_, index) => setActiveDonut(index)}
                  onMouseLeave={() => setActiveDonut(undefined)}
                  animationDuration={700}
                  animationEasing="ease-out"
                >
                  {universityData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={COLORS[index % COLORS.length]}
                      opacity={activeDonut === undefined || activeDonut === index ? 1 : 0.3}
                      style={
                        activeDonut === index
                          ? { filter: "drop-shadow(0 0 12px rgb(225 29 72 / 0.8))", transition: "opacity 0.2s ease" }
                          : { transition: "opacity 0.2s ease" }
                      }
                    />
                  ))}
                </Pie>
                <Tooltip content={<HudTooltip />} />
                <Legend
                  layout="horizontal"
                  verticalAlign="bottom"
                  align="center"
                  wrapperStyle={{ fontSize: '11px', color: '#d4d4d8', paddingTop: '20px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </MotionCard>

        {/* Bar Chart */}
        <MotionCard index={4} className="glass-panel hud-ring noise-overlay mesh-ghost overflow-hidden p-6">
          <h3 className="relative z-[2] mb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Distribution by Faculty · Top 10
          </h3>
          <p className="relative z-[2] mb-2 font-mono text-2xl font-bold tabular-nums text-zinc-50">
            {facultyData[0]?.name ?? "—"}
            <span className="ml-2 font-mono text-xs font-medium text-rose-400">
              {facultyData[0] ? `${facultyData[0].value} applicants` : ""}
            </span>
          </p>
          <div className="relative z-[2] h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={facultyData} layout="vertical" margin={{ top: 0, right: 20, left: 100, bottom: 0 }}>
                <defs>
                  <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#881337" stopOpacity={0.45} />
                    <stop offset="60%" stopColor="#e11d48" />
                    <stop offset="100%" stopColor="#fb7185" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="#232329" horizontal={false} />
                <XAxis type="number" stroke="#8e8e99" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" stroke="#8e8e99" fontSize={11} width={130} tickLine={false} axisLine={false} />
                <Tooltip
                  content={<HudTooltip />}
                  cursor={{ fill: 'rgb(255 255 255 / 0.04)' }}
                />
                <Bar
                  dataKey="value"
                  fill="url(#barGrad)"
                  radius={[0, 5, 5, 0]}
                  barSize={20}
                  background={{ fill: 'rgb(255 255 255 / 0.03)', radius: 5 }}
                  animationDuration={700}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </MotionCard>
      </div>
    </div>
  );
}
