/**
 * Server-only chat store (DB-primary). Chat history is kept in DB (no hard deletes).
 * System admin can preview/download archived chats from the archive view.
 */
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { getCollection, saveDb } from "@/lib/db";
import { deleteDocument, getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { emitter } from "@/lib/emitter";
import { getMainSheetTabs, filterRoundTabs } from "@/lib/googleSheets";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getManualTasks } from "@/lib/manualTaskStore";
import { normalizeCourseName } from "@/lib/normalizeCourse";
import type { UserRole } from "@/lib/types";
import {
  dmKey, normEmail, normEmails, normRoles,
  roleGroupMembersForKey, roleGroupTitle,
  type ChatChannel, type ChatMessage, type ChatRead,
} from "@/lib/chat";

type SafeUser = { email: string; name: string; role: UserRole; assignedRounds: string[]; avatar: string };
type ChatReaction = { id: string; channelId: string; messageId: string; email: string; emoji: string; createdAt: string };

const ttl = 20_000;
let channelCache: { data: ChatChannel[]; ts: number } | null = null;
let msgCache: { data: ChatMessage[]; ts: number } | null = null;
let readCache: { data: ChatRead[]; ts: number } | null = null;
let reactionCache: { data: ChatReaction[]; ts: number } | null = null;
function invalidate() { channelCache = null; msgCache = null; readCache = null; reactionCache = null; }
export function invalidateChatCache() { invalidate(); }

function docToChannel(d: Record<string, unknown>): ChatChannel | null {
  const id = String(d.id || "").trim();
  const key = String(d.key || "").trim();
  const type = String(d.type || "").trim() as ChatChannel["type"];
  if (!id || !key || !type) return null;
  return {
    id, key, type,
    title: String(d.title || key),
    status: String(d.status || "active") === "hidden" ? "hidden" : "active",
    createdBy: normEmail(d.createdBy),
    createdAt: String(d.createdAt || ""),
    updatedAt: String(d.updatedAt || ""),
    course: String(d.course || ""),
    round: String(d.round || ""),
    taskId: String(d.taskId || ""),
    memberEmails: normEmails(d.memberEmails),
    memberRoles: normRoles(d.memberRoles),
  };
}
function docToMessage(d: Record<string, unknown>): ChatMessage | null {
  const id = String(d.id || "").trim();
  const channelId = String(d.channelId || "").trim();
  if (!id || !channelId) return null;
  return {
    id, channelId,
    senderEmail: normEmail(d.senderEmail),
    senderName: String(d.senderName || ""),
    senderRole: (String(d.senderRole || "") as UserRole | ""),
    body: String(d.body || ""),
    createdAt: String(d.createdAt || ""),
    editedAt: String(d.editedAt || ""),
    deletedAt: String(d.deletedAt || ""),
  };
}
function docToRead(d: Record<string, unknown>): ChatRead | null {
  const channelId = String(d.channelId || "").trim();
  const email = normEmail(d.email);
  if (!channelId || !email) return null;
  return { channelId, email, lastReadAt: String(d.lastReadAt || "") };
}

async function getChannelsFromDb(): Promise<ChatChannel[]> {
  try {
    if (pgDocumentsEnabled()) return (await listDocuments("chat_channels")).map(docToChannel).filter((x): x is ChatChannel => Boolean(x));
    const col = await getCollection("chat_channels");
    return (col.find() as Record<string, unknown>[]).map(docToChannel).filter((x): x is ChatChannel => Boolean(x));
  } catch { return []; }
}
async function getMessagesFromDb(): Promise<ChatMessage[]> {
  try {
    if (pgDocumentsEnabled()) return (await listDocuments("chat_messages")).map(docToMessage).filter((x): x is ChatMessage => Boolean(x));
    const col = await getCollection("chat_messages");
    return (col.find() as Record<string, unknown>[]).map(docToMessage).filter((x): x is ChatMessage => Boolean(x));
  } catch { return []; }
}
async function getReadsFromDb(): Promise<ChatRead[]> {
  try {
    if (pgDocumentsEnabled()) return (await listDocuments("chat_reads")).map(docToRead).filter((x): x is ChatRead => Boolean(x));
    const col = await getCollection("chat_reads");
    return (col.find() as Record<string, unknown>[]).map(docToRead).filter((x): x is ChatRead => Boolean(x));
  } catch { return []; }
}

export const getAllChannels = cache(async (): Promise<ChatChannel[]> => {
  if (!pgDocumentsEnabled() && channelCache && Date.now() - channelCache.ts < ttl) return channelCache.data;
  const db = await getChannelsFromDb();
  channelCache = { data: db, ts: Date.now() };
  return db;
});

export const getAllMessages = cache(async (): Promise<ChatMessage[]> => {
  if (!pgDocumentsEnabled() && msgCache && Date.now() - msgCache.ts < ttl) return msgCache.data;
  const db = await getMessagesFromDb();
  msgCache = { data: db, ts: Date.now() };
  return db;
});

export const getAllChatReads = cache(async (): Promise<ChatRead[]> => {
  if (!pgDocumentsEnabled() && readCache && Date.now() - readCache.ts < ttl) return readCache.data;
  const db = await getReadsFromDb();
  readCache = { data: db, ts: Date.now() };
  return db;
});

async function getReactionsFromDb(): Promise<ChatReaction[]> {
  try {
    const rows = pgDocumentsEnabled()
      ? await listDocuments("chat_reactions")
      : ((await getCollection("chat_reactions")).find() as Record<string, unknown>[]);
    return rows.map((d) => ({
      id: String(d.id || ""),
      channelId: String(d.channelId || ""),
      messageId: String(d.messageId || ""),
      email: normEmail(d.email),
      emoji: String(d.emoji || "").trim(),
      createdAt: String(d.createdAt || ""),
    })).filter((r) => r.id && r.channelId && r.messageId && r.email && r.emoji);
  } catch { return []; }
}
export const getAllReactions = cache(async (): Promise<ChatReaction[]> => {
  if (!pgDocumentsEnabled() && reactionCache && Date.now() - reactionCache.ts < ttl) return reactionCache.data;
  const db = await getReactionsFromDb();
  reactionCache = { data: db, ts: Date.now() };
  return db;
});

async function upsertChannel(c: ChatChannel) {
  if (pgDocumentsEnabled()) {
    await upsertDocument("chat_channels", c.id, c as unknown as Record<string, unknown>);
    return;
  }
  const col = await getCollection("chat_channels");
  const ex = col.findOne({ id: c.id } as object) as Record<string, unknown> | null;
  if (ex) Object.assign(ex, c); else col.insert(c as unknown as Record<string, unknown>);
  await saveDb();
}
async function upsertMessage(m: ChatMessage) {
  if (pgDocumentsEnabled()) {
    await upsertDocument("chat_messages", m.id, m as unknown as Record<string, unknown>);
    return;
  }
  const col = await getCollection("chat_messages");
  const ex = col.findOne({ id: m.id } as object) as Record<string, unknown> | null;
  if (ex) Object.assign(ex, m); else col.insert(m as unknown as Record<string, unknown>);
  await saveDb();
}

async function getSafeUsers(): Promise<SafeUser[]> {
  const users = await getSystemUsers().catch(() => []);
  return users.map(toSafeUser).map((u) => ({ email: normEmail(u.email), name: u.name || u.email, role: u.role as UserRole, assignedRounds: u.assignedRounds || [], avatar: u.avatar || "" }));
}

function uniqueChannels(channels: ChatChannel[]): ChatChannel[] {
  const map = new Map<string, ChatChannel>();
  for (const c of channels) map.set(c.key, c);
  return [...map.values()];
}
function roundMatchesCourseName(round: string): string {
  return round.replace(/\s*(round|r)\s*\d+.*$/i, "").trim() || round;
}

export async function ensureDerivedChannels(): Promise<ChatChannel[]> {
  const [existing, users, tabs, finalized, tasks] = await Promise.all([
    getAllChannels(),
    getSafeUsers(),
    getMainSheetTabs().catch(() => [] as string[]),
    getFinalizedRounds().catch(() => []),
    getManualTasks().catch(() => []),
  ]);
  const finalizedSet = new Set(finalized.map((f) => f.round));
  const rounds = filterRoundTabs(tabs);
  const activeRounds = rounds.filter((r) => !finalizedSet.has(r));
  const existingByKey = new Map(existing.map((c) => [c.key, c]));
  const now = new Date().toISOString();
  const desired: ChatChannel[] = [];

  for (const key of ["role:coordination","role:instruction","role:admins"]) {
    const ex = existingByKey.get(key);
    desired.push(ex ? { ...ex, title: roleGroupTitle(key), status: "active", updatedAt: now } : {
      id: `ch-${key}`, key, type: "role_group", title: roleGroupTitle(key), status: "active", createdBy: "system", createdAt: now, updatedAt: now, memberEmails: [], memberRoles: roleGroupMembersForKey(key),
    });
  }

  for (const round of rounds) {
    const key = `round:${round}`;
    const assignedCount = users.filter((u) => (u.assignedRounds || []).includes(round)).length;
    const hidden = finalizedSet.has(round) || assignedCount === 0;
    const ex = existingByKey.get(key);
    const course = roundMatchesCourseName(round);
    desired.push(ex ? { ...ex, title: round, status: hidden ? "hidden" : "active", round, course, updatedAt: now } : {
      id: `ch-round-${round.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,40)}`, key, type: "round", title: round, status: hidden ? "hidden" : "active", createdBy: "system", createdAt: now, updatedAt: now, course, round, memberEmails: [], memberRoles: [],
    });
  }

  const courseNames = [...new Set(activeRounds.map((r) => roundMatchesCourseName(r)).filter(Boolean))] as string[];
  for (const course of courseNames) {
    const norm = normalizeCourseName(course) || course.toLowerCase().replace(/[^a-z0-9]+/g,'-');
    const key = `course:${norm}`;
    const courseActiveRounds = activeRounds.filter((r) => (normalizeCourseName(roundMatchesCourseName(r)) || "") === norm);
    const assignedCount = users.filter((u) => (u.assignedRounds || []).some((r) => courseActiveRounds.includes(r))).length;
    const hidden = courseActiveRounds.length === 0 || assignedCount === 0;
    const ex = existingByKey.get(key);
    desired.push(ex ? { ...ex, title: course, status: hidden ? "hidden" : "active", course, updatedAt: now } : {
      id: `ch-course-${norm.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,40)}`, key, type: "course", title: course, status: hidden ? "hidden" : "active", createdBy: "system", createdAt: now, updatedAt: now, course, memberEmails: [], memberRoles: [],
    });
  }

  for (const t of tasks) {
    const key = `task:${t.id}`;
    const hidden = (t.assignees || []).length === 0;
    const ex = existingByKey.get(key);
    desired.push(ex ? { ...ex, title: `Task: ${t.title}`, status: hidden ? "hidden" : "active", taskId: t.id, course: t.course, round: t.round, memberEmails: normEmails(t.assignees), updatedAt: now } : {
      id: `ch-task-${t.id}`, key, type: "task", title: `Task: ${t.title}`, status: hidden ? "hidden" : "active", createdBy: normEmail(t.createdBy), createdAt: now, updatedAt: now, taskId: t.id, course: t.course, round: t.round, memberEmails: normEmails(t.assignees), memberRoles: [],
    });
  }

  for (const c of existing) {
    if (c.type === "custom" || c.type === "dm") desired.push(c);
  }

  const merged = uniqueChannels(desired);
  try {
    let changed = false;
    if (pgDocumentsEnabled()) {
      const existingDocs = await listDocuments("chat_channels");
      const existingByKey = new Map(existingDocs.map((d) => [String(d.key || ""), d]));
      for (const c of merged) {
        const ex = existingByKey.get(c.key) || null;
        if (!ex) {
          await upsertDocument("chat_channels", c.id, c as unknown as Record<string, unknown>);
          changed = true;
          continue;
        }
        const same = ["title","status","course","round","taskId","createdBy","type"].every((k) => String((ex as Record<string, unknown>)[k] || "") === String((c as unknown as Record<string, unknown>)[k] || ""))
          && JSON.stringify(normEmails((ex as Record<string, unknown>).memberEmails)) === JSON.stringify(normEmails(c.memberEmails))
          && JSON.stringify(normRoles((ex as Record<string, unknown>).memberRoles)) === JSON.stringify(normRoles(c.memberRoles));
        if (!same) {
          await upsertDocument("chat_channels", c.id, { ...ex, ...(c as unknown as Record<string, unknown>) });
          changed = true;
        }
      }
    } else {
      const col = await getCollection("chat_channels");
      for (const c of merged) {
        const ex = col.findOne({ key: c.key } as object) as Record<string, unknown> | null;
        if (!ex) {
          col.insert(c as unknown as Record<string, unknown>);
          changed = true;
          continue;
        }
        const exRec = ex as Record<string, unknown>;
        const cRec = c as unknown as Record<string, unknown>;
        const same = ["title","status","course","round","taskId","createdBy","type"].every((k) => String(exRec[k] || "") === String(cRec[k] || ""))
          && JSON.stringify(normEmails(exRec.memberEmails)) === JSON.stringify(normEmails(c.memberEmails))
          && JSON.stringify(normRoles(exRec.memberRoles)) === JSON.stringify(normRoles(c.memberRoles));
        if (!same) {
          Object.assign(ex, c);
          changed = true;
        }
      }
      if (changed) await saveDb();
    }
    if (changed) invalidate();
  } catch (e) { console.error("ensureDerivedChannels save failed:", e); }
  return merged;
}

type ChannelAccessCtx = { myRounds: string[]; activeRounds: string[] };

async function buildChannelAccessCtx(user: { email: string; assignedRounds?: string[] }): Promise<ChannelAccessCtx> {
  const email = normEmail(user.email);
  const users = await getSafeUsers();
  const me = users.find((u) => u.email === email);
  const myRounds = me?.assignedRounds || user.assignedRounds || [];
  const [tabs, finalized] = await Promise.all([getMainSheetTabs().catch(() => [] as string[]), getFinalizedRounds().catch(() => [])]);
  const finalizedSet = new Set(finalized.map((f) => f.round));
  const activeRounds = filterRoundTabs(tabs).filter((r) => !finalizedSet.has(r));
  return { myRounds, activeRounds };
}

export async function canAccessChannel(channel: ChatChannel, user: { email: string; role: UserRole; assignedRounds?: string[] }, ctx?: ChannelAccessCtx): Promise<boolean> {
  const email = normEmail(user.email);
  const role = user.role;
  if (role === "system_admin") return true; // system admin can preview anything (incl. archive)
  if (channel.status === "hidden") return false;

  if (channel.type === "role_group") {
    return roleGroupMembersForKey(channel.key).includes(role);
  }
  if (channel.type === "round") {
    if (role === "admin") return true;
    const cctx = ctx || await buildChannelAccessCtx(user);
    return cctx.myRounds.includes(channel.round || channel.title);
  }
  if (channel.type === "course") {
    if (role === "admin") return true;
    const cctx = ctx || await buildChannelAccessCtx(user);
    const courseActiveRounds = cctx.activeRounds.filter((r) => (normalizeCourseName(roundMatchesCourseName(r)) || "") === (normalizeCourseName(channel.course || channel.title) || ""));
    return cctx.myRounds.some((r) => courseActiveRounds.includes(r));
  }
  if (channel.type === "task") {
    if (role === "admin") return true;
    const members = normEmails(channel.memberEmails);
    if (members.includes(email)) return true;
    return channel.createdBy === email;
  }
  if (channel.type === "custom") {
    if (role === "admin") return true;
    if (channel.memberRoles.includes(role)) return true;
    return normEmails(channel.memberEmails).includes(email);
  }
  if (channel.type === "dm") {
    return normEmails(channel.memberEmails).includes(email);
  }
  return false;
}

export async function listChannelsForUser(user: { email: string; role: UserRole; assignedRounds?: string[] }) {
  const channels = await ensureDerivedChannels();
  const ctx = await buildChannelAccessCtx(user);
  const out: ChatChannel[] = [];
  for (const c of channels) {
    if (await canAccessChannel(c, user, ctx)) out.push(c);
  }
  return out.sort((a,b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
}

export async function listArchivedChannelsForSystemAdmin() {
  const channels = await ensureDerivedChannels();
  return channels.filter((c) => c.status === "hidden").sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}

export async function getChannelForUser(channelId: string, user: { email: string; role: UserRole; assignedRounds?: string[] }) {
  const channels = await ensureDerivedChannels();
  const channel = channels.find((c) => c.id === channelId);
  if (!channel) return { error: "Channel not found." as const };
  const ctx = await buildChannelAccessCtx(user);
  if (!(await canAccessChannel(channel, user, ctx))) return { error: "Unauthorized." as const };
  return { channel };
}

export async function getChannelMessagesForUser(channelId: string, user: { email: string; role: UserRole; assignedRounds?: string[] }) {
  const access = await getChannelForUser(channelId, user);
  if ("error" in access) return access;
  try { await markChannelDelivered(channelId, user.email); } catch {}
  const [allMessages, allReactions] = await Promise.all([getAllMessages(), getAllReactions()]);
  const messages = allMessages.filter((m) => m.channelId === channelId && !m.deletedAt).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  const reactions = allReactions.filter((r) => r.channelId === channelId);
  return { channel: access.channel, messages, reactions };
}

export async function toggleChatReaction(input: { channelId: string; messageId: string; emoji: string; email: string; role: UserRole; assignedRounds?: string[] }) {
  const access = await getChannelForUser(input.channelId, { email: input.email, role: input.role, assignedRounds: input.assignedRounds || [] });
  if ("error" in access) return { success: false as const, error: access.error };
  const emoji = String(input.emoji || "").trim().slice(0, 16);
  if (!emoji) return { success: false as const, error: "Emoji is required." };

  if (pgDocumentsEnabled()) {
    const msg = await getDocument("chat_messages", input.messageId);
    if (!msg || String(msg.channelId || "") !== input.channelId || msg.deletedAt) return { success: false as const, error: "Message not found." };
    const reactions = await listDocuments("chat_reactions");
    const existing = reactions.find((d) =>
      String(d.channelId || "") === input.channelId && String(d.messageId || "") === input.messageId && normEmail(d.email) === normEmail(input.email) && String(d.emoji || "") === emoji
    );
    if (existing) {
      await deleteDocument("chat_reactions", String(existing.id || ""));
    } else {
      const doc = { id: randomUUID(), channelId: input.channelId, messageId: input.messageId, email: normEmail(input.email), emoji, createdAt: new Date().toISOString() };
      await upsertDocument("chat_reactions", doc.id, doc as unknown as Record<string, unknown>);
    }
  } else {
    const messagesCol = await getCollection("chat_messages");
    const msg = (messagesCol.find() as Record<string, unknown>[]).find((d) => String(d.id || "") === input.messageId);
    if (!msg || String(msg.channelId || "") !== input.channelId || msg.deletedAt) return { success: false as const, error: "Message not found." };
    const col = await getCollection("chat_reactions");
    const existing = (col.find() as Record<string, unknown>[]).find((d) =>
      String(d.channelId || "") === input.channelId && String(d.messageId || "") === input.messageId && normEmail(d.email) === normEmail(input.email) && String(d.emoji || "") === emoji
    );
    if (existing) {
      col.remove(existing);
    } else {
      col.insert({ id: randomUUID(), channelId: input.channelId, messageId: input.messageId, email: normEmail(input.email), emoji, createdAt: new Date().toISOString() } as unknown as Record<string, unknown>);
    }
    await saveDb();
  }
  invalidate();
  return { success: true as const };
}

export async function sendChatMessage(input: { channelId: string; body: string; senderEmail: string; senderName: string; senderRole: UserRole; assignedRounds?: string[] }) {
  const body = String(input.body || "").trim();
  if (!body) return { success: false as const, error: "Message is required." };
  if (body.length > 4000) return { success: false as const, error: "Message is too long." };
  const channels = await ensureDerivedChannels();
  const channel = channels.find((c) => c.id === input.channelId);
  if (!channel) return { success: false as const, error: "Channel not found." };
  const ctx = await buildChannelAccessCtx({ email: input.senderEmail, assignedRounds: input.assignedRounds });
  const allowed = await canAccessChannel(channel, { email: input.senderEmail, role: input.senderRole, assignedRounds: input.assignedRounds }, ctx);
  if (!allowed) return { success: false as const, error: "Unauthorized." };
  if (channel.status === "hidden" && input.senderRole !== "system_admin") return { success: false as const, error: "Channel is archived." };

  const msg: ChatMessage = {
    id: `msg-${Date.now().toString(36)}-${randomUUID().slice(0,8)}`,
    channelId: channel.id,
    senderEmail: normEmail(input.senderEmail),
    senderName: input.senderName || input.senderEmail,
    senderRole: input.senderRole,
    body,
    createdAt: new Date().toISOString(),
    editedAt: "",
    deletedAt: "",
  };
  await upsertMessage(msg);
  invalidate();
  emitter.emit("chat:message", { channelId: channel.id, messageId: msg.id, at: msg.createdAt });
  return { success: true as const, message: msg };
}

export async function markChannelDelivered(channelId: string, email: string) {
  const e = normEmail(email);
  if (!channelId || !e) return;
  const now = new Date().toISOString();
  if (pgDocumentsEnabled()) {
    const key = `${channelId}:${e}`;
    const existing = await getDocument("chat_reads", key);
    await upsertDocument("chat_reads", key, { ...(existing || {}), channelId, email: e, lastReadAt: String(existing?.lastReadAt || ""), lastDeliveredAt: now });
  } else {
    const col = await getCollection("chat_reads");
    const existing = (col.find() as Record<string, unknown>[]).find((d) => d.channelId === channelId && normEmail(d.email) === e);
    if (existing) Object.assign(existing, { lastDeliveredAt: now }); else col.insert({ channelId, email: e, lastReadAt: "", lastDeliveredAt: now } as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidate();
}

export async function markChannelRead(channelId: string, email: string) {
  const e = normEmail(email);
  if (!channelId || !e) return;
  const now = new Date().toISOString();
  if (pgDocumentsEnabled()) {
    const key = `${channelId}:${e}`;
    const existing = await getDocument("chat_reads", key);
    await upsertDocument("chat_reads", key, { ...(existing || {}), channelId, email: e, lastReadAt: now, lastDeliveredAt: String(existing?.lastDeliveredAt || "") });
  } else {
    const col = await getCollection("chat_reads");
    const existing = (col.find() as Record<string, unknown>[]).find((d) => d.channelId === channelId && normEmail(d.email) === e);
    const doc = { channelId, email: e, lastReadAt: now };
    if (existing) Object.assign(existing, doc); else col.insert(doc as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidate();
}

export async function createCustomGroup(input: { title: string; memberEmails: string[]; memberRoles: UserRole[]; createdBy: string }) {
  const title = String(input.title || "").trim();
  if (!title) return { success: false as const, error: "Group name is required." };
  const now = new Date().toISOString();
  const channel: ChatChannel = {
    id: `ch-custom-${randomUUID().slice(0,10)}`,
    key: `custom:${randomUUID().slice(0,10)}`,
    type: "custom",
    title,
    status: "active",
    createdBy: normEmail(input.createdBy),
    createdAt: now,
    updatedAt: now,
    memberEmails: normEmails(input.memberEmails),
    memberRoles: normRoles(input.memberRoles),
  };
  await upsertChannel(channel);
  invalidate();
  return { success: true as const, channel };
}

export async function archiveChatChannel(input: { channelId: string; actorEmail: string; actorRole: UserRole }) {
  const channels = await ensureDerivedChannels();
  const channel = channels.find((c) => c.id === input.channelId);
  if (!channel) return { success: false as const, error: "Channel not found." };
  if (channel.type !== "custom" && channel.type !== "dm") return { success: false as const, error: "Only custom groups and DMs can be closed." };
  if (channel.type === "dm") {
    const isMember = normEmails(channel.memberEmails).includes(normEmail(input.actorEmail));
    if (input.actorRole !== "system_admin" && !isMember) return { success: false as const, error: "Unauthorized." };
  } else if (input.actorRole !== "admin" && input.actorRole !== "system_admin") {
    return { success: false as const, error: "Unauthorized." };
  }
  const updated: ChatChannel = { ...channel, status: "hidden", updatedAt: new Date().toISOString() };
  await upsertChannel(updated);
  invalidate();
  return { success: true as const, channel: updated };
}
export const archiveCustomGroup = archiveChatChannel;

export async function deleteDmChannel(input: { channelId: string; actorEmail: string; actorRole: UserRole }) {
  const channels = await ensureDerivedChannels();
  const channel = channels.find((c) => c.id === input.channelId);
  if (!channel) return { success: false as const, error: "Channel not found." };
  if (channel.type !== "dm") return { success: false as const, error: "Only DMs can be deleted." };
  const isMember = normEmails(channel.memberEmails).includes(normEmail(input.actorEmail));
  if (input.actorRole !== "system_admin" && !isMember) return { success: false as const, error: "Unauthorized." };

  if (pgDocumentsEnabled()) {
    await deleteDocument("chat_channels", channel.id);
    for (const name of ["chat_messages", "chat_reads", "chat_reactions"]) {
      try {
        const rows = await listDocuments(name);
        for (const row of rows) {
          if (String(row.channelId || "") === channel.id) {
            const key = name === "chat_messages" ? String(row.id || "") : name === "chat_reads" ? `${String(row.channelId || "")}:${normEmail(row.email)}` : String(row.id || "");
            if (key) await deleteDocument(name, key);
          }
        }
      } catch {}
    }
  } else {
    const chCol = await getCollection("chat_channels");
    const chDoc = (chCol.find() as Record<string, unknown>[]).find((d) => String(d.id || "") === channel.id);
    if (chDoc) chCol.remove(chDoc);

    for (const name of ["chat_messages", "chat_reads", "chat_reactions"]) {
      try {
        const col = await getCollection(name);
        const rows = (col.find() as Record<string, unknown>[]).filter((d) => String(d.channelId || "") === channel.id);
        for (const row of rows) col.remove(row);
      } catch {}
    }
    await saveDb();
  }
  invalidate();
  return { success: true as const, channel };
}

export async function updateCustomGroupMembers(input: { channelId: string; memberEmails: string[]; memberRoles: UserRole[]; actorEmail: string; actorRole: UserRole }) {
  const channels = await ensureDerivedChannels();
  const channel = channels.find((c) => c.id === input.channelId);
  if (!channel) return { success: false as const, error: "Channel not found." };
  if (channel.type !== "custom") return { success: false as const, error: "Only custom groups can be edited." };
  if (input.actorRole !== "admin" && input.actorRole !== "system_admin") return { success: false as const, error: "Unauthorized." };
  const updated: ChatChannel = {
    ...channel,
    memberEmails: normEmails(input.memberEmails),
    memberRoles: normRoles(input.memberRoles),
    updatedAt: new Date().toISOString(),
  };
  await upsertChannel(updated);
  invalidate();
  return { success: true as const, channel: updated };
}

export async function startOrGetDm(input: { userA: { email: string; name: string }; userB: { email: string; name: string }; createdBy: string }) {
  const a = normEmail(input.userA.email); const b = normEmail(input.userB.email);
  if (!a || !b || a === b) return { success: false as const, error: "Invalid DM target." };
  const key = dmKey(a,b);
  const channels = await ensureDerivedChannels();
  const existing = channels.find((c) => c.key === key);
  if (existing) return { success: true as const, channel: existing };
  const now = new Date().toISOString();
  const title = `DM: ${input.userA.name || a} / ${input.userB.name || b}`;
  const channel: ChatChannel = {
    id: `ch-dm-${randomUUID().slice(0,10)}`,
    key, type: "dm", title, status: "active", createdBy: normEmail(input.createdBy), createdAt: now, updatedAt: now,
    memberEmails: [a,b], memberRoles: [],
  };
  await upsertChannel(channel);
  invalidate();
  return { success: true as const, channel };
}

export async function getAllChatDataForExport() {
  const [channels, messages] = await Promise.all([getAllChannels(), getAllMessages()]);
  return { channels, messages };
}

export async function getAllChatChannelsFromDb(): Promise<ChatChannel[]> { return getChannelsFromDb(); }
export async function getAllChatMessagesFromDb(): Promise<ChatMessage[]> { return getMessagesFromDb(); }
export async function getAllChatReadsFromDb(): Promise<ChatRead[]> { return getReadsFromDb(); }


export async function getChannelReads(channelId: string): Promise<ChatRead[]> {
  const reads = await getAllChatReads();
  return reads.filter((r) => r.channelId === channelId);
}

export type ChannelMemberInfo = { email: string; name: string; role: string; avatar: string; kind: "member" | "role_access" | "admin_access"; lastReadAt?: string; lastDeliveredAt?: string };

export async function getChannelMembersForDisplay(channel: ChatChannel): Promise<{ members: ChannelMemberInfo[]; note?: string }> {
  const [users, reads] = await Promise.all([getSafeUsers(), getChannelReads(channel.id).catch(() => [] as ChatRead[])]);
  const readMap = new Map(reads.map((r) => [normEmail(r.email), r.lastReadAt]));
  const deliveredMap = new Map(reads.map((r) => [normEmail(r.email), r.lastDeliveredAt || ""]));
  const byEmail = new Map(users.map((u) => [normEmail(u.email), u]));
  const toInfo = (email: string, kind: ChannelMemberInfo["kind"] = "member"): ChannelMemberInfo | null => {
    const u = byEmail.get(normEmail(email));
    const e = normEmail(email || u?.email);
    if (!u) return email ? { email: normEmail(email), name: email, role: "", avatar: "", kind, lastReadAt: readMap.get(e) || "", lastDeliveredAt: deliveredMap.get(e) || "" } : null;
    return { email: u.email, name: u.name || u.email, role: u.role, avatar: u.avatar, kind, lastReadAt: readMap.get(e) || "", lastDeliveredAt: deliveredMap.get(e) || "" };
  };

  if (channel.type === "dm" || channel.type === "custom" || channel.type === "task") {
    const roleUsers = users.filter((u) => channel.memberRoles.includes(u.role)).map((u) => toInfo(u.email, "role_access")).filter(Boolean) as ChannelMemberInfo[];
    const emailMembers = normEmails(channel.memberEmails).map((e) => toInfo(e, "member")).filter(Boolean) as ChannelMemberInfo[];
    const merged = new Map<string, ChannelMemberInfo>();
    for (const m of [...emailMembers, ...roleUsers]) merged.set(normEmail(m.email), m);
    return { members: [...merged.values()].sort((a,b)=>a.name.localeCompare(b.name)), note: channel.type === "custom" && channel.memberRoles.length ? "Includes role-based members." : undefined };
  }

  if (channel.type === "role_group") {
    const roles = roleGroupMembersForKey(channel.key);
    const members = users.filter((u) => roles.includes(u.role)).map((u) => toInfo(u.email, "role_access")).filter(Boolean) as ChannelMemberInfo[];
    return { members: members.sort((a,b)=>a.name.localeCompare(b.name)), note: "Dynamic: all users with the group role(s)." };
  }

  if (channel.type === "round") {
    const round = channel.round || channel.title;
    const assigned = users.filter((u) => (u.assignedRounds || []).includes(round)).map((u) => toInfo(u.email, "member")).filter(Boolean) as ChannelMemberInfo[];
    const admins = users.filter((u) => (u.role === "admin" || u.role === "system_admin") && !(u.assignedRounds || []).includes(round)).map((u) => toInfo(u.email, "admin_access")).filter(Boolean) as ChannelMemberInfo[];
    return { members: [...assigned, ...admins].sort((a,b)=>a.name.localeCompare(b.name)), note: "Assigned staff + admins/system admins have access." };
  }

  if (channel.type === "course") {
    const [tabs, finalized] = await Promise.all([getMainSheetTabs().catch(() => [] as string[]), getFinalizedRounds().catch(() => [])]);
    const finalizedSet = new Set(finalized.map((f) => f.round));
    const activeRounds = filterRoundTabs(tabs).filter((r) => !finalizedSet.has(r));
    const courseActiveRounds = activeRounds.filter((r) => (normalizeCourseName(roundMatchesCourseName(r)) || "") === (normalizeCourseName(channel.course || channel.title) || ""));
    const assigned = users.filter((u) => (u.assignedRounds || []).some((r) => courseActiveRounds.includes(r))).map((u) => toInfo(u.email, "member")).filter(Boolean) as ChannelMemberInfo[];
    const admins = users.filter((u) => (u.role === "admin" || u.role === "system_admin") && !(u.assignedRounds || []).some((r) => courseActiveRounds.includes(r))).map((u) => toInfo(u.email, "admin_access")).filter(Boolean) as ChannelMemberInfo[];
    return { members: [...assigned, ...admins].sort((a,b)=>a.name.localeCompare(b.name)), note: "Staff assigned to active rounds of this course + admins/system admins." };
  }

  return { members: [] };
}

export async function getUnreadChatCount(user: { email: string; role: UserRole; assignedRounds?: string[] }): Promise<number> {
  const email = normEmail(user.email);
  const [allChannels, messages, reads] = await Promise.all([
    getAllChannels(),
    getAllMessages(),
    getAllChatReads(),
  ]);
  const isAdmin = user.role === "admin" || user.role === "system_admin";
  const needsCtx =
    !isAdmin &&
    allChannels.some((ch) => ch.status !== "hidden" && (ch.type === "course" || ch.type === "round"));
  const ctx = needsCtx ? await buildChannelAccessCtx(user) : undefined;
  const readMap = new Map(reads.filter((r) => r.email === email).map((r) => [r.channelId, r.lastReadAt]));
  let count = 0;
  for (const ch of allChannels) {
    if (!(await canAccessChannel(ch, user, ctx))) continue;
    const lastRead = readMap.get(ch.id) || "";
    const hasUnread = messages.some((m) => m.channelId === ch.id && !m.deletedAt && m.senderEmail !== email && m.createdAt > lastRead);
    if (hasUnread) count += 1;
  }
  return count;
}
