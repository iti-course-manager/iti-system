import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "success" | "danger" | "warning" | "info" | "accent";

const TONES: Record<BadgeTone, string> = {
  neutral: "border-white/10 bg-white/[0.05] text-[var(--muted)]",
  success: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  danger: "border-rose-500/30 bg-rose-500/15 text-rose-300",
  warning: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  info: "border-sky-500/30 bg-sky-500/15 text-sky-300",
  accent: "border-itiAccent/30 bg-itiAccent/15 text-itiAccent",
};

/** Compact status badge (Pass / Disqualified / Active / …). */
export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-px text-[11px] font-medium ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
