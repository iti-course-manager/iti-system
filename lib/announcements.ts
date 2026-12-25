/**
 * Announcements: pure types/helpers (import-clean).
 */

import type { UserRole } from "@/lib/types";

export type AnnouncementAudience = {
  audienceAll: boolean;
  roles: UserRole[];
  emails: string[]; // normalized lowercase
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  createdByEmail: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  expiresAt: string;
  archivedAt: string;
  audience: AnnouncementAudience;
};

export type AnnouncementRead = {
  announcementId: string;
  email: string;
  readAt: string;
};

export const ANNOUNCEMENTS_TAB = "Announcements";
export const ANNOUNCEMENT_READS_TAB = "AnnouncementReads";

export const ANNOUNCEMENT_HEADERS = [
  "Id",
  "Title",
  "Body",
  "CreatedByEmail",
  "CreatedByName",
  "CreatedAt",
  "UpdatedAt",
  "Pinned",
  "ExpiresAt",
  "ArchivedAt",
  "AudienceAll",
  "AudienceRolesJSON",
  "AudienceEmailsJSON",
] as const;

export const ANNOUNCEMENT_READ_HEADERS = ["AnnouncementId", "Email", "ReadAt"] as const;

export function normalizeEmail(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

export function normalizeRoles(values: unknown): UserRole[] {
  const allowed = new Set<UserRole>(["system_admin", "admin", "instructor", "coordinator"]);
  const arr = Array.isArray(values) ? values : [];
  return [...new Set(arr.map((v) => String(v).trim() as UserRole).filter((r) => allowed.has(r)))];
}

export function normalizeEmails(values: unknown): string[] {
  const arr = Array.isArray(values) ? values : String(values || "").split(",");
  return [...new Set(arr.map(normalizeEmail).filter(Boolean))];
}

export function isAnnouncementExpired(a: Pick<Announcement, "expiresAt">, now = Date.now()): boolean {
  if (!a.expiresAt) return false;
  const t = new Date(a.expiresAt).getTime();
  return Number.isFinite(t) && t <= now;
}

export function canSeeAnnouncement(a: Announcement, user: { email: string; role: UserRole }): boolean {
  if (a.archivedAt) return false;
  if (isAnnouncementExpired(a)) return false;
  if (a.audience.audienceAll) return true;
  if (a.audience.roles.includes(user.role)) return true;
  const email = normalizeEmail(user.email);
  return email ? a.audience.emails.includes(email) : false;
}

export function parseAnnouncementRow(row: string[]): Announcement | null {
  const id = String(row[0] || "").trim();
  const title = String(row[1] || "").trim();
  if (!id || !title) return null;
  let roles: UserRole[] = [];
  let emails: string[] = [];
  try { roles = normalizeRoles(JSON.parse(String(row[11] || "[]"))); } catch { roles = normalizeRoles(String(row[11] || "").split(",")); }
  try { emails = normalizeEmails(JSON.parse(String(row[12] || "[]"))); } catch { emails = normalizeEmails(String(row[12] || "")); }
  return {
    id,
    title,
    body: String(row[2] || ""),
    createdByEmail: normalizeEmail(row[3]),
    createdByName: String(row[4] || ""),
    createdAt: String(row[5] || ""),
    updatedAt: String(row[6] || ""),
    pinned: String(row[7] || "").toLowerCase() === "true",
    expiresAt: String(row[8] || ""),
    archivedAt: String(row[9] || ""),
    audience: {
      audienceAll: String(row[10] || "").toLowerCase() === "true",
      roles,
      emails,
    },
  };
}

export function serializeAnnouncement(a: Announcement): string[] {
  return [
    a.id,
    a.title,
    a.body,
    a.createdByEmail,
    a.createdByName,
    a.createdAt,
    a.updatedAt,
    String(a.pinned),
    a.expiresAt,
    a.archivedAt,
    String(a.audience.audienceAll),
    JSON.stringify(a.audience.roles),
    JSON.stringify(a.audience.emails),
  ];
}

export function parseAnnouncementReadRow(row: string[]): AnnouncementRead | null {
  const announcementId = String(row[0] || "").trim();
  const email = normalizeEmail(row[1]);
  if (!announcementId || !email) return null;
  return { announcementId, email, readAt: String(row[2] || "") };
}
