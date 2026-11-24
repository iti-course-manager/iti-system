import { describe, expect, it } from "vitest";
import {
  detectQuickDimensions,
  parseTabFilterState,
  serializeTabFilterState,
  type QuickDimension,
} from "@/lib/dataManagerQuickFilter";

function dims(headers: string[]): Partial<Record<QuickDimension, number>> {
  return Object.fromEntries(detectQuickDimensions(headers).map((d) => [d.dimension, d.col]));
}

describe("detectQuickDimensions", () => {
  it("finds the four dimensions by header synonyms", () => {
    expect(
      dims(["Timestamp", "Course", "University", "Faculty of Engineering", "Interview"]),
    ).toEqual({ course: 1, university: 2, faculty: 3, status: 4 });
  });

  it("matches case-insensitively with surrounding whitespace", () => {
    expect(dims(["  COURSE ", "My University", "COLLEGE", "Final Status"])).toEqual({
      course: 0,
      university: 1,
      faculty: 2,
      status: 3,
    });
  });

  it("omits dimensions with no matching column", () => {
    expect(dims(["Name", "Phone"])).toEqual({});
    expect(dims(["Course", "Phone"])).toEqual({ course: 0 });
  });

  it("never assigns one column to two dimensions", () => {
    // "Status" matches status first (dimension order); nothing else may claim it.
    const found = detectQuickDimensions(["Status", "Interview"]);
    expect(found.filter((d) => d.col === 0)).toHaveLength(1);
    expect(found.find((d) => d.dimension === "status")?.col).toBe(0);
  });

  it("prefers the first matching column per dimension", () => {
    expect(dims(["University A", "University B"]).university).toBe(0);
  });
});

describe("tab filter state round-trip", () => {
  it("serializes and parses back filters plus search", () => {
    const state = {
      filters: [
        { col: 1, op: "in" as const, value: "", values: ["Cairo Univ"] },
        { col: 4, op: "contains" as const, value: "pass" },
      ],
      rowQuery: "ahmed",
    };
    expect(parseTabFilterState(serializeTabFilterState(state))).toEqual(state);
  });

  it("rejects corrupt or wrong-shaped payloads", () => {
    expect(parseTabFilterState("not-json{{{")).toBeNull();
    expect(parseTabFilterState('{"filters":"nope"}')).toBeNull();
    expect(parseTabFilterState('{"filters":[],"rowQuery":5}')).toBeNull();
  });

  it("drops malformed entries but keeps the valid ones", () => {
    const parsed = parseTabFilterState(
      '{"filters":[{"col":"x","op":"contains","value":"a"},{"col":2,"op":"contains","value":"b"}],"rowQuery":""}',
    );
    expect(parsed?.filters).toEqual([{ col: 2, op: "contains", value: "b" }]);
  });

  it("drops unknown ops but keeps the valid entries", () => {
    const parsed = parseTabFilterState(
      '{"filters":[{"col":1,"op":"nope","value":"a"},{"col":2,"op":"contains","value":"b"}],"rowQuery":""}',
    );
    expect(parsed?.filters).toEqual([{ col: 2, op: "contains", value: "b" }]);
  });
});
