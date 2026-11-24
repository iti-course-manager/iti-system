import type { LucideIcon } from "lucide-react";

/**
 * Server-safe empty state for table bodies: ghosted icon + copy.
 * Render inside a full-width <td>. Pure visual layer.
 */
export function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center animate-rise">
      <div className="relative">
        <div className="absolute -inset-2 rounded-2xl bg-itiAccent/15 blur-lg" aria-hidden />
        <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-zinc-500">
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <p className="text-sm font-medium text-zinc-300">{title}</p>
      {hint ? <p className="max-w-xs text-xs leading-relaxed text-zinc-500">{hint}</p> : null}
    </div>
  );
}
