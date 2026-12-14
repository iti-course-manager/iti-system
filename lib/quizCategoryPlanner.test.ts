import { describe, expect, it } from "vitest";
import { anyShortage, planCategories, shortageMessage, type CategoryPlan } from "@/lib/quizCategoryPlanner";

describe("quizCategoryPlanner", () => {
  describe("planCategories", () => {
    it("computes activeHave, short, and ok per category", () => {
      const categories = [
        { name: "Math", questionCount: 5 },
        { name: "Geo", questionCount: 2 },
      ];
      const activeByCategory = { Math: 3, Geo: 2 };
      const plans = planCategories(categories, activeByCategory);
      expect(plans).toHaveLength(2);

      const math = plans.find((p) => p.name === "Math");
      expect(math?.activeHave).toBe(3);
      expect(math?.short).toBe(2);
      expect(math?.ok).toBe(false);

      const geo = plans.find((p) => p.name === "Geo");
      expect(geo?.activeHave).toBe(2);
      expect(geo?.short).toBe(0);
      expect(geo?.ok).toBe(true);
    });

    it("treats a missing category as zero have", () => {
      const plans = planCategories([{ name: "Sci", questionCount: 3 }], {});
      expect(plans[0].activeHave).toBe(0);
      expect(plans[0].short).toBe(3);
      expect(plans[0].ok).toBe(false);
    });

    it("questionCount of zero is never short", () => {
      const plans = planCategories([{ name: "Math", questionCount: 0 }], { Math: 0 });
      expect(plans[0].short).toBe(0);
      expect(plans[0].ok).toBe(true);
    });

    it("does not mutate the input categories array", () => {
      const categories = [{ name: "Math", questionCount: 5 }];
      const before = [...categories];
      planCategories(categories, { Math: 3 });
      expect(categories).toEqual(before);
    });
  });

  describe("anyShortage", () => {
    it("true when any plan is short", () => {
      expect(
        anyShortage([{ name: "Math", questionCount: 5, activeHave: 3, short: 2, ok: false }]),
      ).toBe(true);
    });

    it("false when all plans are ok", () => {
      expect(
        anyShortage([{ name: "Math", questionCount: 5, activeHave: 5, short: 0, ok: true }]),
      ).toBe(false);
    });

    it("false for empty list", () => {
      expect(anyShortage([])).toBe(false);
    });
  });

  describe("shortageMessage", () => {
    it("lists the short categories", () => {
      const plans: CategoryPlan[] = [
        { name: "Math", questionCount: 5, activeHave: 3, short: 2, ok: false },
        { name: "Sci", questionCount: 4, activeHave: 1, short: 3, ok: false },
        { name: "Geo", questionCount: 2, activeHave: 2, short: 0, ok: true },
      ];
      const msg = shortageMessage(plans);
      expect(msg).toContain("Math");
      expect(msg).toContain("Sci");
      expect(msg).not.toContain("Geo");
    });

    it("returns null when there is no shortage", () => {
      expect(
        shortageMessage([{ name: "Math", questionCount: 5, activeHave: 5, short: 0, ok: true }]),
      ).toBeNull();
    });
  });
});
