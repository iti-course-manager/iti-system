"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Plus, Save, Trash2 } from "lucide-react";
import type { QuizCategory, QuizDefinition, QuizStatus } from "@/lib/quizBank";
import { archiveQuizAction, saveQuizDefinitionAction } from "../actions";
import { errorClass, inputClass, labelClass, panelClass, successClass } from "./styles";

type CategoryDraft = QuizCategory;

export function DefinitionTab({ quiz }: { quiz: QuizDefinition }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [title, setTitle] = useState(quiz.title);
  const [description, setDescription] = useState(quiz.description);
  const [durationMinutes, setDurationMinutes] = useState(quiz.durationMinutes);
  const [totalMarks, setTotalMarks] = useState(quiz.totalMarks);
  const [passMark, setPassMark] = useState(quiz.passMark);
  const [randomize, setRandomize] = useState(quiz.randomize);
  const [status, setStatus] = useState(quiz.status);
  const [categories, setCategories] = useState<CategoryDraft[]>(
    quiz.categories.length > 0 ? quiz.categories : [{ name: "General", questionCount: 10, weight: 100 }],
  );

  const updateCategory = (index: number, patch: Partial<CategoryDraft>) => {
    setCategories((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (!title.trim()) {
      setError("A quiz title is required.");
      return;
    }
    if (passMark > totalMarks) {
      setError("Pass mark cannot exceed total marks.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await saveQuizDefinitionAction({
          quizId: quiz.quizId,
          title: title.trim(),
          description: description.trim(),
          durationMinutes,
          totalMarks,
          passMark,
          randomize,
          categories,
          status,
        });
        if (!result.success) {
          setError(result.error);
          return;
        }
        setSaved(true);
        router.refresh();
      } catch {
        setError("Failed to save definition.");
      }
    });
  };

  const handleArchive = () => {
    if (!window.confirm(`Archive "${title}"? It will no longer be launchable.`)) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await archiveQuizAction(quiz.quizId);
        if (!result.success) {
          setError(result.error);
          return;
        }
        setStatus("archived");
        router.refresh();
      } catch {
        setError("Failed to archive quiz.");
      }
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {error ? <div className={errorClass}>{error}</div> : null}
      {saved ? <div className={successClass}>Saved.</div> : null}

      <div className={panelClass}>
        <div>
          <label className={labelClass} htmlFor="def-title">
            Title
          </label>
          <input
            id="def-title"
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            required
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="def-description">
            Description
          </label>
          <textarea
            id="def-description"
            className={`${inputClass} min-h-20`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="def-duration">
              Duration (minutes)
            </label>
            <input
              id="def-duration"
              type="number"
              min={1}
              max={600}
              className={inputClass}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="def-total">
              Total marks
            </label>
            <input
              id="def-total"
              type="number"
              min={1}
              className={inputClass}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="def-pass">
              Pass mark
            </label>
            <input
              id="def-pass"
              type="number"
              min={0}
              className={inputClass}
              value={passMark}
              onChange={(e) => setPassMark(Number(e.target.value))}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="def-status">
              Status
            </label>
            <select
              id="def-status"
              className={inputClass}
              value={status}
              onChange={(e) => setStatus(e.target.value as QuizStatus)}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-white/20 bg-white/[0.05] accent-itiAccent"
              checked={randomize}
              onChange={(e) => setRandomize(e.target.checked)}
            />
            Randomize question order per attempt
          </label>
        </div>
      </div>

      <div className={panelClass}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">Categories</h2>
            <p className="text-xs text-zinc-500">Category weights steer question selection.</p>
          </div>
          <button
            type="button"
            className="btn-ghost-dark h-8 px-3 text-xs"
            onClick={() =>
              setCategories((prev) => [...prev, { name: "", questionCount: 5, weight: 0 }])
            }
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
        {categories.map((category, index) => (
          <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_100px_100px_40px]">
            <input
              className={inputClass}
              value={category.name}
              onChange={(e) => updateCategory(index, { name: e.target.value })}
              placeholder="Category name"
            />
            <input
              type="number"
              min={0}
              className={inputClass}
              value={category.questionCount}
              onChange={(e) => updateCategory(index, { questionCount: Number(e.target.value) })}
              title="Question count"
            />
            <input
              type="number"
              min={0}
              className={inputClass}
              value={category.weight}
              onChange={(e) => updateCategory(index, { weight: Number(e.target.value) })}
              title="Weight"
            />
            <button
              type="button"
              className="btn-ghost-dark h-[38px] px-2"
              title="Remove category"
              onClick={() => setCategories((prev) => prev.filter((_, i) => i !== index))}
              disabled={categories.length <= 1}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        {quiz.status !== "archived" ? (
          <button
            type="button"
            className="btn-ghost-dark h-10 px-4 text-xs"
            onClick={handleArchive}
            disabled={isPending}
          >
            <Archive className="h-4 w-4" /> Archive quiz
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn-blood h-10 px-5" disabled={isPending}>
          <Save className="h-4 w-4" /> {isPending ? "Saving…" : "Save definition"}
        </button>
      </div>
    </form>
  );
}
