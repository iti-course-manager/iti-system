"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, Plus, Save, X } from "lucide-react";
import type { QuizDefinition, QuizQuestion, QuizSection, QuizVariant } from "@/lib/quizBank";
import { archiveVariantAction, saveQuizVariantAction } from "../actions";
import { errorClass, inputClass, labelClass, panelClass, successClass } from "./styles";

type VariantDraft = {
  variantId: string;
  variantLabel: string;
  questionIds: string[];
  isActive: boolean;
};

export function VariantsTab({
  quiz,
  sections,
  questions,
  variants,
}: {
  quiz: QuizDefinition;
  sections: QuizSection[];
  questions: QuizQuestion[];
  variants: QuizVariant[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<VariantDraft | null>(null);

  const sectionIds = useMemo(() => new Set(sections.map((s) => s.sectionId)), [sections]);
  const pool = useMemo(
    () =>
      questions
        .filter((question) => question.active && sectionIds.has(question.sectionId))
        .sort((a, b) => a.text.localeCompare(b.text)),
    [questions, sectionIds],
  );

  const toggleQuestion = (questionId: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const has = prev.questionIds.includes(questionId);
      return {
        ...prev,
        questionIds: has
          ? prev.questionIds.filter((id) => id !== questionId)
          : [...prev.questionIds, questionId],
      };
    });
  };

  const handleSave = () => {
    if (!draft) return;
    setError(null);
    setSaved(false);
    if (!draft.variantLabel.trim()) {
      setError("A variant label is required (e.g. A).");
      return;
    }

    startTransition(async () => {
      try {
        const result = await saveQuizVariantAction({
          variantId: draft.variantId || undefined,
          quizId: quiz.quizId,
          variantLabel: draft.variantLabel.trim(),
          questionIds: draft.questionIds,
          isActive: draft.isActive,
        });
        if (!result.success) {
          setError(result.error);
          return;
        }
        setSaved(true);
        setDraft(null);
        router.refresh();
      } catch {
        setError("Failed to save variant.");
      }
    });
  };

  const handleArchive = (variantId: string) => {
    if (!window.confirm("Archive this variant?")) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await archiveVariantAction(variantId);
        if (!result.success) {
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setError("Failed to archive variant.");
      }
    });
  };

  return (
    <div className="space-y-4">
      {error ? <div className={errorClass}>{error}</div> : null}
      {saved ? <div className={successClass}>Variant saved.</div> : null}

      <div className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">Variants</h2>
            <p className="text-xs text-zinc-500">
              Model A/B/C/D. When a quiz has variants, exams use the assigned variant&apos;s questions.
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost-dark h-8 px-3 text-xs"
            onClick={() => {
              setError(null);
              setSaved(false);
              setDraft({ variantId: "", variantLabel: "", questionIds: [], isActive: true });
            }}
          >
            <Plus className="h-3.5 w-3.5" /> New variant
          </button>
        </div>

        {variants.length === 0 ? (
          <p className="text-xs text-zinc-500">No variants. The quiz uses its sections and random selection.</p>
        ) : (
          <div className="space-y-2">
            {variants.map((variant) => (
              <div
                key={variant.variantId}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm text-zinc-200">
                    Variant {variant.variantLabel}
                    {variant.isActive ? (
                      <span className="ml-2 text-[11px] text-emerald-300">active</span>
                    ) : (
                      <span className="ml-2 text-[11px] text-zinc-500">inactive</span>
                    )}
                  </p>
                  <p className="text-[11px] text-zinc-500">{variant.questionIds.length} questions pinned</p>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="btn-ghost-dark h-8 px-2"
                    title="Edit"
                    onClick={() => {
                      setError(null);
                      setSaved(false);
                      setDraft({
                        variantId: variant.variantId,
                        variantLabel: variant.variantLabel,
                        questionIds: variant.questionIds,
                        isActive: variant.isActive,
                      });
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-dark h-8 px-2"
                    title="Archive"
                    onClick={() => handleArchive(variant.variantId)}
                    disabled={isPending}
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {draft ? (
        <div className={panelClass}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">
              {draft.variantId ? "Edit variant" : "New variant"}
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

          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <div>
              <label className={labelClass}>Label</label>
              <input
                className={inputClass}
                value={draft.variantLabel}
                onChange={(e) => setDraft({ ...draft, variantLabel: e.target.value })}
                placeholder="A"
                maxLength={8}
              />
            </div>
            <label className="flex items-end gap-2 pb-2 text-sm text-zinc-300">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-white/20 bg-white/[0.05] accent-itiAccent"
                checked={draft.isActive}
                onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
              />
              Active
            </label>
          </div>

          <div>
            <label className={labelClass}>
              Questions ({draft.questionIds.length} selected)
            </label>
            {pool.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Add questions to this quiz&apos;s sections first.
              </p>
            ) : (
              <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.02] p-2">
                {pool.map((question) => {
                  const section = sections.find((s) => s.sectionId === question.sectionId);
                  return (
                    <label
                      key={question.questionId}
                      className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-white/20 bg-white/[0.05] accent-itiAccent"
                        checked={draft.questionIds.includes(question.questionId)}
                        onChange={() => toggleQuestion(question.questionId)}
                      />
                      <span className="min-w-0 text-xs text-zinc-300">
                        <span className="line-clamp-2">{question.text}</span>
                        <span className="text-[10px] text-zinc-500">
                          {section?.sectionLabel ?? "Unassigned"} · {question.points} pts
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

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
              <Save className="h-4 w-4" /> {isPending ? "Saving…" : "Save variant"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
