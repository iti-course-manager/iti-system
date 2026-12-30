"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Award,
  Layers,
  PieChart,
  Users,
} from "lucide-react";

type CockpitTabId = "overview" | "rounds" | "staff" | "exams" | "demographics";

export function AdminCockpitTabs({
  counts,
  overview,
  rounds,
  staff,
  exams,
  demographics,
}: {
  counts: {
    actions: number;
    activeRounds: number;
    finalizedRounds: number;
  };
  overview: ReactNode;
  rounds: ReactNode;
  staff: ReactNode;
  exams: ReactNode;
  demographics: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<CockpitTabId>("overview");

  const tabs: {
    id: CockpitTabId;
    code: string;
    label: string;
    icon: typeof Activity;
    badge?: number;
  }[] = [
    { id: "overview", code: "01", label: "Overview", icon: Activity, badge: counts.actions || undefined },
    {
      id: "rounds",
      code: "02",
      label: "Rounds & Risk",
      icon: Layers,
      badge: counts.activeRounds + counts.finalizedRounds || undefined,
    },
    { id: "staff", code: "03", label: "Admissions & Staff", icon: Users },
    { id: "exams", code: "04", label: "Exams & Certs", icon: Award },
    { id: "demographics", code: "05", label: "Demographics", icon: PieChart },
  ];

  const panels: Record<CockpitTabId, ReactNode> = {
    overview,
    rounds,
    staff,
    exams,
    demographics,
  };

  return (
    <div className="space-y-5">
      {/* Command Cockpit Tab Dock */}
      <div
        role="tablist"
        aria-label="Admin dashboard modules"
        className="glass-panel flex flex-wrap items-center gap-1.5 p-1.5"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? "text-[var(--text)]"
                  : "text-[var(--muted)] hover:bg-white/[0.04] hover:text-[var(--text)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="admin-cockpit-tab"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-itiAccent/20 via-itiAccent/10 to-[var(--telemetry)]/10 ring-1 ring-inset ring-itiAccent/35"
                />
              )}
              <span className="font-mono text-[10px] text-[var(--telemetry)]">{t.code}</span>
              <Icon className={`h-3.5 w-3.5 ${active ? "text-[var(--theme-accent)]" : ""}`} />
              <span>{t.label}</span>
              {typeof t.badge === "number" && t.badge > 0 && (
                <span className="rounded-full border border-itiAccent/30 bg-itiAccent/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--theme-accent)]">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Cockpit Module */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {panels[activeTab]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
