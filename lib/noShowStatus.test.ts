import { describe, expect, it } from "vitest";
import {
  canPromoteToApproved,
  evaluateNoShow,
  normalizeNoShowStatus,
  promotionCandidates,
  type NoShowEvaluation,
  type PromotionCandidate,
} from "@/lib/noShowStatus";

const now = "25/09/2026 10:00";

describe("noShowStatus", () => {
  describe("evaluateNoShow", () => {
    it("already No-show is not re-marked", () => {
      const result = evaluateNoShow({ interviewStatus: "No-show", now });
      expect(result.shouldMarkNoShow).toBe(false);
      expect(result.reason).toBe("already_no_show");
    });

    it("missed deadline marks No-show", () => {
      const result = evaluateNoShow({
        interviewStatus: "Waitlist",
        deadlineAt: "25/09/2026 09:00",
        submittedAt: null,
        now,
      });
      expect(result.shouldMarkNoShow).toBe(true);
      expect(result.reason).toBe("missed_deadline");
    });

    it("submitted before deadline is not No-show", () => {
      const result = evaluateNoShow({
        interviewStatus: "Waitlist",
        deadlineAt: "25/09/2026 11:00",
        submittedAt: "25/09/2026 09:30",
        now,
      });
      expect(result.shouldMarkNoShow).toBe(false);
      expect(result.reason).toBe("not_applicable");
    });

    it("no deadline is not applicable", () => {
      const result = evaluateNoShow({ interviewStatus: "Waitlist", now });
      expect(result.shouldMarkNoShow).toBe(false);
      expect(result.reason).toBe("not_applicable");
    });

    it("terminal Approved is not re-marked even after deadline", () => {
      const result = evaluateNoShow({
        interviewStatus: "Approved",
        deadlineAt: "25/09/2026 09:00",
        now,
      });
      expect(result.shouldMarkNoShow).toBe(false);
    });
  });

  describe("canPromoteToApproved", () => {
    it("allows when approved below capacity", () => {
      expect(canPromoteToApproved(3, 10)).toBe(true);
      expect(canPromoteToApproved(0, 10)).toBe(true);
    });

    it("blocks when at capacity", () => {
      expect(canPromoteToApproved(10, 10)).toBe(false);
      expect(canPromoteToApproved(11, 10)).toBe(false);
    });

    it("zero capacity blocks", () => {
      expect(canPromoteToApproved(0, 0)).toBe(false);
    });
  });

  describe("promotionCandidates", () => {
    it("sorts waitlist by timestamp ascending", () => {
      const list: PromotionCandidate[] = [
        { rowNumber: 3, name: "C", interviewStatus: "Waitlist", timestamp: "25/09/2026 09:30" },
        { rowNumber: 1, name: "A", interviewStatus: "Waitlist", timestamp: "25/09/2026 08:00" },
        { rowNumber: 2, name: "B", interviewStatus: "Waitlist", timestamp: "25/09/2026 09:00" },
      ];
      const ordered = promotionCandidates(list);
      expect(ordered.map((c) => c.name)).toEqual(["A", "B", "C"]);
    });

    it("returns empty for empty input", () => {
      expect(promotionCandidates([])).toEqual([]);
    });

    it("does not mutate the input array", () => {
      const list: PromotionCandidate[] = [
        { rowNumber: 2, name: "B", interviewStatus: "Waitlist", timestamp: "25/09/2026 09:00" },
        { rowNumber: 1, name: "A", interviewStatus: "Waitlist", timestamp: "25/09/2026 08:00" },
      ];
      const before = [...list];
      promotionCandidates(list);
      expect(list).toEqual(before);
    });
  });

  describe("normalizeNoShowStatus", () => {
    it("normalizes variants to No-show", () => {
      expect(normalizeNoShowStatus("no show")).toBe("No-show");
      expect(normalizeNoShowStatus("noshow")).toBe("No-show");
      expect(normalizeNoShowStatus("No-Show")).toBe("No-show");
      expect(normalizeNoShowStatus("NO SHOW")).toBe("No-show");
    });

    it("passes through unknown values trimmed", () => {
      expect(normalizeNoShowStatus("  Waitlist  ")).toBe("Waitlist");
    });

    it("returns empty string for empty input", () => {
      expect(normalizeNoShowStatus("")).toBe("");
    });
  });
});
