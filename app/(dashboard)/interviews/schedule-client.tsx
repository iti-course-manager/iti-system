"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Save } from "lucide-react";
import {
  saveInterviewSlotAction,
  deleteInterviewSlotAction,
} from "./schedule-actions";
import { type InterviewSlot } from "@/lib/interviewSchedule";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

export function RoundScheduler({ slots }: { slots: InterviewSlot[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // New slot form state.
  const [course, setCourse] = useState("");
  const [roundName, setRoundName] = useState("");
  const [startDateTime, setStartDateTime] = useState("");
  const [endDateTime, setEndDateTime] = useState("");
  const [status] = useState<Exclude<InterviewSlot["status"], "archived">>("open");
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating || isPending) return;
    setIsCreating(true);
    setMessage(null);
    try {
      const result = await saveInterviewSlotAction({
        course: course.trim(),
        roundName: roundName.trim(),
        startDateTime: startDateTime.trim(),
        endDateTime: endDateTime.trim(),
        status,
      });
      if (!result.success) {
        setMessage({ text: result.error || "Failed to create slot.", type: "error" });
        return;
      }
      setMessage({ text: "Interview slot created.", type: "success" });
      setCourse("");
      setRoundName("");
      setStartDateTime("");
      setEndDateTime("");
      void router.refresh();
    } catch {
      setMessage({ text: "Network error while creating slot.", type: "error" });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (slotId: string) => {
    const slot = slots.find((s) => s.id === slotId);
    if (!slot || !window.confirm(`Remove the interview slot "${slot.course} · ${slot.roundName}"?`)) return;
    startTransition(async () => {
      try {
        const result = await deleteInterviewSlotAction(slotId);
        if (!result.success) {
          setMessage({ text: result.error || "Failed to delete slot.", type: "error" });
          return;
        }
        setMessage({ text: "Slot removed.", type: "success" });
        void router.refresh();
      } catch {
        setMessage({ text: "Network error while deleting slot.", type: "error" });
      }
    });
  };

  const canCreate =
    course.trim() !== "" &&
    roundName.trim() !== "" &&
    startDateTime.trim() !== "" &&
    endDateTime.trim() !== "";

  return (
    <div className="space-y-5 p-4 sm:p-6">
      {message && (
        <div
          key={message.text}
          className={`rounded-xl border p-3 text-sm font-medium animate-pop ${
            message.type === "success"
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/25 bg-rose-500/10 text-rose-300"
          }`}
          role="alert"
          aria-live="polite"
        >
          {message.text}
        </div>
      )}

      {/* New slot form */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-4 p-5">
        <div className="flex items-center gap-2">
          <Plus className="h-5 w-5 text-itiAccent" />
          <h2 className="text-sm font-semibold text-zinc-100">Schedule a new interview slot</h2>
        </div>
        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Course</label>
            <input
              className={inputClass}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g. Python Level 1"
            />
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Round name</label>
            <input
              className={inputClass}
              value={roundName}
              onChange={(e) => setRoundName(e.target.value)}
              placeholder="e.g. R1"
            />
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Start (DD/MM/YYYY HH:mm)</label>
            <input className={inputClass} value={startDateTime} onChange={(e) => setStartDateTime(e.target.value)} placeholder="25/09/2026 09:00" />
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">End (DD/MM/YYYY HH:mm)</label>
            <input className={inputClass} value={endDateTime} onChange={(e) => setEndDateTime(e.target.value)} placeholder="25/09/2026 11:00" />
          </div>
          <button type="submit" disabled={isCreating || isPending || !canCreate} className="btn-blood h-10 px-5 whitespace-nowrap">
            <Save className="h-4 w-4" /> {isCreating || isPending ? "Creating…" : "Create slot"}
          </button>
        </form>
        <p className="text-[11px] text-zinc-600">
          Slots for the same course/round must not overlap. People count is automatic (no capacity limit).
        </p>
      </div>

      {/* Slots table */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise overflow-hidden">
        <div className="sticky top-0 z-20 flex items-center justify-between rounded-t-2xl border-b border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-3">
          <h4 className="text-sm font-semibold text-zinc-200">Scheduled Slots ({slots.length})</h4>
          <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">auto people count</span>
        </div>
        <div className="overflow-x-auto bg-[var(--panel-solid)]">
          <table className="table-shell text-left min-w-full">
            <thead className="sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--panel-2)] text-xs uppercase text-zinc-500 shadow-sm">
              <tr>
                <th className="sticky left-0 z-20 bg-[var(--panel-2)] px-4 py-3 font-semibold">Course · Round</th>
                <th className="px-4 py-3 font-semibold">Date / Time</th>
                <th className="px-4 py-3 font-semibold text-right">People (auto)</th>
                <th className="px-4 py-3 font-semibold text-right">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {slots.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-zinc-500">
                    No interview slots scheduled yet. Create one above.
                  </td>
                </tr>
              ) : (
                slots.map((slot) => (
                  <tr
                    key={slot.id}
                    className="border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.02]"
                  >
                    <td className="sticky left-0 z-10 bg-[var(--panel-solid)] px-4 py-3 font-medium text-zinc-100">
                      {slot.course} · <span className="text-zinc-400">{slot.roundName}</span>
                    </td>
                    <td className="px-4 py-3 text-zinc-300 font-mono text-xs">
                      {slot.startDateTime} – {slot.endDateTime}
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-300">{slot.bookedCount}</td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                        {slot.status === "closed" ? "Closed" : "Open"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(slot.id)}
                        disabled={isPending}
                        title="Delete slot"
                        className="min-h-[36px] min-w-[36px] rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 text-xs text-rose-300 transition-colors hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-white/[0.06] bg-black/40 px-4 py-2 flex items-center justify-between text-[11px] text-zinc-500">
          <span>Total people (all slots): {slots.reduce((sum, s) => sum + (Number(s.bookedCount) || 0), 0)}</span>
          <span>No capacity limit. Count is based on allocated applicants for the course/round.</span>
        </div>
      </div>
    </div>
  );
}
