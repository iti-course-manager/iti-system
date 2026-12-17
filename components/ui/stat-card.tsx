import type { LucideIcon } from "lucide-react";
import { BentoTile } from "@/components/ui/bento-tile";
import { CountUp } from "@/components/ui/count-up";

type StatTone = "crimson" | "alert" | "ghost";

const TONE_ICON: Record<StatTone, string> = {
  crimson:
    "border-rose-500/25 bg-gradient-to-br from-rose-500/25 to-rose-900/25 text-rose-300 shadow-[0_0_22px_-6px_rgb(225_29_72/0.8)]",
  alert:
    "border-amber-500/25 bg-gradient-to-br from-amber-500/20 to-rose-900/20 text-amber-300 shadow-[0_0_22px_-6px_rgb(245_158_11/0.6)]",
  ghost:
    "border-[var(--border-subtle)] bg-gradient-to-br from-[var(--telemetry)]/15 to-transparent text-[var(--telemetry)]",
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  index = 0,
  hero = false,
  tone = "ghost",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  index?: number;
  hero?: boolean;
  tone?: StatTone;
}) {
  if (hero) {
    return (
      <BentoTile index={index} tone={tone} className="flex min-h-[280px] flex-col justify-between p-6 md:p-8">
        <div className="relative z-[2] flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
              {label}
            </p>
            {hint ? <p className="mt-1.5 max-w-md text-[13px] text-zinc-500">{hint}</p> : null}
          </div>
          <div
            className={`shrink-0 rounded-2xl border p-3.5 ${TONE_ICON[tone]}`}
          >
            <Icon className="h-7 w-7" />
          </div>
        </div>
        <p className="text-gradient-blood relative z-[2] font-mono text-7xl font-bold tabular-nums tracking-tighter md:text-8xl">
          <CountUp value={value} />
        </p>
        <Icon
          aria-hidden
          className="pointer-events-none absolute -bottom-8 -right-6 h-48 w-48 text-white/[0.04]"
        />
      </BentoTile>
    );
  }

  return (
    <BentoTile index={index} tone={tone} className="flex h-full flex-col justify-between p-5">
      <div className="relative z-[2] flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
            {label}
          </p>
          <p className="mt-2 truncate font-mono text-4xl font-bold tabular-nums tracking-tight text-[var(--text)]">
            <CountUp value={value} />
          </p>
          {hint ? <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">{hint}</p> : null}
        </div>
        <div className={`shrink-0 rounded-xl border p-2.5 ${TONE_ICON[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </BentoTile>
  );
}
