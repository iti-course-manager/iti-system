/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useState, useMemo, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { allocateToRoundAction, bulkUpdateInterviewStatusAction, syncInterviewStatusesAction, syncQuizGradesAction, updateInterviewStatusAction } from "./actions";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import { parseSheetDate } from "@/lib/dates";
import { matchesInterviewFilters } from "@/lib/interviewFilter";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog } from "@/components/ui/dialog";
import { StudentNameButton } from "@/components/student/student-profile-modal";
import {
  ColumnResizeHandle,
  ResetColumnWidthsButton,
  useResizableColumns,
  type ColumnDef,
} from "@/components/ui/resizable-columns";
import { APPLY_ASSIGNMENT_FILTERS_EVENT, type AssignmentFilterPayload } from "./filter-signal";
import type { InterviewAssignment } from "@/lib/interviewAssignments";
import { courseConfigKey } from "@/lib/courseConfig";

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
  /** Opaque server-signed lookup token for non-admin profile views */
  profileToken?: string;
  university: string;
  faculty: string;
  course: string;
  interviewStatus: string;
}

function InterviewTableRow({ student, isParentPending, canViewContact, rowIndex, nameWidth, autoAccept }: { student: InterviewStudent, isParentPending: boolean, canViewContact: boolean, rowIndex: number, nameWidth: number, autoAccept: boolean }) {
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
      try {
        const res = await updateInterviewStatusAction(student.rowNumber, newStatus, { phone: (student as { phone?: string }).phone || "", name: (student as { name?: string }).name || "" });
        if (!res.success) {
          console.error(res.error);
          setLocalStatus(oldStatus); // Revert
        }
      } catch (err) {
        console.error(err);
        setLocalStatus(oldStatus); // Revert on network/server throw
      }
    });
  };

  const isRejected = localStatus === "Reject";
  const disabled = isPending || isParentPending;

  return (
    <tr style={{ animationDelay: `${Math.min(rowIndex, 11) * 25}ms` }} className={`animate-row-in row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03] ${isRejected ? 'opacity-50' : ''}`}>
      <td className={`sticky left-0 z-10 overflow-hidden border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-medium text-zinc-100 ${isRejected ? 'line-through text-zinc-500' : ''}`}>
        <StudentNameButton
          name={student.name}
          phone={student.phone}
          nationalId={student.nationalId}
          profileToken={student.profileToken}
          className="w-full font-medium text-zinc-100"
        />
      </td>
      {canViewContact && (
        <td
          style={{ left: nameWidth }}
          className={`sticky z-10 overflow-hidden truncate whitespace-nowrap border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}
        >
          {student.phone}
        </td>
      )}
      <td className={`overflow-hidden break-words px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>
        {student.course}
        {autoAccept && (
          <span
            className="ml-1.5 inline-block whitespace-nowrap rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-emerald-300"
            title="This course does not require an interview — the applicant is auto-approved on allocation."
          >
            Auto-accept
          </span>
        )}
      </td>
      <td className={`overflow-hidden break-words px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>{student.university}</td>
      <td className={`overflow-hidden break-words px-4 py-3 text-zinc-400 ${isRejected ? 'line-through' : ''}`}>{student.faculty}</td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1.5">
          <button
            disabled={disabled}
            onClick={() => handleUpdate("Pass")}
            className={`inline-flex min-h-[44px] items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${localStatus === "Pass" ? "border-emerald-400/50 bg-emerald-500 text-white shadow-[0_0_14px_-4px_rgb(16_185_129/0.8)]" : "border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"}`}
          >
            Pass
          </button>
          <button
            disabled={disabled}
            onClick={() => handleUpdate("Waitlist")}
            className={`inline-flex min-h-[44px] items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${localStatus === "Waitlist" ? "border-amber-400/50 bg-amber-500 text-white shadow-[0_0_14px_-4px_rgb(245_158_11/0.8)]" : "border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"}`}
          >
            Waitlist
          </button>
          <button
            disabled={disabled}
            onClick={() => handleUpdate("Reject")}
            className={`inline-flex min-h-[44px] items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${localStatus === "Reject" ? "border-rose-400/50 bg-rose-600 text-white shadow-[0_0_14px_-4px_rgb(225_29_72/0.8)]" : "border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"}`}
          >
            Reject
          </button>
        </div>
      </td>
    </tr>
  );
}

/**
 * Multi-select checkbox dropdown for a filter dimension. Empty selection =
 * All (no constraint). Mirrors the assignment instructor picker styling.
 */
function MultiFilterDropdown({
  label,
  allLabel,
  options,
  selected,
  onChange,
  disabled,
}: {
  label: string;
  allLabel: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const visible = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (value: string) => {
    onChange(
      selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value],
    );
  };

  const buttonText =
    selected.length === 0 ? allLabel : `${selected.length} selected`;

  return (
    <div className="flex flex-col">
      <span className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">{label}</span>
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setQuery("");
            setOpen((o) => !o);
          }}
          title={selected.length > 0 ? selected.join(", ") : allLabel}
          className="field-dark focus:field-dark-focus flex w-full items-center justify-between gap-2 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="truncate">{buttonText}</span>
          <span className="shrink-0 text-zinc-500">▾</span>
        </button>
        {open && !disabled && (
            <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-[var(--panel-solid)] p-2 shadow-2xl animate-pop">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${label.toLowerCase()}…`}
                className="field-dark focus:field-dark-focus mb-2 py-1.5 text-xs placeholder:text-zinc-600"
              />
              <div className="mb-1 flex items-center justify-between px-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChange([...options])}
                  className="font-medium text-zinc-400 transition-colors hover:text-zinc-200"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="font-medium text-zinc-400 transition-colors hover:text-zinc-200"
                >
                  Clear
                </button>
              </div>
              {visible.length === 0 && (
                <p className="px-2 py-3 text-center text-xs text-zinc-600">No matches.</p>
              )}
              {visible.map((option) => (
                <label
                  key={option}
                  className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] text-zinc-300 transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(option)}
                    onChange={() => toggle(option)}
                    className="h-4 w-4 shrink-0 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-itiAccent checked:bg-itiAccent"
                  />
                  <span className="truncate" title={option}>{option}</span>
                </label>
              ))}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="mt-1 w-full rounded-lg bg-white/[0.05] py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.09]"
              >
                Done
              </button>
            </div>
        )}
      </div>
    </div>
  );
}

const PAGE_SIZE_OPTIONS = [25, 50, 100, 250, 500] as const;

/**
 * Restore a persisted multi-select: JSON arrays first, legacy single
 * strings ("All" included) as one-element-or-empty selections.
 *//** Stable empty scope: avoids fresh [] literals that would retrigger memos. */
const EMPTY_SCOPE: string[] = [];

function restoreMultiFilter(raw: string | null): string[] {  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    // Not JSON — fall through to legacy handling.
  }
  return raw === "All" || raw === "" ? [] : [raw];
}

export function RoundAllocator({ data, headers, interviewStatusColIndex, roundColIndex, role, lockedAssignments, rowProfileTokens, autoAcceptCourses }: {
  data: string[][],
  headers: string[],
  interviewStatusColIndex: number,
  roundColIndex: number,
  role: string,
  lockedAssignments: InterviewAssignment[],
  rowProfileTokens?: Record<number, string>,
  autoAcceptCourses?: string[],
}) {
  const isLocked = role === "instructor" || lockedAssignments.length > 0;
  const isSystemAdmin = role === "system_admin";
  // Contact columns are hidden from instructors & coordinators in the table.
  const canViewContact = role === "admin" || role === "system_admin";

  const autoAcceptKeys = useMemo(
    () => new Set((autoAcceptCourses ?? []).map((c) => courseConfigKey(c))),
    [autoAcceptCourses],
  );
  const isAutoAccept = (s: InterviewStudent) =>
    String(s.interviewStatus ?? "").trim() === "" && autoAcceptKeys.has(courseConfigKey(s.course));

  const columns = useMemo<ColumnDef[]>(() => {
    const cols: ColumnDef[] = [{ key: "name", defaultWidth: 200, minWidth: 110 }];
    if (canViewContact) {
      cols.push({ key: "phone", defaultWidth: 135, minWidth: 95 });
    }
    cols.push(
      { key: "course", defaultWidth: 220, minWidth: 110 },
      { key: "university", defaultWidth: 185, minWidth: 100 },
      { key: "faculty", defaultWidth: 185, minWidth: 100 },
      { key: "action", defaultWidth: 235, minWidth: 180 },
    );
    return cols;
  }, [canViewContact]);

  const {
    widths,
    totalWidth,
    hasCustomWidths,
    activeKey,
    startResize,
    stepResize,
    resetColumn,
    resetAll,
    tableResizeProps,
  } = useResizableColumns("interviews-live-preview", columns);

  const [courseFilter, setCourseFilter] = useState<string[]>([]);
  const [universityFilter, setUniversityFilter] = useState<string[]>([]);
  const [facultyFilter, setFacultyFilter] = useState<string[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [prevScopeKey, setPrevScopeKey] = useState<string>("");
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const [roundName, setRoundName] = useState("");
  const [isAllocating, setIsAllocating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isBulking, setIsBulking] = useState(false);
  const [quizUrl, setQuizUrl] = useState("");
  const [isQuizModalOpen, setIsQuizModalOpen] = useState(false);
  const [isQuizSyncing, setIsQuizSyncing] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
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
  // When the current poll started — a job that vanishes within seconds of
  // being enqueued almost always means the dev server restarted (wiping the
  // in-memory ledger), not a real write failure.
  const pollStartRef = useRef<number>(0);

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
    pollStartRef.current = Date.now();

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
        const raw = e instanceof Error ? e.message : "Progress check failed";
        // Fresh job, unknown to the server: the process restarted and lost
        // the ledger (already-flushed chunks stay written). Say so plainly
        // instead of surfacing the raw lookup error.
        const lost =
          /unknown or expired job/i.test(raw) && Date.now() - pollStartRef.current < 60_000;
        onDone({
          status: "failed",
          done: 0,
          total: 0,
          failed: 0,
          error: lost
            ? "Lost track of the write (server restarted?). Refreshed to current sheet state — re-run to finish the remainder."
            : raw,
        });
      }
    };

    void tick();
    pollRef.current = setInterval(() => void tick(), 1500);
  };

  const activeAssignment = lockedAssignments.find((a) => a.id === activeAssignmentId)
    ?? lockedAssignments[0]
    ?? null;

  // Effective filters: locked assignments override the editable filter state.
  // Locked scope uses the assignment's own sets (still disabled inputs).
  const effCourse: string | string[] = isLocked ? (activeAssignment?.course ?? "All") : courseFilter;
  const effUniversity: string | string[] = isLocked
    ? (activeAssignment?.universities ?? EMPTY_SCOPE)
    : universityFilter;
  const effFaculty: string | string[] = isLocked
    ? (activeAssignment?.faculties ?? EMPTY_SCOPE)
    : facultyFilter;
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
  
  const [isMounted, setIsMounted] = useState(false);

  const allStudents = useMemo(() => {
    return data.flatMap((row, index) => {
      if (!row || row.length === 0) return [];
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
        profileToken: rowProfileTokens?.[index + 2],
        university: (row[6] || "Unknown").trim(),
        faculty: (row[7] || "Unknown").trim(),
        course: c,
        interviewStatus: fetchedStatus,
      }];
    });
  }, [data, interviewStatusColIndex, roundColIndex, emailIdx, nationalIdIdx, rowProfileTokens]);

  // Rows hidden by the allocation filter (skip blank out-of-scope placeholders).
  const presentRowCount = useMemo(
    () => data.filter((row) => row && row.length > 0 && (row[3] || row[2])).length,
    [data],
  );
  const hiddenAllocatedCount = Math.max(0, presentRowCount - allStudents.length);

  // Unified Load Effect (skipped in locked mode: filters come from the assignment)
  // Multi-selects persist as JSON arrays; legacy single-string values
  // (including "All") restore as one-element-or-empty selections.
  useEffect(() => {
    if (isLocked) {
      setIsMounted(true);
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        setCourseFilter(restoreMultiFilter(sessionStorage.getItem("allocator_course")));
        setUniversityFilter(restoreMultiFilter(sessionStorage.getItem("allocator_university")));
        setFacultyFilter(restoreMultiFilter(sessionStorage.getItem("allocator_faculty")));
        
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
      sessionStorage.setItem("allocator_course", JSON.stringify(courseFilter));
      sessionStorage.setItem("allocator_university", JSON.stringify(universityFilter));
      sessionStorage.setItem("allocator_faculty", JSON.stringify(facultyFilter));
      sessionStorage.setItem("allocator_start", startDate);
      sessionStorage.setItem("allocator_end", endDate);
      sessionStorage.setItem("allocator_roundName", roundName);
    }
  }, [isMounted, isLocked, courseFilter, universityFilter, facultyFilter, startDate, endDate, roundName]);

  // Click-to-apply: an assignment card dispatches its dimensions, load them
  // into the editable filters (skipped in locked mode — filters come from the
  // assignment there and AssignmentManager isn't rendered anyway). The save
  // effect above persists them, so they survive refreshes.
  useEffect(() => {
    if (isLocked) return;
    const onApply = (e: Event) => {
      const detail = (e as CustomEvent<AssignmentFilterPayload>).detail;
      if (!detail) return;
      setCourseFilter(detail.course ? [detail.course] : []);
      setUniversityFilter([...detail.universities]);
      setFacultyFilter([...detail.faculties]);
      setStartDate(detail.startDate);
      setEndDate(detail.endDate);
      setMessage({ text: `Filters applied from assignment "${detail.label}".`, type: "success" });
      document
        .getElementById("rule-builder-panel")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener(APPLY_ASSIGNMENT_FILTERS_EVENT, onApply);
    return () => window.removeEventListener(APPLY_ASSIGNMENT_FILTERS_EVENT, onApply);
  }, [isLocked]);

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

  // Retriggers the row-stagger entrance when the Rule Builder filters change
  // (search typing excluded — replaying on every keystroke would flicker).
  const filterKey = [
    effCourse,
    effUniversity,
    effFaculty,
    effStartDate,
    effEndDate,
  ]
    .map((v) => (Array.isArray(v) ? [...v].sort().join(",") : v))
    .join("|");

  const scopeKey = `${filterKey}|${searchQuery}|${pageSize}`;
  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey);
    if (currentPage !== 1) setCurrentPage(1);
  }
  const totalMatches = filteredStudents.length;
  const totalPages = Math.max(1, Math.ceil(totalMatches / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalMatches);
  const visibleStudents = filteredStudents.slice(startIdx, endIdx);

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    tableScrollRef.current?.scrollTo({ top: 0 });
  };


  const handleAllocate = async () => {
    if (!roundName.trim()) {
      setMessage({ text: "Please provide a Target Round Name.", type: "error" });
      return;
    }
    const passedStudents = filteredStudents.filter(s => s.interviewStatus === "Pass" || isAutoAccept(s));
    if (passedStudents.length === 0) {
      setMessage({ text: "No students are currently marked as 'Pass' or in an auto-accept course.", type: "error" });
      return;
    }

    setIsAllocating(true);
    setMessage(null);

    try {
      const payload = passedStudents.map(s => ({
        originalRow: s.originalRow,
        rowNumber: s.index + 2,
        phone: s.phone || "",
        name: s.name || ""
      }));

      const result = await allocateToRoundAction(roundName, payload);

      if (result.success) {
        setMessage({ text: `Successfully allocated ${payload.length} passed students to round '${roundName}'!`, type: "success" });
        setRoundName("");
        sessionStorage.removeItem("allocator_roundName");
        // Allocated rows are now marked in Form_Responses_1 — refresh so they
        // disappear from the workspace immediately.
        router.refresh();
      } else {
        setMessage({ text: result.error || "Failed to allocate.", type: "error" });
      }
    } catch {
      setMessage({ text: "Network error while allocating students. Please retry.", type: "error" });
    } finally {
      setIsAllocating(false);
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    setMessage(null);

    try {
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
    } catch {
      setMessage({ text: "Network error while syncing statuses. Please retry.", type: "error" });
      setIsSyncing(false);
    }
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

    try {
      const result = await bulkUpdateInterviewStatusAction(
        status,
        filteredStudents.map((s) => ({ rowNumber: s.rowNumber, phone: s.phone || "", name: s.name || "" })),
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
    } catch {
      setMessage({ text: "Network error during bulk update. Please retry.", type: "error" });
      setIsBulking(false);
    }
  };

  const handleQuizSync = async () => {
    if (!quizUrl.trim() || isQuizSyncing) return;
    setIsQuizSyncing(true);
    setQuizError(null);
    setMessage(null);

    try {
      const result = (await syncQuizGradesAction(quizUrl.trim())) as
        | { success: true; jobId: string; total: number; passed?: number; rejected?: number; notFound?: string[]; skipped?: number; outOfScope?: number }
        | { success: false; error?: string };

      if (!result.success) {
        setQuizError(result.error || "Failed to sync quiz grades.");
        setIsQuizSyncing(false);
        return;
      }
      if (!result.jobId) {
        setQuizError("Failed to sync quiz grades.");
        setIsQuizSyncing(false);
        return;
      }

      const summary = result;
      setIsQuizModalOpen(false);
      pollJob(result.jobId, "Evaluating quiz scores", (final) => {
        setIsQuizSyncing(false);
        if (final.status === "done") {
          const parts = [
            `Evaluation complete: ${summary.passed ?? 0} Passed, ${summary.rejected ?? 0} Rejected.`,
          ];
          if ((summary.notFound?.length || 0) > 0) {
            parts.push(
              `${summary.notFound!.length} phone number(s) not found: ${summary.notFound!.join(", ")}.`,
            );
          }
          if ((summary.outOfScope || 0) > 0) {
            parts.push(`${summary.outOfScope} matched outside your assignment scope.`);
          }
          setMessage({ text: parts.join(" "), type: "success" });
          router.refresh();
        } else {
          setMessage({ text: final.error || "Quiz sync failed.", type: "error" });
          router.refresh();
        }
      });
    } catch {
      setQuizError("Network error while syncing quiz grades. Please retry.");
      setIsQuizSyncing(false);
    }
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
                {activeAssignment.universities.length > 0 ? ` · ${activeAssignment.universities.join(", ")}` : ""}
                {activeAssignment.faculties.length > 0 ? ` · ${activeAssignment.faculties.join(", ")}` : ""}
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
      <div id="rule-builder-panel" className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise scroll-mt-4 space-y-4 p-4 md:p-6">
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
              <div className="flex items-center divide-x divide-white/10 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
                <button
                  onClick={() => handleBulk("Pass")}
                  disabled={isBulking || isSyncing || isAllocating || filteredStudents.length === 0}
                  title="Set all filtered students to Pass"
                  className="px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/10 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
                >
                  {isBulking ? "..." : "Pass all"}
                </button>
                <button
                  onClick={() => handleBulk("Waitlist")}
                  disabled={isBulking || isSyncing || isAllocating || filteredStudents.length === 0}
                  title="Set all filtered students to Waitlist"
                  className="px-3 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/10 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
                >
                  {isBulking ? "..." : "Waitlist all"}
                </button>
                <button
                  onClick={() => handleBulk("Reject")}
                  disabled={isBulking || isSyncing || isAllocating || filteredStudents.length === 0}
                  title="Set all filtered students to Reject"
                  className="px-3 py-2 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/10 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
                >
                  {isBulking ? "..." : "Reject all"}
                </button>
              </div>
            )}
            {!isLocked && (
              <button
                onClick={handleSync}
                disabled={isSyncing || isAllocating || isBulking}
                title="Auto-fill blank Interview cells: Pass for Python Level 1, Waitlist otherwise"
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition-all duration-150 hover:bg-white/[0.06] hover:text-white active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
              >
                {isSyncing ? "Syncing..." : "Sync Empty Statuses"}
              </button>
            )}
            {!(isLocked && lockedAssignments.length === 0) && (
              <button
                onClick={() => {
                  setQuizUrl("");
                  setQuizError(null);
                  setMessage(null);
                  setIsQuizModalOpen(true);
                }}
                disabled={isSyncing || isAllocating || isBulking || isQuizSyncing}
                title="Pull quiz scores from an external Google Form sheet and auto-evaluate Pass / Reject"
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition-all duration-150 hover:bg-white/[0.06] hover:text-white active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
              >
                Sync Quiz Grades
              </button>
            )}
          </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <MultiFilterDropdown
            label="Course"
            allLabel="All Courses"
            options={courses}
            selected={isLocked ? (Array.isArray(effCourse) ? effCourse : [effCourse]) : courseFilter}
            onChange={setCourseFilter}
            disabled={isLocked}
          />

          <MultiFilterDropdown
            label="University"
            allLabel="All Universities"
            options={universities}
            selected={isLocked ? (Array.isArray(effUniversity) ? effUniversity : [effUniversity]) : universityFilter}
            onChange={setUniversityFilter}
            disabled={isLocked}
          />

          <MultiFilterDropdown
            label="Faculty"
            allLabel="All Faculties"
            options={faculties}
            selected={isLocked ? (Array.isArray(effFaculty) ? effFaculty : [effFaculty]) : facultyFilter}
            onChange={setFacultyFilter}
            disabled={isLocked}
          />
          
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

      {/* Round Creation (system_admin only) */}
      {isSystemAdmin && !isLocked && (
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
          disabled={isAllocating || isBulking || isSyncing || isQuizSyncing || filteredStudents.length === 0}
          className="btn-blood h-11 w-full whitespace-nowrap px-6 md:w-auto"
        >
          {isAllocating ? "Allocating..." : `Allocate ${filteredStudents.filter(s => s.interviewStatus === "Pass").length} Passed Students to Round`}
        </button>
      </div>
      )}

      {/* Quiz Sync Modal */}
      {isQuizModalOpen && (
        <Dialog
          open={isQuizModalOpen}
          busy={isQuizSyncing}
          onClose={() => {
            if (!isQuizSyncing) setIsQuizModalOpen(false);
          }}
          title="Sync Quiz Grades"
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsQuizModalOpen(false)}
                disabled={isQuizSyncing}
                className="btn-ghost-dark h-10 px-4 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleQuizSync}
                disabled={isQuizSyncing || !quizUrl.trim()}
                className="btn-blood h-10 px-5 disabled:opacity-50"
              >
                {isQuizSyncing ? "Evaluating…" : "Sync & Evaluate"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-[13px] leading-relaxed text-zinc-400">
              Pulls quiz scores from an external Google Form sheet and evaluates each
              matched applicant: <span className="font-semibold text-emerald-300">≥ 50% → Pass</span>,
              below → <span className="font-semibold text-rose-300">Reject</span>. Matched
              Interview statuses are overwritten.
              {isLocked && (
                <> Only applicants within your assignment scope will be evaluated.</>
              )}
            </p>
            <div>
              <label
                htmlFor="quiz-sheet-url"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500"
              >
                External Quiz Google Sheet URL
              </label>
              <input
                id="quiz-sheet-url"
                type="text"
                placeholder="https://docs.google.com/spreadsheets/d/…"
                value={quizUrl}
                onChange={(e) => {
                  setQuizUrl(e.target.value);
                  if (quizError) setQuizError(null);
                }}
                disabled={isQuizSyncing}
                className="field-dark focus:field-dark-focus py-2 placeholder:text-zinc-600 disabled:opacity-50"
              />
              <p className="mt-1.5 text-xs text-zinc-600">
                Reads the <span className="font-mono text-zinc-400">Form Responses 1</span> tab
                (phone in column D, score like <span className="font-mono text-zinc-400">15 / 20</span> in column B).
              </p>
            </div>
            {quizError && (
              <p role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-300 animate-pop">
                {quizError}
              </p>
            )}
          </div>
        </Dialog>
      )}

      {/* Live Preview Table */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise overflow-hidden" style={{ animationDelay: "120ms" }}>
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-3">
          <h4 className="text-sm font-semibold text-zinc-200">Live Preview ({filteredStudents.length} matches)</h4>
          <div className="flex items-center gap-3">
            <ResetColumnWidthsButton show={hasCustomWidths} onReset={resetAll} />
            <span className="mr-2 hidden items-center gap-1.5 text-xs text-zinc-500 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Auto-saving to Sheet
            </span>
          </div>
        </div>
        <div className="border-b border-[var(--border-subtle)] bg-[var(--panel-solid)] px-4 py-2.5">
          <input
            type="text"
            placeholder="Search name, phone, email, or ID…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="field-dark focus:field-dark-focus py-1.5 placeholder:text-zinc-600"
            aria-label="Search applicants"
          />
        </div>
        <div
          ref={tableScrollRef}
          className="relative max-h-[60vh] w-full overflow-x-auto overflow-y-auto bg-[var(--panel-solid)]"
        >
          <table
            {...tableResizeProps}
            data-resizable-managed="true"
            className="table-shell table-fixed text-left"
            style={{ width: totalWidth, minWidth: "100%" }}
          >
            <colgroup>
              {columns.map((col) => (
                <col key={col.key} style={{ width: widths[col.key] }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--panel-2)] text-xs uppercase text-zinc-500 shadow-sm">
              <tr>
                <th className="sticky left-0 z-20 whitespace-nowrap border-r border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">Name</span>
                  <ColumnResizeHandle colKey="name" label="Name" active={activeKey === "name"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                {canViewContact && (
                  <th
                    style={{ left: widths.name }}
                    className="sticky z-20 whitespace-nowrap border-r border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-3 font-semibold"
                  >
                    <span className="block truncate">Phone</span>
                    <ColumnResizeHandle colKey="phone" label="Phone" active={activeKey === "phone"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                  </th>
                )}
                <th className="relative whitespace-nowrap bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">Course</span>
                  <ColumnResizeHandle colKey="course" label="Course" active={activeKey === "course"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">University</span>
                  <ColumnResizeHandle colKey="university" label="University" active={activeKey === "university"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative whitespace-nowrap bg-[var(--panel-2)] px-4 py-3 font-semibold">
                  <span className="block truncate">Faculty</span>
                  <ColumnResizeHandle colKey="faculty" label="Faculty" active={activeKey === "faculty"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative bg-[var(--panel-2)] px-4 py-3 text-right font-semibold">
                  <span className="block truncate">Interview Action</span>
                  <ColumnResizeHandle colKey="action" label="Interview Action" active={activeKey === "action"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
              </tr>
            </thead>
            <tbody key={filterKey}>
              {visibleStudents.map((student, index) => (
                <InterviewTableRow
                  key={`${student.id}-${startIdx + index}`}
                  student={student}
                  isParentPending={isBulking}
                  canViewContact={canViewContact}
                  rowIndex={index}
                  nameWidth={widths.name}
                  autoAccept={isAutoAccept(student)}
                />
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={canViewContact ? 6 : 5}>
                    <EmptyState icon={SearchX} title="No students match the current filters." hint="Adjust the Rule Builder above — allocation always applies to the full filtered set." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--panel-2)] px-4 py-2.5 text-xs text-[var(--muted)]">
          <span>
            {totalMatches > 0
              ? `Showing ${startIdx + 1}–${endIdx} of ${totalMatches.toLocaleString()} matches (bulk & allocation apply to all matches)`
              : "0 matches"}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Rows per page
              </span>
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="field-dark w-auto py-1 text-xs"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToPage(1)}
                disabled={safePage <= 1}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--panel)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:bg-white/[0.06] disabled:pointer-events-none disabled:opacity-40"
              >
                First
              </button>
              <button
                type="button"
                onClick={() => goToPage(safePage - 1)}
                disabled={safePage <= 1}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--panel)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:bg-white/[0.06] disabled:pointer-events-none disabled:opacity-40"
              >
                Prev
              </button>
              <span className="px-2 font-mono text-[11px] text-[var(--text)]">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => goToPage(safePage + 1)}
                disabled={safePage >= totalPages}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--panel)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:bg-white/[0.06] disabled:pointer-events-none disabled:opacity-40"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => goToPage(totalPages)}
                disabled={safePage >= totalPages}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--panel)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:bg-white/[0.06] disabled:pointer-events-none disabled:opacity-40"
              >
                Last
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
