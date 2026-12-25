import { describe, expect, it } from "vitest";
import { canSeeAnnouncement, isAnnouncementExpired, normalizeEmails, normalizeRoles } from "./announcements";
import type { Announcement } from "./announcements";

const base: Announcement = {
  id: "a1",
  title: "t",
  body: "b",
  createdByEmail: "admin@x.com",
  createdByName: "Admin",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  expiresAt: "",
  archivedAt: "",
  pinned: false,
  audience: { audienceAll: false, roles: [], emails: [] },
};

describe("announcements helpers", () => {
  it("normalizes roles/emails", () => {
    expect(normalizeRoles(["admin", "admin", "bad"]).sort()).toEqual(["admin"]);
    expect(normalizeEmails(["A@X.com", "a@x.com", ""]).sort()).toEqual(["a@x.com"]);
  });

  it("checks visibility", () => {
    expect(canSeeAnnouncement({ ...base, audience: { ...base.audience, audienceAll: true } }, { email: "u@x.com", role: "coordinator" })).toBe(true);
    expect(canSeeAnnouncement({ ...base, audience: { ...base.audience, roles: ["admin"] } }, { email: "u@x.com", role: "admin" })).toBe(true);
    expect(canSeeAnnouncement({ ...base, audience: { ...base.audience, emails: ["u@x.com"] } }, { email: "U@X.com", role: "coordinator" })).toBe(true);
    expect(canSeeAnnouncement(base, { email: "u@x.com", role: "coordinator" })).toBe(false);
  });

  it("checks expiry", () => {
    expect(isAnnouncementExpired({ expiresAt: "2026-01-01T00:00:00.000Z" }, Date.parse("2026-01-02T00:00:00.000Z"))).toBe(true);
    expect(isAnnouncementExpired({ expiresAt: "2026-01-03T00:00:00.000Z" }, Date.parse("2026-01-02T00:00:00.000Z"))).toBe(false);
  });
});
