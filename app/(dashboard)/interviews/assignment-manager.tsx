"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { createInterviewAssignmentAction, deleteInterviewAssignmentAction } from "./actions";
import { assignmentToFilterPayload, dispatchAssignmentFilters } from "./filter-signal";
import type { InterviewAssignment } from "@/lib/interviewAssignments";

export function AssignmentManager({
  assignments,
  instructorOptions,
  courseOptions,
  universityOptions,
  facultyOptions,
}: {
  assignments: InterviewAssignment[];
  instructorOptions: { email: string; name: string }[];
  courseOptions: string[];
  universityOptions: string[];
  facultyOptions: string[];
}) {
  const router = useRouter();
  const [course, setCourse] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  // Multi-scope: empty = all. Legacy single values load as one-element lists.
  const [universities, setUniversities] = useState<string[]>([]);
  const [faculties, setFaculties] = useState<string[]>([]);
  const [selectedInstructors, setSelectedInstructors] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const toggleInList = (list: string[], value: string, set: (next: string[]) => void) => {
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  const viewing = viewingId ? assignments.find((a) => a.id === viewingId) ?? null : null;

  const toggleInstructor = (email: string) => {
    setSelectedInstructors((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email],
    );
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setMessage(null);

    try {
      const result = await createInterviewAssignmentAction({
        course,
        startDate,
        endDate,
        university: universities,
        faculty: faculties,
        instructorEmails: selectedInstructors.join(", "),
      });

      if (result.success) {
        setMessage({ text: "Assignment created.", type: "success" });
        setCourse("");
        setStartDate("");
        setEndDate("");
        setUniversities([]);
        setFaculties([]);
        setSelectedInstructors([]);
        router.refresh();
      } else {
        setMessage({ text: result.error || "Failed to create assignment.", type: "error" });
      }
    } catch {
      setMessage({ text: "Network error while creating assignment.", type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (assignment: InterviewAssignment): Promise<boolean> => {
    if (deletingId) return false;
    if (!window.confirm(`Remove the assignment for "${assignment.course}" (${assignment.startDate} – ${assignment.endDate})?`)) {
      return false;
    }
    setDeletingId(assignment.id);
    try {
      const result = await deleteInterviewAssignmentAction(assignment.id);
      if (result.success) {
        router.refresh();
        return true;
      }
      setMessage({ text: result.error || "Failed to delete assignment.", type: "error" });
      return false;
    } catch {
      setMessage({ text: "Network error while deleting assignment.", type: "error" });
      return false;
    } finally {
      setDeletingId(null);
    }
  };

  const canSave = course.trim() !== "" && startDate.trim() !== "" && endDate.trim() !== "" && selectedInstructors.length > 0;

  return (
    <div className="glass-panel hud-ring noise-overlay mesh-violet mb-6 space-y-4 p-4 md:p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-zinc-100">Interview Assignments</h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Lock instructors to a course + date range. They can only set statuses, never allocate.
            Click an assignment to load its filters into the Rule Builder below.
          </p>
        </div>
      </div>

      {message && (
        <div className={`rounded-xl border p-3 text-sm font-medium animate-pop ${message.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Course</label>
          <select value={course} onChange={(e) => setCourse(e.target.value)} className="field-dark focus:field-dark-focus py-1.5">
            <option value="">Select course…</option>
            {courseOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Start (DD/MM/YYYY)</label>
          <input
            type="text"
            inputMode="numeric"
            placeholder="DD/MM/YYYY"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600"
          />
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">End (DD/MM/YYYY)</label>
          <input
            type="text"
            inputMode="numeric"
            placeholder="DD/MM/YYYY"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600"
          />
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Universities (optional{universities.length > 0 ? ` · ${universities.length} selected` : " · all"})
          </label>
          <div className="max-h-28 space-y-1.5 overflow-y-auto rounded-[0.625rem] border border-white/10 bg-black/50 p-2.5">
            {universityOptions.length === 0 && (
              <p className="text-xs text-zinc-600">No universities found.</p>
            )}
            {universityOptions.map((u) => (
              <label key={u} className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px] text-zinc-300 transition-colors hover:text-white">
                <input
                  type="checkbox"
                  checked={universities.includes(u)}
                  onChange={() => toggleInList(universities, u, setUniversities)}
                  className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-itiAccent checked:bg-itiAccent"
                />
                <span className="truncate" title={u}>{u}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Faculties (optional{faculties.length > 0 ? ` · ${faculties.length} selected` : " · all"})
          </label>
          <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-[0.625rem] border border-white/10 bg-black/50 p-2.5">
            {facultyOptions.length === 0 && (
              <p className="text-xs text-zinc-600">No faculties found.</p>
            )}
            {facultyOptions.map((f) => (
              <label key={f} className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px] text-zinc-300 transition-colors hover:text-white">
                <input
                  type="checkbox"
                  checked={faculties.includes(f)}
                  onChange={() => toggleInList(faculties, f, setFaculties)}
                  className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-itiAccent checked:bg-itiAccent"
                />
                <span className="truncate" title={f}>{f}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Instructors ({selectedInstructors.length} selected)
          </label>
          <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-[0.625rem] border border-white/10 bg-black/50 p-2.5">
            {instructorOptions.length === 0 && (
              <p className="text-xs text-zinc-600">No instructor accounts found.</p>
            )}
            {instructorOptions.map(({ email, name }) => (
              <label key={email} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[13px] text-zinc-300 transition-colors hover:text-white">
                <input
                  type="checkbox"
                  checked={selectedInstructors.includes(email)}
                  onChange={() => toggleInstructor(email)}
                  className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-itiAccent checked:bg-itiAccent checked:shadow-[0_0_10px_-2px_color-mix(in_srgb,var(--theme-accent)_80%,transparent)]"
                />
                <span className="truncate">{name} <span className="text-zinc-600">({email})</span></span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button onClick={handleSave} disabled={isSaving || !canSave} className="btn-blood h-9 px-5">
          {isSaving ? "Saving..." : "Create Assignment"}
        </button>
      </div>

      {assignments.length > 0 && (
        <div className="space-y-2 border-t border-white/[0.06] pt-4">
          {assignments.map((a) => (
            <div
              key={a.id}
              className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-sm md:flex-row md:items-center md:justify-between"
            >
              <button
                type="button"
                onClick={() => dispatchAssignmentFilters(assignmentToFilterPayload(a))}
                title="Apply this assignment's filters to the Rule Builder"
                aria-label={`Apply filters from assignment ${a.course}`}
                className="min-w-0 flex-1 cursor-pointer rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-white/[0.04] active:scale-[0.99]"
              >
                <p className="truncate font-semibold text-zinc-100">{a.course}</p>
                <p className="mt-0.5 truncate text-xs text-zinc-500">
                  {a.startDate} – {a.endDate}
                  {a.universities.length > 0 ? ` · ${a.universities.join(", ")}` : ""}
                  {a.faculties.length > 0 ? ` · ${a.faculties.join(", ")}` : ""}
                  {" · "}{a.instructors.length} instructor{a.instructors.length === 1 ? "" : "s"}
                </p>
              </button>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewingId(a.id)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition-all hover:bg-white/[0.08] hover:text-white active:scale-95"
                >
                  View
                </button>
                <button
                  onClick={() => handleDelete(a)}
                  disabled={deletingId === a.id}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-all hover:bg-rose-500/25 active:scale-95 disabled:opacity-50"
                >
                  {deletingId === a.id ? "Removing..." : "Remove"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Dialog
        open={Boolean(viewing)}
        busy={Boolean(viewing && deletingId === viewing.id)}
        onClose={() => {
          if (!viewing || deletingId !== viewing.id) setViewingId(null);
        }}
        title={viewing?.course}
        ariaLabel={viewing ? `Assignment details for ${viewing.course}` : undefined}
        className="glass-panel noise-overlay mesh-ghost max-w-lg"
        footer={
          viewing ? (
            <div className="flex w-full items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={() => {
                  dispatchAssignmentFilters(assignmentToFilterPayload(viewing));
                  setViewingId(null);
                }}
                disabled={deletingId === viewing.id}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition-all hover:bg-white/[0.08] hover:text-white active:scale-95 disabled:opacity-50"
              >
                Apply filters
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewingId(null)}
                  disabled={deletingId === viewing.id}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-zinc-400 transition-colors hover:text-zinc-200 disabled:opacity-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const deleted = await handleDelete(viewing);
                    if (deleted) setViewingId(null);
                  }}
                  disabled={deletingId === viewing.id}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-all hover:bg-rose-500/25 active:scale-95 disabled:opacity-50"
                >
                  {deletingId === viewing.id ? "Removing..." : "Remove"}
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {viewing && (
          <div className="space-y-4 text-sm">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Date range</p>
                <p className="text-zinc-200">{viewing.startDate} – {viewing.endDate}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Universities ({viewing.universities.length > 0 ? viewing.universities.length : "all"})
                </p>
                {viewing.universities.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {viewing.universities.map((u) => (
                      <li key={u} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[13px] text-zinc-200">{u}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-zinc-500">All universities</p>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Faculties ({viewing.faculties.length > 0 ? viewing.faculties.length : "all"})
                </p>
                {viewing.faculties.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {viewing.faculties.map((f) => (
                      <li key={f} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[13px] text-zinc-200">{f}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-zinc-500">All faculties</p>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Instructors ({viewing.instructors.length})
                </p>
                <ul className="space-y-1.5">
                  {viewing.instructors.map((email) => (
                    <li key={email} className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                      <p className="truncate text-sm font-medium text-zinc-100">
                        {instructorOptions.find((o) => o.email === email)?.name || email}
                      </p>
                      <p className="truncate font-mono text-xs text-zinc-500">{email}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-xs text-zinc-600">
                Created by {viewing.createdBy || "unknown"}
                {viewing.createdAt ? ` · ${viewing.createdAt}` : ""}
              </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
