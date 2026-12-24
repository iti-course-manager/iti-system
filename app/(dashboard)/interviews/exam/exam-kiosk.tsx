"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ShieldAlert, Clock, CheckCircle, Loader2 } from "lucide-react";
import { submitExamAttemptAction } from "./actions";
import { createScreenChangeTracker } from "@/lib/screenChange";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

type Question = {
  questionId: string;
  text: string;
  type: string;
  options: string[];
  blanksCount?: number;
  points: number;
};

type Answer = {
  questionId: string;
  chosenIndex: number | null;
  values: (string | null)[] | null;
  text: string | null;
};

export function ExamKiosk({
  attemptId,
  token,
  questions,
  deadlineAt,
  standalone = false,
}: {
  attemptId: string;
  token: string;
  questions: Question[];
  deadlineAt: string;
  standalone?: boolean;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<{
    passed: boolean;
    score: number;
    maxScore: number;
    passMark: number;
    verdict: string;
    needsReview: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [answers, setAnswers] = useState<Record<string, Answer>>(
    Object.fromEntries(
      questions.map((q) => [q.questionId, { questionId: q.questionId, chosenIndex: null, values: null, text: null }]),
    ),
  );

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const trackerRef = useRef<ReturnType<typeof createScreenChangeTracker> | null>(null);
  const deadlineMs = new Date(deadlineAt).getTime();

  // Initialize the screen-change tracker once and listen to leave transitions only (500ms debounce).
  useEffect(() => {
    trackerRef.current = createScreenChangeTracker();
    let lastRecordedAt = 0;
    const recordLeave = (eventName: string) => {
      const now = Date.now();
      if (now - lastRecordedAt < 500) return;
      lastRecordedAt = now;
      trackerRef.current?.record(eventName, typeof location !== "undefined" ? location.href : undefined);
    };
    const onVisibility = () => {
      if (document.hidden) recordLeave("visibilitychange");
    };
    const onBlur = () => {
      if (!document.hidden) recordLeave("blur");
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const [timeLeftMs, setTimeLeftMs] = useState<number>(() => deadlineMs - Date.now());
  const autoSubmittedRef = useRef(false);
  const submittingRef = useRef(false);

  const setAnswer = useCallback((questionId: string, patch: Partial<Answer>) => {
    setAnswers((prev) => ({ ...prev, [questionId]: { ...prev[questionId], ...patch } }));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const payload = trackerRef.current ? trackerRef.current.snapshot() : null;
      const serializedScreenChanges = JSON.stringify(payload?.events ?? []);

      const answerList = questions.map((q) => answers[q.questionId]);

      const result = await submitExamAttemptAction({
        attemptId,
        token,
        answers: answerList,
        screenChanges: serializedScreenChanges,
      });

      if (!result.success) {
        setError(result.error || "Failed to submit exam.");
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }
      setSubmitted(true);
      setResult({
        passed: result.passed,
        score: result.score,
        maxScore: result.maxScore,
        passMark: result.passMark,
        verdict: result.verdict,
        needsReview: result.needsReview,
      });
    } catch {
      setError("Network error submitting exam. Please retry.");
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [attemptId, token, questions, answers, submitting]);

  const submitRef = useRef(handleSubmit);
  useEffect(() => {
    submitRef.current = handleSubmit;
  }, [handleSubmit]);

  useEffect(() => {
    if (submitted) return;
    timerRef.current = setInterval(() => {
      const remaining = Math.max(0, deadlineMs - Date.now());
      setTimeLeftMs(remaining);
      if (remaining <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        // Auto-submit once on expiry; server re-verifies token expiry anyway.
        void submitRef.current();
      }
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [submitted, deadlineMs]);

  const timeLeft = Math.max(0, timeLeftMs);
  const minutes = Math.floor(timeLeft / 60000);
  const seconds = Math.floor((timeLeft % 60000) / 1000);

  if (submitted && result) {
    return (
      <div className="glass-panel hud-ring noise-overlay animate-rise p-6 max-w-lg mx-auto">
        <div className="flex flex-col items-center gap-3 text-center">
          <div
            className={`h-16 w-16 rounded-full border flex items-center justify-center mb-2 ${
              result.needsReview
                ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                : result.passed
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-400"
            }`}
          >
            {result.needsReview ? (
              <AlertTriangle className="h-8 w-8" />
            ) : result.passed ? (
              <CheckCircle className="h-8 w-8" />
            ) : (
              <ShieldAlert className="h-8 w-8" />
            )}
          </div>
          <h2 className="text-lg font-semibold text-zinc-100">
            {result.needsReview
              ? "Submitted — Pending Review"
              : result.passed
                ? "Exam Passed"
                : "Exam Failed"}
          </h2>
          <p className="text-sm text-zinc-400">{result.verdict}</p>
          <dl className="grid grid-cols-2 gap-2 text-xs text-zinc-400 w-full">
            <div className="rounded-xl border border-white/[0.06] bg-black/30 p-2">
              <dt className="truncate text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Score</dt>
              <dd className="text-zinc-100">{result.score} / {result.maxScore}</dd>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black/30 p-2">
              <dt className="truncate text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Pass mark</dt>
              <dd className="text-zinc-100">{result.passMark}</dd>
            </div>
          </dl>
          {result.needsReview && (
            <div className="inline-flex items-center rounded-md border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-300" role="status">
              <AlertTriangle className="h-3.5 w-3.5 mr-1.5 shrink-0" /> Some answers need staff review.
            </div>
          )}
          {standalone ? (
            <p className="text-xs text-zinc-400 mt-4">You may now close this window.</p>
          ) : (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-blood h-9 px-4 text-sm mt-4"
            >
              Start another exam
            </button>
          )}
        </div>
      </div>
    );
  }

  const remainingText = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const expired = timeLeft <= 0;

  return (
    <div className="space-y-4 p-4 sm:p-6 max-w-3xl mx-auto">
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
            <Clock className="h-4 w-4 text-itiAccent" /> Exam in progress
          </h2>
          <div className="flex items-center gap-2">
            <span
              suppressHydrationWarning
              className={`px-2.5 py-0.5 rounded border text-[10px] font-mono font-medium ${
                expired
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-400"
                  : timeLeft < 60000
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
              }`}
            >
              {remainingText} left
            </span>
            {expired && <span className="text-xs text-zinc-500">Time expired — auto-submitting</span>}
          </div>
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">
          Tab/window switches are tracked. More than 3 switches flags the attempt.
        </p>

        <form onSubmit={(e) => { e.preventDefault(); }} className="mt-4 space-y-4">
          {questions.map((question) => {
            const answer = answers[question.questionId];
            const isMCQ = question.type === "mcq_single";
            return (
              <div
                key={question.questionId}
                className="rounded-xl border border-white/[0.06] bg-black/30 p-4"
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-zinc-200 leading-relaxed">{question.text}</p>
                    <span className="text-[10px] text-zinc-500 mt-1 block">{question.points} pts</span>
                  </div>
                </div>
                {isMCQ ? (
                  <div className="space-y-2">
                    {question.options.map((option, index) => (
                      <label key={index} className="flex items-start gap-3 cursor-pointer select-none group">
                        <input
                          type="radio"
                          name={question.questionId}
                          checked={answer.chosenIndex === index}
                          onChange={() => setAnswer(question.questionId, { chosenIndex: index })}
                          className="h-4 w-4 shrink-0 accent-itiAccent text-itiAccent bg-black border-white/[0.1] focus:ring-itiAccent"
                        />
                        <span className="text-sm text-zinc-300 group-hover:text-zinc-100">{option}</span>
                      </label>
                    ))}
                  </div>
                ) : question.type === "code_completion" && (question.blanksCount ?? 0) > 0 ? (
                  <div className="space-y-2">
                    {Array.from({ length: question.blanksCount ?? 0 }).map((_, blankIdx) => {
                      const currentValues = answer.values ?? Array.from({ length: question.blanksCount ?? 0 }, () => "");
                      return (
                        <div key={blankIdx} className="flex items-center gap-2">
                          <span className="text-xs font-mono text-zinc-500 w-16 shrink-0">Blank #{blankIdx + 1}</span>
                          <input
                            type="text"
                            className={inputClass}
                            value={currentValues[blankIdx] ?? ""}
                            onChange={(e) => {
                              const next = [...currentValues];
                              next[blankIdx] = e.target.value;
                              setAnswer(question.questionId, { values: next });
                            }}
                            placeholder={`Answer for blank ${blankIdx + 1}…`}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div>
                    <textarea
                      className={`${inputClass} min-h-24`}
                      rows={3}
                      value={answer.text ?? ""}
                      onChange={(e) => setAnswer(question.questionId, { text: e.target.value })}
                      placeholder="Type your answer…"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </form>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-[11px] text-zinc-500">
            Answered{" "}
            <span className="text-zinc-100 font-medium">
              {questions.filter((q) => {
                const a = answers[q.questionId];
                if (q.type === "mcq_single") return a.chosenIndex !== null;
                if (a.values) return a.values.some((v) => v !== null && v !== "");
                return (a.text || "").trim() !== "";
              }).length}/{questions.length}
            </span>
          </p>
          <button
            type="button"
            disabled={submitting || (expired && !error)}
            onClick={handleSubmit}
            className="btn-blood h-10 px-5 whitespace-nowrap disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Submitting…
              </>
            ) : expired && error ? (
              "Retry Submit"
            ) : expired ? (
              "Time expired"
            ) : (
              "Submit Exam"
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 max-w-lg mx-auto" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
