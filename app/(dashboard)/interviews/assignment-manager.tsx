"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createInterviewAssignmentAction, deleteInterviewAssignmentAction } from "./actions";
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
  const [university, setUniversity] = useState("All");
  const [faculty, setFaculty] = useState("All");
  const [selectedInstructors, setSelectedInstructors] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const toggleInstructor = (email: string) => {
    setSelectedInstructors((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email],
    );
  };

  const handleSave = async () => {
    setIsSaving(true);
    setMessage(null);

    const result = await createInterviewAssignmentAction({
      course,
      startDate,
      endDate,
      university: university === "All" ? "" : university,
      faculty: faculty === "All" ? "" : faculty,
      instructorEmails: selectedInstructors.join(", "),
    });

    if (result.success) {
      setMessage({ text: "Assignment created.", type: "success" });
      setCourse("");
      setStartDate("");
      setEndDate("");
      setUniversity("All");
      setFaculty("All");
      setSelectedInstructors([]);
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to create assignment.", type: "error" });
    }

    setIsSaving(false);
  };

  const handleDelete = async (assignment: InterviewAssignment) => {
    if (!window.confirm(`Remove the assignment for "${assignment.course}" (${assignment.startDate} – ${assignment.endDate})?`)) return;
    setDeletingId(assignment.id);
    const result = await deleteInterviewAssignmentAction(assignment.rowNumber);
    if (result.success) {
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to delete assignment.", type: "error" });
    }
    setDeletingId(null);
  };

  const canSave = course.trim() !== "" && startDate.trim() !== "" && endDate.trim() !== "" && selectedInstructors.length > 0;

  return (
    <div className="glass-panel hud-ring noise-overlay mesh-violet mb-6 space-y-4 p-4 md:p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-zinc-100">Interview Assignments</h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Lock instructors to a course + date range. They can only set statuses, never allocate.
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
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">University (optional)</label>
          <select value={university} onChange={(e) => setUniversity(e.target.value)} className="field-dark focus:field-dark-focus py-1.5">
            <option value="All">All Universities</option>
            {universityOptions.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Faculty (optional)</label>
          <select value={faculty} onChange={(e) => setFaculty(e.target.value)} className="field-dark focus:field-dark-focus py-1.5">
            <option value="All">All Faculties</option>
            {facultyOptions.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Instructors ({selectedInstructors.length} selected)
          </label>
          <div className="max-h-28 space-y-1.5 overflow-y-auto rounded-[0.625rem] border border-white/10 bg-black/50 p-2.5">
            {instructorOptions.length === 0 && (
              <p className="text-xs text-zinc-600">No instructor accounts found.</p>
            )}
            {instructorOptions.map(({ email, name }) => (
              <label key={email} className="flex cursor-pointer items-center gap-2 text-[13px] text-zinc-300 transition-colors hover:text-white">
                <input
                  type="checkbox"
                  checked={selectedInstructors.includes(email)}
                  onChange={() => toggleInstructor(email)}
                  className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-rose-500 checked:bg-rose-600 checked:shadow-[0_0_10px_-2px_rgb(225_29_72/0.8)]"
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
              <div className="min-w-0">
                <p className="truncate font-semibold text-zinc-100">{a.course}</p>
                <p className="mt-0.5 truncate text-xs text-zinc-500">
                  {a.startDate} – {a.endDate}
                  {a.university ? ` · ${a.university}` : ""}
                  {a.faculty ? ` · ${a.faculty}` : ""}
                  {" · "}{a.instructors.length} instructor{a.instructors.length === 1 ? "" : "s"}: {a.instructors.join(", ")}
                </p>
              </div>
              <button
                onClick={() => handleDelete(a)}
                disabled={deletingId === a.id}
                className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-all hover:bg-rose-500/25 active:scale-95 disabled:opacity-50"
              >
                {deletingId === a.id ? "Removing..." : "Remove"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
