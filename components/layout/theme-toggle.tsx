"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";

/**
 * Cycles light -> dark -> system. Icon reflects the current choice;
 * the actual surface follows the resolved theme (system = OS preference).
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, cycleTheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const label = theme === "light" ? "Light" : theme === "dark" ? "Dark" : "System";

  return (
    <motion.button
      type="button"
      onClick={cycleTheme}
      aria-label={`Theme: ${label}. Click to change.`}
      title={`Theme: ${label}`}
      whileTap={reduceMotion ? undefined : { scaleX: 1.12, scaleY: 0.88 }}
      transition={{ type: "spring", stiffness: 500, damping: 18 }}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white/[0.04] text-[var(--text)] transition-colors hover:bg-white/[0.08] hover:text-[var(--theme-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]/40 ${className}`}
    >
      <motion.span
        key={theme}
        initial={reduceMotion ? false : { opacity: 0, rotate: -20, scale: 0.8 }}
        animate={{ opacity: 1, rotate: 0, scale: 1 }}
        transition={{ duration: 0.18 }}
        className="inline-flex"
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </motion.span>
    </motion.button>
  );
}
