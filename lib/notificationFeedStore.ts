import { randomUUID } from "node:crypto";
import { getCollection, saveDb } from "@/lib/db";
import { deleteDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import type { NotificationFeedItem, NotificationKind, NotificationPrefs } from "@/lib/notificationFeed";
import { NOTIFICATION_KINDS } from "@/lib/notificationFeed";

function normEmail(v: unknown) { return String(v || "").toLowerCase().trim(); }
const RETENTION_DAYS = 30;
const MAX_PER_USER = 200;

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

function normalizeKinds(kinds: unknown): NotificationKind[] {
  const arr = Array.isArray(kinds) ? kinds : [];
  const set = new Set<NotificationKind>();
  for (const k of arr) {
    const v = String(k || "") as NotificationKind;
    if ((NOTIFICATION_KINDS as string[]).includes(v)) set.add(v);
  }
  return [...set];
}

export async function getNotificationPrefsForUser(email: string): Promise<NotificationPrefs> {
  const e = normEmail(email);
  if (pgDocumentsEnabled()) {
    const doc = (await listDocuments("notification_prefs")).find((d) => normEmail(d.userEmail) === e);
    if (!doc) return { userEmail: e, mutedKinds: [], updatedAt: "" };
    return { userEmail: e, mutedKinds: normalizeKinds(doc.mutedKinds), updatedAt: String(doc.updatedAt || "") };
  }
  const col = await getCollection("notification_prefs");
  const doc = (col.find({ userEmail: e } as object) as Record<string, unknown>[])[0];
  if (!doc) return { userEmail: e, mutedKinds: [], updatedAt: "" };
  return { userEmail: e, mutedKinds: normalizeKinds(doc.mutedKinds), updatedAt: String(doc.updatedAt || "") };
}

export async function setNotificationPrefsForUser(email: string, mutedKinds: unknown): Promise<NotificationPrefs> {
  const e = normEmail(email);
  const prefs: NotificationPrefs = { userEmail: e, mutedKinds: normalizeKinds(mutedKinds), updatedAt: new Date().toISOString() };
  if (pgDocumentsEnabled()) {
    await upsertDocument("notification_prefs", e, prefs as unknown as Record<string, unknown>);
    return prefs;
  }
  const col = await getCollection("notification_prefs");
  const existing = (col.find({ userEmail: e } as object) as Record<string, unknown>[])[0];
  if (existing) Object.assign(existing, prefs); else col.insert(prefs as unknown as Record<string, unknown>);
  await saveDb();
  return prefs;
}

async function pruneForUser(email: string) {
  const e = normEmail(email);
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  if (pgDocumentsEnabled()) {
    const rows = (await listDocuments("notifications")).filter((d) => normEmail(d.userEmail) === e).map(fromDb).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    const keep = new Set(rows.filter((r, idx) => idx < MAX_PER_USER && new Date(r.createdAt || 0).getTime() >= cutoff).map((r)=>r.id));
    const toRemove = rows.filter((r) => !keep.has(r.id));
    for (const r of toRemove) await deleteDocument("notifications", r.id);
    return;
  }
  const col = await getCollection("notifications");
  const rows = (col.find({ userEmail: e } as object) as Record<string, unknown>[]).map(fromDb).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const keep = new Set(rows.filter((r, idx) => idx < MAX_PER_USER && new Date(r.createdAt || 0).getTime() >= cutoff).map((r)=>r.id));
  const toRemove = rows.filter((r) => !keep.has(r.id));
  if (toRemove.length === 0) return;
  for (const r of toRemove) {
    const doc = (col.find({ id: r.id } as object) as Record<string, unknown>[])[0];
    if (doc) col.remove(doc);
  }
  await saveDb();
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
  const now = new Date().toISOString();
  const nowMs = Date.now();
  const windowMs = Math.max(0, Number(input.dedupeWindowMs || 0));
  let created = 0;

  if (pgDocumentsEnabled()) {
    const [allNotifs, allPrefs] = await Promise.all([listDocuments("notifications"), listDocuments("notification_prefs")]);
    for (const email of emails) {
      const prefDoc = allPrefs.find((d) => normEmail(d.userEmail) === email);
      const muted = normalizeKinds(prefDoc?.mutedKinds);
      if (muted.includes(input.kind)) continue;

      if (windowMs > 0 && input.dedupeKey) {
        const existing = allNotifs.find((d) =>
          normEmail(d.userEmail) === email &&
          !Boolean(d.isRead) &&
          String((d.meta as Record<string, unknown> | undefined)?.dedupeKey || "") === input.dedupeKey &&
          (nowMs - new Date(String(d.createdAt || 0)).getTime()) <= windowMs
        );
        if (existing) {
          await upsertDocument("notifications", String(existing.id), {
            ...existing,
            title: input.title.slice(0, 160),
            body: input.body.slice(0, 500),
            href: input.href,
            createdAt: now,
            meta: { ...((existing.meta as object) || {}), ...(input.meta || {}), dedupeKey: input.dedupeKey },
          });
          continue;
        }
      }
      const doc = {
        id: randomUUID(),
        userEmail: email,
        kind: input.kind,
        title: input.title.slice(0, 160),
        body: input.body.slice(0, 500),
        href: input.href,
        isRead: false,
        createdAt: now,
        meta: { ...(input.meta || {}), ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}) },
      } as unknown as Record<string, unknown>;
      await upsertDocument("notifications", String(doc.id), doc);
      allNotifs.push(doc);
      created++;
    }
  } else {
    const col = await getCollection("notifications");
    const prefsCol = await getCollection("notification_prefs");
    for (const email of emails) {
      const prefDoc = (prefsCol.find({ userEmail: email } as object) as Record<string, unknown>[])[0];
      const muted = normalizeKinds(prefDoc?.mutedKinds);
      if (muted.includes(input.kind)) continue;

      if (windowMs > 0 && input.dedupeKey) {
        const existing = (col.find({ userEmail: email } as object) as Record<string, unknown>[]).find((d) =>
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
  }
  // best-effort retention for recipients
  for (const email of emails) { try { await pruneForUser(email); } catch {} }
  return { created };
}

export async function listNotificationsForUser(email: string, limit = 60): Promise<NotificationFeedItem[]> {
  const e = normEmail(email);
  if (!e) return [];
  try { await pruneForUser(e); } catch {}
  if (pgDocumentsEnabled()) {
    return (await listDocuments("notifications"))
      .filter((d) => normEmail(d.userEmail) === e)
      .map(fromDb)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }
  const col = await getCollection("notifications");
  return (col.find({ userEmail: e } as object) as Record<string, unknown>[])
    .map(fromDb)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function getUnreadNotificationCount(email: string): Promise<number> {
  const e = normEmail(email);
  if (!e) return 0;
  if (pgDocumentsEnabled()) {
    const rows = (await listDocuments("notifications")).filter((d) => normEmail(d.userEmail) === e);
    let n = 0;
    for (const r of rows) if (!r.isRead) n++;
    return n;
  }
  const col = await getCollection("notifications");
  const rows = (col.find({ userEmail: e } as object) as Record<string, unknown>[]);
  let n = 0;
  for (const r of rows) if (!r.isRead) n++;
  return n;
}

export async function markNotificationsRead(email: string, ids?: string[]) {
  const e = normEmail(email);
  if (!e) return;
  const set = ids && ids.length > 0 ? new Set(ids) : null;
  if (pgDocumentsEnabled()) {
    const docs = (await listDocuments("notifications")).filter((d) => normEmail(d.userEmail) === e && (set ? set.has(String(d.id||"")) : true) && !d.isRead);
    for (const d of docs) await upsertDocument("notifications", String(d.id), { ...d, isRead: true });
    return;
  }
  const col = await getCollection("notifications");
  const docs = (col.find({ userEmail: e } as object) as Record<string, unknown>[]).filter((d) => (set ? set.has(String(d.id||"")) : true) && !d.isRead);
  for (const d of docs) Object.assign(d, { isRead: true });
  if (docs.length > 0) await saveDb();
}
