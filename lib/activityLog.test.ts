import { describe, expect, it } from "vitest";
import {
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_HEADERS,
  describeActivity,
  filterActivityEntries,
  isActivityAction,
  parseActivityRows,
  sanitizeActivityMetadata,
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
    expect(describeActivity({ ...base, action: "login" })).toContain("signed in");
    expect(describeActivity({ ...base, action: "logout" })).toContain("signed out");
    expect(describeActivity({ ...base, action: "login-failed" })).toContain("failed");
    expect(describeActivity({ ...base, action: "download", detail: "report-pdf: R1" })).toContain("downloaded");
  });

  it("falls back to Someone for blank actors", () => {
    expect(
      describeActivity({ at: "t", actor: "", action: "finalize", round: "R1", detail: "" }),
    ).toContain("Someone");
  });
});

describe("isActivityAction", () => {
  it("accepts tracked actions only", () => {
    expect(isActivityAction("finalize")).toBe(true);
    expect(isActivityAction("login")).toBe(true);
    expect(isActivityAction("download")).toBe(true);
    expect(isActivityAction("delete")).toBe(false);
  });
});

describe("ACTIVITY_ACTION_LABELS", () => {
  it("labels every action", () => {
    expect(ACTIVITY_ACTION_LABELS.login).toBe("Signed in");
    expect(ACTIVITY_ACTION_LABELS.download).toBe("Downloaded");
    expect(ACTIVITY_ACTION_LABELS["login-failed"]).toBe("Failed sign-in");
  });
});

describe("filterActivityEntries", () => {
  const entries: ActivityEntry[] = [
    { at: "2026-12-20T10:00:00.000Z", actor: "sara@x.com", action: "login", round: "", detail: "Credentials sign-in" },
    { at: "2026-12-20T11:00:00.000Z", actor: "omar@x.com", action: "download", round: "", detail: "report-pdf: R1" },
    { at: "2026-12-19T09:00:00.000Z", actor: "sara@x.com", action: "finalize", round: "R1", detail: "12 students" },
    { at: "2026-12-18T09:00:00.000Z", actor: "nour@x.com", action: "logout", round: "", detail: "" },
  ];

  it("returns everything with an empty filter", () => {
    expect(filterActivityEntries(entries, {})).toHaveLength(4);
    expect(filterActivityEntries(entries, { action: "all" })).toHaveLength(4);
  });

  it("filters by action", () => {
    expect(filterActivityEntries(entries, { action: "login" }).map((e) => e.actor)).toEqual(["sara@x.com"]);
    expect(filterActivityEntries(entries, { action: "download" })).toHaveLength(1);
  });

  it("filters by free text across actor/action/round/detail", () => {
    expect(filterActivityEntries(entries, { query: "sara" })).toHaveLength(2);
    expect(filterActivityEntries(entries, { query: "r1" })).toHaveLength(2);
    expect(filterActivityEntries(entries, { query: "pdf" })).toHaveLength(1);
  });

  it("filters by inclusive date range", () => {
    expect(filterActivityEntries(entries, { from: "2026-12-20", to: "2026-12-20" })).toHaveLength(2);
    expect(filterActivityEntries(entries, { from: "2026-12-19" })).toHaveLength(3);
    expect(filterActivityEntries(entries, { to: "2026-12-18" })).toHaveLength(1);
  });

  it("combines action, text and date filters", () => {
    expect(
      filterActivityEntries(entries, { action: "login", query: "sara", from: "2026-12-20" }),
    ).toHaveLength(1);
  });
});

describe("structured audit metadata", () => {
  it("drops sensitive keys and non-scalars", () => {
    expect(
      sanitizeActivityMetadata({
        course: "Python",
        phone: "01001234567",
        password: "x",
        nested: { a: 1 },
        count: 3,
        ok: true,
      }),
    ).toEqual({ course: "Python", count: 3, ok: true });
  });

  it("round-trips object link + metadata through serialization", () => {
    const entry: ActivityEntry = {
      at: "2026-12-27T00:00:00.000Z",
      actor: "admin@iti.local",
      action: "appeal-decided",
      round: "",
      detail: "Appeal approved: retake granted",
      objectType: "exam_appeal",
      objectId: "appeal-1",
      metadata: { outcome: "retake", attemptId: "att-1" },
    };
    const row = serializeActivityEntry(entry);
    expect(row).toHaveLength(6);
    const parsed = parseActivityRows([ACTIVITY_HEADERS, row]);
    expect(parsed[0]).toMatchObject({
      objectType: "exam_appeal",
      objectId: "appeal-1",
      metadata: { outcome: "retake", attemptId: "att-1" },
    });
  });

  it("parses legacy 5-column rows without metadata", () => {
    const parsed = parseActivityRows([
      ACTIVITY_HEADERS,
      ["2026-12-27T00:00:00.000Z", "a@b.com", "login", "", "ok"],
    ]);
    expect(parsed[0]?.objectType).toBeUndefined();
    expect(parsed[0]?.metadata).toBeUndefined();
  });
});
