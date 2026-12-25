import { describe, expect, it } from "vitest";
import { computeReadReceipt, dmKey, normEmail, normEmails, normRoles, roleGroupMembersForKey, roleGroupTitle } from "./chat";

describe("chat helpers", () => {
  it("normalizes emails", () => {
    expect(normEmail(" A@B.COM ")).toBe("a@b.com");
    expect(normEmails(["A@B.com", "a@b.com", "", "x@y.com"]).sort()).toEqual(["a@b.com", "x@y.com"]);
  });

  it("normalizes roles", () => {
    expect(normRoles(["admin", "admin", "nope", "student", "instructor"]).sort()).toEqual(["admin", "instructor"]);
  });

  it("builds stable dm keys", () => {
    expect(dmKey("B@x.com", "a@x.com")).toBe("dm:a@x.com::b@x.com");
    expect(dmKey("a@x.com", "B@x.com")).toBe("dm:a@x.com::b@x.com");
  });

  it("maps role groups", () => {
    expect(roleGroupMembersForKey("role:coordination")).toEqual(["system_admin", "admin", "instructor", "coordinator"]);
    expect(roleGroupMembersForKey("role:instruction")).toEqual(["system_admin", "admin", "instructor"]);
    expect(roleGroupMembersForKey("role:admins")).toEqual(["system_admin", "admin"]);
    expect(roleGroupTitle("role:coordination")).toContain("Coordination");
  });
});


describe("computeReadReceipt", () => {
  const base = {
    mine: true,
    messageCreatedAt: "2026-01-01T10:00:00.000Z",
    senderEmail: "me@x.com",
    otherMemberEmails: ["a@x.com", "b@x.com"],
    readByEmail: {} as Record<string, string>,
  };

  it("returns null for others' messages", () => {
    expect(computeReadReceipt({ ...base, mine: false })).toBeNull();
  });

  it("shows sent when no one read", () => {
    expect(computeReadReceipt(base)?.title).toBe("Sent");
  });

  it("shows partial read", () => {
    expect(computeReadReceipt({ ...base, readByEmail: { "a@x.com": "2026-01-01T10:05:00.000Z" } })?.title).toBe("Read by 1");
  });

  it("shows read when all read", () => {
    expect(computeReadReceipt({
      ...base,
      readByEmail: { "a@x.com": "2026-01-01T10:05:00.000Z", "b@x.com": "2026-01-01T10:00:00.000Z" },
    })).toEqual({ text: "✓✓", tone: "read", title: "Read" });
  });
});
