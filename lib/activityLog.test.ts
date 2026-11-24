import { describe, expect, it } from "vitest";
import {
  ACTIVITY_HEADERS,
  describeActivity,
  isActivityAction,
  parseActivityRows,
  serializeActivityEntry,
  type ActivityEntry,
} from "@/lib/activityLog";

describe("parseActivityRows", () => {
  it("parses data rows and drops the header", () => {
    const rows = [
      ACTIVITY_HEADERS,
      ["2026-10-08T10:00:00.000Z", "admin@iti.local", "finalize", "R1", "12 students"],
    ];
    expect(parseActivityRows(rows)).toEqual([
      {
        at: "2026-10-08T10:00:00.000Z",
        actor: "admin@iti.local",
        action: "finalize",
        round: "R1",
        detail: "12 students",
      },
    ]);
  });

  it("drops rows with missing timestamps or unknown actions", () => {
    const rows = [
      ACTIVITY_HEADERS,
      ["", "a@x", "finalize", "R1", ""],
      ["2026-10-08T10:00:00.000Z", "a@x", "nuke-everything", "R1", ""],
    ];
    expect(parseActivityRows(rows)).toEqual([]);
  });

  it("returns empty for header-only sheets", () => {
    expect(parseActivityRows([ACTIVITY_HEADERS])).toEqual([]);
  });
});

describe("serializeActivityEntry", () => {
  it("round-trips through the parser", () => {
    const entry: ActivityEntry = {
      at: "2026-10-08T10:00:00.000Z",
      actor: "a@x",
      action: "kick",
      round: "R2",
      detail: "010…",
    };
    const parsed = parseActivityRows([ACTIVITY_HEADERS, serializeActivityEntry(entry)]);
    expect(parsed).toEqual([entry]);
  });
});

describe("describeActivity", () => {
  it("writes a human sentence per action", () => {
    const base: ActivityEntry = { at: "t", actor: "a@x", action: "finalize", round: "R1", detail: "" };
    expect(describeActivity(base)).toContain("finalized");
    expect(describeActivity({ ...base, action: "unfinalize" })).toContain("reopened");
    expect(describeActivity({ ...base, action: "allocate" })).toContain("allocated");
    expect(describeActivity({ ...base, action: "kick" })).toContain("removed");
    expect(describeActivity({ ...base, action: "interview-status", round: "" })).toContain("interview");
  });

  it("falls back to Someone for blank actors", () => {
    expect(
      describeActivity({ at: "t", actor: "", action: "finalize", round: "R1", detail: "" }),
    ).toContain("Someone");
  });
});

describe("isActivityAction", () => {
  it("accepts the five tracked actions only", () => {
    expect(isActivityAction("finalize")).toBe(true);
    expect(isActivityAction("delete")).toBe(false);
  });
});
