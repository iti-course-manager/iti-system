import { randomUUID } from "node:crypto";
import { getCollection, saveDb } from "@/lib/db";
import type { NotificationFeedItem, NotificationKind } from "@/lib/notificationFeed";

function normEmail(v: unknown) { return String(v || "").toLowerCase().trim(); }

function fromDb(d: Record<string, unknown>): NotificationFeedItem {
  return {
    id: String(d.id || ""),
    userEmail: normEmail(d.userEmail),
    kind: (String(d.kind || "announcement") as NotificationKind),
    title: String(d.title || ""),
    body: String(d.body || ""),
    href: String(d.href || ""),
    isRead: Boolean(d.isRead),
    createdAt: String(d.createdAt || ""),
    meta: (d.meta && typeof d.meta === "object") ? (d.meta as Record<string, string>) : undefined,
  };
}

export async function createNotificationsForUsers(input: {
  userEmails: string[];
  kind: NotificationKind;
  title: string;
  body: string;
  href: string;
  meta?: Record<string, string>;
  dedupeKey?: string;
  dedupeWindowMs?: number;
}) {
  const emails = [...new Set(input.userEmails.map(normEmail).filter(Boolean))];
  if (emails.length === 0) return { created: 0 };
  const col = await getCollection("notifications");
  const now = new Date().toISOString();
  const nowMs = Date.now();
  const windowMs = Math.max(0, Number(input.dedupeWindowMs || 0));
  let created = 0;
  for (const email of emails) {
    if (windowMs > 0 && input.dedupeKey) {
      const existing = (col.find() as Record<string, unknown>[]).find((d) =>
        normEmail(d.userEmail) === email &&
        !Boolean(d.isRead) &&
        String((d.meta as Record<string, unknown> | undefined)?.dedupeKey || "") === input.dedupeKey &&
        (nowMs - new Date(String(d.createdAt || 0)).getTime()) <= windowMs
      );
      if (existing) {
        Object.assign(existing, {
          title: input.title.slice(0, 160),
          body: input.body.slice(0, 500),
          href: input.href,
          createdAt: now,
          meta: { ...(existing.meta as object || {}), ...(input.meta || {}), dedupeKey: input.dedupeKey },
        });
        continue;
      }
    }
    col.insert({
      id: randomUUID(),
      userEmail: email,
      kind: input.kind,
      title: input.title.slice(0, 160),
      body: input.body.slice(0, 500),
      href: input.href,
      isRead: false,
      createdAt: now,
      meta: { ...(input.meta || {}), ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}) },
    } as unknown as Record<string, unknown>);
    created++;
  }
  await saveDb();
  return { created };
}

export async function listNotificationsForUser(email: string, limit = 60): Promise<NotificationFeedItem[]> {
  const e = normEmail(email);
  if (!e) return [];
  const col = await getCollection("notifications");
  return (col.find({ userEmail: e } as object) as Record<string, unknown>[])
    .map(fromDb)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function getUnreadNotificationCount(email: string): Promise<number> {
  const e = normEmail(email);
  if (!e) return 0;
  const col = await getCollection("notifications");
  const rows = (col.find({ userEmail: e } as object) as Record<string, unknown>[]);
  let n = 0;
  for (const r of rows) if (!r.isRead) n++;
  return n;
}

export async function markNotificationsRead(email: string, ids?: string[]) {
  const e = normEmail(email);
  if (!e) return;
  const col = await getCollection("notifications");
  const set = ids && ids.length > 0 ? new Set(ids) : null;
  const docs = (col.find({ userEmail: e } as object) as Record<string, unknown>[]).filter((d) => (set ? set.has(String(d.id||"")) : true) && !d.isRead);
  for (const d of docs) Object.assign(d, { isRead: true });
  if (docs.length > 0) await saveDb();
}
