"use client";

type TooltipRow = {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: { fill?: string };
};

export function HudTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipRow[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="min-w-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/95 px-3.5 py-3 shadow-xl backdrop-blur-xl">
      {label !== undefined && label !== "" && (
        <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          {label}
        </p>
      )}
      <div className="space-y-1.5">
        {payload.map((row, i) => {
          const dot = row.color ?? row.payload?.fill ?? "#f43f5e";
          return (
            <div key={i} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-xs text-[var(--muted)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: dot, boxShadow: `0 0 8px 1px ${dot}` }}
                />
                {row.name ?? "Value"}
              </span>
              <span className="font-mono text-[13px] font-bold tabular-nums text-[var(--text)]">
                {row.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
