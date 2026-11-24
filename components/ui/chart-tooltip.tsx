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
    <div className="min-w-40 rounded-xl border border-itiAccent/25 bg-[#101014]/95 px-3.5 py-3 shadow-[0_8px_32px_-8px_rgb(0_0_0/0.9),0_0_20px_-8px_color-mix(in_srgb,var(--theme-accent)_50%,transparent)] backdrop-blur-xl">
      {label !== undefined && label !== "" && (
        <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          {label}
        </p>
      )}
      <div className="space-y-1.5">
        {payload.map((row, i) => {
          const dot = row.color ?? row.payload?.fill ?? "#f43f5e";
          return (
            <div key={i} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-xs text-zinc-400">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: dot, boxShadow: `0 0 8px 1px ${dot}` }}
                />
                {row.name ?? "Value"}
              </span>
              <span className="font-mono text-[13px] font-bold tabular-nums text-zinc-50">
                {row.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
