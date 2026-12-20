"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MotionCard } from "@/components/ui/motion-card";
import { HudTooltip } from "@/components/ui/chart-tooltip";
import { usePrefersReducedMotion } from "@/components/ui/use-prefers-reduced-motion";
import type { CourseMix, TrendBucket } from "@/lib/dashboardStats";

/**
 * Registration momentum: weekly applicant volume + per-course applied vs
 * allocated. Buckets are computed server-side (pure helpers in
 * lib/dashboardStats.ts); this component only renders.
 */
export function RegistrationTrends({
  buckets,
  mix,
}: {
  buckets: TrendBucket[];
  mix: CourseMix[];
}) {
  const reducedMotion = usePrefersReducedMotion();
  const topMix = useMemo(() => mix.slice(0, 8), [mix]);

  if (buckets.length === 0 && topMix.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <MotionCard index={0} className="glass-panel hud-ring noise-overlay mesh-ghost overflow-hidden p-6">
        <h3 className="relative z-[2] mb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Applicants per week
        </h3>
        <p className="relative z-[2] mb-2 font-mono text-2xl font-bold tabular-nums text-zinc-50">
          {buckets.reduce((sum, b) => sum + b.count, 0)}
          <span className="ml-2 text-xs font-medium text-zinc-500">total plotted</span>
        </p>
        <div className="relative z-[2] h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={buckets} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e11d48" stopOpacity={0.55} />
                  <stop offset="100%" stopColor="#e11d48" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke="var(--border-subtle)" />
              <XAxis dataKey="label" stroke="#8e8e99" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#8e8e99" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip content={<HudTooltip />} cursor={{ stroke: "#e11d48", strokeOpacity: 0.3 }} />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#fb7185"
                strokeWidth={2}
                fill="url(#trendFill)"
                animationDuration={700}
                animationEasing="ease-out"
                isAnimationActive={!reducedMotion}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </MotionCard>

      <MotionCard index={1} className="glass-panel hud-ring noise-overlay mesh-crimson overflow-hidden p-6">
        <h3 className="relative z-[2] mb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Course mix · applied vs allocated
        </h3>
        <p className="relative z-[2] mb-2 font-mono text-2xl font-bold tabular-nums text-zinc-50">
          {topMix.length}
          <span className="ml-2 text-xs font-medium text-zinc-500">tracks</span>
        </p>
        <div className="relative z-[2] h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topMix} layout="vertical" margin={{ top: 0, right: 20, left: 100, bottom: 0 }}>
              <defs>
                <linearGradient id="mixApplied" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#881337" stopOpacity={0.45} />
                  <stop offset="60%" stopColor="#e11d48" />
                  <stop offset="100%" stopColor="#fb7185" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke="var(--border-subtle)" horizontal={false} />
              <XAxis type="number" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="course" type="category" stroke="var(--muted)" fontSize={11} width={130} tickLine={false} axisLine={false} />
              <Tooltip content={<HudTooltip />} cursor={{ fill: "var(--border-subtle)" }} />
              <Bar
                dataKey="applied"
                name="Applied"
                fill="url(#mixApplied)"
                radius={[0, 5, 5, 0]}
                barSize={12}
                animationDuration={700}
                animationEasing="ease-out"
                isAnimationActive={!reducedMotion}
              />
              <Bar
                dataKey="allocated"
                name="Allocated"
                fill="#34d399"
                fillOpacity={0.75}
                radius={[0, 5, 5, 0]}
                barSize={12}
                animationDuration={700}
                animationEasing="ease-out"
                isAnimationActive={!reducedMotion}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </MotionCard>
    </div>
  );
}
