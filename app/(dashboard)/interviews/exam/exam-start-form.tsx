"use client";

import { useState, useTransition } from "react";
import { startExamForApplicantAction } from "./actions";
import { ExamKiosk } from "./exam-kiosk";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

export function ExamStartForm({
  quizzes,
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
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [exam, setExam] = useState<{
    attemptId: string;
    token: string;
    questions: Array<{ questionId: string; text: string; type: string; options: string[]; points: number }>;
    deadlineAt: string;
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
      setExam({
        attemptId: result.attemptId,
        token: result.token,
        questions: result.questions,
        deadlineAt: result.deadlineAt,
      });
      setStarted(true);
    });
  };

  if (started && exam) {
    return (
      <ExamKiosk
        attemptId={exam.attemptId}
        token={exam.token}
        questions={exam.questions}
        deadlineAt={exam.deadlineAt}
      />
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
              className={inputClass}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g. Python Level 1"
            />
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
