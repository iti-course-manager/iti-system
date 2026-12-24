"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, X } from "lucide-react";
import type { QuizDefinition } from "@/lib/quizBank";
import type { CourseQuiz } from "@/lib/courseQuiz";
import { saveCourseBindingAction } from "../actions";
import { errorClass, inputClass, labelClass, panelClass, successClass } from "./styles";

type BindingDraft = {
  course: string;
  passMarkOverride: string;
  durationOverride: string;
  active: boolean;
};

function toDraft(binding: CourseQuiz): BindingDraft {
  return {
    course: binding.course,
    passMarkOverride:
      binding.passMarkOverride === null || binding.passMarkOverride === undefined
        ? ""
        : String(binding.passMarkOverride),
    durationOverride:
      binding.durationOverride === null || binding.durationOverride === undefined
        ? ""
        : String(binding.durationOverride),
    active: binding.active,
  };
}

export function BindingTab({
  quiz,
  bindings,
  courses,
}: {
  quiz: QuizDefinition;
  bindings: CourseQuiz[];
  courses: string[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<BindingDraft | null>(null);

  const boundCourses = new Set(bindings.map((binding) => binding.course));
  const availableCourses = courses.filter((course) => !boundCourses.has(course));

  const handleSave = () => {
    if (!draft) return;
    setError(null);
    setSaved(false);
    if (!draft.course) {
      setError("Choose a course to bind.");
      return;
    }

    const existing = bindings.find((b) => b.course === draft.course);
    startTransition(async () => {
      try {
        const result = await saveCourseBindingAction({
          course: draft.course,
          quizId: quiz.quizId,
          questionIds: existing?.questionIds ?? [],
          categoryWeights: existing?.categoryWeights ?? null,
          passMarkOverride:
            draft.passMarkOverride.trim() === "" ? null : Number(draft.passMarkOverride),
          durationOverride:
            draft.durationOverride.trim() === "" ? null : Number(draft.durationOverride),
          active: draft.active,
        });
        if (!result.success) {
          setError(result.error);
          return;
        }
        setSaved(true);
        setDraft(null);
        router.refresh();
      } catch {
        setError("Failed to save course binding.");
      }
    });
  };

  return (
    <div className="space-y-4">
      {error ? <div className={errorClass}>{error}</div> : null}
      {saved ? <div className={successClass}>Course binding saved.</div> : null}

      <div className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">Course bindings</h2>
            <p className="text-xs text-zinc-500">
              Bind this quiz to a course so it becomes that course&apos;s exam. One active quiz per course.
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost-dark h-8 px-3 text-xs"
            onClick={() => {
              setError(null);
              setSaved(false);
              setDraft({
                course: availableCourses[0] ?? "",
                passMarkOverride: "",
                durationOverride: "",
                active: true,
              });
            }}
            disabled={availableCourses.length === 0}
          >
            <Plus className="h-3.5 w-3.5" /> Bind course
          </button>
        </div>

        {bindings.length === 0 ? (
          <p className="text-xs text-zinc-500">Not bound to any course yet.</p>
        ) : (
          <div className="space-y-2">
            {bindings.map((binding) => (
              <div
                key={binding.course}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2"
              >
                <div>
                  <p className="text-sm text-zinc-200">{binding.course}</p>
                  <p className="text-[11px] text-zinc-500">
                    Pass {binding.passMarkOverride ?? "quiz default"} · Duration{" "}
                    {binding.durationOverride ?? "quiz default"} min ·{" "}
                    {binding.active ? "active" : "inactive"}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-ghost-dark h-8 px-3 text-xs"
                  onClick={() => {
                    setError(null);
                    setSaved(false);
                    setDraft(toDraft(binding));
                  }}
                >
                  Edit
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {draft ? (
        <div className={panelClass}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">Edit binding</h2>
            <button
              type="button"
              className="btn-ghost-dark h-8 px-2"
              onClick={() => setDraft(null)}
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Course</label>
              <select
                className={inputClass}
                value={draft.course}
                onChange={(e) => setDraft({ ...draft, course: e.target.value })}
              >
                {draft.course && !courses.includes(draft.course) ? (
                  <option value={draft.course}>{draft.course}</option>
                ) : null}
                {courses
                  .filter((course) => course === draft.course || !boundCourses.has(course))
                  .map((course) => (
                    <option key={course} value={course}>
                      {course}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Pass mark override</label>
              <input
                type="number"
                min={0}
                className={inputClass}
                value={draft.passMarkOverride}
                onChange={(e) => setDraft({ ...draft, passMarkOverride: e.target.value })}
                placeholder={`Default ${quiz.passMark}`}
              />
            </div>
            <div>
              <label className={labelClass}>Duration override (min)</label>
              <input
                type="number"
                min={1}
                max={240}
                className={inputClass}
                value={draft.durationOverride}
                onChange={(e) => setDraft({ ...draft, durationOverride: e.target.value })}
                placeholder={`Default ${quiz.durationMinutes}`}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-white/20 bg-white/[0.05] accent-itiAccent"
              checked={draft.active}
              onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
            />
            Active binding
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
              <Save className="h-4 w-4" /> {isPending ? "Saving…" : "Save binding"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
