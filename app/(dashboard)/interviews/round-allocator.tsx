/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useState, useMemo, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { allocateToRoundAction, bulkUpdateInterviewStatusAction, syncInterviewStatusesAction, updateInterviewStatusAction } from "./actions";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { parseSheetDate } from "@/lib/dates";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import type { InterviewAssignment } from "@/lib/interviewAssignments";

interface InterviewStudent {
  id: string;
  originalRow: string[];
  index: number;
  rowNumber: number;
  timestamp: string;
  name: string;
  phone: string;
  /** Search-only: matched by search, never rendered */
  email: string;
  /** Search-only: matched by search, never rendered */
  nationalId: string;
  university: string;
  faculty: string;
  course: string;
  interviewStatus: string;
}

function InterviewTableRow({ student, isParentPending, canViewContact }: { student: InterviewStudent, isParentPending: boolean, canViewContact: boolean }) {
  const [localStatus, setLocalStatus] = useState(student.interviewStatus);
  const [isPending, startTransition] = useTransition();

  // Server-driven changes (bulk update, sync) arrive as new props after
  // router.refresh(). Sync them down; optimistic per-row edits are unaffected
  // because they don't change the prop, so this effect doesn't re-fire for them.
  useEffect(() => {
    setLocalStatus(student.interviewStatus);
  }, [student.interviewStatus]);

  const handleUpdate = (newStatus: string) => {
    const oldStatus = localStatus;
    setLocalStatus(newStatus); // Optimistic UI
    
    startTransition(async () => {
      const res = await updateInterviewStatusAction(student.rowNumber, newStatus);
      if (!res.success) {
        console.error(res.error);
        setLocalStatus(oldStatus); // Revert
      }
    });
  };

  const isRejected = localStatus === "Reject";
  const disabled = isPending || isParentPending;

  return (
    <tr className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03] ${isRejected ? 'opacity-50' : ''}`}>
      <td className={`px-4 py-3 font-medium text-zinc-100 ${isRejected ? 'line-through text-zinc-500' : ''}`}>{student.name}</td>
      {canViewContact && (
        <td className={`px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>{student.phone}</td>
      )}
      <td className={`px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>{student.course}</td>
      <td className={`px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>{student.university}</td>
      <td className={`px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>{student.faculty}</td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1.5">
          <button
            disabled={disabled}
            onClick={() => handleUpdate("Pass")}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${localStatus === "Pass" ? "border-emerald-400/50 bg-emerald-500 text-white shadow-[0_0_14px_-4px_rgb(16_185_129/0.8)]" : "border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"}`}
          >
            Pass
          </button>
          <button
            disabled={disabled}
            onClick={() => handleUpdate("Waitlist")}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${localStatus === "Waitlist" ? "border-amber-400/50 bg-amber-500 text-white shadow-[0_0_14px_-4px_rgb(245_158_11/0.8)]" : "border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"}`}
          >
            Waitlist
          </button>
          <button
            disabled={disabled}
            onClick={() => handleUpdate("Reject")}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${localStatus === "Reject" ? "border-rose-400/50 bg-rose-600 text-white shadow-[0_0_14px_-4px_rgb(225_29_72/0.8)]" : "border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"}`}
          >
            Reject
          </button>
        </div>
      </td>
    </tr>
  );
}

export function RoundAllocator({ data, headers, interviewStatusColIndex, roundColIndex, role, lockedAssignments }: {
  data: string[][],
  headers: string[],
  interviewStatusColIndex: number,
  roundColIndex: number,
  role: string,
  lockedAssignments: InterviewAssignment[],
}) {
  const isLocked = lockedAssignments.length > 0;
  const isSystemAdmin = role === "system_admin";
  // Contact columns are hidden from instructors but remain searchable.
  const canViewContact = role !== "instructor";

  const [courseFilter, setCourseFilter] = useState("All");
  const [universityFilter, setUniversityFilter] = useState("All");
  const [facultyFilter, setFacultyFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [roundName, setRoundName] = useState("");
  const [isAllocating, setIsAllocating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isBulking, setIsBulking] = useState(false);
  const [activeJob, setActiveJob] = useState<{ jobId: string; label: string } | null>(null);
  const [jobProgress, setJobProgress] = useState<{ done: number; total: number; status: string; position: number } | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [activeAssignmentId, setActiveAssignmentId] = useState<string | null>(
    lockedAssignments[0]?.id ?? null,
  );
  const router = useRouter();

  // Stop polling if the component unmounts mid-job.
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  // Polls a write job until it reaches a terminal state, then hands the
  // final status to onDone. Progress renders from jobProgress state.
  const pollJob = (
    jobId: string,
    label: string,
    onDone: (final: { status: string; done: number; total: number; failed: number; error?: string }) => void,
  ) => {
    stopPolling();
    setActiveJob({ jobId, label });
    setJobProgress({ done: 0, total: 0, status: "queued", position: 0 });

    const tick = async () => {
      try {
        const res = await fetch(`/api/sheets-jobs?jobId=${encodeURIComponent(jobId)}`);
        const body = await res.json();
        if (!body.success) throw new Error(body.error || "Job lookup failed");
        const job = body.job;
        setJobProgress({ done: job.done, total: job.total, status: job.status, position: job.position });
        if (job.status === "done" || job.status === "failed") {
          stopPolling();
          setActiveJob(null);
          onDone(job);
        }
      } catch (e) {
        stopPolling();
        setActiveJob(null);
        onDone({ status: "failed", done: 0, total: 0, failed: 0, error: e instanceof Error ? e.message : "Progress check failed" });
      }
    };

    void tick();
    pollRef.current = setInterval(() => void tick(), 1500);
  };

  const activeAssignment = lockedAssignments.find((a) => a.id === activeAssignmentId)
    ?? lockedAssignments[0]
    ?? null;

  // Effective filters: locked assignments override the editable filter state.
  const effCourse = isLocked ? (activeAssignment?.course ?? "All") : courseFilter;
  const effUniversity = isLocked ? (activeAssignment?.university || "All") : universityFilter;
  const effFaculty = isLocked ? (activeAssignment?.faculty || "All") : facultyFilter;
  const effStartDate = isLocked ? (activeAssignment?.startDate ?? "") : startDate;
  const effEndDate = isLocked ? (activeAssignment?.endDate ?? "") : endDate;

  // Resolve contact columns dynamically; absent columns simply never match.
  const emailIdx = useMemo(() => {
    const lowered = headers.map((h) => String(h).toLowerCase());
    return lowered.findIndex((h) => h.includes("email") || h.includes("e-mail"));
  }, [headers]);
  const nationalIdIdx = useMemo(() => {
    const lowered = headers.map((h) => String(h).toLowerCase().trim());
    return lowered.findIndex((h) => h === "id" || h.includes("national"));
  }, [headers]);
  
  const [isPending] = useTransition();
  const [isMounted, setIsMounted] = useState(false);

  const allStudents = useMemo(() => {
    return data.flatMap((row, index) => {
      // Allocation dedup: a non-empty Round cell means this application was
      // already allocated to a classroom — hide it completely to prevent
      // double-booking. New applications (blank Round) show normally.
      if (roundColIndex !== -1 && String(row[roundColIndex] || "").trim() !== "") {
        return [];
      }
      const c = normalizeCourseName(row[9] || "") || "Unknown";
      let fetchedStatus = interviewStatusColIndex !== -1 ? row[interviewStatusColIndex] : "";
      fetchedStatus = String(fetchedStatus || "").trim();

      return [{
        id: `applicant-${row[3] || row[2]}-${row[5] || index}`,
        originalRow: row,
        index: index,
        rowNumber: index + 2,
        timestamp: row[0] || "",
        name: row[3] || row[2] || "Unknown",
        phone: row[5] || "Unknown",
        email: emailIdx !== -1 ? String(row[emailIdx] || "").trim() : "",
        nationalId: nationalIdIdx !== -1 ? String(row[nationalIdIdx] || "").trim() : "",
        university: (row[6] || "Unknown").trim(),
        faculty: (row[7] || "Unknown").trim(),
        course: c,
        interviewStatus: fetchedStatus,
      }];
    });
  }, [data, interviewStatusColIndex, roundColIndex, emailIdx, nationalIdIdx]);

  // Rows hidden by the allocation filter (for the subtle indicator).
  const hiddenAllocatedCount = data.length - allStudents.length;

  // Unified Load Effect (skipped in locked mode: filters come from the assignment)
  useEffect(() => {
    if (isLocked) {
      setIsMounted(true);
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        const savedCourse = sessionStorage.getItem("allocator_course");
        if (savedCourse) setCourseFilter(savedCourse);
        
        const savedUni = sessionStorage.getItem("allocator_university");
        if (savedUni) setUniversityFilter(savedUni);
        
        const savedFac = sessionStorage.getItem("allocator_faculty");
        if (savedFac) setFacultyFilter(savedFac);
        
        const savedStart = sessionStorage.getItem("allocator_start");
        if (savedStart) setStartDate(savedStart);
        
        const savedEnd = sessionStorage.getItem("allocator_end");
        if (savedEnd) setEndDate(savedEnd);
        
        const savedRound = sessionStorage.getItem("allocator_roundName");
        if (savedRound) setRoundName(savedRound);
        
      } catch (e) {
        console.error("Failed to parse sessionStorage", e);
      }
      setIsMounted(true);
    }
  }, [isLocked]);

  // Unified Save Effect (skipped in locked mode)
  useEffect(() => {
    if (isMounted && !isLocked) {
      sessionStorage.setItem("allocator_course", courseFilter);
      sessionStorage.setItem("allocator_university", universityFilter);
      sessionStorage.setItem("allocator_faculty", facultyFilter);
      sessionStorage.setItem("allocator_start", startDate);
      sessionStorage.setItem("allocator_end", endDate);
      sessionStorage.setItem("allocator_roundName", roundName);
    }
  }, [isMounted, isLocked, courseFilter, universityFilter, facultyFilter, startDate, endDate, roundName]);

  const courses = useMemo(() => Array.from(new Set(allStudents.map(s => s.course).filter(Boolean))), [allStudents]);
  const universities = useMemo(() => Array.from(new Set(allStudents.map(s => s.university).filter(Boolean))), [allStudents]);
  const faculties = useMemo(() => Array.from(new Set(allStudents.map(s => s.faculty).filter(Boolean))), [allStudents]);

  const filteredStudents = useMemo(() => {
    const scoped = allStudents.filter((s) =>
      matchesInterviewFilters(s, {
        course: effCourse,
        university: effUniversity,
        faculty: effFaculty,
        startDate: effStartDate,
        endDate: effEndDate,
      }),
    );

    // Contact search: phone, email, and national ID match even though they
    // are hidden from instructors — only the name column stays visible.
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scoped;
    const qDigits = q.replace(/\D/g, "");

    return scoped.filter((s) => {
      if (s.name.toLowerCase().includes(q)) return true;
      if (s.phone && s.phone.toLowerCase().includes(q)) return true;
      if (s.email && s.email.toLowerCase().includes(q)) return true;
      if (s.nationalId && s.nationalId.toLowerCase().includes(q)) return true;
      if (qDigits && s.phone.replace(/\D/g, "").includes(qDigits)) return true;
      return false;
    });
  }, [allStudents, effCourse, effUniversity, effFaculty, effStartDate, effEndDate, searchQuery]);


  const handleAllocate = async () => {
    if (!roundName.trim()) {
      setMessage({ text: "Please provide a Target Round Name.", type: "error" });
      return;
    }
    const passedStudents = filteredStudents.filter(s => s.interviewStatus === "Pass");
    if (passedStudents.length === 0) {
      setMessage({ text: "No students are currently marked as 'Pass'.", type: "error" });
      return;
    }

    setIsAllocating(true);
    setMessage(null);

    const payload = passedStudents.map(s => ({
      originalRow: s.originalRow,
      rowNumber: s.index + 2
    }));

    const result = await allocateToRoundAction(roundName, payload);

    if (result.success) {
      setMessage({ text: `Successfully allocated ${payload.length} passed students to round '${roundName}'!`, type: "success" });
      setRoundName("");

      // Cleanup
      sessionStorage.removeItem("allocator_course");
      sessionStorage.removeItem("allocator_university");
      sessionStorage.removeItem("allocator_faculty");
      sessionStorage.removeItem("allocator_start");
      sessionStorage.removeItem("allocator_end");
      sessionStorage.removeItem("allocator_roundName");
      // Allocated rows are now marked in Form_Responses_1 — refresh so they
      // disappear from the workspace immediately.
      router.refresh();
    } else {
      setMessage({ text: result.error || "Failed to allocate.", type: "error" });
    }

    setIsAllocating(false);
  };

  const handleSync = async () => {
    setIsSyncing(true);
    setMessage(null);

    const result = await syncInterviewStatusesAction() as
      | { success: true; jobId: string | null; total?: number }
      | { success: false; error?: string };

    if (!result.success) {
      setMessage({ text: result.error || "Failed to sync.", type: "error" });
      setIsSyncing(false);
      return;
    }

    if (!result.jobId) {
      setMessage({ text: "No empty statuses to fill.", type: "success" });
      setIsSyncing(false);
      return;
    }

    pollJob(result.jobId, "Syncing empty statuses", (final) => {
      setIsSyncing(false);
      if (final.status === "done") {
        setMessage({ text: `Synced ${final.done} empty interview statuses.`, type: "success" });
        router.refresh();
      } else {
        setMessage({ text: final.error || "Sync failed.", type: "error" });
        router.refresh();
      }
    });
  };

  const handleBulk = async (status: "Pass" | "Waitlist" | "Reject") => {
    const count = filteredStudents.length;
    if (count === 0) {
      setMessage({ text: "No students match the current filters.", type: "error" });
      return;
    }
    if (!window.confirm(`Set interview status to "${status}" for all ${count} filtered students?`)) return;

    setIsBulking(true);
    setMessage(null);

    const result = await bulkUpdateInterviewStatusAction(
      status,
      filteredStudents.map((s) => s.rowNumber),
    ) as
      | { success: true; jobId: string; total: number }
      | { success: false; error?: string };

    if (!result.success) {
      setMessage({ text: result.error || "Failed to update statuses.", type: "error" });
      setIsBulking(false);
      return;
    }

    pollJob(result.jobId, `Setting ${count} students to "${status}"`, (final) => {
      setIsBulking(false);
      if (final.status === "done") {
        setMessage({ text: `Set ${final.done} students to "${status}".`, type: "success" });
        router.refresh();
      } else {
        setMessage({ text: final.error || "Bulk update failed.", type: "error" });
        router.refresh();
      }
    });
  };

  if (!isMounted) return null; // Block Early Render

  return (
    <div className="space-y-6">
      <AnimatePresence>
        {message && (
          <motion.div
            key={message.text}
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={`rounded-xl border p-4 text-sm font-medium ${message.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}
          >
            {message.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Queued write-job progress: serialized server-side across users. */}
      <AnimatePresence>
        {activeJob && jobProgress && (
          <motion.div
            key={activeJob.jobId}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-4"
          >
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium text-sky-200">
                {activeJob.label}
                {jobProgress.status === "queued" && jobProgress.position > 0 && (
                  <span className="text-sky-300/70"> — waiting behind another write…</span>
                )}
              </span>
              <span className="font-mono text-xs text-sky-300">
                {jobProgress.total > 0 ? `${jobProgress.done} / ${jobProgress.total}` : "starting…"}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/50">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-500"
                style={{ width: jobProgress.total > 0 ? `${Math.round((jobProgress.done / jobProgress.total) * 100)}%` : "4%" }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isLocked && activeAssignment && (
        <div className="glass-panel hud-ring noise-overlay mesh-violet animate-rise flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-5">
          <div>
            <h3 className="text-base font-bold tracking-tight text-zinc-100">Assigned Interviews</h3>
            <p className="mt-1 text-[13px] text-zinc-400">
              {activeAssignment.course} · {activeAssignment.startDate} – {activeAssignment.endDate}
              {activeAssignment.university ? ` · ${activeAssignment.university}` : ""}
              {activeAssignment.faculty ? ` · ${activeAssignment.faculty}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-zinc-600">Filters are locked by your assignment. You can only set statuses.</p>
          </div>
          {lockedAssignments.length > 1 && (
            <select
              value={activeAssignment.id}
              onChange={(e) => setActiveAssignmentId(e.target.value)}
              className="field-dark focus:field-dark-focus w-full py-2 md:w-64"
              aria-label="Select assignment"
            >
              {lockedAssignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.course} · {a.startDate}–{a.endDate}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Rule Builder */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-zinc-100">
              {isLocked ? "Applicants" : "Rule Builder"}
            </h3>
            {hiddenAllocatedCount > 0 && (
              <p className="mt-0.5 text-xs text-zinc-600">
                {hiddenAllocatedCount} allocated application{hiddenAllocatedCount === 1 ? "" : "s"} hidden
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isSystemAdmin && !isLocked && (
              <>
                <button
                  onClick={() => handleBulk("Pass")}
                  disabled={isBulking || isSyncing || isAllocating || filteredStudents.length === 0}
                  title="Set all filtered students to Pass"
                  className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-all hover:bg-emerald-500/25 active:scale-95 disabled:pointer-events-none disabled:opacity-50"
                >
                  {isBulking ? "..." : "Pass all"}
                </button>
                <button
                  onClick={() => handleBulk("Waitlist")}
                  disabled={isBulking || isSyncing || isAllocating || filteredStudents.length === 0}
                  title="Set all filtered students to Waitlist"
                  className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 transition-all hover:bg-amber-500/25 active:scale-95 disabled:pointer-events-none disabled:opacity-50"
                >
                  {isBulking ? "..." : "Waitlist all"}
                </button>
                <button
                  onClick={() => handleBulk("Reject")}
                  disabled={isBulking || isSyncing || isAllocating || filteredStudents.length === 0}
                  title="Set all filtered students to Reject"
                  className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-all hover:bg-rose-500/25 active:scale-95 disabled:pointer-events-none disabled:opacity-50"
                >
                  {isBulking ? "..." : "Reject all"}
                </button>
              </>
            )}
            {!isLocked && (
              <button
                onClick={handleSync}
                disabled={isSyncing || isAllocating || isBulking}
                title="Auto-fill blank Interview cells: Pass for Python Level 1, Waitlist otherwise"
                className="btn-ghost-dark h-9 whitespace-nowrap px-4"
              >
                {isSyncing ? "Syncing..." : "Sync Empty Statuses"}
              </button>
            )}
          </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Course</label>
            <select
              className="field-dark focus:field-dark-focus py-1.5 disabled:cursor-not-allowed disabled:opacity-60"
              value={effCourse}
              disabled={isLocked}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              <option value="All">All Courses</option>
              {courses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">University</label>
            <select
              className="field-dark focus:field-dark-focus py-1.5 disabled:cursor-not-allowed disabled:opacity-60"
              value={effUniversity}
              disabled={isLocked}
              onChange={(e) => setUniversityFilter(e.target.value)}
            >
              <option value="All">All Universities</option>
              {universities.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Faculty</label>
            <select
              className="field-dark focus:field-dark-focus py-1.5 disabled:cursor-not-allowed disabled:opacity-60"
              value={effFaculty}
              disabled={isLocked}
              onChange={(e) => setFacultyFilter(e.target.value)}
            >
              <option value="All">All Faculties</option>
              {faculties.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Date Range (DD/MM/YYYY)</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                placeholder="DD/MM/YYYY"
                className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600 disabled:cursor-not-allowed disabled:opacity-60"
                value={effStartDate}
                disabled={isLocked}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <span className="text-slate-500">-</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="DD/MM/YYYY"
                className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600 disabled:cursor-not-allowed disabled:opacity-60"
                value={effEndDate}
                disabled={isLocked}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            {((effStartDate.trim() !== "" && !parseSheetDate(effStartDate)) || (effEndDate.trim() !== "" && !parseSheetDate(effEndDate))) && (
              <span className="text-xs text-amber-400 mt-1">Use DD/MM/YYYY format, e.g. 25/09/2026</span>
            )}
          </div>
        </div>
      </div>

      {/* Round Creation (admins only) */}
      {!isLocked && (
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise flex flex-col gap-4 p-4 md:flex-row md:items-end md:p-6" style={{ animationDelay: "60ms" }}>
        <div className="w-full flex-1">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">Target Round Name</label>
          <input
            type="text"
            placeholder="e.g. Python lvl 1 R1"
            className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
            value={roundName}
            onChange={(e) => setRoundName(e.target.value)}
          />
        </div>
        <button
          onClick={handleAllocate}
          disabled={isAllocating || filteredStudents.length === 0}
          className="btn-blood h-11 w-full whitespace-nowrap px-6 md:w-auto"
        >
          {isAllocating ? "Allocating..." : `Allocate ${filteredStudents.filter(s => s.interviewStatus === "Pass").length} Passed Students to Round`}
        </button>
      </div>
      )}

      {/* Live Preview Table */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise overflow-hidden" style={{ animationDelay: "120ms" }}>
        <div className="sticky top-0 z-20 flex items-center justify-between rounded-t-2xl border-b border-white/[0.06] bg-black/40 px-4 py-3">
          <h4 className="text-sm font-semibold text-zinc-200">Live Preview ({filteredStudents.length} matches)</h4>
          <span className="mr-2 hidden items-center gap-1.5 text-xs text-zinc-500 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse-dot" />
            Auto-saving to Sheet
          </span>
        </div>
        <div className="border-b border-white/[0.06] bg-black/40 px-4 py-2.5">
          <input
            type="text"
            placeholder="Search name, phone, email, or ID…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600"
            aria-label="Search applicants"
          />
        </div>
        <div className="relative max-h-[60vh] overflow-y-auto">
          <table className="table-shell text-left">
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-black/40 text-xs uppercase text-zinc-500 shadow-md backdrop-blur-xl">
              <tr>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Name</th>
                {canViewContact && (
                  <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Phone</th>
                )}
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Course</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">University</th>
                <th className="whitespace-nowrap bg-black/40 px-4 py-3 font-semibold">Faculty</th>
                <th className="bg-black/40 px-4 py-3 text-right font-semibold">Interview Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.slice(0, 50).map((student, index) => (
                <InterviewTableRow key={`${student.id}-${index}`} student={student} isParentPending={isPending || isBulking} canViewContact={canViewContact} />
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={canViewContact ? 6 : 5} className="px-4 py-8 text-center text-zinc-500">
                    No students match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredStudents.length > 50 && (
            <div className="border-t border-white/[0.06] bg-black/40 px-4 py-2 text-center text-xs text-zinc-500">
              Showing first 50 of {filteredStudents.length} matches (allocation applies to all matches)
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
