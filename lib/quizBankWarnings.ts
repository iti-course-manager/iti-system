/**
 * Insufficient-question warnings for the quiz editor (P8) — pure.
 * Equivalent of the requested `get_course_bank_warnings()`; kept in its own
 * module so shared quiz-bank code (owned by the logic stream) is untouched.
 * A category warns when the number of ACTIVE questions available is lower
 * than the quiz's `questions to pick` for that category.
 */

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

  const warnings: BankWarning[] = [];
  for (const c of Array.isArray(categories) ? categories : []) {
    const requested = Math.max(0, Number(c.questionCount) || 0);
    if (requested === 0) continue;
    const have = available.get(norm(c.name)) ?? 0;
    if (have < requested) {
      warnings.push({
        category: c.name,
        requested,
        available: have,
        message: `${c.name}: need ${requested} active question(s), have ${have}`,
      });
    }
  }
  return warnings;
}

export function formatBankWarnings(warnings: BankWarning[]): string {
  if (!warnings || warnings.length === 0) return "";
  return `Insufficient questions: ${warnings.map((w) => w.message).join("; ")}`;
}
