/**
 * National ID protection helpers.
 * - encrypt/decrypt at rest (AES-256-GCM)
 * - masking for non-admin views
 * - import-clean (no googleapis/fs)
 */

import crypto from "node:crypto";

const PREFIX = "enc:v1:";

function getSecret(): string {
  return (
    process.env.NATIONAL_ID_ENCRYPTION_KEY ||
    process.env.NATIONAL_ID_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    ""
  );
}

function getKey(): Buffer {
  const secret = getSecret();
  if (!secret) throw new Error("Missing NATIONAL_ID_ENCRYPTION_KEY/NATIONAL_ID_SECRET for national ID encryption");
  return crypto.createHash("sha256").update(String(secret)).digest();
}

export function isEncryptedNationalId(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptNationalId(plain: string): string {
  const value = String(plain || "").trim().replace(/^'/, "");
  if (!value) return "";
  if (isEncryptedNationalId(value)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, enc]).toString("base64url");
}

export function decryptNationalId(value: string | null | undefined): string | null {
  const raw = String(value || "").trim().replace(/^'/, "");
  if (!raw) return null;
  if (!isEncryptedNationalId(raw)) {
    // legacy plaintext
    return raw;
  }
  try {
    const buf = Buffer.from(raw.slice(PREFIX.length), "base64url");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
    return dec;
  } catch {
    return null;
  }
}

export function maskNationalId(value: string | null | undefined): string {
  const plain = decryptNationalId(value) || String(value || "").replace(/^enc:v1:.+$/, "").replace(/^'/, "");
  const digits = plain.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length <= 4) return "*".repeat(digits.length);
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

export function canViewFullNationalId(role: string | null | undefined): boolean {
  return role === "system_admin" || role === "admin";
}

export function displayNationalId(value: string | null | undefined, role: string | null | undefined): string {
  const plain = decryptNationalId(value);
  if (!plain) return "";
  return canViewFullNationalId(role) ? plain : maskNationalId(plain);
}

/** Hash for equality checks without exposing plaintext (e.g. duplicate detection). */
export function hashNationalId(value: string | null | undefined): string {
  const plain = decryptNationalId(value) || String(value || "").trim().replace(/^'/, "");
  const normalized = plain.replace(/[\s-]/g, "");
  if (!normalized) return "";
  return crypto.createHash("sha256").update(`nid:${normalized}:${getSecret() || "no-secret"}`).digest("hex");
}

export function nationalIdsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const ha = hashNationalId(a);
  const hb = hashNationalId(b);
  return !!ha && ha === hb;
}
