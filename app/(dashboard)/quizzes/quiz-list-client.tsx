"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, BookOpen, Clock, FileQuestion, Plus, Target } from "lucide-react";
import { archiveQuizAction } from "./actions";

export type QuizSummary = {
  quizId: string;
  title: string;
  description: string;
  status: string;
  durationMinutes: number;
  totalMarks: number;
  passMark: number;
  version: number;
  questionCount: number;
  sectionCount: number;
  variantCount: number;
  courses: string[];
};

const STATUS_STYLES: Record<string, string> = {
  active: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  draft: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  archived: "border-white/10 bg-white/[0.04] text-zinc-400",
};

export function QuizListClient({ quizzes }: { quizzes: QuizSummary[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const handleArchive = (quiz: QuizSummary) => {
    if (!window.confirm(`Archive "${quiz.title}"? It will no longer be launchable.`)) return;
    setError(null);
    setArchivingId(quiz.quizId);
    startTransition(async () => {
      const result = await archiveQuizAction(quiz.quizId);
      setArchivingId(null);
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">Question Bank</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Build quizzes, sections, variants, and course bindings. Correct answers never leave the server.
          </p>
        </div>
        <Link href="/quizzes/new" className="btn-blood h-10 px-4">
          <Plus className="h-4 w-4" /> New quiz
        </Link>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      {quizzes.length === 0 ? (
        <div className="glass-panel flex flex-col items-center gap-3 px-6 py-16 text-center">
          <BookOpen className="h-8 w-8 text-zinc-600" />
          <p className="text-sm font-medium text-zinc-300">No quizzes yet</p>
          <p className="max-w-sm text-xs text-zinc-500">
            Start with a quiz definition, then add sections and course-owned questions.
          </p>
          <Link href="/quizzes/new" className="btn-blood mt-2 h-10 px-4">
            <Plus className="h-4 w-4" /> Create the first quiz
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {quizzes.map((quiz) => (
            <div key={quiz.quizId} className="glass-panel flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/quizzes/${quiz.quizId}`}
                    className="truncate text-base font-semibold text-zinc-100 transition-colors hover:text-itiAccent"
                  >
                    {quiz.title}
                  </Link>
                  {quiz.description ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500">
                      {quiz.description}
                    </p>
                  ) : null}
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                    STATUS_STYLES[quiz.status] ?? STATUS_STYLES.draft
                  }`}
                >
                  {quiz.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-zinc-400 sm:grid-cols-4">
                <span className="flex items-center gap-1.5">
                  <FileQuestion className="h-3.5 w-3.5 text-zinc-500" /> {quiz.questionCount} Q
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-zinc-500" /> {quiz.durationMinutes} min
                </span>
                <span className="flex items-center gap-1.5">
                  <Target className="h-3.5 w-3.5 text-zinc-500" /> {quiz.passMark}/{quiz.totalMarks}
                </span>
                <span className="text-zinc-500">v{quiz.version}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {quiz.courses.length > 0 ? (
                  quiz.courses.map((course) => (
                    <span
                      key={course}
                      className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-400"
                    >
                      {course}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-zinc-600">No course binding</span>
                )}
              </div>

              <div className="mt-auto flex items-center justify-between pt-1">
                <span className="text-[11px] text-zinc-600">
                  {quiz.sectionCount} sections · {quiz.variantCount} variants
                </span>
                <div className="flex items-center gap-2">
                  {quiz.status !== "archived" ? (
                    <button
                      type="button"
                      onClick={() => handleArchive(quiz)}
                      disabled={isPending && archivingId === quiz.quizId}
                      className="btn-ghost-dark h-8 px-3 text-xs"
                      title="Archive quiz"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {isPending && archivingId === quiz.quizId ? "Archiving…" : "Archive"}
                    </button>
                  ) : null}
                  <Link href={`/quizzes/${quiz.quizId}`} className="btn-ghost-dark h-8 px-3 text-xs">
                    Edit
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
