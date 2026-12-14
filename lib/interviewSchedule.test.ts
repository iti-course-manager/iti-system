import { describe, expect, it } from "vitest";
import {
  computeFillRate,
  evaluateSlotCapacity,
  formatSlotLabel,
  isSlotFull,
  remainingSeats,
  slotOverlaps,
  type InterviewSlot,
} from "@/lib/interviewSchedule";

const config = { courseCapacity: 30, roundCapacity: 15 };

const baseSlot = (overrides: Partial<InterviewSlot> = {}): InterviewSlot => ({
  id: "s1",
  course: "Python",
  roundName: "R1",
  startDateTime: "25/09/2026 09:00",
  endDateTime: "25/09/2026 11:00",
  capacity: 10,
  bookedCount: 0,
  status: "open",
  ...overrides,
});

describe("interviewSchedule", () => {
  describe("evaluateSlotCapacity", () => {
    it("allows when course and round have room and no overlap", () => {
      const result = evaluateSlotCapacity({
        slot: baseSlot(),
        config,
        courseCount: 5,
        roundCount: 3,
        otherSlots: [],
      });
      expect(result.allowed).toBe(true);
    });

    it("blocks when round is full", () => {
      const result = evaluateSlotCapacity({
        slot: baseSlot(),
        config,
        courseCount: 5,
        roundCount: 15,
        otherSlots: [],
      });
      expect(result.allowed).toBe(false);
      if (!result.allowed) expect(result.reason).toBe("round_full");
    });

    it("blocks when course is full", () => {
      const result = evaluateSlotCapacity({
        slot: baseSlot({ course: "Python" }),
        config,
        courseCount: 30,
        roundCount: 3,
        otherSlots: [],
      });
      expect(result.allowed).toBe(false);
      if (!result.allowed) expect(result.reason).toBe("course_full");
    });

    it("blocks when the slot overlaps another slot", () => {
      const other = baseSlot({
        id: "s2",
        startDateTime: "25/09/2026 09:30",
        endDateTime: "25/09/2026 10:30",
      });
      const result = evaluateSlotCapacity({
        slot: baseSlot(),
        config,
        courseCount: 5,
        roundCount: 3,
        otherSlots: [other],
      });
      expect(result.allowed).toBe(false);
      if (!result.allowed) expect(result.reason).toBe("overlap");
    });

    it("blocks invalid times (end before start)", () => {
      const result = evaluateSlotCapacity({
        slot: baseSlot({
          startDateTime: "25/09/2026 11:00",
          endDateTime: "25/09/2026 09:00",
        }),
        config,
        courseCount: 5,
        roundCount: 3,
        otherSlots: [],
      });
      expect(result.allowed).toBe(false);
      if (!result.allowed) expect(result.reason).toBe("invalid_times");
    });

    it("does not treat the same slot as an overlap with itself", () => {
      const slot = baseSlot();
      const result = evaluateSlotCapacity({
        slot,
        config,
        courseCount: 5,
        roundCount: 3,
        otherSlots: [slot],
      });
      expect(result.allowed).toBe(true);
    });

    it("allows a non-overlapping same-day slot", () => {
      const other = baseSlot({
        id: "s2",
        startDateTime: "25/09/2026 13:00",
        endDateTime: "25/09/2026 15:00",
      });
      const result = evaluateSlotCapacity({
        slot: baseSlot(),
        config,
        courseCount: 5,
        roundCount: 3,
        otherSlots: [other],
      });
      expect(result.allowed).toBe(true);
    });

    it("treats touching boundaries as non-overlap", () => {
      const other = baseSlot({
        id: "s2",
        startDateTime: "25/09/2026 11:00",
        endDateTime: "25/09/2026 13:00",
      });
      const result = evaluateSlotCapacity({
        slot: baseSlot(),
        config,
        courseCount: 5,
        roundCount: 3,
        otherSlots: [other],
      });
      expect(result.allowed).toBe(true);
    });
  });

  describe("computeFillRate", () => {
    it("zero booked is 0%", () => {
      const f = computeFillRate(0, 10);
      expect(f.rate).toBe(0);
      expect(f.pct).toBe("0%");
      expect(f.label).toBe("0 / 10 seats");
      expect(f.remaining).toBe(10);
    });

    it("half booked is 50%", () => {
      const f = computeFillRate(5, 10);
      expect(f.rate).toBe(0.5);
      expect(f.pct).toBe("50%");
      expect(f.label).toBe("5 / 10 seats");
      expect(f.remaining).toBe(5);
    });

    it("full is 100%", () => {
      const f = computeFillRate(10, 10);
      expect(f.rate).toBe(1);
      expect(f.pct).toBe("100%");
      expect(f.label).toBe("10 / 10 seats");
      expect(f.remaining).toBe(0);
    });

    it("over-capacity clamps to 100%", () => {
      const f = computeFillRate(12, 10);
      expect(f.rate).toBe(1);
      expect(f.pct).toBe("100%");
      expect(f.remaining).toBe(0);
    });

    it("zero capacity avoids division by zero", () => {
      const f = computeFillRate(0, 0);
      expect(f.rate).toBe(0);
      expect(f.pct).toBe("0%");
      expect(f.remaining).toBe(0);
    });
  });

  describe("isSlotFull / remainingSeats", () => {
    it("isSlotFull true when booked >= capacity", () => {
      expect(isSlotFull(baseSlot({ bookedCount: 10, capacity: 10 }))).toBe(true);
      expect(isSlotFull(baseSlot({ bookedCount: 11, capacity: 10 }))).toBe(true);
    });

    it("isSlotFull false when seats remain", () => {
      expect(isSlotFull(baseSlot({ bookedCount: 9, capacity: 10 }))).toBe(false);
    });

    it("remainingSeats is capacity - booked, floored at 0", () => {
      expect(remainingSeats(baseSlot({ bookedCount: 3, capacity: 10 }))).toBe(7);
      expect(remainingSeats(baseSlot({ bookedCount: 12, capacity: 10 }))).toBe(0);
    });
  });

  describe("slotOverlaps", () => {
    it("detects overlapping intervals", () => {
      const a = baseSlot({
        startDateTime: "25/09/2026 09:00",
        endDateTime: "25/09/2026 11:00",
      });
      const b = baseSlot({
        id: "x",
        startDateTime: "25/09/2026 10:00",
        endDateTime: "25/09/2026 12:00",
      });
      expect(slotOverlaps(a, b)).toBe(true);
    });

    it("does not detect non-overlapping intervals", () => {
      const a = baseSlot({
        startDateTime: "25/09/2026 09:00",
        endDateTime: "25/09/2026 11:00",
      });
      const b = baseSlot({
        id: "x",
        startDateTime: "25/09/2026 11:00",
        endDateTime: "25/09/2026 13:00",
      });
      expect(slotOverlaps(a, b)).toBe(false);
    });
  });

  describe("formatSlotLabel", () => {
    it("renders course, round, date range, and fill", () => {
      const slot = baseSlot({ bookedCount: 4, capacity: 10 });
      const label = formatSlotLabel(slot);
      expect(label).toContain("Python");
      expect(label).toContain("R1");
      expect(label).toContain("25/09/2026");
      expect(label).toContain("4 / 10");
    });
  });
});
