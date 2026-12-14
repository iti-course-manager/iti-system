"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, BookOpen, Clock, FileQuestion, Plus, Target } from "lucide-react";
import {
  archiveQuizAction,
  importQuizQuestionsAction,
  type QuizImportActionResult,
} from "./actions";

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
  const [importQuizId, setImportQuizId] = useState("");
  const [importCourseId, setImportCourseId] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<
    Extract<QuizImportActionResult, { success: true }> | null
  >(null);

  const selectedQuiz = quizzes.find((q) => q.quizId === importQuizId) ?? null;
  const availableCourses = Array.from(
    new Set(selectedQuiz ? selectedQuiz.courses : quizzes.flatMap((q) => q.courses)),
  );

  const handleImport = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedFile || !importQuizId || !importCourseId) return;
    setImporting(true);
    setImportError(null);
    setImportResult(null);
    try {
      const buffer = await selectedFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const fileBase64 = btoa(binary);
      const result = await importQuizQuestionsAction({
        quizId: importQuizId,
        courseId: importCourseId,
        fileName: selectedFile.name,
        fileBase64,
      });
      if (!result.success) {
        setImportError(result.error);
        return;
      }
      setImportResult(result);
      router.refresh();
    } catch {
      setImportError("Failed to read or import the selected file.");
    } finally {
      setImporting(false);
    }
  };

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

      {/* Bulk Quiz Import */}
      <div className="glass-panel rounded-xl border border-white/10 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-zinc-200">Bulk Import Questions</h3>
        </div>
        <form
          onSubmit={handleImport}
          className="flex flex-col sm:flex-row gap-3 sm:items-end"
        >
          <div className="flex-1">
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Select quiz for import:
            </label>
            <select
              name="quizId"
              value={importQuizId}
              onChange={(e) => {
                const nextId = e.currentTarget.value;
                setImportQuizId(nextId);
                const nextQuiz = quizzes.find((q) => q.quizId === nextId);
                if (nextQuiz && nextQuiz.courses.length === 1) {
                  setImportCourseId(nextQuiz.courses[0]);
                } else if (nextQuiz && !nextQuiz.courses.includes(importCourseId)) {
                  setImportCourseId("");
                }
              }}
              className="w-full px-3 py-2 text-sm text-zinc-100 bg-white/5 border border-white/10 rounded-md focus:ring-2 focus:ring-itiAccent outline-none"
            >
              <option value="">Select a quiz...</option>
              {quizzes.map((q) => (
                <option key={q.quizId} value={q.quizId}>
                  {q.title} ({q.questionCount} Q)
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Select course:
            </label>
            <select
              name="courseId"
              value={importCourseId}
              onChange={(e) => setImportCourseId(e.currentTarget.value)}
              className="w-full px-3 py-2 text-sm text-zinc-100 bg-white/5 border border-white/10 rounded-md focus:ring-2 focus:ring-itiAccent outline-none"
            >
              <option value="">Select a course...</option>
              {availableCourses.map((course) => (
                <option key={course} value={course}>
                  {course}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Select quiz file:
            </label>
            <input
              type="file"
              accept=".csv,.tsv,.xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setSelectedFile(file);
                  setImportError(null);
                }
              }}
              className="block w-full text-sm text-zinc-400 file:px-3 file:py-2 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-white/10 file:text-zinc-300 hover:file:bg-white/5 cursor-pointer"
            />
          </div>
          <button
            type="submit"
            disabled={importing || !selectedFile || !importQuizId || !importCourseId}
            className="btn-ghost h-9 px-4 text-sm font-medium"
          >
            {importing ? "Importing…" : "Import Questions"}
          </button>
        </form>

        {importError && (
          <div className="mt-3 rounded-md border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
            {importError}
          </div>
        )}

        {importResult && (
          <div className="mt-3 rounded-xl border border-green-400/30 bg-green-400/10 px-4 py-3 text-sm text-green-400">
            <p className="font-medium">
              Import complete: {importResult.imported} questions imported, {importResult.skipped} skipped.
            </p>
            {importResult.rowIssues.length > 0 && (
              <div className="mt-2 overflow-hidden max-h-48 overflow-y-auto p-3 bg-black/5 rounded-lg text-xs">
                {importResult.rowIssues.map((issue) => (
                  <div key={issue.rowNumber} className="mb-2 last:mb-0">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-red-400">Row {issue.rowNumber}</span>
                      <span className="text-red-400">SKIPPED</span>
                    </div>
                    <div className="ml-4 text-[10px] text-red-400/70">
                      {issue.messages.join("; ")}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {importResult.shortageSummary && (
              <div className="mt-2 rounded-md border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-400">
                <p className="font-medium">{importResult.shortageSummary}</p>
              </div>
            )}
          </div>
        )}
      </div>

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
