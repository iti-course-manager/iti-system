"use client";

import { useState, useMemo, useEffect } from "react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";
import { MotionCard } from "@/components/ui/motion-card";
import { HudTooltip } from "@/components/ui/chart-tooltip";
import { usePrefersReducedMotion } from "@/components/ui/use-prefers-reduced-motion";

import { normalizeCourseName } from "@/lib/normalizeCourse";
import { parseSheetDate } from "@/lib/dates";
import { normalizeFaculty, normalizeUniversity } from "@/lib/canonicalNames";

const FALLBACK_ACCENT = "#E30613";
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${((1 << 24) + (clamp(r) << 16) + (clamp(g) << 8) + clamp(b)).toString(16).slice(1)}`;
}

/** Mix accent toward white (t > 0) or black (t < 0); t in [-1, 1]. */
function shade(hex: string, t: number): string {
  const [r, g, b] = hexToRgb(hex);
  const target = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  return toHex(r + (target - r) * k, g + (target - g) * k, b + (target - b) * k);
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

/**
 * Live accent hex for SVG chart fills (recharts colors are plain JS strings
 * that never touch CSS variables). Observes the canonical token so swatch
 * picks repaint charts instantly, no save round-trip needed.
 */
function useAccentHex(): string {
  const [hex, setHex] = useState(FALLBACK_ACCENT);
  useEffect(() => {
    const read = () => {
      const v = getComputedStyle(document.documentElement).getPropertyValue("--theme-accent").trim();
      if (HEX_RE.test(v)) setHex(v);
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => obs.disconnect();
  }, []);
  return hex;
}

export type AnalyticsApplicantSummary = {
  timestamp: string;
  university: string;
  faculty: string;
  course: string;
};

export function AdminAnalytics({ data }: { data: AnalyticsApplicantSummary[] }) {
  const [selectedCourse, setSelectedCourse] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activeDonut, setActiveDonut] = useState<number | undefined>(undefined);
  const reducedMotion = usePrefersReducedMotion();

  const applicants = useMemo(() => {
    return data.reduce((acc, row) => {
      const course = normalizeCourseName(row.course || "");
      if (course) {
        acc.push({
          timestamp: row.timestamp || "",
          university: normalizeUniversity(row.university),
          faculty: normalizeFaculty(row.faculty),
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

  // Single-hue accent ramp (lightness steps keep segments distinguishable
  // for any accent, including blue).
  const accent = useAccentHex();
  const COLORS = useMemo(() => {
    return [-0.55, -0.35, -0.15, 0.08, 0.2, 0.32, 0.45, 0.55].map((t) => shade(accent, t));
  }, [accent]);
  const barStops = useMemo(
    () => ({ dark: shade(accent, -0.55), mid: accent, light: shade(accent, 0.45) }),
    [accent],
  );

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
            {universityData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--muted)]">
                No applicants match the current filters.
              </div>
            ) : (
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
                  stroke="var(--panel)"
                  strokeWidth={2}
                  onMouseEnter={(_, index) => setActiveDonut(index)}
                  onMouseLeave={() => setActiveDonut(undefined)}
                  animationDuration={700}
                  animationEasing="ease-out"
                  isAnimationActive={!reducedMotion}
                >
                  {universityData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={COLORS[index % COLORS.length]}
                      opacity={activeDonut === undefined || activeDonut === index ? 1 : 0.3}
                        style={
                        activeDonut === index
                          ? { filter: `drop-shadow(0 0 12px ${withAlpha(accent, 0.8)})`, transition: "opacity 0.2s ease" }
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
                  wrapperStyle={{ fontSize: '11px', color: 'var(--muted)', paddingTop: '20px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            )}
          </div>
        </MotionCard>

        {/* Bar Chart */}
        <MotionCard index={4} className="glass-panel hud-ring noise-overlay mesh-ghost overflow-hidden p-6">
          <h3 className="relative z-[2] mb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Distribution by Faculty · Top 10
          </h3>
          <p className="relative z-[2] mb-2 font-mono text-2xl font-bold tabular-nums text-zinc-50">
            {facultyData[0]?.name ?? "—"}
            <span className="ml-2 font-mono text-xs font-medium text-itiAccent">
              {facultyData[0] ? `${facultyData[0].value} applicants` : ""}
            </span>
          </p>
          <div className="relative z-[2] h-80">
            {facultyData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--muted)]">
                No applicants match the current filters.
              </div>
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={facultyData} layout="vertical" margin={{ top: 0, right: 20, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={barStops.dark} stopOpacity={0.45} />
                    <stop offset="60%" stopColor={barStops.mid} />
                    <stop offset="100%" stopColor={barStops.light} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="var(--border-subtle)" horizontal={false} />
                <XAxis type="number" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" stroke="var(--muted)" fontSize={11} width={120} tickLine={false} axisLine={false} />
                <Tooltip
                  content={<HudTooltip />}
                  cursor={{ fill: 'color-mix(in srgb, var(--text) 6%, transparent)' }}
                />
                <Bar
                  dataKey="value"
                  fill="url(#barGrad)"
                  radius={[0, 5, 5, 0]}
                  barSize={20}
                  background={{ fill: 'color-mix(in srgb, var(--text) 4%, transparent)', radius: 5 }}
                  animationDuration={700}
                  animationEasing="ease-out"
                  isAnimationActive={!reducedMotion}
                />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </MotionCard>
      </div>
    </div>
  );
}
