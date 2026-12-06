"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, Plus, Save, X } from "lucide-react";
import type {
  QuizBlank,
  QuizDefinition,
  QuizQuestion,
  QuestionType,
  QuizSection,
} from "@/lib/quizBank";
import {
  archiveQuestionAction,
  saveQuizQuestionAction,
} from "../actions";
import { errorClass, inputClass, labelClass, panelClass, successClass } from "./styles";

type QuestionDraft = {
  questionId: string;
  courseId: string;
  sectionId: string;
  type: QuestionType;
  category: string;
  text: string;
  options: string[];
  blanks: QuizBlank[];
  correctOptionIndex: number;
  expectedAnswer: string;
  points: number;
  active: boolean;
};

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: "mcq_single", label: "MCQ (single answer)" },
  { value: "code_completion", label: "Code completion (blanks)" },
  { value: "output_trace", label: "Output trace" },
  { value: "essay", label: "Essay" },
  { value: "practical", label: "Practical" },
];

function toDraft(question: QuizQuestion): QuestionDraft {
  return {
    questionId: question.questionId,
    courseId: question.courseId,
    sectionId: question.sectionId,
    type: question.type,
    category: question.category,
    text: question.text,
    options: question.options.length > 0 ? question.options : ["", ""],
    blanks: question.blanks.length > 0 ? question.blanks : [{ blankIndex: 0, expectedAnswer: "" }],
    correctOptionIndex: question.correctOptionIndex,
    expectedAnswer: question.expectedAnswer,
    points: question.points,
    active: question.active,
  };
}

function emptyDraft(courseId: string, sectionId: string): QuestionDraft {
  return {
    questionId: "",
    courseId,
    sectionId,
    type: "mcq_single",
    category: "",
    text: "",
    options: ["", ""],
    blanks: [{ blankIndex: 0, expectedAnswer: "" }],
    correctOptionIndex: 0,
    expectedAnswer: "",
    points: 1,
    active: true,
  };
}

export function QuestionsTab({
  quiz,
  sections,
  questions,
  courses,
}: {
  quiz: QuizDefinition;
  sections: QuizSection[];
  questions: QuizQuestion[];
  courses: string[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [courseFilter, setCourseFilter] = useState(courses[0] ?? "");
  const [draft, setDraft] = useState<QuestionDraft | null>(null);

  const courseOptions = useMemo(() => {
    const merged = new Set(courses);
    questions.forEach((question) => {
      if (question.courseId) merged.add(question.courseId);
    });
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
  }, [courses, questions]);

  const visibleQuestions = useMemo(
    () =>
      questions
        .filter((question) => !courseFilter || question.courseId === courseFilter)
        .sort((a, b) => a.text.localeCompare(b.text)),
    [questions, courseFilter],
  );

  const update = (patch: Partial<QuestionDraft>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const startNew = () => {
    setError(null);
    setSaved(false);
    setDraft(emptyDraft(courseFilter || courseOptions[0] || "", sections[0]?.sectionId ?? ""));
  };

  const handleSave = () => {
    if (!draft) return;
    setError(null);
    setSaved(false);

    startTransition(async () => {
      const result = await saveQuizQuestionAction({
        questionId: draft.questionId || undefined,
        courseId: draft.courseId,
        sectionId: draft.sectionId,
        type: draft.type,
        category: draft.category,
        text: draft.text,
        options: draft.type === "mcq_single" ? draft.options : [],
        blanks: draft.type === "code_completion" ? draft.blanks : [],
        correctOptionIndex: draft.type === "mcq_single" ? draft.correctOptionIndex : -1,
        expectedAnswer: draft.expectedAnswer,
        points: draft.points,
        active: draft.active,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setSaved(true);
      setDraft(null);
      router.refresh();
    });
  };

  const handleArchive = (questionId: string) => {
    if (!window.confirm("Archive this question?")) return;
    setError(null);
    startTransition(async () => {
      const result = await archiveQuestionAction(questionId);
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {error ? <div className={errorClass}>{error}</div> : null}
      {saved ? <div className={successClass}>Question saved.</div> : null}

      <div className={panelClass}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-56">
            <label className={labelClass} htmlFor="question-course-filter">
              Course
            </label>
            <select
              id="question-course-filter"
              className={inputClass}
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              <option value="">All courses</option>
              {courseOptions.map((course) => (
                <option key={course} value={course}>
                  {course}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn-blood h-10 px-4" onClick={startNew}>
            <Plus className="h-4 w-4" /> New question
          </button>
        </div>

        {visibleQuestions.length === 0 ? (
          <p className="text-xs text-zinc-500">No questions for this course yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wide text-zinc-500">
                  <th className="px-2 py-2 font-medium">Question</th>
                  <th className="px-2 py-2 font-medium">Type</th>
                  <th className="px-2 py-2 font-medium">Section</th>
                  <th className="px-2 py-2 font-medium">Pts</th>
                  <th className="px-2 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleQuestions.map((question) => {
                  const section = sections.find((s) => s.sectionId === question.sectionId);
                  return (
                    <tr key={question.questionId} className="border-b border-white/5 last:border-0">
                      <td className="max-w-md px-2 py-2">
                        <p className="line-clamp-2 text-zinc-200">{question.text}</p>
                        {!question.active ? (
                          <span className="text-[11px] text-amber-300">inactive</span>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-xs capitalize text-zinc-400">
                        {question.type.replace(/_/g, " ")}
                      </td>
                      <td className="px-2 py-2 text-xs text-zinc-400">
                        {section?.sectionLabel ?? "—"}
                      </td>
                      <td className="px-2 py-2 text-xs text-zinc-300">{question.points}</td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            className="btn-ghost-dark h-8 px-2"
                            title="Edit"
                            onClick={() => {
                              setError(null);
                              setSaved(false);
                              setDraft(toDraft(question));
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            className="btn-ghost-dark h-8 px-2"
                            title="Archive"
                            onClick={() => handleArchive(question.questionId)}
                            disabled={isPending}
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {draft ? (
        <div className={panelClass}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">
              {draft.questionId ? "Edit question" : "New question"}
            </h2>
            <button
              type="button"
              className="btn-ghost-dark h-8 px-2"
              onClick={() => setDraft(null)}
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Course</label>
              <select
                className={inputClass}
                value={draft.courseId}
                onChange={(e) => update({ courseId: e.target.value })}
              >
                <option value="">Select course…</option>
                {courseOptions.map((course) => (
                  <option key={course} value={course}>
                    {course}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Section (this quiz)</label>
              <select
                className={inputClass}
                value={draft.sectionId}
                onChange={(e) => update({ sectionId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {sections.map((section) => (
                  <option key={section.sectionId} value={section.sectionId}>
                    {section.sectionLabel || section.type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Type</label>
              <select
                className={inputClass}
                value={draft.type}
                onChange={(e) => update({ type: e.target.value as QuestionType })}
              >
                {QUESTION_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <input
                className={inputClass}
                value={draft.category}
                onChange={(e) => update({ category: e.target.value })}
                placeholder="e.g. Loops"
              />
            </div>
            <div>
              <label className={labelClass}>Points</label>
              <input
                type="number"
                min={1}
                className={inputClass}
                value={draft.points}
                onChange={(e) => update({ points: Number(e.target.value) })}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Question text</label>
            <textarea
              className={`${inputClass} min-h-20`}
              value={draft.text}
              onChange={(e) => update({ text: e.target.value })}
              placeholder="Question prompt"
            />
          </div>

          {draft.type === "mcq_single" ? (
            <div className="space-y-2">
              <label className={labelClass}>Options (select the correct one)</label>
              {draft.options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct-option"
                    className="h-4 w-4 accent-itiAccent"
                    checked={draft.correctOptionIndex === index}
                    onChange={() => update({ correctOptionIndex: index })}
                  />
                  <input
                    className={inputClass}
                    value={option}
                    onChange={(e) => {
                      const next = draft.options.slice();
                      next[index] = e.target.value;
                      update({ options: next });
                    }}
                    placeholder={`Option ${index + 1}`}
                  />
                  <button
                    type="button"
                    className="btn-ghost-dark h-9 px-2"
                    onClick={() => {
                      const next = draft.options.filter((_, i) => i !== index);
                      update({
                        options: next.length >= 2 ? next : [...next, ""],
                        correctOptionIndex: Math.min(
                          draft.correctOptionIndex,
                          Math.max(0, next.length - 1),
                        ),
                      });
                    }}
                    disabled={draft.options.length <= 2}
                    title="Remove option"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn-ghost-dark h-8 px-3 text-xs"
                onClick={() => update({ options: [...draft.options, ""] })}
              >
                <Plus className="h-3.5 w-3.5" /> Add option
              </button>
            </div>
          ) : null}

          {draft.type === "code_completion" ? (
            <div className="space-y-2">
              <label className={labelClass}>Blanks (expected answer per blank)</label>
              {draft.blanks.map((blank, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="w-10 text-xs text-zinc-500">#{blank.blankIndex + 1}</span>
                  <input
                    className={inputClass}
                    value={blank.expectedAnswer}
                    onChange={(e) => {
                      const next = draft.blanks.slice();
                      next[index] = { ...next[index], expectedAnswer: e.target.value };
                      update({ blanks: next });
                    }}
                    placeholder="Expected answer"
                  />
                  <button
                    type="button"
                    className="btn-ghost-dark h-9 px-2"
                    onClick={() =>
                      update({
                        blanks: draft.blanks
                          .filter((_, i) => i !== index)
                          .map((item, i) => ({ ...item, blankIndex: i })),
                      })
                    }
                    disabled={draft.blanks.length <= 1}
                    title="Remove blank"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn-ghost-dark h-8 px-3 text-xs"
                onClick={() =>
                  update({
                    blanks: [...draft.blanks, { blankIndex: draft.blanks.length, expectedAnswer: "" }],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add blank
              </button>
            </div>
          ) : null}

          {draft.type !== "mcq_single" && draft.type !== "code_completion" ? (
            <div>
              <label className={labelClass}>Expected / model answer</label>
              <textarea
                className={`${inputClass} min-h-16`}
                value={draft.expectedAnswer}
                onChange={(e) => update({ expectedAnswer: e.target.value })}
                placeholder="Model answer used for grading reference"
              />
            </div>
          ) : null}

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-white/20 bg-white/[0.05] accent-itiAccent"
              checked={draft.active}
              onChange={(e) => update({ active: e.target.checked })}
            />
            Active (selectable for exams)
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn-ghost-dark h-10 px-4"
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-blood h-10 px-5"
              onClick={handleSave}
              disabled={isPending}
            >
              <Save className="h-4 w-4" /> {isPending ? "Saving…" : "Save question"}
            </button>
          </div>
        </div>
      ) : null}

      <p className="text-[11px] text-zinc-600">
        Quiz: {quiz.title} · correct answers are stored server-side and never sent to the exam kiosk.
      </p>
    </div>
  );
}
