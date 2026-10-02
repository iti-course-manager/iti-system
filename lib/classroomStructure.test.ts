import { describe, expect, it } from "vitest";
import {
  dayCount,
  dayInsertIndex,
  highestNumberedIndex,
  maxColumnNumber,
  MIN_DAYS,
  MIN_TASKS,
  nextDayName,
  nextTaskName,
  numberedColumns,
  taskCount,
  taskInsertIndex,
} from "@/lib/classroomStructure";

// Strict layout: [...14 base, Day 1, Task 1, Bonus, Project, Quiz]
const strictHeaders = (extra: string[] = []) => {
  const base = Array.from({ length: 14 }, (_, i) => `col${i}`);
  return [...base, "Day 1", "Task 1", "Bonus", "Project", "Quiz", ...extra].map((h) =>
    h.toLowerCase().trim(),
  );
};

// Legacy layout: 5 days, 3 tasks, Project/Quiz/Bonus order
const legacyHeaders = () => {
  const base = Array.from({ length: 14 }, (_, i) => `col${i}`);
  return [
    ...base,
    "Day 1", "Day 2", "Day 3", "Day 4", "Day 5",
    "Task 1", "Task 2", "Task 3",
    "Project Grade", "Quiz Grade", "Bonus Points",
  ].map((h) => h.toLowerCase().trim());
};

describe("numberedColumns / maxColumnNumber", () => {
  it("finds numbered Day/Task columns with absolute indices", () => {
    expect(numberedColumns(legacyHeaders(), "day")).toEqual([
      { index: 14, num: 1 },
      { index: 15, num: 2 },
      { index: 16, num: 3 },
      { index: 17, num: 4 },
      { index: 18, num: 5 },
    ]);
    expect(numberedColumns(legacyHeaders(), "task")).toEqual([
      { index: 19, num: 1 },
      { index: 20, num: 2 },
      { index: 21, num: 3 },
    ]);
  });

  it("ignores non-numbered lookalikes", () => {
    const headers = ["day", "tasks", "task total", "day off", "Task 2"].map((h) =>
      h.toLowerCase().trim(),
    );
    expect(numberedColumns(headers, "day")).toEqual([]);
    expect(numberedColumns(headers, "task")).toEqual([{ index: 4, num: 2 }]);
  });

  it("maxColumnNumber returns 0 when none exist", () => {
    expect(maxColumnNumber([])).toBe(0);
    expect(maxColumnNumber(numberedColumns(strictHeaders(), "task"))).toBe(1);
  });
});

describe("naming", () => {
  it("names the next column as max + 1", () => {
    expect(nextTaskName(legacyHeaders())).toBe("Task 4");
    expect(nextDayName(legacyHeaders())).toBe("Day 6");
    expect(nextTaskName(strictHeaders())).toBe("Task 2");
  });

  it("defaults to 1 when none exist", () => {
    expect(nextTaskName(strictHeaders().filter((h) => h !== "task 1"))).toBe("Task 1");
  });
});

describe("insert positions", () => {
  it("inserts tasks at the first permanent column, pushing grades right", () => {
    // Strict: Bonus lives at 16 -> insert at 16, block stays contiguous
    expect(taskInsertIndex(strictHeaders(), 14, 1, 1)).toBe(16);
    // Legacy: Project Grade lives at 22
    expect(taskInsertIndex(legacyHeaders(), 14, 5, 3)).toBe(22);
  });

  it("keeps the dynamic block contiguous after insert", () => {
    // Simulate: insert Task 2 into a strict room, then verify the reader's
    // positional assumption (tasks start at start+days) still holds.
    const headers = strictHeaders();
    const at = taskInsertIndex(headers, 14, 1, 1);
    const after = [...headers.slice(0, at), "task 2", ...headers.slice(at)];
    expect(after[14]).toBe("day 1");
    expect(after[15]).toBe("task 1");
    expect(after[16]).toBe("task 2");
    expect(after[17]).toBe("bonus");
    // Reader contiguity: start + days + i lands on Task i
    expect(after[14 + 1 + 0]).toBe("task 1");
    expect(after[14 + 1 + 1]).toBe("task 2");
  });

  it("falls back to end-of-tasks when no Project anchor exists", () => {
    const headers = strictHeaders().filter((h) => !h.includes("project") && !h.includes("quiz") && !h.includes("bonus"));
    expect(taskInsertIndex(headers, 14, 1, 1)).toBe(16);
  });

  it("appends days after the last day", () => {
    expect(dayInsertIndex(legacyHeaders(), 14, 5)).toBe(19);
    expect(dayInsertIndex(strictHeaders(), 14, 1)).toBe(15);
  });
});

describe("deletion targets", () => {
  it("targets the highest-numbered column", () => {
    expect(highestNumberedIndex(legacyHeaders(), "task")).toBe(21);
    expect(highestNumberedIndex(legacyHeaders(), "day")).toBe(18);
  });

  it("returns -1 when nothing matches", () => {
    const headers = strictHeaders().filter((h) => !h.startsWith("task "));
    expect(highestNumberedIndex(headers, "task")).toBe(-1);
  });
});

describe("boundaries", () => {
  it("enforces at least one day and one task", () => {
    expect(MIN_DAYS).toBe(1);
    expect(MIN_TASKS).toBe(1);
    expect(dayCount(strictHeaders())).toBe(1);
    expect(taskCount(strictHeaders())).toBe(1);
    expect(dayCount(legacyHeaders())).toBe(5);
    expect(taskCount(legacyHeaders())).toBe(3);
  });
});
