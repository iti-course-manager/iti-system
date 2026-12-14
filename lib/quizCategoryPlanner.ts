/**
 * Quiz category capacity planning. Pure/import-clean.
 * Used by the quiz create/assign flow to warn when a category has fewer
 * active questions than `questions_to_pick` (the category's questionCount).
 */

export type CategoryPlan = {
  name: string;
  questionCount: number;
  activeHave: number;
  short: number;
  ok: boolean;
};

/** Plans each category: how many active questions exist vs. how many are
 *  needed, plus a per-category shortfall. Does not mutate inputs. */
export function planCategories(
  categories: { name: string; questionCount: number }[],
  activeByCategory: Record<string, number>,
): CategoryPlan[] {
  return (categories ?? []).map((c) => {
    const have = Number.isFinite(activeByCategory[c.name]) ? activeByCategory[c.name] : 0;
    const needed = Number.isFinite(c.questionCount) ? c.questionCount : 0;
    const short = Math.max(0, needed - have);
    return {
      name: c.name,
      questionCount: needed,
      activeHave: Math.max(0, have),
      short,
      ok: short === 0,
    };
  });
}

/** True when any category is short of active questions. */
export function anyShortage(plans: CategoryPlan[]): boolean {
  return (plans ?? []).some((p) => p.short > 0);
}

/** Human-readable shortage message, or null when all categories are covered. */
export function shortageMessage(plans: CategoryPlan[]): string | null {
  const short = (plans ?? []).filter((p) => p.short > 0);
  if (short.length === 0) return null;
  const parts = short.map((p) => `${p.name} (need ${p.questionCount}, have ${p.activeHave})`);
  return `Insufficient active questions: ${parts.join("; ")}`;
}
