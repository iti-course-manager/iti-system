/**
 * Insufficient-question warnings for the quiz editor (P8) — pure.
 * Equivalent of the requested `get_course_bank_warnings()`; kept in its own
 * module so shared quiz-bank code (owned by the logic stream) is untouched.
 * A category warns when the number of ACTIVE questions available is lower
 * than the quiz's `questions to pick` for that category.
 */

import { planCategories, shortageMessage } from "@/lib/quizCategoryPlanner";

export type BankQuestionLike = { category: string; active: boolean };
export type CategoryNeedLike = { name: string; questionCount: number };

export type BankWarning = {
  category: string;
  requested: number;
  available: number;
  message: string;
};

const norm = (value: unknown): string => String(value ?? "").trim().toLowerCase();

export function getCourseBankWarnings(
  pool: BankQuestionLike[],
  categories: CategoryNeedLike[],
): BankWarning[] {
  const available = new Map<string, number>();
  for (const q of Array.isArray(pool) ? pool : []) {
    if (!q.active) continue;
    available.set(norm(q.category), (available.get(norm(q.category)) ?? 0) + 1);
  }

  const planned = planCategories(
    (Array.isArray(categories) ? categories : []).map((c) => ({
      name: c.name,
      questionCount: Math.max(0, Number(c.questionCount) || 0),
    })),
    Object.fromEntries(
      (Array.isArray(categories) ? categories : []).map((c) => [c.name, available.get(norm(c.name)) ?? 0]),
    ),
  );

  return planned
    .filter((p) => p.questionCount > 0 && p.short > 0)
    .map((p) => ({
      category: p.name,
      requested: p.questionCount,
      available: p.activeHave,
      message: `${p.name}: need ${p.questionCount} active question(s), have ${p.activeHave}`,
    }));
}

export function formatBankWarnings(warnings: BankWarning[]): string {
  if (!warnings || warnings.length === 0) return "";
  const planned = warnings.map((w) => ({
    name: w.category,
    questionCount: w.requested,
    activeHave: w.available,
    short: Math.max(0, w.requested - w.available),
    ok: w.available >= w.requested,
  }));
  return shortageMessage(planned) || `Insufficient questions: ${warnings.map((w) => w.message).join("; ")}`;
}
