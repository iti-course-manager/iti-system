"use client";

import { useState } from "react";
import { Bookmark, BookmarkPlus, X } from "lucide-react";
import { MAX_PRESETS, type FilterPreset } from "@/lib/dataManagerPresets";

/**
 * Saved filter presets: name the current filter/search snapshot, re-apply
 * in one click (auto-switching tabs), live row counts per preset.
 */
export function PresetManager({
  presets,
  counts,
  activeTab,
  canSave,
  isFull,
  onSave,
  onApply,
  onDelete,
}: {
  presets: FilterPreset[];
  counts: Record<string, number>;
  activeTab: string;
  canSave: boolean;
  isFull: boolean;
  onSave: (name: string) => void;
  onApply: (preset: FilterPreset) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState("");

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed || isFull) return;
    onSave(trimmed);
    setName("");
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 lg:flex-row lg:items-center">
      <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
        <Bookmark className="h-3.5 w-3.5" />
        Presets
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
          placeholder="Name current filters…"
          aria-label="Preset name"
          maxLength={60}
          className="w-44 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-zinc-200 outline-none transition-colors placeholder:text-zinc-600 focus:border-itiAccent"
        />
        <button
          type="button"
          onClick={save}
          disabled={!name.trim() || !canSave || isFull}
          title={isFull ? `Preset limit reached (${MAX_PRESETS}) — delete one first` : "Save current filters as a preset"}
          className="inline-flex items-center gap-1 rounded-lg border border-itiAccent/30 bg-itiAccent/10 px-2.5 py-1.5 text-xs font-semibold text-white transition-all hover:bg-itiAccent/20 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          Save
        </button>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
        {presets.length === 0 && (
          <span className="truncate text-xs text-zinc-600">
            No saved presets yet — filter the grid, name it, save it.
          </span>
        )}
        {presets.map((p) => (
          <span
            key={p.id}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] py-1 pl-2.5 pr-1 text-xs text-zinc-300"
            title={`${p.filters.length} filter${p.filters.length === 1 ? "" : "s"}${p.rowQuery ? ` + search "${p.rowQuery}"` : ""} on ${p.tab}`}
          >
            <button
              type="button"
              onClick={() => onApply(p)}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-white"
            >
              <span className="max-w-[140px] truncate font-medium">{p.name}</span>
              <span className="rounded-md bg-itiAccent/25 px-1.5 py-0.5 font-mono tabular-nums text-white">
                {counts[p.id] ?? 0}
              </span>
              {p.tab !== activeTab && (
                <span className="max-w-[100px] truncate rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {p.tab}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onDelete(p.id)}
              aria-label={`Delete preset ${p.name}`}
              className="inline-flex min-h-[44px] items-center rounded p-0.5 text-zinc-500 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
