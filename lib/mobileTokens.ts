/**
 * Staff mobile API tokens (DB-backed, hashed, revocable, expiring).
 *
 * The raw token is shown once at creation; only a SHA-256 hash is stored.
 * No student tokens, no attendance/device binding.
 */

import crypto from "crypto";
import { getCollection, saveDb } from "@/lib/db";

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

export async function createMobileToken(input: {
  email: string;
  role: string;
  label?: string;
  ttlDays?: number;
}): Promise<{ token: string; record: MobileTokenRecord }> {
  const email = String(input.email || "").trim().toLowerCase();
  if (!email) throw new Error("Email is required.");
  const col = await getCollection("mobile_tokens");
  const active = (col.find() as unknown as MobileTokenRecord[]).filter(
    (t) => String(t.email || "").toLowerCase() === email && !t.revokedAt,
  );
  // Cap active tokens per user (revoke oldest beyond cap-1).
  if (active.length >= MAX_ACTIVE_TOKENS_PER_USER) {
    const sorted = active.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    for (const old of sorted.slice(0, active.length - (MAX_ACTIVE_TOKENS_PER_USER - 1))) {
      old.revokedAt = nowIso();
    }
  }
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
  const col = await getCollection("mobile_tokens");
  const rec = col.findOne({ tokenHash } as object) as MobileTokenRecord | null;
  if (!rec) return null;
  if (rec.revokedAt) return null;
  if (rec.expiresAt && new Date(rec.expiresAt).getTime() < Date.now()) return null;
  // Throttle lastUsedAt persistence to reduce DB write amplification.
  // Update in-memory immediately; persist at most every 15 minutes and do not
  // block the authenticated request on disk I/O.
  const last = rec.lastUsedAt ? Date.parse(rec.lastUsedAt) : 0;
  rec.lastUsedAt = nowIso();
  if (!Number.isFinite(last) || Date.now() - last > 15 * 60 * 1000) {
    void saveDb().catch(() => undefined);
  }
  return rec;
}

export async function revokeMobileToken(id: string, email?: string): Promise<boolean> {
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
  const col = await getCollection("mobile_tokens");
  const needle = String(email || "").trim().toLowerCase();
  return (col.find() as unknown as MobileTokenRecord[])
    .filter((t) => String(t.email || "").toLowerCase() === needle)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((t) => ({ ...t, tokenHash: "" })); // never expose hash
}
