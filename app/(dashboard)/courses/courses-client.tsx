"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BookMarked,
  Clock,
  FileCheck2,
  FileText,
  Layers,
  Mic,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { saveCourseProfileAction, setCourseInterviewRequiredAction } from "./actions";

export type CourseDirectoryCard = {
  course: string;
  displayName: string;
  category: string;
  durationHours: string;
  description: string;
  resourceCount: number;
  applicantCount: number;
  totalRounds: number;
  activeRounds: number;
  finalizedRounds: number;
  /** null = unconfigured (interview gate applies). */
  interviewRequired: boolean | null;
};

export function CoursesClient({
  courses,
  canEdit,
  showApplicantCounts = true,
}: {
  courses: CourseDirectoryCard[];
  canEdit: boolean;
  showApplicantCounts?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newCourse, setNewCourse] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newDuration, setNewDuration] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cardMsg, setCardMsg] = useState<{ course: string; text: string; ok: boolean } | null>(null);
  const [togglingCourse, setTogglingCourse] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleToggleInterview = (
    event: React.MouseEvent<HTMLButtonElement>,
    card: CourseDirectoryCard,
  ) => {
    // Cards are links: never navigate when flipping the interview gate.
    event.preventDefault();
    event.stopPropagation();
    if (!canEdit || togglingCourse) return;
    const next = card.interviewRequired !== false ? false : true;
    setTogglingCourse(card.course);
    setCardMsg(null);
    startTransition(async () => {
      try {
        const res = await setCourseInterviewRequiredAction({
          course: card.course,
          interviewRequired: next,
        });
        if (!res.success) {
          setCardMsg({ course: card.course, text: res.error, ok: false });
        } else {
          setCardMsg({
            course: card.course,
            text: next ? "Interview required" : "Auto-accept enabled",
            ok: true,
          });
          router.refresh();
        }
      } catch {
        setCardMsg({ course: card.course, text: "Failed to update interview requirement.", ok: false });
      } finally {
        setTogglingCourse(null);
      }
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        c.course.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q),
    );
  }, [courses, query]);

  const resetCreateForm = () => {
    setNewCourse("");
    setNewCategory("");
    setNewDuration("");
    setNewDescription("");
    setError(null);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending) return;
    setError(null);
    const trimmed = newCourse.trim();
    if (!trimmed) {
      setError("Course name is required.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await saveCourseProfileAction({
          course: trimmed,
          displayName: trimmed,
          category: newCategory,
          durationHours: newDuration,
          description: newDescription,
        });
        if (!res.success) {
          setError(res.error);
          return;
        }
        setCreateOpen(false);
        resetCreateForm();
        router.push(`/courses/${encodeURIComponent(trimmed)}`);
      } catch {
        setError("Failed to create course profile.");
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="glass-panel hud-brackets mesh-crimson p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              TRAINING CATALOG // {courses.length} COURSES
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
              Courses &amp; Curriculum Profiles
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-[var(--muted)] sm:text-sm">
              Explore every ITI course profile, manage editable syllabus notes and files, track all
              rounds ever run, and generate full Course or Round reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                aria-label="Search courses"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search courses…"
                className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 pl-9 pr-3 text-xs text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-itiAccent"
              />
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  resetCreateForm();
                  setCreateOpen(true);
                }}
                className="btn-blood h-10 px-4 text-xs"
              >
                <Plus className="h-4 w-4" /> New Course Profile
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Course Cards Grid */}
      {filtered.length === 0 ? (
        <div className="glass-panel p-10 text-center">
          <BookMarked className="mx-auto h-10 w-10 text-[var(--muted)]" />
          <p className="mt-3 text-sm font-semibold text-[var(--text)]">No matching courses found</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Try clearing your search or create a new course profile.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => {
            const autoAccept = c.interviewRequired === false;
            const msg = cardMsg && cardMsg.course === c.course ? cardMsg : null;
            return (
            <div
              key={c.course}
              className="glass-panel hud-ring hud-brackets group relative flex flex-col justify-between p-5 transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {c.category && (
                        <span className="inline-block rounded-md border border-[var(--telemetry)]/30 bg-[var(--telemetry)]/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--telemetry)]">
                          {c.category}
                        </span>
                      )}
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={(e) => handleToggleInterview(e, c)}
                          disabled={togglingCourse === c.course}
                          title={
                            autoAccept
                              ? "Auto-accept enabled: applicants are approved on allocation. Click to require an interview."
                              : "Applicants need an interview verdict before allocation. Click to auto-accept."
                          }
                          className={`relative z-10 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors disabled:opacity-50 ${
                            autoAccept
                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                              : "border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                          }`}
                        >
                          {autoAccept ? <FileCheck2 className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                          {togglingCourse === c.course
                            ? "Saving…"
                            : autoAccept
                              ? "Auto-accept"
                              : "Interview required"}
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                            autoAccept
                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                              : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                          }`}
                        >
                          {autoAccept ? <FileCheck2 className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                          {autoAccept ? "Auto-accept" : "Interview required"}
                        </span>
                      )}
                    </div>
                    {msg && (
                      <p
                        role={msg.ok ? "status" : "alert"}
                        className={`mt-1 text-[10px] ${msg.ok ? "text-emerald-400" : "text-rose-400"}`}
                      >
                        {msg.text}
                      </p>
                    )}
                    <h2 className="mt-1.5 truncate text-base font-bold text-[var(--text)] group-hover:text-[var(--theme-accent)]">
                      <Link
                        href={`/courses/${encodeURIComponent(c.course)}`}
                        className="after:absolute after:inset-0 focus:outline-none"
                      >
                        {c.displayName}
                      </Link>
                    </h2>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--theme-accent)]" />
                </div>

                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
                  {c.description || "Open course profile to view rounds, materials, and generate reports."}
                </p>
              </div>

              <div className={`mt-4 grid gap-2 border-t border-[var(--border-subtle)] pt-3 text-center ${showApplicantCounts ? "grid-cols-3" : "grid-cols-2"}`}>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                  <p className="flex items-center justify-center gap-1 font-mono text-sm font-bold text-[var(--text)]">
                    <Layers className="h-3 w-3 text-[var(--theme-accent)]" />
                    {c.totalRounds}
                  </p>
                  <p className="text-[10px] text-[var(--muted)]">
                    {c.activeRounds} active
                  </p>
                </div>
                {showApplicantCounts && (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                    <p className="flex items-center justify-center gap-1 font-mono text-sm font-bold text-[var(--text)]">
                      <Users className="h-3 w-3 text-sky-400" />
                      {c.applicantCount}
                    </p>
                    <p className="text-[10px] text-[var(--muted)]">Applicants</p>
                  </div>
                )}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                  <p className="flex items-center justify-center gap-1 font-mono text-sm font-bold text-[var(--text)]">
                    {c.durationHours ? (
                      <>
                        <Clock className="h-3 w-3 text-emerald-400" />
                        {c.durationHours}
                      </>
                    ) : (
                      <>
                        <FileText className="h-3 w-3 text-amber-400" />
                        {c.resourceCount}
                      </>
                    )}
                  </p>
                  <p className="text-[10px] text-[var(--muted)]">
                    {c.durationHours ? "Duration" : "Files/Links"}
                  </p>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* New Course Profile Modal */}
      <Dialog
        open={createOpen}
        busy={isPending}
        onClose={() => {
          if (isPending) return;
          setCreateOpen(false);
          resetCreateForm();
        }}
        title="Create Course Profile"
        className="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="new-course-name" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Course Name *
            </label>
            <input
              id="new-course-name"
              type="text"
              required
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
              placeholder="e.g. Python, Front-End, Cyber Security"
              className="field-dark"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-course-category" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Category / Track
              </label>
              <input
                id="new-course-category"
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="e.g. Web Development"
                className="field-dark"
              />
            </div>
            <div>
              <label htmlFor="new-course-duration" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Duration
              </label>
              <input
                id="new-course-duration"
                type="text"
                value={newDuration}
                onChange={(e) => setNewDuration(e.target.value)}
                placeholder="e.g. 60 hrs"
                className="field-dark"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-course-description" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Overview / Description
            </label>
            <textarea
              id="new-course-description"
              rows={3}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Brief overview of what students learn in this course…"
              className="field-dark"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setCreateOpen(false);
                resetCreateForm();
              }}
              className="btn-ghost h-10 px-4 text-xs disabled:opacity-50"
            >
              Cancel
            </button>
            <button type="submit" disabled={isPending} className="btn-blood h-10 px-5 text-xs">
              {isPending ? "Creating…" : "Create Profile"}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
