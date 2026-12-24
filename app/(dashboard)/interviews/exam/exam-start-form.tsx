"use client";

import { useState, useTransition } from "react";
import { Copy, Check, ExternalLink, AlertTriangle } from "lucide-react";
import { startExamForApplicantAction } from "./actions";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

export function ExamStartForm({
  quizzes,
  courses = [],
}: {
  quizzes: Array<{
    quizId: string;
    title: string;
    description: string;
    durationMinutes: number;
    totalMarks: number;
    passMark: number;
    status: string;
  }>;
  courses?: string[];
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [launched, setLaunched] = useState<{
    attemptId: string;
    kioskUrl: string;
    deadlineAt: string;
    applicantName: string;
    course: string;
  } | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [phone, setPhone] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [course, setCourse] = useState("");
  const [quizId, setQuizId] = useState("");
  const [durationMinutes] = useState("60");

  const quizOptions = quizzes.filter((q) => q.status === "active");

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!applicantName || !phone || !nationalId || !course || !quizId) {
      setError("Please fill in all fields.");
      return;
    }
    const duration = Number(durationMinutes);
    if (!Number.isFinite(duration) || duration < 1 || duration > 240) {
      setError("Duration must be between 1 and 240 minutes.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await startExamForApplicantAction({
          applicantName,
          phone,
          nationalId,
          course,
          quizId,
          durationMinutes: duration,
        });
        if (!result.success) {
          setError(result.error || "Failed to start exam.");
          return;
        }
        setLaunched({
          attemptId: result.attemptId,
          kioskUrl: result.kioskUrl,
          deadlineAt: result.deadlineAt,
          applicantName,
          course,
        });
      } catch {
        setError("Failed to start exam. Please try again.");
      }
    });
  };

  const handleCopyLink = async () => {
    if (!launched) return;
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${launched.kioskUrl}`
        : launched.kioskUrl;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy link automatically. Please copy it from the Open Isolated Kiosk link.");
    }
  };

  if (launched) {
    return (
      <div className="space-y-4 p-4 sm:p-6 max-w-2xl mx-auto">
        <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-4 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-emerald-400">
                ATTEMPT READY // {launched.attemptId}
              </p>
              <h2 className="mt-1 text-base font-semibold text-zinc-100">
                Isolated Exam Kiosk Link Ready
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                {launched.applicantName} · {launched.course}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Open this link on an applicant kiosk device or an incognito/private browser window so the applicant never shares your staff session.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="btn-ghost-dark h-10 px-4 text-xs"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied Kiosk Link" : "Copy Kiosk Link"}
            </button>
            <a
              href={launched.kioskUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-blood h-10 px-4 text-xs inline-flex items-center gap-1.5"
            >
              <ExternalLink className="h-4 w-4" /> Open Isolated Kiosk
            </a>
            <button
              type="button"
              onClick={() => {
                setLaunched(null);
                setApplicantName("");
                setPhone("");
                setNationalId("");
                setCopied(false);
              }}
              className="btn-ghost-dark h-10 px-4 text-xs ml-auto"
            >
              Launch Another
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 sm:p-6 max-w-2xl mx-auto">
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise space-y-4 p-5">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl border border-itiAccent/30 bg-itiAccent/10 flex items-center justify-center">
            <svg className="h-5 w-5 text-itiAccent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 className="text-sm font-semibold text-zinc-100">Start a supervised exam</h2>
        </div>
        {error && (
          <div className="rounded-md border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-300" role="alert">
            {error}
          </div>
        )}
        <form onSubmit={handleStart} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 items-end">
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Applicant name</label>
            <input
              className={inputClass}
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              placeholder="e.g. Ahmed Mohamed"
            />
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Phone</label>
            <input
              className={inputClass}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01012345678"
            />
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">National ID</label>
            <input
              className={inputClass}
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              placeholder="14-digit Egyptian ID"
              maxLength={14}
            />
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Course</label>
            <input
              list="exam-courses-list"
              className={inputClass}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g. Python Level 1"
            />
            {courses.length > 0 && (
              <datalist id="exam-courses-list">
                {courses.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            )}
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Quiz</label>
            <select
              className={inputClass}
              value={quizId}
              onChange={(e) => setQuizId(e.target.value)}
            >
              <option value="">Select an active quiz…</option>
              {quizOptions.map((q) => (
                <option key={q.quizId} value={q.quizId}>
                  {q.title} ({q.totalMarks} pts)
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Duration (from quiz)</label>
            <input
              type="text"
              readOnly
              disabled
              className={`${inputClass} opacity-60 cursor-not-allowed`}
              value={
                quizOptions.find((q) => q.quizId === quizId)
                  ? `${quizOptions.find((q) => q.quizId === quizId)?.durationMinutes ?? durationMinutes} min`
                  : "Uses quiz / binding duration"
              }
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="btn-blood h-10 px-5 whitespace-nowrap"
          >
            {isPending ? "Starting…" : "Start Exam"}
          </button>
        </form>
        <p className="text-[11px] text-zinc-600">
          Only active quizzes can be launched. Correct answers never leave the server.
        </p>
      </div>
    </div>
  );
}
