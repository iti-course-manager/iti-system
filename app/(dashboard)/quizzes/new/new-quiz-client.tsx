"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import { saveQuizDefinitionAction } from "../actions";

type CategoryDraft = { name: string; questionCount: number; weight: number };

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

export function NewQuizClient() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [totalMarks, setTotalMarks] = useState(100);
  const [passMark, setPassMark] = useState(50);
  const [randomize, setRandomize] = useState(true);
  const [status, setStatus] = useState("draft");
  const [categories, setCategories] = useState<CategoryDraft[]>([
    { name: "General", questionCount: 10, weight: 100 },
  ]);

  const updateCategory = (index: number, patch: Partial<CategoryDraft>) => {
    setCategories((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError("A quiz title is required.");
      return;
    }
    if (passMark > totalMarks) {
      setError("Pass mark cannot exceed total marks.");
      return;
    }

    startTransition(async () => {
      const result = await saveQuizDefinitionAction({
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
      router.push(`/quizzes/${result.quizId}`);
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <Link href="/quizzes" className="btn-ghost-dark h-9 px-3 text-xs">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">New quiz</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Create the definition first, then add sections and course questions.
          </p>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      <div className="glass-panel space-y-4 p-5">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="quiz-title">
            Title
          </label>
          <input
            id="quiz-title"
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Python Level 1 — Final Exam"
            maxLength={160}
            required
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="quiz-description">
            Description
          </label>
          <textarea
            id="quiz-description"
            className={`${inputClass} min-h-20`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this quiz covers (optional)"
            maxLength={2000}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="quiz-duration">
              Duration (minutes)
            </label>
            <input
              id="quiz-duration"
              type="number"
              min={1}
              max={600}
              className={inputClass}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="quiz-total">
              Total marks
            </label>
            <input
              id="quiz-total"
              type="number"
              min={1}
              className={inputClass}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="quiz-pass">
              Pass mark
            </label>
            <input
              id="quiz-pass"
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
            <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="quiz-status">
              Status
            </label>
            <select
              id="quiz-status"
              className={inputClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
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

      <div className="glass-panel space-y-3 p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">Categories</h2>
            <p className="text-xs text-zinc-500">
              Category weights steer selection; the question count is a target per attempt.
            </p>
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
              placeholder="Count"
              title="Question count"
            />
            <input
              type="number"
              min={0}
              className={inputClass}
              value={category.weight}
              onChange={(e) => updateCategory(index, { weight: Number(e.target.value) })}
              placeholder="Weight"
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

      <div className="flex justify-end gap-2">
        <button type="submit" className="btn-blood h-10 px-5" disabled={isPending}>
          <Save className="h-4 w-4" /> {isPending ? "Saving…" : "Create quiz"}
        </button>
      </div>
    </form>
  );
}
