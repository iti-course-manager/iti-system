/**
 * Staff mobile API tokens.
 *
 * Default backend: LokiJS (single-instance, existing behavior).
 * Optional backend: Postgres/Drizzle when DATA_BACKEND=postgres + DATABASE_URL.
 *
 * The raw token is shown once at creation; only a SHA-256 hash is stored.
 * No student tokens, no attendance/device binding.
 */

import crypto from "crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getCollection, saveDb } from "@/lib/db";
import { postgresEnabled } from "@/lib/server/config";
import { getDrizzleDb } from "@/lib/server/db/client";
import { mobileTokens } from "@/lib/server/db/schema";

export const MOBILE_TOKEN_TTL_DAYS = 30;
const MAX_ACTIVE_TOKENS_PER_USER = 10;

export type MobileTokenRecord = {
  id: string;
  email: string;
  role: string;
  tokenHash: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
};

function nowIso(): string {
  return new Date().toISOString();
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function makeId(): string {
  return `mtk_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
}

function makeRawToken(): string {
  return `iti_${crypto.randomBytes(32).toString("base64url")}`;
}

function asIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function pgTokensEnabled(): boolean {
  return postgresEnabled() && Boolean(getDrizzleDb());
}

function pgRowToRecord(row: typeof mobileTokens.$inferSelect): MobileTokenRecord {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    tokenHash: row.tokenHash,
    label: row.label,
    createdAt: asIso(row.createdAt) || nowIso(),
    expiresAt: asIso(row.expiresAt) || nowIso(),
    revokedAt: asIso(row.revokedAt),
    lastUsedAt: asIso(row.lastUsedAt),
  };
}

export async function createMobileToken(input: {
  email: string;
  role: string;
  label?: string;
  ttlDays?: number;
}): Promise<{ token: string; record: MobileTokenRecord }> {
  const email = String(input.email || "").trim().toLowerCase();
  if (!email) throw new Error("Email is required.");
  const raw = makeRawToken();
  const createdAt = nowIso();
  const ttl = Math.min(90, Math.max(1, Math.trunc(input.ttlDays ?? MOBILE_TOKEN_TTL_DAYS)));
  const expiresAt = new Date(Date.now() + ttl * 24 * 60 * 60 * 1000).toISOString();
  const record: MobileTokenRecord = {
    id: makeId(),
    email,
    role: String(input.role || ""),
    tokenHash: hashToken(raw),
    label: String(input.label || "mobile").slice(0, 60),
    createdAt,
    expiresAt,
    revokedAt: null,
    lastUsedAt: null,
  };

  if (pgTokensEnabled()) {
    const db = getDrizzleDb()!;
    const active = await db
      .select({ id: mobileTokens.id, createdAt: mobileTokens.createdAt })
      .from(mobileTokens)
      .where(and(eq(mobileTokens.email, email), isNull(mobileTokens.revokedAt)))
      .orderBy(desc(mobileTokens.createdAt));
    if (active.length >= MAX_ACTIVE_TOKENS_PER_USER) {
      const toRevoke = active.slice(MAX_ACTIVE_TOKENS_PER_USER - 1);
      for (const old of toRevoke) {
        await db.update(mobileTokens).set({ revokedAt: new Date() }).where(eq(mobileTokens.id, old.id));
      }
    }
    await db.insert(mobileTokens).values({
      id: record.id,
      email: record.email,
      role: record.role,
      tokenHash: record.tokenHash,
      label: record.label,
      createdAt: new Date(record.createdAt),
      expiresAt: new Date(record.expiresAt),
      revokedAt: null,
      lastUsedAt: null,
    });
    return { token: raw, record };
  }

  const col = await getCollection("mobile_tokens");
  const active = (col.find() as unknown as MobileTokenRecord[]).filter(
    (t) => String(t.email || "").toLowerCase() === email && !t.revokedAt,
  );
  if (active.length >= MAX_ACTIVE_TOKENS_PER_USER) {
    const sorted = active.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    for (const old of sorted.slice(0, active.length - (MAX_ACTIVE_TOKENS_PER_USER - 1))) {
      old.revokedAt = nowIso();
    }
  }
  col.insert(record as unknown as Record<string, unknown>);
  await saveDb();
  return { token: raw, record };
}

export async function authenticateMobileToken(
  rawToken: string,
): Promise<MobileTokenRecord | null> {
  const raw = String(rawToken || "").trim();
  if (!raw) return null;
  const tokenHash = hashToken(raw);

  if (pgTokensEnabled()) {
    const db = getDrizzleDb()!;
    const rows = await db.select().from(mobileTokens).where(eq(mobileTokens.tokenHash, tokenHash)).limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.revokedAt) return null;
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;
    const last = row.lastUsedAt ? row.lastUsedAt.getTime() : 0;
    if (!Number.isFinite(last) || Date.now() - last > 15 * 60 * 1000) {
      void db.update(mobileTokens).set({ lastUsedAt: new Date() }).where(eq(mobileTokens.id, row.id)).catch(() => undefined);
    }
    return pgRowToRecord(row);
  }

  const col = await getCollection("mobile_tokens");
  const rec = col.findOne({ tokenHash } as object) as MobileTokenRecord | null;
  if (!rec) return null;
  if (rec.revokedAt) return null;
  if (rec.expiresAt && new Date(rec.expiresAt).getTime() < Date.now()) return null;
  const last = rec.lastUsedAt ? Date.parse(rec.lastUsedAt) : 0;
  rec.lastUsedAt = nowIso();
  if (!Number.isFinite(last) || Date.now() - last > 15 * 60 * 1000) {
    void saveDb().catch(() => undefined);
  }
  return rec;
}

export async function revokeMobileToken(id: string, email?: string): Promise<boolean> {
  if (pgTokensEnabled()) {
    const db = getDrizzleDb()!;
    const rows = await db.select().from(mobileTokens).where(eq(mobileTokens.id, id)).limit(1);
    const row = rows[0];
    if (!row) return false;
    if (email && row.email.toLowerCase() !== String(email).toLowerCase()) return false;
    if (row.revokedAt) return true;
    await db.update(mobileTokens).set({ revokedAt: new Date() }).where(eq(mobileTokens.id, id));
    return true;
  }

  const col = await getCollection("mobile_tokens");
  const rec = col.findOne({ id } as object) as MobileTokenRecord | null;
  if (!rec) return false;
  if (email && String(rec.email).toLowerCase() !== String(email).toLowerCase()) return false;
  if (rec.revokedAt) return true;
  rec.revokedAt = nowIso();
  await saveDb();
  return true;
}

export async function listMobileTokensForUser(email: string): Promise<MobileTokenRecord[]> {
  const needle = String(email || "").trim().toLowerCase();
  if (pgTokensEnabled()) {
    const db = getDrizzleDb()!;
    const rows = await db.select().from(mobileTokens).where(eq(mobileTokens.email, needle)).orderBy(desc(mobileTokens.createdAt));
    return rows.map((row) => ({ ...pgRowToRecord(row), tokenHash: "" }));
  }
  const col = await getCollection("mobile_tokens");
  return (col.find() as unknown as MobileTokenRecord[])
    .filter((t) => String(t.email || "").toLowerCase() === needle)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((t) => ({ ...t, tokenHash: "" }));
}

export async function revokeAllMobileTokensForUser(email: string): Promise<number> {
  const needle = String(email || "").trim().toLowerCase();
  if (!needle) return 0;

  if (pgTokensEnabled()) {
    const db = getDrizzleDb()!;
    const active = await db
      .select({ id: mobileTokens.id })
      .from(mobileTokens)
      .where(and(eq(mobileTokens.email, needle), isNull(mobileTokens.revokedAt)));
    if (active.length === 0) return 0;
    await db
      .update(mobileTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(mobileTokens.email, needle), isNull(mobileTokens.revokedAt)));
    return active.length;
  }

  const col = await getCollection("mobile_tokens");
  const active = (col.find() as unknown as MobileTokenRecord[]).filter(
    (t) => String(t.email || "").toLowerCase() === needle && !t.revokedAt,
  );
  if (active.length === 0) return 0;
  const revokedAt = nowIso();
  for (const rec of active) {
    rec.revokedAt = revokedAt;
  }
  await saveDb();
  return active.length;
}
