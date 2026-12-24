"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import type { QuizDefinition, QuizSection, SectionType } from "@/lib/quizBank";
import { saveQuizSectionsAction } from "../actions";
import { errorClass, inputClass, labelClass, panelClass, successClass } from "./styles";

type SectionDraft = {
  sectionId: string;
  sectionLabel: string;
  type: SectionType;
  weight: number;
  questionCount: number;
  order: number;
};

const SECTION_TYPE_OPTIONS: { value: SectionType; label: string }[] = [
  { value: "mcq", label: "MCQ" },
  { value: "code_completion", label: "Code completion" },
  { value: "output_trace", label: "Output trace" },
  { value: "essay", label: "Essay" },
  { value: "practical", label: "Practical" },
];

function toDrafts(sections: QuizSection[]): SectionDraft[] {
  return sections
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((section) => ({
      sectionId: section.sectionId,
      sectionLabel: section.sectionLabel,
      type: section.type,
      weight: section.weight,
      questionCount: section.questionCount,
      order: section.order,
    }));
}

export function SectionsTab({
  quiz,
  sections,
}: {
  quiz: QuizDefinition;
  sections: QuizSection[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [drafts, setDrafts] = useState<SectionDraft[]>(toDrafts(sections));

  const totalWeight = drafts.reduce((sum, section) => sum + (section.weight || 0), 0);

  const update = (index: number, patch: Partial<SectionDraft>) => {
    setDrafts((prev) => prev.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)));
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= drafts.length) return;
    const next = drafts.slice();
    [next[index], next[target]] = [next[target], next[index]];
    setDrafts(next.map((draft, i) => ({ ...draft, order: i + 1 })));
  };

  const addSection = () => {
    setDrafts((prev) => [
      ...prev,
      {
        sectionId: "",
        sectionLabel: "",
        type: "mcq",
        weight: 0,
        questionCount: 5,
        order: prev.length + 1,
      },
    ]);
  };

  const handleSave = () => {
    setError(null);
    setSaved(false);
    if (drafts.some((draft) => !draft.sectionLabel.trim())) {
      setError("Every section needs a label.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await saveQuizSectionsAction(
          quiz.quizId,
          drafts.map((draft, index) => ({ ...draft, order: index + 1 })),
        );
        if (!result.success) {
          setError(result.error);
          return;
        }
        setSaved(true);
        router.refresh();
      } catch {
        setError("Failed to save sections.");
      }
    });
  };

  return (
    <div className="space-y-4">
      {error ? <div className={errorClass}>{error}</div> : null}
      {saved ? <div className={successClass}>Sections saved.</div> : null}

      <div className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">Sections</h2>
            <p className="text-xs text-zinc-500">
              Total weight: <span className={totalWeight === 100 ? "text-emerald-300" : "text-amber-300"}>{totalWeight}</span>
              {totalWeight !== 100 ? " (usually 100)" : ""}
            </p>
          </div>
          <button type="button" className="btn-ghost-dark h-8 px-3 text-xs" onClick={addSection}>
            <Plus className="h-3.5 w-3.5" /> Add section
          </button>
        </div>

        {drafts.length === 0 ? (
          <p className="text-xs text-zinc-500">No sections yet. Add at least one to hold questions.</p>
        ) : null}

        <div className="space-y-2">
          {drafts.map((draft, index) => (
            <div
              key={draft.sectionId || `new-${index}`}
              className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 sm:grid-cols-[1.6fr_1fr_90px_90px_auto]"
            >
              <div>
                <label className={labelClass}>Label</label>
                <input
                  className={inputClass}
                  value={draft.sectionLabel}
                  onChange={(e) => update(index, { sectionLabel: e.target.value })}
                  placeholder="e.g. Part A — MCQ"
                />
              </div>
              <div>
                <label className={labelClass}>Type</label>
                <select
                  className={inputClass}
                  value={draft.type}
                  onChange={(e) => update(index, { type: e.target.value as SectionType })}
                >
                  {SECTION_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Weight</label>
                <input
                  type="number"
                  min={0}
                  className={inputClass}
                  value={draft.weight}
                  onChange={(e) => update(index, { weight: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className={labelClass}>Questions</label>
                <input
                  type="number"
                  min={0}
                  className={inputClass}
                  value={draft.questionCount}
                  onChange={(e) => update(index, { questionCount: Number(e.target.value) })}
                />
              </div>
              <div className="flex items-end gap-1 pb-0.5">
                <button
                  type="button"
                  className="btn-ghost-dark h-[38px] px-2"
                  onClick={() => move(index, -1)}
                  disabled={index === 0}
                  title="Move up"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="btn-ghost-dark h-[38px] px-2"
                  onClick={() => move(index, 1)}
                  disabled={index === drafts.length - 1}
                  title="Move down"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="btn-ghost-dark h-[38px] px-2"
                  onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== index))}
                  title="Remove section"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          className="btn-blood h-10 px-5"
          onClick={handleSave}
          disabled={isPending}
        >
          <Save className="h-4 w-4" /> {isPending ? "Saving…" : "Save sections"}
        </button>
      </div>
    </div>
  );
}
